import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import { Router } from './router.js';
import * as auth from './auth.js';
import * as fsvc from './fs-service.js';
import { serveBlob, serveZip } from './transfer.js';
import { ensureThumb } from './thumb.js';
import { getSetting, setSetting, delSetting } from './db.js';
import {
  sendJson, sendEmpty, readJson, HttpError, badRequest, unauthorized, notFound, queryObj, parseCookies, clientIp,
} from './http.js';
import { enqueueCopy, getJob } from './jobs.js';
import * as tus from './tus.js';

/**
 * Log failed authentication attempts for fail2ban (journald -> filter 'agentsdrive').
 * Format is load-bearing: `[auth] failed login ip=<IP> reason=<reason>`.
 */
function logAuthFailure(req, reason) {
  console.log(`[auth] failed login ip=${clientIp(req)} reason=${reason}`);
}

export const PUBLIC_PATHS = new Set([
  '/api/auth/status',
  '/api/auth/login',
]);

export function buildRouter() {
  const r = new Router();

  /* ----------------------------- auth ----------------------------- */

  r.get('/api/auth/status', ({ req, res }) => {
    sendJson(res, 200, auth.authStatus(req));
  });

  r.post('/api/auth/login', async ({ req, res, body }) => {
    try {
      auth.assertNotThrottled(req);
    } catch (e) {
      if (e instanceof HttpError && e.status === 429) logAuthFailure(req, 'throttled');
      throw e;
    }
    const password = typeof body.password === 'string' ? body.password : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!password) throw badRequest('Kata sandi wajib diisi');
    if (!auth.verifyPassword(password)) {
      logAuthFailure(req, 'bad-password');
      auth.recordLoginFailure(req);
      throw new HttpError(401, 'Kata sandi salah');
    }
    if (auth.isTotpEnabled()) {
      if (!code) {
        sendJson(res, 401, {
          error: 'Kode autentikator diperlukan',
          totpRequired: true,
          ticket: auth.makeLoginTicket(req),
        });
        return;
      }
      const secret = Buffer.from(getSetting('totp_secret'), 'base64');
      const isNumeric = /^\d{6}$/.test(code);
      const ok = isNumeric ? !!auth.verifyTotp(secret, code) : auth.consumeRecoveryCode(code);
      if (!ok) {
        logAuthFailure(req, isNumeric ? 'bad-totp' : 'bad-recovery-code');
        auth.recordLoginFailure(req);
        throw new HttpError(401, 'Kode autentikator tidak valid');
      }
    }
    auth.clearLoginFailures(req);
    auth.createSession(req, res);
    sendJson(res, 200, { ok: true });
  });

  r.post('/api/auth/logout', ({ req, res }) => {
    auth.destroySession(req, res);
    sendJson(res, 200, { ok: true });
  });

  r.get('/api/auth/sessions', ({ req, res, session }) => {
    sendJson(res, 200, { sessions: auth.listSessions(session.id) });
  });

  r.delete('/api/auth/sessions/:id', ({ req, res, params, session }) => {
    const ok = auth.revokeSessionByPrefix(params.id, session.id);
    if (!ok) throw notFound('Sesi tidak ditemukan');
    sendJson(res, 200, { ok: true });
  });

  r.post('/api/auth/password', async ({ req, res, body, session }) => {
    const current = String(body.current || '');
    const next = String(body.next || '');
    if (!auth.verifyPassword(current)) {
      logAuthFailure(req, 'bad-current-password');
      throw new HttpError(401, 'Kata sandi saat ini salah');
    }
    auth.validatePasswordStrength(next);
    setSetting('password_hash', auth.hashPassword(next));
    setSetting('password_changed_at', String(Date.now()));
    auth.destroyAllSessions(session.id);
    sendJson(res, 200, { ok: true });
  });

  r.post('/api/auth/totp/setup', ({ req, res }) => {
    if (auth.isTotpEnabled()) throw badRequest('2FA sudah aktif');
    const secret = crypto.randomBytes(20);
    setSetting('totp_pending', secret.toString('base64'));
    sendJson(res, 200, { secret: auth.base32Encode(secret), uri: auth.totpUri(secret) });
  });

  r.post('/api/auth/totp/enable', async ({ req, res, body }) => {
    if (auth.isTotpEnabled()) throw badRequest('2FA sudah aktif');
    const pending = getSetting('totp_pending');
    if (!pending) throw badRequest('Mulai setup 2FA terlebih dahulu');
    const secret = Buffer.from(pending, 'base64');
    const step = auth.verifyTotp(secret, String(body.code || ''));
    if (!step) throw badRequest('Kode tidak cocok, coba lagi');
    setSetting('totp_secret', pending);
    setSetting('totp_enabled', '1');
    setSetting('totp_last_step', String(step));
    delSetting('totp_pending');
    const codes = auth.generateRecoveryCodes(8);
    auth.storeRecoveryCodes(codes);
    sendJson(res, 200, { ok: true, recoveryCodes: codes });
  });

  r.post('/api/auth/totp/disable', async ({ req, res, body }) => {
    if (!auth.verifyPassword(String(body.password || ''))) {
      logAuthFailure(req, 'bad-current-password');
      throw new HttpError(401, 'Kata sandi salah');
    }
    delSetting('totp_enabled');
    delSetting('totp_secret');
    delSetting('totp_last_step');
    delSetting('recovery_codes');
    delSetting('totp_pending');
    sendJson(res, 200, { ok: true });
  });

  /* ------------------------------ fs ------------------------------ */

  r.get('/api/fs/list', ({ res, url }) => {
    const q = queryObj(url);
    sendJson(res, 200, fsvc.listFolder(q.parent || '', { sort: q.sort || 'name', dir: q.dir || 'asc' }));
  });

  r.get('/api/fs/tree', ({ res, url }) => {
    const q = queryObj(url);
    sendJson(res, 200, { folders: fsvc.childFolders(q.parent || '') });
  });

  r.get('/api/fs/node/:id', ({ res, params }) => {
    sendJson(res, 200, fsvc.getNodeInfo(params.id));
  });

  r.post('/api/fs/folder', async ({ res, body }) => {
    const node = fsvc.createFolder(body.parentId || '', body.name);
    sendJson(res, 201, node);
  });

  r.patch('/api/fs/node/:id', async ({ res, params, body }) => {
    sendJson(res, 200, fsvc.renameNode(params.id, body.name));
  });

  r.post('/api/fs/move', async ({ res, body }) => {
    sendJson(res, 200, fsvc.moveNodes(body.ids, body.destId || ''));
  });

  r.post('/api/fs/copy', async ({ res, body }) => {
    sendJson(res, 202, enqueueCopy(body.ids, body.destId || ''));
  });

  r.post('/api/fs/trash', async ({ res, body }) => {
    sendJson(res, 200, fsvc.trashNodes(body.ids));
  });

  r.post('/api/fs/restore', async ({ res, body }) => {
    sendJson(res, 200, fsvc.restoreNodes(body.ids));
  });

  r.post('/api/fs/delete', async ({ res, body }) => {
    sendJson(res, 200, await fsvc.deleteNodesPermanently(body.ids));
  });

  r.get('/api/fs/trash', ({ res }) => {
    sendJson(res, 200, { items: fsvc.listTrash() });
  });

  r.post('/api/fs/trash/empty', async ({ res }) => {
    sendJson(res, 200, await fsvc.emptyTrash());
  });

  r.get('/api/fs/search', ({ res, url }) => {
    const q = queryObj(url);
    sendJson(res, 200, { items: fsvc.searchNodes(q.q || '', Number(q.limit) || 300) });
  });

  r.get('/api/stats', async ({ res }) => {
    sendJson(res, 200, await fsvc.storageStats());
  });

  r.get('/api/jobs/:id', ({ res, params }) => {
    sendJson(res, 200, getJob(params.id));
  });

  /* --------------------- download / preview / zip --------------------- */

  const download = ({ req, res, params }) => {
    const node = fsvc.getLiveNode(params.id);
    if (node.kind !== 'file') throw badRequest('Hanya berkas yang bisa diunduh');
    return serveBlob(req, res, node, { inline: false });
  };
  r.get('/api/fs/download/:id', download);
  r.head('/api/fs/download/:id', download);

  const preview = ({ req, res, params }) => {
    const node = fsvc.getLiveNode(params.id);
    if (node.kind !== 'file') throw badRequest('Hanya berkas yang bisa dipratinjau');
    return serveBlob(req, res, node, { inline: true });
  };
  r.get('/api/fs/preview/:id', preview);
  r.head('/api/fs/preview/:id', preview);

  const thumb = async ({ req, res, params }) => {
    const node = fsvc.getLiveNode(params.id);
    if (node.kind !== 'file') throw notFound();
    const p = await ensureThumb(node);
    if (!p) {
      sendEmpty(res, 404);
      return;
    }
    let stat;
    try { stat = await fsp.stat(p); } catch { sendEmpty(res, 404); return; }
    const etag = `"th-${node.id}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag });
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'image/webp',
      'Content-Length': stat.size,
      ETag: etag,
      'Cache-Control': 'private, max-age=86400',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(p).pipe(res);
  };
  r.get('/api/fs/thumb/:id', thumb);
  r.head('/api/fs/thumb/:id', thumb);

  r.get('/api/fs/zip', async ({ req, res, url }) => {
    const q = queryObj(url);
    const ids = String(q.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
    await serveZip(req, res, { folderId: q.folder || null, ids });
  });

  /* ----------------------------- tus ----------------------------- */

  r.options('/api/tus', ({ req, res }) => tus.handleOptions(req, res));
  r.post('/api/tus', async ({ req, res }) => tus.handleCreate(req, res));
  r.head('/api/tus/:id', ({ req, res, params }) => tus.handleHead(req, res, params.id));
  r.patch('/api/tus/:id', async ({ req, res, params }) => tus.handlePatch(req, res, params.id));
  r.delete('/api/tus/:id', async ({ req, res, params }) => tus.handleDelete(req, res, params.id));

  return r;
}
