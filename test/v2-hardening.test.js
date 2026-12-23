// Các lỗi tìm thấy ở vòng rà soát độc lập phần phiên bản 2.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, it } from 'node:test';
import { openDb } from '../server/db.js';
import { expectError, startApi } from './helpers.js';

let api;
let ok;
let call;
beforeEach(async () => {
  api = await startApi();
  ({ ok, call } = api);
});
afterEach(() => api.stop());

const HALF = '\ud83c'; // nửa đầu của một emoji, còn lại khi chuỗi bị cắt theo độ dài
const OTHER_HALF = '\ud83d';
const HEAD = 'date,type,category,amount,note,wallet,to_wallet\n';
const counts = ({ imported, skipped }) => ({ imported, skipped });
const snapshot = async () => {
  const { exported_at, ...rest } = await ok('GET', '/api/backup');
  return rest;
};

it('khoá sao kê có emoji bị cắt đôi: không nhập trùng khi force, không báo nhầm là đã xoá', async () => {
  const key = `sk1|${'a'.repeat(20)}${HALF}`;
  const items = [{ date: '2024-01-01', type: 'expense', amount: 5, category_id: 1, import_key: key }];
  assert.deepEqual(counts(await ok('POST', '/api/transactions/import', { items })), { imported: 1, skipped: 0 });
  assert.deepEqual(await ok('POST', '/api/transactions/import/check', { keys: [key] }), { existing: [key], deleted: [] });
  assert.deepEqual(counts(await ok('POST', '/api/transactions/import', { items, force: true })), { imported: 0, skipped: 1 });
});

it('CSV và file sao lưu có tên chứa nửa emoji: không 500', async () => {
  const csv = `${HEAD}2024-01-01,expense,U${HALF},5,,Y${HALF},\n2024-01-01,expense,U${OTHER_HALF},5,,Y${OTHER_HALF},\n`;
  assert.equal((await ok('POST', '/api/import', { csv })).imported, 2);
  assert.deepEqual((await ok('GET', '/api/wallets')).map((w) => [w.name, w.balance]), [['Tiền mặt', 0], ['Y\ufffd', -10]]);

  const backup = await snapshot();
  const [w] = backup.wallets;
  const uid = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  const wallets = [w, { ...w, id: 8, uid: uid(1), name: `A${HALF}` }, { ...w, id: 9, uid: uid(2), name: `A${OTHER_HALF}` }];
  await expectError(call('POST', '/api/restore', { ...backup, transactions: [], import_keys: [], wallets }), 400, 'VALIDATION', 'wallets[2].name');
  assert.deepEqual(await snapshot(), backup);
});

it('sao lưu có `type` là đối tượng: 400, không 500', async () => {
  const backup = await snapshot();
  backup.categories[0].type = { toString: 1 };
  await expectError(call('POST', '/api/restore', backup), 400, 'VALIDATION', 'categories[0].type');
});

it('CSV có rất nhiều danh mục và ví mới: thời gian không tăng theo bình phương', async () => {
  const count = 15_000;
  const csv = HEAD + Array.from({ length: count }, (_, i) => `2024-01-01,expense,c${i},5,,v${i},\n`).join('');
  const started = performance.now();
  assert.equal((await ok('POST', '/api/import', { csv })).imported, count);
  // Trước khi sửa: ~14 giây. Ngưỡng rộng để máy chậm không báo sai.
  assert.ok(performance.now() - started < 5000);
  const wallets = await ok('GET', '/api/wallets');
  assert.deepEqual(wallets.map((w) => w.sort_order), wallets.map((_, i) => i));
  assert.deepEqual([wallets[1].name, wallets.at(-1).name], ['v0', `v${count - 1}`]);
});

it('sao lưu của 100.000 giao dịch có khoá sao kê (hơn 32 MB) phục hồi lại được', async () => {
  const { db } = api;
  db.exec(`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100000)
    INSERT INTO transactions (uid, date, type, amount, category_id, wallet_id, note, created_at, updated_at, import_key)
    SELECT printf('00000000-0000-4000-8000-%012d', i), '2024-01-01', 'expense', 1, 1, 1, 'ghi chú',
           '2024-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z', printf('sk1|tai-khoan|ma-giao-dich-%d|2024-01-01|-1|', i) FROM n;
    INSERT INTO import_keys SELECT import_key, created_at FROM transactions;`);
  const backup = await ok('GET', '/api/backup');
  const body = JSON.stringify(backup);
  assert.ok(Buffer.byteLength(body) > 32 * 1024 * 1024);
  assert.equal((await ok('POST', '/api/restore', body)).transactions, 100_000);
  assert.equal((await ok('GET', '/api/wallets'))[0].balance, -100_000);
});

it('hai tab gọi run cùng lúc: không sinh trùng', async () => {
  await ok('POST', '/api/recurring', { type: 'expense', amount: 1, category_id: 1, freq: 'daily', interval: 1, start_date: '2024-01-01', mode: 'auto' }, 201);
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) => ok('POST', '/api/recurring/run', { today: i % 2 ? '2024-01-31' : '2024-01-20' })));
  assert.equal(results.reduce((n, r) => n + r.created, 0), 31);
  assert.equal(new Set((await snapshot()).transactions.map((t) => t.occurrence_date)).size, 31);
});

it('quay về bản cũ, ghi thêm, rồi nâng cấp lần nữa: dữ liệu mới cũng có bản chép', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sochitieu-'));
  try {
    const path = join(dir, 'a.db');
    const make = (names) => {
      rmSync(path, { force: true });
      const db = new DatabaseSync(path);
      db.exec(readFileSync(new URL('./schema-v2.sql', import.meta.url), 'utf8'));
      const add = db.prepare("INSERT INTO wallets (uid, name, type, icon, color, sort_order, updated_at) VALUES (?, ?, 'cash', 'x', 'x', 0, 'x')");
      for (const name of names) add.run(name, name);
      db.close();
      openDb(path).close();
    };
    const copies = () => readdirSync(dir).filter((f) => f !== 'a.db').sort().map((f) => {
      const db = new DatabaseSync(join(dir, f), { readOnly: true });
      const n = db.prepare('SELECT COUNT(*) AS n FROM wallets').get().n;
      db.close();
      return [f, n];
    });
    make(['A']);
    make(['A', 'B']);
    const expected = [['a.db.truoc-nang-cap-v2.2.bak', 2], ['a.db.truoc-nang-cap-v2.bak', 1]];
    assert.deepEqual(copies(), expected);
    // Đúng dữ liệu đã có bản chép thì không đẻ thêm file.
    make(['A', 'B']);
    assert.deepEqual(copies(), expected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
