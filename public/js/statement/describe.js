// Làm sạch mô tả để hiển thị và đoán danh mục. Bản gốc luôn được giữ riêng.
const EDGE = ' .,;:|_-';
/** Gộp khoảng trắng, bỏ dấu câu ở hai đầu. Cắt bằng vòng lặp: biểu thức `[...]+$` chạy bậc hai trên mô tả toàn dấu câu. */
const tidy = (text) => {
  const s = text.replace(/\s+/g, ' ');
  let a = 0, b = s.length;
  while (a < b && EDGE.includes(s[a])) a++;
  while (b > a && EDGE.includes(s[b - 1])) b--;
  return s.slice(a, b);
};
const JUNK = /\b[0-9A-Za-z]{6,}\b/g;
/** Bỏ chuỗi số dài và mã trộn chữ số. */
const strip = (s) => tidy(s.replace(/\bFT\d{4,}(?:\\[A-Z]{2,5})?/g, ' ').replace(JUNK, (w) => {
  if (/^\d+$/.test(w)) return ' ';
  return w.length >= 10 && /\d/.test(w) && /[A-Za-z]/.test(w) ? ' ' : w;
}).replace(/([.,;:|_-])(?:\s*[.,;:|_-])+/g, '$1').replace(/\s+([.,;:])/g, '$1'));

/** "1010101010 TRAN THI BINH tai MB" -> "TRAN THI BINH" */
const party = (s) => tidy(s.replace(/\s+tai\s+[^.]{1,60}$/i, '').replace(/^\s*(?:VQRQ\w*|[0-9x*]{4,})\s*/i, ''));

/** Trả `{ description, counterparty }`. `incoming`: true nếu là tiền vào, null nếu chưa biết. */
export function describe(raw, { incoming = null, counterparty = '' } = {}) {
  let s = tidy(raw.slice(0, 1000)), who = tidy(counterparty), m;
  const transfer = /\.?\s*\bCT tu\s/i.exec(s);
  if (transfer) {
    const tail = s.slice(transfer.index + transfer[0].length);
    const to = /\s+toi\s*(?=\d|VQR|[x*]{2})/i.exec(tail) ?? /\s+toi\s+/i.exec(tail);
    if (to) who ||= party(incoming === true ? tail.slice(0, to.index) : tail.slice(to.index + to[0].length));
    else if (incoming === true) who ||= party(tail);
    s = s.slice(0, transfer.index);
  }
  if (/^MBVCB\.\d/i.test(s)) s = s.replace(/^MBVCB(?:\.\d+)+\.*/i, '').replace(/\.CT$/i, '').replace(/^CT$/i, '');
  else if ((m = /^VCB\.CTDK\.[\d/]+\.?\s*(.*)$/i.exec(s))) { who ||= tidy(m[1]); s = m[1]; }
  else if ((m = /^(?=[A-Z]*\d)[0-9A-Z]{10,24}\.(.*?)\.\d{8}\.\d{6}\.\w+\.([^.]*)\.\d{6}$/i.exec(s))) { s = m[1]; who ||= tidy(m[2]); }
  else if ((m = /^\d{6}\.\d{6}\.\d{6}\.(.*)$/.exec(s))) s = m[1];
  else if ((m = /^\d+-([^-]{2,60}?) chuyen tien qua MoMo-(.*)$/i.exec(s))) {
    who ||= tidy(m[1]);
    s = m[2].split('-')[0];
  } else if (/^TKThe\s*:/i.test(s)) s = s.replace(/^TKThe\s*:\s*\w*\s*,\s*tai [^.]{1,40}\.\s*/i, '').replace(/\s*-\s*CTLNHIDI.*$/i, '');
  s = s.replace(/^CUSTOMER\s+/i, '').replace(/\.?\s*Ma tham chieu\s*:?\s*\d+\.?$/i, '').replace(/\s+GD\s+\w{8,}\s+\d{6}-\d{2}:\d{2}:\d{2}$/, '');
  if ((m = /(?:^|[\s.])DEN:\s*(.+)$/i.exec(s))) {
    who ||= tidy(m[1]);
    s = s.slice(0, m.index);
  }
  if ((m = /^(?:Thanh toán cho|Chuyển đến|Chuyển tiền đến|Nhận từ|Nhận tiền từ)\s+(.+)$/i.exec(s.normalize('NFC')))) who ||= tidy(m[1]);
  return { description: strip(s) || who || '', counterparty: who };
}
