// Phép so sánh cùng kỳ, mức đậm nhạt của lịch, câu nhận xét và sổ mẫu.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { dayLevels, samePeriod, sinceFirst, versus } from '../public/js/compare.js';
import { defaultCategories, summary } from '../public/js/core.js';
import { about, tiny, today as realToday } from '../public/js/format.js';
import { createLocalApi } from '../public/js/api-local.js';
import { memStore } from '../public/js/memstore.js';
import { insights } from '../public/js/insights.js';
import { createSample, sampleBook } from '../public/js/samplebook.js';
import { pickLang, settings } from '../public/js/settings.js';

afterEach(() => { settings.lang = 'vi'; settings.currency = 'VND'; });
const plain = (s) => s.replace(/\u00a0/g, ' ');
const categories = defaultCategories().map((c, i) => ({ id: i + 1, ...c }));
const id = (name) => categories.find((c) => c.name === name).id;
let seq = 0;
const tx = (date, amount, name = 'Ăn uống') => { const c = categories.find((x) => x.name === name); return { id: ++seq, date, amount, type: c.type, category_id: c.id, note: '' }; };

/* ---------- So sánh ---------- */
test('cùng kỳ: ngày 5 của tháng chỉ so với 5 ngày đầu tháng trước', () => {
  const list = [tx('2026-11-01', 100000), tx('2026-11-05', 100000), tx('2026-11-06', 9e6), tx('2026-11-30', 5e6), tx('2026-12-02', 300000)];
  const c = samePeriod(summary(list, '2026-12'), summary(list, '2026-11'), '2026-12-05');
  assert.deepEqual([c.running, c.now.expense, c.before.expense], [true, 300000, 200000]);
  assert.equal(versus(c.now.expense, c.before.expense).dir, 'more'); // so với cả tháng 11 thì sẽ sai thành "ít hơn"
});

test('cùng kỳ: tháng trước ngắn hơn, khoản ghi trước cho ngày mai, tháng đã qua và tháng chưa tới', () => {
  const list = [tx('2026-02-28', 7), tx('2026-02-01', 1), tx('2026-03-29', 5), tx('2026-03-31', 100), tx('2026-04-30', 9)];
  const at = (m, prev, today) => samePeriod(summary(list, m), summary(list, prev), today);
  assert.deepEqual([at('2026-03', '2026-02', '2026-03-30').now.expense, at('2026-03', '2026-02', '2026-03-30').before.expense], [5, 8]);
  const old = at('2026-04', '2026-03', '2026-12-05');
  assert.deepEqual([old.running, old.now.expense, old.before.expense], [false, 9, 105]);
  assert.equal(at('2026-04', '2026-03', '2026-03-30'), null);
});

test('so sánh: kỳ trước bằng 0 thì không so, chênh dưới 5% là gần bằng', () => {
  assert.equal(versus(500, 0), null);
  assert.deepEqual(versus(960, 1000), { dir: 'near', amount: 40 });
  assert.deepEqual(versus(950, 1000), { dir: 'less', amount: 50 });
  assert.deepEqual(versus(1050, 1000), { dir: 'more', amount: 50 });
  assert.equal(versus(0, 10).dir, 'less');
});

test('lịch: mức theo phân vị nên một ngày rất lớn không làm phẳng các ngày khác', () => {
  assert.deepEqual(dayLevels([0, 10, 20, 30, 40, 5000]), [0, 1, 1, 2, 3, 4]);
  assert.deepEqual(dayLevels([0, 10, 0, 5000, 3]), [0, 2, 0, 2, 2]); // dưới 4 ngày có chi
  assert.deepEqual(dayLevels([]), []);
});

test('các tháng trống trước tháng đầu tiên có dữ liệu không được vẽ', () => {
  const row = (month, expense) => ({ month, income: 0, expense });
  assert.deepEqual(sinceFirst([row('a', 0), row('b', 5), row('c', 0), row('d', 1)]).map((r) => r.month), ['b', 'c', 'd']);
  assert.deepEqual(sinceFirst([row('a', 0)]), []);
});

test('số gọn trong ô lịch không quá 5 ký tự; số trong câu văn được làm tròn', () => {
  const cells = { 500: '500', 1500: '1,5k', 85000: '85k', 470000: '470k', 999900: '1tr', 1e6: '1tr', 4850000: '4,9tr', 12500000: '13tr', 125e6: '125tr', 1.25e9: '1,3tỷ' };
  for (const [n, want] of Object.entries(cells)) { assert.equal(tiny(Number(n)), want); assert.ok(tiny(Number(n)).length <= 5); }
  const words = { 450: '450 ₫', 4200: '4 nghìn', 45000: '45 nghìn', 152000: '150 nghìn', 994000: '990 nghìn', 999000: '1 triệu', 1234567: '1,2 triệu', 1.25e9: '1,25 tỷ' };
  for (const [n, want] of Object.entries(words)) assert.equal(plain(about(Number(n))), want, n);
  settings.lang = 'en';
  assert.deepEqual([about(152000), about(1234567), tiny(470000), tiny(4850000)], ['150K', '1.2M', '470K', '4.9M']);
  settings.currency = 'USD';
  assert.deepEqual([about(1234), about(87), about(4), about(0)], ['$1,200', '$87', '$4', '$0']);
});

/* ---------- Câu nhận xét ---------- */
const today = '2026-12-23';
/** Dựng đầu vào như Tổng quan làm, từ một danh sách khoản. */
function say(list, { budgets = {}, now = today, drop = [] } = {}) {
  const month = now.slice(0, 7);
  const input = {
    today: now, cur: summary(list, month), prev: summary(list, '2026-11'), categories,
    tx14: list.filter((x) => x.type === 'expense'),
    txCur: list.filter((x) => x.type === 'expense' && x.date.startsWith(month) && x.date <= now),
    txPrev: list.filter((x) => x.type === 'expense' && x.date.startsWith('2026-11') && x.date.slice(8) <= now.slice(8)),
    budgets: Object.entries(budgets).map(([name, monthly_limit]) => ({
      category_id: id(name), monthly_limit, spent: list.filter((x) => x.category_id === id(name) && x.date.startsWith(month)).reduce((a, x) => a + x.amount, 0),
    })),
  };
  for (const k of drop) input[k] = null;
  return Object.fromEntries(insights(input).map((x) => [x.id, { ...x, text: plain(x.text) }]));
}
const day = (n, month = '2026-12') => `${month}-${String(n).padStart(2, '0')}`;
const every = (from, to, amount, name, month) => Array.from({ length: to - from + 1 }, (_, i) => tx(day(from + i, month), amount, name));

test('nhận xét 1: vượt hạn mức, chọn mục vượt nhiều nhất và đứng đầu danh sách', () => {
  const list = [tx(day(3), 616000, 'Mua sắm'), tx(day(4), 210000, 'Giải trí')];
  const got = say(list, { budgets: { 'Mua sắm': 500000, 'Giải trí': 200000 } });
  assert.equal(got.over.text, 'Mua sắm đã vượt hạn mức 120 nghìn.');
  assert.equal(Object.keys(got)[0], 'over');
  assert.equal(say(list, { budgets: { 'Mua sắm': 616000 } }).over, undefined);
});

test('nhận xét 2: ngày chạm hạn mức theo đà, bỏ khoản trả một lần', () => {
  const list = every(1, 23, 100000);
  assert.equal(say(list, { budgets: { 'Ăn uống': 2650000 } }).pace.text, 'Với đà này, Ăn uống sẽ chạm hạn mức khoảng ngày 27.');
  assert.equal(say(list, { budgets: { 'Ăn uống': 3200000 } }).pace, undefined); // ngày 32
  assert.equal(say(list, { budgets: { 'Ăn uống': 2300000 } }).pace, undefined); // chạm đúng hôm nay
  assert.equal(say(list.slice(0, 4), { budgets: { 'Ăn uống': 450000 } }).pace, undefined); // dưới 5 khoản
  const once = [tx(day(1), 5e6, 'Hoá đơn'), ...every(2, 6, 10000, 'Hoá đơn')];
  assert.equal(say(once, { budgets: { 'Hoá đơn': 6e6 } }).pace, undefined);
  assert.equal(say(every(1, 6, 100000), { now: day(6), budgets: { 'Ăn uống': 1e6 } }).pace, undefined); // trước ngày 7
});

test('nhận xét 3: 7 ngày qua so với 7 ngày trước đó', () => {
  const list = [...every(10, 16, 100000), ...every(17, 23, 80000, 'Đi lại')];
  const got = say(list);
  assert.equal(got.week.text, '7 ngày qua bạn chi ít hơn 7 ngày trước đó 140 nghìn. Nhiều nhất là Đi lại.');
  assert.deepEqual(got.week.strong.map(plain), ['140 nghìn', 'Đi lại']);
  assert.equal(got.week.href, '#/giao-dich?from=2026-12-17&to=2026-12-23&type=expense');
  assert.match(say([...every(10, 16, 50000), ...every(17, 23, 80000)]).week.text, /chi nhiều hơn .* 210 nghìn/);
  assert.equal(say([...every(10, 16, 100000), ...every(17, 23, 95000)]).week, undefined); // chênh dưới 10%
  assert.equal(say([...every(10, 11, 100000), ...every(17, 23, 95000)]).week, undefined); // kỳ trước chỉ 2 ngày có ghi
  assert.equal(say(list, { drop: ['tx14'] }).week, undefined); // quá 500 khoản
  settings.lang = 'en';
  assert.equal(say(list).week.text, 'You spent 140K less in the last 7 days than the 7 before. Most went to Đi lại.');
});

test('nhận xét 4: danh mục tăng nhiều nhất, chỉ so tới cùng ngày', () => {
  const list = [tx(day(2, '2026-11'), 400000, 'Đi lại'), tx(day(29, '2026-11'), 9e6, 'Đi lại'), tx(day(3), 720000, 'Đi lại'), tx(day(4), 100000)];
  assert.equal(say(list).rise.text, 'Đi lại tăng nhiều nhất so với cùng kỳ: thêm 320 nghìn.');
  assert.equal(say([tx(day(2, '2026-11'), 400000), tx(day(3), 470000)]).rise, undefined); // tăng dưới 20%
  assert.equal(say([tx(day(3), 470000)]).rise, undefined); // tháng trước không ghi gì
  assert.equal(say(list, { drop: ['txPrev'] }).rise, undefined);
});

test('nhận xét 5: ngày chi nhiều nhất, bỏ ngày trả tiền nhà', () => {
  const list = [tx(day(1), 4e6, 'Nhà ở'), tx(day(1), 50000), tx(day(16), 1.2e6, 'Mua sắm'), tx(day(16), 500000), tx(day(20), 90000)];
  assert.match(say(list).peak.text, /^Ngày chi nhiều nhất là 16\/12(\/2026)?: 1,7 triệu, phần lớn cho Mua sắm\.$/);
  const mixed = [tx(day(16), 400000, 'Mua sắm'), tx(day(16), 400000), tx(day(16), 400000, 'Đi lại'), tx(day(17), 10000), tx(day(18), 10000)];
  assert.match(say(mixed).peak.text, /: 1,2 triệu\.$/);
  assert.equal(say(list.slice(2, 4)).peak, undefined); // mới một ngày có ghi thì chưa có gì để xếp hạng
});

test('nhận xét 6: trung bình chia cho mọi ngày đã qua', () => {
  // 1–23/12/2026 có 6 ngày cuối tuần và 17 ngày thường.
  const list = [tx(day(5), 1.2e6), tx(day(2), 1.7e6)];
  assert.equal(say(list).weekend.text, 'Cuối tuần bạn chi trung bình 200 nghìn mỗi ngày, ngày thường 100 nghìn.');
  assert.equal(say([tx(day(5), 660000), tx(day(2), 1.7e6)]).weekend, undefined); // chênh dưới 25%
  assert.equal(say(list, { now: day(13) }).weekend, undefined);
});

test('nhận xét: không có gì để nói thì không nói, tháng cũ cũng vậy', () => {
  assert.deepEqual(say([tx(day(23), 35000)]), {});
  const list = every(1, 23, 100000, 'Ăn uống', '2026-11');
  assert.deepEqual(insights({ today, cur: summary(list, '2026-11'), prev: summary(list, '2026-10'), categories }), []);
});

/* ---------- Sổ mẫu ---------- */
test('sổ mẫu: 4 tháng, không có ngày tương lai, khoản mới nhất thuộc nhiều danh mục, chạy ở mọi tiền tệ', async () => {
  for (const [currency, lang] of [['VND', 'vi'], ['USD', 'en'], ['JPY', 'en']]) {
    Object.assign(settings, { currency, lang });
    for (const now of ['2026-12-23', '2026-03-01', '2026-02-28']) {
      const book = sampleBook(now);
      const live = book.transactions.filter((x) => !x.deleted_at && !x.pending);
      assert.equal(new Set(live.map((x) => x.date.slice(0, 7))).size, 4);
      assert.ok(book.transactions.every((x) => x.date <= now && Number.isInteger(x.amount) && x.amount > 0));
      assert.ok(new Set(live.slice(-3).map((x) => x.category_id)).size === 3, now);
    }
    const api = await createSample();
    assert.equal(api.mode, 'sample');
    for (const name of ['backup', 'restore', 'wipe', 'beforeUpgrade', 'addSample', 'removeSample', 'hasSample']) assert.equal(api[name], undefined, name);
    // Đủ thứ để mọi màn hình có dữ liệu: ba ví còn tiền, chuyển khoản, quy tắc định kỳ, một khoản chờ, một khoản trong thùng rác.
    const wallets = await api.wallets();
    assert.equal(wallets.length, 3);
    assert.ok(wallets.every((w) => w.balance > 0), JSON.stringify(wallets.map((w) => [w.name, w.balance])));
    assert.ok((await api.transactions({ type: 'transfer' })).total >= 6);
    assert.equal((await api.recurring()).length, 3);
    assert.deepEqual(await api.runRecurring(realToday()), { created: 0, pending: 1 }); // các kỳ tới hôm nay đã có sẵn
    assert.equal((await api.trash()).total, 1);
    const before = (await api.transactions({ limit: 1 })).total;
    const [first] = (await api.transactions({ limit: 1 })).items;
    await api.createTransaction({ date: first.date, type: first.type, amount: 5, category_id: first.category_id, note: 'thử' });
    assert.equal((await api.transactions({ limit: 1 })).total, before + 1);
    assert.equal((await (await createSample()).transactions({ limit: 1 })).total, before); // sổ mẫu mới không dính khoản vừa ghi
  }
});

test('ngôn ngữ lần đầu theo trình duyệt, lựa chọn đã lưu luôn thắng', () => {
  assert.equal(pickLang(null, ['vi-VN', 'en-US']), 'vi');
  assert.equal(pickLang(null, ['en-US', 'vi']), 'vi');
  assert.equal(pickLang(null, ['fr-FR', 'en']), 'en');
  assert.equal(pickLang(null, ['vigo']), 'en');
  assert.equal(pickLang('vi', ['en-US']), 'vi');
  assert.equal(pickLang('xx', ['en-US']), 'en');
  assert.equal(pickLang(null, ['en-US'], true), 'vi'); // người dùng cũ chưa từng chọn vẫn thấy tiếng Việt sau khi cập nhật
});

test('chuyển khoản, điều chỉnh, khoản chờ và thùng rác không lọt vào Còn lại, lịch và câu nhận xét', async () => {
  const api = createLocalApi(memStore());
  await api.init();
  const bank = await api.createWallet({ name: 'Ngân hàng', type: 'bank', icon: '🏦', color: '#0ea5e9' });
  const food = (await api.categories()).find((c) => c.name === 'Ăn uống').id;
  const spend = { date: '2026-12-05', type: 'expense', amount: 100, category_id: food };
  await api.createTransaction(spend);
  const gone = await api.createTransaction({ ...spend, amount: 7 });
  await api.deleteTransaction(gone.id);
  await api.createTransaction({ date: '2026-12-05', type: 'transfer', amount: 5000, to_wallet_id: bank.id });
  await api.createTransaction({ date: '2026-12-06', type: 'adjustment', amount: -900 });
  await api.createRecurring({ ...spend, freq: 'monthly', interval: 1, start_date: '2026-12-07', mode: 'confirm' });
  await api.runRecurring('2026-12-10');
  const sum = await api.summary('2026-12');
  assert.deepEqual([sum.income, sum.expense, sum.balance], [0, 100, -100]);
  assert.deepEqual(sum.by_day.filter((d) => d.expense || d.income).map((d) => [d.date, d.expense]), [['2026-12-05', 100]]);
  await api.restoreTransaction(gone.id); // hoàn tác xoá: đúng bản ghi cũ quay lại
  const back = (await api.transactions({ type: 'expense' })).items.find((x) => x.id === gone.id);
  assert.deepEqual([back.uid, back.created_at], [gone.uid, gone.created_at]);
});
