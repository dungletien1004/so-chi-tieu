// Hai adapter phải giống hệt nhau: kết quả, mã lỗi, khoá fields và dữ liệu sau mỗi thao tác (xem pair.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serverAlive } from '../public/js/api-http.js';
import { settings } from '../public/js/settings.js';
import { outcome, startPair } from './pair.mjs';

const FOOD = 1;
const MOVE = 2;
const SALARY = 10;
const NONE = 9999;
const tx = (x) => ({ date: '2026-03-05', type: 'expense', amount: 50000, category_id: FOOD, note: '', ...x });
const transfer = (from, to, x) => tx({ type: 'transfer', category_id: null, wallet_id: from, to_wallet_id: to, ...x });
const adjust = (amount, x) => tx({ type: 'adjustment', category_id: null, amount, ...x });
const wallet = (x) => ({ name: 'Ngân hàng', type: 'bank', icon: '🏦', color: '#0EA5E9', ...x });
const rule = (x) => ({
  type: 'expense', amount: 500, category_id: FOOD, note: 'thuê nhà', freq: 'monthly', interval: 1, start_date: '2024-01-31', mode: 'auto', ...x,
});
const item = (import_key, x) => tx({ import_key, ...x });
const counts = ({ imported, skipped, ids }) => { assert.equal(ids.length, imported); return { imported, skipped }; };
const omit = ({ ...x }, ...keys) => { for (const k of keys) delete x[k]; return x; };

test('health nhận ra server', async (t) => {
  await startPair(t);
  assert.equal(await serverAlive(), true);
});

test('hai adapter có cùng tập hàm hợp đồng, cùng số tham số', async (t) => {
  const { local, http } = await startPair(t);
  const extra = ['init', 'beforeUpgrade', 'wipe', 'hasSample', 'addSample', 'removeSample'];
  assert.deepEqual(Object.keys(local).filter((k) => !extra.includes(k)).sort(), Object.keys(http).sort());
});

test('danh mục', async (t) => {
  const { same, ok, bad, missing, clash } = await startPair(t);
  const cats = await ok('mặc định', (a) => a.categories());
  assert.equal(cats.length, 13);
  assert.deepEqual(cats.map((c) => c.sort_order), [0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 2, 3]);
  await ok('tạo', (a) => a.createCategory({ name: '  Thú cưng ', type: 'expense', color: '#ABCDEF', icon: '🐶' }));
  await clash('trùng tên', (a) => a.createCategory({ name: 'Thú cưng', type: 'expense', color: '#abcdef', icon: '🐶' }));
  await ok('cùng tên khác loại', (a) => a.createCategory({ name: 'Thú cưng', type: 'income', color: '#abcdef', icon: '👨‍👩‍👧', hidden: 1 }));
  await bad('rỗng', ['name', 'color', 'icon', 'type'], (a) => a.createCategory({}));
  for (const x of [undefined, null, [], 5]) await bad(`body ${JSON.stringify(x)}`, [], (a) => a.createCategory(x));
  for (const x of [{ name: ' ', type: 'x', color: 'red', icon: 'ab' }, { name: 'a'.repeat(51), type: 'income', color: '#123456', icon: '🎁🎁' }, { name: 5, type: null, color: null, icon: 7, hidden: 'x' }]) {
    await same('không hợp lệ', (a) => a.createCategory(x));
  }
  const cat = { name: 'Mèo', color: '#000000', icon: '🐱' };
  await ok('sửa', (a) => a.updateCategory(14, cat));
  await ok('mã dạng chữ', (a) => a.updateCategory('14', cat));
  await bad('sửa thiếu', ['color', 'icon'], (a) => a.updateCategory(14, { name: 'Mèo' }));
  await bad('đổi loại', ['type'], (a) => a.updateCategory(14, { ...cat, type: 'income' }));
  await ok('gửi lại đúng loại', (a) => a.updateCategory(14, { ...cat, type: 'expense' }));
  await missing('sửa không có, body cũng sai', (a) => a.updateCategory(NONE, {}));
  await clash('sửa trùng tên', (a) => a.updateCategory(14, { ...cat, name: 'Ăn uống' }));

  assert.equal((await ok('ẩn', (a) => a.updateCategory(14, { ...cat, hidden: true }))).hidden, true);
  assert.equal((await ok('không gửi hidden thì giữ', (a) => a.updateCategory(14, cat))).hidden, true);
  for (const v of ['x', null, 2]) await bad('hidden sai', ['hidden'], (a) => a.updateCategory(14, { ...cat, hidden: v }));

  await ok('sắp xếp', (a) => a.orderCategories('income', [13, 10, 15, 12, 11]));
  await ok('sắp xếp y như cũ', (a) => a.orderCategories('income', [13, 10, 15, 12, 11]));
  await bad('sắp xếp thiếu loại', ['type'], (a) => a.orderCategories(undefined, []));
  for (const ids of [undefined, null, 'x', [], [10, 11, 12], [13, 10, 15, 12, 1], [13, 10, 15, 12, 12], [13, 10, 15, 12, '11']]) {
    await bad(`thứ tự ${JSON.stringify(ids)}`, ['ids'], (a) => a.orderCategories('income', ids));
  }
  assert.equal((await ok('mới xếp cuối', (a) => a.createCategory({ name: 'Lãi', type: 'income', color: '#123456', icon: '🏦' }))).sort_order, 5);
});

test('gộp và xoá danh mục', async (t) => {
  const { ok, bad, missing, clash } = await startPair(t);
  await ok('sống', (a) => a.createTransaction(tx()));
  await ok('rác', (a) => a.createTransaction(tx()));
  await ok('vào thùng rác', (a) => a.deleteTransaction(2));
  await ok('quy tắc', (a) => a.createRecurring(rule({ mode: 'confirm' })));
  await ok('chạy', (a) => a.runRecurring('2024-01-31'));
  await ok('hạn mức nguồn', (a) => a.setBudget(FOOD, { monthly_limit: 5 }));
  await ok('hạn mức đích', (a) => a.setBudget(MOVE, { monthly_limit: 8 }));
  for (const into of [undefined, null, NONE, FOOD, SALARY, '2', 0]) await bad(`gộp vào ${into}`, ['into_id'], (a) => a.mergeCategory(FOOD, into));
  await missing('gộp nguồn không có', (a) => a.mergeCategory(NONE, undefined));
  await clash('xoá khi còn giao dịch', (a) => a.deleteCategory(FOOD));
  assert.deepEqual(await ok('gộp', (a) => a.mergeCategory(FOOD, MOVE)), { moved: 3 });
  await missing('nguồn đã mất', (a) => a.deleteCategory(FOOD));
  assert.deepEqual((await ok('ngân sách', (a) => a.budgets('2026-03'))), [{ category_id: MOVE, monthly_limit: 8, spent: 50000 }]);

  await ok('xoá khoản sống', (a) => a.deleteTransaction(1));
  await clash('còn khoản chờ', (a) => a.deleteCategory(MOVE));
  await ok('bỏ khoản chờ', (a) => a.deleteTransaction(3));
  await clash('còn quy tắc', (a) => a.deleteCategory(MOVE));
  await ok('xoá quy tắc', (a) => a.deleteRecurring(1));
  assert.equal((await ok('thùng rác', (a) => a.trash())).total, 2);
  await ok('xoá danh mục', (a) => a.deleteCategory(MOVE));
  assert.equal((await ok('thùng rác mất theo', (a) => a.trash())).total, 0);
  assert.deepEqual(await ok('hạn mức mất theo', (a) => a.budgets('2026-03')), []);
  await missing('xoá lần nữa', (a) => a.deleteCategory(MOVE));
});

test('ví', async (t) => {
  const { same, ok, bad, missing, clash } = await startPair(t);
  assert.deepEqual((await ok('mặc định', (a) => a.wallets())).map((w) => [w.name, w.balance]), [['Tiền mặt', 0]]);
  await ok('tạo', (a) => a.createWallet(wallet({ name: ' Ngân hàng ', initial_balance: -500, archived: true })));
  await ok('tuỳ chọn', (a) => a.updateWallet(2, wallet({ include_in_total: false, archived: 1 })));
  const kept = await ok('không gửi thì giữ', (a) => a.updateWallet(2, wallet({ name: 'VCB' })));
  assert.deepEqual([kept.initial_balance, kept.include_in_total, kept.archived, kept.balance], [-500, false, true, -500]);
  await bad('rỗng', ['name', 'type', 'icon', 'color'], (a) => a.createWallet({}));
  for (const x of [undefined, []]) await bad('không phải đối tượng', [], (a) => a.createWallet(x));
  for (const [field, value] of [
    ['name', ' '], ['name', 'x'.repeat(51)], ['type', 'gold'], ['icon', 'ab'], ['color', 'red'], ['initial_balance', 1.5], ['initial_balance', '5'],
    ['initial_balance', null], ['initial_balance', NaN], ['initial_balance', -1e12 - 1], ['include_in_total', 'yes'], ['include_in_total', null], ['archived', 2],
  ]) {
    await bad(`tạo ${field}`, [field], (a) => a.createWallet(wallet({ name: 'Mới', [field]: value })));
    await bad(`sửa ${field}`, [field], (a) => a.updateWallet(1, wallet({ name: 'Mới', [field]: value })));
  }
  await clash('trùng tên', (a) => a.createWallet(wallet({ name: 'VCB' })));
  await ok('khác hoa thường', (a) => a.createWallet(wallet({ name: 'vcb' })));
  await clash('trùng tên sau NFC', (a) => a.createWallet(wallet({ name: 'Tiền mặt'.normalize('NFD') })));
  await missing('sửa không có', (a) => a.updateWallet(NONE, {}));

  await ok('sắp xếp', (a) => a.orderWallets([3, 1, 2]));
  for (const ids of [undefined, 'x', [], [3, 1], [3, 1, 2, 2], [3, 1, 9], ['3', 1, 2]]) await bad('thứ tự', ['ids'], (a) => a.orderWallets(ids));
  assert.equal((await ok('ví mặc định theo thứ tự', (a) => a.createTransaction(tx()))).wallet_id, 3);
  await ok('lưu trữ ví mặc định', (a) => a.updateWallet(3, wallet({ name: 'vcb', archived: true })));
  assert.equal((await ok('ví mặc định kế tiếp', (a) => a.createTransaction(tx({ wallet_id: null })))).wallet_id, 1);
  assert.equal((await ok('ghi rõ vào ví lưu trữ', (a) => a.createTransaction(tx({ wallet_id: 3 })))).wallet_id, 3);
  const cash = wallet({ name: 'Tiền mặt', archived: true });
  await clash('lưu trữ ví cuối', (a) => a.updateWallet(1, cash));
  await clash('trùng tên xét trước lưu trữ', (a) => a.updateWallet(1, { ...cash, name: 'VCB' }));
  await clash('xoá ví cuối', (a) => a.deleteWallet(1));
  await ok('lưu lại ví đã lưu trữ', (a) => a.updateWallet(3, wallet({ name: 'vcb', archived: true })));
  await missing('xoá không có', (a) => a.deleteWallet(NONE));
  await clash('xoá ví còn giao dịch', (a) => a.deleteWallet(3));
  await ok('xoá ví trống đã lưu trữ', (a) => a.deleteWallet(2));
  assert.equal((await ok('mã không cấp lại', (a) => a.createWallet(wallet()))).id, 4);
  await same('danh sách', (a) => a.wallets());
});

test('xoá ví: chuyển khoản hai chiều, quy tắc, khoản chờ, thùng rác', async (t) => {
  const { ok, clash } = await startPair(t);
  await ok('ví 2', (a) => a.createWallet(wallet()));
  await ok('chuyển đến', (a) => a.createTransaction(transfer(1, 2)));
  await clash('là ví đến', (a) => a.deleteWallet(2));
  await ok('xoá mềm', (a) => a.deleteTransaction(1));
  await ok('quy tắc vào ví 2', (a) => a.createRecurring(rule({ type: 'transfer', category_id: null, to_wallet_id: 2, mode: 'confirm' })));
  await clash('còn quy tắc', (a) => a.deleteWallet(2));
  await ok('chạy', (a) => a.runRecurring('2024-01-31'));
  await ok('đổi quy tắc', (a) => a.updateRecurring(1, rule()));
  await clash('còn khoản chờ', (a) => a.deleteWallet(2));
  await ok('bỏ khoản chờ', (a) => a.deleteTransaction(2));
  await ok('khoản khác vào thùng rác', (a) => a.createTransaction(tx()));
  await ok('xoá', (a) => a.deleteTransaction(3));
  await ok('xoá ví', (a) => a.deleteWallet(2));
  assert.deepEqual((await ok('chỉ mất khoản của ví', (a) => a.trash())).items.map((x) => x.id), [3]);
});

test('số dư', async (t) => {
  const { ok } = await startPair(t);
  await ok('ví 2', (a) => a.createWallet(wallet({ initial_balance: 1000 })));
  await ok('thu', (a) => a.createTransaction(tx({ type: 'income', category_id: SALARY, amount: 5000, wallet_id: 2 })));
  await ok('chi', (a) => a.createTransaction(tx({ amount: 300 })));
  await ok('chuyển', (a) => a.createTransaction(transfer(2, 1, { amount: 2000 })));
  await ok('điều chỉnh âm', (a) => a.createTransaction(adjust(-50)));
  await ok('điều chỉnh dương', (a) => a.createTransaction(adjust(7, { wallet_id: 2 })));
  const balances = async () => (await ok('số dư', (a) => a.wallets())).map((w) => w.balance);
  assert.deepEqual(await balances(), [2000 - 300 - 50, 1000 + 5000 - 2000 + 7]);
  await ok('đảo chiều', (a) => a.updateTransaction(3, transfer(1, 2, { amount: 500 })));
  assert.deepEqual(await balances(), [-500 - 300 - 50, 6507]);
  await ok('xoá', (a) => a.deleteTransaction(3));
  assert.deepEqual(await balances(), [-350, 6007]);
  await ok('khôi phục', (a) => a.restoreTransaction(3));
  await ok('quy tắc chờ', (a) => a.createRecurring(rule({ mode: 'confirm' })));
  await ok('chạy', (a) => a.runRecurring('2024-01-31'));
  assert.deepEqual(await balances(), [-850, 6507]);
  await ok('xác nhận', (a) => a.confirmTransaction(6));
  assert.deepEqual(await balances(), [-1350, 6507]);
});

test('giao dịch: tạo, sửa, xoá và bảng quy tắc theo loại', async (t) => {
  const { same, ok, bad, missing } = await startPair(t);
  await ok('ví 2', (a) => a.createWallet(wallet()));
  for (const r of [tx({ note: ' Phở Bò ' }), tx({ amount: 1e12 }), tx({ date: '2024-02-29' }), tx({ note: null }), omit(tx(), 'note'), tx({ wallet_id: null, to_wallet_id: null }),
    tx({ type: 'income', category_id: SALARY, wallet_id: 2 }), transfer(1, 2), adjust(-1e12), adjust(5, { category_id: undefined })]) await ok('tạo', (a) => a.createTransaction(r));
  await bad('rỗng', ['type', 'amount', 'date', 'category_id'], (a) => a.createTransaction({}));
  for (const x of [undefined, null, [], 'x']) await bad('không phải đối tượng', [], (a) => a.createTransaction(x));
  const wrong = [
    { date: '2026-02-30' }, { date: '1899-12-31' }, { date: '2101-01-01' }, { date: null }, { amount: 0 }, { amount: -5 }, { amount: 1.5 }, { amount: '50' }, { amount: NaN }, { amount: 1e12 + 1 },
    { category_id: NONE }, { category_id: '1' }, { category_id: null }, { type: 'income' }, { type: 'x' }, { note: 5 }, { note: 'a'.repeat(501) }, { wallet_id: NONE }, { wallet_id: '1' },
    { to_wallet_id: 2 }, { type: 'x', to_wallet_id: 2, wallet_id: 0 },
    { type: 'transfer', to_wallet_id: 2 }, { type: 'transfer', category_id: null }, { type: 'transfer', category_id: null, to_wallet_id: 1 }, { type: 'transfer', category_id: null, to_wallet_id: NONE },
    { type: 'transfer', category_id: null, wallet_id: 2, to_wallet_id: 2 }, { type: 'transfer', category_id: null, to_wallet_id: 2, amount: -5 }, { type: 'transfer', wallet_id: NONE, amount: 0 },
    { type: 'adjustment', category_id: null, amount: 0 }, { type: 'adjustment', category_id: null, amount: -1e12 - 1 }, { type: 'adjustment', category_id: null, amount: 1.5 },
    { type: 'adjustment' }, { type: 'adjustment', category_id: null, to_wallet_id: 2 },
  ];
  for (const x of wrong) {
    const name = JSON.stringify(x).slice(0, 60);
    const got = await same(`tạo ${name}`, (a) => a.createTransaction(tx(x)));
    assert.equal(got.code, 'VALIDATION', name);
    await same(`sửa ${name}`, (a) => a.updateTransaction(1, tx(x)));
  }
  await ok('wallet_id NaN thành null như khi gửi JSON', (a) => a.createTransaction(tx({ wallet_id: NaN })));

  await ok('sang ví 2', (a) => a.updateTransaction(1, tx({ wallet_id: 2 })));
  assert.equal((await ok('không gửi ví thì giữ', (a) => a.updateTransaction(1, tx({ amount: 9 })))).wallet_id, 2);
  assert.equal((await ok('ví null thì giữ', (a) => a.updateTransaction(1, tx({ wallet_id: null })))).wallet_id, 2);
  await bad('chuyển tới đúng ví đang giữ', ['to_wallet_id'], (a) => a.updateTransaction(1, tx({ type: 'transfer', category_id: null, to_wallet_id: 2 })));
  await ok('đổi thành chuyển khoản', (a) => a.updateTransaction(1, tx({ type: 'transfer', category_id: null, to_wallet_id: 1 })));
  assert.equal((await ok('đổi lại', (a) => a.updateTransaction(1, tx()))).to_wallet_id, null);
  await missing('sửa không có', (a) => a.updateTransaction(NONE, {}));
  await missing('mã lạ', (a) => a.updateTransaction('abc', tx()));
  await ok('xoá mềm', (a) => a.deleteTransaction(2));
  await missing('xoá lần nữa', (a) => a.deleteTransaction(2));
  await missing('sửa mục trong thùng rác', (a) => a.updateTransaction(2, tx()));
  await missing('xác nhận mục trong thùng rác', (a) => a.confirmTransaction(2));
});

test('lọc và phân trang; chuyển khoản, điều chỉnh không vào thu/chi và báo cáo', async (t) => {
  const { same, ok, bad } = await startPair(t);
  await ok('ví 2', (a) => a.createWallet(wallet()));
  for (const x of [tx({ note: 'Phở BÒ' }), tx({ date: '2026-02-28', note: '100% ĐỒ ăn' }), tx({ type: 'income', category_id: SALARY, amount: 900, date: '2026-03-01', wallet_id: 2 }),
    transfer(2, 1, { amount: 400, note: 'rút' }), adjust(-33), tx({ category_id: MOVE, date: '2026-03-31' }), tx({ date: '2025-12-31' }), tx({ date: '2024-02-29' }), tx({ note: 'rác' })]) {
    await ok('tạo', (a) => a.createTransaction(x));
  }
  await ok('một khoản vào thùng rác', (a) => a.deleteTransaction(9));
  await ok('quy tắc chờ', (a) => a.createRecurring(rule({ mode: 'confirm', start_date: '2026-03-02' })));
  await ok('chạy', (a) => a.runRecurring('2026-03-02'));
  const filters = [
    undefined, {}, { limit: 2 }, { limit: 2, offset: 2 }, { limit: 9999 }, { limit: '1000000000000000' }, { limit: 0 }, { limit: 'x' }, { limit: '' }, { limit: 1.5 }, { offset: -1 }, { offset: 100 },
    { from: '2026-03-01' }, { to: '2026-02-28' }, { from: '2026-03-05', to: '2026-03-05' }, { from: '2026-03-05', to: '2026-03-01' }, { from: 'x' }, { from: 'x', to: 'y' },
    ...['income', 'expense', 'transfer', 'adjustment', 'x', ''].map((type) => ({ type })), { category_id: 2 }, { category_id: '2' }, { category_id: 'x' }, { category_id: 0 }, { category_id: NONE }, { category_id: null },
    { wallet_id: 1 }, { wallet_id: '2' }, { wallet_id: NONE }, { wallet_id: 'x', type: 'y' }, { wallet_id: 0 }, { wallet_id: 2, type: 'transfer' },
    { q: 'PHỞ' }, { q: 'pho' }, { q: '%' }, { q: ' ' }, { q: 'đồ' }, { q: 'phở'.normalize('NFD') }, { q: ' bò ' }, { type: 'expense', category_id: 1, q: 'x' },
  ];
  for (const f of filters) await same(`lọc ${JSON.stringify(f)}`, (a) => a.transactions(f));
  assert.deepEqual((await ok('theo ví', (a) => a.transactions({ wallet_id: 2 }))).items.map((x) => x.id), [4, 3]);

  for (const m of ['2026-03', '2026-02', '2024-02', '2026-01', '2025-12', undefined, null, '', 'x', '2026-13']) {
    for (const w of [undefined, 1, 2, NONE]) await same(`tháng ${m} ví ${w}`, (a) => a.summary(m, undefined, w));
  }
  await bad('summary gom lỗi', ['month', 'wallet_id'], (a) => a.summary('x', undefined, 0));
  for (const args of [[12, '2026-03'], [3, '2026-01'], [undefined, undefined], [36, '2026-03'], ['2', '2026-03'], [1.5, '2026-03'], [0, '2026-03'], [37, '2026-03']]) {
    for (const w of [undefined, 2]) await same(`xu hướng ${args} ví ${w}`, (a) => a.trend(...args, undefined, w));
  }
  await bad('trend gom lỗi', ['months', 'end', 'wallet_id'], (a) => a.trend(0, 'x', undefined, 'a'));
});

test('ngân sách từng danh mục và hạn mức tổng', async (t) => {
  const { same, ok, bad, missing } = await startPair(t);
  await ok('chi', (a) => a.createTransaction(tx({ amount: 70 })));
  await ok('chi khác danh mục', (a) => a.createTransaction(tx({ amount: 30, category_id: MOVE, date: '2026-03-31' })));
  await ok('điều chỉnh', (a) => a.createTransaction(adjust(-5)));
  await ok('đặt', (a) => a.setBudget(FOOD, { monthly_limit: 100000 }));
  await ok('đặt lại', (a) => a.setBudget(FOOD, { monthly_limit: 200000 }));
  await bad('danh mục thu', ['category_id'], (a) => a.setBudget(SALARY, { monthly_limit: 'x' }));
  await bad('body rỗng xét trước loại', [], (a) => a.setBudget(SALARY, undefined));
  await missing('không có danh mục', (a) => a.setBudget(NONE, undefined));
  await missing('chưa đặt tổng', (a) => a.deleteBudgetTotal());
  assert.deepEqual(await ok('tổng chưa đặt', (a) => a.budgetTotal('2026-03')), { monthly_limit: null, spent: 100 });
  await ok('đặt tổng', (a) => a.setBudgetTotal({ monthly_limit: 500 }));
  await ok('đặt lại tổng', (a) => a.setBudgetTotal({ monthly_limit: 600 }));
  for (const v of [0, -1, '5', null, 1e13, undefined]) {
    await bad(`hạn mức ${v}`, ['monthly_limit'], (a) => a.setBudget(FOOD, { monthly_limit: v }));
    await bad(`tổng ${v}`, ['monthly_limit'], (a) => a.setBudgetTotal({ monthly_limit: v }));
  }
  await bad('tổng không có body', [], (a) => a.setBudgetTotal());
  for (const m of ['2026-03', '2026-04', undefined, '', '2026-13', 'x']) {
    await same(`ngân sách ${m}`, (a) => a.budgets(m));
    await same(`tổng ${m}`, (a) => a.budgetTotal(m));
  }
  await ok('xoá tổng', (a) => a.deleteBudgetTotal());
  await ok('xoá', (a) => a.deleteBudget(FOOD));
  await missing('xoá lần nữa', (a) => a.deleteBudget(FOOD));
});

test('thùng rác: thứ tự, khôi phục, xoá hẳn, dọn sau đúng 30 ngày', async (t) => {
  const { ok, missing, tick, local, http, db, sameState } = await startPair(t);
  for (let i = 0; i < 6; i++) await ok('tạo', (a) => a.createTransaction(tx({ note: `số ${i}` })));
  await ok('xoá 3', (a) => a.deleteTransaction(3));
  await ok('xoá cùng lúc', (a) => a.bulkTransactions({ ids: [1, 5], action: 'delete' }));
  await ok('xoá 2', (a) => a.deleteTransaction(2));
  const trash = await ok('mới xoá trước, cùng lúc thì mã lớn trước', (a) => a.trash());
  assert.deepEqual([trash.total, trash.items.map((x) => x.id)], [4, [2, 5, 1, 3]]);
  await missing('khôi phục khoản đang sống', (a) => a.restoreTransaction(4));
  await missing('khôi phục không có', (a) => a.restoreTransaction(NONE));
  await missing('xoá hẳn khoản đang sống', (a) => a.purgeTransaction(4));
  assert.ok(!('deleted_at' in await ok('khôi phục', (a) => a.restoreTransaction(5))));
  await missing('khôi phục lần nữa', (a) => a.restoreTransaction(5));
  await ok('xoá hẳn', (a) => a.purgeTransaction(1));
  await missing('xoá hẳn lần nữa', (a) => a.purgeTransaction(1));

  const [{ deleted_at }] = (await ok('mới nhất', (a) => a.trash())).items;
  tick(Date.parse(deleted_at) + 30 * 864e5 - Date.now()); // đúng 30 ngày kể từ lần xoá mới nhất
  assert.deepEqual((await outcome(() => local.trash())).items.map((x) => x.id), [2]); // khoản xoá sớm hơn đã quá hạn
  assert.deepEqual((await outcome(() => http.trash())).items.map((x) => x.id), [2]);
  await sameState('dọn một phần');
  tick(1);
  await local.init(); // khởi động cũng dọn
  assert.equal((await local.trash()).total, 0);
  assert.equal((await http.trash()).total, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n, 3);
  await ok('xoá 4', (a) => a.deleteTransaction(4));
  await ok('dọn sạch', (a) => a.emptyTrash());
  await ok('dọn khi rỗng', (a) => a.emptyTrash());
});

test('thao tác hàng loạt', async (t) => {
  const { same, ok, bad } = await startPair(t);
  await ok('ví 2', (a) => a.createWallet(wallet()));
  for (const x of [tx(), tx(), tx({ type: 'income', category_id: SALARY }), transfer(1, 2), adjust(5), tx()]) await ok('tạo', (a) => a.createTransaction(x));
  await ok('xoá', (a) => a.deleteTransaction(6));
  const bulk = (body) => (a) => a.bulkTransactions(body);
  assert.deepEqual(await ok('đổi danh mục, mã lặp', bulk({ ids: [1, 2, 1], action: 'set_category', category_id: MOVE })), { affected: 2 });
  await ok('đổi ví', bulk({ ids: [1, 3, 5], action: 'set_wallet', wallet_id: 2 }));
  await ok('chuyển khoản đổi ví đi sang chính ví đang giữ', bulk({ ids: [4], action: 'set_wallet', wallet_id: 1 }));
  await bad('body rỗng', [], bulk(undefined));
  await bad('thiếu hết', ['ids', 'action'], bulk({}));
  for (const ids of [[], ['1'], [0], 5, null, Array(100_001).fill(1), [1.5]]) await bad('ids', ['ids'], bulk({ ids, action: 'delete' }));
  await bad('gom ids và danh mục', ['ids', 'category_id'], bulk({ ids: [], action: 'set_category', category_id: NONE }));
  await bad('gom ids và ví', ['ids', 'wallet_id'], bulk({ ids: [], action: 'set_wallet' }));
  await bad('thao tác lạ bỏ qua danh mục', ['action'], bulk({ ids: [1], action: 'x', category_id: NONE }));
  await bad('mã không có', ['ids'], bulk({ ids: [1, NONE], action: 'delete' }));
  await bad('mã trong thùng rác', ['ids'], bulk({ ids: [1, 6], action: 'delete' }));
  await bad('mã sai xét trước khác loại', ['ids'], bulk({ ids: [3, NONE], action: 'set_category', category_id: MOVE }));
  for (const id of [3, 4, 5]) await bad('khác loại', ['category_id'], bulk({ ids: [1, id], action: 'set_category', category_id: MOVE }));
  await bad('hai ví trùng nhau', ['wallet_id'], bulk({ ids: [1, 4], action: 'set_wallet', wallet_id: 2 }));
  assert.deepEqual(await ok('bỏ qua mã không còn', bulk({ ids: [6, NONE, 5], action: 'set_wallet', wallet_id: 1, skip_missing: true })), { affected: 1 });
  assert.deepEqual(await ok('không còn mã nào', bulk({ ids: [6, NONE], action: 'delete', skip_missing: 1 })), { affected: 0 });
  await bad('skip_missing vẫn xét loại', ['category_id'], bulk({ ids: [6, 3], action: 'set_category', category_id: MOVE, skip_missing: true }));
  await bad('skip_missing sai kiểu', ['action', 'skip_missing'], bulk({ ids: [1], action: 'x', skip_missing: 'x' }));
  await ok('quy tắc chờ', (a) => a.createRecurring(rule({ mode: 'confirm' })));
  await ok('chạy', (a) => a.runRecurring('2024-03-31'));
  await ok('đổi danh mục khoản chờ', bulk({ ids: [7, 8], action: 'set_category', category_id: MOVE }));
  await ok('xoá lẫn khoản chờ và khoản thường', bulk({ ids: [7, 1], action: 'delete' }));
  assert.deepEqual((await same('khoản chờ mất hẳn', (a) => a.trash())).items.map((x) => x.id), [1, 6]);
});

test('định kỳ: tạo, sửa, kiểm tra', async (t) => {
  const { same, ok, bad, missing } = await startPair(t);
  await ok('ví 2', (a) => a.createWallet(wallet()));
  await ok('tạo', (a) => a.createRecurring(rule()));
  await ok('tạo chuyển khoản', (a) => a.createRecurring(rule({ type: 'transfer', category_id: null, to_wallet_id: 2 })));
  await bad('rỗng', ['type', 'amount', 'category_id', 'freq', 'interval', 'start_date', 'mode'], (a) => a.createRecurring({}));
  for (const x of [undefined, []]) await bad('không phải đối tượng', [], (a) => a.createRecurring(x));
  for (const [field, value] of [
    ['type', 'adjustment'], ['amount', 0], ['amount', -5], ['category_id', SALARY], ['category_id', null], ['wallet_id', NONE], ['to_wallet_id', 2], ['note', 'x'.repeat(501)], ['note', 5],
    ['freq', 'hourly'], ['interval', 0], ['interval', 366], ['interval', 1.5], ['interval', '1'], ['start_date', '2024-02-30'], ['start_date', null], ['end_date', '2024-01-30'], ['end_date', 'x'],
    ['end_date', ''], ['max_count', 0], ['max_count', 1001], ['max_count', '3'], ['mode', 'x'], ['active', 'x'], ['active', null],
  ]) {
    await bad(`tạo ${field} ${value}`, [field], (a) => a.createRecurring(rule({ [field]: value })));
    await bad(`sửa ${field} ${value}`, [field], (a) => a.updateRecurring(1, rule({ [field]: value })));
  }
  await same('ngày đầu sai thì không so ngày cuối', (a) => a.createRecurring(rule({ start_date: 'x', end_date: '2000-01-01' })));
  await ok('đặt giới hạn', (a) => a.updateRecurring(1, rule({ end_date: '2024-12-31', max_count: 3, active: 0, start_date: '2024-02-01', wallet_id: 2 })));
  const kept = await ok('không gửi thì giữ', (a) => a.updateRecurring(1, rule()));
  assert.deepEqual([kept.end_date, kept.max_count, kept.active, kept.wallet_id], ['2024-12-31', 3, false, 2]);
  await bad('ngày cuối đang giữ nay trước ngày đầu mới', ['end_date'], (a) => a.updateRecurring(1, rule({ start_date: '2025-01-01' })));
  await ok('null thì bỏ giới hạn', (a) => a.updateRecurring(1, rule({ end_date: null, max_count: null, active: true })));
  await ok('chạy', (a) => a.runRecurring('2024-01-31'));
  await bad('không đổi được ngày đầu', ['start_date'], (a) => a.updateRecurring(1, rule({ start_date: '2024-02-01' })));
  await missing('sửa không có', (a) => a.updateRecurring(NONE, {}));
  await missing('xoá không có', (a) => a.deleteRecurring(NONE));
  await ok('danh sách', (a) => a.recurring());
});

test('định kỳ: chạy, xác nhận, xoá quy tắc', async (t) => {
  const { ok, bad, missing, clash } = await startPair(t);
  await ok('tự động', (a) => a.createRecurring(rule()));
  await ok('chờ xác nhận', (a) => a.createRecurring(rule({ mode: 'confirm', start_date: '2023-11-30', category_id: MOVE })));
  await ok('hết theo số kỳ', (a) => a.createRecurring(rule({ max_count: 2 })));
  await ok('hết theo ngày', (a) => a.createRecurring(rule({ end_date: '2024-02-28' })));
  await ok('tạm dừng', (a) => a.createRecurring(rule({ active: false })));
  assert.deepEqual(await ok('chạy', (a) => a.runRecurring('2024-05-30')), { created: 4 + 7 + 2 + 1, pending: 7 });
  for (const day of ['2024-05-30', '2024-02-01']) assert.deepEqual(await ok('chạy lại', (a) => a.runRecurring(day)), { created: 0, pending: 7 });
  for (const day of [undefined, null, '2024-02-30', 5]) await bad('today sai', ['today'], (a) => a.runRecurring(day));
  await ok('kỳ kế tiếp', (a) => a.recurring());

  const pending = await ok('khoản chờ', (a) => a.pendingTransactions());
  assert.deepEqual(pending.map((x) => x.date), ['2023-11-30', '2023-12-30', '2024-01-30', '2024-02-29', '2024-03-30', '2024-04-30', '2024-05-30']);
  const [a1, a2, a3, a4] = pending.map((x) => x.id);
  await bad('xác nhận sai cả hai', ['amount', 'date'], (a) => a.confirmTransaction(a1, { amount: 0, date: 'x' }));
  await bad('null là lỗi', ['amount', 'date'], (a) => a.confirmTransaction(a1, { amount: null, date: null }));
  await bad('không phải đối tượng', [], (a) => a.confirmTransaction(a1, []));
  await ok('xác nhận có sửa', (a) => a.confirmTransaction(a1, { amount: 450, date: '2023-12-02' }));
  await ok('xác nhận body null', (a) => a.confirmTransaction(a2, null));
  await clash('đã xác nhận', (a) => a.confirmTransaction(a1, { amount: 'x' }));
  await missing('không có', (a) => a.confirmTransaction(NONE));
  const edited = await ok('sửa khoản chờ', (a) => a.updateTransaction(a3, tx({ amount: 7, date: '2024-01-28' })));
  assert.deepEqual([edited.pending, edited.recurring_id, edited.occurrence_date], [true, 2, '2024-01-30']);
  await ok('bỏ qua kỳ', (a) => a.deleteTransaction(a4));
  await ok('không sinh lại', (a) => a.runRecurring('2024-05-30'));
  await ok('khoản đã xác nhận vào thùng rác', (a) => a.deleteTransaction(a2));
  await ok('xoá quy tắc', (a) => a.deleteRecurring(2));
  assert.equal((await ok('khôi phục khoản mồ côi', (a) => a.restoreTransaction(a2))).recurring_id, null);
  assert.deepEqual(await ok('hết khoản chờ', (a) => a.pendingTransactions()), []);
});

test('định kỳ: tối đa 1000 kỳ mỗi quy tắc mỗi lần', async (t) => {
  const { ok } = await startPair(t);
  await ok('hằng ngày', (a) => a.createRecurring(rule({ freq: 'daily', start_date: '2020-01-01' })));
  await ok('hằng tuần', (a) => a.createRecurring(rule({ freq: 'weekly', start_date: '2020-01-01' })));
  const made = [];
  do made.push((await ok('chạy', (a) => a.runRecurring('2022-12-31'))).created); while (made.at(-1));
  assert.deepEqual(made, [1000 + 157, 96, 0]);
});

test('lịch cuối tháng, năm nhuận, đổi chu kỳ và resume_from qua cả hai adapter', async (t) => {
  const { ok, bad } = await startPair(t);
  const starts = ['2023-01-29', '2023-01-30', '2023-01-31', '2024-02-29', '2023-12-31', '2023-08-31'];
  let n = 0;
  for (const start_date of starts) {
    for (const [freq, interval] of [['monthly', 1], ['monthly', 3], ['yearly', 1], ['weekly', 2], ['daily', 30], ['monthly', 13]]) {
      const max_count = n++ % 3 ? null : 9;
      await ok(`${start_date} ${freq}`, (a) => a.createRecurring(rule({ start_date, freq, interval, max_count })));
    }
  }
  const dates = async (id) => (await ok('giao dịch', (a) => a.transactions({ limit: 500 }))).items.filter((x) => x.recurring_id === id).map((x) => x.date).reverse();
  await ok('chạy nửa đầu', (a) => a.runRecurring('2024-02-28'));
  await ok('sắp tới', (a) => a.upcoming('2024-02-29', '2025-02-28'));
  await ok('đổi chu kỳ giữa chừng', (a) => a.updateRecurring(1, rule({ start_date: starts[0], freq: 'weekly' })));
  for (const day of ['2024-02-29', '2024-12-31', '2025-02-28']) await ok('chạy', (a) => a.runRecurring(day));
  assert.deepEqual(await dates(13), ['2023-01-31', '2023-02-28', '2023-03-31', '2023-04-30', '2023-05-31', '2023-06-30', '2023-07-31', '2023-08-31', '2023-09-30'].slice(0, 9));
  assert.deepEqual(await dates(21), ['2024-02-29', '2025-02-28']);

  const id = (await ok('quy tắc', (a) => a.createRecurring(rule({ max_count: 4 })))).id;
  await ok('chạy', (a) => a.runRecurring('2024-01-31'));
  await ok('tạm dừng', (a) => a.updateRecurring(id, rule({ active: false })));
  await bad('active sai chỉ báo active', ['active'], (a) => a.updateRecurring(id, rule({ active: 'x', resume_from: '2024-03-01' })));
  await bad('active sai, ngày cũng sai', ['active', 'resume_from'], (a) => a.updateRecurring(id, rule({ active: 'x', resume_from: 'x' })));
  await bad('vẫn tạm dừng', ['resume_from'], (a) => a.updateRecurring(id, rule({ resume_from: '2024-03-01' })));
  for (const v of ['2024-02-30', 'x', 5, null]) await bad('sai dạng', ['resume_from'], (a) => a.updateRecurring(id, rule({ active: true, resume_from: v })));
  await bad('trong POST tạm dừng', ['resume_from'], (a) => a.createRecurring(rule({ active: false, resume_from: '2024-03-01' })));
  await bad('trong POST sai dạng', ['resume_from'], (a) => a.createRecurring(rule({ resume_from: null })));
  const back = await ok('bật lại', (a) => a.updateRecurring(id, rule({ active: true, resume_from: '2024-04-30' })));
  assert.deepEqual([back.last_generated, back.generated_count, back.next_date, 'resume_from' in back], ['2024-03-31', 1, '2024-04-30', false]);
  await ok('đang chạy cũng gửi được', (a) => a.updateRecurring(id, rule({ resume_from: '2024-04-30' })));
  await ok('chạy tiếp', (a) => a.runRecurring('2025-02-28'));
  assert.deepEqual(await dates(id), ['2024-01-31', '2024-04-30', '2024-05-31', '2024-06-30']);

  for (const [first, resume_from, change] of [
    ['2024-02-29', '2028-02-29', { freq: 'yearly' }], ['2024-01-31', '2024-01-31', {}], ['2024-01-31', '2024-02-29', {}], ['2024-01-31', '2024-03-01', {}],
    ['2024-01-31', '2024-03-31', { freq: 'daily' }], ['2024-01-31', '2023-01-01', {}], ['2024-01-31', '2024-05-01', { end_date: '2024-02-29' }], ['2024-01-31', '2100-12-31', { freq: 'daily' }],
  ]) {
    const made = await ok('tạo tạm dừng', (a) => a.createRecurring(rule({ start_date: first, active: false })));
    await ok(`bật lại từ ${resume_from}`, (a) => a.updateRecurring(made.id, rule({ start_date: first, active: true, resume_from, ...change })));
  }
  const kept = await ok('tạm dừng', (a) => a.updateRecurring(id, rule({ active: false })));
  assert.equal((await ok('không lùi lại', (a) => a.updateRecurring(id, rule({ active: true, resume_from: '2024-02-01' })))).last_generated, kept.last_generated);
});

test('đổi lịch của quy tắc đang chạy và đổi ngày bắt đầu', async (t) => {
  const { ok, bad, same } = await startPair(t);
  const base = { start_date: '2024-01-01', max_count: 12 };
  const changes = [{ freq: 'weekly' }, { interval: 2 }, { end_date: '2024-05-31' }, { max_count: 4 }, { freq: 'daily', interval: 10 }, { freq: 'yearly' }];
  for (let i = 0; i < changes.length * 2; i++) await ok('tạo', (a) => a.createRecurring(rule(base)));
  await ok('chạy', (a) => a.runRecurring('2024-03-28'));
  for (const [i, change] of changes.entries()) {
    await ok('sinh bù', (a) => a.updateRecurring(2 * i + 1, rule({ ...base, ...change })));
    await ok('bỏ qua', (a) => a.updateRecurring(2 * i + 2, rule({ ...base, ...change, resume_from: '2024-03-28' })));
  }
  await ok('sắp tới', (a) => a.upcoming('2024-01-01', '2024-12-31'));
  await ok('chạy lại cùng ngày', (a) => a.runRecurring('2024-03-28'));
  const list = (await ok('giao dịch', (a) => a.transactions({ limit: 500 }))).items;
  for (let id = 2; id <= changes.length * 2; id += 2) assert.equal(list.filter((x) => x.recurring_id === id).length, 3, `quy tắc ${id} có khoản lùi ngày`);
  await ok('chạy tiếp', (a) => a.runRecurring('2025-06-30'));
  await bad('đang tắt', ['resume_from'], (a) => a.updateRecurring(2, rule({ ...base, active: false, resume_from: '2024-03-28' })));

  const { id } = await ok('chưa sinh kỳ nào', (a) => a.createRecurring(rule({ start_date: '2030-01-31' })));
  await ok('bỏ qua', (a) => a.updateRecurring(id, rule({ start_date: '2030-01-31', resume_from: '2030-06-15' })));
  assert.equal((await ok('sửa khác thì giữ dấu', (a) => a.updateRecurring(id, rule({ start_date: '2030-01-31', amount: 7 })))).last_generated, '2030-05-31');
  assert.equal((await ok('đổi ngày đầu thì xoá dấu', (a) => a.updateRecurring(id, rule({ start_date: '2030-03-10' })))).last_generated, null);
  await ok('bỏ qua lần nữa', (a) => a.updateRecurring(id, rule({ start_date: '2030-03-10', resume_from: '2030-06-15' })));
  assert.equal((await ok('đổi ngày đầu kèm resume_from', (a) => a.updateRecurring(id, rule({ start_date: '2030-03-20', resume_from: '2030-05-01' })))).last_generated, '2030-04-20');
  assert.equal((await ok('đổi ngày đầu khi tạm dừng', (a) => a.updateRecurring(id, rule({ start_date: '2030-04-20', active: false })))).last_generated, null);
  await same('danh sách', (a) => a.recurring());
});

test('tạo quy tắc kèm resume_from: bỏ qua kỳ cũ ngay, không tốn max_count', async (t) => {
  const { ok } = await startPair(t);
  const made = await ok('tạo', (a) => a.createRecurring(rule({ max_count: 3, resume_from: '2024-04-30' })));
  assert.deepEqual([made.last_generated, made.generated_count, made.next_date, 'resume_from' in made], ['2024-03-31', 0, '2024-04-30', false]);
  for (const [start_date, resume_from] of [['2024-01-31', '2024-01-31'], ['2024-01-31', '2020-01-01'], ['2024-02-29', '2024-03-01'], ['2030-01-01', '2024-03-01']]) {
    for (const freq of ['daily', 'weekly', 'monthly', 'yearly']) await ok(`${freq} ${start_date}`, (a) => a.createRecurring(rule({ start_date, freq, resume_from, max_count: 2 })));
  }
  await ok('chạy', (a) => a.runRecurring('2024-12-31'));
  assert.deepEqual((await ok('khoản', (a) => a.transactions({ limit: 500 }))).items.filter((x) => x.recurring_id === made.id).map((x) => x.date), ['2024-06-30', '2024-05-31', '2024-04-30']);
});

test('khôi phục hàng loạt từ thùng rác: nguyên tử, cùng quy tắc khoá sao kê', async (t) => {
  const { ok, bad, reason } = await startPair(t);
  const restore = (ids, extra) => (a) => a.bulkTransactions({ ids, action: 'restore', ...extra });
  await ok('nhập', (a) => a.importTransactions([item('a'), item('b'), item('c')]));
  await ok('khoản thường', (a) => a.createTransaction(tx()));
  await ok('xoá', (a) => a.bulkTransactions({ ids: [1, 2, 3, 4], action: 'delete' }));
  assert.deepEqual(await ok('hoàn tác', restore([1, 2, 3, 4, 1])), { affected: 4 });
  await bad('không nằm trong thùng rác', ['ids'], restore([1]));
  await ok('xoá', (a) => a.bulkTransactions({ ids: [1, 2, 4], action: 'delete' }));
  await bad('lẫn khoản còn sống', ['ids'], restore([1, 3]));
  await bad('lẫn mã không có', ['ids'], restore([1, NONE]));
  assert.deepEqual(await ok('bỏ qua', restore([1, 3, NONE], { skip_missing: true })), { affected: 1 });
  await ok('nhập lại b', (a) => a.importTransactions([item('b')], { force: true }));
  assert.deepEqual(await reason('khoá còn sống', 'IMPORT_KEY_ALIVE', restore([4, 2])), { count: 1 });
  assert.deepEqual(await reason('skip_missing không lách được', 'IMPORT_KEY_ALIVE', restore([4, 2], { skip_missing: true })), { count: 1 });
  assert.equal((await ok('thùng rác còn nguyên', (a) => a.trash())).total, 2);
  await ok('xoá bản mới', (a) => a.deleteTransaction(5));
  assert.deepEqual(await reason('hai khoản cùng khoá trong một lượt', 'IMPORT_KEY_ALIVE', restore([2, 5])), { count: 1 });
  assert.deepEqual(await ok('một trong hai', restore([5, 4])), { affected: 2 });
});

test('lý do lỗi cho máy đọc giống nhau ở hai bên, và lỗi của máy chủ nói được tiếng Anh', async (t) => {
  const { ok, reason, http, local } = await startPair(t);
  await ok('ví 2', (a) => a.createWallet(wallet()));
  await ok('ví 3', (a) => a.createWallet(wallet({ name: 'C' })));
  await ok('khoản', (a) => a.createTransaction(transfer(1, 2)));
  await ok('chi', (a) => a.createTransaction(tx()));
  await ok('quy tắc chờ', (a) => a.createRecurring(rule({ mode: 'confirm', category_id: FOOD, wallet_id: 1 })));
  await ok('quy tắc khác', (a) => a.createRecurring(rule({ category_id: MOVE, wallet_id: 3, start_date: '2030-01-01' })));
  await ok('chạy', (a) => a.runRecurring('2024-02-29'));
  const cat = { name: 'Đi lại', color: '#112233', icon: '🎁' };
  const cases = [
    ['NAME_TAKEN', { entity: 'wallet', name: 'Ngân hàng' }, (a) => a.createWallet(wallet({ name: ' Ngân hàng ' }))],
    ['NAME_TAKEN', { entity: 'wallet', name: 'C' }, (a) => a.updateWallet(2, wallet({ name: 'C' }))],
    ['NAME_TAKEN', { entity: 'category', name: 'Đi lại' }, (a) => a.updateCategory(FOOD, cat)],
    ['HAS_TRANSACTIONS', { entity: 'wallet', count: 4, pending: 2 }, (a) => a.deleteWallet(1)],
    ['HAS_TRANSACTIONS', { entity: 'category', count: 3, pending: 2 }, (a) => a.deleteCategory(FOOD)],
    ['HAS_RECURRING', { entity: 'wallet', count: 1 }, (a) => a.deleteWallet(3)],
    ['HAS_RECURRING', { entity: 'category', count: 1 }, (a) => a.deleteCategory(MOVE)],
    ['NOT_PENDING', undefined, (a) => a.confirmTransaction(2)],
    ['TRANSACTIONS_MISSING', undefined, (a) => a.bulkTransactions({ ids: [NONE], action: 'delete' })],
    ['CATEGORY_TYPE_MISMATCH', undefined, (a) => a.bulkTransactions({ ids: [1], action: 'set_category', category_id: FOOD })],
    ['SAME_WALLET', undefined, (a) => a.bulkTransactions({ ids: [1], action: 'set_wallet', wallet_id: 2 })],
    ['INTO_NOT_FOUND', undefined, (a) => a.mergeCategory(FOOD, NONE)],
    ['INTO_SAME', undefined, (a) => a.mergeCategory(FOOD, FOOD)],
    ['INTO_TYPE_MISMATCH', undefined, (a) => a.mergeCategory(FOOD, SALARY)],
    ['EXPENSE_ONLY', undefined, (a) => a.setBudget(SALARY, { monthly_limit: 5 })],
    ['ITEMS_INVALID', { count: 5 }, (a) => a.importTransactions([{}])],
    ['CSV_EMPTY', undefined, (a) => a.importCsv(' ')],
    ['CSV_BAD_HEADER', undefined, (a) => a.importCsv('a,b')],
    ['BACKUP_VERSION', undefined, (a) => a.restore('{"version":9}')],
    ['BACKUP_INVALID', { count: 1 }, (a) => a.restore('{"version":1,"categories":[5],"transactions":[],"budgets":[]}')],
  ];
  for (const [want, detail, fn] of cases) assert.deepEqual(await reason(want, want, fn), detail, want);

  settings.lang = 'en';
  t.after(() => { settings.lang = 'vi'; });
  const said = async (api, fn) => { const e = await fn(api).catch((x) => x); return [e.message, ...Object.values(e.fields ?? {})].join(' '); };
  for (const [want, , fn] of cases) {
    if (['ITEMS_INVALID', 'BACKUP_INVALID'].includes(want)) continue; // câu chính giống nhau, câu của từng ô thì chưa có lý do riêng
    const [a, b] = [await said(local, fn), await said(http, fn)];
    assert.equal(b, a, want);
    assert.doesNotMatch(b.replace(/[“”].*?[“”]/g, ''), /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệịỉọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i, want);
  }
  settings.lang = 'vi';
  await ok('ví 2 hết khoản', (a) => a.deleteTransaction(1));
  await ok('cất ví 2', (a) => a.updateWallet(2, wallet({ archived: true })));
  await ok('cất ví 3', (a) => a.updateWallet(3, wallet({ name: 'C', archived: true })));
  assert.deepEqual(await reason('ví cuối', 'LAST_ACTIVE_WALLET', (a) => a.updateWallet(1, wallet({ name: 'X', archived: true }))), { action: 'archive' });
  assert.deepEqual(await reason('ví cuối', 'LAST_ACTIVE_WALLET', (a) => a.deleteWallet(1)), { action: 'delete' });
});

test('nửa emoji (chuỗi bị cắt giữa ký tự): so và lưu như SQLite', async (t) => {
  const pair = await startPair(t);
  const { same, ok, bad, clash } = pair;
  const [HALF, OTHER] = ['\ud83c', '\ud83d'];
  // Khoá sao kê
  const key = `sk1|${'a'.repeat(20)}${HALF}`;
  assert.deepEqual(counts(await ok('nhập', (a) => a.importTransactions([item(key), item(`sk1|${'a'.repeat(20)}${OTHER}`, { amount: 9 })]))), { imported: 1, skipped: 1 });
  assert.deepEqual(await ok('tra', (a) => a.checkImport([key])), { existing: [key], deleted: [] });
  assert.deepEqual(counts(await ok('force không nhập trùng', (a) => a.importTransactions([item(key)], { force: true }))), { imported: 0, skipped: 1 });
  await ok('tạo lẻ', (a) => a.createTransaction(item(`x${HALF}`, { note: `ghi chú ${HALF}` })));
  await ok('sửa', (a) => a.updateTransaction(2, item(`y${OTHER}`, { note: `${OTHER}🍜${HALF}` })));
  for (const q of [HALF, OTHER, '\ufffd', '🍜']) assert.equal((await same('tìm', (a) => a.transactions({ q }))).total, 1);
  await ok('ghi chú quy tắc', (a) => a.createRecurring(rule({ note: HALF })));
  // Tên ví, danh mục
  assert.equal((await ok('ví', (a) => a.createWallet(wallet({ name: ` V${HALF}` })))).name, 'V\ufffd');
  await clash('ví trùng sau chuẩn hoá', (a) => a.createWallet(wallet({ name: `V${OTHER}` })));
  await ok('danh mục', (a) => a.createCategory({ name: `C${HALF}`, type: 'expense', color: '#123456', icon: '🐶' }));
  await clash('danh mục trùng', (a) => a.updateCategory(1, { name: `C${OTHER}`, color: '#123456', icon: '🐶' }));
  await same('icon hỏng', (a) => a.createCategory({ name: 'I', type: 'expense', color: '#123456', icon: HALF }));
  for (const name of ['a\u0000b', 'A\u030a', '\ufeff Tên ', '\u200bTên']) await same('tên lạ', (a) => a.createWallet(wallet({ name })));
  // CSV
  const csv = `date,type,category,amount,note,wallet,to_wallet\n2024-01-01,expense,U${HALF},5,n${HALF},Y${HALF},\n2024-01-01,expense,U${OTHER},5,,Y${OTHER},\n2024-01-01,transfer,,5,,Y${HALF},Y${OTHER}\n`;
  assert.deepEqual((await ok('CSV gộp vào một mục', (a) => a.importCsv(csv))).errors.map((e) => e.line), [4]);
  assert.deepEqual((await ok('ví', (a) => a.wallets())).filter((w) => w.name.startsWith('Y')).map((w) => [w.name, w.balance]), [['Y\ufffd', -10]]);
  // Khôi phục
  const [good] = await pair.states();
  const uid = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  const broken = async (fields, change) => { const copy = structuredClone(good); change(copy); await bad(fields[0], fields, (a) => a.restore(JSON.stringify(copy))); };
  const twins = (list, name) => { const n = list.length; list.push({ ...list[0], id: 901, uid: uid(1), name: `${name}${HALF}` }, { ...list[0], id: 902, uid: uid(2), name: `${name}${OTHER}` }); return n + 1; };
  await broken([`wallets[${good.wallets.length + 1}].name`], (b) => twins(b.wallets, 'T'));
  await broken([`categories[${good.categories.length + 1}].name`], (b) => twins(b.categories, 'T'));
  await broken([`import_keys[${good.import_keys.length + 1}].key`], (b) => b.import_keys.push({ key: `z${HALF}`, created_at: '2024-01-01T00:00:00Z' }, { key: `z${OTHER}`, created_at: '2024-01-01T00:00:00Z' }));
  for (const type of [{ toString: 1 }, ['expense'], null, 5]) await broken(['categories[0].type'], (b) => { b.categories = [{ ...b.categories[0], id: 999, type }]; b.transactions = []; b.budgets = []; b.recurring = []; });
  const copy = structuredClone(good);
  copy.transactions[0].note = HALF;
  copy.transactions[0].import_key = `${OTHER}k`;
  copy.wallets[0].name = `W${HALF}`;
  await pair.restore('khôi phục có nửa emoji', copy);
});

test('sửa kết quả trả về không làm hỏng dữ liệu bên trong', async (t) => {
  const pair = await startPair(t);
  await fill(pair);
  await pair.ok('nhập', (a) => a.importTransactions([item('n')]));
  const scribble = (x) => { if (Array.isArray(x)) { x.forEach(scribble); x.length = 0; } else if (x && typeof x === 'object') for (const k of Object.keys(x)) { scribble(x[k]); x[k] = 'hỏng'; } };
  const { local } = pair;
  const cat = (await local.categories())[0];
  const label = { name: cat.name, color: cat.color, icon: cat.icon };
  for (const run of [() => local.wallets(), () => local.categories(), () => local.transactions(), () => local.trash(), () => local.recurring(), () => local.pendingTransactions(), () => local.budgets(), () => local.budgetTotal(), () => local.summary(),
    () => local.trend(), () => local.upcoming('2024-01-01', '2024-12-31')]) scribble(await run());
  await pair.sameState('sau khi đọc');
  // Kết quả của thao tác ghi cũng vậy.
  for (const run of [(a) => a.createTransaction(tx()), (a) => a.updateTransaction(1, tx()), (a) => a.updateCategory(cat.id, label), (a) => a.orderCategories('income', [13, 12, 11, 10]), (a) => a.updateWallet(2, wallet()), (a) => a.createWallet(wallet({ name: 'M' })),
    (a) => a.orderWallets([3, 1, 2]), (a) => a.setBudget(FOOD, { monthly_limit: 8 }), (a) => a.setBudgetTotal({ monthly_limit: 9 }), (a) => a.updateRecurring(1, rule({ mode: 'confirm' })), (a) => a.restoreTransaction(4)]) {
    pair.tick(1000);
    scribble(await run(local));
    await run(pair.http);
    await pair.sameState('sau khi ghi');
  }
});

test('kỳ sắp tới', async (t) => {
  const { same, ok, bad } = await startPair(t);
  await ok('ví 2', (a) => a.createWallet(wallet()));
  await ok('giới hạn số kỳ', (a) => a.createRecurring(rule({ max_count: 4 })));
  await ok('chuyển khoản hằng tuần', (a) => a.createRecurring(rule({ type: 'transfer', category_id: null, to_wallet_id: 2, freq: 'weekly', start_date: '2024-03-24' })));
  await ok('tạm dừng', (a) => a.createRecurring(rule({ active: false })));
  await ok('chạy', (a) => a.runRecurring('2024-02-29'));
  for (const range of [['2024-01-01', '2024-12-31'], ['2024-04-30', '2024-06-30'], ['2024-03-31', '2024-03-31'], ['1900-01-01', '1900-01-02'], ['2100-01-01', '2100-12-31']]) {
    await ok(`khoảng ${range}`, (a) => a.upcoming(...range));
  }
  await bad('thiếu cả hai', ['from', 'to'], (a) => a.upcoming());
  await bad('thiếu to', ['to'], (a) => a.upcoming('2024-01-01'));
  await bad('ngược', ['to'], (a) => a.upcoming('2024-02-02', '2024-02-01'));
  await bad('sai dạng', ['from'], (a) => a.upcoming('x', '2024-02-01'));
  await bad('367 ngày', ['to'], (a) => a.upcoming('2024-01-01', '2025-01-01'));
  for (let i = 0; i < 2; i++) await ok('hằng ngày', (a) => a.createRecurring(rule({ freq: 'daily', start_date: '2024-01-01' })));
  assert.equal((await same('cắt còn 500', (a) => a.upcoming('2024-01-01', '2024-12-31'))).length, 500);
});

test('CSV', async (t) => {
  const { same, ok, bad } = await startPair(t);
  await ok('ví', (a) => a.createWallet(wallet({ name: '=Ví, "lạ"' })));
  for (const x of [tx({ note: 'a, "b"\nc' }), tx({ note: "'=x" }), tx({ note: "''-y" }), tx({ note: '=1+1', date: '2026-02-28' }), tx({ type: 'income', category_id: SALARY }),
    transfer(1, 2), adjust(-5, { wallet_id: 2, note: '-ghi chú' }), tx({ note: 'rác' })]) await ok('tạo', (a) => a.createTransaction(x));
  await ok('vào thùng rác', (a) => a.deleteTransaction(8));
  await ok('quy tắc chờ', (a) => a.createRecurring(rule({ mode: 'confirm' })));
  await ok('chạy', (a) => a.runRecurring('2024-01-31'));
  const csv = await ok('xuất', (a) => a.exportCsv());
  assert.match(csv, /^\ufeffdate,type,category,amount,note,wallet,to_wallet\r\n/);
  assert.match(csv, /,adjustment,,-5,'-ghi chú,"'=Ví, ""lạ""",\r\n/);
  assert.equal(csv.split('\r\n').length, 7 + 2);
  await ok('theo ngày', (a) => a.exportCsv('2026-03-01', '2026-03-05'));
  await ok('ngày trống', (a) => a.exportCsv('', ''));
  await bad('khoảng ngược', ['to'], (a) => a.exportCsv('2026-03-04', '2026-03-01'));
  await bad('ngày sai', ['from', 'to'], (a) => a.exportCsv('x', 'y'));
  assert.deepEqual(await ok('nhập lại', (a) => a.importCsv(csv)), { imported: 7, skipped: 0, errors: [] });

  await ok('đổi ví mặc định', (a) => a.orderWallets([2, 1]));
  await ok('ví lưu trữ vẫn khớp tên', (a) => a.updateWallet(1, wallet({ name: 'Tiền mặt', archived: true })));
  const HEAD = 'date,type,category,amount,note,wallet,to_wallet\n';
  const odd = [
    undefined, null, 5, '', '   ', 'a,b\n1,2', '"hở,date', 'date,type,category\n2026-01-01,expense,x', 'date,type,category,amount\n2026-01-01,expense,Trà sữa,30000',
    '\ufeffNOTE,Amount,category,TYPE,date\r\nx,5,Khác,expense,2026-01-02\r\n\r\ny,0,Khác,expense,2026-01-02\r\n',
    'date,type,category,amount,note\n2026-01-01,expense,,5,\n2026-01-01,expense,Khác,1.5,\nx,y,Khác,5,\n2026-01-01,expense,Khác,5,a,b\n2026-01-01,expense,Khác,5,"a\nb"\n2026-01-01,expense,Khác,bad,\n',
    'date,type,category,amount,note\n2026-01-01,expense,Khác,5,"hở\n2026-01-01,expense,Khác,6,ok\n2026-01-01,expense,Khác,7,"a"b\n',
    "date,type,category,amount,note\n2026-01-01,expense,'=Tên lạ,5,'+84\n2026-01-01,expense,Khác,5,'thường\n",
    `${HEAD}${[
      '2024-01-01,transfer,,5,,Tiền mặt,', '2024-01-01,transfer,,5,,,"\'=Ví, ""lạ"""', '2024-01-01,transfer,Khác,5,,A1,B1', '2024-01-01,transfer,,-5,,A1,B1', '2024-01-01,adjustment,,0,,A1,',
      '2024-01-01,adjustment,,-0,,A1,', '2024-01-01,adjustment,,5,,A1,B1', '2024-01-01,adjustment,Khác,5,,A1,', '2024-01-01,expense,Lạ,-5,,A1,', '2024-01-01,expense,Lạ,5,,A1,B1',
      `2024-01-01,expense,Lạ,5,,${'x'.repeat(51)},`, `2024-01-01,expense,${'x'.repeat(51)},5,,,`, `2024-01-01,transfer,,5,,,${'x'.repeat(51)}`, `2024-01-01,expense,Lạ,5,${'x'.repeat(501)},,`,
      '2024-01-01,expense,Lạ,9999999999999,,,', '2024-01-01,transfer,,5,,Heo đất,Két', '2024-01-01,adjustment,,-7,,Két,', '2024-01-01,income,Lạ,7,,Tiền mặt,', '2024-01-01,expense,Lạ, 7 ,, Két ,',
    ].join('\n')}`,
  ];
  for (const c of odd) await same(`nhập ${JSON.stringify(c)?.slice(0, 50)}`, (a) => a.importCsv(c));
  await same('ví sau khi nhập', (a) => a.wallets());
  await same('danh mục sau khi nhập', (a) => a.categories());
});

/** Sổ có đủ mọi thứ: hai ví, chuyển khoản, điều chỉnh, thùng rác, khoản chờ, quy tắc đã bỏ qua kỳ, hạn mức. */
async function fill({ ok }) {
  await ok('ví', (a) => a.createWallet(wallet({ initial_balance: -70, include_in_total: false })));
  await ok('chi', (a) => a.createTransaction(tx({ note: 'a, "b"' })));
  await ok('chuyển', (a) => a.createTransaction(transfer(1, 2)));
  await ok('điều chỉnh', (a) => a.createTransaction(adjust(-9)));
  await ok('rác', (a) => a.createTransaction(tx({ note: 'rác' })));
  await ok('xoá', (a) => a.deleteTransaction(4));
  await ok('quy tắc', (a) => a.createRecurring(rule({ mode: 'confirm', max_count: 9 })));
  await ok('quy tắc tạm dừng', (a) => a.createRecurring(rule({ type: 'transfer', category_id: null, to_wallet_id: 2, active: false })));
  await ok('bỏ qua kỳ cũ', (a) => a.updateRecurring(2, rule({ type: 'transfer', category_id: null, to_wallet_id: 2, active: true, resume_from: '2024-06-01' })));
  await ok('chạy', (a) => a.runRecurring('2024-02-29'));
  await ok('nhập sao kê', (a) => a.importTransactions([item('sk-1'), item('sk-2'), item('🍜'), item('\uffee')]));
  await ok('xoá khoản sao kê', (a) => a.bulkTransactions({ ids: [7, 8], action: 'delete' }));
  await ok('xoá hẳn, khoá vẫn nhớ', (a) => a.purgeTransaction(8));
  await ok('ẩn danh mục', (a) => a.updateCategory(9, { name: 'Khác', color: '#112233', icon: '🎁', hidden: true }));
  await ok('hạn mức', (a) => a.setBudget(FOOD, { monthly_limit: 5 }));
  await ok('hạn mức tổng', (a) => a.setBudgetTotal({ monthly_limit: 77 }));
}

test('sao lưu bản 2: khôi phục chéo giữa hai chế độ theo cả hai chiều giữ nguyên từng trường', async (t) => {
  const pair = await startPair(t);
  await fill(pair);
  const [fromLocal, fromServer] = await pair.states();
  assert.deepEqual(Object.keys(fromLocal), ['version', 'exported_at', 'wallets', 'categories', 'transactions', 'budgets', 'budget_total', 'recurring', 'import_keys']);
  for (const key of ['wallets', 'categories', 'transactions', 'recurring']) assert.deepEqual(Object.keys(fromLocal[key][0]), Object.keys(fromServer[key][0]), key);
  const balances = await pair.ok('số dư', (a) => a.wallets());
  for (const file of [fromLocal, fromServer]) {
    assert.deepEqual(await pair.restore('xoá sạch bằng bản 1 rỗng', { version: 1, categories: [], transactions: [], budgets: [] }),
      { wallets: 1, categories: 0, transactions: 0, budgets: 0, recurring: 0 });
    assert.deepEqual(await pair.restore('khôi phục', file), { wallets: 2, categories: 13, transactions: 9, budgets: 1, recurring: 2 });
    for (const state of await pair.states()) assert.deepEqual({ ...state, exported_at: '' }, { ...file, exported_at: '' }); // gồm cả uid
    assert.deepEqual(await pair.ok('số dư', (a) => a.wallets()), balances);
  }
  assert.deepEqual(await pair.ok('không sinh lại', (a) => a.runRecurring('2024-02-29')), { created: 0, pending: 2 });
  assert.deepEqual(await pair.ok('khoá đi theo file', (a) => a.checkImport(['sk-1', 'sk-2', '🍜', 'lạ'])), { existing: ['sk-1', 'sk-2', '🍜'], deleted: ['sk-1', 'sk-2'] });
  await pair.ok('mã mới tiếp nối', (a) => a.createTransaction(tx()));
});

test('sao lưu bản 2 hỏng: cùng khoá lỗi, dữ liệu giữ nguyên', async (t) => {
  const pair = await startPair(t);
  await fill(pair);
  const [good] = await pair.states();
  const broken = async (label, change, ...fields) => {
    const copy = structuredClone(good);
    change(copy);
    await pair.bad(label, fields, (a) => a.restore(JSON.stringify(copy)));
  };
  const at = good.transactions.findIndex((x) => x.pending);
  for (const text of ['{', '[]', 'null', '5', '']) await pair.bad(`file ${text}`, [], (a) => a.restore(text));
  for (const v of [undefined, 0, 3, '2']) await broken(`version ${v}`, (b) => { b.version = v; }, 'version');
  await broken('thiếu danh sách', (b) => { delete b.wallets; b.recurring = {}; b.budgets = null; }, 'wallets', 'recurring', 'budgets');
  for (const v of [null, {}, 'x']) await broken('import_keys không phải danh sách', (b) => { b.import_keys = v; delete b.wallets; }, 'import_keys', 'wallets');
  await broken('import_keys có phần tử lạ', (b) => { b.import_keys = [null, b.import_keys[0], b.import_keys[0]]; }, 'import_keys[0]', 'import_keys[2].key');
  await broken('thiếu hạn mức tổng', (b) => { delete b.budget_total; }, 'budget_total');
  await broken('hạn mức tổng 0', (b) => { b.budget_total = 0; }, 'budget_total');
  await broken('không còn ví hoạt động', (b) => { for (const w of b.wallets) w.archived = true; }, 'wallets');
  await broken('phần tử lạ', (b) => { b.transactions[1] = 5; b.budgets[0] = null; }, 'transactions[1]', 'budgets[0]');
  const edits = {
    wallets: { id: [0, 1.5, 1e15, null], name: ['', 'x'.repeat(51), 'Ngân hàng'], uid: ['x', good.wallets[1].uid, good.wallets[1].uid.toUpperCase()], initial_balance: ['x', null], sort_order: [-1, 1.5],
      type: ['x'], icon: ['ab'], color: ['x'], archived: ['x'], include_in_total: [null], updated_at: ['x', '2024-01-01', '2024-13-01T00:00:00Z'] },
    categories: { id: [2], name: ['Đi lại'], type: ['x'], sort_order: [-1], uid: ['x'], updated_at: [null], hidden: ['x', null], icon: [5], color: ['#12'] },
    transactions: { id: [2], uid: [good.transactions[1].uid], date: ['x'], type: ['x', 'income', 'transfer'], amount: [-1, 'x'], category_id: [null, 99], wallet_id: [null, 99], to_wallet_id: [2, 1], note: [5],
      pending: ['x'], recurring_id: [99], occurrence_date: ['2024-02-31'], created_at: ['hôm qua'], updated_at: [5], deleted_at: ['x'], import_key: [5, 'x'.repeat(301)] },
    recurring: { id: [2], uid: ['x'], type: ['adjustment'], amount: [0], category_id: [null], wallet_id: [9], to_wallet_id: [2], note: [{}], freq: ['x'], interval: [0], start_date: ['x'], end_date: ['2020-01-01'],
      max_count: [0], mode: ['x'], active: [null], last_generated: ['x', null], generated_count: [-1, 'x'], updated_at: ['x'] },
    import_keys: { key: ['', ' ', 5, 'x'.repeat(301), good.import_keys[1].key], created_at: ['x', null] },
    budgets: { category_id: [99, SALARY, 'x'], monthly_limit: [0, null] },
  };
  for (const [table, fields] of Object.entries(edits)) {
    for (const [field, values] of Object.entries(fields)) {
      // Riêng import_key được phép thiếu: file bản 2 cũ chưa có.
      for (const value of field === 'import_key' ? values : [undefined, ...values]) {
        const copy = structuredClone(good);
        copy[table][0][field] = value;
        const got = await pair.same(`${table}.${field} = ${value}`, (a) => a.restore(JSON.stringify(copy)));
        assert.equal(got.code, 'VALIDATION', `${table}.${field} = ${value}`);
      }
    }
  }
  await broken('khoản chờ', (b) => { b.transactions[at].pending = 'x'; b.transactions[at].recurring_id = 99; }, `transactions[${at}].pending`, `transactions[${at}].recurring_id`);
  // Chỉ báo 20 lỗi đầu, và phải là cùng 20 lỗi, cùng thứ tự.
  const wreck = structuredClone(good);
  for (const key of ['wallets', 'categories', 'recurring', 'transactions']) wreck[key] = wreck[key].map((x, i) => (i % 2 ? {} : { ...x, uid: 'x', name: '' }));
  assert.equal((await pair.same('nhiều lỗi', (a) => a.restore(JSON.stringify(wreck)))).fields.length, 20);
});

test('file bản 2 cũ hoặc bị sửa tay: khoá được suy ra từ giao dịch', async (t) => {
  const pair = await startPair(t);
  await fill(pair);
  const [good] = await pair.states();
  const { import_keys, ...older } = good;
  for (const file of [older, { ...older, import_keys: [] }, { ...older, import_keys: [{ key: ' sk-1 ', created_at: '2020-01-01T00:00:00Z' }] }]) {
    await pair.restore('khôi phục', file);
    assert.deepEqual((await pair.states())[0].import_keys.map((k) => k.key), ['sk-1', '\uffee', '🍜']); // sk-2 đã bị xoá hẳn trước khi sao lưu
  }
  await pair.restore('chưa có import_key', { ...older, transactions: older.transactions.map((x) => omit(x, 'import_key')) });
  assert.deepEqual((await pair.states())[0].import_keys, []);
  await pair.restore('trở lại', good);
  await pair.restore('bản 1 xoá sạch khoá', { version: 1, categories: [], transactions: [], budgets: [] });
  assert.deepEqual((await pair.states())[0].import_keys, []);
});

test('nhập từ sao kê: bỏ khoản trùng, khoá sống lâu hơn giao dịch, force', async (t) => {
  const { same, ok, bad, missing, clash } = await startPair(t);
  const send = (items, options) => (a) => a.importTransactions(items, options);
  const check = (...keys) => (a) => a.checkImport(keys);
  await ok('ví 2', (a) => a.createWallet(wallet()));
  assert.deepEqual(counts(await ok('kỳ đầu', send([item('a'), item('b'), item(' a ', { amount: 9 }), item('A'), item('a#2', { wallet_id: 2, pending: true, recurring_id: 5, id: 99 })]))), { imported: 4, skipped: 1 });
  assert.deepEqual(counts(await ok('kỳ chồng', send([item('b'), item('c', { note: ' mới ' }), transfer(1, 2, { import_key: 'd' }), adjust(-5, { import_key: 'e' })]))), { imported: 3, skipped: 1 });
  assert.deepEqual(await ok('tra khoá', check('z', 'c', ' a ', 'y', 'c')), { existing: ['c', ' a ', 'c'], deleted: [] });
  await ok('danh sách', (a) => a.transactions());

  await ok('xoá mềm a, b', (a) => a.bulkTransactions({ ids: [1, 2], action: 'delete' }));
  await ok('xoá hẳn b', (a) => a.purgeTransaction(2));
  await ok('xoá khoản của ví 2', (a) => a.bulkTransactions({ ids: [4, 6], action: 'delete' }));
  await ok('xoá ví 2', (a) => a.deleteWallet(2));
  assert.deepEqual(await ok('tra khoá đã xoá', check('a', 'b', 'c', 'a#2', 'd')), { existing: ['a', 'b', 'c', 'a#2', 'd'], deleted: ['a', 'b', 'a#2', 'd'] });
  assert.deepEqual(counts(await ok('không sống dậy', send([item('a'), item('b'), item('a#2')]))), { imported: 0, skipped: 3 });
  assert.deepEqual(counts(await ok('force false', send([item('a')], { force: 0 }))), { imported: 0, skipped: 1 });
  assert.deepEqual(counts(await ok('force', send([item('a'), item('b'), item('b'), item('c'), item('moi')], { force: true }))), { imported: 3, skipped: 2 });
  assert.deepEqual(counts(await ok('force lần nữa', send([item('a'), item('b'), item('moi')], { force: 1 }))), { imported: 0, skipped: 3 });

  await clash('khôi phục bản cũ khi bản nhập lại còn sống', (a) => a.restoreTransaction(1));
  await missing('404 xét trước 409', (a) => a.restoreTransaction(5));
  const again = (await ok('tìm bản mới', (a) => a.transactions({ limit: 500 }))).items.find((x) => x.import_key === 'a').id;
  await ok('xoá bản mới', (a) => a.deleteTransaction(again));
  assert.equal((await ok('khôi phục bản cũ', (a) => a.restoreTransaction(1))).import_key, 'a');
  await clash('đến lượt bản mới bị chặn', (a) => a.restoreTransaction(again));
  await ok('dọn thùng rác', (a) => a.emptyTrash());
  await ok('khoá vẫn nhớ', check('a', 'b', 'd'));

  await ok('quy tắc chờ', (a) => a.createRecurring(rule({ mode: 'confirm', end_date: '2024-01-31' })));
  await ok('chạy', (a) => a.runRecurring('2024-01-31'));
  const [{ id }] = await ok('khoản chờ', (a) => a.pendingTransactions());
  await ok('gắn khoá cho khoản chờ', (a) => a.updateTransaction(id, item('cho')));
  assert.deepEqual(await ok('khoản chờ tính là đang có', check('cho')), { existing: ['cho'], deleted: [] });
  assert.deepEqual(counts(await ok('force không nhập trùng khoản chờ', send([item('cho')], { force: true }))), { imported: 0, skipped: 1 });
  await ok('tạo khoản cùng khoá rồi xoá', (a) => a.createTransaction(item('cho')));
  const twin = (await ok('tìm', (a) => a.transactions({ limit: 1, from: '2026-03-05' }))).items[0].id;
  await ok('xoá', (a) => a.deleteTransaction(twin));
  await clash('khoản chờ cũng chặn khôi phục', (a) => a.restoreTransaction(twin));

  for (const [keys, label] of [[undefined], [[]], ['a'], [['']], [[' ']], [[5]], [[null]], [['x'.repeat(301)]], [Array(100_001).fill('a'), '100001']]) await bad(`keys ${label ?? JSON.stringify(keys)}`, ['keys'], (a) => a.checkImport(keys));
  for (const items of [undefined, null, [], 'x', Array(100_001).fill(item('a'))]) await bad('items', ['items'], send(items));
  for (const force of ['true', null, 2]) await bad('force', ['force'], send([item('x')], { force }));
  await bad('gom force và items', ['force', 'items'], send(undefined, { force: 'x' }));
  await bad('từng item', ['items[1].amount', 'items[1].date', 'items[2].import_key', 'items[3].import_key', 'items[4]', 'items[5].import_key', 'items[6].import_key', 'items[7].category_id', 'items[7].to_wallet_id'],
    send([item('m'), item('n', { amount: -1, date: 'x' }), item(''), item(undefined), null, item(5), item('x'.repeat(301)), item('o', { type: 'transfer' })]));
  await bad('item trùng khoá vẫn phải hợp lệ', ['items[1].category_id'], send([item('p'), item('p', { category_id: NONE })]));
  assert.equal((await same('chỉ báo 20 lỗi đầu', send(Array(30).fill({})))).fields.length, 20);
  await ok('lô hỏng không ghi khoá', check('m', 'p'));
});

test('lô lớn: đi qua mọi nhóm nhỏ bên trong, mã nối tiếp, rồi hoàn tác', async (t) => {
  const { ok, bad } = await startPair(t);
  const many = Array.from({ length: 12_345 }, (_, i) => item(`k${i % 12_000}`, { amount: i + 1 }));
  const { ids, ...rest } = await ok('nhập', (a) => a.importTransactions(many));
  assert.deepEqual([rest, ids.length, ids[0], ids.at(-1)], [{ imported: 12_000, skipped: 345 }, 12_000, 1, 12_000]);
  await bad('một dòng sai ở cuối', ['items[12344].amount'], (a) => a.importTransactions([...many.slice(0, -1), item('z', { amount: 0 })], { force: true }));
  assert.deepEqual(await ok('hoàn tác', (a) => a.bulkTransactions({ ids, action: 'delete', skip_missing: true })), { affected: 12_000 });
  assert.equal((await ok('nhập lại', (a) => a.importTransactions(many.slice(0, 3000), { force: true }))).ids[0], 12_001);
  await ok('khoản kế tiếp', (a) => a.createTransaction(tx()));
});

test('import_key khi tạo và sửa từng giao dịch', async (t) => {
  const { ok, bad } = await startPair(t);
  const long = 'x'.repeat(300);
  await ok('trống', (a) => a.createTransaction(item('  ')));
  assert.equal((await ok('dài đúng 300', (a) => a.createTransaction(item(` ${long} `)))).import_key, long);
  await ok('trùng khoá vẫn ghi được', (a) => a.createTransaction(item(long)));
  assert.equal((await ok('không gửi thì giữ', (a) => a.updateTransaction(2, tx()))).import_key, long);
  assert.equal((await ok('đổi khoá', (a) => a.updateTransaction(2, item('moi')))).import_key, 'moi');
  assert.equal((await ok('bỏ khoá', (a) => a.updateTransaction(2, item(null)))).import_key, null);
  await ok('khoá cũ vẫn nhớ', (a) => a.checkImport([long, 'moi']));
  for (const v of [5, 'x'.repeat(301), {}]) {
    await bad('tạo', ['import_key'], (a) => a.createTransaction(item(v)));
    await bad('sửa', ['import_key'], (a) => a.updateTransaction(2, item(v)));
  }
  await ok('hai khoản không khoá không chặn nhau', (a) => a.deleteTransaction(1));
  await ok('khôi phục', (a) => a.restoreTransaction(1));
});

test('sao lưu bản 1: vào ví mặc định, sinh uid, xoá sạch phần chỉ có ở bản 2', async (t) => {
  const pair = await startPair(t);
  await fill(pair);
  const v1 = {
    version: 1, exported_at: '2024-01-01T00:00:00.000Z',
    categories: [
      { id: 4, name: 'Nhà', type: 'expense', color: '#112233', icon: '🏠' }, { id: 6, name: 'Ăn', type: 'expense', color: '#112233', icon: '🍜' },
      { id: 8, name: 'Lương', type: 'income', color: '#112233', icon: '💰' },
    ],
    transactions: [
      { id: 3, date: '2024-01-01', type: 'expense', amount: 40, category_id: 4, note: 'a', created_at: '2024-01-01T01:00:00.000Z' },
      { id: 20, date: '2024-01-02', type: 'income', amount: 1000, category_id: 8, note: '', created_at: '2024-01-02T08:00:00+07:00', wallet_id: 7, deleted_at: 'x' },
    ],
    budgets: [{ category_id: 4, monthly_limit: 9 }],
  };
  assert.deepEqual(await pair.restore('khôi phục', v1), { wallets: 1, categories: 3, transactions: 2, budgets: 1, recurring: 0 });
  assert.deepEqual((await pair.ok('ví', (a) => a.wallets())).map((w) => [w.id, w.name, w.balance]), [[1, 'Tiền mặt', 960]]);
  assert.deepEqual((await pair.ok('hiện theo tên', (a) => a.categories())).map((c) => c.id), [6, 4, 8]);
  assert.equal((await pair.ok('hạn mức tổng mất', (a) => a.budgetTotal())).monthly_limit, null);
  const [x] = v1.transactions;
  for (const change of [
    { transactions: [{ ...x, type: 'transfer' }] }, { transactions: [{ ...x, amount: 'x', created_at: 'hôm qua' }] }, { transactions: [x, x] }, { transactions: [null] }, { categories: [] },
    { categories: [...v1.categories, { ...v1.categories[0], id: 500 }] }, { budgets: [{ category_id: 8, monthly_limit: 5 }] }, { budgets: null },
  ]) assert.equal((await pair.same(JSON.stringify(change).slice(0, 60), (a) => a.restore(JSON.stringify({ ...v1, ...change })))).code, 'VALIDATION');
  assert.equal((await pair.ok('mã mới', (a) => a.createTransaction(tx({ category_id: 4 })))).id, 21);
  assert.equal((await pair.ok('mã ví mới lớn hơn mã từng có', (a) => a.createWallet(wallet()))).id, 3);
});

test('thời điểm xoá có múi giờ khác được quy về UTC', async (t) => {
  const pair = await startPair(t);
  await pair.ok('tạo', (a) => a.createTransaction(tx()));
  await pair.ok('xoá', (a) => a.deleteTransaction(1));
  const [file] = await pair.states();
  file.transactions[0].deleted_at = '2099-01-01T07:00:00+07:00';
  await pair.restore('khôi phục', file);
  assert.equal((await pair.ok('thùng rác', (a) => a.trash())).items[0].deleted_at, '2099-01-01T00:00:00.000Z');
});

// Chuỗi thao tác ngẫu nhiên, đúng lẫn sai, để bắt những tổ hợp chưa ai nghĩ tới. Chạy lâu hơn: SEEDS=50 node --test test-frontend/parity.test.mjs
const SEEDS = Number(process.env.SEEDS ?? 3);
for (let s = 1; s <= SEEDS; s++) {
  test(`chuỗi thao tác ngẫu nhiên #${s}`, async (t) => {
    const { same, restore, states, tick } = await startPair(t);
    let seed = s * 7919;
    const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const pick = (list) => list[random(list.length)];
    const maybe = (key, list, odds = 3) => (random(odds) ? {} : { [key]: pick(list) });
    const id = () => 1 + random(9);
    const date = () => `202${3 + random(3)}-${pick(['01', '02', '03', '06', '12'])}-${pick(['01', '15', '28', '29', '30', '31'])}`;
    const entry = () => (random(3) ? pick([
      () => tx({ date: date(), category_id: pick([1, 2, 3]) }), () => tx({ date: date(), type: 'income', category_id: pick([10, 11]) }),
      () => transfer(1, 2, { date: date() }), () => adjust(pick([-7, 7]), { date: date() }),
    ])() : wild());
    const wild = () => ({
      date: date(), type: pick(['income', 'expense', 'expense', 'transfer', 'adjustment']), amount: pick([5, 70, 1000, -40, 999999]),
      ...maybe('category_id', [1, 2, 3, 10, 11, null, 14], 1), ...maybe('wallet_id', [1, 2, 3, null], 2), ...maybe('to_wallet_id', [1, 2, 3, null], 2), ...maybe('note', ['cà phê', ' =1 ', null]),
    });
    const plan = () => ({
      ...omit(entry(), 'date'), freq: pick(['daily', 'weekly', 'monthly', 'monthly', 'yearly']), interval: pick([1, 1, 2, 5, 40]), start_date: date(), mode: pick(['auto', 'confirm']),
      ...maybe('end_date', [date(), null]), ...maybe('max_count', [1, 4, 30, null]), ...maybe('active', [true, false], 2), ...maybe('resume_from', [date()], 6),
    });
    const label = () => ({ name: pick(['A', 'B', 'C', 'D', 'Khác', 'Tiền mặt']), color: '#123456', icon: '🏦' });
    const purse = () => ({ ...label(), type: pick(['cash', 'bank', 'x']), ...maybe('initial_balance', [0, -50, 900]), ...maybe('archived', [true, false]), ...maybe('include_in_total', [true, false]) });
    const actions = [
      ...Array(4).fill(() => { const b = entry(); return (a) => a.createTransaction(b); }),
      () => { const b = rule({ start_date: date(), mode: pick(['auto', 'confirm']), freq: pick(['daily', 'weekly', 'monthly', 'yearly']), interval: pick([1, 3, 20]) }); return (a) => a.createRecurring(b); },
      () => { const n = random(1e6); return (a) => a.createWallet(wallet({ name: `Ví ${n}` })); },
      () => { const [i, b] = [id(), entry()]; return (a) => a.updateTransaction(i, b); },
      () => { const i = id(); return (a) => a.deleteTransaction(i); }, () => { const i = id(); return (a) => a.restoreTransaction(i); }, () => { const i = id(); return (a) => a.purgeTransaction(i); },
      () => { const b = { ids: [id(), id()], action: pick(['delete', 'set_category', 'set_wallet']), category_id: pick([1, 2, 10]), wallet_id: pick([1, 2, 3]) }; return (a) => a.bulkTransactions(b); },
      () => { const [i, b] = [id(), { ...maybe('amount', [5, -5]), ...maybe('date', [date()]) }]; return (a) => a.confirmTransaction(i, b); },
      () => { const [b, force] = [[1, 2, 3].map(() => ({ ...entry(), import_key: pick(['k1', 'k2', 'k3', 'k4', '🍜']) })), pick([undefined, true, true])]; return (a) => a.importTransactions(b, { force }); },
      () => { const b = { ...entry(), import_key: pick(['k1', 'k2', null]) }; return (a) => a.createTransaction(b); },
      () => { const b = purse(); return (a) => a.createWallet(b); }, () => { const [i, b] = [1 + random(4), purse()]; return (a) => a.updateWallet(i, b); }, () => { const i = 1 + random(4); return (a) => a.deleteWallet(i); },
      () => { const b = { ...label(), type: pick(['income', 'expense']) }; return (a) => a.createCategory(b); }, () => { const [i, b] = [id(), { ...label(), ...maybe('hidden', [true, false]) }]; return (a) => a.updateCategory(i, b); },
      () => { const i = 1 + random(16); return (a) => a.deleteCategory(i); }, () => { const [i, j] = [id(), id()]; return (a) => a.mergeCategory(i, j); },
      () => { const b = plan(); return (a) => a.createRecurring(b); }, () => { const [i, b] = [1 + random(5), plan()]; return (a) => a.updateRecurring(i, b); }, () => { const i = 1 + random(5); return (a) => a.deleteRecurring(i); },
      () => { const d = date(); return (a) => a.runRecurring(d); }, () => { const [i, v] = [id(), pick([5, 100, 0])]; return (a) => a.setBudget(i, { monthly_limit: v }); }, () => { const v = pick([5, 100, 0]); return (a) => a.setBudgetTotal({ monthly_limit: v }); },
    ];
    const reads = [(a) => a.wallets(), (a) => a.categories(), (a) => a.recurring(), (a) => a.pendingTransactions(), (a) => a.transactions({ wallet_id: 1, limit: 500 }), (a) => a.budgets('2024-02'), (a) => a.budgetTotal('2024-02'),
      (a) => a.summary('2024-02'), (a) => a.trend(36, '2025-12', undefined, 1), (a) => a.upcoming('2024-02-01', '2025-01-31'), (a) => a.exportCsv(), (a) => a.trash(), (a) => a.checkImport(['k1', 'k2', 'k3', 'k4', '🍜'])];
    let accepted = 0;
    for (let i = 0; i < 220; i++) {
      const got = await same(`#${s} bước ${i}`, pick(actions)());
      if (!got?.code) accepted++;
      if (i % 10 === 0) for (const r of reads) await same(`#${s} đọc sau bước ${i}`, r);
      if (i % 60 === 59) await restore(`#${s} khôi phục chéo`, (await states())[random(2)]);
      if (i % 50 === 49) tick(11 * 864e5);
    }
    assert.ok(accepted > 60, `chỉ ${accepted} thao tác được nhận`);
  });
}
