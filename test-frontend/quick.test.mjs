import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { defaultCategories } from '../public/js/core.js';
import { readFileSync } from 'node:fs';
import { describeBackup } from '../public/js/backup.js';
import { calcMoney } from '../public/js/format.js';
import { fallbackCategory, guessCategory, usualOrder } from '../public/js/guess.js';
import { backupDue, byFrequency, isReturning, matchNotes, repeats } from '../public/js/history.js';
import { parseQuick } from '../public/js/quickparse.js';
import { settings } from '../public/js/settings.js';
import { assertScales } from './scaling.mjs';

afterEach(() => { settings.lang = 'vi'; settings.currency = 'VND'; });
const today = '2026-12-23'; // thứ tư
const parse = (text, opts) => parseQuick(text, { today, ...opts });
/** Mỗi dòng: [đầu vào, số tiền, ghi chú, ngày, phần thêm]. */
const check = (rows, opts) => {
  for (const [text, amount, note, date = null, more = {}] of rows) {
    const got = parse(text, opts);
    const want = { amount, note, date, small: false, sign: '', ...more };
    assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, got[k]])), want, text);
  }
};

test('nhập nhanh: các ví dụ trong yêu cầu', () => {
  check([
    ['cà phê 35k', 35000, 'cà phê'],
    ['35k cà phê', 35000, 'cà phê'],
    ['lương +15tr', 15e6, 'lương', null, { sign: '+' }],
    ['hôm qua grab 52k', 52000, 'grab', '2026-12-22'],
    ['1tr2 tiền điện', 1200000, 'tiền điện'],
    ['t7 siêu thị 450', 450, 'siêu thị', '2026-12-19', { small: true }],
    ['12/3 ăn trưa 45.000', 45000, 'ăn trưa', '2026-03-12'],
  ]);
});

test('nhập nhanh: đơn vị và cách viết số', () => {
  const cases = {
    '35 nghìn': 35000, '35 ngàn': 35000, '35nghin': 35000, '35 K': 35000, '2 triệu': 2e6, '2 củ': 2e6, '2cu': 2e6, '1tr25': 1250000, '1tr250': 1250000, '1tr250k': 1250000,
    '1 triệu 200 nghìn': 1200000, '1tr 200k': 1200000, '2tr rưỡi': 2500000, '2 triệu rưỡi': 2500000, '35k5': 35500, '1,5tr': 1500000, '1.5tr': 1500000, '1,5 tỷ': 1.5e9,
    '35.000': 35000, '35,000': 35000, '1.250.000': 1250000, '1,250,000đ': 1250000, '35.000 ₫': 35000, '35000 vnd': 35000, '$35000': 35000, '5m': 5e6,
    '1.500k': 1500000, '35k+20k': 55000, '3x15k': 45000, '2 x 35.000': 70000, 1000: 1000,
  };
  for (const [text, want] of Object.entries(cases)) {
    for (const [line, note] of [[text, ''], [`mua đồ ${text}`, 'mua đồ'], [`${text} mua đồ`, 'mua đồ']]) {
      const p = parse(line);
      assert.deepEqual([p.amount, p.note, p.small], [want, note, false], line);
    }
  }
});

test('nhập nhanh: số trần dưới 1.000 chỉ gợi ý với VND, không tự nhân', () => {
  assert.deepEqual([parse('phở 45').amount, parse('phở 45').small], [45, true]);
  assert.equal(parse('phở 45', { currency: 'USD' }).small, false);
  assert.equal(parse('phở 500đ').small, false);
  assert.equal(parse('phở 1000').small, false);
  assert.deepEqual([parse('35+20 bún').amount, parse('35+20 bún').small], [55, true]);
});

test('nhập nhanh: chọn đúng số khi có nhiều số', () => {
  check([
    ['2 ly cà phê 35k', 35000, '2 ly cà phê'],
    ['iphone 15 20tr', 20e6, 'iphone 15'],
    ['phở 2 tô 100', 100, 'phở 2 tô', null, { small: true }],
    ['omo 3kg 150k', 150000, 'omo 3kg'],
    ['2m vải 150k', 150000, '2m vải'],
    ['mua 2 ti vi 9tr', 9e6, 'mua 2 ti vi'],
    ['2 ngăn kéo 300k', 300000, '2 ngăn kéo'],
    ['nạp 4g 70k', 70000, 'nạp 4g'],
    ['grab 52k 0912345678', 52000, 'grab 0912345678'],
    ['giảm 50% còn 120k', 120000, 'giảm 50% còn'],
    ['xoài 40k/kg', 40000, 'xoài /kg'],
    ['cà phê 35k bánh 20k', 35000, 'cà phê bánh 20k', null, { more: true }],
    ['ảnh 40x60 200k', 200000, 'ảnh 40x60'],
    ['tiền nhà tháng 12 5tr', 5e6, 'tiền nhà tháng 12'],
    ['thu 2 triệu tiền nhà', 2e6, 'thu tiền nhà'],
    ['thu 5 k', 5000, 'thu'],
  ]);
});

test('nhập nhanh: ca mơ hồ thì hỏi lại hoặc nhường số có đơn vị, không tự tin đoán', () => {
  const cases = {
    'quỹ lớp 2025': [2025, [1000, 1], null, 'quỹ lớp'], 'quỹ lớp 2025 500k': [500000, [], null, 'quỹ lớp 2025'], 'quỹ lớp 2025 500': [500, [1000, 1], null, 'quỹ lớp 2025'], 'quỹ lớp 2025đ': [2025, [], null, 'quỹ lớp'],
    'gửi xe 2000': [2000, [], null, 'gửi xe'], 'gửi xe 5000': [5000, [], null, 'gửi xe'], 12500: [12500, [], null, ''], 'góp 500000000': [500000000, [], null, 'góp'], 'lương 15000000': [15e6, [], null, 'lương'],
    'nạp 84912345678': [84912345678, [1], null, 'nạp'], 'nạp 84912345678 50k': [50000, [], null, 'nạp 84912345678'],
    '1/2 kg thịt 50k': [50000, [], null, '1/2 kg thịt'], '1/2 con gà 90k 12/3': [90000, [], '2026-03-12', '1/2 con gà'], '3/4 lít dầu 60k': [60000, [], null, '3/4 lít dầu'],
    '1/2 phở 45k': [45000, [], '2026-02-01', 'phở'], 'ngày 1/2 cái áo 50k': [50000, [], '2026-02-01', 'cái áo'], '1/12 ly trà 30k': [30000, [], '2026-12-01', 'ly trà'], '1/4 qua nhà bạn 50k': [50000, [], '2026-04-01', 'qua nhà bạn'],
  };
  for (const [text, want] of Object.entries(cases)) { const p = parse(text); assert.deepEqual([p.amount, p.ask, p.date, p.note], want, text); }
  const usd = parse('rent 2025 2', { currency: 'USD', lang: 'en' });
  assert.deepEqual([usd.amount, usd.ask], [2025, []]);
});

test('nhập nhanh: ngày', () => {
  const d = (text, opts) => parse(text, opts).date;
  const cases = {
    'hôm nay 5k': today, 'hom nay 5k': today, 'HÔM QUA 5k': '2026-12-22', 'hom qua 5k': '2026-12-22', 'hôm kia 5k': '2026-12-21', 'tối qua 5k': '2026-12-22',
    't2 5k': '2026-12-21', 't3 5k': '2026-12-22', 't4 5k': '2026-12-16', 't5 5k': '2026-12-17', 't6 5k': '2026-12-18', 't7 5k': '2026-12-19', 'cn 5k': '2026-12-20',
    'thứ 2 5k': '2026-12-21', 'thứ hai 5k': '2026-12-21', 'thứ bảy 5k': '2026-12-19', 'chủ nhật 5k': '2026-12-20', 'ngày 1/12 5k': '2026-12-01',
    '23/12 5k': today, '24/12 5k': '2025-12-24', '29/2 5k': '2024-02-29', '1/2/2025 5k': '2025-02-01', '1/2/25 5k': '2025-02-01',
    '31/2 5k': null, '45/3 5k': null, '3/25 5k': null, 'hòm quà 5k': null, 'at7 5k': null, 't8 5k': null, 'mon 5k': null,
  };
  for (const [text, want] of Object.entries(cases)) assert.equal(d(text), want, text);
  assert.equal(parse('hôm qua hôm kia 5k').note, 'hôm qua'); // chỉ lấy một ngày, phần còn lại vẫn thấy được
  assert.equal(parse('12/3').problem, 'none');
});

test('nhập nhanh: tiếng Anh', () => {
  const en = { lang: 'en' };
  check([
    ['yesterday coffee 35k', 35000, 'coffee', '2026-12-22'],
    ['sat groceries 1.2m', 1200000, 'groceries', '2026-12-19'],
    ['taxi 52,000 last friday', 52000, 'taxi', '2026-12-18'],
    ['salary +15m', 15e6, 'salary', null, { sign: '+' }],
    ['3/25 lunch 45k', 45000, 'lunch', '2026-03-25'],
    ['money transfer 20k', 20000, 'money transfer'],
    ['sunscreen 90k', 90000, 'sunscreen'],
    ['hôm qua phở 45k', 45000, 'phở', '2026-12-22'],
  ], en);
  check([['coffee 4', 4, 'coffee'], ['lunch $12', 12, 'lunch']], { lang: 'en', currency: 'USD' });
  assert.equal(parse('coffee 4.50', { lang: 'en', currency: 'USD' }).problem, 'decimal');
});

test('nhập nhanh: rác không gây lỗi và không bịa số tiền', async () => {
  for (const text of ['', '   ', 'cà phê', '+', '-', 'k', 'tr', '0', '0k', 'abc123', '0912345678', '5-7', '50%', '....', ',,,', '😀', '+++', '1..2', '12.3.4', '1/2/3/4', 'a4 g7']) {
    const p = parse(text);
    assert.equal(p.amount, null, text);
    assert.equal(typeof p.note, 'string');
  }
  assert.equal(parse('nhà 9999999 tỷ').problem, 'max');
  assert.equal(parse('9'.repeat(400)).problem, 'max');
  assert.equal(parse('😀 35k').note, '😀');
  assert.equal(parse('İİ cà phê 35k').amount, 35000);
  assert.equal(parse('<img src=x> 35k').note, '<img src=x>');
  for (const make of [(n) => '1.'.repeat(n) + 'x '.repeat(n), (n) => 't7 '.repeat(n) + '1tr2'.repeat(n)]) await assertScales(make(2), () => parse(make(1500)), () => parse(make(6000)));
});

test('ô số tiền nhận phép tính', () => {
  const cases = { '35+20': 55, '35k+20k': 55000, '3x15k': 45000, '3 × 15.000': 45000, '120k/4': 30000, '100k-20k-5k': 75000, '10k+2*5k': 20000, '1,5*20k': 30000, '50.000': 50000, '50k': 50000,
    '35+': 35, '-5': null, '5/0': null, '10-20': null, 'a+b': null, '5++5': null, '': null, '+': null, 0: 0 };
  for (const [text, want] of Object.entries(cases)) assert.equal(calcMoney(text), want, text);
  settings.lang = 'en';
  assert.equal(calcMoney('1,500+2.5k'), 4000);
});

const categories = defaultCategories().map((c, i) => ({ id: i + 1, ...c }));
const guess = (note, opts = {}) => { const g = guessCategory(note, { categories, ...opts }); return g.sure ? g.category.name : `? ${g.category?.name}`; };

test('đoán danh mục theo từ khoá', () => {
  const cases = {
    'cà phê': 'Ăn uống', 'ca phe voi ban': 'Ăn uống', Grab: 'Đi lại', grabfood: 'Ăn uống', 'tiền điện': 'Hoá đơn', 'tien dien thang 12': 'Hoá đơn', 'siêu thị': 'Mua sắm', 'ăn trưa': 'Ăn uống',
    'kem đánh răng': 'Mua sắm', kem: 'Ăn uống', 'hóa đơn nước': 'Hoá đơn', lương: 'Lương', 'lì xì': 'Thưởng', 'bán xe cũ': 'Thu khác', bánh: 'Ăn uống', bạn: '? Khác',
    'vé máy bay': 'Đi lại', 'học phí': 'Giáo dục', coffee: 'Ăn uống', 'mừng cưới': '? Khác', '': '? Khác', '😀': '? Khác', 'sửa bàn': '? Khác',
  };

  for (const [note, want] of Object.entries(cases)) assert.equal(guess(note), want, note);
  assert.equal(guess('cà phê', { type: 'income' }), '? Thu khác');
  assert.equal(guess('lương', { type: 'expense' }), '? Khác');
  assert.equal(guess('fuel', { lang: 'en' }), 'Đi lại');
  assert.equal(guess('gas', { lang: 'en' }), 'Đi lại');
  assert.equal(guess('gas'), 'Nhà ở');
});

test('đoán danh mục: lịch sử thắng từ khoá, tên danh mục riêng thắng từ khoá mặc định', () => {
  const past = [
    { type: 'expense', category_id: 6, note: 'Cà Phê ' }, { type: 'expense', category_id: 1, note: 'cà phê' },
    { type: 'transfer', category_id: null, note: 'grab' },
  ];
  assert.equal(guess('ca phe', { past }), categories[5].name);
  assert.equal(guess('grab', { past }), 'Đi lại');
  assert.equal(guess('trà sữa', { past: [{ type: 'expense', category_id: 99, note: 'trà sữa' }] }), 'Ăn uống');
  const own = [...categories, { id: 50, name: 'Cà phê', type: 'expense', icon: '☕', color: '#000000' }];
  assert.equal(guess('cà phê sáng', { categories: own }), 'Cà phê');
});

test('đoán danh mục khi người dùng đã xoá bớt danh mục', () => {
  const only = categories.filter((c) => c.name !== 'Ăn uống' && c.name !== 'Khác');
  assert.equal(guess('cà phê', { categories: only }), '? Giáo dục');
  assert.equal(fallbackCategory([], 'expense'), null);
  assert.deepEqual(guessCategory('cà phê', { categories: [] }), { category: null, sure: false });
});

const tx = (date, category_id, note = '', amount = 1000, created_at = `${date}T05:00:00.000Z`) => ({ id: 1, type: 'expense', date, category_id, note, amount, created_at });

test('xếp danh mục theo tần suất 60 ngày, giữ thứ tự cũ khi bằng nhau', () => {
  const past = [tx('2026-12-20', 3), tx('2026-10-28', 3), tx('2026-12-18', 2), tx('2026-10-20', 2), tx('2026-10-20', 2), tx('2026-01-01', 1), tx('2026-01-01', 1), tx('2026-01-01', 1)];
  assert.deepEqual(byFrequency(categories.slice(0, 4), past, today).map((c) => c.id), [3, 2, 1, 4]);
});

test('khoản lặp và gợi ý ghi chú lấy lần gần nhất', () => {
  const past = [tx('2026-12-20', 1, 'Cà phê', 40000), tx('2026-12-19', 1, 'ca phe', 35000), tx('2026-12-18', 2, 'grab', 1), tx('2026-12-17', 1, '', 5), tx('2026-12-16', 1, '', 6), tx('2026-12-15', 2, 'đi cà phê')];
  assert.deepEqual(repeats(past, today).map((x) => [x.note, x.amount]), [['Cà phê', 40000]]);
  assert.deepEqual(matchNotes(past, 'ca p').map((x) => x.note), ['Cà phê', 'đi cà phê']);
  assert.deepEqual(matchNotes(past, ' '), []);
});

test('xem trước file khôi phục: đếm đúng, bỏ qua ngày hỏng, từ chối file lạ', () => {
  const file = { version: 1, exported_at: '2026-12-01T00:00:00Z', categories: [{}, {}], transactions: [{ date: '2026-03-02' }, { date: '2025-01-31' }, { date: 'hỏng' }, null], budgets: [] };
  const { made, ...info } = describeBackup(JSON.stringify(file));
  assert.deepEqual(info, { transactions: 4, categories: 2, budgets: 0, wallets: 1, recurring: 0, trash: 0, from: '2025-01-31', to: '2026-03-02' });
  const v2 = { ...file, version: 2, wallets: [{}, {}], recurring: [{}], transactions: [...file.transactions, { date: '2020-01-01', deleted_at: '2026-01-01T00:00:00Z' }, { date: '2030-01-01', pending: true }] };
  assert.deepEqual({ ...describeBackup(JSON.stringify(v2)), made: 0 }, { ...info, made: 0, wallets: 2, recurring: 1, trash: 1 });
  assert.equal(describeBackup(JSON.stringify({ ...v2, wallets: undefined })), null);
  assert.equal(made.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.deepEqual(describeBackup(JSON.stringify({ ...file, exported_at: 'x', transactions: [] })), { made: null, transactions: 0, categories: 2, budgets: 0, wallets: 1, recurring: 0, trash: 0, from: null, to: null });
  for (const bad of ['', '{', 'null', '[]', '{"version":1}', '{"version":9,"categories":[],"transactions":[],"budgets":[]}']) assert.equal(describeBackup(bad), null, bad);
});

test('manifest có lối tắt mở thẳng form ghi khoản chi', () => {
  const { shortcuts } = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(shortcuts[0].url, './#/giao-dich?moi=chi');
});

test('quay lại sau 7 ngày và nhắc sao lưu', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  assert.equal(isReturning([], now), false);
  assert.equal(isReturning([tx('2026-12-10', 1)], now), true);
  assert.equal(isReturning([tx('2026-12-10', 1), { ...tx('2026-12-22', 1), recurring_id: 3 }], now), true);
  assert.equal(isReturning([tx('2026-12-10', 1), tx('2026-12-01', 1, '', 1, '2026-12-22T00:00:00Z')], now), false); // ghi bù hôm qua
  const twenty = Array.from({ length: 20 }, () => tx('2026-12-05', 1));
  assert.equal(backupDue(twenty, null, now), true);
  assert.equal(backupDue(twenty.slice(1), null, now), false);
  assert.equal(backupDue(twenty.map((x) => ({ ...x, created_at: '2026-12-20T00:00:00Z' })), null, now), false);
  assert.equal(backupDue(twenty, '2026-12-06T00:00:00Z', now), false);
  assert.equal(backupDue(twenty, '2026-12-01', now), true);
  assert.equal(backupDue([], null, now), false);
});

test('màn hình chào: các mẫu bấm sẵn được hiểu ngay, không hỏi lại', () => {
  const rows = [
    ['phở 45k', {}, 45000, 'Ăn uống'], ['đổ xăng 80k', {}, 80000, 'Đi lại'], ['lương 12tr', {}, 12e6, 'Lương'], ['cà phê 35k', {}, 35000, 'Ăn uống'],
    ['coffee 35k', { lang: 'en' }, 35000, 'Ăn uống'], ['lunch 45k', { lang: 'en' }, 45000, 'Ăn uống'], ['gas 80k', { lang: 'en' }, 80000, 'Đi lại'], ['salary 12m', { lang: 'en' }, 12e6, 'Lương'],
    ...['USD', 'EUR'].flatMap((currency) => [['coffee 4', 4, 'Ăn uống'], ['lunch 12', 12, 'Ăn uống'], ['gas 40', 40, 'Đi lại'], ['salary 3000', 3000, 'Lương']]
      .map(([text, n, c]) => [text, { lang: 'en', currency }, n, c])),
  ];
  for (const [text, opts, amount, name] of rows) {
    const p = parse(text, opts);
    assert.deepEqual([p.amount, p.small, p.problem], [amount, false, ''], text);
    assert.equal(guess(p.note, { lang: opts.lang }), name, text);
  }
});

test('đoán danh mục cho biết khi nào lấy theo lần trước', () => {
  const past = [{ type: 'expense', category_id: 1, note: 'Bún chả' }];
  assert.equal(guessCategory('bún chả', { categories, past }).past, true);
  assert.equal(guessCategory('cà phê', { categories, past }).past, undefined);
});

test('thứ tự danh mục: "Khác" đứng cuối, nhưng thứ tự người dùng tự sắp thì giữ', () => {
  const spend = categories.filter((c) => c.type === 'expense').map((c) => ({ ...c, sort_order: 0 })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const names = usualOrder(spend).map((c) => c.name);
  assert.equal(names[0], 'Ăn uống');
  assert.equal(names.at(-1), 'Khác');
  const own = usualOrder([{ id: 90, name: 'Mèo', type: 'expense', icon: '🐱', sort_order: 0 }, ...spend]).map((c) => c.name);
  assert.deepEqual(own.slice(-2), ['Mèo', 'Khác']);
  const sorted = spend.map((c, i) => ({ ...c, sort_order: i }));
  assert.deepEqual(usualOrder(sorted), sorted);
});
