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
/** `ids` phải ứng đúng số khoản vừa tạo; mã cụ thể được kiểm ở test riêng. */
const counts = ({ imported, skipped, ids }) => { assert.equal(ids.length, imported); return { imported, skipped }; };
const send = (...items) => ok('POST', '/api/transactions/import', { items });
const existing = async (...keys) => (await ok('POST', '/api/transactions/import/check', { keys })).existing;
const bad = (method, path, body, ...fields) => expectError(api.call(method, path, body), 400, 'VALIDATION', ...fields);
const total = async () => (await ok('GET', '/api/transactions')).total;
const snapshot = async () => {
  const { exported_at, ...rest } = await ok('GET', '/api/backup');
  return rest;
};

it('kỳ sao kê chồng nhau: chỉ nhập phần mới, trùng trong lô chỉ lấy dòng đầu', async () => {
  assert.deepEqual(counts(await send(item('a'), item('b'), item(' a ', { amount: 999 }), item('a#2'))), { imported: 3, skipped: 1 });
  assert.deepEqual(counts(await send(item('b'), item('c', { note: ' mới ', pending: true }))), { imported: 1, skipped: 1 });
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
  assert.deepEqual(counts(await send(item('mem'), item('han'), item('vi'))), { imported: 0, skipped: 3 });
  assert.equal(await total(), 0);
  await ok('DELETE', '/api/trash', undefined, 204);
  assert.deepEqual(await existing('mem', 'han', 'vi'), ['mem', 'han', 'vi']);
});

it('force: nhập lại khoản đã xoá, vẫn bỏ qua khoản đang có và khoản trùng trong lô', async () => {
  const check = (...keys) => ok('POST', '/api/transactions/import/check', { keys });
  const force = (...items) => ok('POST', '/api/transactions/import', { items, force: true });
  await ok('POST', '/api/wallets', { name: 'VCB', type: 'bank', icon: '🏦', color: '#112233' }, 201);
  await send(item('song'), item('mem'), item('han'));
  const ids = Object.fromEntries((await ok('GET', '/api/transactions')).items.map((t) => [t.import_key, t.id]));
  for (const key of ['mem', 'han']) await ok('DELETE', `/api/transactions/${ids[key]}`, undefined, 204);
  await ok('DELETE', `/api/trash/${ids.han}`, undefined, 204);
  assert.deepEqual(await check('han', 'moi', 'song', ' mem '), { existing: ['han', 'song', ' mem '], deleted: ['han', ' mem '] });

  const all = ['song', 'mem', 'han', 'han', 'moi'].map((key) => item(key, { wallet_id: 2 }));
  assert.deepEqual(counts(await ok('POST', '/api/transactions/import', { items: all.slice(0, 4), force: false })), { imported: 0, skipped: 4 });
  assert.deepEqual(counts(await force(...all)), { imported: 3, skipped: 2 });
  assert.deepEqual((await ok('GET', '/api/transactions?wallet_id=2')).items.map((t) => t.import_key), ['moi', 'han', 'mem']);
  assert.deepEqual((await check('han', 'song', 'mem', 'moi')).deleted, []);
  assert.deepEqual(counts(await force(...all)), { imported: 0, skipped: 5 });

  for (const value of ['true', null, 2]) {
    await bad('POST', '/api/transactions/import', { items: [item('x')], force: value }, 'force');
  }
  await bad('POST', '/api/transactions/import', { force: 'x' }, 'force', 'items');
  assert.deepEqual(await existing('x'), []);
});

it('khôi phục từ thùng rác: chặn khi khoá đang gắn với giao dịch chưa xoá', async () => {
  const force = (key) => ok('POST', '/api/transactions/import', { items: [item(key)], force: true });
  await send(item('a'), item('b'));
  const [b, a] = (await ok('GET', '/api/transactions')).items.map((t) => t.id);
  for (const id of [a, b]) await ok('DELETE', `/api/transactions/${id}`, undefined, 204);
  await force('a');
  const before = await snapshot();
  await expectError(api.call('POST', `/api/trash/${a}/restore`), 409, 'CONFLICT');
  assert.deepEqual(await snapshot(), before);
  assert.equal((await ok('POST', `/api/trash/${b}/restore`)).import_key, 'b'); // khoá chỉ còn được ghi nhớ thì không chặn

  // Xoá bản mới rồi thì bản cũ khôi phục được, và đến lượt bản mới bị chặn.
  const [again] = (await ok('GET', '/api/transactions')).items.filter((t) => t.import_key === 'a');
  await ok('DELETE', `/api/transactions/${again.id}`, undefined, 204);
  await ok('POST', `/api/trash/${a}/restore`);
  await expectError(api.call('POST', `/api/trash/${again.id}/restore`), 409, 'CONFLICT');

  // Giao dịch không có khoá không bao giờ chặn nhau.
  const plain = { date: '2024-05-01', type: 'expense', amount: 1, category_id: FOOD };
  const { id } = await ok('POST', '/api/transactions', plain, 201);
  await ok('POST', '/api/transactions', plain, 201);
  await ok('DELETE', `/api/transactions/${id}`, undefined, 204);
  await ok('POST', `/api/trash/${id}/restore`);
});

it('force: khoản đang chờ xác nhận vẫn tính là đang có', async () => {
  await ok('POST', '/api/recurring', { type: 'expense', amount: 1, category_id: FOOD, freq: 'daily', interval: 1, start_date: '2024-01-01', mode: 'confirm' }, 201);
  await ok('POST', '/api/recurring/run', { today: '2024-01-01' });
  const [{ id }] = await ok('GET', '/api/transactions/pending');
  await ok('PUT', `/api/transactions/${id}`, { date: '2024-01-01', type: 'expense', amount: 1, category_id: FOOD, import_key: 'cho' });
  assert.deepEqual(await ok('POST', '/api/transactions/import/check', { keys: ['cho'] }), { existing: ['cho'], deleted: [] });
  assert.deepEqual(counts(await ok('POST', '/api/transactions/import', { items: [item('cho')], force: true })), { imported: 0, skipped: 1 });
});

it('một item sai thì không ghi gì, kể cả khoá', async () => {
  const path = '/api/transactions/import';
  await bad('POST', path, { items: [item('a'), item('b', { amount: -1, date: 'x' }), item(''), item(undefined), null, item(5), item('x'.repeat(301)), item('c', { type: 'transfer' })] },
    'items[1].amount', 'items[1].date', 'items[2].import_key', 'items[3].import_key', 'items[4]', 'items[5].import_key',
    'items[6].import_key', 'items[7].category_id', 'items[7].to_wallet_id');
  // Item sẽ bị bỏ qua vì trùng khoá vẫn phải hợp lệ.
  await bad('POST', path, { items: [item('a'), item('a', { category_id: 999 })] }, 'items[1].category_id');
  for (const items of [undefined, [], 'x', Array(100_001).fill(item('a'))]) await bad('POST', path, { items }, 'items');
  const { body } = await api.call('POST', path, { items: Array(30).fill({}) });
  assert.equal(Object.keys(body.error.fields).length, 20);
  assert.equal(await total(), 0);
  assert.deepEqual(await existing('a'), []);
});

it('trả mã các giao dịch vừa tạo, theo thứ tự item', async () => {
  const { ids } = await send(item('a'), item('b'), item('a'), item('c'));
  const byId = new Map((await ok('GET', '/api/transactions')).items.map((t) => [t.id, t.import_key]));
  assert.deepEqual(ids.map((id) => byId.get(id)), ['a', 'b', 'c']);
  assert.deepEqual((await send(item('a'), item('d'))).ids.length, 1);
  assert.deepEqual((await send(item('a'))).ids, []);
});

it('bulk skip_missing: bỏ qua mã không còn, để hoàn tác một lô mà vài khoản đã bị xoá tay', async () => {
  const { ids } = await send(item('a'), item('b'), item('c'));
  await ok('DELETE', `/api/transactions/${ids[0]}`, undefined, 204);
  await ok('DELETE', `/api/transactions/${ids[1]}`, undefined, 204);
  await ok('DELETE', `/api/trash/${ids[1]}`, undefined, 204);
  const undo = (extra) => ({ ids, action: 'delete', ...extra });
  await bad('POST', '/api/transactions/bulk', undo(), 'ids');
  await bad('POST', '/api/transactions/bulk', undo({ skip_missing: false }), 'ids');
  for (const value of ['x', null]) await bad('POST', '/api/transactions/bulk', undo({ skip_missing: value }), 'skip_missing');
  assert.deepEqual(await ok('POST', '/api/transactions/bulk', undo({ skip_missing: true })), { affected: 1 });
  assert.deepEqual(await ok('POST', '/api/transactions/bulk', undo({ skip_missing: 1 })), { affected: 0 });
  assert.equal((await ok('GET', '/api/trash')).total, 2);
});

it('bulk restore: nhiều khoản một lượt, khoá đang gắn với khoản còn sống thì 409 và không đổi gì', async () => {
  const { ids } = await send(item('a'), item('b'));
  const restore = (list) => ({ ids: list, action: 'restore' });
  await bad('POST', '/api/transactions/bulk', restore(ids), 'ids');
  await ok('POST', '/api/transactions/bulk', { ids, action: 'delete' });
  await ok('POST', '/api/transactions/import', { items: [item('b')], force: true });
  const before = await snapshot();
  const error = await expectError(api.call('POST', '/api/transactions/bulk', restore(ids)), 409, 'CONFLICT');
  assert.deepEqual([error.reason, error.detail], ['IMPORT_KEY_ALIVE', { count: 1 }]);
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(await ok('POST', '/api/transactions/bulk', restore([ids[0]])), { affected: 1 });
  assert.equal(await total(), 2);
});

it('check: khoá sai dạng; lô 5000 dòng lớn hơn 2 MB vẫn nhập được', async () => {
  for (const keys of [undefined, [], 'a', [''], [' '], [5], [null], ['x'.repeat(301)], Array(100_001).fill('a')]) {
    await bad('POST', '/api/transactions/import/check', { keys }, 'keys');
  }
  const items = Array.from({ length: 5000 }, (_, i) => item(`${'k'.repeat(290)}${i}`, { note: 'ghi chú '.repeat(30) }));
  assert.ok(JSON.stringify({ items }).length > 2 * 1024 * 1024);
  assert.deepEqual(counts(await send(...items)), { imported: 5000, skipped: 0 });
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
