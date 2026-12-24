/**
 * Streaming ZIP writer (ZIP64 aware, store method, data descriptors).
 * Writes entries directly to an HTTP response without buffering contents.
 */
import { once } from 'node:events';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32Fallback(buf, prev = 0) {
  let c = ~prev >>> 0;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

const crc32 = typeof zlib.crc32 === 'function' ? (buf, prev = 0) => zlib.crc32(buf, prev) >>> 0 : crc32Fallback;

function dosDateTime(ms) {
  const d = new Date(ms || Date.now());
  const year = Math.max(1980, d.getFullYear());
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() >> 1) & 31);
  const date = (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time, date };
}

const MAX32 = 0xffffffff;

export class ZipStream {
  constructor(res) {
    this.res = res;
    this.offset = 0;
    this.entries = [];
    this.anyZip64 = false;
    this.aborted = false;
    res.on('close', () => {
      if (!res.writableEnded) this.aborted = true;
    });
  }

  async write(buf) {
    if (this.aborted) throw new Error('client-aborted');
    this.offset += buf.length;
    if (!this.res.write(buf)) await once(this.res, 'drain');
    if (this.aborted) throw new Error('client-aborted');
  }

  /** Adds a directory entry (name should NOT end with a slash). */
  async addDir(name, mtime) {
    const nameBuf = Buffer.from(name.replace(/\/+$/, '') + '/', 'utf8');
    const { time, date } = dosDateTime(mtime);
    const flags = 0x0800;
    const offset = this.offset;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(0, 18);
    local.writeUInt32LE(0, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    await this.write(Buffer.concat([local, nameBuf]));
    this.entries.push({ nameBuf, flags, crc: 0, csize: 0, usize: 0, offset, time, date, isDir: true, zip64: false });
  }

  /**
   * Streams a file into the archive.
   * @param {string} name
   * @param {number} size
   * @param {number} mtime
   * @param {AsyncIterable<Buffer>|Iterable<Buffer>} source
   */
  async addFile(name, size, mtime, source) {
    const nameBuf = Buffer.from(name.replace(/^\/+/, ''), 'utf8');
    const { time, date } = dosDateTime(mtime);
    const zip64 = size > MAX32;
    if (zip64) this.anyZip64 = true;
    const flags = 0x0808; // UTF-8 + data descriptor
    const offset = this.offset;

    let extra = Buffer.alloc(0);
    if (zip64) {
      extra = Buffer.alloc(20);
      extra.writeUInt16LE(0x0001, 0);
      extra.writeUInt16LE(16, 2);
      extra.writeBigUInt64LE(BigInt(size), 4); // field placeholders (see data descriptor)
      extra.writeBigUInt64LE(BigInt(size), 12);
    }

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(zip64 ? 45 : 20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(0, 8); // store
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(0, 14); // crc in descriptor
    local.writeUInt32LE(zip64 ? MAX32 : 0, 18);
    local.writeUInt32LE(zip64 ? MAX32 : 0, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(extra.length, 28);
    await this.write(Buffer.concat([local, nameBuf, extra]));

    let crc = 0;
    let written = 0;
    for await (const chunk of source) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      written += buf.length;
      if (written > size) throw new Error('source larger than declared size');
      crc = crc32(buf, crc);
      await this.write(buf);
    }
    if (written !== size) throw new Error(`size mismatch for ${name}: ${written} != ${size}`);

    // Data descriptor
    const desc = Buffer.alloc(zip64 ? 24 : 16);
    desc.writeUInt32LE(0x08074b50, 0);
    desc.writeUInt32LE(crc >>> 0, 4);
    if (zip64) {
      desc.writeBigUInt64LE(BigInt(written), 8);
      desc.writeBigUInt64LE(BigInt(written), 16);
    } else {
      desc.writeUInt32LE(written, 8);
      desc.writeUInt32LE(written, 12);
    }
    await this.write(desc);

    this.entries.push({ nameBuf, flags, crc: crc >>> 0, csize: written, usize: written, offset, time, date, isDir: false, zip64 });
  }

  /** Writes central directory + EOCD. Does not end the response. */
  async finish() {
    const cdOffset = this.offset;
    for (const e of this.entries) {
      const needed = [];
      const sizeOver = e.usize > MAX32 || e.csize > MAX32 || e.zip64;
      const offsetOver = e.offset > MAX32;
      if (e.zip64) { needed.push('u', 'c'); }
      if (offsetOver) needed.push('o');
      const extraData = Buffer.alloc(needed.length * 8);
      let p = 0;
      if (needed.includes('u')) { extraData.writeBigUInt64LE(BigInt(e.usize), p); p += 8; }
      if (needed.includes('c')) { extraData.writeBigUInt64LE(BigInt(e.csize), p); p += 8; }
      if (needed.includes('o')) { extraData.writeBigUInt64LE(BigInt(e.offset), p); p += 8; }
      const extra = Buffer.alloc(needed.length ? 4 + extraData.length : 0);
      if (needed.length) {
        extra.writeUInt16LE(0x0001, 0);
        extra.writeUInt16LE(extraData.length, 2);
        extraData.copy(extra, 4);
      }
      const isZip64 = needed.length > 0 || sizeOver;
      const cd = Buffer.alloc(46);
      cd.writeUInt32LE(0x02014b50, 0);
      cd.writeUInt16LE((3 << 8) | (isZip64 ? 45 : 20), 4); // made by: unix
      cd.writeUInt16LE(isZip64 ? 45 : 20, 6);
      cd.writeUInt16LE(e.flags, 8);
      cd.writeUInt16LE(0, 10);
      cd.writeUInt16LE(e.time, 12);
      cd.writeUInt16LE(e.date, 14);
      cd.writeUInt32LE(e.crc >>> 0, 16);
      cd.writeUInt32LE(e.zip64 ? MAX32 : e.csize, 20);
      cd.writeUInt32LE(e.zip64 ? MAX32 : e.usize, 24);
      cd.writeUInt16LE(e.nameBuf.length, 28);
      cd.writeUInt16LE(extra.length, 30);
      cd.writeUInt16LE(0, 32); // comment
      cd.writeUInt16LE(0, 34); // disk start
      cd.writeUInt16LE(0, 36); // internal attrs
      cd.writeUInt32LE(e.isDir ? ((0o040755 << 16) | 0x10) >>> 0 : (0o100644 << 16) >>> 0, 38);
      cd.writeUInt32LE(offsetOver ? MAX32 : e.offset, 42);
      await this.write(Buffer.concat([cd, e.nameBuf, extra]));
    }
    const cdSize = this.offset - cdOffset;
    const count = this.entries.length;
    const needZip64Eocd = this.anyZip64 || count >= 0xffff || cdOffset > MAX32 || cdSize > MAX32;

    if (needZip64Eocd) {
      const eocd64Offset = this.offset;
      const rec = Buffer.alloc(56);
      rec.writeUInt32LE(0x06064b50, 0);
      rec.writeBigUInt64LE(BigInt(44), 4);
      rec.writeUInt16LE((3 << 8) | 45, 12);
      rec.writeUInt16LE(45, 14);
      rec.writeUInt32LE(0, 16);
      rec.writeUInt32LE(0, 20);
      rec.writeBigUInt64LE(BigInt(count), 24);
      rec.writeBigUInt64LE(BigInt(count), 32);
      rec.writeBigUInt64LE(BigInt(cdSize), 40);
      rec.writeBigUInt64LE(BigInt(cdOffset), 48);
      const loc = Buffer.alloc(20);
      loc.writeUInt32LE(0x07064b50, 0);
      loc.writeUInt32LE(0, 4);
      loc.writeBigUInt64LE(BigInt(eocd64Offset), 8);
      loc.writeUInt32LE(1, 16);
      await this.write(Buffer.concat([rec, loc]));
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(count >= 0xffff ? 0xffff : count, 8);
    eocd.writeUInt16LE(count >= 0xffff ? 0xffff : count, 10);
    eocd.writeUInt32LE(cdSize > MAX32 ? MAX32 : cdSize, 12);
    eocd.writeUInt32LE(cdOffset > MAX32 ? MAX32 : cdOffset, 16);
    eocd.writeUInt16LE(0, 20);
    await this.write(eocd);
  }
}
