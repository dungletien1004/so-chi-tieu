// Đọc một dòng gõ nhanh ("hôm qua grab 52k") thành số tiền, ngày và ghi chú. Module thuần, không đụng DOM hay cài đặt.
import { MAX_AMOUNT, isDate, shiftDate } from './format.js';

const L = '(?<![\\p{L}\\p{N}\\p{M}])';
const R = '(?![\\p{L}\\p{N}\\p{M}])';

/* ---------- Số tiền ---------- */
// Dấu chấm và phẩy đều được: đủ nhóm ba số là dấu ngàn, một hoặc hai số lẻ là phần thập phân.
const NUM = '\\d{1,3}(?:[.,]\\d{3})+(?!\\d)|\\d+(?:[.,]\\d{1,2}(?!\\d))?';
const UNITS = {
  k: 1e3, 'nghìn': 1e3, nghin: 1e3, 'ngàn': 1e3, ngan: 1e3, thousand: 1e3,
  tr: 1e6, 'triệu': 1e6, trieu: 1e6, 'củ': 1e6, cu: 1e6, m: 1e6, mil: 1e6, million: 1e6,
  'tỷ': 1e9, 'tỉ': 1e9, ty: 1e9, ti: 1e9, billion: 1e9,
};
// Viết rời khỏi số thì phải đúng chữ: "2 ti vi" là hai cái ti vi, "2ti" mới là hai tỉ.
const SPACED = 'k|nghìn|nghin|ngàn|ngan|thousand|triệu|trieu|tr|củ|million|tỷ|tỉ|billion';
const ATTACHED = 'cu|ty|ti|mil|m';
const CURRENCY = '₫|đồng|đ|vnđ|vnd|usd|eur|[$€£¥₩฿]';
const TERM = new RegExp(
  `(?:(\\d{1,3})\\s?[x×*]\\s?)?(${NUM})` +
  `(?:(?:\\s?(${SPACED})|(${ATTACHED}))(?:(\\d{1,3})(k)?|(\\s?(?:rưỡi|ruoi))|\\s(\\d{1,3})\\s?(?:k|nghìn|nghin|ngàn|ngan))?${R})?` +
  `(\\s?(?:${CURRENCY})${R}|(?:d|dong)${R}|\\s?[$€£¥₩฿₫])?`, 'uy');

const toNumber = (s) => (/^\d{1,3}([.,]\d{3})+$/.test(s) ? Number(s.replace(/[.,]/g, '')) : Number(s.replace(',', '.')));

/** Số trần giống năm (2025) hoặc giống số điện thoại, mã đơn (84912345678): có thể là tiền nhưng phải hỏi lại. 2.000 ₫ gửi xe thì là tiền. */
const likeYear = (n) => n >= 1900 && n <= 2100 && n % 500 !== 0;
const likeCode = (digits) => digits.length >= 8 && !digits.endsWith('000');

/** Một số hạng bắt đầu đúng tại `at`, hoặc null. `rank`: 4 = chắc chắn là tiền, 2 = "5m", 1 = số trần, 0.5 = số trần đáng ngờ, 0 = số lẻ không đơn vị. */
function term(low, at) {
  TERM.lastIndex = at;
  const m = TERM.exec(low);
  if (!m) return null;
  let [all, times, digits, spaced, attached, tail, tailK, half, thousands, currency] = m;
  // Chỉ đơn vị từ triệu trở lên mới có phần nghìn viết rời ("1 triệu 200k"); "35k 20k" là hai khoản.
  const unit = spaced || attached;
  const size = UNITS[unit] || 1;
  if (thousands && size < 1e6) return null;
  if (!unit && digits.length > 1 && digits[0] === '0') return null; // số điện thoại, mã đơn
  let value = toNumber(digits) * size;
  if (tail) value += tailK ? Number(tail) * 1e3 : Number(`0.${tail}`) * size;
  if (thousands) value += Number(thousands) * 1e3;
  if (half) value += size / 2;
  const whole = Math.round(value);
  const decimal = !unit && Math.abs(whole - value) > 1e-9;
  const rank = decimal ? 0 : unit === 'm' ? 2 : unit || currency || /[.,]/.test(digits) ? 4 : likeYear(whole) || likeCode(digits) ? 0.5 : 1;
  // "3x15k" là phép nhân, "40x60" thì là kích thước.
  if (times && rank < 4) return null;
  return { value: whole * (times ? Number(times) : 1), rank, end: at + all.length };
}

function amounts(low) {
  const found = [];
  let i = 0;
  while (i < low.length) {
    if (!/\d/.test(low[i])) { i++; continue; }
    let from = i;
    if (/[$€£¥₩฿₫]/.test(low[from - 1] || '')) from--;
    const prefixed = from < i;
    const before = low.slice(0, from);
    const glued = /[\p{L}\p{N}\p{M}/]$/u.test(before) || /\d[-–.,+]+$/.test(before);
    const c = glued ? null : term(low, i);
    if (c) {
      let { value, rank, end } = c;
      while (low[end] === '+' && /\d/.test(low[end + 1] || '')) { // "35k+20k"
        const next = term(low, end + 1);
        if (!next) break;
        value += next.value;
        rank = Math.max(rank, next.rank);
        end = next.end;
      }
      const after = low.slice(end);
      const cut = /^[\p{L}\p{N}\p{M}%]/u.test(after) || /^[-–.,]+\d/.test(after) || (rank < 4 && after.startsWith('/'));
      if (!cut) {
        if (prefixed && rank) rank = 4;
        const plus = /(?:^|\s)\+\s?$/.exec(before);
        const minus = /(?:^|\s)[-−]$/.exec(before);
        const sign = plus ? '+' : minus ? '-' : '';
        if (sign) from -= (plus || minus)[0].trimStart().length;
        found.push({ value, rank, sign, from, end });
        i = end;
        continue;
      }
    }
    while (i < low.length && /[\d.,]/.test(low[i])) i++;
  }
  return found;
}

function pick(found) {
  const best = Math.max(...found.map((x) => x.rank));
  const top = found.filter((x) => x.rank === best);
  // Nhiều số trần như "phở 2 tô 100": số lớn nhất mới là tiền.
  const hit = best >= 2 ? top[0] : top.reduce((a, b) => (b.value > a.value ? b : a));
  return { hit, more: best === 4 && top.length > 1 };
}

/* ---------- Ngày ---------- */
const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
const NOT_UNIT = `(?!\\s?(?:${SPACED}|${CURRENCY})${R})`;
const relative = (pattern, n) => [new RegExp(`${L}(?:${pattern})${R}`, 'u'), (m, today) => shiftDate(today, n)];
/** Ngày gần nhất đã qua, không tính hôm nay. */
const lastWeekday = (pattern, day) => [new RegExp(`${L}(?:${pattern})${R}${NOT_UNIT}`, 'u'), (m, today) => {
  const target = day ?? Number(m[1]) - 1;
  return shiftDate(today, -(((weekday(today) - target + 6) % 7) + 1));
}];
const VI = [
  relative('hôm kia|hom kia', -2),
  relative('(?:hôm|sáng|trưa|chiều|tối|đêm) qua|(?:hom|sang|trua|chieu|toi|dem) qua|hqua', -1),
  relative('hôm nay|hom nay|hnay', 0),
  lastWeekday('(?:t|thứ |thu )([2-7])'),
  ...['hai', 'ba', 'tư|tu', 'năm|nam', 'sáu|sau', 'bảy|bay'].map((name, i) => lastWeekday(`thứ (?:${name})`, i + 1)),
  lastWeekday('cn|chủ nhật|chu nhat', 0),
];
const EN = [
  relative('day before yesterday', -2), relative('yesterday|last night', -1), relative('today', 0),
  ...['sun(?:day)?', 'mon(?:day)?', 'tue(?:s|sday)?', 'wed(?:nesday)?', 'thu(?:rs|rsday)?', 'fri(?:day)?', 'sat(?:urday)?']
    .map((name, i) => lastWeekday(`(?:last |on )?(?:${name})`, i)),
];
const pad = (n) => String(n).padStart(2, '0');
// "1/2 kg thịt", "3/4 con gà" là phân số chứ không phải ngày.
const PART = new RegExp(`^\\s?(?:kg|ký|kí|ky|lạng|lang|cân|can|gram|g|lít|lit|l|ml|mét|met|m|con|cái|cai|quả|trái|ổ|phần|phan|chai|hộp|hop|thùng|thung|gói|goi|bịch|bich|lon|tô|ly|miếng|mieng|suất|suat|buồng|chỉ|giá|gia|tiền|tháng|thang|ngày|ngay|năm|lb|lbs|oz|pounds?|cups?|dozen|packs?|off|price)${R}`, 'u');
const isPart = (m, low) => /^(?:1\/[234]|2\/3|3\/4)$/.test(m[0]) && PART.test(low.slice(m.index + m[0].length));

function dayMonth(m, today, lang) {
  let [, d, mo, y] = m;
  if (lang === 'en' && Number(mo) > 12) [d, mo] = [mo, d]; // "3/25" chỉ có thể là tháng/ngày
  const at = (year) => `${year}-${pad(mo)}-${pad(d)}`;
  if (y) return at(y.length === 2 ? `20${y}` : y);
  // Không ghi năm thì lấy lần gần nhất đã tới; lùi tối đa 8 năm để tìm được 29/2.
  for (let year = Number(today.slice(0, 4)), n = 0; n <= 8; year--, n++) if (isDate(at(year)) && at(year) <= today) return at(year);
  return '';
}

function findDate(low, today, lang) {
  const dm = new RegExp(`(?<![\\d/.,\\p{L}])(?:(?:ngày|ngay|hôm|hom|on) )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?!/)${R}`, 'gu');
  const m = [...low.matchAll(dm)].find((x) => !isPart(x, low));
  const date = m && dayMonth(m, today, lang);
  if (date && isDate(date)) return { date, from: m.index, end: m.index + m[0].length };
  for (const [re, get] of lang === 'en' ? [...EN, ...VI] : VI) {
    const hit = re.exec(low);
    if (hit) return { date: get(hit, today), from: hit.index, end: hit.index + hit[0].length };
  }
  return null;
}

/**
 * Trả về { amount, small, more, sign, date, note, problem }.
 * - amount: số nguyên hoặc null; problem: '' | 'none' (chưa thấy số tiền) | 'decimal' (số lẻ không đơn vị) | 'max'.
 * - small: số trần dưới 1.000 với VND. Người dùng phải tự chọn có nhân 1.000 hay không.
 * - ask: các hệ số để hỏi "Ý bạn là", rỗng khi không cần hỏi: số nhỏ và số giống năm hỏi [1000, 1], số giống số điện thoại chỉ hỏi [1].
 * - more: có nhiều số tiền rõ ràng, đang lấy số đầu tiên.
 * - sign: '+' thu, '-' chi, '' không ghi. date: null nếu không nhắc tới ngày.
 */
export function parseQuick(text, { today, lang = 'vi', currency = 'VND' }) {
  let src = String(text).normalize('NFC');
  let low = src.toLowerCase();
  if (low.length !== src.length) src = low; // vài chữ hiếm đổi độ dài khi viết thường, khi đó vị trí bị lệch
  const day = findDate(low, today, lang);
  const spans = day ? [day] : [];
  // Thay ngày bằng khoảng trắng cùng độ dài để số trong ngày không bị đọc thành tiền.
  if (day) low = low.slice(0, day.from) + ' '.repeat(day.end - day.from) + low.slice(day.end);

  const found = amounts(low).filter((x) => x.value > 0 || x.rank === 0);
  if (currency !== 'VND') for (const x of found) if (x.rank === 0.5 && x.value <= 2100) x.rank = 1; // 2.025 USD là số tiền bình thường
  const out = { amount: null, small: false, ask: [], more: false, sign: '', date: day?.date ?? null, note: '', problem: 'none' };
  if (found.length) {
    const { hit, more } = pick(found);
    if (hit.rank === 0) out.problem = 'decimal';
    else {
      spans.push(hit);
      out.sign = hit.sign;
      if (hit.value > MAX_AMOUNT) out.problem = 'max';
      else {
        const vnd = currency === 'VND';
        const small = vnd && hit.rank === 1 && hit.value < 1000;
        const year = hit.rank === 0.5 && hit.value <= 2100;
        Object.assign(out, { amount: hit.value, more, problem: '', small, ask: small || (year && vnd) ? [1000, 1] : hit.rank === 0.5 && !year ? [1] : [] });
      }
    }
  }
  let note = '';
  let at = 0;
  for (const s of spans.sort((a, b) => a.from - b.from)) {
    note += src.slice(at, s.from) + ' ';
    at = s.end;
  }
  out.note = (note + src.slice(at)).replace(/\s+/g, ' ').replace(/^[\s,;:.\-–]+|[\s,;:\-–]+$/g, '');
  return out;
}
