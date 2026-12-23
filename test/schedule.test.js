import assert from 'node:assert/strict';
import { it } from 'node:test';
import { addDays, daysInMonth, isDate, MAX_DATE } from '../server/dates.js';
import { firstIndexAfter, nextDate, occurrenceDate, skipBefore, ungeneratedDates } from '../server/schedule.js';

const rule = (start_date, freq, interval = 1, extra = {}) => ({
  start_date, freq, interval, end_date: null, max_count: null, last_generated: null, generated_count: 0, ...extra,
});
const first = (r, n) => Array.from({ length: n }, (_, i) => occurrenceDate(r, i));

it('hằng tháng từ ngày 29, 30, 31: lấy ngày cuối tháng ngắn rồi quay lại đúng ngày', () => {
  assert.deepEqual(first(rule('2023-01-31', 'monthly'), 5), ['2023-01-31', '2023-02-28', '2023-03-31', '2023-04-30', '2023-05-31']);
  assert.deepEqual(first(rule('2024-01-31', 'monthly'), 3), ['2024-01-31', '2024-02-29', '2024-03-31']);
  assert.deepEqual(first(rule('2023-01-30', 'monthly'), 3), ['2023-01-30', '2023-02-28', '2023-03-30']);
  assert.deepEqual(first(rule('2023-12-29', 'monthly'), 4), ['2023-12-29', '2024-01-29', '2024-02-29', '2024-03-29']);
  assert.deepEqual(first(rule('2023-08-31', 'monthly', 3), 4), ['2023-08-31', '2023-11-30', '2024-02-29', '2024-05-31']);
});

it('hằng năm từ 29/2; thế kỷ không nhuận', () => {
  assert.deepEqual(first(rule('2024-02-29', 'yearly'), 5), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  assert.deepEqual(first(rule('2096-02-29', 'yearly', 4), 2), ['2096-02-29', '2100-02-28']);
});

it('hằng ngày, hằng tuần qua ranh giới tháng và năm', () => {
  assert.deepEqual(first(rule('2024-02-28', 'daily'), 3), ['2024-02-28', '2024-02-29', '2024-03-01']);
  assert.deepEqual(first(rule('2023-12-30', 'daily', 3), 2), ['2023-12-30', '2024-01-02']);
  assert.deepEqual(first(rule('2023-12-25', 'weekly', 2), 3), ['2023-12-25', '2024-01-08', '2024-01-22']);
});

it('end_date bao gồm, max_count, và giới hạn năm 2100', () => {
  const all = (r) => ungeneratedDates(r, { to: MAX_DATE, limit: 1000 });
  assert.deepEqual(all(rule('2024-01-31', 'monthly', 1, { end_date: '2024-03-31' })), ['2024-01-31', '2024-02-29', '2024-03-31']);
  assert.deepEqual(all(rule('2024-01-31', 'monthly', 1, { end_date: '2024-03-30' })), ['2024-01-31', '2024-02-29']);
  assert.deepEqual(all(rule('2024-01-31', 'monthly', 1, { max_count: 2 })), ['2024-01-31', '2024-02-29']);
  assert.deepEqual(all(rule('2100-12-30', 'daily')), ['2100-12-30', '2100-12-31']);
  assert.equal(nextDate(rule('2024-01-31', 'monthly', 1, { max_count: 2, last_generated: '2024-02-29', generated_count: 2 })), null);
  assert.equal(nextDate(rule('2024-01-31', 'monthly', 1, { last_generated: '2024-02-29', generated_count: 2 })), '2024-03-31');
});

it('đổi chu kỳ giữa chừng: chỉ lấy kỳ sau last_generated, max_count vẫn tính số kỳ đã sinh', () => {
  const r = rule('2024-01-01', 'monthly', 1, { max_count: 5, last_generated: '2024-01-03', generated_count: 3 });
  assert.deepEqual(ungeneratedDates(r, { to: MAX_DATE, limit: 10 }), ['2024-02-01', '2024-03-01']);
});

it('bỏ qua các kỳ trước ngày bật lại', () => {
  const r = rule('2024-01-31', 'monthly', 1, { last_generated: '2024-01-31', generated_count: 1 });
  assert.equal(skipBefore(r, '2024-04-30'), '2024-03-31'); // kỳ đúng ngày bật lại vẫn được sinh
  assert.equal(skipBefore(r, '2024-05-01'), '2024-04-30');
  assert.equal(skipBefore(r, '2024-02-29'), '2024-01-31');
  assert.equal(skipBefore({ ...r, last_generated: '2024-06-30' }, '2024-03-01'), '2024-06-30'); // không lùi lại
  assert.equal(skipBefore(rule('2024-01-31', 'monthly'), '2024-01-31'), null);
  assert.equal(skipBefore(rule('2024-01-31', 'monthly', 1, { end_date: '2024-02-29' }), '2024-05-01'), '2024-04-30');
});

/** Cách làm chậm và khác hẳn: đi từng ngày, hỏi "hôm nay có phải ngày của một kỳ không". */
function oracle({ start_date: start, freq, interval, end_date: end }, until) {
  const [y0, m0, d0] = start.split('-').map(Number);
  const out = [];
  let step = 0;
  for (let date = start; date <= until && (!end || date <= end); date = addDays(date, 1), step++) {
    const [y, m, d] = date.split('-').map(Number);
    const months = (y - y0) * 12 + m - m0;
    const every = { daily: interval, weekly: interval * 7, monthly: interval, yearly: interval * 12 }[freq];
    const hit = freq === 'daily' || freq === 'weekly'
      ? step % every === 0
      : months % every === 0 && d === Math.min(d0, daysInMonth(date.slice(0, 7)));
    if (hit) out.push(date);
  }
  return out;
}

it('khớp với cách tính từng ngày trên nhiều quy tắc ngẫu nhiên, dù chia thành nhiều lần sinh', () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const freqs = ['daily', 'weekly', 'monthly', 'yearly'];
  for (let i = 0; i < 400; i++) {
    let start = addDays('2019-01-01', random(2200));
    if (i % 3 === 0) start = `${start.slice(0, 7)}-${daysInMonth(start.slice(0, 7))}`;
    const r = rule(start, freqs[i % 4], 1 + random(i % 2 ? 3 : 14), {
      end_date: random(3) ? null : addDays(start, random(900)), max_count: random(3) ? null : 1 + random(30),
    });
    const until = addDays(start, 1500);
    const expected = oracle(r, until).slice(0, r.max_count ?? Infinity);
    assert.deepEqual(ungeneratedDates(r, { to: until, limit: 5000 }), expected, JSON.stringify(r));

    const from = addDays(start, random(1500));
    assert.deepEqual(ungeneratedDates(r, { from, to: until, limit: 5000 }), expected.filter((d) => d >= from), JSON.stringify({ r, from }));
    const at = firstIndexAfter(r, from);
    assert.ok(occurrenceDate(r, at) > from && (at === 0 || occurrenceDate(r, at - 1) <= from));

    const state = { ...r };
    const generated = [];
    for (let day = start; day <= until; day = addDays(day, 1 + random(200))) {
      const dates = ungeneratedDates(state, { to: day, limit: 1 + random(40) });
      if (!dates.length) continue;
      generated.push(...dates);
      Object.assign(state, { last_generated: dates.at(-1), generated_count: state.generated_count + dates.length });
    }
    generated.push(...ungeneratedDates(state, { to: until, limit: 5000 }));
    assert.deepEqual(generated, expected, JSON.stringify(r));
    assert.ok(expected.every(isDate));
  }
});
