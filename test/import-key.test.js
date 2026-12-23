import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { expectError, startApi } from './helpers.js';

let api;
let ok;
beforeEach(async () => {
  api = await startApi();
  ok = api.ok;
});
afterEach(() => api.stop());

const FOOD = 1;
const item = (import_key, extra) => ({ date: '2024-05-01', type: 'expense', amount: 100, category_id: FOOD, import_key, ...extra });
const send = (...items) => ok('POST', '/api/transactions/import', { items });
const existing = async (...keys) => (await ok('POST', '/api/transactions/import/check', { keys })).existing;
const bad = (method, path, body, ...fields) => expectError(api.call(method, path, body), 400, 'VALIDATION', ...fields);
const total = async () => (await ok('GET', '/api/transactions')).total;
const snapshot = async () => {
  const { exported_at, ...rest } = await ok('GET', '/api/backup');
  return rest;
};

it('kỳ sao kê chồng nhau: chỉ nhập phần mới, trùng trong lô chỉ lấy dòng đầu', async () => {
  assert.deepEqual(await send(item('a'), item('b'), item(' a ', { amount: 999 }), item('a#2')), { imported: 3, skipped: 1 });
  assert.deepEqual(await send(item('b'), item('c', { note: ' mới ', pending: true })), { imported: 1, skipped: 1 });
  const { items } = await ok('GET', '/api/transactions');
  assert.deepEqual(items.map((t) => [t.import_key, t.amount, t.pending, t.wallet_id]),
    [['c', 100, false, 1], ['a#2', 100, false, 1], ['b', 100, false, 1], ['a', 100, false, 1]]);
  assert.deepEqual(await existing('z', 'c', ' a ', 'y', 'c'), ['c', ' a ', 'c']);
});

it('đã xoá, kể cả xoá hẳn hay xoá theo ví, thì nhập lại không sống dậy', async () => {
  await ok('POST', '/api/wallets', { name: 'VCB', type: 'bank', icon: '🏦', color: '#112233' }, 201);
  await send(item('mem'), item('han'), item('vi', { wallet_id: 2 }));
  for (const { id } of (await ok('GET', '/api/transactions')).items) await ok('DELETE', `/api/transactions/${id}`, undefined, 204);
  const { items } = await ok('GET', '/api/trash');
  await ok('DELETE', `/api/trash/${items.find((t) => t.import_key === 'han').id}`, undefined, 204);
  await ok('DELETE', '/api/wallets/2', undefined, 204);
  assert.deepEqual(await send(item('mem'), item('han'), item('vi')), { imported: 0, skipped: 3 });
  assert.equal(await total(), 0);
  await ok('DELETE', '/api/trash', undefined, 204);
  assert.deepEqual(await existing('mem', 'han', 'vi'), ['mem', 'han', 'vi']);
});

it('một item sai thì không ghi gì, kể cả khoá', async () => {
  const path = '/api/transactions/import';
  await bad('POST', path, { items: [item('a'), item('b', { amount: -1, date: 'x' }), item(''), item(undefined), null, item(5), item('x'.repeat(301)), item('c', { type: 'transfer' })] },
    'items[1].amount', 'items[1].date', 'items[2].import_key', 'items[3].import_key', 'items[4]', 'items[5].import_key',
    'items[6].import_key', 'items[7].category_id', 'items[7].to_wallet_id');
  // Item sẽ bị bỏ qua vì trùng khoá vẫn phải hợp lệ.
  await bad('POST', path, { items: [item('a'), item('a', { category_id: 999 })] }, 'items[1].category_id');
  for (const items of [undefined, [], 'x', Array(5001).fill(item('a'))]) await bad('POST', path, { items }, 'items');
  const { body } = await api.call('POST', path, { items: Array(30).fill({}) });
  assert.equal(Object.keys(body.error.fields).length, 20);
  assert.equal(await total(), 0);
  assert.deepEqual(await existing('a'), []);
});

it('check: khoá sai dạng; lô 5000 dòng lớn hơn 2 MB vẫn nhập được', async () => {
  for (const keys of [undefined, [], 'a', [''], [' '], [5], [null], ['x'.repeat(301)], Array(5001).fill('a')]) {
    await bad('POST', '/api/transactions/import/check', { keys }, 'keys');
  }
  const items = Array.from({ length: 5000 }, (_, i) => item(`${'k'.repeat(290)}${i}`, { note: 'ghi chú '.repeat(30) }));
  assert.ok(JSON.stringify({ items }).length > 2 * 1024 * 1024);
  assert.deepEqual(await send(...items), { imported: 5000, skipped: 0 });
  assert.equal((await existing(...items.map((x) => x.import_key))).length, 5000);
});

it('POST và PUT nhận import_key và ghi nhớ khoá; PUT không gửi thì giữ nguyên', async () => {
  const body = { date: '2024-05-01', type: 'expense', amount: 1, category_id: FOOD };
  assert.equal((await ok('POST', '/api/transactions', body, 201)).import_key, null);
  assert.equal((await ok('POST', '/api/transactions', { ...body, import_key: '  ' }, 201)).import_key, null);
  const { id, import_key } = await ok('POST', '/api/transactions', { ...body, import_key: ` ${'x'.repeat(300)} ` }, 201);
  assert.equal(import_key.length, 300);
  // Không ràng buộc duy nhất: người dùng chủ động ghi lại một khoản đã nhập thì được.
  assert.equal((await ok('POST', '/api/transactions', { ...body, import_key }, 201)).import_key, import_key);
  assert.equal((await ok('PUT', `/api/transactions/${id}`, body)).import_key, import_key);
  assert.equal((await ok('PUT', `/api/transactions/${id}`, { ...body, import_key: 'moi' })).import_key, 'moi');
  assert.equal((await ok('PUT', `/api/transactions/${id}`, { ...body, import_key: null })).import_key, null);
  assert.deepEqual(await existing(import_key, 'moi'), [import_key, 'moi']);
  for (const value of [5, 'x'.repeat(301), {}]) {
    await bad('POST', '/api/transactions', { ...body, import_key: value }, 'import_key');
    await bad('PUT', `/api/transactions/${id}`, { ...body, import_key: value }, 'import_key');
  }
  assert.doesNotMatch(await ok('GET', '/api/export.csv'), /import_key|xxx/);
});

it('sao lưu giữ cả khoá của giao dịch đã xoá hẳn; file thiếu trường mới vẫn khôi phục được', async () => {
  await send(item('b'), item('a'));
  const first = (await ok('GET', '/api/transactions?limit=1&offset=1')).items[0];
  await ok('DELETE', `/api/transactions/${first.id}`, undefined, 204);
  await ok('DELETE', '/api/trash', undefined, 204);
  const backup = await snapshot();
  assert.deepEqual(backup.import_keys.map((k) => k.key), ['a', 'b']);

  await send(item('khac'));
  await ok('POST', '/api/restore', backup);
  assert.deepEqual(await snapshot(), backup);
  assert.deepEqual(await existing('khac', 'b'), ['b']);

  // Thiếu import_keys, hoặc danh sách thiếu khoá: suy ra từ giao dịch.
  const { import_keys, ...older } = backup;
  for (const file of [older, { ...older, import_keys: [] }]) {
    await ok('POST', '/api/restore', file);
    assert.deepEqual((await snapshot()).import_keys, [{ key: 'a', created_at: backup.transactions[0].created_at }]);
  }
  const plain = { ...older, transactions: older.transactions.map(({ import_key, ...t }) => t) };
  await ok('POST', '/api/restore', plain);
  const restored = await snapshot();
  assert.deepEqual([restored.transactions[0].import_key, restored.import_keys], [null, []]);

  await ok('POST', '/api/restore', backup);
  await bad('POST', '/api/restore', { ...backup, import_keys: null }, 'import_keys');
  await bad('POST', '/api/restore', { ...backup, import_keys: [null, { key: '', created_at: 'x' }, import_keys[0], import_keys[0]] },
    'import_keys[0]', 'import_keys[1].key', 'import_keys[1].created_at', 'import_keys[3].key');
  await bad('POST', '/api/restore', { ...backup, transactions: [{ ...backup.transactions[0], import_key: 5 }] }, 'transactions[0].import_key');
  assert.deepEqual(await snapshot(), backup);

  await ok('POST', '/api/restore', { version: 1, categories: [], transactions: [], budgets: [] });
  assert.deepEqual((await snapshot()).import_keys, []);
});
