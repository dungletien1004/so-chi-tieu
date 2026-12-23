import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA_VERSION = 1;

export const DEFAULT_CATEGORIES = [
  ['Ăn uống', 'expense', '#ef4444', '🍜'],
  ['Đi lại', 'expense', '#f97316', '🛵'],
  ['Nhà ở', 'expense', '#8b5cf6', '🏠'],
  ['Hoá đơn', 'expense', '#0ea5e9', '🧾'],
  ['Mua sắm', 'expense', '#ec4899', '🛒'],
  ['Giải trí', 'expense', '#eab308', '🎬'],
  ['Sức khoẻ', 'expense', '#14b8a6', '💊'],
  ['Giáo dục', 'expense', '#3b82f6', '📚'],
  ['Khác', 'expense', '#64748b', '📦'],
  ['Lương', 'income', '#22c55e', '💰'],
  ['Thưởng', 'income', '#84cc16', '🎁'],
  ['Đầu tư', 'income', '#10b981', '📈'],
  ['Thu khác', 'income', '#6b7280', '💵'],
];

export function defaultDbPath() {
  return process.env.DB_PATH
    || resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'sochitieu.db');
}

/** Chuẩn hoá để so sánh không phân biệt hoa thường, đúng cả với chữ có dấu. */
export const foldText = (s) => String(s ?? '').normalize('NFC').toLocaleLowerCase('vi');

/** Chạy fn trong một transaction SQL; có lỗi thì rollback toàn bộ. */
export function inTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    if (db.isTransaction !== false) db.exec('ROLLBACK');
    throw err;
  }
}

export function openDb(path = defaultDbPath()) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  // LIKE/lower() của SQLite chỉ hiểu ASCII nên cần hàm riêng cho tiếng Việt.
  db.function('fold', { deterministic: true }, foldText);
  migrate(db);
  return db;
}

function migrate(db) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version > SCHEMA_VERSION) {
    throw new Error(`Cơ sở dữ liệu thuộc phiên bản mới hơn (${version}) so với ứng dụng (${SCHEMA_VERSION}).`);
  }
  inTransaction(db, () => {
    if (version < 1) {
      // AUTOINCREMENT để mã đã xoá không được cấp lại: tab cũ còn giữ mã đó sẽ sửa/xoá nhầm mục mới.
      db.exec(`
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
        PRAGMA user_version = 1;
      `);
    }
    if (db.prepare('SELECT COUNT(*) AS n FROM categories').get().n === 0) {
      const insert = db.prepare('INSERT INTO categories (name, type, color, icon) VALUES (?, ?, ?, ?)');
      for (const row of DEFAULT_CATEGORIES) insert.run(...row);
    }
  });
}
