import assert from 'node:assert/strict';
import { it } from 'node:test';
import { addMonths, currentMonth, daysInMonth, isDate, today } from '../server/dates.js';

it('hôm nay và tháng này theo giờ máy, không theo UTC', (t) => {
  const old = process.env.TZ;
  t.after(() => { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; });
  for (const [zone, now, day] of [
    ['Asia/Ho_Chi_Minh', '2024-12-31T16:59:59Z', '2024-12-31'],
    ['Asia/Ho_Chi_Minh', '2024-12-31T17:00:00Z', '2025-01-01'],
    ['Asia/Ho_Chi_Minh', '2024-02-28T17:00:00Z', '2024-02-29'],
    ['America/Los_Angeles', '2025-01-01T07:59:59Z', '2024-12-31'],
  ]) {
    process.env.TZ = zone;
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) });
    assert.equal(today(), day, `${zone} ${now}`);
    assert.equal(currentMonth(), day.slice(0, 7));
    t.mock.timers.reset();
  }
});

it('năm nhuận và ranh giới năm', () => {
  assert.deepEqual(['1900-02', '2000-02', '2023-02', '2024-02', '2100-02', '2024-12'].map(daysInMonth), [28, 29, 28, 29, 28, 31]);
  assert.ok(isDate('2000-02-29'));
  assert.ok(!isDate('1900-02-29'));
  assert.equal(addMonths('2024-12', 1), '2025-01');
  assert.equal(addMonths('2024-01', -1), '2023-12');
  assert.equal(addMonths('1900-01', -1), '1899-12');
  assert.equal(addMonths('2024-01', -35), '2021-02');
});
