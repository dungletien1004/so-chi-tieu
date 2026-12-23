// Tiện ích chữ dùng chung.

/** Bỏ dấu, chữ thường. NFD là bắt buộc vì iPhone có thể gửi chữ dạng tổ hợp rời. */
export const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

/** Như `fold` nhưng giữ nguyên độ dài, để vị trí tìm được dùng lại trên chuỗi NFC gốc. */
export function foldAligned(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c < '\u0080') { out += c.toLowerCase(); continue; }
    const f = fold(c);
    out += f.length === 1 ? f : c;
  }
  return out;
}

export const isBlank = (v) => v === undefined || v === null || v === '';

/** Chữ hiển thị của một ô: chuỗi, số, hoặc ô ngày `{ date, time }`. */
export function cellText(v) {
  if (isBlank(v)) return '';
  if (typeof v === 'object') return v.time ? `${v.date} ${v.time}` : v.date;
  return String(v);
}

/** Dạng rút gọn để so nhãn; chỉ xét đầu ô nên ô cực dài không làm chậm. */
export const label = (v) => fold(cellText(v).slice(0, 200)).replace(/[\s\u00a0]+/g, ' ').trim();

/** Băm 53 bit không mật mã, chỉ để làm dấu vân tay của dòng tiêu đề. */
export function hash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
