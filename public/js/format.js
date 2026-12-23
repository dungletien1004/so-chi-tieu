import { settings } from './settings.js';
import { t } from './i18n.js';

export const MAX_AMOUNT = 1_000_000_000_000;
const locale = () => (settings.lang === 'en' ? 'en-US' : 'vi-VN');
const cache = new Map();
function intl(opts) {
  const key = locale() + JSON.stringify(opts);
  if (!cache.has(key)) cache.set(key, new Intl.NumberFormat(locale(), opts));
  return cache.get(key);
}
const currencyFmt = () =>
  intl({ style: 'currency', currency: settings.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 0 });

export const num = (n) => intl({ maximumFractionDigits: 0 }).format(n);
export const money = (n) => (n < 0 ? '−' : '') + currencyFmt().format(Math.abs(n));
export const symbol = () => currencyFmt().formatToParts(0).find((p) => p.type === 'currency').value;
export const percent = (r) =>
  (r > 0 && r < 0.001 ? '<' : '') + intl({ maximumFractionDigits: 1 }).format(r > 0 && r < 0.001 ? 0.1 : r * 100) + '%';

/** 1500000 -> "1,5 tr" / "1.5M"; dùng cho trục biểu đồ. */
export function compact(n) {
  const units = settings.lang === 'en' ? ['B', 'M', 'K'] : ['\u00a0tỷ', '\u00a0tr', '\u00a0k'];
  const i = [1e9, 1e6, 1e3].findIndex((size) => Math.abs(n) >= size);
  return i < 0 ? num(n) : intl({ maximumFractionDigits: 2 }).format(n / [1e9, 1e6, 1e3][i]) + units[i];
}

/** Số gọn cho ô lịch, tối đa 5 ký tự: 470000 -> "470k", 4850000 -> "4,9tr", 12500000 -> "13tr". */
export function tiny(n) {
  const units = settings.lang === 'en' ? ['B', 'M', 'K', ''] : ['tỷ', 'tr', 'k', ''];
  const sizes = [1e9, 1e6, 1e3, 1];
  let i = sizes.findIndex((size) => n >= size);
  if (i < 0) i = 3;
  if (i && Math.round(n / sizes[i]) >= 1000) i--; // 999.900 là "1tr", không phải "1000k"
  const text = (digits) => intl({ maximumFractionDigits: digits }).format(n / sizes[i]) + units[i];
  const full = text(i < 2 || n < 1e4 ? 1 : 0);
  return full.length > 5 ? text(0) : full;
}

/** Số tiền trong câu văn, đã làm tròn: "150 nghìn", "1,2 triệu", "150K"; tiền tệ khác VND lấy 2 chữ số có nghĩa. */
export function about(n) {
  if (settings.currency !== 'VND') {
    const step = 10 ** Math.max(0, Math.floor(Math.log10(n || 1)) - 1);
    return money(Math.round(n / step) * step);
  }
  if (n < 1000) return money(n);
  const round = n < 1e5 ? Math.round(n / 1e3) * 1e3 : n < 995e3 ? Math.round(n / 1e4) * 1e4 : Math.round(n / 1e5) * 1e5;
  const i = [1e9, 1e6, 1e3].findIndex((size) => round >= size);
  const units = settings.lang === 'en' ? ['B', 'M', 'K'] : ['\u00a0tỷ', '\u00a0triệu', '\u00a0nghìn'];
  return intl({ maximumFractionDigits: i ? 1 : 2 }).format(round / [1e9, 1e6, 1e3][i]) + units[i];
}

/** Đọc số tiền thành lời ngắn để dễ thấy thừa hay thiếu số 0: 1550000 -> "1 triệu 550 nghìn đồng". */
export function spell(n) {
  const names = settings.lang === 'en' ? ['billion', 'million', 'thousand', ''] : ['tỷ', 'triệu', 'nghìn', ''];
  const parts = [];
  [1e9, 1e6, 1e3, 1].forEach((size, i) => {
    const q = Math.floor(n / size);
    if (q) parts.push(`${num(q)} ${names[i]}`.trim());
    n -= q * size;
  });
  return parts.join(' ') + ' ' + (settings.currency === 'VND' ? t('đồng') : settings.currency);
}

/**
 * Đổi giữa cách viết số đang hiển thị và cách viết chuẩn nội bộ (chấm = ngàn, phẩy = thập phân).
 * Tiếng Anh thì hai dấu đảo nhau, nên hàm này là nghịch đảo của chính nó.
 */
export const canon = (text) => (settings.lang === 'en' ? text.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.')) : text);

const UNITS = { k: 1e3, 'nghìn': 1e3, 'ngàn': 1e3, tr: 1e6, 'triệu': 1e6, m: 1e6, 'tỷ': 1e9, 'tỉ': 1e9, ty: 1e9, b: 1e9 };

/** "50.000", "50k", "1,5tr", "1tr2", "1,500,000" -> số nguyên; không hiểu được -> null. */
export function parseMoney(text) {
  let v = canon(String(text)).toLowerCase().replace(/[\s₫$€£¥₩฿]|vnd|đồng|đ/g, '');
  if (/^\d{1,3}(,\d{3})+$/.test(v)) v = v.replace(/,/g, '');
  const m = /^(\d[\d.]*)(?:,(\d*))?(?:(k|nghìn|ngàn|triệu|tr|m|tỷ|tỉ|ty|b)(\d{1,3})?)?$/.exec(v);
  if (!m) return null;
  const whole = m[1].replace(/\./g, '');
  const dec = m[2] || m[4] || '';
  if (m[2] !== undefined && m[4]) return null; // "1,5tr2"
  if (m[3]) return Math.round(Number(`${whole}.${dec || 0}`) * UNITS[m[3]]);
  if (dec.length === 3) return Number(whole + dec);
  return dec ? null : Number(whole);
}

const OPERATOR = /[+\-−*x×/:]/i;
export const isSum = (text) => /\d/.test(text) && OPERATOR.test(text);

/** Như parseMoney, thêm phép tính đơn giản: "35+20", "3x15k", "120k/4". Nhân chia trước, dấu thừa ở cuối được bỏ qua. */
export function calcMoney(text) {
  const parts = String(text).trim().replace(/[+\-−*x×/:]\s*$/i, '').split(/([+\-−*x×/:])/i);
  if (parts.length === 1) return parseMoney(parts[0]);
  const factor = (p) => parseMoney(p) ?? (/^\s*\d+[.,]\d+\s*$/.test(p) ? Number(p.trim().replace(',', '.')) : null);
  let total = 0;
  let sign = 1;
  for (let i = 0; i < parts.length; i++) {
    const alone = !/[*x×/:]/i.test(parts[i + 1] || '');
    let value = alone ? parseMoney(parts[i]) : factor(parts[i]);
    if (value === null) return null;
    for (i++; /[*x×/:]/i.test(parts[i] || ''); i += 2) {
      const by = factor(parts[i + 1]);
      const divide = /[/:]/.test(parts[i]);
      if (by === null || (divide && !by)) return null;
      value = divide ? value / by : value * by;
    }
    total += sign * value;
    sign = parts[i] === '+' ? 1 : -1;
  }
  total = Math.round(total);
  return total < 0 || !Number.isFinite(total) ? null : total;
}

/* ---------- Ngày tháng (theo giờ máy, không dùng UTC) ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export function dayOffset(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
}
/** Ngày lớn nhất ứng dụng chấp nhận (khớp isDate). */
export const MAX_DATE = '2100-12-31';
export const daysInMonth = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
};
/** Số ngày từ `from` đến `to`. */
export const daysBetween = (from, to) => (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 864e5;
/** Cộng n ngày vào một ngày YYYY-MM-DD. */
export const shiftDate = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const thisMonth = () => today().slice(0, 7);
export const isMonth = (m) => typeof m === 'string' && /^((19|20)[0-9]{2}|2100)-(0[1-9]|1[0-2])$/.test(m);
export function isDate(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const x = new Date(d + 'T00:00:00Z');
  return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === d && d >= '1900' && d < '2101';
}
export function addMonths(m, n) {
  const [y, mo] = m.split('-').map(Number);
  const i = y * 12 + mo - 1 + n;
  return `${String(Math.floor(i / 12)).padStart(4, '0')}-${pad((i % 12) + 1)}`;
}
export function monthRange(m) {
  const [y, mo] = m.split('-').map(Number);
  return { from: `${m}-01`, to: `${m}-${pad(new Date(y, mo, 0).getDate())}` };
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthOption = (i) => (settings.lang === 'en' ? MONTHS[i - 1] : `Tháng ${i}`);
export const monthTick = (m) => (settings.lang === 'en' ? MON[Number(m.slice(5)) - 1] : `T${Number(m.slice(5))}`);
export const monthName = (m) =>
  settings.lang === 'en' ? `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : `tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`;
export const dateText = (d) =>
  settings.lang === 'en'
    ? `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`
    : `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Như dateText nhưng chỉ ghi năm khi khác năm nay: "23/12", "Dec 23". */
export function shortDate(d) {
  if (d.slice(0, 4) !== today().slice(0, 4)) return dateText(d);
  return settings.lang === 'en' ? `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}` : `${d.slice(8, 10)}/${d.slice(5, 7)}`;
}
/** Tháng ở đầu trang: "Tháng 12", khác năm nay thì "Tháng 11/2025". */
export function monthTitle(m) {
  const name = monthOption(Number(m.slice(5)));
  if (m.slice(0, 4) === today().slice(0, 4)) return name;
  return `${name}${settings.lang === 'en' ? ' ' : '/'}${m.slice(0, 4)}`;
}

const DOW = {
  vi: ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};
/** Tên cột trong lịch, tuần bắt đầu từ thứ Hai. */
export const weekHeads = () => (settings.lang === 'en' ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] : ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']);
/** 0 = Chủ nhật … 6 = thứ Bảy. */
export const weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
/** Tên thứ viết giữa câu: "thứ Tư", "Wednesday". */
export const weekdayName = (d) => { const name = DOW[settings.lang][weekday(d)]; return settings.lang === 'en' ? name : name[0].toLowerCase() + name.slice(1); };
/** "Thứ Tư 23/12". */
export const weekdayDate = (d) => `${DOW[settings.lang][weekday(d)]}${settings.lang === 'en' ? ', ' : ' '}${shortDate(d)}`;
/** "Hôm nay", "Hôm qua" hoặc tên thứ. */
export function dayName(d) {
  if (d === today()) return t('Hôm nay');
  if (d === dayOffset(-1)) return t('Hôm qua');
  return DOW[settings.lang][weekday(d)];
}
export const dayLabel = (d) => `${dayName(d)}, ${shortDate(d)}`;
