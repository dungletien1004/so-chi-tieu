// So chữ tiếng Việt không phân biệt hoa thường, dấu, và kiểu đặt dấu cũ/mới (hóa đơn = hoá đơn).

/** Bỏ dấu và viết thường: "Cà Phê" -> "ca phe". */
export const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
export const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+(?:\p{M}+[\p{L}\p{N}]*)*/gu) || [];

// Năm dấu thanh; â, ê, ô, ơ, ư, ă là chữ cái khác nên không nằm ở đây.
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g;
/** Khoá của một từ, còn đủ dấu nhưng không phụ thuộc dấu thanh nằm trên chữ nào: "hóa" và "hoá" cùng khoá. */
export function toneKey(word) {
  const d = word.normalize('NFD');
  return d.replace(TONES, '').normalize('NFC') + (d.match(TONES) || []).join('');
}
