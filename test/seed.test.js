import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'node:test';
import { isDate, today } from '../server/dates.js';
import { DEFAULT_CATEGORIES, openDb } from '../server/db.js';
import { findAll, findById } from '../server/records.js';
import { nextDate } from '../server/schedule.js';
import { seedDb } from '../server/seed.js';
import { checkTransaction } from '../server/validate.js';

it('dữ liệu mẫu hợp lệ, kết thúc đúng hôm nay, trải 7 tháng dương lịch', () => {
  for (const day of [today(), '2025-03-01', '2024-02-29']) {
    const db = openDb(':memory:');
    const result = seedDb(db, { today: day });
    const rows = db.prepare('SELECT * FROM transactions').all();
    assert.equal(rows.length, result.transactions);
    assert.ok(rows.length > 300);
    assert.equal(result.budgets, 5);
    const refs = { findCategory: (id) => findById(db, 'categories', id), hasWallet: (id) => Boolean(findById(db, 'wallets', id)) };
    for (const row of rows) assert.deepEqual(checkTransaction(row, refs).fields, {});
    assert.equal(rows.filter((r) => r.type === 'transfer').length, 14);
    assert.deepEqual([result.wallets, findAll(db, 'wallets').length], [3, 3]);
    const rules = findAll(db, 'recurring');
    assert.equal(rules.length, 4);
    // Kỳ đầu sau hôm nay: chạy định kỳ ngay sau khi seed không được sinh trùng với giao dịch mẫu.
    for (const rule of rules) assert.ok(isDate(nextDate(rule)) && nextDate(rule) > day);
    assert.ok(rows.every((r) => isDate(r.date) && r.date <= day));
    assert.ok(rows.some((r) => r.date === day));
    assert.equal(new Set(rows.map((r) => r.date.slice(0, 7))).size, 7);
    db.close();
  }
});

it('từ chối khi đã có giao dịch; force thì thêm mà không xoá', () => {
  const db = openDb(':memory:');
  const { transactions } = seedDb(db);
  const total = () => db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n;
  assert.throws(() => seedDb(db), /--force/);
  assert.equal(total(), transactions);
  seedDb(db, { force: true });
  assert.equal(total(), transactions * 2);
  assert.deepEqual(['wallets', 'recurring'].map((table) => findAll(db, table).length), [3, 4]);
  db.close();
});

it('chạy bằng dòng lệnh trên file DB; mở lại không seed lại danh mục', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sochitieu-'));
  try {
    const path = join(dir, 'con', 'a.db');
    const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../server/seed.js', import.meta.url)), ...args], {
      env: { ...process.env, DB_PATH: path }, encoding: 'utf8',
    });
    assert.equal(run().status, 0);
    const again = run();
    assert.equal(again.status, 1);
    assert.match(again.stderr, /--force/);
    assert.equal(run('--force').status, 0);
    const db = openDb(path);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM categories').get().n, DEFAULT_CATEGORIES.length);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
