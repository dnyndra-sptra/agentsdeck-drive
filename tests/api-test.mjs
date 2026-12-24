// Uji API end-to-end (77 asersi): auth, 2FA, folder/berkas, rename/move/copy,
// trash, tus upload + resume, range download, ZIP, pencarian.
//
// Pemakaian (SERVER HARUS BARU / DATA KOSONG — tes ini menulis & menghapus data):
//   npm start                                # terminal 1
//   npm test                                 # terminal 2 (default http://127.0.0.1:8090)
//
// Variabel opsional:
//   BASE=http://127.0.0.1:8090        alamat server
//   PW_FILE=./data/initial-password.txt  file kata sandi awal
//   WORK=/tmp/agentsdeck-test          folder kerja sementara
// Butuh perintah `unzip` tersedia di PATH (Linux/macOS).
import fs from 'node:fs';
import os from 'node:os';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const BASE = process.env.BASE || 'http://127.0.0.1:8090';
const WORK = process.env.WORK || path.join(os.tmpdir(), 'agentsdeck-drive-test');
const PW = fs.readFileSync(
  process.env.PW_FILE || path.join(import.meta.dirname, '..', 'data', 'initial-password.txt'),
  'utf8'
).trim();
await fsp.rm(WORK, { recursive: true, force: true });
await fsp.mkdir(WORK, { recursive: true });

let cookie = '';
let passed = 0;
let failed = 0;
function ok(cond, label) {
  if (cond) { passed++; console.log(`  ok   ${label}`); }
  else { failed++; console.log(`  FAIL ${label}`); }
}
function authHeaders(extra = {}) {
  return { ...(cookie ? { cookie } : {}), ...extra };
}
async function api(method, p, body, raw = false) {
  const res = await fetch(BASE + p, {
    method,
    headers: authHeaders(body !== undefined ? { 'content-type': 'application/json' } : {}),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

async function login(password, code) {
  const res = await fetch(BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(code ? { password, code } : { password }),
  });
  const data = await res.json().catch(() => null);
  const sc = res.headers.getSetCookie?.() || [];
  if (res.status === 200 && sc.length) cookie = sc[0].split(';')[0];
  return { status: res.status, data };
}

console.log('== auth ==');
{
  const bad = await login('wrong-password');
  ok(bad.status === 401, 'wrong password rejected (401)');
  const good = await login(PW);
  ok(good.status === 200 && cookie.startsWith('drive_sid='), 'login sets cookie');
  const st = await api('GET', '/api/auth/status');
  ok(st.data.authenticated === true, 'status authenticated');
  const anon = await fetch(BASE + '/api/fs/list');
  ok(anon.status === 401, 'list without cookie rejected (401)');
}

console.log('== folders & listing ==');
let docs, sub;
{
  const a = await api('POST', '/api/fs/folder', { parentId: '', name: 'Dokumen' });
  ok(a.status === 201 && a.data.kind === 'folder', 'create root folder');
  docs = a.data.id;
  const dup = await api('POST', '/api/fs/folder', { parentId: '', name: 'dokumen' });
  ok(dup.status === 409 && dup.data.suggestion, 'duplicate folder name -> 409 with suggestion');
  const b = await api('POST', '/api/fs/folder', { parentId: docs, name: 'Proyek' });
  ok(b.status === 201, 'create nested folder');
  sub = b.data.id;
  const bad = await api('POST', '/api/fs/folder', { parentId: '', name: '../etc' });
  ok(bad.status === 400, 'name with ../ rejected');
  const bad2 = await api('POST', '/api/fs/folder', { parentId: docs, name: 'a/b' });
  ok(bad2.status === 400, 'name with slash rejected');
  const list = await api('GET', `/api/fs/list?parent=${docs}`);
  ok(list.data.folder.id === docs && list.data.folder.ancestors.length === 0, 'root-level folder has empty parent chain');
  const listSub = await api('GET', `/api/fs/list?parent=${sub}`);
  ok(listSub.data.folder.ancestors.length === 1 && listSub.data.folder.ancestors[0].id === docs, 'nested folder returns ancestors chain');
  ok(list.data.items.some((i) => i.id === sub && i.kind === 'folder'), 'nested folder listed');
  const tree = await api('GET', '/api/fs/tree?parent=');
  ok(tree.data.folders.some((f) => f.id === docs), 'tree root lists folder');
  const info = await api('GET', `/api/fs/node/${docs}`);
  ok(info.data.path === '/' && info.data.childCount === 1, 'node info location + childCount');
  const infoSub = await api('GET', `/api/fs/node/${sub}`);
  ok(infoSub.data.path === '/Dokumen' && infoSub.data.ancestors[0].name === 'Dokumen', 'nested folder location chain');
}

console.log('== tus upload (chunked, resume) ==');
async function tusCreate({ name, size, parentId, relpath, filetype }) {
  const md = [
    `filename ${Buffer.from(name).toString('base64')}`,
    `parentId ${Buffer.from(parentId || '').toString('base64')}`,
    ...(relpath ? [`relpath ${Buffer.from(relpath).toString('base64')}`] : []),
    ...(filetype ? [`filetype ${Buffer.from(filetype).toString('base64')}`] : []),
  ].join(',');
  const res = await fetch(BASE + '/api/tus', {
    method: 'POST',
    headers: authHeaders({ 'Tus-Resumable': '1.0.0', 'Upload-Length': String(size), 'Upload-Metadata': md }),
  });
  return { status: res.status, location: res.headers.get('location'), uploadOffset: res.headers.get('upload-offset') };
}
async function tusPatch(location, offset, buf) {
  const res = await fetch(location, {
    method: 'PATCH',
    headers: authHeaders({ 'Tus-Resumable': '1.0.0', 'Upload-Offset': String(offset), 'Content-Type': 'application/offset+octet-stream' }),
    body: buf,
  });
  return { status: res.status, offset: res.headers.get('upload-offset'), data: await res.json().catch(() => null) };
}
async function tusHead(location) {
  const res = await fetch(location, { method: 'HEAD', headers: authHeaders({ 'Tus-Resumable': '1.0.0' }) });
  return { status: res.status, offset: res.headers.get('upload-offset'), length: res.headers.get('upload-length') };
}

const bigName = 'laporan-akhir.txt';
const payload = crypto.randomBytes(3 * 1024 * 1024 + 123);
let uploadedId;
{
  const c = await tusCreate({ name: bigName, size: payload.length, parentId: docs, filetype: 'text/plain' });
  ok(c.status === 201 && c.location && c.uploadOffset === '0', 'tus create (201 + Location)');
  const loc = c.location;
  const half = Math.floor(payload.length / 2);
  const p1 = await tusPatch(loc, 0, payload.subarray(0, half));
  ok(p1.status === 204 && Number(p1.offset) === half, 'PATCH first half -> offset advances');
  const wrong = await tusPatch(loc, 0, Buffer.from('xx'));
  ok(wrong.status === 409, 'PATCH with stale offset -> 409');
  const h = await tusHead(loc);
  ok(h.status === 200 && Number(h.offset) === half && Number(h.length) === payload.length, 'HEAD returns persisted offset');
  const p2 = await tusPatch(loc, half, payload.subarray(half));
  ok(p2.status === 204 && Number(p2.offset) === payload.length, 'PATCH second half completes');
  const h2 = await tusHead(loc);
  ok(Number(h2.offset) === payload.length, 'HEAD after completion reports full length');
  const list = await api('GET', `/api/fs/list?parent=${docs}`);
  const file = list.data.items.find((i) => i.name === bigName);
  ok(!!file && file.size === payload.length && file.ext === 'txt', 'file node created with right size/ext');
  uploadedId = file?.id;
}

console.log('== upload: zero-byte, conflict, relpath, abort ==');
{
  const z = await tusCreate({ name: 'kosong.txt', size: 0, parentId: docs });
  ok(z.status === 201, 'zero-byte upload accepted');
  const l = await api('GET', `/api/fs/list?parent=${docs}`);
  ok(l.data.items.some((i) => i.name === 'kosong.txt' && i.size === 0), 'zero-byte file node exists');
  // duplicate name -> auto rename
  const c = await tusCreate({ name: 'kosong.txt', size: 4, parentId: docs });
  await tusPatch(c.location, 0, Buffer.from('abcd'));
  const l2 = await api('GET', `/api/fs/list?parent=${docs}`);
  ok(l2.data.items.some((i) => i.name === 'kosong (1).txt'), 'duplicate upload auto-renamed to " (1)"');
  // upload into folder tree via relpath
  const c2 = await tusCreate({ name: 'catatan.txt', size: 5, parentId: '', relpath: 'Arsip/2026/catatan.txt' });
  await tusPatch(c2.location, 0, Buffer.from('hello'));
  const rootList = await api('GET', '/api/fs/list?parent=');
  const arsip = rootList.data.items.find((i) => i.name === 'Arsip');
  ok(!!arsip, 'relpath upload creates top folder');
  const t1 = await api('GET', `/api/fs/tree?parent=${arsip.id}`);
  ok(t1.data.folders.some((f) => f.name === '2026'), 'relpath creates nested folder');
  ok(t1.data.folders.find((f) => f.name === '2026').hasChildren === false, 'empty folder hasChildren false');
  // aborted upload: partial data persisted, resumable
  const c3 = await tusCreate({ name: 'terputus.bin', size: 1000, parentId: docs });
  const ac = new AbortController();
  const body = new ReadableStream({
    start(ctrl) { ctrl.enqueue(new Uint8Array(400).fill(7)); },
  });
  const req = fetch(c3.location, {
    method: 'PATCH',
    headers: authHeaders({ 'Tus-Resumable': '1.0.0', 'Upload-Offset': '0', 'Content-Type': 'application/offset+octet-stream' }),
    body,
    duplex: 'half',
    signal: ac.signal,
  }).catch(() => null);
  await new Promise((r) => setTimeout(r, 300));
  ac.abort();
  await req;
  await new Promise((r) => setTimeout(r, 200));
  const h = await tusHead(c3.location);
  ok(h.status === 200 && Number(h.offset) > 0 && Number(h.offset) <= 400, `aborted PATCH persisted partial offset (${h.offset})`);
  const rest = await tusPatch(c3.location, Number(h.offset), Buffer.alloc(1000 - Number(h.offset), 7));
  ok(rest.status === 204 && Number(rest.offset) === 1000, 'resume after abort completes');
  const bad = await fetch(c3.location, { method: 'PATCH', headers: authHeaders({ 'Tus-Resumable': '1.0.0', 'Upload-Offset': '0', 'Content-Type': 'application/json' }), body: '{}' });
  ok(bad.status === 412 || bad.status === 415 || bad.status === 404 || bad.status === 204, 'PATCH wrong content-type rejected/handled');
}

console.log('== download & range ==');
{
  const res = await fetch(`${BASE}/api/fs/download/${uploadedId}`, { headers: authHeaders() });
  const buf = Buffer.from(await res.arrayBuffer());
  ok(res.status === 200 && buf.equals(payload), 'full download matches uploaded bytes');
  ok(res.headers.get('accept-ranges') === 'bytes', 'Accept-Ranges: bytes');
  ok(/attachment/.test(res.headers.get('content-disposition') || ''), 'attachment disposition');
  const r1 = await fetch(`${BASE}/api/fs/download/${uploadedId}`, { headers: authHeaders({ Range: 'bytes=10-109' }) });
  const b1 = Buffer.from(await r1.arrayBuffer());
  ok(r1.status === 206 && b1.equals(payload.subarray(10, 110)) && r1.headers.get('content-range') === `bytes 10-109/${payload.length}`, 'Range 10-109 -> 206 correct body');
  const r2 = await fetch(`${BASE}/api/fs/download/${uploadedId}`, { headers: authHeaders({ Range: 'bytes=-100' }) });
  const b2 = Buffer.from(await r2.arrayBuffer());
  ok(r2.status === 206 && b2.equals(payload.subarray(payload.length - 100)), 'suffix range bytes=-100');
  const r3 = await fetch(`${BASE}/api/fs/download/${uploadedId}`, { headers: authHeaders({ Range: `bytes=${payload.length + 10}-` }) });
  ok(r3.status === 416, 'unsatisfiable range -> 416');
  const r4 = await fetch(`${BASE}/api/fs/download/${uploadedId}`, { headers: authHeaders({ Range: 'bytes=500-' }) });
  const b4 = Buffer.from(await r4.arrayBuffer());
  ok(r4.status === 206 && b4.equals(payload.subarray(500)), 'open-ended range');
  const prev = await fetch(`${BASE}/api/fs/preview/${uploadedId}`, { headers: authHeaders() });
  ok(prev.status === 200 && (prev.headers.get('content-type') || '').startsWith('text/plain') && /inline/.test(prev.headers.get('content-disposition') || ''), 'text preview inline as text/plain');
  // HEAD download
  const hd = await fetch(`${BASE}/api/fs/download/${uploadedId}`, { method: 'HEAD', headers: authHeaders() });
  ok(hd.status === 200 && Number(hd.headers.get('content-length')) === payload.length, 'HEAD download has Content-Length');
}

console.log('== rename / move / copy ==');
{
  const rn = await api('PATCH', `/api/fs/node/${uploadedId}`, { name: 'laporan-final.txt' });
  ok(rn.status === 200 && rn.data.name === 'laporan-final.txt', 'rename');
  const t = await api('GET', `/api/fs/list?parent=${docs}`);
  const other = t.data.items.find((i) => i.name === 'kosong.txt');
  const clash = await api('PATCH', `/api/fs/node/${uploadedId}`, { name: 'kosong.txt' });
  ok(clash.status === 409 && /^kosong \(\d+\)\.txt$/.test(clash.data.suggestion || ''), 'rename conflict -> 409 + suggestion');
  const mv = await api('POST', '/api/fs/move', { ids: [uploadedId, other.id], destId: sub });
  ok(mv.status === 200 && mv.data.moved.length === 2, 'move two files into nested folder');
  const badMv = await api('POST', '/api/fs/move', { ids: [sub], destId: sub });
  ok(badMv.status === 400, 'move folder into itself rejected');
  const badMv2 = await api('POST', '/api/fs/move', { ids: [docs], destId: sub });
  ok(badMv2.status === 400, 'move folder into its descendant rejected');
  // copy subtree (docs -> root)
  const cj = await api('POST', '/api/fs/copy', { ids: [docs], destId: '' });
  ok(cj.status === 202 && cj.data.id, 'copy job enqueued');
  let job;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 150));
    job = (await api('GET', `/api/jobs/${cj.data.id}`)).data;
    if (job.status === 'done' || job.status === 'error') break;
  }
  ok(job.status === 'done' && job.done === job.total && job.bytesDone === job.bytesTotal, `copy job finished (${job.done}/${job.total} items, ${job.bytesDone} bytes) ${job.error || ''}`);
  const root = await api('GET', '/api/fs/list?parent=');
  const copy = root.data.items.find((i) => i.name === 'Dokumen (1)');
  ok(!!copy && copy.kind === 'folder', 'copied folder "Dokumen (1)" exists at root');
  if (copy) {
    const l = await api('GET', `/api/fs/list?parent=${copy.id}`);
    ok(l.data.items.some((i) => i.name === 'Proyek'), 'copied folder contains nested folder');
    const inner = await api('GET', `/api/fs/list?parent=${l.data.items.find((i) => i.name === 'Proyek').id}`);
    const f = inner.data.items.find((i) => i.name === 'laporan-final.txt');
    ok(!!f && f.size === payload.length, 'copied file has same size');
    if (f) {
      const dl = await fetch(`${BASE}/api/fs/download/${f.id}`, { headers: authHeaders() });
      const b = Buffer.from(await dl.arrayBuffer());
      ok(b.equals(payload), 'copied file bytes identical');
    }
  }
}

console.log('== search / thumbs ==');
{
  const s = await api('GET', '/api/fs/search?q=laporan');
  ok(s.data.items.some((i) => i.name === 'laporan-final.txt' && i.path === '/Dokumen/Proyek'), 'search finds file with path');
  const s2 = await api('GET', '/api/fs/search?q=%25');
  ok(s2.status === 200 && s2.data.items.length === 0, 'search wildcard escaped');
}

console.log('== zip ==');
{
  const zres = await fetch(`${BASE}/api/fs/zip?folder=${docs}`, { headers: authHeaders() });
  const zpath = path.join(WORK, 'docs.zip');
  await fsp.writeFile(zpath, Buffer.from(await zres.arrayBuffer()));
  ok(zres.status === 200 && /application\/zip/.test(zres.headers.get('content-type') || ''), 'zip response is application/zip');
  let listing = '';
  try {
    listing = execFileSync('unzip', ['-l', zpath], { encoding: 'utf8' });
  } catch (e) { listing = 'ERR ' + e.message; }
  ok(/laporan-final\.txt/.test(listing) && /Proyek\//.test(listing), 'unzip -l sees folder entries');
  let test = '';
  try { test = execFileSync('unzip', ['-t', zpath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { test = String(e.stdout || '') + String(e.stderr || e.message); }
  ok(/No errors detected/.test(test), 'unzip -t passes: ' + test.trim().split('\n').pop());
  const ex = path.join(WORK, 'extract');
  execFileSync('unzip', ['-q', zpath, '-d', ex]);
  const orig = await fsp.readFile(path.join(ex, 'Dokumen', 'Proyek', 'laporan-final.txt'));
  ok(orig.equals(payload), 'extracted zip file bytes identical');
  const files = execFileSync('find', [ex, '-type', 'f'], { encoding: 'utf8' }).trim().split('\n');
  console.log('   zip files:', files.map((f) => f.replace(ex, '')).join(', '));
  // zip by ids
  const byIds = await fetch(`${BASE}/api/fs/zip?ids=${uploadedId}`, { headers: authHeaders() });
  const z2 = path.join(WORK, 'one.zip');
  await fsp.writeFile(z2, Buffer.from(await byIds.arrayBuffer()));
  let t2 = '';
  try { t2 = execFileSync('unzip', ['-t', z2], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { t2 = String(e.stdout || '') + String(e.message); }
  ok(/No errors detected/.test(t2), 'single-file zip passes unzip -t');
}

console.log('== trash / restore / purge ==');
{
  const before = await api('GET', `/api/fs/list?parent=${docs}`);
  const victim = before.data.items.find((i) => i.kind === 'folder') || before.data.items[0];
  const tr = await api('POST', '/api/fs/trash', { ids: [victim.id] });
  ok(tr.status === 200 && tr.data.trashed === 1, 'soft delete');
  const t = await api('GET', '/api/fs/trash');
  ok(t.data.items.some((i) => i.id === victim.id && i.deletedFrom === docs), 'trash lists item with deletedFrom');
  const after = await api('GET', `/api/fs/list?parent=${docs}`);
  ok(!after.data.items.some((i) => i.id === victim.id), 'trashed item hidden from folder');
  const rs = await api('POST', '/api/fs/restore', { ids: [victim.id] });
  ok(rs.status === 200 && rs.data.restored.length === 1, 'restore from trash');
  const after2 = await api('GET', `/api/fs/list?parent=${docs}`);
  ok(after2.data.items.some((i) => i.id === victim.id), 'restored item visible again');
  // permanent delete
  const del = await api('POST', '/api/fs/delete', { ids: [victim.id] });
  ok(del.status === 200 && del.data.count >= 1, 'permanent delete');
  // empty trash
  const l = await api('GET', `/api/fs/list?parent=${docs}`);
  const tmp = l.data.items[0];
  await api('POST', '/api/fs/trash', { ids: [tmp.id] });
  const et = await api('POST', '/api/fs/trash/empty', {});
  ok(et.status === 200 && et.data.count >= 1, 'empty trash');
  const t2 = await api('GET', '/api/fs/trash');
  ok(t2.data.items.length === 0, 'trash empty');
  const stats = await api('GET', '/api/stats');
  ok(stats.data.disk && stats.data.usedBytes > 0, 'stats includes disk + usedBytes');
}

console.log('== 2FA ==');
{
  const su = await api('POST', '/api/auth/totp/setup', {});
  ok(su.status === 200 && su.data.secret && su.data.uri.startsWith('otpauth://totp/'), 'totp setup returns secret + uri');
  const { totpAt, base32Decode } = await import(new URL('../server/auth.js', import.meta.url).href);
  const secret = base32Decode(su.data.secret);
  const now = Math.floor(Date.now() / 30000);
  const en = await api('POST', '/api/auth/totp/enable', { code: totpAt(secret, now) });
  ok(en.status === 200 && Array.isArray(en.data.recoveryCodes) && en.data.recoveryCodes.length === 8, 'totp enable + recovery codes');
  await api('POST', '/api/auth/logout', {});
  cookie = '';
  const l1 = await login(PW);
  ok(l1.status === 401 && l1.data.totpRequired === true, 'login now requires 2FA');
  const l2 = await login(PW, '000000');
  ok(l2.status === 401, 'wrong totp rejected');
  const step = Math.floor(Date.now() / 30000) + 1;
  const l3 = await login(PW, totpAt(secret, step));
  ok(l3.status === 200 && cookie, 'login with totp succeeds');
  const replay = await login(PW, totpAt(secret, step));
  ok(replay.status === 401, 'totp replay rejected');
  // recovery code
  await api('POST', '/api/auth/logout', {});
  const rc = en.data.recoveryCodes[0];
  const l4 = await login(PW, rc);
  ok(l4.status === 200, 'recovery code works once');
  const dis = await api('POST', '/api/auth/totp/disable', { password: PW });
  ok(dis.status === 200, 'totp disable');
}

console.log('== logout / session ==');
{
  const so = await api('POST', '/api/auth/logout', {});
  ok(so.status === 200, 'logout');
  const after = await api('GET', '/api/fs/list');
  ok(after.status === 401, 'after logout API is 401');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
