// Đọc ngày và số tiền. Tiền bên trong thư viện là số nguyên theo xu (1 đồng = 100) để so số dư không lệch vì số thực.
import { fold, isBlank } from './text.js';

const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_MS = 86400000;

export function isoDate(y, m, d) {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Số serial của Excel -> `{ date, time }`. Không có phần lẻ thì coi như không có giờ. */
export function serialToDate(serial, date1904 = false) {
  if (!Number.isFinite(serial)) return null;
  const ms = Math.round((serial + (date1904 ? 1462 : 0) - 25569) * 86400) * 1000;
  if (Math.abs(ms) > 8e15) return null;
  const at = new Date(ms);
  const date = isoDate(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate());
  if (!date) return null;
  return { date, time: ms % DAY_MS ? at.toISOString().slice(11, 19) : null };
}

/** Giờ ở đầu hoặc trong một đoạn chữ ngắn. Excel tiếng Việt ghi SA/CH thay cho AM/PM. */
export function parseTime(v) {
  if (typeof v === 'object' && v) return v.time;
  if (typeof v === 'number') {
    if (v < 0 || v >= 1) return null;
    const s = Math.round(v * 86400) % 86400;
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  }
  const m = /(?:^|\D)(\d{1,2}):(\d{2})(?::(\d{2}))?(?!\d)\s*(?:(am|pm|sa|ch)\b)?/i.exec(String(v ?? '').slice(0, 60));
  if (!m) return null;
  let h = +m[1];
  if (m[4] && h <= 12) h = (h % 12) + (/^(?:pm|ch)$/i.test(m[4]) ? 12 : 0);
  if (h > 23 || +m[2] > 59 || +(m[3] ?? 0) > 59) return null;
  return `${pad(h)}:${m[2]}:${m[3] ?? '00'}`;
}

const DMY = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/;
const YMD = /^(\d{4})([/.-])(\d{1,2})\2(\d{1,2})(?!\d)/;
const DMONY = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ ,-]+(\d{4}|\d{2})(?!\d)/i;
const TIME_FIRST = /^\d{1,2}:\d{2}(?::\d{2})?[\s,;-]+(?=\d)/;

/**
 * Ô phải bắt đầu bằng ngày (hoặc giờ rồi ngày). Trả `{ date, time, rest, swapped }` hoặc null.
 * `rest` là chữ còn lại, ví dụ số chứng từ của Vietcombank.
 * `swapped`: không hợp lệ khi đọc ngày trước tháng nhưng hợp lệ nếu đảo lại (khi đó `date` là null).
 */
export function parseDate(v, order = 'dmy') {
  if (isBlank(v)) return null;
  if (typeof v === 'object') return { date: v.date, time: v.time, rest: '' };
  if (typeof v === 'number') return null;
  let s = v.slice(0, 300).trim();
  const first = s.charCodeAt(0);
  if (!(first >= 48 && first <= 57)) return null;
  let lead = null;
  const tf = TIME_FIRST.exec(s);
  if (tf) { lead = parseTime(tf[0]); s = s.slice(tf[0].length); }
  let m, date, swapped = false;
  if ((m = DMY.exec(s))) {
    if (m[2] === '.' && m[4].length === 2) return null;
    const y = m[4].length === 2 ? 2000 + +m[4] : +m[4];
    const [d, mo] = order === 'mdy' ? [+m[3], +m[1]] : [+m[1], +m[3]];
    date = isoDate(y, mo, d);
    swapped = !date && !!isoDate(y, d, mo);
  } else if ((m = YMD.exec(s))) {
    date = isoDate(+m[1], +m[3], +m[4]);
  } else if ((m = DMONY.exec(s))) {
    date = isoDate(m[3].length === 2 ? 2000 + +m[3] : +m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  } else return null;
  if (!date) return swapped ? { date: null, time: null, rest: '', swapped } : null;
  let rest = s.slice(m[0].length).replace(/^T(?=\d)/, ' ');
  let time = lead;
  if (!time) {
    const tm = /^[\s,;-]*\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:\s*(?:am|pm|sa|ch)\b)?(?!\d)/i.exec(rest);
    if (tm && (time = parseTime(tm[0]))) rest = rest.slice(tm[0].length);
  }
  return { date, time, rest: rest.trim() };
}

/**
 * Mọi ngày đều có thể đảo ngày/tháng, và khi đảo lại thì khoảng thời gian ngắn hơn hẳn: 01/10, 02/10, 03/10 bị đọc
 * thành 10/01, 10/02, 10/03. Số dư không phát hiện được lỗi này vì nó không phụ thuộc ngày.
 */
export function looksSwapped(dates) {
  const plain = new Set(dates);
  if (plain.size < 2) return false;
  const days = (list) => { const t = list.map((x) => Date.parse(x)); return t.reduce((a, b) => Math.max(a, b)) - t.reduce((a, b) => Math.min(a, b)); };
  const swapped = [];
  for (const x of plain) {
    if (+x.slice(8) > 12) return false;
    swapped.push(`${x.slice(0, 4)}-${x.slice(8)}-${x.slice(5, 7)}`);
  }
  return days(swapped) < days([...plain]);
}

const MAX_CENTS = 9e15;
const FOREIGN = /\b(usd|eur|jpy|gbp|aud|cny|krw|sgd|thb|cad|chf|hkd)\b/;
export const foreignCurrency = (folded) => FOREIGN.exec(folded)?.[1].toUpperCase() ?? null;

/**
 * Trả `{ cents, sep, plus }`, `{ cents: 0, none: true }` khi ô trống hoặc là gạch ngang, hoặc `{ error }`.
 * `sep` là dấu ngăn nghìn đã gặp, để phát hiện file trộn hai kiểu số.
 */
export function parseAmount(v) {
  if (isBlank(v)) return { cents: 0, none: true };
  if (typeof v === 'number') {
    const cents = Math.round(v * 100);
    // Lệch quá sai số của số thực nghĩa là ô có hơn hai chữ số thập phân: không phải tiền.
    if (!Number.isFinite(v) || Math.abs(cents) > MAX_CENTS || Math.abs(v * 100 - cents) > 1e-3 + Math.abs(cents) * 1e-12) return { error: 'FORMAT' };
    return { cents: cents || 0 };
  }
  if (typeof v !== 'string' || v.length > 60) return { error: 'FORMAT' };
  let s = fold(v).replace(/[\s\u00a0\u202f\u2009]+/g, ' ').trim();
  if (foreignCurrency(s)) return { error: 'CURRENCY' };
  s = s.replace(/^vnd\s*|\s*(?:vnd|dong|d|₫)\.?$|₫/g, '').trim();
  if (/^[-\u2010-\u2015\u2212]*$/.test(s)) return { cents: 0, none: true };
  let sign = 1, plus = false, m;
  if ((m = /^\((.+)\)$/.exec(s))) { sign = -1; s = m[1].trim(); }
  if ((m = /^([+\-\u2010-\u2015\u2212])\s*(?:vnd\s*)?(.+)$/.exec(s) ?? /^(.+?)\s*([+\-\u2212])$/.exec(s))) {
    const [mark, body] = /\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
    if (mark === '+') plus = true; else sign = -sign;
    s = body.trim();
  }
  let sep = null, whole, frac = '';
  if (/^\d+$/.test(s)) whole = s;
  else if ((m = /^(\d+)[.,](\d{2}|0)$/.exec(s))) [, whole, frac] = m;
  else if ((m = /^([1-9]\d{0,2}(?:([.,' ])\d{3})(?:\2\d{3})*)(?:([.,])(\d{2}|0))?$/.exec(s)) && m[2] !== m[3]) {
    sep = m[2]; whole = m[1].replace(/\D/g, ''); frac = m[4] ?? '';
  } else return { error: 'FORMAT' };
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0') || 0);
  if (cents > MAX_CENTS) return { error: 'FORMAT' };
  return { cents: cents ? sign * cents : 0, sep, plus };
}
