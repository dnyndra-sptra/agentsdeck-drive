import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// Direktori aplikasi (folder yang berisi server/, web/, package.json).
export const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Muat file .env di folder aplikasi bila ada. Variabel lingkungan yang sudah diset
// (mis. dari systemd) TIDAK ditimpa — lihat .env.example untuk daftar variabel.
try {
  process.loadEnvFile(path.join(APP_DIR, '.env'));
} catch {
  /* .env opsional */
}

// DRIVE_ROOT menentukan lokasi data: <DRIVE_ROOT>/data. Default: folder aplikasi sendiri (data/ di sebelah server/).
export const ROOT = path.resolve(process.env.DRIVE_ROOT || APP_DIR);
export const DATA_DIR = path.join(ROOT, 'data');
export const BLOB_DIR = path.join(DATA_DIR, 'blobs');
export const TMP_DIR = path.join(DATA_DIR, 'tmp');
export const THUMB_DIR = path.join(DATA_DIR, 'thumbs');
export const WEB_DIR = path.resolve(process.env.DRIVE_WEB || path.join(APP_DIR, 'web', 'dist'));
export const DB_PATH = path.join(DATA_DIR, 'drive.db');
export const PORT = Number(process.env.PORT || 8090);
export const HOST = process.env.HOST || '127.0.0.1';

export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
export const LOGIN_TICKET_TTL_MS = 5 * 60 * 1000;
export const UPLOAD_TTL_MS = 7 * 24 * 3600 * 1000;
export const MAX_JSON_BODY = 1024 * 1024;
export const APP_NAME = 'AgentsDeck Drive';

for (const d of [DATA_DIR, BLOB_DIR, TMP_DIR, THUMB_DIR]) fs.mkdirSync(d, { recursive: true });

export function blobPath(blob) {
  return path.join(BLOB_DIR, blob.slice(0, 2), blob);
}
export function thumbPath(key, ext = 'webp') {
  return path.join(THUMB_DIR, `${key}.${ext}`);
}
export function tmpPath(uploadId) {
  return path.join(TMP_DIR, `${uploadId}.part`);
}
