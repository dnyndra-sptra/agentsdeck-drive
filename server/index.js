import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT, HOST, WEB_DIR, DATA_DIR, APP_NAME } from './config.js';
import { securityHeaders, sendJson, sendEmpty, HttpError, unauthorized, readJson, isHttps } from './http.js';
import { buildRouter, PUBLIC_PATHS } from './api.js';
import * as auth from './auth.js';
import { cleanupUploads } from './tus.js';
import { cleanupJobs } from './jobs.js';

const router = buildRouter();
const startedAt = Date.now();

const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self' blob:; " +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  let rel = pathname;
  try { rel = decodeURIComponent(pathname); } catch { /* keep raw */ }
  if (rel.includes('\0')) { sendEmpty(res, 400); return; }

  const isAsset = rel.startsWith('/assets/');
  // Only serve existing files from WEB_DIR; everything else falls back to the SPA shell.
  let filePath = null;
  if (rel !== '/') {
    const candidate = path.resolve(WEB_DIR, '.' + rel);
    if (candidate.startsWith(WEB_DIR + path.sep)) {
      try {
        const st = await fsp.stat(candidate);
        if (st.isFile()) filePath = candidate;
      } catch { /* fall through to index.html */ }
    }
  }

  if (filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const stat = await fsp.stat(filePath);
    const headers = {
      'Content-Type': STATIC_TYPES[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    };
    if (ext === '.html') headers['Content-Security-Policy'] = CSP;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  // SPA shell
  const indexPath = path.join(WEB_DIR, 'index.html');
  let html;
  try {
    html = await fsp.readFile(indexPath);
  } catch {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Frontend belum di-build. Jalankan: npm run build di web/.');
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': html.length,
    'Cache-Control': 'no-cache',
    'Content-Security-Policy': CSP,
  });
  res.end(req.method === 'HEAD' ? undefined : html);
}

function isMutating(method) {
  return method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE';
}

function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  try {
    const o = new URL(origin);
    if (o.host !== req.headers.host) throw new HttpError(403, 'Origin tidak diizinkan');
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(403, 'Origin tidak diizinkan');
  }
}

async function handle(req, res) {
  securityHeaders(res);
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = (req.method || 'GET').toUpperCase();

  if (!pathname.startsWith('/api/')) {
    await serveStatic(req, res, pathname);
    return;
  }

  if (pathname.startsWith('/api/tus')) {
    res.setHeader('Tus-Resumable', '1.0.0');
    res.setHeader('Tus-Version', '1.0.0');
    res.setHeader('Tus-Extension', 'creation,creation-with-upload,termination,expiration');
  }

  const m = router.match(method, pathname);
  if (!m) throw new HttpError(404, 'Endpoint tidak ditemukan');
  if (m.methodNotAllowed) throw new HttpError(405, 'Method tidak didukung');

  const ctx = { req, res, url, method, params: m.params, body: null, session: null };

  const isPublic = PUBLIC_PATHS.has(pathname) || (method === 'OPTIONS' && pathname === '/api/tus');
  if (!isPublic) {
    const session = auth.getSession(req);
    if (!session) throw unauthorized('Sesi tidak aktif. Silakan masuk kembali.');
    ctx.session = session;
  }

  if (isMutating(method)) {
    checkOrigin(req);
    if (!pathname.startsWith('/api/tus')) {
      ctx.body = await readJson(req);
    }
  }

  await m.handler(ctx);

  if (!res.headersSent && !res.writableEnded) {
    sendEmpty(res, 204);
  }
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (res.headersSent) {
      if (!res.writableEnded) res.destroy();
      return;
    }
    if (err instanceof HttpError) {
      const headers = {};
      if (err.extra && err.extra.retryAfter) headers['Retry-After'] = String(err.extra.retryAfter);
      const payload = { error: err.message, ...(err.extra || {}) };
      delete payload.retryAfter;
      sendJson(res, err.status, payload, headers);
      return;
    }
    console.error('[error]', req.method, req.url, err);
    sendJson(res, 500, { error: 'Terjadi kesalahan pada server' });
  });
});

// Large uploads / downloads must never be cut off by Node's default timeouts.
server.requestTimeout = 0;
server.headersTimeout = 60_000;
server.keepAliveTimeout = 65_000;
server.timeout = 0;

/* ----------------------------- startup ----------------------------- */

const initialPw = auth.ensureInitialPassword();
server.listen(PORT, HOST, () => {
  console.log(`[${APP_NAME}] listening on http://${HOST}:${PORT}`);
  if (initialPw) {
    console.log(`[${APP_NAME}] Initial password generated: ${initialPw}`);
    console.log(`[${APP_NAME}] (also written to ${path.join(DATA_DIR, 'initial-password.txt')})`);
  }
});

const sweep = async () => {
  try {
    await cleanupUploads();
    cleanupJobs();
  } catch (e) {
    console.error('[sweep]', e);
  }
};
setTimeout(sweep, 5_000);
setInterval(sweep, 30 * 60 * 1000).unref();

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    console.log(`[${APP_NAME}] shutting down (${sig})`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
