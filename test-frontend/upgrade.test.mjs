// Nâng sổ trong trình duyệt từ bản 1 lên bản 2, và lịch định kỳ khớp với server.
// Phần IndexedDB thật (onupgradeneeded, huỷ giữa chừng) nằm ở browser.mjs vì cần Chrome.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createLocalApi } from '../public/js/api-local.js';
import { newUid } from '../public/js/core.js';
import { addImportKey, packKeys, upgradeFromV1 } from '../public/js/migrate.js';
import * as browser from '../public/js/schedule.js';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import * as node from '../server/schedule.js';
import { memStore } from './memstore.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const stamp = '2025-06-01T00:00:00.000Z';
/** Sổ bản 1 đúng hình dạng bản cũ đã lưu. */
const v1 = () => ({
  categories: [
    { id: 1, name: 'Ăn uống', type: 'expense', color: '#ef4444', icon: '🍜' }, { id: 5, name: 'Đi lại', type: 'expense', color: '#f97316', icon: '🛵' },
    { id: 10, name: 'Lương', type: 'income', color: '#22c55e', icon: '💰' }, { id: 14, name: 'Bánh', type: 'expense', color: '#123456', icon: '🍞' },
  ],
  transactions: [
    { date: '2025-05-31', type: 'income', amount: 16000000, category_id: 10, note: 'Lương', created_at: '2025-05-31T01:00:00.000Z', id: 2 },
    { date: '2025-06-01', type: 'expense', amount: 45000, category_id: 1, note: 'phở "bò"\n=1', created_at: '2025-06-01T01:00:00.000Z', id: 7 },
    { date: '2024-02-29', type: 'expense', amount: 1e12, category_id: 14, note: '', created_at: '2025-06-02T01:00:00.000Z', id: 9 },
  ],
  budgets: [{ category_id: 1, monthly_limit: 3000000 }],
  meta: [{ key: 'seeded' }, { key: 'sample', transactions: [7], budgets: [1] }],
});
const read = async (blob) => { const { exported_at: _, ...data } = JSON.parse(await blob.text()); return data; };

test('nâng cấp: ví Tiền mặt, mọi giao dịch vào ví đó, sinh uid, không mất con số nào', async () => {
  const before = v1();
  const store = memStore(before);
  await store.tx('readwrite', (db) => upgradeFromV1(db, { now: stamp }));
  const api = createLocalApi(store);
  await api.init();

  const [wallet, ...others] = await api.wallets();
  assert.equal(others.length, 0);
  assert.deepEqual([wallet.name, wallet.type, wallet.initial_balance, wallet.balance], ['Tiền mặt', 'cash', 0, 16000000 - 45000 - 1e12]);
  const after = await read(await api.backup());
  for (const key of ['categories', 'transactions', 'budgets']) {
    assert.deepEqual(after[key].map((x, i) => Object.fromEntries(Object.keys(before[key][i]).map((k) => [k, x[k]]))), before[key], key);
  }
  for (const x of after.transactions) {
    assert.match(x.uid, UUID);
    assert.deepEqual([x.wallet_id, x.to_wallet_id, x.pending, x.deleted_at, x.recurring_id, x.occurrence_date, x.updated_at], [wallet.id, null, false, null, null, null, x.created_at]);
  }
  assert.ok(after.categories.every((c) => UUID.test(c.uid) && c.sort_order === 0 && c.hidden === false && c.updated_at === stamp));
  assert.equal(new Set([...after.transactions, ...after.categories].map((x) => x.uid)).size, 7);
  assert.deepEqual((await api.categories()).map((c) => c.name), ['Ăn uống', 'Bánh', 'Đi lại', 'Lương']); // thứ tự người dùng đang thấy
  assert.equal(await api.hasSample(), true);

  // File sao lưu sau nâng cấp dùng được, và bản trước nâng cấp vẫn lấy lại được.
  await api.restore(JSON.stringify({ exported_at: '', ...after }));
  const old = await read(await api.beforeUpgrade());
  assert.deepEqual(old, { version: 1, categories: before.categories, transactions: before.transactions, budgets: before.budgets });
  await api.restore(JSON.stringify({ ...old, exported_at: '' }));
  assert.equal((await api.transactions()).total, 3);
  await api.wipe();
  assert.equal(await api.beforeUpgrade(), null);
});

test('nâng cấp cho cùng kết quả với server nâng cấp cùng dữ liệu', async (t) => {
  const data = v1();
  const dir = mkdtempSync(join(tmpdir(), 'sct-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'v1.db');
  const old = new DatabaseSync(path);
  old.exec(`
    CREATE TABLE categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, type TEXT, color TEXT, icon TEXT);
    CREATE TABLE transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, type TEXT, amount INTEGER, category_id INTEGER, note TEXT, created_at TEXT);
    CREATE TABLE budgets (category_id INTEGER PRIMARY KEY, monthly_limit INTEGER);
    PRAGMA user_version = 1;`);
  for (const table of ['categories', 'transactions', 'budgets']) {
    for (const row of data[table]) {
      const keys = Object.keys(row);
      old.prepare(`INSERT INTO ${table} (${keys}) VALUES (${keys.map(() => '?')})`).run(...Object.values(row));
    }
  }
  old.close();
  const db = openDb(path);
  const server = createApp({ db });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const fromServer = await (await fetch(`http://127.0.0.1:${server.address().port}/api/backup`)).json();
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
  db.close();

  const store = memStore(data);
  await store.tx('readwrite', (ops) => upgradeFromV1(ops));
  const fromBrowser = JSON.parse(await (await createLocalApi(store).backup()).text());
  const clean = (x) => JSON.parse(JSON.stringify(x, (key, v) => (key === 'uid' || key === 'exported_at' ? '*' : v)));
  for (const s of [fromServer, fromBrowser]) for (const x of [...s.wallets, ...s.categories]) x.updated_at = '*'; // thời điểm nâng cấp
  assert.deepEqual(clean(fromBrowser), clean(fromServer));
  assert.ok(fromBrowser.transactions.every((x) => x.import_key === null));
});

test('nâng cấp hỏng ở bất kỳ bước nào thì sổ bản 1 còn nguyên', async () => {
  const dump = (store) => store.tx('readonly', async (db) => Promise.all(['wallets', 'categories', 'transactions', 'budgets', 'recurring', 'import_keys', 'meta', 'old'].map((n) => db.all(n))));
  let failed = 0;
  for (let at = 1; ; at++) {
    const store = memStore(v1());
    const before = await dump(store);
    let n = 0;
    const run = store.tx('readwrite', (db) => upgradeFromV1(Object.fromEntries(Object.entries(db).map(([name, fn]) =>
      [name, async (...args) => { if (++n === at) throw new Error('hỏng'); return fn(...args); }]))));
    if (await run.then(() => true, () => false)) break;
    assert.deepEqual(await dump(store), before, `hỏng ở thao tác ${at}`);
    failed++;
  }
  assert.ok(failed >= 10);
  // Ghi trả về thành công nhưng nội dung sai cũng phải bị phát hiện.
  const store = memStore(v1());
  await assert.rejects(store.tx('readwrite', (db) => upgradeFromV1({ ...db, putMany: (n, rows) => db.putMany(n, rows.map((x) => (x.id === 7 ? { ...x, amount: 1 } : x))) })), /không khớp/);
  assert.equal((await store.tx('readonly', (db) => db.get('transactions', 7))).amount, 45000);
});

test('từ bản 2 lên 3: chỉ thêm import_key null; hỏng giữa chừng thì còn nguyên', async () => {
  const seed = memStore(v1());
  await seed.tx('readwrite', (db) => upgradeFromV1(db, { now: stamp }));
  const tables = await seed.tx('readonly', async (db) => Object.fromEntries(await Promise.all(['wallets', 'categories', 'transactions', 'budgets', 'meta', 'old'].map(async (n) => [n, await db.all(n)]))));
  const before = { ...tables, transactions: tables.transactions.map(({ import_key, ...x }, i) => ({ ...x, deleted_at: i ? null : stamp, pending: i === 1 })) };
  for (const broken of [true, false]) {
    const store = memStore(before);
    const run = store.tx('readwrite', (db) => addImportKey(broken ? { ...db, putMany: async (n, rows) => { await db.putMany(n, rows.slice(0, 2)); throw new Error('hỏng'); } } : db));
    if (broken) await assert.rejects(run, /hỏng/); else await run;
    const after = await store.tx('readonly', (db) => db.all('transactions'));
    assert.deepEqual(after, broken ? before.transactions : before.transactions.map((x) => ({ ...x, import_key: null })));
  }
});

test('từ bản 3, 4 lên 5: gom khoá sao kê thành gói, không mất khoá nào', async () => {
  const import_keys = Array.from({ length: 12_001 }, (_, i) => ({ key: `k${String(i).padStart(6, '0')}`, created_at: stamp }));
  const store = memStore({ import_keys, meta: [{ key: 'seeded' }] });
  await assert.rejects(store.tx('readwrite', (db) => packKeys({ ...db, add: async (n, x) => db.add(n, { keys: x.keys.slice(1) }) })), /không khớp/);
  await store.tx('readwrite', (db) => packKeys(db));
  const api = createLocalApi(store);
  await api.init();
  assert.deepEqual(JSON.parse(await (await api.backup()).text()).import_keys, import_keys);
  assert.deepEqual((await api.checkImport(['k000000', 'k012000', 'k012001'])).existing, ['k000000', 'k012000']);
});

test('sổ bản 1 trống', async () => {
  const store = memStore({});
  await store.tx('readwrite', (db) => upgradeFromV1(db));
  const api = createLocalApi(store);
  await api.init();
  assert.deepEqual([(await api.wallets()).length, (await api.categories()).length, await api.beforeUpgrade()], [1, 13, null]);
});

test('uid hợp lệ cả khi trang mở qua http trong mạng nhà (không có crypto.randomUUID)', () => {
  assert.match(newUid(), UUID);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { getRandomValues: (a) => a.map((_, i) => i * 17) } });
  try { assert.match(newUid(), UUID); } finally { Object.defineProperty(globalThis, 'crypto', original); }
});

test('lịch của trình duyệt trùng từng ngày với server/schedule.js', () => {
  let seed = 11;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const pad = (n) => String(n).padStart(2, '0');
  const date = () => {
    const [y, m] = [random(12) ? 2020 + random(12) : 1900 + random(201), 1 + random(12)];
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${y}-${pad(m)}-${pad(random(2) ? 1 + random(last) : last - random(3))}`;
  };
  for (let i = 0; i < 5000; i++) {
    const start_date = date();
    const generated = random(2) ? date() : null;
    const rule = {
      start_date, freq: ['daily', 'weekly', 'monthly', 'yearly'][i % 4], interval: 1 + random(random(5) ? 4 : 365), end_date: random(3) ? null : date(), max_count: random(3) ? null : 1 + random(20),
      last_generated: generated, generated_count: generated ? random(6) : 0,
    };
    const [from, to, n] = [date(), date(), random(400)];
    const label = JSON.stringify({ rule, from, to, n });
    const run = (m) => [m.occurrenceDate(rule, n), m.firstIndexAfter(rule, from), m.nextDate(rule), m.skipBefore(rule, from), m.ungeneratedDates(rule, { to, limit: 200 }), m.ungeneratedDates(rule, { from, to, limit: 50 })];
    assert.deepEqual(run(browser), run(node), label);
  }
});
