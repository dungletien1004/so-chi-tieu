// Lỗi tìm thấy khi rà soát giao diện, và câu nhận xét, so cùng kỳ đối chiếu với cách tính thẳng từ giao dịch trên dữ liệu ngẫu nhiên.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalApi } from '../public/js/api-local.js';
import { samePeriod } from '../public/js/compare.js';
import { about, addMonths, calcMoney, monthRange, parseMoney, shiftDate } from '../public/js/format.js';
import { insights } from '../public/js/insights.js';
import { readSetting, settings, writeSetting } from '../public/js/settings.js';
import { memStore } from './memstore.mjs';

test('ô số tiền hiểu "1tr2" như người Việt vẫn viết, giống ô nhập nhanh', () => {
  for (const [text, want] of [['1tr2', 1_200_000], ['1tr25', 1_250_000], ['1tr250', 1_250_000], ['2tỷ5', 2_500_000_000], ['2 triệu 3', 2_300_000], ['35k5', 35_500], ['1tr2+500k', 1_700_000],
    ['1,5tr2', null], ['1tr2345', null], ['1tr2k', null], ['12', 12], ['1tr', 1_000_000], ['1,5tr', 1_500_000]]) assert.equal(calcMoney(text), want, text);
  settings.lang = 'en';
  try { assert.deepEqual(['1.5m', '1m2', '1,500'].map(parseMoney), [1_500_000, 1_200_000, 1500]); } finally { settings.lang = 'vi'; }
});

test('localStorage đọc được nhưng từ chối ghi: lựa chọn vẫn được nhớ trong phiên', () => {
  const kept = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = { 'sct-a': 'cũ' };
  let full = true;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => data[k] ?? null, setItem: (k, v) => { if (full) throw new Error('đầy'); data[k] = v; } } });
  try {
    writeSetting('a', 'mới');
    assert.equal(readSetting('a'), 'mới');
    full = false;
    writeSetting('a', 'sau');
    data['sct-a'] = 'tab khác vừa đổi';
    assert.equal(readSetting('a'), 'tab khác vừa đổi');
  } finally { if (kept) Object.defineProperty(globalThis, 'localStorage', kept); else delete globalThis.localStorage; }
});

test('câu nhận xét và so cùng kỳ khớp với cách tính thẳng từ giao dịch', async () => {
  let seed = 11;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const seen = new Set();
  for (const today of ['2024-02-29', '2024-03-31', '2025-03-30', '2026-03-01', '2026-01-15', '2026-12-23', '2024-03-07', '2025-02-28']) {
    for (let round = 0; round < 6; round++) {
      const api = createLocalApi(memStore());
      await api.init();
      await api.createWallet({ name: 'B', type: 'bank', icon: '🏦', color: '#0ea5e9' });
      const cats = await api.categories();
      const month = today.slice(0, 7);
      const before = addMonths(month, -1);
      const few = 3 + rnd(3);
      const items = Array.from({ length: 30 + rnd(200) }, (_, i) => {
        const c = cats[rnd(few)];
        const base = { import_key: `k${i}`, date: shiftDate(today, 9 - rnd(75)), amount: 1000 * (1 + rnd(round % 2 ? 90 : 900)), wallet_id: 1 };
        const kind = rnd(8);
        return kind === 0 ? { ...base, type: 'transfer', to_wallet_id: 2 } : kind === 1 ? { ...base, type: 'adjustment', amount: -base.amount } : { ...base, type: c.type, category_id: c.id };
      });
      items.push({ import_key: 'thu', date: today, amount: 5, type: 'income', category_id: cats.find((c) => c.type === 'income').id, wallet_id: 1 });
      await api.importTransactions(items);
      await api.bulkTransactions({ ids: [2, 5, 8, 13], action: 'delete' });
      await api.createRecurring({ type: 'expense', amount: 77_777_000, category_id: cats[0].id, freq: 'daily', interval: 1, start_date: shiftDate(today, -5), mode: 'confirm' });
      await api.runRecurring(today);
      for (let i = 0; i < 3; i++) await api.setBudget(cats[i].id, { monthly_limit: 200_000 + rnd(20_000_000) });

      const all = (await api.transactions({ limit: 500 })).items;
      const sum = (from, to, type = 'expense', cat) => all.filter((x) => x.type === type && x.date >= from && x.date <= to && (!cat || x.category_id === cat)).reduce((a, x) => a + x.amount, 0);
      const [cur, prev] = [await api.summary(month), await api.summary(before)];
      const sameDay = [`${before}-${today.slice(8)}`, monthRange(before).to].sort()[0];
      const p = samePeriod(cur, prev, today);
      for (const type of ['income', 'expense']) assert.deepEqual([p.now[type], p.before[type]], [sum(`${month}-01`, today, type), sum(`${before}-01`, sameDay, type)], `${today} ${type}`);

      const spent = async (from, to) => (await api.transactions({ from, to, type: 'expense', limit: 500 })).items;
      const budgets = await api.budgets(month);
      const out = insights({ today, cur, prev, tx14: await spent(shiftDate(today, -13), today), txCur: await spent(`${month}-01`, today), txPrev: await spent(`${before}-01`, sameDay), budgets, categories: cats });
      for (const { id, text } of out) {
        seen.add(id);
        const where = `${today}: ${text}`;
        if (id === 'over') assert.ok(budgets.some((b) => text.includes(about(b.spent - b.monthly_limit)) && b.spent === sum(`${month}-01`, monthRange(month).to, 'expense', b.category_id)), where);
        if (id === 'week') {
          const diff = sum(shiftDate(today, -6), today) - sum(shiftDate(today, -13), shiftDate(today, -7));
          assert.ok(text.includes(about(Math.abs(diff))) && text.includes(diff < 0 ? 'ít hơn' : 'nhiều hơn'), where);
        }
        if (id === 'rise') assert.ok(cats.some((c) => text.startsWith(c.name) && text.includes(about(sum(`${month}-01`, today, 'expense', c.id) - sum(`${before}-01`, sameDay, 'expense', c.id)))), where);
        if (id === 'weekend') {
          const days = cur.by_day.filter((d) => d.date <= today).map((d) => d.date);
          const mean = (list) => Math.round(list.reduce((a, d) => a + sum(d, d), 0) / list.length);
          const end = (d) => [0, 6].includes(new Date(d).getUTCDay());
          assert.ok(text.includes(about(mean(days.filter(end)))) && text.includes(about(mean(days.filter((d) => !end(d))))), where);
        }
      }
    }
  }
  assert.ok(['over', 'week', 'rise', 'peak', 'weekend'].every((x) => seen.has(x)), [...seen].join());
});
