// CSV: dò bảng mã và dấu phân cách rồi tách ô.
import { LIMITS, StatementError, tooLarge } from './errors.js';
import { isBlank } from './text.js';
import { parseAmount, parseDate } from './values.js';

/** Trả `{ text, encoding, guessed }`. `guessed` khi phải dùng bảng mã cũ nên dấu tiếng Việt có thể sai. */
export function decodeText(bytes) {
  const as = (enc, opt) => new TextDecoder(enc, opt);
  const [a, b, c] = bytes;
  if (a === 0xef && b === 0xbb && c === 0xbf) return { text: as('utf-8').decode(bytes), encoding: 'utf-8' };
  if (a === 0xff && b === 0xfe) return { text: as('utf-16le').decode(bytes), encoding: 'utf-16le' };
  if (a === 0xfe && b === 0xff) return { text: as('utf-16be').decode(bytes), encoding: 'utf-16be' };
  // UTF-16 không BOM: chữ ASCII để lại byte 0 đều đặn ở một phía.
  const n = Math.min(bytes.length, 2000) & ~1;
  let even = 0, odd = 0;
  for (let i = 0; i < n; i += 2) { if (!bytes[i]) even++; if (!bytes[i + 1]) odd++; }
  if (n >= 8 && odd > n * 0.2 && even < n * 0.02) return { text: as('utf-16le').decode(bytes), encoding: 'utf-16le' };
  if (n >= 8 && even > n * 0.2 && odd < n * 0.02) return { text: as('utf-16be').decode(bytes), encoding: 'utf-16be' };
  // `stream: true` để file bị cắt giữa một ký tự vẫn được nhận là UTF-8.
  try { return { text: as('utf-8', { fatal: true }).decode(bytes, { stream: true }), encoding: 'utf-8' }; } catch { /* không phải UTF-8 */ }
  return { text: as('windows-1258').decode(bytes), encoding: 'windows-1258', guessed: true };
}

export function looksBinary(text) {
  const head = text.slice(0, 4000);
  let bad = 0;
  for (let i = 0; i < head.length; i++) {
    const c = head.charCodeAt(i);
    if (c === 0) return true;
    if ((c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12) || c === 0xfffd) bad++;
  }
  return bad > head.length * 0.02;
}

/** Tách ô. `maxRows` để đọc thử, `tick`: xem progress.js. Trả `{ rows, unclosed }`, mỗi dòng là `{ r, cells }`. */
export async function parseCsv(text, delim, { maxRows = Infinity, tick } = {}) {
  const rows = [];
  let i = 0, r = 0, cells = [], unclosed = false, count = 0, truncated = false;
  const n = text.length;
  // Vị trí kế tiếp của từng ký tự được nhớ lại để không quét lặp trên dòng dài.
  let nextDelim = -2, nextLine = -2;
  const find = (ch, from, cached) => (cached >= from || cached === n ? cached : (cached = text.indexOf(ch, from)) < 0 ? n : cached);
  const push = (v) => {
    if (cells.length >= LIMITS.columns) { truncated = true; return; }
    cells.push(v);
    if (++count > LIMITS.cells) throw tooLarge('cells');
  };
  const endRow = () => {
    r++;
    if (r > LIMITS.rows) throw tooLarge('rows');
    if (cells.some((c) => c !== '')) rows.push({ r, cells });
    cells = [];
  };
  let turn = 0;
  while (i <= n && rows.length < maxRows) {
    if (tick && ++turn % 5000 === 0) { const wait = tick(i / n); if (wait) await wait; }
    if (i === n) { if (cells.length) { push(''); endRow(); } break; }
    if (text[i] === '"') {
      let v = '', at = i + 1;
      for (;;) {
        const q = text.indexOf('"', at);
        if (q < 0) { v += text.slice(at); i = n; unclosed = true; break; }
        v += text.slice(at, q);
        if (text[q + 1] === '"') { v += '"'; at = q + 2; continue; }
        i = q + 1;
        break;
      }
      nextDelim = find(delim, i, nextDelim);
      nextLine = find('\n', i, nextLine);
      const stop = Math.min(nextDelim, nextLine);
      push((v + text.slice(i, stop)).replace(/\r\n?/g, '\n').trim());
      i = stop;
    } else {
      nextDelim = find(delim, i, nextDelim);
      nextLine = find('\n', i, nextLine);
      const stop = Math.min(nextDelim, nextLine);
      // Excel hay ghi ="0123" để giữ số 0 ở đầu.
      push(text.slice(i, stop).trim().replace(/^="?([^"]*)"?$/, '$1'));
      i = stop;
    }
    if (i >= n) { endRow(); break; }
    if (text[i] === '\n') { endRow(); i++; } else {
      i++;
      if (i === n) { push(''); endRow(); break; }
    }
  }
  return { rows, unclosed, truncated };
}

/**
 * Chữ được tách theo dấu phẩy có ra một cái bảng không. Chỉ hỏi khi đã không nhận ra tiêu đề hay cột nào, nên chỉ cần một dấu hiệu là đủ:
 * một dòng có cả ngày lẫn số tiền, hoặc nhiều dòng có cùng số ô. Văn xuôi, nhật ký, mã nguồn thì số dấu phẩy mỗi dòng mỗi khác.
 */
export function looksTabular(rows) {
  const isMoney = (v) => { const a = /\d/.test(v) && parseAmount(v); return !!a && !a.error && !a.none; };
  const widths = new Map();
  let seen = 0;
  for (const row of rows.slice(0, 2000)) {
    const dated = row.cells.findIndex((v) => parseDate(v)?.date);
    if (dated >= 0 && row.cells.some((v, c) => c !== dated && isMoney(v))) return true;
    const n = row.cells.length;
    if (row.cells.filter((v) => !isBlank(v)).length >= 2) widths.set(n, (widths.get(n) ?? 0) + 1);
    if (widths.size) seen++; // không tính các dòng chữ đứng trước bảng
  }
  return [...widths].some(([n, count]) => (n > 2 ? count >= 2 && count >= seen * 0.5 : count >= 3 && count >= seen * 0.8));
}

const DELIMS = [',', ';', '\t', '|'];

/** `score(rows)` cho điểm một cách tách; cao hơn là giống sao kê hơn. */
export async function readCsv(bytes, score, tick) {
  let { text, encoding, guessed } = decodeText(bytes);
  if (looksBinary(text)) throw new StatementError('UNSUPPORTED_FORMAT', { kind: 'unknown' });
  text = text.replace(/^\ufeff/, '').normalize('NFC');
  if (!text.includes('\n')) text = text.replace(/\r/g, '\n'); // xuống dòng kiểu Mac cũ
  const directive = /^sep=([,;\t|])\r?\n/i.exec(text);
  if (directive) text = text.slice(directive[0].length);
  let delim = directive?.[1];
  if (!delim) {
    const head = text.slice(0, 200_000);
    let best = -1;
    for (const d of DELIMS) {
      const { rows } = await parseCsv(head, d, { maxRows: 100 });
      const widths = new Map();
      for (const x of rows) if (x.cells.length > 1) widths.set(x.cells.length, (widths.get(x.cells.length) ?? 0) + 1);
      const regular = Math.max(0, ...widths.values()) / Math.max(1, rows.length);
      const points = score(rows) * 10 + regular;
      if (points > best) { best = points; delim = d; }
    }
  }
  const { rows, unclosed, truncated } = await parseCsv(text, delim, { tick });
  return { sheets: [{ name: '', hidden: false, rows, merges: [] }], encoding, guessed: !!guessed, delimiter: delim, declared: !!directive, unclosed, truncated };
}
