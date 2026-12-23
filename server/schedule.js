// Lịch của giao dịch định kỳ: hàm thuần, chỉ nhận và trả ngày dạng 'YYYY-MM-DD'.
// Kỳ thứ n luôn tính thẳng từ start_date, không cộng dồn từ kỳ trước (31/1 → 28/2 → 31/3).
//
// `rule` cần: start_date, freq, interval, end_date|null, max_count|null, last_generated|null, generated_count.
import { addDays, addMonths, daysBetween, daysInMonth, MAX_DATE } from './dates.js';

const DAYS = { daily: 1, weekly: 7 };
const MONTHS = { monthly: 1, yearly: 12 };

const monthIndex = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));

/** Ngày của kỳ thứ n (n = 0, 1, 2…), chưa xét điều kiện kết thúc. */
export function occurrenceDate({ start_date: start, freq, interval }, n) {
  if (DAYS[freq]) return addDays(start, n * interval * DAYS[freq]);
  const month = addMonths(start.slice(0, 7), n * interval * MONTHS[freq]);
  const day = Math.min(Number(start.slice(8)), daysInMonth(month));
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** Chỉ số nhỏ nhất có ngày > `date`; `date` null nghĩa là từ kỳ đầu tiên. */
export function firstIndexAfter(rule, date) {
  if (date === null || date < rule.start_date) return 0;
  if (DAYS[rule.freq]) {
    return Math.floor(daysBetween(rule.start_date, date) / (rule.interval * DAYS[rule.freq])) + 1;
  }
  const n = Math.floor((monthIndex(date) - monthIndex(rule.start_date)) / (rule.interval * MONTHS[rule.freq]));
  return occurrenceDate(rule, n) > date ? n : n + 1;
}

/**
 * Các kỳ chưa sinh có ngày trong [from, to], tăng dần, tối đa `limit` kỳ. `from` null = không chặn dưới.
 * max_count đếm theo số kỳ đã sinh (generated_count) cộng các kỳ chưa sinh đứng trước, nên vẫn đúng
 * sau khi người dùng đổi freq/interval giữa chừng.
 */
export function ungeneratedDates(rule, { from = null, to, limit }) {
  const first = firstIndexAfter(rule, rule.last_generated);
  const start = from === null ? first : Math.max(first, firstIndexAfter(rule, addDays(from, -1)));
  const stop = rule.max_count === null ? Infinity : first + rule.max_count - rule.generated_count;
  const last = [to, rule.end_date ?? MAX_DATE, MAX_DATE].sort()[0];
  const dates = [];
  for (let n = start; n < stop && dates.length < limit; n++) {
    const date = occurrenceDate(rule, n);
    if (date > last) break;
    dates.push(date);
  }
  return dates;
}

/**
 * Giá trị last_generated mới khi bật lại quy tắc và bỏ qua mọi kỳ trước `resumeFrom`: kỳ cuối cùng có ngày
 * < resumeFrom, không bao giờ lùi lại. Không xét end_date/max_count, nên về sau có nới hai giới hạn này thì
 * các kỳ đã bỏ qua cũng không sống lại.
 */
export function skipBefore(rule, resumeFrom) {
  const n = firstIndexAfter(rule, addDays(resumeFrom, -1));
  const skipped = n === 0 ? null : occurrenceDate(rule, n - 1);
  if (skipped === null) return rule.last_generated;
  return rule.last_generated !== null && rule.last_generated > skipped ? rule.last_generated : skipped;
}

/** Kỳ đầu tiên chưa sinh, hoặc null nếu quy tắc đã hết. */
export const nextDate = (rule) => ungeneratedDates(rule, { to: MAX_DATE, limit: 1 })[0] ?? null;
