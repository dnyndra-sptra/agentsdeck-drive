import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { db } from './db.js';
import { blobPath } from './config.js';
import { contentDisposition } from './http.js';
import { inlinePreviewType, extOf } from './mime.js';
import { ZipStream } from './zip.js';

/** @returns {null | 'invalid' | {start:number,end:number}} */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m) return null; // multi-range or unknown unit -> serve full body
  const [, s, e] = m;
  if (s === '' && e === '') return 'invalid';
  let start;
  let end;
  if (s === '') {
    const n = Number(e);
    if (!Number.isFinite(n) || n <= 0) return 'invalid';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(s);
    end = e === '' ? size - 1 : Number(e);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return 'invalid';
    if (start > end) return 'invalid';
  }
  if (start >= size || size === 0) return 'invalid';
  end = Math.min(end, size - 1);
  return { start, end };
}

/** Streams a file blob with HTTP range support. Works for downloads and inline previews. */
export async function serveBlob(req, res, node, { inline = false } = {}) {
  if (!node.blob) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Berkas tidak tersedia');
    return;
  }
  const p = blobPath(node.blob);
  let stat;
  try {
    stat = await fsp.stat(p);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Berkas hilang dari penyimpanan');
    return;
  }
  const size = stat.size;
  const inlineType = inline ? inlinePreviewType(node.ext) : null;
  const headers = {
    'Content-Type': inlineType || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Content-Disposition': contentDisposition(node.name, inlineType ? 'inline' : 'attachment'),
    'ETag': `"${node.blob}-${size}"`,
    'Last-Modified': new Date(stat.mtimeMs).toUTCString(),
    'Cache-Control': 'private, max-age=0, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
  };
  if (inlineType) {
    headers['Content-Security-Policy'] = "default-src 'none'; media-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'";
    headers['X-Frame-Options'] = 'SAMEORIGIN';
  }

  const range = parseRange(req.headers.range, size);
  if (range === 'invalid') {
    res.writeHead(416, {
      'Content-Range': `bytes */${size}`,
      'Accept-Ranges': 'bytes',
      'Content-Type': 'text/plain; charset=utf-8',
    });
    res.end('Range tidak valid');
    return;
  }

  let start = 0;
  let end = size - 1;
  let status = 200;
  if (range) {
    start = range.start;
    end = range.end;
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = size === 0 ? 0 : end - start + 1;

  res.writeHead(status, headers);
  if (req.method === 'HEAD' || size === 0) {
    res.end();
    return;
  }
  const stream = fs.createReadStream(p, { start, end, highWaterMark: 512 * 1024 });
  try {
    await pipeline(stream, res);
  } catch {
    // client went away or read error — nothing to do
    res.destroy();
  }
}

/* ------------------------------------------------------------------ */
/* On-the-fly ZIP                                                      */
/* ------------------------------------------------------------------ */

function uniqName(used, name, isDir) {
  const key = name.toLowerCase();
  if (!used.has(key)) {
    used.add(key);
    return name;
  }
  const dot = isDir ? -1 : name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i++) {
    const cand = `${base} (${i})${ext}`;
    if (!used.has(cand.toLowerCase())) {
      used.add(cand.toLowerCase());
      return cand;
    }
  }
}

async function blobStat(blob) {
  try {
    return await fsp.stat(blobPath(blob));
  } catch {
    return null;
  }
}

/**
 * Streams a ZIP archive for a folder (folder + its content) or an arbitrary
 * list of node ids (files and folders). Range is not supported for archives.
 */
export async function serveZip(req, res, { folderId = null, ids = [] }) {
  let archiveName = 'drive.zip';
  /** @type {{name:string, size:number, mtime:number, blob:string}[]} */
  const entries = [];
  const usedTop = new Set();

  async function walkFolder(row, prefix) {
    entries.push({ name: prefix + row.name + '/', dir: true, mtime: row.modified_at });
    const kids = db
      .prepare("SELECT * FROM nodes WHERE parent_id = ? AND deleted_at IS NULL ORDER BY (kind = 'folder') DESC, name COLLATE NOCASE")
      .all(row.id);
    for (const k of kids) {
      if (k.kind === 'folder') {
        await walkFolder(k, prefix + row.name + '/');
      } else {
        const st = await blobStat(k.blob);
        if (!st) continue;
        entries.push({ name: `${prefix}${row.name}/${k.name}`, size: st.size, blob: k.blob, mtime: k.modified_at });
      }
    }
  }

  if (folderId) {
    const row = db.prepare('SELECT * FROM nodes WHERE id = ? AND deleted_at IS NULL').get(folderId);
    if (!row || row.kind !== 'folder') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Folder tidak ditemukan' }));
      return;
    }
    archiveName = `${row.name}.zip`;
    await walkFolder(row, '');
  } else {
    for (const id of ids) {
      const row = db.prepare('SELECT * FROM nodes WHERE id = ? AND deleted_at IS NULL').get(id);
      if (!row) continue;
      if (row.kind === 'folder') {
        // Keep archive tidy: store the folder under its (deduplicated) name.
        const name = uniqName(usedTop, row.name, true);
        const tmpRow = { ...row, name };
        await walkFolder(tmpRow, '');
      } else {
        const st = await blobStat(row.blob);
        if (!st) continue;
        const name = uniqName(usedTop, row.name, false);
        entries.push({ name, size: st.size, blob: row.blob, mtime: row.modified_at });
      }
    }
    if (ids.length === 1) {
      const only = db.prepare('SELECT name FROM nodes WHERE id = ?').get(ids[0]);
      if (only) archiveName = `${only.name}.zip`;
    }
  }

  if (!entries.length) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Tidak ada berkas untuk diunduh' }));
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': contentDisposition(archiveName, 'attachment'),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });

  const zip = new ZipStream(res);
  try {
    for (const e of entries) {
      if (e.dir) {
        await zip.addDir(e.name, e.mtime);
      } else {
        const stream = fs.createReadStream(blobPath(e.blob), { highWaterMark: 1024 * 1024 });
        await zip.addFile(e.name, e.size, e.mtime, stream);
      }
    }
    await zip.finish();
    res.end();
  } catch (err) {
    console.error('[zip]', err);
    if (!res.writableEnded) res.destroy(err instanceof Error ? err : undefined);
  }
}

export { extOf };
