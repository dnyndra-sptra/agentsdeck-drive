/**
 * tus 1.0.0 (core + creation, creation-with-upload, termination) server.
 * Files stream straight to disk; no request buffering, no size limit.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { db } from './db.js';
import { UPLOAD_TTL_MS, tmpPath, blobPath, TMP_DIR } from './config.js';
import {
  sendJson, sendEmpty, HttpError, badRequest, notFound, conflict, tooLarge, isHttps,
} from './http.js';
import { createFileNode, resolveUploadPath, newBlobName, ensureBlobDir } from './fs-service.js';

const TUS_VERSION = '1.0.0';
const active = new Set();

export function setTusHeaders(res) {
  res.setHeader('Tus-Resumable', TUS_VERSION);
  res.setHeader('Tus-Version', TUS_VERSION);
  res.setHeader('Tus-Extension', 'creation,creation-with-upload,termination,expiration');
}

function absoluteLocation(req, id) {
  const host = req.headers.host || 'localhost';
  return `${isHttps(req) ? 'https' : 'http'}://${host}/api/tus/${id}`;
}

function parseMetadata(header) {
  const out = {};
  if (!header) return out;
  for (const pair of String(header).split(',')) {
    const trimmed = pair.trim();
    if (!trimmed) continue;
    const sp = trimmed.indexOf(' ');
    const key = (sp < 0 ? trimmed : trimmed.slice(0, sp)).toLowerCase();
    const val = sp < 0 ? '' : trimmed.slice(sp + 1);
    try {
      out[key] = val ? Buffer.from(val, 'base64').toString('utf8') : '';
    } catch {
      out[key] = '';
    }
  }
  return out;
}

function getUpload(id) {
  const row = db.prepare('SELECT * FROM uploads WHERE id = ?').get(id);
  if (!row) throw notFound('Unggahan tidak ditemukan');
  return row;
}

export function uploadView(row) {
  return {
    id: row.id,
    size: row.size,
    offset: row.offset,
    complete: !!row.complete,
    nodeId: row.node_id || null,
    filename: row.filename,
    parentId: row.parent_id || '',
    relpath: row.relpath || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/* ------------------------------------------------------------------ */

export function handleOptions(req, res) {
  res.writeHead(204, { 'Cache-Control': 'no-store' });
  res.end();
}

/**
 * Streams the request body into the upload's part file starting at row.offset.
 * Returns the persisted offset (bytes actually flushed to disk), so a dropped
 * connection resumes from exactly where the disk left off.
 */
async function appendBody(req, row) {
  const p = tmpPath(row.id);
  const start = row.offset;
  const limit = row.size - start;
  try {
    await fsp.access(p);
  } catch {
    await fsp.writeFile(p, '');
  }
  const ws = fs.createWriteStream(p, { flags: 'r+', start, highWaterMark: 1024 * 1024 });
  let received = 0;
  let overflow = false;

  const onData = (chunk) => {
    received += chunk.length;
    if (received > limit && !overflow) {
      overflow = true;
      try { req.unpipe(ws); } catch { /* ignore */ }
      ws.destroy();
    }
  };
  req.on('data', onData);

  const closed = new Promise((resolve) => ws.once('close', resolve));
  const reqDone = new Promise((resolve) => {
    req.once('end', resolve);
    req.once('aborted', resolve);
    req.once('close', resolve);
    req.once('error', resolve);
  });

  req.pipe(ws);
  await reqDone;
  if (overflow) {
    if (!ws.destroyed) ws.destroy();
  } else if (!ws.writableEnded && !ws.destroyed) {
    // Client dropped mid-PATCH: flush whatever is buffered so the persisted
    // offset reflects real bytes on disk.
    ws.end();
  }
  await closed;

  let persisted = start;
  try {
    const st = await fsp.stat(p);
    persisted = Math.max(start, Math.min(st.size, start + Math.min(received, limit)));
    if (st.size > persisted) await fsp.truncate(p, persisted);
  } catch { /* file vanished */ }

  db.prepare('UPDATE uploads SET offset = ?, updated_at = ? WHERE id = ?').run(persisted, Date.now(), row.id);
  row.offset = persisted;
  return { offset: persisted, overflow };
}

async function finalizeUpload(row) {
  let parentId = row.parent_id || '';
  let name = row.filename || 'file';
  if (row.relpath) {
    const resolved = resolveUploadPath(parentId, row.relpath);
    parentId = resolved.parentId;
    name = resolved.name;
  }
  const blob = newBlobName();
  await ensureBlobDir(blob);
  await fsp.rename(tmpPath(row.id), blobPath(blob));
  const node = createFileNode(parentId, name, { size: row.size, blob, mime: row.mime || undefined });
  db.prepare('UPDATE uploads SET complete = 1, offset = size, node_id = ?, updated_at = ? WHERE id = ?').run(node.id, Date.now(), row.id);
  row.complete = 1;
  row.node_id = node.id;
  return node;
}

/* ------------------------------------------------------------------ */

export async function handleCreate(req, res) {
  const lenHeader = req.headers['upload-length'];
  if (lenHeader === undefined) throw badRequest('Header Upload-Length wajib diisi');
  const size = Number(lenHeader);
  if (!Number.isSafeInteger(size) || size < 0) throw badRequest('Upload-Length tidak valid');

  const meta = parseMetadata(req.headers['upload-metadata']);
  const id = crypto.randomUUID();
  const now = Date.now();
  await fsp.writeFile(tmpPath(id), '');
  db.prepare(
    `INSERT INTO uploads (id, size, offset, filename, parent_id, mime, relpath, created_at, updated_at)
     VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?)`
  ).run(id, size, meta.filename || 'file', meta.parentid || '', meta.filetype || null, meta.relpath || null, now, now);

  const row = getUpload(id);

  // creation-with-upload: the first bytes may ride along with the POST.
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (ct === 'application/offset+octet-stream' && req.headers['upload-offset'] !== undefined) {
    if (Number(req.headers['upload-offset']) !== 0) throw badRequest('Upload-Offset awal harus 0');
    if (active.has(id)) throw new HttpError(423, 'Unggahan sedang berjalan');
    active.add(id);
    try {
      const { overflow } = await appendBody(req, row);
      if (overflow) throw tooLarge('Data melebihi Upload-Length');
      if (row.offset === row.size) await finalizeUpload(row);
    } finally {
      active.delete(id);
    }
  } else {
    // Drain any unexpected body so keep-alive connections stay healthy.
    if (!req.readableEnded) req.resume();
    if (size === 0) await finalizeUpload(row);
  }

  res.writeHead(201, {
    'Cache-Control': 'no-store',
    Location: absoluteLocation(req, id),
    'Upload-Offset': String(row.offset),
  });
  res.end();
}

export function handleHead(req, res, id) {
  const row = getUpload(id);
  const offset = row.complete ? row.size : row.offset;
  res.writeHead(200, {
    'Cache-Control': 'no-store',
    'Upload-Offset': String(offset),
    'Upload-Length': String(row.size),
    'Upload-Expires': new Date(row.updated_at + UPLOAD_TTL_MS).toUTCString(),
  });
  res.end();
}

export async function handlePatch(req, res, id) {
  const row = getUpload(id);
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (ct !== 'application/offset+octet-stream') {
    throw new HttpError(415, 'Content-Type harus application/offset+octet-stream');
  }
  const offHeader = req.headers['upload-offset'];
  const off = Number(offHeader);
  if (offHeader === undefined || !Number.isInteger(off) || off < 0) throw badRequest('Upload-Offset tidak valid');

  if (row.complete) {
    res.writeHead(204, { 'Cache-Control': 'no-store', 'Upload-Offset': String(row.size) });
    res.end();
    return;
  }
  if (off !== row.offset) {
    req.resume();
    throw conflict('Offset tidak cocok', { offset: row.offset });
  }
  if (active.has(id)) {
    req.resume();
    throw new HttpError(423, 'Unggahan sedang berjalan');
  }
  if (row.offset >= row.size) {
    req.resume();
    if (!row.complete) await finalizeUpload(row);
    res.writeHead(204, { 'Cache-Control': 'no-store', 'Upload-Offset': String(row.size) });
    res.end();
    return;
  }

  active.add(id);
  try {
    const { offset, overflow } = await appendBody(req, row);
    if (overflow) {
      throw tooLarge('Data melebihi Upload-Length', { offset });
    }
    if (offset === row.size) {
      try {
        await finalizeUpload(row);
      } catch (err) {
        console.error('[tus] finalize failed', err);
        throw new HttpError(500, 'Gagal menyimpan berkas');
      }
    }
    res.writeHead(204, { 'Cache-Control': 'no-store', 'Upload-Offset': String(offset) });
    res.end();
  } finally {
    active.delete(id);
  }
}

export async function handleDelete(req, res, id) {
  const row = db.prepare('SELECT * FROM uploads WHERE id = ?').get(id);
  if (!row) {
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  if (!row.complete) await fsp.unlink(tmpPath(id)).catch(() => {});
  db.prepare('DELETE FROM uploads WHERE id = ?').run(id);
  res.writeHead(204, { 'Cache-Control': 'no-store' });
  res.end();
}

/* ------------------------------------------------------------------ */
/* Housekeeping                                                        */
/* ------------------------------------------------------------------ */

export async function cleanupUploads() {
  const cutoff = Date.now() - UPLOAD_TTL_MS;
  const rows = db.prepare('SELECT * FROM uploads WHERE updated_at < ?').all(cutoff);
  for (const row of rows) {
    if (!row.complete) await fsp.unlink(tmpPath(row.id)).catch(() => {});
    db.prepare('DELETE FROM uploads WHERE id = ?').run(row.id);
  }
  // Orphan part files (crash leftovers not present in DB)
  try {
    for (const f of await fsp.readdir(TMP_DIR)) {
      if (!f.endsWith('.part')) continue;
      const full = `${TMP_DIR}/${f}`;
      const id = f.slice(0, -5);
      if (!db.prepare('SELECT 1 FROM uploads WHERE id = ?').get(id)) {
        await fsp.unlink(full).catch(() => {});
      }
    }
  } catch { /* ignore */ }
  // Expired sessions
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('DELETE FROM login_failures WHERE ts < ?').run(Date.now() - 24 * 3600 * 1000);
}
