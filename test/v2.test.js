import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { expectError, startApi, UUID } from './helpers.js';

let api;
let db;
let ok;
let call;
beforeEach(async () => {
  api = await startApi();
  ({ db, ok, call } = api);
});
afterEach(() => api.stop());

const FOOD = 1; // Ăn uống
const MOVE = 2; // Đi lại
const SALARY = 10; // Lương
const NONE = 9999;

const bad = (method, path, body, ...fields) => expectError(call(method, path, body), 400, 'VALIDATION', ...fields);
const missing = (method, path, body) => expectError(call(method, path, body), 404, 'NOT_FOUND');
const clash = (method, path, body) => expectError(call(method, path, body), 409, 'CONFLICT');

const walletBody = (extra) => ({ name: 'Ngân hàng', type: 'bank', icon: '🏦', color: '#0EA5E9', ...extra });
const addWallet = (extra) => ok('POST', '/api/wallets', walletBody(extra), 201);
const addTx = (extra) => ok('POST', '/api/transactions', { date: '2024-05-01', type: 'expense', amount: 100, category_id: FOOD, ...extra }, 201);
const addTransfer = (from, to, amount = 100, extra) =>
  addTx({ type: 'transfer', category_id: null, wallet_id: from, to_wallet_id: to, amount, ...extra });
const ruleBody = (extra) => ({
  type: 'expense', amount: 500, category_id: FOOD, note: 'thuê nhà', freq: 'monthly', interval: 1,
  start_date: '2024-01-31', mode: 'auto', ...extra,
});
const addRule = (extra) => ok('POST', '/api/recurring', ruleBody(extra), 201);
const run = (today) => ok('POST', '/api/recurring/run', { today });
const balances = async () => Object.fromEntries((await ok('GET', '/api/wallets')).map((w) => [w.id, w.balance]));
const listed = async (query = '') => (await ok('GET', `/api/transactions?${query}`)).items.map((t) => t.id);
const snapshot = async () => {
  const { exported_at, ...rest } = await ok('GET', '/api/backup');
  return rest;
};
const unchanged = async (fn) => {
  const before = await snapshot();
  await fn();
  assert.deepEqual(await snapshot(), before);
};

describe('ví', () => {
  it('tạo, sửa, xoá; trường tuỳ chọn không gửi lên thì giữ nguyên', async () => {
    const wallet = await addWallet({ name: ' Ngân hàng ', initial_balance: -500 });
    const { uid, updated_at, ...rest } = wallet;
    assert.match(uid, UUID);
    assert.equal(new Date(updated_at).toISOString(), updated_at);
    assert.deepEqual(rest, {
      id: 2, name: 'Ngân hàng', type: 'bank', icon: '🏦', color: '#0ea5e9', initial_balance: -500, sort_order: 1,
      archived: false, include_in_total: true, balance: -500,
    });
    const hidden = await ok('PUT', '/api/wallets/2', walletBody({ include_in_total: false, archived: 1 }));
    assert.deepEqual([hidden.include_in_total, hidden.archived], [false, true]);
    const renamed = await ok('PUT', '/api/wallets/2', walletBody({ name: 'VCB' }));
    assert.deepEqual(
      [renamed.name, renamed.initial_balance, renamed.include_in_total, renamed.archived, renamed.uid, renamed.sort_order],
      ['VCB', -500, false, true, uid, 1]);
    await ok('DELETE', '/api/wallets/2', undefined, 204);
    await missing('DELETE', '/api/wallets/2');
    await missing('PUT', '/api/wallets/2', walletBody());
    assert.equal((await addWallet()).id, 3);
  });

  it('validate', async () => {
    await bad('POST', '/api/wallets', {}, 'name', 'type', 'icon', 'color');
    await bad('POST', '/api/wallets', '[]');
    for (const [field, value] of [
      ['name', ' '], ['name', 'x'.repeat(51)], ['type', 'gold'], ['icon', 'ab'], ['color', 'red'],
      ['initial_balance', 1.5], ['initial_balance', '5'], ['initial_balance', null], ['initial_balance', -1e12 - 1], ['include_in_total', 'yes'], ['include_in_total', null],
    ]) await bad('POST', '/api/wallets', walletBody({ [field]: value }), field);
    await bad('PUT', '/api/wallets/1', walletBody({ archived: 2 }), 'archived');
    assert.equal((await addWallet({ initial_balance: -1e12 })).balance, -1e12);
    await clash('POST', '/api/wallets', walletBody());
    await clash('PUT', '/api/wallets/1', walletBody());
  });

  it('số dư tính lại từ giao dịch: thu, chi, chuyển khoản, điều chỉnh; bỏ qua thùng rác và pending', async () => {
    const bank = (await addWallet({ initial_balance: 1000 })).id;
    await addTx({ type: 'income', category_id: SALARY, amount: 5000, wallet_id: bank });
    const spent = await addTx({ amount: 300 });
    const moved = await addTransfer(bank, 1, 2000);
    await addTx({ type: 'adjustment', category_id: undefined, amount: -50, wallet_id: 1 });
    await addTx({ type: 'adjustment', category_id: null, amount: 7, wallet_id: bank });
    assert.deepEqual(await balances(), { 1: 2000 - 300 - 50, 2: 1000 + 5000 - 2000 + 7 });

    await ok('PUT', `/api/transactions/${moved.id}`, { date: '2024-05-01', type: 'transfer', amount: 500, wallet_id: 1, to_wallet_id: bank });
    assert.deepEqual(await balances(), { 1: -500 - 300 - 50, 2: 1000 + 5000 + 500 + 7 });
    await ok('DELETE', `/api/transactions/${moved.id}`, undefined, 204);
    await ok('DELETE', `/api/transactions/${spent.id}`, undefined, 204);
    assert.deepEqual(await balances(), { 1: -50, 2: 6007 });
    await ok('POST', `/api/trash/${moved.id}/restore`);
    assert.deepEqual(await balances(), { 1: -550, 2: 6507 });

    await addRule({ mode: 'confirm' });
    await run('2024-01-31');
    assert.deepEqual(await balances(), { 1: -550, 2: 6507 });
  });

  it('không lưu trữ hoặc xoá ví cuối cùng còn hoạt động', async () => {
    const cash = walletBody({ name: 'Tiền mặt', archived: true });
    await clash('PUT', '/api/wallets/1', cash);
    await clash('DELETE', '/api/wallets/1');
    await addWallet();
    await ok('PUT', '/api/wallets/1', cash);
    // Ví còn lại (đang lưu trữ) không cứu được: xoá ví 2 sẽ không còn ví nào để ghi giao dịch.
    await clash('DELETE', '/api/wallets/2');
    await clash('PUT', '/api/wallets/2', walletBody({ archived: true }));
    assert.equal((await addTx()).wallet_id, 2);
    await ok('PUT', '/api/wallets/1', cash); // đã lưu trữ sẵn thì lưu lại không lỗi
    await ok('PUT', '/api/wallets/1', { ...cash, archived: false });
    assert.equal((await addTx()).wallet_id, 1);
  });

  it('sắp xếp quyết định ví mặc định', async () => {
    await addWallet();
    await addWallet({ name: 'Ví 3' });
    const order = await ok('PUT', '/api/wallets/order', { ids: [3, 1, 2] });
    assert.deepEqual(order.map((w) => [w.id, w.sort_order]), [[3, 0], [1, 1], [2, 2]]);
    assert.equal(typeof order[0].balance, 'number');
    assert.deepEqual((await ok('GET', '/api/wallets')).map((w) => w.id), [3, 1, 2]);
    assert.equal((await addTx()).wallet_id, 3);
    assert.equal((await addWallet({ name: 'Ví 4' })).sort_order, 3);
    for (const ids of [undefined, 'x', [], [3, 1, 2], [3, 1, 2, 2], [3, 1, 2, 9], [3, 1, 2, 4, 4], ['1', 2, 3, 4]]) {
      await bad('PUT', '/api/wallets/order', { ids }, 'ids');
    }
  });

  it('xoá: chặn khi còn giao dịch hoặc quy tắc; giao dịch trong thùng rác mất theo', async () => {
    await addWallet();
    const inbound = await addTransfer(1, 2);
    await clash('DELETE', '/api/wallets/2');
    await ok('DELETE', `/api/transactions/${inbound.id}`, undefined, 204);
    const rule = await addRule({ wallet_id: 2, mode: 'confirm' });
    await clash('DELETE', '/api/wallets/2');
    await run('2024-01-31');
    await ok('PUT', `/api/recurring/${rule.id}`, ruleBody({ wallet_id: 1 }));
    await clash('DELETE', '/api/wallets/2'); // còn khoản chờ xác nhận
    const [pending] = await ok('GET', '/api/transactions/pending');
    await ok('DELETE', `/api/transactions/${pending.id}`, undefined, 204);
    const kept = await addTx();
    await ok('DELETE', `/api/transactions/${kept.id}`, undefined, 204);
    await ok('DELETE', '/api/wallets/2', undefined, 204);
    assert.deepEqual((await ok('GET', '/api/trash')).items.map((t) => t.id), [kept.id]);
  });
});

describe('giao dịch theo loại', () => {
  it('bảng quy tắc', async () => {
    await addWallet();
    const base = { date: '2024-05-01', amount: 5 };
    for (const [body, ...fields] of [
      [{ type: 'transfer', to_wallet_id: 2, category_id: FOOD }, 'category_id'],
      [{ type: 'transfer' }, 'to_wallet_id'],
      [{ type: 'transfer', to_wallet_id: 1 }, 'to_wallet_id'], // trùng ví mặc định
      [{ type: 'transfer', wallet_id: 2, to_wallet_id: 2 }, 'to_wallet_id'],
      [{ type: 'transfer', to_wallet_id: NONE }, 'to_wallet_id'],
      [{ type: 'transfer', to_wallet_id: 2, amount: -5 }, 'amount'],
      [{ type: 'adjustment', amount: 0 }, 'amount'],
      [{ type: 'adjustment', amount: -1e12 - 1 }, 'amount'],
      [{ type: 'adjustment', amount: 1.5 }, 'amount'],
      [{ type: 'adjustment', category_id: FOOD }, 'category_id'],
      [{ type: 'adjustment', to_wallet_id: 2 }, 'to_wallet_id'],
      [{ type: 'expense', category_id: FOOD, to_wallet_id: 2 }, 'to_wallet_id'],
      [{ type: 'expense', category_id: FOOD, wallet_id: NONE }, 'wallet_id'],
      [{ type: 'expense', category_id: FOOD, wallet_id: '1' }, 'wallet_id'],
      [{ type: 'expense' }, 'category_id'],
      [{ type: 'x', category_id: FOOD, to_wallet_id: 2 }, 'type'],
    ]) await bad('POST', '/api/transactions', { ...base, ...body }, ...fields);
    const tx = await addTx({ wallet_id: null, to_wallet_id: null });
    assert.equal(tx.wallet_id, 1);
    assert.equal((await addTx({ type: 'adjustment', category_id: null, amount: -1e12 })).amount, -1e12);
  });

  it('PUT không gửi wallet_id thì giữ ví đang có; đổi loại được', async () => {
    await addWallet();
    const { id } = await addTx({ wallet_id: 2 });
    const body = { date: '2024-05-02', type: 'expense', amount: 9, category_id: MOVE };
    assert.equal((await ok('PUT', `/api/transactions/${id}`, body)).wallet_id, 2);
    assert.equal((await ok('PUT', `/api/transactions/${id}`, { ...body, wallet_id: 1 })).wallet_id, 1);
    const moved = await ok('PUT', `/api/transactions/${id}`, { ...body, type: 'transfer', category_id: null, to_wallet_id: 2 });
    assert.deepEqual([moved.category_id, moved.wallet_id, moved.to_wallet_id], [null, 1, 2]);
    assert.equal((await ok('PUT', `/api/transactions/${id}`, body)).to_wallet_id, null);
  });

  it('lọc theo ví và loại; chuyển khoản và điều chỉnh không vào thu/chi, ngân sách, báo cáo', async () => {
    await addWallet();
    const spend = await addTx({ amount: 100 });
    const earn = await addTx({ type: 'income', category_id: SALARY, amount: 900, wallet_id: 2 });
    const move = await addTransfer(2, 1, 400);
    const fix = await addTx({ type: 'adjustment', category_id: null, amount: -33 });
    assert.deepEqual(await listed('wallet_id=1'), [fix.id, move.id, spend.id]);
    assert.deepEqual(await listed('wallet_id=2'), [move.id, earn.id]);
    assert.deepEqual(await listed('type=transfer'), [move.id]);
    assert.deepEqual(await listed('type=adjustment'), [fix.id]);
    assert.deepEqual(await listed(`wallet_id=${NONE}`), []);
    await bad('GET', '/api/transactions?wallet_id=x&type=y', undefined, 'wallet_id', 'type');
    const { total, sum_income, sum_expense } = await ok('GET', '/api/transactions');
    assert.deepEqual([total, sum_income, sum_expense], [4, 900, 100]);

    const all = await ok('GET', '/api/reports/summary?month=2024-05');
    assert.deepEqual([all.income, all.expense, all.by_category.length], [900, 100, 2]);
    assert.deepEqual(all.by_day[0], { date: '2024-05-01', income: 900, expense: 100 });
    const cash = await ok('GET', '/api/reports/summary?month=2024-05&wallet_id=1');
    assert.deepEqual([cash.income, cash.expense, cash.balance, cash.by_category.length], [0, 100, -100, 1]);
    assert.deepEqual((await ok('GET', '/api/reports/summary?month=2024-06&wallet_id=2')).prev, { income: 900, expense: 0 });
    assert.deepEqual(await ok('GET', '/api/reports/trend?months=1&end=2024-05&wallet_id=2'), [{ month: '2024-05', income: 900, expense: 0 }]);
    assert.equal((await ok('GET', `/api/reports/summary?month=2024-05&wallet_id=${NONE}`)).expense, 0);
    await bad('GET', '/api/reports/summary?month=x&wallet_id=0', undefined, 'month', 'wallet_id');
    await bad('GET', '/api/reports/trend?months=0&end=x&wallet_id=a', undefined, 'months', 'end', 'wallet_id');
  });
});

describe('thùng rác', () => {
  it('xoá mềm rồi khôi phục: biến mất khỏi mọi nơi và trở lại y nguyên', async () => {
    const tx = await addTx();
    await ok('PUT', `/api/budgets/${FOOD}`, { monthly_limit: 1000 });
    const spent = async () => [
      (await ok('GET', '/api/budgets?month=2024-05'))[0].spent, (await ok('GET', '/api/budgets/total?month=2024-05')).spent,
      (await ok('GET', '/api/reports/summary?month=2024-05')).expense, (await ok('GET', '/api/reports/trend?months=1&end=2024-05'))[0].expense,
      (await ok('GET', '/api/transactions')).sum_expense, (await ok('GET', '/api/export.csv')).split('\r\n').length - 2,
    ];
    assert.deepEqual(await spent(), [100, 100, 100, 100, 100, 1]);
    await ok('DELETE', `/api/transactions/${tx.id}`, undefined, 204);
    assert.deepEqual(await spent(), [0, 0, 0, 0, 0, 0]);
    assert.deepEqual(await listed(), []);

    const trash = await ok('GET', '/api/trash');
    assert.equal(trash.total, 1);
    const { deleted_at, updated_at, ...rest } = trash.items[0];
    assert.equal(new Date(deleted_at).toISOString(), deleted_at);
    const { updated_at: _, ...original } = tx;
    assert.deepEqual(rest, original);

    const back = await ok('POST', `/api/trash/${tx.id}/restore`);
    assert.deepEqual({ ...back, updated_at: '' }, { ...tx, updated_at: '' });
    assert.deepEqual(await spent(), [100, 100, 100, 100, 100, 1]);
    await missing('POST', `/api/trash/${tx.id}/restore`);
  });

  it('mới xoá trước; xoá hẳn một mục, tất cả; dọn mục quá 30 ngày', async () => {
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await addTx()).id);
    for (const id of ids.slice(0, 4)) await ok('DELETE', `/api/transactions/${id}`, undefined, 204);
    const at = (id, days) => db.prepare('UPDATE transactions SET deleted_at = ? WHERE id = ?')
      .run(new Date(Date.now() - days * 86_400_000).toISOString(), id);
    at(ids[0], 1); at(ids[1], 3); at(ids[2], 30.001); at(ids[3], 29.999);
    assert.deepEqual((await ok('GET', '/api/trash')).items.map((t) => t.id), [ids[0], ids[1], ids[3]]);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n, 4);

    await missing('DELETE', `/api/trash/${ids[4]}`); // chưa xoá thì không xoá hẳn được
    await missing('POST', `/api/trash/${NONE}/restore`);
    await ok('DELETE', `/api/trash/${ids[0]}`, undefined, 204);
    await missing('DELETE', `/api/trash/${ids[0]}`);
    await ok('DELETE', '/api/trash', undefined, 204);
    await ok('DELETE', '/api/trash', undefined, 204);
    assert.deepEqual(await ok('GET', '/api/trash'), { items: [], total: 0 });
    assert.deepEqual(await listed(), [ids[4]]);
  });

  it('mục trong thùng rác không sửa, xác nhận hay thao tác hàng loạt được', async () => {
    const { id } = await addTx();
    await ok('DELETE', `/api/transactions/${id}`, undefined, 204);
    await missing('PUT', `/api/transactions/${id}`, { date: '2024-05-01', type: 'expense', amount: 1, category_id: FOOD });
    await missing('POST', `/api/transactions/${id}/confirm`);
    await bad('POST', '/api/transactions/bulk', { ids: [id], action: 'delete' }, 'ids');
  });
});

describe('thao tác hàng loạt', () => {
  const bulk = (body) => ok('POST', '/api/transactions/bulk', body);

  it('đổi danh mục, đổi ví, xoá; mã lặp chỉ tính một lần', async () => {
    await addWallet();
    const [a, b] = [(await addTx()).id, (await addTx()).id];
    assert.deepEqual(await bulk({ ids: [a, b, a], action: 'set_category', category_id: MOVE }), { affected: 2 });
    assert.deepEqual(await listed(`category_id=${MOVE}`), [b, a]);
    assert.deepEqual(await bulk({ ids: [a], action: 'set_wallet', wallet_id: 2 }), { affected: 1 });
    assert.deepEqual(await balances(), { 1: -100, 2: -100 });
    assert.deepEqual(await bulk({ ids: [a, b], action: 'delete' }), { affected: 2 });
    assert.deepEqual((await ok('GET', '/api/trash')).items.map((t) => t.id), [b, a]);
  });

  it('nguyên tử: một mục sai thì không đổi gì', async () => {
    await addWallet();
    const spend = (await addTx()).id;
    const earn = (await addTx({ type: 'income', category_id: SALARY })).id;
    const move = (await addTransfer(1, 2)).id;
    await unchanged(async () => {
      const path = '/api/transactions/bulk';
      await bad('POST', path, { ids: [spend, NONE], action: 'delete' }, 'ids');
      await bad('POST', path, { ids: [spend, earn], action: 'set_category', category_id: MOVE }, 'category_id');
      await bad('POST', path, { ids: [spend, move], action: 'set_category', category_id: MOVE }, 'category_id');
      await bad('POST', path, { ids: [spend, move], action: 'set_wallet', wallet_id: 2 }, 'wallet_id');
      await bad('POST', path, { ids: [spend], action: 'set_category', category_id: NONE }, 'category_id');
      await bad('POST', path, { ids: [spend], action: 'set_wallet' }, 'wallet_id');
      await bad('POST', path, {}, 'ids', 'action');
      for (const ids of [[], ['1'], [0], 5, Array(100_001).fill(spend)]) await bad('POST', path, { ids, action: 'delete' }, 'ids');
    });
  });

  it('khoản chờ xác nhận bị xoá hẳn, giống xoá từng khoản', async () => {
    await addRule({ mode: 'confirm' });
    await run('2024-02-29');
    const ids = (await ok('GET', '/api/transactions/pending')).map((t) => t.id);
    assert.deepEqual(await bulk({ ids, action: 'delete' }), { affected: 2 });
    assert.equal((await ok('GET', '/api/trash')).total, 0);
    assert.deepEqual(await run('2024-02-29'), { created: 0, pending: 0 });
  });
});

describe('danh mục', () => {
  const body = { name: 'Khác', color: '#112233', icon: '🎁' };

  it('ẩn, sắp xếp', async () => {
    assert.equal((await ok('PUT', '/api/categories/9', { ...body, hidden: true })).hidden, true);
    assert.equal((await ok('PUT', '/api/categories/9', body)).hidden, true); // không gửi thì giữ nguyên
    await bad('PUT', '/api/categories/9', { ...body, hidden: 'x' }, 'hidden');
    assert.equal((await ok('GET', '/api/categories')).length, 13);

    const sorted = await ok('PUT', '/api/categories/order', { type: 'income', ids: [13, 10, 12, 11] });
    assert.deepEqual(sorted.map((c) => [c.id, c.sort_order]), [[13, 0], [10, 1], [12, 2], [11, 3]]);
    assert.deepEqual((await ok('GET', '/api/categories')).slice(-4).map((c) => c.id), [13, 10, 12, 11]);
    await bad('PUT', '/api/categories/order', { ids: [] }, 'type');
    for (const ids of [undefined, [10, 11, 12], [10, 11, 12, 1], [10, 11, 12, 12]]) {
      await bad('PUT', '/api/categories/order', { type: 'income', ids }, 'ids');
    }
  });

  it('gộp: chuyển mọi giao dịch và quy tắc, bỏ hạn mức nguồn, giữ hạn mức đích', async () => {
    const live = await addTx();
    const trashed = await addTx();
    await ok('DELETE', `/api/transactions/${trashed.id}`, undefined, 204);
    const rule = await addRule({ mode: 'confirm' });
    await run('2024-01-31');
    await addTx({ category_id: MOVE });
    await ok('PUT', `/api/budgets/${FOOD}`, { monthly_limit: 5 });
    await ok('PUT', `/api/budgets/${MOVE}`, { monthly_limit: 8 });
    await unchanged(async () => {
      for (const into_id of [undefined, NONE, FOOD, SALARY, '2']) {
        await bad('POST', `/api/categories/${FOOD}/merge`, { into_id }, 'into_id');
      }
      await missing('POST', `/api/categories/${NONE}/merge`, { into_id: FOOD });
    });
    assert.deepEqual(await ok('POST', `/api/categories/${FOOD}/merge`, { into_id: MOVE }), { moved: 3 });
    await missing('PUT', `/api/categories/${FOOD}`, body);
    const after = await snapshot();
    assert.ok(after.transactions.every((t) => t.category_id === MOVE));
    assert.equal(after.recurring.find((r) => r.id === rule.id).category_id, MOVE);
    assert.deepEqual(after.budgets, [{ category_id: MOVE, monthly_limit: 8 }]);
    assert.notEqual(after.transactions.find((t) => t.id === live.id).updated_at, undefined);
  });

  it('xoá: chặn vì quy tắc định kỳ; giao dịch trong thùng rác mất theo', async () => {
    const rule = await addRule();
    await clash('DELETE', `/api/categories/${FOOD}`);
    await ok('DELETE', `/api/recurring/${rule.id}`, undefined, 204);
    const { id } = await addTx();
    await ok('DELETE', `/api/transactions/${id}`, undefined, 204);
    await ok('DELETE', `/api/categories/${FOOD}`, undefined, 204);
    assert.equal((await ok('GET', '/api/trash')).total, 0);
  });
});

it('hạn mức tổng', async () => {
  const path = '/api/budgets/total';
  await addTx({ amount: 70 });
  await addTx({ amount: 30, category_id: MOVE, date: '2024-05-31' });
  await addTx({ amount: 1, date: '2024-06-01' });
  assert.deepEqual(await ok('GET', `${path}?month=2024-05`), { monthly_limit: null, spent: 100 });
  await missing('DELETE', path);
  assert.deepEqual(await ok('PUT', path, { monthly_limit: 500 }), { monthly_limit: 500 });
  assert.deepEqual(await ok('PUT', path, { monthly_limit: 600 }), { monthly_limit: 600 });
  assert.deepEqual(await ok('GET', path), { monthly_limit: 600, spent: 0 });
  for (const monthly_limit of [0, '5', null, 1e13]) await bad('PUT', path, { monthly_limit }, 'monthly_limit');
  await bad('GET', `${path}?month=2024`, undefined, 'month');
  await ok('DELETE', path, undefined, 204);
  assert.equal((await ok('GET', path)).monthly_limit, null);
});

describe('định kỳ', () => {
  it('tạo, sửa, liệt kê', async () => {
    const rule = await addRule();
    const { uid, updated_at, ...rest } = rule;
    assert.match(uid, UUID);
    assert.ok(updated_at);
    assert.deepEqual(rest, {
      id: 1, type: 'expense', amount: 500, category_id: FOOD, wallet_id: 1, to_wallet_id: null, note: 'thuê nhà',
      freq: 'monthly', interval: 1, start_date: '2024-01-31', end_date: null, max_count: null, mode: 'auto', active: true,
      last_generated: null, generated_count: 0, next_date: '2024-01-31',
    });
    assert.deepEqual(await ok('GET', '/api/recurring'), [rule]);
    const limited = await ok('PUT', '/api/recurring/1', ruleBody({ end_date: '2024-12-31', max_count: 3, active: false, start_date: '2024-02-01' }));
    assert.deepEqual([limited.end_date, limited.max_count, limited.active, limited.start_date], ['2024-12-31', 3, false, '2024-02-01']);
    const kept = await ok('PUT', '/api/recurring/1', ruleBody());
    assert.deepEqual([kept.end_date, kept.max_count, kept.active], ['2024-12-31', 3, false]);
    const cleared = await ok('PUT', '/api/recurring/1', ruleBody({ end_date: null, max_count: null, active: true }));
    assert.deepEqual([cleared.end_date, cleared.max_count, cleared.active], [null, null, true]);
    await missing('PUT', '/api/recurring/9', ruleBody());
    await missing('DELETE', '/api/recurring/9');
  });

  it('validate', async () => {
    await addWallet();
    await bad('POST', '/api/recurring', {}, 'type', 'amount', 'category_id', 'freq', 'interval', 'start_date', 'mode');
    const { id } = await addRule();
    for (const [field, value] of [
      ['type', 'adjustment'], ['amount', 0], ['amount', -5], ['category_id', SALARY], ['category_id', null], ['wallet_id', NONE],
      ['to_wallet_id', 2], ['note', 'x'.repeat(501)], ['freq', 'hourly'], ['interval', 0], ['interval', 366], ['interval', 1.5],
      ['start_date', '2024-02-30'], ['end_date', '2024-01-30'], ['end_date', 'x'], ['max_count', 0], ['max_count', 1001],
      ['mode', 'x'], ['active', 'x'],
    ]) {
      await bad('POST', '/api/recurring', ruleBody({ [field]: value }), field);
      await bad('PUT', `/api/recurring/${id}`, ruleBody({ [field]: value }), field);
    }
    await bad('POST', '/api/recurring', ruleBody({ type: 'transfer', category_id: null }), 'to_wallet_id');
    assert.equal((await addRule({ type: 'transfer', category_id: null, to_wallet_id: 2 })).to_wallet_id, 2);
  });

  it('run sinh đủ mọi kỳ bị lỡ, đúng ngày cuối tháng, và idempotent', async () => {
    await addRule();
    assert.deepEqual(await run('2024-01-30'), { created: 0, pending: 0 });
    assert.deepEqual(await run('2024-05-30'), { created: 4, pending: 0 });
    const after = await snapshot();
    assert.deepEqual(after.transactions.map((t) => [t.date, t.occurrence_date, t.recurring_id, t.pending, t.amount, t.wallet_id]),
      ['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30'].map((d) => [d, d, 1, false, 500, 1]));
    assert.equal(new Set(after.transactions.map((t) => t.uid)).size, 4);
    for (const today of ['2024-05-30', '2024-05-30', '2024-02-01']) assert.deepEqual(await run(today), { created: 0, pending: 0 });
    assert.deepEqual(await snapshot(), after);
    assert.deepEqual(await run('2024-05-31'), { created: 1, pending: 0 });
    const [rule] = await ok('GET', '/api/recurring');
    assert.deepEqual([rule.last_generated, rule.generated_count, rule.next_date], ['2024-05-31', 5, '2024-06-30']);
    assert.deepEqual(await balances(), { 1: -2500 });
    for (const today of [undefined, '2024-02-30', 5]) await bad('POST', '/api/recurring/run', { today }, 'today');
  });

  it('kỳ đã sinh mà người dùng xoá thì không sinh lại', async () => {
    await addRule();
    await run('2024-02-29');
    for (const id of await listed()) await ok('DELETE', `/api/transactions/${id}`, undefined, 204);
    await ok('DELETE', '/api/trash', undefined, 204);
    assert.deepEqual(await run('2024-02-29'), { created: 0, pending: 0 });
  });

  it('hết kỳ, tạm dừng, và tối đa 1000 kỳ mỗi lần', async () => {
    await addRule({ max_count: 2 });
    await addRule({ end_date: '2024-02-28' });
    await addRule({ active: false });
    assert.deepEqual(await run('2025-01-01'), { created: 3, pending: 0 });
    assert.deepEqual((await ok('GET', '/api/recurring')).map((r) => r.next_date), [null, null, '2024-01-31']);
    await addRule({ freq: 'daily', start_date: '2020-01-01' });
    assert.equal((await run('2022-12-31')).created, 1000);
    assert.equal((await run('2022-12-31')).created, 1096 - 1000);
    assert.equal((await run('2022-12-31')).created, 0);
  });

  it('sửa quy tắc chỉ ảnh hưởng kỳ chưa sinh; không đổi được start_date', async () => {
    await addRule();
    await run('2024-02-29');
    await bad('PUT', '/api/recurring/1', ruleBody({ start_date: '2024-02-01' }), 'start_date');
    await ok('PUT', '/api/recurring/1', ruleBody({ amount: 900, freq: 'weekly' }));
    await run('2024-03-07');
    assert.deepEqual((await snapshot()).transactions.map((t) => [t.date, t.amount]),
      [['2024-01-31', 500], ['2024-02-29', 500], ['2024-03-06', 900]]);
  });

  it('bật lại với resume_from: bỏ qua kỳ trong lúc tạm dừng mà không tốn max_count', async () => {
    await addRule({ max_count: 4 });
    await run('2024-01-31');
    await ok('PUT', '/api/recurring/1', ruleBody({ active: false }));
    assert.deepEqual(await run('2024-04-30'), { created: 0, pending: 0 });
    const rule = await ok('PUT', '/api/recurring/1', ruleBody({ active: true, resume_from: '2024-04-30' }));
    assert.ok(!('resume_from' in rule));
    assert.deepEqual([rule.active, rule.last_generated, rule.generated_count, rule.next_date], [true, '2024-03-31', 1, '2024-04-30']);
    assert.deepEqual(await run('2024-12-31'), { created: 3, pending: 0 });
    assert.deepEqual((await snapshot()).transactions.map((t) => t.date), ['2024-01-31', '2024-04-30', '2024-05-31', '2024-06-30']);
  });

  it('bật lại không gửi resume_from thì sinh bù; quy tắc chưa sinh kỳ nào vẫn bỏ qua, sao lưu và khôi phục được', async () => {
    await addRule({ active: false });
    await addRule({ active: false });
    await ok('PUT', '/api/recurring/1', ruleBody({ active: true }));
    // Chu kỳ mới gửi cùng lúc được dùng để tính kỳ bỏ qua.
    const skipped = await ok('PUT', '/api/recurring/2', ruleBody({ active: true, freq: 'daily', resume_from: '2024-03-31' }));
    assert.deepEqual([skipped.last_generated, skipped.generated_count, skipped.next_date], ['2024-03-30', 0, '2024-03-31']);
    const backup = await snapshot();
    await ok('POST', '/api/restore', backup);
    assert.deepEqual(await snapshot(), backup);
    assert.deepEqual(await run('2024-03-31'), { created: 3 + 1, pending: 0 });
  });

  it('resume_from sai dạng hoặc gửi khi không phải đang bật lại', async () => {
    const extra = { active: true, resume_from: '2024-03-01' };
    await bad('POST', '/api/recurring', ruleBody({ ...extra, active: false }), 'resume_from');
    await addRule();
    await bad('PUT', '/api/recurring/1', ruleBody({ ...extra, active: false }), 'resume_from');
    await ok('PUT', '/api/recurring/1', ruleBody({ active: false }));
    await unchanged(async () => {
      await bad('PUT', '/api/recurring/1', ruleBody({ resume_from: '2024-03-01' }), 'resume_from'); // active giữ false
      await bad('PUT', '/api/recurring/1', ruleBody({ ...extra, active: 'x' }), 'active');
      for (const value of ['2024-02-30', 'x', 5, null]) {
        await bad('PUT', '/api/recurring/1', ruleBody({ active: true, resume_from: value }), 'resume_from');
      }
    });
  });

  it('đổi lịch của quy tắc đang chạy: resume_from chặn kỳ lùi ngày, không gửi thì sinh bù', async () => {
    const start = { start_date: '2024-01-01', max_count: 6 };
    for (let i = 0; i < 3; i++) await addRule(start);
    assert.equal((await run('2024-03-28')).created, 9);
    await ok('PUT', '/api/recurring/1', ruleBody({ ...start, freq: 'weekly' }));
    const kept = await ok('PUT', '/api/recurring/2', ruleBody({ ...start, freq: 'weekly', resume_from: '2024-03-28' }));
    assert.deepEqual([kept.last_generated, kept.generated_count, kept.next_date], ['2024-03-25', 3, '2024-04-01']);
    // Không lùi lại: ngày tiếp tục trước kỳ cuối đã sinh thì giữ nguyên.
    const same = await ok('PUT', '/api/recurring/3', ruleBody({ ...start, resume_from: '2024-01-15' }));
    assert.deepEqual([same.last_generated, same.next_date], ['2024-03-01', '2024-04-01']);
    await run('2024-03-28');
    const dates = async (id) => (await snapshot()).transactions.filter((t) => t.recurring_id === id).map((t) => t.date);
    assert.deepEqual((await dates(1)).slice(3), ['2024-03-04', '2024-03-11', '2024-03-18']); // còn đúng 3 kỳ theo max_count
    assert.equal((await dates(2)).length, 3);
    await run('2024-12-31');
    assert.deepEqual((await dates(2)).slice(3), ['2024-04-01', '2024-04-08', '2024-04-15']); // kỳ bỏ qua không tốn max_count
  });

  it('tạo kèm resume_from: bỏ qua kỳ cũ ngay', async () => {
    const rule = await addRule({ max_count: 2, resume_from: '2024-03-01' });
    assert.deepEqual([rule.last_generated, rule.generated_count, rule.next_date, 'resume_from' in rule], ['2024-02-29', 0, '2024-03-31', false]);
    assert.equal((await addRule({ resume_from: '2024-01-31' })).last_generated, null);
    await bad('POST', '/api/recurring', ruleBody({ resume_from: 'x' }), 'resume_from');
    await run('2024-12-31');
    assert.deepEqual((await snapshot()).transactions.filter((t) => t.recurring_id === 1).map((t) => t.date), ['2024-03-31', '2024-04-30']);
  });

  it('đổi start_date khi chưa sinh kỳ nào thì xoá dấu bỏ qua cũ, trừ khi có resume_from', async () => {
    await addRule({ active: false });
    const put = (extra) => ok('PUT', '/api/recurring/1', ruleBody({ active: true, ...extra }));
    assert.equal((await put({ resume_from: '2024-06-15' })).last_generated, '2024-05-31');
    assert.equal((await put({ amount: 7 })).last_generated, '2024-05-31');
    const moved = await put({ start_date: '2024-03-10' });
    assert.deepEqual([moved.last_generated, moved.next_date], [null, '2024-03-10']);
    await put({ start_date: '2024-03-10', resume_from: '2024-06-15' });
    // Có resume_from: tính lại hoàn toàn theo lịch mới, dấu cũ (10/6) không giữ kỳ mới lại.
    const both = await put({ start_date: '2024-03-20', resume_from: '2024-05-01' });
    assert.deepEqual([both.last_generated, both.next_date], ['2024-04-20', '2024-05-20']);
    assert.equal((await put({ start_date: '2024-07-01', resume_from: '2024-05-01' })).last_generated, null);
  });

  it('chế độ confirm: chờ xác nhận, sửa, xác nhận, bỏ qua', async () => {
    await addRule({ mode: 'confirm' });
    assert.deepEqual(await run('2024-03-31'), { created: 3, pending: 3 });
    assert.deepEqual(await run('2024-03-31'), { created: 0, pending: 3 });
    const pending = await ok('GET', '/api/transactions/pending');
    assert.deepEqual(pending.map((t) => [t.date, t.pending, 'deleted_at' in t]), [
      ['2024-01-31', true, false], ['2024-02-29', true, false], ['2024-03-31', true, false]]);
    assert.deepEqual([await listed(), await balances()], [[], { 1: 0 }]);
    assert.equal((await ok('GET', '/api/reports/summary?month=2024-01')).expense, 0);
    assert.equal((await ok('GET', '/api/export.csv')).split('\r\n').length, 2);

    const [a, b, c] = pending.map((t) => t.id);
    await bad('POST', `/api/transactions/${a}/confirm`, { amount: 0, date: 'x' }, 'amount', 'date');
    await bad('POST', `/api/transactions/${a}/confirm`, '[]');
    const done = await ok('POST', `/api/transactions/${a}/confirm`, { amount: 450, date: '2024-02-02' });
    assert.deepEqual([done.pending, done.amount, done.date, done.occurrence_date, done.recurring_id], [false, 450, '2024-02-02', '2024-01-31', 1]);
    await clash('POST', `/api/transactions/${a}/confirm`);
    await missing('POST', `/api/transactions/${NONE}/confirm`);

    const edited = await ok('PUT', `/api/transactions/${b}`, { date: '2024-02-28', type: 'expense', amount: 7, category_id: MOVE });
    assert.deepEqual([edited.pending, edited.recurring_id, edited.occurrence_date], [true, 1, '2024-02-29']);
    assert.equal((await ok('POST', `/api/transactions/${b}/confirm`)).amount, 7);
    await ok('DELETE', `/api/transactions/${c}`, undefined, 204);
    assert.equal((await ok('GET', '/api/trash')).total, 0);
    assert.deepEqual(await run('2024-03-31'), { created: 0, pending: 0 });
    assert.deepEqual(await balances(), { 1: -457 });
  });

  it('xoá quy tắc: giữ giao dịch đã sinh, xoá khoản chờ', async () => {
    await addRule({ mode: 'confirm' });
    await run('2024-03-31');
    const [a, b] = (await ok('GET', '/api/transactions/pending')).map((t) => t.id);
    await ok('POST', `/api/transactions/${a}/confirm`);
    await ok('POST', `/api/transactions/${b}/confirm`);
    await ok('DELETE', `/api/transactions/${b}`, undefined, 204);
    await ok('DELETE', '/api/recurring/1', undefined, 204);
    const { transactions, recurring } = await snapshot();
    assert.deepEqual(recurring, []);
    assert.deepEqual(transactions.map((t) => [t.id, t.recurring_id, t.occurrence_date]), [[a, null, '2024-01-31'], [b, null, '2024-02-29']]);
    assert.equal((await ok('POST', `/api/trash/${b}/restore`)).recurring_id, null);
  });

  it('upcoming: chỉ các kỳ chưa sinh, đúng khoảng và thứ tự', async () => {
    await addWallet();
    await addRule({ max_count: 4 });
    await addRule({ type: 'transfer', category_id: null, to_wallet_id: 2, freq: 'weekly', start_date: '2024-03-24', note: '' });
    await addRule({ active: false });
    await run('2024-02-29');
    const list = await ok('GET', '/api/recurring/upcoming?from=2024-01-01&to=2024-12-31');
    assert.deepEqual(list.slice(0, 3), [
      { recurring_id: 2, date: '2024-03-24', type: 'transfer', amount: 500, category_id: null, wallet_id: 1, to_wallet_id: 2, note: '' },
      { recurring_id: 1, date: '2024-03-31', type: 'expense', amount: 500, category_id: FOOD, wallet_id: 1, to_wallet_id: null, note: 'thuê nhà' },
      { recurring_id: 2, date: '2024-03-31', type: 'transfer', amount: 500, category_id: null, wallet_id: 1, to_wallet_id: 2, note: '' },
    ]);
    assert.deepEqual(list.filter((x) => x.recurring_id === 1).map((x) => x.date), ['2024-03-31', '2024-04-30']);
    // max_count tính cả các kỳ chưa sinh nằm trước `from`.
    assert.deepEqual((await ok('GET', '/api/recurring/upcoming?from=2024-04-30&to=2024-06-30')).filter((x) => x.recurring_id === 1).map((x) => x.date), ['2024-04-30']);

    const path = '/api/recurring/upcoming';
    await bad('GET', path, undefined, 'from', 'to');
    await bad('GET', `${path}?from=2024-02-02&to=2024-02-01`, undefined, 'to');
    await bad('GET', `${path}?from=x&to=2024-02-01`, undefined, 'from');
    await bad('GET', `${path}?from=2024-01-01&to=2025-01-01`, undefined, 'to'); // 367 ngày
    for (let i = 0; i < 2; i++) await addRule({ freq: 'daily', start_date: '2024-01-01' });
    assert.equal((await ok('GET', `${path}?from=2024-01-01&to=2024-12-31`)).length, 500);
  });
});

describe('CSV v2', () => {
  const importCsv = (...lines) => ok('POST', '/api/import', { csv: lines.join('\n') });
  const HEAD = 'date,type,category,amount,note,wallet,to_wallet';

  it('xuất rồi nhập lại cho cùng số dư và cùng file', async () => {
    await addWallet({ name: '=Ví, "lạ"' });
    await addTx();
    await addTransfer(1, 2, 40);
    await addTx({ type: 'adjustment', category_id: null, amount: -5, wallet_id: 2, note: '-ghi chú' });
    const csv = await ok('GET', '/api/export.csv');
    assert.match(csv, /,adjustment,,-5,'-ghi chú,"'=Ví, ""lạ""",\r\n/);
    assert.match(csv, /,transfer,,40,,Tiền mặt,"'=Ví, ""lạ"""\r\n/);
    const before = await balances();
    db.exec('DELETE FROM transactions; DELETE FROM wallets WHERE id = 2');
    assert.deepEqual(await ok('POST', '/api/import', { csv }), { imported: 3, skipped: 0, errors: [] });
    assert.deepEqual(Object.values(await balances()), Object.values(before));
    assert.equal(await ok('GET', '/api/export.csv'), csv);
    const { id, uid, updated_at, balance, ...created } = (await ok('GET', '/api/wallets'))[1];
    assert.deepEqual(created, {
      name: '=Ví, "lạ"', type: 'other', icon: '👛', color: '#64748b', initial_balance: 0, sort_order: 1, archived: false, include_in_total: true,
    });
  });

  it('5 cột cũ vào ví mặc định; danh mục mới xếp cuối', async () => {
    await addWallet();
    await ok('PUT', '/api/wallets/order', { ids: [2, 1] });
    assert.equal((await importCsv('date,type,category,amount,note', '2024-01-01,expense,Trà sữa,5,')).imported, 1);
    const { items: [tx] } = await ok('GET', '/api/transactions');
    assert.equal(tx.wallet_id, 2);
    assert.equal((await ok('GET', '/api/categories')).filter((c) => c.type === 'expense').at(-1).name, 'Trà sữa');
  });

  it('dòng sai bị bỏ và không tạo ví hay danh mục thừa', async () => {
    const res = await importCsv(HEAD,
      '2024-01-01,transfer,,5,,Tiền mặt,', // 2: thiếu ví đến
      '2024-01-01,transfer,,5,,,Tiền mặt', // 3: trùng ví mặc định
      '2024-01-01,transfer,Khác,5,,A1,B1', // 4: có danh mục
      '2024-01-01,transfer,,-5,,A1,B1', // 5
      '2024-01-01,adjustment,,0,,A1,', // 6
      '2024-01-01,adjustment,,5,,A1,B1', // 7
      '2024-01-01,expense,Lạ,-5,,A1,', // 8
      '2024-01-01,expense,Lạ,5,,A1,B1', // 9
      `2024-01-01,expense,Lạ,5,,${'x'.repeat(51)},`, // 10
      '2024-01-01,transfer,,5,,Heo đất,Két', // 11
      '2024-01-01,adjustment,,-7,,Két,', // 12
    );
    assert.deepEqual([res.imported, res.skipped, res.errors.map((e) => e.line)], [2, 9, [2, 3, 4, 5, 6, 7, 8, 9, 10]]);
    assert.deepEqual((await ok('GET', '/api/wallets')).map((w) => [w.name, w.balance]), [['Tiền mặt', 0], ['Heo đất', -5], ['Két', -2]]);
    assert.equal((await ok('GET', '/api/categories')).length, 13);
  });
});

describe('sao lưu v2', () => {
  async function fill() {
    await addWallet({ initial_balance: -70, include_in_total: false });
    await addTransfer(1, 2);
    await addTx({ type: 'adjustment', category_id: null, amount: -9 });
    await ok('DELETE', `/api/transactions/${(await addTx({ note: 'rác' })).id}`, undefined, 204);
    await addRule({ mode: 'confirm', max_count: 9 });
    await run('2024-02-29');
    await ok('PUT', '/api/categories/9', { name: 'Khác', color: '#112233', icon: '🎁', hidden: true });
    await ok('PUT', `/api/budgets/${FOOD}`, { monthly_limit: 5 });
    await ok('PUT', '/api/budgets/total', { monthly_limit: 77 });
  }

  it('khôi phục cho lại y nguyên, kể cả thùng rác, pending, hạn mức tổng, lịch', async () => {
    await fill();
    const backup = await snapshot();
    assert.deepEqual(Object.keys(backup), ['version', 'wallets', 'categories', 'transactions', 'budgets', 'budget_total', 'recurring', 'import_keys']);
    assert.ok(!('balance' in backup.wallets[0]) && !('next_date' in backup.recurring[0]));
    assert.equal(backup.transactions.length, 5);
    const before = await balances();

    await ok('POST', '/api/restore', { version: 1, categories: [], transactions: [], budgets: [] });
    assert.deepEqual(await ok('POST', '/api/restore', backup), { wallets: 2, categories: 13, transactions: 5, budgets: 1, recurring: 1 });
    assert.deepEqual(await snapshot(), backup);
    assert.deepEqual(await balances(), before);
    assert.deepEqual(await run('2024-02-29'), { created: 0, pending: 2 });
  });

  it('bản 2 sai bị từ chối, dữ liệu giữ nguyên', async () => {
    await fill();
    const before = await snapshot();
    const broken = async (change, ...fields) => {
      const copy = structuredClone(before);
      change(copy);
      await bad('POST', '/api/restore', copy, ...fields);
      assert.deepEqual(await snapshot(), before);
    };
    const pending = before.transactions.findIndex((t) => t.pending);
    await broken((b) => { delete b.wallets; delete b.recurring; }, 'wallets', 'recurring');
    await broken((b) => { delete b.budget_total; }, 'budget_total');
    await broken((b) => { b.budget_total = 0; }, 'budget_total');
    await broken((b) => { for (const w of b.wallets) w.archived = true; }, 'wallets');
    await broken((b) => { b.wallets[1].name = b.wallets[0].name; }, 'wallets[1].name');
    await broken((b) => { b.wallets[1].uid = b.wallets[0].uid; }, 'wallets[1].uid');
    await broken((b) => { b.wallets[1].initial_balance = 'x'; }, 'wallets[1].initial_balance');
    await broken((b) => { delete b.wallets[1].initial_balance; }, 'wallets[1].initial_balance');
    await broken((b) => { b.categories[0].sort_order = -1; }, 'categories[0].sort_order');
    await broken((b) => { b.categories[0].uid = 'x'; }, 'categories[0].uid');
    await broken((b) => { b.categories[0].updated_at = 'x'; }, 'categories[0].updated_at');
    await broken((b) => { delete b.categories[0].hidden; }, 'categories[0].hidden');
    await broken((b) => { b.transactions[0].wallet_id = null; }, 'transactions[0].wallet_id');
    await broken((b) => { b.transactions[0].to_wallet_id = b.transactions[0].wallet_id; }, 'transactions[0].to_wallet_id');
    await broken((b) => { b.transactions[0].deleted_at = 'x'; }, 'transactions[0].deleted_at');
    await broken((b) => { delete b.transactions[2].deleted_at; }, 'transactions[2].deleted_at');
    await broken((b) => { b.transactions[pending].pending = 'x'; }, `transactions[${pending}].pending`);
    await broken((b) => { b.transactions[pending].occurrence_date = '2024-02-31'; }, `transactions[${pending}].occurrence_date`);
    await broken((b) => { b.transactions[pending].recurring_id = 99; }, `transactions[${pending}].recurring_id`);
    await broken((b) => { b.recurring[0].last_generated = null; }, 'recurring[0].generated_count');
    await broken((b) => { b.recurring[0].last_generated = 'x'; }, 'recurring[0].last_generated');
    await broken((b) => { b.recurring[0].interval = 0; }, 'recurring[0].interval');
  });

  it('bản 1: mọi giao dịch vào ví mặc định, sinh uid, xoá sạch dữ liệu bản 2 cũ', async () => {
    await fill();
    const v1 = {
      version: 1, exported_at: '2024-01-01T00:00:00.000Z',
      categories: [
        { id: 4, name: 'Nhà', type: 'expense', color: '#112233', icon: '🏠' }, { id: 6, name: 'Ăn', type: 'expense', color: '#112233', icon: '🍜' },
        { id: 8, name: 'Lương', type: 'income', color: '#112233', icon: '💰' },
      ],
      transactions: [
        { id: 3, date: '2024-01-01', type: 'expense', amount: 40, category_id: 4, note: 'a', created_at: '2024-01-01T01:00:00.000Z' },
        { id: 20, date: '2024-01-02', type: 'income', amount: 1000, category_id: 8, note: '', created_at: '2024-01-02T08:00:00+07:00' },
      ],
      budgets: [{ category_id: 4, monthly_limit: 9 }],
    };
    assert.deepEqual(await ok('POST', '/api/restore', v1), { wallets: 1, categories: 3, transactions: 2, budgets: 1, recurring: 0 });
    const after = await snapshot();
    const pick = (list, keys) => list.map((x) => Object.fromEntries(keys.map((k) => [k, x[k]])));
    for (const key of ['categories', 'transactions', 'budgets']) assert.deepEqual(pick(after[key], Object.keys(v1[key][0])), v1[key]);
    for (const t of after.transactions) {
      assert.match(t.uid, UUID);
      assert.deepEqual([t.wallet_id, t.to_wallet_id, t.pending, t.deleted_at, t.updated_at], [1, null, false, null, t.created_at]);
    }
    assert.deepEqual([after.budget_total, after.recurring, after.wallets.length], [null, [], 1]);
    assert.deepEqual((await ok('GET', '/api/wallets')).map((w) => [w.id, w.name, w.balance]), [[1, 'Tiền mặt', 960]]);
    assert.deepEqual((await ok('GET', '/api/categories')).map((c) => c.id), [6, 4, 8]);
    await bad('POST', '/api/restore', { ...v1, transactions: [{ ...v1.transactions[0], type: 'transfer' }] }, 'transactions[0].type');
    assert.equal((await addTx({ category_id: 4 })).wallet_id, 1);
  });

  it('thời điểm xoá có múi giờ khác được quy về UTC để dọn thùng rác đúng hạn', async () => {
    const { id } = await addTx();
    await ok('DELETE', `/api/transactions/${id}`, undefined, 204);
    const backup = await snapshot();
    backup.transactions[0].deleted_at = '2099-01-01T07:00:00+07:00';
    await ok('POST', '/api/restore', backup);
    assert.equal((await ok('GET', '/api/trash')).items[0].deleted_at, '2099-01-01T00:00:00.000Z');
  });
});
