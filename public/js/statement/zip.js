// Đọc ZIP tối thiểu: lấy kích thước từ central directory, giải nén bằng DecompressionStream, kiểm CRC.
import { LIMITS, StatementError, corrupt, tooLarge } from './errors.js';

const TABLE = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(bytes, crc = 0) {
  let c = ~crc;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

const EOCD = 0x06054b50, CENTRAL = 0x02014b50, LOCAL = 0x04034b50, ZIP64_LOCATOR = 0x07064b50;

/** Trả Map tên -> mục. Chưa giải nén gì. */
export function openZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o) => view.getUint16(o, true), u32 = (o) => view.getUint32(o, true);
  let end = -1;
  for (let o = bytes.length - 22, stop = Math.max(0, bytes.length - 22 - 65535); o >= stop; o--) {
    if (u32(o) === EOCD && o + 22 + u16(o + 20) <= bytes.length) { end = o; break; }
  }
  if (end < 0) throw corrupt('zip-no-directory');
  const count = u16(end + 10), dirSize = u32(end + 12), dirAt = u32(end + 16);
  if (count === 0xffff || dirSize === 0xffffffff || dirAt === 0xffffffff || (end >= 20 && u32(end - 20) === ZIP64_LOCATOR)) {
    throw new StatementError('ZIP64');
  }
  if (count > LIMITS.entries) throw tooLarge('entries');
  if (dirAt + dirSize > end) throw corrupt('zip-directory-range');
  const names = new TextDecoder();
  const entries = new Map();
  let o = dirAt;
  for (let i = 0; i < count; i++) {
    if (o + 46 > end || u32(o) !== CENTRAL) throw corrupt('zip-directory-entry');
    const nameLen = u16(o + 28), next = o + 46 + nameLen + u16(o + 30) + u16(o + 32);
    if (next > end) throw corrupt('zip-directory-entry');
    const e = { flags: u16(o + 8), method: u16(o + 10), crc: u32(o + 16), packed: u32(o + 20), size: u32(o + 24), at: u32(o + 42) };
    if ([e.packed, e.size, e.at].includes(0xffffffff)) throw new StatementError('ZIP64');
    // Một số bộ ghi trên Windows dùng "\" và chữ hoa; tên trong gói OOXML không phân biệt hoa thường.
    entries.set(names.decode(bytes.subarray(o + 46, o + 46 + nameLen)).replace(/\\/g, '/').replace(/^\//, '').toLowerCase(), e);
    o = next;
  }
  let budget = LIMITS.unzipped;

  return {
    has: (name) => entries.has(name.toLowerCase()),
    names: () => [...entries.keys()],
    /** Kích thước sau giải nén theo mục lục; 0 khi không có mục đó. */
    size: (name) => entries.get(name.toLowerCase())?.size ?? 0,
    /** Giải nén một mục thành Uint8Array; null khi không có mục đó. */
    async read(name, tick) {
      const e = entries.get(name.toLowerCase());
      if (!e) return null;
      if (e.flags & 1) throw new StatementError('PASSWORD_PROTECTED');
      if (e.at + 30 > bytes.length || u32(e.at) !== LOCAL) throw corrupt('zip-local-header');
      const from = e.at + 30 + u16(e.at + 26) + u16(e.at + 28);
      if (from + e.packed > bytes.length) throw corrupt('zip-entry-range');
      if (e.size > budget) throw tooLarge('unzipped');
      const packed = bytes.subarray(from, from + e.packed);
      let out;
      if (e.method === 0) out = packed;
      else if (e.method === 8) out = await inflate(packed, e.size, tick);
      else throw corrupt('zip-method');
      if (out.length !== e.size) throw corrupt('zip-size');
      if (crc32(out) !== e.crc) throw corrupt('zip-crc');
      budget -= out.length;
      return out;
    },
  };
}

const CHUNK = 16 * 1024;

/**
 * Đưa dữ liệu vào từng khúc nhỏ và dừng ngay khi vượt kích thước đã khai. Khúc nhỏ là cần thiết:
 * trình duyệt giải nén trọn một khúc trước khi ta kịp đọc, nên một khúc lớn có thể nở thành hàng GB.
 */
async function inflate(packed, size, tick) {
  let stream;
  try { stream = new DecompressionStream('deflate-raw'); } catch (err) { throw new StatementError('NO_DEFLATE_RAW', {}, err); }
  const out = new Uint8Array(size);
  const reader = stream.readable.getReader(), writer = stream.writable.getWriter();
  let stopped = false;
  const feed = (async () => {
    for (let i = 0; i < packed.length && !stopped; i += CHUNK) {
      await writer.ready;
      await writer.write(packed.slice(i, i + CHUNK));
    }
    if (!stopped) await writer.close();
  })();
  feed.catch(() => {}); // lỗi của luồng được báo qua reader
  writer.closed.catch(() => {});
  let at = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > size) throw corrupt('zip-size');
      out.set(value, at);
      at += value.length;
      const wait = tick?.(at / size);
      if (wait) await wait;
    }
  } catch (err) {
    stopped = true;
    reader.cancel().catch(() => {});
    writer.abort().catch(() => {});
    throw err instanceof StatementError || err?.name === 'AbortError' ? err : corrupt('zip-deflate', err);
  }
  return at === size ? out : out.subarray(0, at);
}
