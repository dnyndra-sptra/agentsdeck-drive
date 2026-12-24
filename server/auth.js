import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, getSetting, setSetting, delSetting, appSecret } from './db.js';
import { DATA_DIR, SESSION_TTL_MS, LOGIN_TICKET_TTL_MS, APP_NAME } from './config.js';
import {
  parseCookies, serializeCookie, isHttps, clientIp, HttpError,
  unauthorized, badRequest, forbidden,
} from './http.js';

const COOKIE = 'drive_sid';
const ARGON = { memory: 65536, passes: 3, parallelism: 1, tagLength: 32 };
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/* ------------------------------------------------------------------ */
/* Password hashing (Argon2id via Node's built-in crypto)              */
/* ------------------------------------------------------------------ */

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.argon2Sync('argon2id', {
    message: Buffer.from(password, 'utf8'),
    nonce: salt,
    ...ARGON,
  });
  return `argon2id$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored = getSetting('password_hash')) {
  if (!stored) return false;
  try {
    const [, saltB64, hashB64] = stored.split('$');
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.argon2Sync('argon2id', {
      message: Buffer.from(password, 'utf8'),
      nonce: salt,
      tagLength: expected.length,
      memory: ARGON.memory,
      passes: ARGON.passes,
      parallelism: ARGON.parallelism,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function validatePasswordStrength(pw) {
  if (typeof pw !== 'string' || pw.length < 10) throw badRequest('Kata sandi minimal 10 karakter');
  if (pw.length > 256) throw badRequest('Kata sandi terlalu panjang');
}

/* ------------------------------------------------------------------ */
/* TOTP (RFC 6238, SHA1, 6 digits, 30s)                                 */
/* ------------------------------------------------------------------ */

export function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', secret).update(counter).digest();
  const off = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 1000000).padStart(6, '0');
}

/** Returns the matching step (number) or null. Rejects reuse of a code. */
export function verifyTotp(secret, code) {
  const clean = String(code || '').replace(/\D/g, '');
  if (clean.length !== 6 || !secret) return null;
  const now = Math.floor(Date.now() / 30000);
  const last = Number(getSetting('totp_last_step', '0'));
  for (const step of [now - 1, now, now + 1]) {
    const expected = totpAt(secret, step);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) {
      if (step <= last) return null; // replay protection
      setSetting('totp_last_step', String(step));
      return step;
    }
  }
  return null;
}

export function totpUri(secretBuf, account = 'owner') {
  const issuer = encodeURIComponent(APP_NAME);
  const label = `${issuer}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${base32Encode(secretBuf)}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

/* ------------------------------------------------------------------ */
/* Recovery codes                                                      */
/* ------------------------------------------------------------------ */

function sha256(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

export function generateRecoveryCodes(n = 8) {
  const codes = [];
  for (let i = 0; i < n; i++) {
    const bytes = crypto.randomBytes(5);
    const raw = base32Encode(bytes).slice(0, 8);
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export function storeRecoveryCodes(codes) {
  setSetting('recovery_codes', JSON.stringify(codes.map((c) => sha256(String(c).toUpperCase().replace(/[^A-Z2-7]/g, '')))));
}

export function consumeRecoveryCode(code) {
  const stored = getSetting('recovery_codes');
  if (!stored) return false;
  const norm = String(code || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  const hashes = JSON.parse(stored);
  const h = sha256(norm);
  const idx = hashes.indexOf(h);
  if (idx < 0) return false;
  hashes.splice(idx, 1);
  setSetting('recovery_codes', JSON.stringify(hashes));
  return true;
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

export function createSession(req, res) {
  const id = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare(
    'INSERT INTO sessions (id, created_at, last_seen, expires_at, ua, ip) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, now, now, now + SESSION_TTL_MS, String(req.headers['user-agent'] || '').slice(0, 300), clientIp(req));
  res.setHeader(
    'Set-Cookie',
    serializeCookie(COOKIE, id, { maxAge: SESSION_TTL_MS / 1000, secure: isHttps(req), sameSite: 'Lax', path: '/' })
  );
  return { id, created_at: now, expires_at: now + SESSION_TTL_MS };
}

export function clearSessionCookie(req, res) {
  res.setHeader('Set-Cookie', serializeCookie(COOKIE, '', { maxAge: 0, secure: isHttps(req), sameSite: 'Lax', path: '/' }));
}

export function getSession(req) {
  const sid = parseCookies(req)[COOKIE];
  if (!sid) return null;
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sid);
  if (!row) return null;
  const now = Date.now();
  if (row.expires_at <= now) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
    return null;
  }
  if (now - row.last_seen > 60_000) {
    db.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?').run(now, sid);
  }
  return { id: row.id, created_at: row.created_at, last_seen: now, expires_at: row.expires_at };
}

export function destroySession(req, res) {
  const sid = parseCookies(req)[COOKIE];
  if (sid) db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
  clearSessionCookie(req, res);
}

export function destroyAllSessions(exceptId = null) {
  if (exceptId) db.prepare('DELETE FROM sessions WHERE id != ?').run(exceptId);
  else db.prepare('DELETE FROM sessions').run();
}

export function listSessions(currentId) {
  return db.prepare('SELECT id, created_at, last_seen, expires_at, ua, ip FROM sessions ORDER BY last_seen DESC').all()
    .map((s) => ({
      id: s.id.slice(0, 6) + '…',
      current: s.id === currentId,
      created_at: s.created_at,
      last_seen: s.last_seen,
      expires_at: s.expires_at,
      ua: s.ua || '',
      ip: s.ip || '',
    }));
}

export function revokeSessionByPrefix(prefix, currentId) {
  const rows = db.prepare('SELECT id FROM sessions').all();
  for (const r of rows) {
    if (r.id !== currentId && r.id.startsWith(prefix.replace(/…$/, ''))) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(r.id);
      return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Signed short-lived login tickets (between password and TOTP step)   */
/* ------------------------------------------------------------------ */

function sign(payload) {
  return crypto.createHmac('sha256', appSecret()).update(payload).digest('base64url');
}

export function makeLoginTicket(req) {
  const payload = Buffer.from(
    JSON.stringify({ t: 'totp', exp: Date.now() + LOGIN_TICKET_TTL_MS, ip: clientIp(req) })
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function checkLoginTicket(req, ticket) {
  if (typeof ticket !== 'string') return false;
  const [payload, mac] = ticket.split('.');
  if (!payload || !mac) return false;
  const expected = sign(payload);
  if (mac.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.t === 'totp' && data.exp > Date.now() && data.ip === clientIp(req);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Login throttling                                                    */
/* ------------------------------------------------------------------ */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;

export function assertNotThrottled(req) {
  const ip = clientIp(req);
  const since = Date.now() - WINDOW_MS;
  const row = db.prepare('SELECT COUNT(*) AS n FROM login_failures WHERE ip = ? AND ts > ?').get(ip, since);
  if (row.n >= MAX_FAILS) {
    const oldest = db.prepare('SELECT MIN(ts) AS t FROM login_failures WHERE ip = ? AND ts > ?').get(ip, since);
    const wait = Math.max(1, Math.ceil((oldest.t + WINDOW_MS - Date.now()) / 1000));
    throw new HttpError(429, 'Terlalu banyak percobaan. Coba lagi nanti.', { retryAfter: wait });
  }
}

export function recordLoginFailure(req) {
  const ip = clientIp(req);
  db.prepare('INSERT INTO login_failures (ip, ts) VALUES (?, ?)').run(ip, Date.now());
  db.prepare('DELETE FROM login_failures WHERE ts < ?').run(Date.now() - WINDOW_MS * 4);
}

export function clearLoginFailures(req) {
  db.prepare('DELETE FROM login_failures WHERE ip = ?').run(clientIp(req));
}

/* ------------------------------------------------------------------ */
/* State helpers                                                       */
/* ------------------------------------------------------------------ */

export function isTotpEnabled() {
  return getSetting('totp_enabled') === '1' && !!getSetting('totp_secret');
}

export function authStatus(req) {
  return {
    authenticated: !!getSession(req),
    hasPassword: !!getSetting('password_hash'),
    totpEnabled: isTotpEnabled(),
  };
}

/** Ensures an initial password exists; returns the plaintext if it was just created. */
export function ensureInitialPassword() {
  if (getSetting('password_hash')) return null;
  const pw = crypto.randomBytes(15).toString('base64url').slice(0, 20);
  setSetting('password_hash', hashPassword(pw));
  setSetting('password_changed_at', String(Date.now()));
  try {
    const f = path.join(DATA_DIR, 'initial-password.txt');
    fs.writeFileSync(f, pw + '\n', { mode: 0o600 });
  } catch { /* ignore */ }
  return pw;
}

export { COOKIE };
