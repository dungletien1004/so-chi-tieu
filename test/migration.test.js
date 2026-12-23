import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, it } from 'node:test';
import { openDb } from '../server/db.js';
import { startApi, UUID } from './helpers.js';

let dir;
before(() => { dir = mkdtempSync(join(tmpdir(), 'sochitieu-')); });
after(() => rmSync(dir, { recursive: true, force: true }));

// Chép nguyên schema bản 1 đã phát hành, không dùng lại mã đang test.
const V1_SCHEMA = `
  CREATE TABLE categories (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    name  TEXT NOT NULL,
    type  TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    color TEXT NOT NULL,
    icon  TEXT NOT NULL,
    UNIQUE (name, type)
  );
  CREATE TABLE transactions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    date        TEXT NOT NULL,
    type        TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    amount      INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount > 0),
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    note        TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL
  );
  CREATE INDEX idx_transactions_date ON transactions(date);
  CREATE INDEX idx_transactions_category ON transactions(category_id, date);
  CREATE TABLE budgets (
    category_id   INTEGER PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE,
    monthly_limit INTEGER NOT NULL CHECK (typeof(monthly_limit) = 'integer' AND monthly_limit > 0)
  );
  PRAGMA user_version = 1;`;

const V1_TRANSACTIONS = 'SELECT id, date, type, amount, category_id, note, created_at FROM transactions ORDER BY id';
const V1_CATEGORIES = 'SELECT id, name, type, color, icon FROM categories ORDER BY id';
const V1_BUDGETS = 'SELECT category_id, monthly_limit FROM budgets ORDER BY category_id';

/** Tạo file kiểu bản 1 có dữ liệu; mã 7 và 900 là giao dịch, 40 là danh mục, đều đã bị xoá trước khi nâng cấp. */
function createV1(name) {
  const path = join(dir, name);
  const db = new DatabaseSync(path);
  db.exec(V1_SCHEMA);
  db.exec(`
    INSERT INTO categories VALUES (3, 'Zebra', 'expense', '#111111', '🍜'), (5, 'Ăn uống', 'expense', '#222222', '🛵'),
      (9, 'Lương', 'income', '#333333', '💰'), (12, 'Lương', 'expense', '#444444', '🏠'), (40, 'Tạm', 'income', '#555555', '📦');
    INSERT INTO transactions VALUES
      (1, '2023-12-31', 'expense', 45000, 5, 'Phở, "đặc biệt"' || char(10) || 'dòng 2', '2023-12-31T01:02:03.004Z'),
      (4, '2024-02-29', 'income', 1000000000000, 9, '=1+1', '2024-02-29T08:00:00+07:00'),
      (5, '2024-02-29', 'expense', 1, 12, '', '2024-02-29T08:00:00.000Z'),
      (7, '2024-03-01', 'expense', 2, 3, 'đã xoá', '2024-03-01T00:00:00.000Z'),
      (8, '2024-03-01', 'expense', 700000, 3, '🍜', '2024-03-01T00:00:00.000Z'),
      (900, '2024-03-02', 'expense', 3, 3, 'đã xoá', '2024-03-02T00:00:00.000Z');
    DELETE FROM transactions WHERE id IN (7, 900);
    DELETE FROM categories WHERE id = 40;
    INSERT INTO budgets VALUES (5, 3000000), (12, 7);`);
  return { path, db };
}

it('mở DB bản 1: giữ nguyên từng dòng, từng con số; thêm ví mặc định và uid', async () => {
  const { path, db: old } = createV1('v1.db');
  const read = (db) => [V1_TRANSACTIONS, V1_CATEGORIES, V1_BUDGETS].map((sql) => db.prepare(sql).all());
  const expected = read(old);
  old.close();

  const db = openDb(path);
  assert.deepEqual(read(db), expected);
  assert.equal(expected[0].length, 4);
  assert.equal(expected[2].length, 2);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.deepEqual(db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check), ['ok']);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_schema WHERE name LIKE '%_v2%' OR sql LIKE '%_v2%'").all(), []);

  const api = await startApi(db);
  try {
    const [wallet, ...others] = await api.ok('GET', '/api/wallets');
    assert.equal(others.length, 0);
    const { id, uid, updated_at, ...rest } = wallet;
    assert.match(uid, UUID);
    assert.deepEqual(rest, {
      name: 'Tiền mặt', type: 'cash', icon: '💵', color: '#22c55e', initial_balance: 0, sort_order: 0,
      archived: false, include_in_total: true, balance: 1_000_000_000_000 - 45_000 - 1 - 700_000,
    });

    const { items, total, sum_income, sum_expense } = await api.ok('GET', '/api/transactions');
    assert.deepEqual([total, sum_income, sum_expense], [4, 1e12, 745_001]);
    for (const t of items) {
      assert.match(t.uid, UUID);
      assert.deepEqual([t.wallet_id, t.to_wallet_id, t.pending, t.recurring_id, t.import_key, t.updated_at], [id, null, false, null, null, t.created_at]);
    }
    assert.equal(new Set(items.map((t) => t.uid)).size, 4);
    assert.deepEqual(await api.ok('GET', '/api/budgets?month=2023-12'), [
      { category_id: 5, monthly_limit: 3_000_000, spent: 45_000 }, { category_id: 12, monthly_limit: 7, spent: 0 }]);
    assert.equal((await api.ok('GET', '/api/reports/summary?month=2024-02')).balance, 999_999_999_999);

    // Thứ tự danh mục người dùng đang thấy ở bản 1 (theo tên) không đổi.
    const categories = await api.ok('GET', '/api/categories');
    assert.deepEqual(categories.map((c) => c.id), [5, 12, 3, 9]);

    // Mã đã xoá ở bản 1 vẫn không được cấp lại.
    const tx = await api.ok('POST', '/api/transactions', { date: '2024-04-01', type: 'expense', amount: 1, category_id: 3 }, 201);
    assert.equal(tx.id, 901);
    const category = await api.ok('POST', '/api/categories', { name: 'Mới', type: 'income', color: '#123456', icon: '🎁' }, 201);
    assert.equal(category.id, 41);
  } finally {
    await api.stop();
  }

  const uids = (db2) => db2.prepare('SELECT uid FROM transactions ORDER BY id').all().map((r) => r.uid);
  const again = openDb(path);
  const saved = uids(again);
  again.close();
  const third = openDb(path);
  assert.deepEqual(uids(third), saved, 'mở lại không sinh uid mới');
  assert.equal(third.prepare('SELECT COUNT(*) AS n FROM wallets').get().n, 1);
  third.close();
});

it('nâng cấp lỗi giữa chừng thì file bản 1 còn nguyên và vẫn đọc được', () => {
  const { path, db: old } = createV1('hong.db');
  // Liên kết hỏng chỉ có thể do công cụ ngoài gây ra.
  old.exec('PRAGMA foreign_keys = OFF; INSERT INTO budgets VALUES (777, 5);');
  const expected = old.prepare(V1_TRANSACTIONS).all();
  old.close();
  const bytes = readFileSync(path);
  assert.throws(() => openDb(path), /File được giữ nguyên/);
  assert.deepEqual(readFileSync(path), bytes);
  const db = new DatabaseSync(path);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
  assert.deepEqual(db.prepare(V1_TRANSACTIONS).all(), expected);
  db.close();
});

const bakOf = (path) => `${path}.truoc-nang-cap-v1.bak`;

it('chép file trước khi nâng cấp; mở lại hoặc đã có bản chép thì không ghi đè', () => {
  const { path, db: old } = createV1('chep.db');
  const read = (db) => [V1_TRANSACTIONS, V1_CATEGORIES, V1_BUDGETS, 'SELECT * FROM sqlite_sequence ORDER BY name', 'PRAGMA user_version']
    .map((sql) => db.prepare(sql).all());
  const expected = read(old);
  old.close();
  openDb(path).close();
  const copy = new DatabaseSync(bakOf(path), { readOnly: true });
  assert.deepEqual(read(copy), expected);
  copy.close();
  assert.ok(!existsSync(`${bakOf(path)}.tmp`));
  const bytes = readFileSync(bakOf(path));
  openDb(path).close();
  assert.deepEqual(readFileSync(bakOf(path)), bytes);

  const second = createV1('chep2.db');
  second.db.close();
  writeFileSync(bakOf(second.path), 'bản cũ');
  openDb(second.path).close();
  assert.equal(readFileSync(bakOf(second.path), 'utf8'), 'bản cũ');
});

it('mở DB bản 2: giữ nguyên mọi dòng của mọi bảng, thêm import_key rỗng, có bản chép', () => {
  const path = join(dir, 'v2.db');
  const old = new DatabaseSync(path);
  old.exec(readFileSync(new URL('./schema-v2.sql', import.meta.url), 'utf8'));
  old.exec(`
    INSERT INTO wallets VALUES (1, 'w1', 'Tiền mặt', 'cash', '💵', '#111111', -5, 0, 0, 1, 'x'), (4, 'w4', 'VCB', 'bank', '🏦', '#222222', 7, 1, 1, 0, 'x');
    INSERT INTO categories VALUES (2, 'c2', 'Ăn', 'expense', '#333333', '🍜', 3, 1, 'x');
    INSERT INTO recurring VALUES (3, 'r3', 'expense', 9, 2, 1, NULL, 'n', 'monthly', 1, '2024-01-31', NULL, 5, 'confirm', 1, '2024-01-31', 1, 'x');
    INSERT INTO transactions (id, uid, date, type, amount, category_id, wallet_id, to_wallet_id, note, pending, recurring_id, occurrence_date, created_at, updated_at, deleted_at) VALUES
      (1, 't1', '2024-01-01', 'expense', 1000000000000, 2, 1, NULL, 'a', 0, NULL, NULL, 'x', 'y', NULL),
      (5, 't5', '2024-01-02', 'transfer', 6, NULL, 1, 4, '', 0, NULL, NULL, 'x', 'y', '2999-01-01T00:00:00.000Z'),
      (6, 't6', '2024-01-31', 'expense', 9, 2, 1, NULL, 'n', 1, 3, '2024-01-31', 'x', 'y', NULL),
      (7, 't7', '2024-01-03', 'adjustment', -8, NULL, 4, NULL, '', 0, NULL, NULL, 'x', 'y', NULL);
    INSERT INTO budgets VALUES (2, 11);
    INSERT INTO budget_total VALUES (1, 12);
    DELETE FROM transactions WHERE id = 7;`);
  const tables = ['wallets', 'categories', 'recurring', 'transactions', 'budgets', 'budget_total', 'sqlite_sequence'];
  const read = (db) => tables.map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all().map((row) => ({ ...row })));
  const expected = read(old);
  assert.equal(expected[3].length, 3);
  old.close();

  const db = openDb(path);
  const actual = read(db);
  actual[3] = actual[3].map(({ import_key, ...rest }) => {
    assert.equal(import_key, null);
    return rest;
  });
  assert.deepEqual(actual, expected);
  assert.deepEqual(db.prepare('SELECT * FROM import_keys').all(), []);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 3);
  db.close();
  const copy = new DatabaseSync(`${path}.truoc-nang-cap-v2.bak`, { readOnly: true });
  assert.deepEqual(read(copy), expected);
  assert.equal(copy.prepare('PRAGMA user_version').get().user_version, 2);
  copy.close();
});

it('không chép được thì dừng, không nâng cấp', () => {
  const { path, db: old } = createV1('khongchep.db');
  old.close();
  const bytes = readFileSync(path);
  mkdirSync(`${bakOf(path)}.tmp`); // chỗ ghi bản chép bị một thư mục chiếm
  assert.throws(() => openDb(path), /không tạo được bản sao dự phòng/);
  assert.deepEqual(readFileSync(path), bytes);
  assert.ok(!existsSync(bakOf(path)));
});

it('DB mới tạo không sinh bản chép', () => {
  openDb(join(dir, 'moitinh.db')).close();
  assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith('moitinh')), ['moitinh.db']);
});

it('DB bản 1 rỗng và DB phiên bản mới hơn', () => {
  const path = join(dir, 'rong.db');
  const old = new DatabaseSync(path);
  old.exec(V1_SCHEMA);
  old.close();
  const db = openDb(path);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM categories').get().n, 13);
  db.exec('PRAGMA user_version = 4');
  db.close();
  assert.throws(() => openDb(path), /phiên bản mới hơn/);
});

it('khởi động dọn thùng rác quá 30 ngày, giữ mục mới hơn', () => {
  const { path, db: old } = createV1('rac.db');
  old.close();
  const db = openDb(path);
  const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  db.prepare('UPDATE transactions SET deleted_at = ? WHERE id = 1').run(ago(30.01));
  db.prepare('UPDATE transactions SET deleted_at = ? WHERE id = 4').run(ago(29.99));
  db.close();
  const again = openDb(path);
  assert.deepEqual(again.prepare('SELECT id FROM transactions ORDER BY id').all().map((r) => r.id), [4, 5, 8]);
  again.close();
});
