import { MAX_JSON_BODY } from './config.js';

export class HttpError extends Error {
  constructor(status, message, extra = null) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const badRequest = (m, extra) => new HttpError(400, m, extra);
export const unauthorized = (m = 'Unauthorized') => new HttpError(401, m);
export const forbidden = (m = 'Forbidden') => new HttpError(403, m);
export const notFound = (m = 'Not found') => new HttpError(404, m);
export const conflict = (m, extra) => new HttpError(409, m, extra);
export const tooLarge = (m, extra) => new HttpError(413, m, extra);

export function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
}

export function sendJson(res, status, data, headers = {}) {
  if (res.headersSent) { res.end(); return; }
  const body = Buffer.from(JSON.stringify(data ?? null));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

export function sendEmpty(res, status, headers = {}) {
  if (res.headersSent) { res.end(); return; }
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end();
}

export function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (!k) continue;
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

export function serializeCookie(name, value, opts = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${opts.path || '/'}`);
  if (opts.maxAge != null) parts.push(`Max-Age=${Math.floor(opts.maxAge)}`);
  if (opts.httpOnly !== false) parts.push('HttpOnly');
  if (opts.secure) parts.push('Secure');
  parts.push(`SameSite=${opts.sameSite || 'Lax'}`);
  return parts.join('; ');
}

export function isHttps(req) {
  if (req.socket && req.socket.encrypted) return true;
  const xf = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return xf === 'https';
}

export function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

export function readBody(req, limit = MAX_JSON_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(tooLarge('Payload terlalu besar'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
    req.on('aborted', () => reject(new HttpError(400, 'Request terputus')));
  });
}

export async function readJson(req) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  const hasCt = ct.includes('application/json');
  if (!hasCt && ct && !ct.startsWith('application/x-www-form-urlencoded') && !ct.startsWith('text/plain')) {
    throw badRequest('Content-Type harus application/json');
  }
  const buf = await readBody(req);
  if (!buf.length) return {};
  if (!hasCt) {
    if (ct) return {};
    throw badRequest('Content-Type harus application/json');
  }
  try {
    const data = JSON.parse(buf.toString('utf8'));
    if (data === null || typeof data !== 'object') throw new Error('not object');
    return data;
  } catch {
    throw badRequest('JSON tidak valid');
  }
}

/** RFC 5987/6266 Content-Disposition value that is safe for any filename. */
export function contentDisposition(filename, type = 'attachment') {
  const clean = String(filename).replace(/[\r\n]/g, ' ').trim() || 'download';
  const ascii = clean.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, "'");
  const encoded = encodeURIComponent(clean).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function queryObj(url) {
  const out = {};
  for (const [k, v] of url.searchParams) out[k] = v;
  return out;
}
