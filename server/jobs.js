import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { db } from './db.js';
import { blobPath, BLOB_DIR } from './config.js';
import { badRequest, notFound } from './http.js';
import {
  getLiveNode, getNodeRow, publicNode, uniqueName, cleanUploadName,
  isSelfOrAncestor, newBlobName, ensureBlobDir,
} from './fs-service.js';

const queue = [];
let pumping = false;

function jobRow(id) {
  return db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
}

export function publicJob(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    total: row.total,
    done: row.done,
    bytesTotal: row.bytes_total,
    bytesDone: row.bytes_done,
    error: row.error || null,
    result: row.result ? JSON.parse(row.result) : null,
    meta: row.meta ? JSON.parse(row.meta) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getJob(id) {
  const row = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  if (!row) throw notFound('Job tidak ditemukan');
  return publicJob(row);
}

function createJob(type, meta) {
  const id = crypto.randomUUID();
  const now = Date.now();
  db.prepare(
    "INSERT INTO jobs (id, type, status, total, done, bytes_total, bytes_done, meta, created_at, updated_at) VALUES (?, ?, 'queued', 0, 0, 0, 0, ?, ?, ?)"
  ).run(id, type, JSON.stringify(meta), now, now);
  return id;
}

function aggregateSubtree(id) {
  const row = db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM nodes WHERE id = ?
         UNION ALL
         SELECT n.id FROM nodes n JOIN sub s ON n.parent_id = s.id WHERE n.deleted_at IS NULL
       )
       SELECT COUNT(*) AS items, COALESCE(SUM(CASE WHEN kind = 'file' THEN size ELSE 0 END), 0) AS bytes
       FROM nodes WHERE id IN (SELECT id FROM sub)`
    )
    .get(id);
  return { items: row.items, bytes: row.bytes };
}

/* ------------------------------------------------------------------ */
/* Copy                                                                */
/* ------------------------------------------------------------------ */

export function enqueueCopy(ids, destId) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Tidak ada item dipilih');
  const dest = destId ? getLiveNode(destId) : null;
  if (dest && dest.kind !== 'folder') throw badRequest('Tujuan bukan folder');
  const destPid = dest ? dest.id : '';
  const items = [...new Set(ids)];
  for (const id of items) {
    const node = getLiveNode(id);
    if (node.kind === 'folder' && isSelfOrAncestor(node.id, destPid)) {
      throw badRequest(`Tidak bisa menyalin "${node.name}" ke dalam dirinya sendiri`);
    }
  }
  const jobId = createJob('copy', { ids: items, destId: destPid });
  queue.push(jobId);
  pump();
  return publicJob(jobRow(jobId));
}

function pump() {
  if (pumping) return;
  pumping = true;
  (async () => {
    try {
      while (queue.length) {
        const id = queue.shift();
        const row = jobRow(id);
        if (!row || row.status === 'canceled') continue;
        try {
          db.prepare("UPDATE jobs SET status = 'running', updated_at = ? WHERE id = ?").run(Date.now(), id);
          await runCopyJob(row);
        } catch (err) {
          db.prepare("UPDATE jobs SET status = 'error', error = ?, updated_at = ? WHERE id = ?").run(
            String(err && err.message ? err.message : err).slice(0, 500),
            Date.now(),
            id
          );
        }
      }
    } finally {
      pumping = false;
    }
  })();
}

async function copyBlobStreaming(srcBlob, dstBlob, onBytes) {
  await ensureBlobDir(dstBlob);
  const rs = fs.createReadStream(blobPath(srcBlob), { highWaterMark: 2 * 1024 * 1024 });
  const ws = fs.createWriteStream(blobPath(dstBlob), { highWaterMark: 2 * 1024 * 1024 });
  await pipeline(
    rs,
    new Transform({
      transform(chunk, _enc, cb) {
        onBytes(chunk.length);
        cb(null, chunk);
      },
    }),
    ws
  );
}

async function runCopyJob(job) {
  const { ids, destId } = JSON.parse(job.meta);
  const jobId = job.id;

  let items = 0;
  let bytes = 0;
  for (const id of ids) {
    try {
      const a = aggregateSubtree(id);
      items += a.items;
      bytes += a.bytes;
    } catch { /* skip broken source */ }
  }
  db.prepare('UPDATE jobs SET total = ?, bytes_total = ?, updated_at = ? WHERE id = ?').run(items, bytes, Date.now(), jobId);

  let doneItems = 0;
  let doneBytes = 0;
  let lastFlush = 0;
  const flush = (force = false) => {
    const now = Date.now();
    if (!force && now - lastFlush < 250) return;
    lastFlush = now;
    db.prepare('UPDATE jobs SET done = ?, bytes_done = ?, updated_at = ? WHERE id = ?').run(doneItems, doneBytes, now, jobId);
  };

  const created = []; // {id, blob}

  async function copyNode(srcRow, parentPid) {
    if (srcRow.kind === 'folder') {
      const name = uniqueName(parentPid, srcRow.name, 'folder');
      const id = crypto.randomUUID();
      const now = Date.now();
      db.prepare(
        "INSERT INTO nodes (id, parent_id, name, kind, size, ext, created_at, modified_at) VALUES (?, ?, ?, 'folder', 0, '', ?, ?)"
      ).run(id, parentPid, name, now, srcRow.modified_at);
      created.push({ id, blob: null });
      doneItems++;
      flush();
      const kids = db
        .prepare('SELECT * FROM nodes WHERE parent_id = ? AND deleted_at IS NULL ORDER BY (kind = \'folder\') DESC, name COLLATE NOCASE')
        .all(srcRow.id);
      for (const kid of kids) await copyNode(kid, id);
      return;
    }
    // file
    if (!srcRow.blob) throw new Error(`Berkas "${srcRow.name}" tidak memiliki data`);
    const name = uniqueName(parentPid, srcRow.name, 'file');
    const blob = newBlobName();
    await copyBlobStreaming(srcRow.blob, blob, (n) => {
      doneBytes += n;
      flush();
    });
    const id = crypto.randomUUID();
    const now = Date.now();
    db.prepare(
      "INSERT INTO nodes (id, parent_id, name, kind, size, mime, blob, ext, created_at, modified_at) VALUES (?, ?, ?, 'file', ?, ?, ?, ?, ?, ?)"
    ).run(id, parentPid, name, srcRow.size, srcRow.mime, blob, srcRow.ext || '', now, srcRow.modified_at);
    created.push({ id, blob });
    doneItems++;
    flush(true);
  }

  try {
    for (const id of ids) {
      const srcRow = db.prepare('SELECT * FROM nodes WHERE id = ?').get(id);
      if (!srcRow || srcRow.deleted_at) throw new Error('Item sumber tidak lagi tersedia');
      await copyNode(srcRow, destId);
    }
  } catch (err) {
    // Roll back everything created so far.
    for (const c of created.reverse()) {
      try {
        db.prepare('DELETE FROM nodes WHERE id = ?').run(c.id);
        if (c.blob) await fsp.unlink(blobPath(c.blob)).catch(() => {});
      } catch { /* ignore */ }
    }
    throw err;
  }

  flush(true);
  db.prepare("UPDATE jobs SET status = 'done', result = ?, updated_at = ? WHERE id = ?").run(
    JSON.stringify({ destId, items: doneItems, bytes: doneBytes }),
    Date.now(),
    jobId
  );
}

export function cleanupJobs() {
  db.prepare("DELETE FROM jobs WHERE created_at < ? AND status IN ('done','error','canceled')").run(Date.now() - 24 * 3600 * 1000);
}

export { BLOB_DIR };
