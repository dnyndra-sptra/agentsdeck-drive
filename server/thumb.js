import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { THUMB_DIR, blobPath, thumbPath } from './config.js';

const execFileP = promisify(execFile);
const FFMPEG = process.env.FFMPEG || 'ffmpeg'; // harus ada di PATH, atau set env FFMPEG=/path/ke/ffmpeg

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'jpe', 'png', 'webp', 'gif', 'avif', 'tiff', 'tif', 'bmp', 'heic', 'heif']);
const VIDEO_EXT = new Set(['mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi', 'wmv', 'flv', '3gp', 'mpg', 'mpeg']);

export function canThumbnail(ext) {
  return IMAGE_EXT.has(ext) || VIDEO_EXT.has(ext);
}

const inflight = new Map();

/**
 * Returns the path of a cached (or freshly generated) thumbnail, or null when
 * the file type is unsupported or generation failed.
 */
export async function ensureThumb(node) {
  const ext = node.ext || '';
  if (!canThumbnail(ext) || !node.blob) return null;
  const out = thumbPath(node.id);
  try {
    const st = await fsp.stat(out);
    if (st.size > 0) return out;
  } catch { /* not generated yet */ }

  if (inflight.has(node.id)) return inflight.get(node.id);
  const p = (async () => {
    try {
      const src = blobPath(node.blob);
      const tmp = path.join(THUMB_DIR, `.${node.id}.${crypto.randomBytes(4).toString('hex')}.tmp`);
      if (IMAGE_EXT.has(ext)) {
        await sharp(src, { failOn: 'none', animated: false, limitInputPixels: 1.2e8 })
          .rotate()
          .resize({ width: 480, height: 480, fit: 'cover', withoutEnlargement: false })
          .webp({ quality: 76, effort: 4 })
          .toFile(tmp);
      } else {
        // Video: grab a frame ~2s in (fall back to the first frame).
        const outJpg = tmp + '.jpg';
        try {
          await execFileP(
            FFMPEG,
            ['-hide_banner', '-loglevel', 'error', '-ss', '2', '-i', src, '-frames:v', '1', '-vf', "scale='min(480,iw)':'min(480,ih)':force_original_aspect_ratio=decrease", '-q:v', '3', '-y', outJpg],
            { timeout: 30_000 }
          );
        } catch {
          await execFileP(
            FFMPEG,
            ['-hide_banner', '-loglevel', 'error', '-i', src, '-frames:v', '1', '-vf', "scale='min(480,iw)':'min(480,ih)':force_original_aspect_ratio=decrease", '-q:v', '3', '-y', outJpg],
            { timeout: 30_000 }
          );
        }
        await sharp(outJpg, { failOn: 'none' }).webp({ quality: 76, effort: 4 }).toFile(tmp);
        await fsp.unlink(outJpg).catch(() => {});
      }
      await fsp.rename(tmp, out);
      return out;
    } catch {
      return null;
    } finally {
      inflight.delete(node.id);
    }
  })();
  inflight.set(node.id, p);
  return p;
}

export async function removeThumb(id) {
  await fsp.unlink(thumbPath(id)).catch(() => {});
}

export function thumbExists(id) {
  return fs.existsSync(thumbPath(id));
}

export { THUMB_DIR };
