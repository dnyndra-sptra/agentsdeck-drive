import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { db, tx } from './db.js';
import { BLOB_DIR, blobPath, thumbPath } from './config.js';
import { badRequest, notFound, conflict } from './http.js';
import { extOf, mimeOf } from './mime.js';

export const ROOT_ID = '';

/* ------------------------------------------------------------------ */
/* Names                                                               */
/* ------------------------------------------------------------------ */

const RESERVED = new Set(['.', '..']);

export function sanitizeName(input) {
  if (typeof input !== 'string') throw badRequest('Nama tidak valid');
  const name = input.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/[. ]+$/g, '');
  if (!name || RESERVED.has(name)) throw badRequest('Nama tidak valid');
  if (/[\/\\]/.test(name)) throw badRequest('Nama tidak boleh mengandung / atau \\');
  if (Buffer.byteLength(name, 'utf8') > 255) throw badRequest('Nama terlalu panjang (maks 255 byte)');
  return name;
}

/** Make an arbitrary (possibly hostile) upload filename safe. */
export function cleanUploadName(input) {
  let n = String(input || 'file')
    .normalize('NFC')
    .replace(/[\/\\]/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/[. ]+$/g, '');
  if (!n || RESERVED.has(n)) n = 'file';
  if (Buffer.byteLength(n, 'utf8') > 255) {
    const ext = extOf(n);
    const suffix = ext ? '.' + ext : '';
    while (Buffer.byteLength(n, 'utf8') > 255) n = n.slice(0, -1);
    n = n + (suffix && !n.toLowerCase().endsWith(suffix) ? suffix : '');
  }
  return n;
}

export function splitExt(name) {
  const ext = extOf(name);
  if (!ext) return { base: name, ext: '', extPart: '' };
  return { base: name.slice(0, name.length - ext.length - 1), ext, extPart: name.slice(name.length - ext.length - 1) };
}

export function nameTaken(parentId, name, excludeId = null) {
  const row = db
    .prepare(
      `SELECT id FROM nodes WHERE parent_id = ? AND deleted_at IS NULL AND name = ? COLLATE NOCASE ${excludeId ? 'AND id != ?' : ''} LIMIT 1`
    )
    .get(...(excludeId ? [parentId, name, excludeId] : [parentId, name]));
  return !!row;
}

export function uniqueName(parentId, name, kind, excludeId = null) {
  if (!nameTaken(parentId, name, excludeId)) return name;
  const { base, extPart } = splitExt(name);
  for (let i = 1; i < 100000; i++) {
    const cand = kind === 'file' && extPart ? `${base} (${i})${extPart}` : `${name} (${i})`;
    if (!nameTaken(parentId, cand, excludeId)) return cand;
  }
  return `${name} (${Date.now()})`;
}

/* ------------------------------------------------------------------ */
/* Row helpers                                                         */
/* ------------------------------------------------------------------ */

export function publicNode(row, extra = {}) {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    kind: row.kind,
    size: row.size,
    ext: row.ext || '',
    mime: row.mime || '',
    createdAt: row.created_at,
    modifiedAt: row.modified_at,
    ...extra,
  };
}

export function getNodeRow(id) {
  if (typeof id !== 'string' || !id) throw notFound('Item tidak ditemukan');
  const row = db.prepare('SELECT * FROM nodes WHERE id = ?').get(id);
  if (!row) throw notFound('Item tidak ditemukan');
  return row;
}

export function getLiveNode(id) {
  const row = getNodeRow(id);
  if (row.deleted_at) throw notFound('Item ada di Sampah');
  return row;
}

export function requireLiveFolder(id) {
  if (id === ROOT_ID || id == null) return null;
  const row = getLiveNode(id);
  if (row.kind !== 'folder') throw badRequest('Tujuan bukan folder');
  return row;
}

/** Chain of folders from root to the given folder id (inclusive). */
export function ancestorsOf(folderId) {
  const chain = [];
  let cur = folderId;
  let guard = 0;
  while (cur && guard++ < 500) {
    const row = db.prepare('SELECT id, parent_id, name FROM nodes WHERE id = ?').get(cur);
    if (!row) break;
    chain.push({ id: row.id, name: row.name, kind: 'folder' });
    cur = row.parent_id;
  }
  return chain.reverse();
}

export function pathOf(folderId) {
  const chain = ancestorsOf(folderId);
  return '/' + chain.map((c) => c.name).join('/');
}

/** True when `maybeAncestor` is `id` itself or lies on its parent chain. */
export function isSelfOrAncestor(maybeAncestor, id) {
  let cur = id;
  let guard = 0;
  while (cur && guard++ < 500) {
    if (cur === maybeAncestor) return true;
    const row = db.prepare('SELECT parent_id FROM nodes WHERE id = ?').get(cur);
    if (!row) break;
    cur = row.parent_id;
  }
  return false;
}

function descendantIds(id) {
  return db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM nodes WHERE id = ?
         UNION ALL
         SELECT n.id FROM nodes n JOIN sub s ON n.parent_id = s.id
       ) SELECT id FROM sub`
    )
    .all(id)
    .map((r) => r.id);
}

/* ------------------------------------------------------------------ */
/* Listing / search                                                    */
/* ------------------------------------------------------------------ */

const SORT_SQL = {
  name: 'name COLLATE NOCASE',
  modified: 'modified_at',
  size: 'size',
  type: "CASE kind WHEN 'folder' THEN '' ELSE COALESCE(ext,'') END",
  created: 'created_at',
};

export function listFolder(parentId, { sort = 'name', dir = 'asc' } = {}) {
  const parent = parentId ? getLiveNode(parentId) : null;
  if (parent && parent.kind !== 'folder') throw badRequest('Bukan folder');
  const col = SORT_SQL[sort] || SORT_SQL.name;
  const d = String(dir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  const rows = db
    .prepare(
      `SELECT * FROM nodes WHERE parent_id = ? AND deleted_at IS NULL ORDER BY (kind = 'folder') DESC, ${col} ${d}, name COLLATE NOCASE ASC`
    )
    .all(parentId || '');
  const ancestors = parent ? ancestorsOf(parent.id).slice(0, -1) : []; // parent chain only (exclude the folder itself)
  return {
    folder: parent
      ? { id: parent.id, name: parent.name, parentId: parent.parent_id, ancestors }
      : { id: ROOT_ID, name: '', parentId: null, ancestors: [] },
    items: rows.map((r) => publicNode(r, { path: null })),
  };
}

export function childFolders(parentId) {
  return db
    .prepare(
      "SELECT id, name, parent_id FROM nodes WHERE parent_id = ? AND deleted_at IS NULL AND kind = 'folder' ORDER BY name COLLATE NOCASE"
    )
    .all(parentId || '')
    .map((r) => ({ id: r.id, name: r.name, parentId: r.parent_id, hasChildren: hasChildFolder(r.id) }));
}

function hasChildFolder(id) {
  return !!db
    .prepare("SELECT 1 FROM nodes WHERE parent_id = ? AND deleted_at IS NULL AND kind = 'folder' LIMIT 1")
    .get(id);
}

export function searchNodes(q, limit = 300) {
  const term = String(q || '').trim();
  if (!term) return [];
  const like = '%' + term.replace(/[\\%_]/g, '\\$&') + '%';
  const rows = db
    .prepare(
      `SELECT * FROM nodes WHERE deleted_at IS NULL AND name LIKE ? ESCAPE '\\'
       ORDER BY (kind = 'folder') DESC, modified_at DESC LIMIT ?`
    )
    .all(like, Math.min(Number(limit) || 300, 500));
  return rows.map((r) => publicNode(r, { path: pathOf(r.parent_id) }));
}

export function listTrash() {
  const rows = db.prepare('SELECT * FROM nodes WHERE deleted_at IS NOT NULL AND trashed_top = 1 ORDER BY deleted_at DESC').all();
  return rows.map((r) =>
    publicNode(r, {
      deletedAt: r.deleted_at,
      deletedFrom: r.deleted_from || '',
      deletedFromPath: r.deleted_from ? pathOf(r.deleted_from) : '/',
    })
  );
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export function createFolder(parentId, rawName) {
  const parent = requireLiveFolder(parentId);
  const name = sanitizeName(rawName);
  const pid = parent ? parent.id : '';
  if (nameTaken(pid, name)) throw conflict('Nama sudah dipakai', { suggestion: uniqueName(pid, name, 'folder') });
  const now = Date.now();
  const id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO nodes (id, parent_id, name, kind, size, ext, created_at, modified_at) VALUES (?, ?, ?, 'folder', 0, '', ?, ?)"
  ).run(id, pid, name, now, now);
  return publicNode(getNodeRow(id));
}

export function renameNode(id, rawName) {
  const node = getLiveNode(id);
  const name = sanitizeName(rawName);
  if (name === node.name) return publicNode(node);
  if (nameTaken(node.parent_id, name, node.id)) {
    throw conflict('Nama sudah dipakai di folder ini', { suggestion: uniqueName(node.parent_id, name, node.kind, node.id) });
  }
  const now = Date.now();
  const ext = node.kind === 'file' ? extOf(name) : '';
  const mime = node.kind === 'file' ? mimeOf(name) : null;
  db.prepare('UPDATE nodes SET name = ?, ext = ?, mime = ?, modified_at = ? WHERE id = ?').run(name, ext, mime, now, id);
  return publicNode(getNodeRow(id));
}

function topLevelSelection(ids) {
  const live = [...new Set(ids)].filter((id) => {
    try { return !!getNodeRow(id); } catch { return false; }
  });
  return live.filter((id) => !live.some((other) => other !== id && isSelfOrAncestor(other, id)));
}

export function moveNodes(ids, destId) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Tidak ada item dipilih');
  const dest = requireLiveFolder(destId);
  const destPid = dest ? dest.id : '';
  const items = topLevelSelection(ids);
  if (!items.length) throw notFound('Item tidak ditemukan');
  const used = new Set();
  return tx(() => {
    const out = [];
    for (const id of items) {
      const node = getLiveNode(id);
      if (node.kind === 'folder' && isSelfOrAncestor(node.id, destPid)) {
        throw badRequest(`Tidak bisa memindahkan "${node.name}" ke dalam dirinya sendiri`);
      }
      if (node.parent_id === destPid) continue;
      let name = node.name;
      if (nameTaken(destPid, name) || used.has(name.toLowerCase())) {
        name = uniqueName(destPid, name, node.kind);
      }
      used.add(name.toLowerCase());
      db.prepare('UPDATE nodes SET parent_id = ?, name = ?, modified_at = ? WHERE id = ?').run(destPid, name, Date.now(), id);
      out.push(publicNode(getNodeRow(id)));
    }
    return { moved: out, destId: destPid };
  });
}

export function trashNodes(ids) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Tidak ada item dipilih');
  const items = topLevelSelection(ids);
  const now = Date.now();
  let count = 0;
  tx(() => {
    for (const id of items) {
      const node = getLiveNode(id);
      const op = crypto.randomUUID();
      const sub = descendantIds(id);
      const upd = db.prepare(
        'UPDATE nodes SET deleted_at = ?, trash_op = ?, trashed_top = ?, deleted_from = ? WHERE id = ? AND deleted_at IS NULL'
      );
      for (const sid of sub) {
        upd.run(now, op, sid === id ? 1 : 0, sid === id ? node.parent_id : null, sid);
      }
      count++;
    }
  });
  return { trashed: count };
}

export function restoreNodes(ids) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Tidak ada item dipilih');
  const restored = [];
  tx(() => {
    for (const id of new Set(ids)) {
      const node = db.prepare('SELECT * FROM nodes WHERE id = ?').get(id);
      if (!node || !node.deleted_at) continue;
      if (!node.trashed_top) continue; // only top-level trash entries are restorable from the UI
      let dest = '';
      if (node.deleted_from) {
        const parent = db.prepare('SELECT * FROM nodes WHERE id = ?').get(node.deleted_from);
        if (parent && !parent.deleted_at && parent.kind === 'folder') dest = parent.id;
      }
      // If the original name is taken in the destination, pick a free one.
      const clash = db
        .prepare('SELECT 1 FROM nodes WHERE parent_id = ? AND deleted_at IS NULL AND name = ? COLLATE NOCASE AND id != ?')
        .get(dest, node.name, id);
      let name = node.name;
      if (clash) {
        const { base, extPart } = splitExt(name);
        const taken = (n) =>
          !!db.prepare('SELECT 1 FROM nodes WHERE parent_id = ? AND deleted_at IS NULL AND name = ? COLLATE NOCASE AND id != ?').get(dest, n, id);
        for (let i = 1; ; i++) {
          const cand = node.kind === 'file' && extPart ? `${base} (${i})${extPart}` : `${name} (${i})`;
          if (!taken(cand)) { name = cand; break; }
        }
      }
      // Restore the top node at its destination first (its subtree rows must
      // keep their own parent/name, so they are only un-flagged below).
      db.prepare(
        'UPDATE nodes SET deleted_at = NULL, trash_op = NULL, trashed_top = 0, deleted_from = NULL, parent_id = ?, name = ?, modified_at = ? WHERE id = ?'
      ).run(dest, name, Date.now(), id);
      db.prepare(
        'UPDATE nodes SET deleted_at = NULL, trash_op = NULL, trashed_top = 0, deleted_from = NULL WHERE trash_op = ? AND deleted_at IS NOT NULL AND id != ?'
      ).run(node.trash_op, id);
      restored.push({ id, name, parentId: dest });
    }
  });
  return { restored };
}

function unlinkQuiet(p) {
  return fsp.unlink(p).catch(() => {});
}

/** Removes rows + blobs for the given node ids (including descendants). */
async function purgeSubtree(ids) {
  const blobs = new Set();
  let freed = 0;
  let count = 0;
  await tx(() => {
    for (const id of ids) {
      for (const sid of descendantIds(id)) {
        const row = db.prepare('SELECT id, blob, size FROM nodes WHERE id = ?').get(sid);
        if (!row) continue;
        if (row.blob) {
          blobs.add(row.blob);
          freed += row.size || 0;
        }
        db.prepare('DELETE FROM nodes WHERE id = ?').run(sid);
        count++;
      }
    }
  });
  // If another live row still references a blob, keep the file.
  for (const blob of blobs) {
    const ref = db.prepare('SELECT 1 FROM nodes WHERE blob = ? LIMIT 1').get(blob);
    if (!ref) await unlinkQuiet(blobPath(blob));
  }
  const rows = db.prepare('SELECT id FROM nodes WHERE deleted_at IS NOT NULL').all();
  void rows;
  return { freed, count };
}

export async function deleteNodesPermanently(ids) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Tidak ada item dipilih');
  // Only top-level items of the selection (skip descendants of other selected items),
  // regardless of whether they are in the trash.
  const existing = [...new Set(ids)].filter((id) => !!db.prepare('SELECT 1 FROM nodes WHERE id = ?').get(id));
  const tops = existing.filter((id) => !existing.some((o) => o !== id && isSelfOrAncestor(o, id)));
  const idsToPurge = new Set(tops);
  // Remove any orphaned trash rows whose parent chain vanished (defensive cleanup).
  const res = await purgeSubtree([...idsToPurge]);
  for (const id of tops) {
    await unlinkQuiet(thumbPath(id));
    await unlinkQuiet(thumbPath(id, 'jpg'));
  }
  // Clean thumbnails for descendants too (cheap directory scan is avoided; ignore leftovers).
  return res;
}

export async function emptyTrash() {
  const rows = db.prepare('SELECT id, blob, size FROM nodes WHERE deleted_at IS NOT NULL').all();
  const blobs = new Set();
  let freed = 0;
  await tx(() => {
    for (const r of rows) {
      if (r.blob) {
        blobs.add(r.blob);
        freed += r.size || 0;
      }
      db.prepare('DELETE FROM nodes WHERE id = ?').run(r.id);
    }
  });
  for (const blob of blobs) await unlinkQuiet(blobPath(blob));
  return { freed, count: rows.length };
}

/* ------------------------------------------------------------------ */
/* Info / stats                                                        */
/* ------------------------------------------------------------------ */

export function getNodeInfo(id) {
  const node = getNodeRow(id);
  const ancestors = node.parent_id ? ancestorsOf(node.parent_id) : [];
  const info = publicNode(node, {
    path: pathOf(node.parent_id),
    ancestors,
    trashed: !!node.deleted_at,
    deletedAt: node.deleted_at || null,
  });
  if (node.kind === 'folder') {
    const agg = db
      .prepare(
        `WITH RECURSIVE sub(id) AS (
           SELECT id FROM nodes WHERE id = ?
           UNION ALL
           SELECT n.id FROM nodes n JOIN sub s ON n.parent_id = s.id
         )
         SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN kind = 'file' THEN size ELSE 0 END), 0) AS bytes
         FROM nodes WHERE id IN (SELECT id FROM sub) AND id != ?`
      )
      .get(id, id);
    info.childCount = agg.total;
    info.totalSize = agg.bytes;
    info.path = ancestors.length ? '/' + ancestors.map((a) => a.name).join('/') : '/';
  } else {
    info.path = '/' + ancestors.map((a) => a.name).join('/');
  }
  return info;
}

export async function storageStats() {
  const live = db
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN kind = 'file' THEN size ELSE 0 END), 0) AS bytes FROM nodes WHERE deleted_at IS NULL")
    .get();
  const trashed = db
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN kind = 'file' THEN size ELSE 0 END), 0) AS bytes FROM nodes WHERE deleted_at IS NOT NULL")
    .get();
  const folders = db.prepare("SELECT COUNT(*) AS n FROM nodes WHERE deleted_at IS NULL AND kind = 'folder'").get();
  let disk = null;
  try {
    const s = await fsp.statfs(BLOB_DIR);
    disk = {
      total: s.blocks * s.bsize,
      free: s.bavail * s.bsize,
      used: (s.blocks - s.bfree) * s.bsize,
    };
  } catch { /* ignore */ }
  return {
    items: live.n,
    folders: folders.n,
    usedBytes: live.bytes,
    trashItems: trashed.n,
    trashBytes: trashed.bytes,
    disk,
  };
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

export function newBlobName() {
  return crypto.randomBytes(16).toString('hex');
}

export async function ensureBlobDir(blob) {
  await fsp.mkdir(`${BLOB_DIR}/${blob.slice(0, 2)}`, { recursive: true });
}

/**
 * Registers a finished blob as a file node. If the target folder disappeared
 * (deleted while uploading), the file lands at the root instead.
 */
export function createFileNode(parentId, rawName, { size, blob, mime }) {
  let pid = parentId || '';
  if (pid) {
    const p = db.prepare('SELECT * FROM nodes WHERE id = ?').get(pid);
    if (!p || p.deleted_at || p.kind !== 'folder') pid = '';
  }
  const name = uniqueName(pid, cleanUploadName(rawName), 'file');
  const ext = extOf(name);
  const now = Date.now();
  const id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO nodes (id, parent_id, name, kind, size, mime, blob, ext, created_at, modified_at) VALUES (?, ?, ?, 'file', ?, ?, ?, ?, ?, ?)"
  ).run(id, pid, name, size, mime || mimeOf(name), blob, ext, now, now);
  return publicNode(getNodeRow(id));
}

/** Resolves (and creates) a chain of folders from a relative path. */
export function resolveUploadPath(parentId, relPath) {
  const parts = String(relPath || '')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..')
    .map((s) => cleanUploadName(s));
  if (!parts.length) return { parentId: parentId || '', name: 'file' };
  const name = parts.pop();
  let pid = parentId || '';
  for (const segment of parts) {
    const folderName = segment;
    const existing = db
      .prepare("SELECT id FROM nodes WHERE parent_id = ? AND deleted_at IS NULL AND kind = 'folder' AND name = ? COLLATE NOCASE")
      .get(pid, folderName);
    if (existing) {
      pid = existing.id;
    } else {
      const id = crypto.randomUUID();
      const now = Date.now();
      db.prepare("INSERT INTO nodes (id, parent_id, name, kind, size, ext, created_at, modified_at) VALUES (?, ?, ?, 'folder', 0, '', ?, ?)").run(
        id, pid, folderName, now, now
      );
      pid = id;
    }
  }
  return { parentId: pid, name };
}

export function fsExistsSync(p) {
  return fs.existsSync(p);
}
