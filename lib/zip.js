// Minimal streaming ZIP writer. No dependencies and no temp files: entries are
// read, optionally deflated, and written to a sink as they go. Data descriptors
// let us stream without knowing sizes in advance; ZIP64 records are emitted when
// a size/offset crosses 4 GB or the entry count crosses 65535.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Transform } from 'node:stream';

const SIG_LOCAL = 0x04034b50;
const SIG_DESCRIPTOR = 0x08074b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;

const U32 = 0xffffffff;
const U16 = 0xffff;

const FLAG_DESCRIPTOR = 0x0008;
const FLAG_UTF8 = 0x0800;

// Already-compressed formats: deflating them again wastes CPU and grows files.
const STORE_EXTS = new Set([
  'jpg', 'jpeg', 'jpe', 'jfif', 'png', 'webp', 'gif', 'avif', 'heic', 'heif',
  'mp4', 'm4v', 'mov', 'mkv', 'webm', 'avi', 'mpeg', 'mpg', 'ogv', '3gp',
  'mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac',
  'zip', 'gz', 'tgz', 'bz2', 'xz', 'zst', '7z', 'rar', 'zstd',
  'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'pdf',
]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32Update(crc, buffer) {
  let value = crc ^ 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    value = CRC_TABLE[(value ^ buffer[i]) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function dosDateTime(ms) {
  const date = new Date(Number.isFinite(ms) ? ms : Date.now());
  const year = Math.max(1980, date.getFullYear());
  return {
    dosTime: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    dosDate: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

function utf8Name(name) {
  const wantDir = String(name).endsWith('/');
  let clean = String(name).replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  clean = clean.split('/').filter((part) => part && part !== '.' && part !== '..').join('/');
  if (wantDir && clean) clean += '/';
  return Buffer.from(clean, 'utf8');
}

function localZip64Extra() {
  const extra = Buffer.alloc(4 + 16);
  extra.writeUInt16LE(0x0001, 0);
  extra.writeUInt16LE(16, 2);
  extra.writeBigUInt64LE(0n, 4);
  extra.writeBigUInt64LE(0n, 12);
  return extra;
}

export function centralHeader(entry) {
  const name = utf8Name(entry.name);
  const values = [];
  if (entry.uncompressedSize > U32) values.push(entry.uncompressedSize);
  if (entry.compressedSize > U32) values.push(entry.compressedSize);
  if (entry.offset > U32) values.push(entry.offset);
  const zip64 = values.length > 0;

  let extra = Buffer.alloc(0);
  if (zip64) {
    extra = Buffer.alloc(4 + values.length * 8);
    extra.writeUInt16LE(0x0001, 0);
    extra.writeUInt16LE(values.length * 8, 2);
    values.forEach((value, index) => extra.writeBigUInt64LE(BigInt(value), 4 + index * 8));
  }

  const buf = Buffer.alloc(46 + name.length + extra.length);
  buf.writeUInt32LE(SIG_CENTRAL, 0);
  buf.writeUInt16LE(0x031e, 4); // made by: Unix, 3.0
  buf.writeUInt16LE(zip64 ? 45 : 20, 6);
  buf.writeUInt16LE(FLAG_DESCRIPTOR | FLAG_UTF8, 8);
  buf.writeUInt16LE(entry.method || 0, 10);
  buf.writeUInt16LE(entry.dosTime || 0, 12);
  buf.writeUInt16LE(entry.dosDate || 0, 14);
  buf.writeUInt32LE(entry.crc >>> 0, 16);
  buf.writeUInt32LE(entry.compressedSize > U32 ? U32 : entry.compressedSize >>> 0, 20);
  buf.writeUInt32LE(entry.uncompressedSize > U32 ? U32 : entry.uncompressedSize >>> 0, 24);
  buf.writeUInt16LE(name.length, 28);
  buf.writeUInt16LE(extra.length, 30);
  buf.writeUInt16LE(0, 32); // comment
  buf.writeUInt16LE(0, 34); // disk
  buf.writeUInt16LE(0, 36); // internal attrs
  buf.writeUInt32LE(0, 38); // external attrs
  buf.writeUInt32LE(entry.offset > U32 ? U32 : entry.offset >>> 0, 42);
  name.copy(buf, 46);
  extra.copy(buf, 46 + name.length);
  return buf;
}

export function endRecords({ count, cdSize, cdOffset }) {
  const zip64 = count > U16 || cdSize > U32 || cdOffset > U32;
  if (!zip64) {
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(SIG_EOCD, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(count, 8);
    eocd.writeUInt16LE(count, 10);
    eocd.writeUInt32LE(cdSize >>> 0, 12);
    eocd.writeUInt32LE(cdOffset >>> 0, 16);
    eocd.writeUInt16LE(0, 20);
    return eocd;
  }

  const z64 = Buffer.alloc(56);
  z64.writeUInt32LE(SIG_ZIP64_EOCD, 0);
  z64.writeBigUInt64LE(44n, 4); // size of the rest of this record
  z64.writeUInt16LE(0x031e, 12);
  z64.writeUInt16LE(45, 14);
  z64.writeUInt32LE(0, 16); // disk
  z64.writeUInt32LE(0, 20); // cd disk
  z64.writeBigUInt64LE(BigInt(count), 24);
  z64.writeBigUInt64LE(BigInt(count), 32);
  z64.writeBigUInt64LE(BigInt(cdSize), 40);
  z64.writeBigUInt64LE(BigInt(cdOffset), 48);

  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(SIG_ZIP64_LOCATOR, 0);
  locator.writeUInt32LE(0, 4);
  locator.writeBigUInt64LE(BigInt(cdOffset + cdSize), 8);
  locator.writeUInt32LE(1, 16);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(SIG_EOCD, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(U16, 8);
  eocd.writeUInt16LE(U16, 10);
  eocd.writeUInt32LE(U32, 12);
  eocd.writeUInt32LE(U32, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([z64, locator, eocd]);
}

function localHeader({ name, method, dosTime, dosDate, zip64 }) {
  const extra = zip64 ? localZip64Extra() : Buffer.alloc(0);
  const buf = Buffer.alloc(30 + name.length + extra.length);
  buf.writeUInt32LE(SIG_LOCAL, 0);
  buf.writeUInt16LE(zip64 ? 45 : 20, 4);
  buf.writeUInt16LE(FLAG_DESCRIPTOR | FLAG_UTF8, 6);
  buf.writeUInt16LE(method, 8);
  buf.writeUInt16LE(dosTime, 10);
  buf.writeUInt16LE(dosDate, 12);
  buf.writeUInt32LE(0, 14); // crc in the descriptor
  buf.writeUInt32LE(zip64 ? U32 : 0, 18);
  buf.writeUInt32LE(zip64 ? U32 : 0, 22);
  buf.writeUInt16LE(name.length, 26);
  buf.writeUInt16LE(extra.length, 28);
  name.copy(buf, 30);
  extra.copy(buf, 30 + name.length);
  return buf;
}

function dataDescriptor({ crc, compressedSize, uncompressedSize, zip64 }) {
  const buf = Buffer.alloc(4 + 4 + (zip64 ? 16 : 8));
  buf.writeUInt32LE(SIG_DESCRIPTOR, 0);
  buf.writeUInt32LE(crc >>> 0, 4);
  if (zip64) {
    buf.writeBigUInt64LE(BigInt(compressedSize), 8);
    buf.writeBigUInt64LE(BigInt(uncompressedSize), 16);
  } else {
    buf.writeUInt32LE(compressedSize >>> 0, 8);
    buf.writeUInt32LE(uncompressedSize >>> 0, 12);
  }
  return buf;
}

export function methodFor(name) {
  const base = String(name).toLowerCase();
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1) : '';
  return STORE_EXTS.has(ext) ? 0 : 8;
}

export class ZipWriter {
  constructor(write) {
    if (typeof write !== 'function') throw new Error('ZipWriter needs a write(buffer) function');
    this.write = write;
    this.offset = 0;
    this.entries = [];
    this.finished = false;
  }

  async emit(buffer) {
    if (!buffer || !buffer.length) return;
    await this.write(buffer);
    this.offset += buffer.length;
  }

  async addFile({ name, file, size, mtime = Date.now(), method = methodFor(name) }) {
    const entryName = utf8Name(name);
    if (!entryName.length) throw new Error('A zip entry needs a name');
    const declared = Number.isFinite(size) ? size : 0;
    const zip64 = declared > U32;
    const { dosTime, dosDate } = dosDateTime(mtime);
    const localOffset = this.offset;

    await this.emit(localHeader({ name: entryName, method, dosTime, dosDate, zip64 }));

    let crc = 0;
    let uncompressedSize = 0;
    let compressedSize = 0;
    const source = fs.createReadStream(file);
    const meter = new Transform({
      transform(chunk, encoding, callback) {
        crc = crc32Update(crc, chunk);
        uncompressedSize += chunk.length;
        callback(null, chunk);
      },
    });
    let stream = source.pipe(meter);
    if (method === 8) stream = stream.pipe(zlib.createDeflateRaw());

    try {
      for await (const chunk of stream) {
        compressedSize += chunk.length;
        await this.emit(chunk);
      }
    } catch (err) {
      source.destroy();
      stream.destroy();
      throw err;
    }

    // If a file grew past the 4 GB mark while we were reading it, the 32-bit
    // descriptor would be wrong; the header already declared zip64 based on the
    // stat size, so keep the two consistent.
    const useZip64 = zip64 || uncompressedSize > U32 || compressedSize > U32;
    await this.emit(dataDescriptor({ crc, compressedSize, uncompressedSize, zip64: useZip64 }));

    this.entries.push({
      name: entryName,
      method,
      dosTime,
      dosDate,
      crc,
      compressedSize,
      uncompressedSize,
      offset: localOffset,
    });
  }

  async addBytes({ name, data, mtime = Date.now(), method = methodFor(name) }) {
    const entryName = utf8Name(name);
    if (!entryName.length) throw new Error('A zip entry needs a name');
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data || '');
    const compressed = method === 8 ? zlib.deflateRawSync(raw) : raw;
    const zip64 = raw.length > U32 || compressed.length > U32;
    const { dosTime, dosDate } = dosDateTime(mtime);
    const offset = this.offset;

    await this.emit(localHeader({ name: entryName, method, dosTime, dosDate, zip64 }));
    await this.emit(compressed);
    await this.emit(dataDescriptor({
      crc: crc32Update(0, raw),
      compressedSize: compressed.length,
      uncompressedSize: raw.length,
      zip64,
    }));

    this.entries.push({
      name: entryName,
      method,
      dosTime,
      dosDate,
      crc: crc32Update(0, raw),
      compressedSize: compressed.length,
      uncompressedSize: raw.length,
      offset,
    });
  }

  addDirectory(name, mtime = Date.now()) {
    const withSlash = name.endsWith('/') ? name : `${name}/`;
    return this.addBytes({ name: withSlash, data: Buffer.alloc(0), mtime, method: 0 });
  }

  async finalize() {
    if (this.finished) return;
    this.finished = true;
    const cdOffset = this.offset;
    for (const entry of this.entries) await this.emit(centralHeader(entry));
    const cdSize = this.offset - cdOffset;
    await this.emit(endRecords({ count: this.entries.length, cdSize, cdOffset }));
  }
}

// Adapt a ServerResponse to the ZipWriter sink, honouring backpressure and
// failing fast when the client disconnects.
export function responseWriter(res) {
  let closed = false;
  res.once('close', () => { closed = true; });
  return (buffer) => new Promise((resolve, reject) => {
    if (closed || res.destroyed) { reject(new Error('Client disconnected')); return; }
    const ok = res.write(buffer, (err) => {
      if (err) reject(err);
    });
    if (ok) {
      resolve();
      return;
    }
    const onDrain = () => { cleanup(); resolve(); };
    const onClose = () => { cleanup(); reject(new Error('Client disconnected')); };
    const cleanup = () => {
      res.off('drain', onDrain);
      res.off('close', onClose);
    };
    res.once('drain', onDrain);
    res.once('close', onClose);
  });
}
