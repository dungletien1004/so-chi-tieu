import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { inserter, nowIso } from './records.js';

const SCHEMA_VERSION = 3;
const TRASH_DAYS = 30;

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

/** Ví có sẵn: DB mới, DB nâng cấp từ bản 1, và khi phục hồi bản sao lưu bản 1. */
export const DEFAULT_WALLET = {
  name: 'Tiền mặt', type: 'cash', icon: '💵', color: '#22c55e',
  initial_balance: 0, sort_order: 0, archived: false, include_in_total: true,
};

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

/** Xoá hẳn những mục nằm trong thùng rác quá 30 ngày. */
export function purgeTrash(db) {
  const cutoff = new Date(Date.now() - TRASH_DAYS * 86_400_000).toISOString();
  db.prepare('DELETE FROM transactions WHERE deleted_at < ?').run(cutoff);
}

export function openDb(path = defaultDbPath()) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    // LIKE/lower() của SQLite chỉ hiểu ASCII nên cần hàm riêng cho tiếng Việt.
    db.function('fold', { deterministic: true }, foldText);
    migrate(db, path);
    purgeTrash(db);
  } catch (err) {
    db.close();
    throw err;
  }
  return db;
}

/**
 * Chép file DB trước khi nâng cấp, để còn đường lui nếu người dùng cần chạy lại bản ứng dụng cũ.
 * Gọi khi `migrate` đang giữ khoá ghi, nên bản chép đúng bằng dữ liệu sắp được nâng cấp.
 * Bản chép có từ trước không bao giờ bị ghi đè. Nếu nó khác dữ liệu hiện tại (người dùng đã quay về bản cũ, ghi thêm,
 * rồi nâng cấp lần nữa) thì bản mới mang số: `.2.bak`, `.3.bak`…
 */
function copyBeforeUpgrade(path, version) {
  const base = `${path}.truoc-nang-cap-v${version}`;
  const target = `${base}.bak`;
  // Ghi ra tên tạm rồi mới đổi tên: bản chép dở dang không được mang tên của bản chép hoàn chỉnh.
  const partial = `${target}.tmp`;
  try {
    rmSync(partial, { force: true });
    const source = new DatabaseSync(path, { readOnly: true });
    try {
      source.prepare('VACUUM INTO ?').run(partial);
    } finally {
      source.close();
    }
    const file = openSync(partial, 'r+');
    try {
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    const bytes = readFileSync(partial);
    let free = target;
    for (let n = 2; existsSync(free); n++) {
      if (readFileSync(free).equals(bytes)) {
        rmSync(partial);
        return;
      }
      free = `${base}.${n}.bak`;
    }
    renameSync(partial, free);
  } catch (cause) {
    throw new Error(
      `Chưa nâng cấp dữ liệu vì không tạo được bản sao dự phòng: ${target}\nFile được giữ nguyên. Hãy kiểm tra dung lượng trống và quyền ghi của thư mục rồi chạy lại.`,
      { cause });
  }
}

function migrate(db, path) {
  // Dựng lại bảng cha khi khoá ngoại đang bật sẽ xoá lan sang budgets. SQLite chỉ cho đổi cờ này ngoài transaction.
  db.exec('PRAGMA foreign_keys = OFF');
  inTransaction(db, () => {
    // Đọc phiên bản sau khi đã giữ khoá ghi: tiến trình khác có thể vừa nâng cấp xong.
    const { user_version: version } = db.prepare('PRAGMA user_version').get();
    if (version > SCHEMA_VERSION) {
      throw new Error(`Cơ sở dữ liệu thuộc phiên bản mới hơn (${version}) so với ứng dụng (${SCHEMA_VERSION}).`);
    }
    if (version > 0 && version < SCHEMA_VERSION && path !== ':memory:') copyBeforeUpgrade(path, version);
    if (version < 1) createV1(db);
    if (version < 2) upgradeToV2(db);
    if (version < 3) upgradeToV3(db);
    if (db.prepare('SELECT COUNT(*) AS n FROM categories').get().n === 0) seedCategories(db);
  });
  db.exec('PRAGMA foreign_keys = ON');
}

function seedCategories(db) {
  const insert = inserter(db, 'categories');
  const updated_at = nowIso();
  const counts = { income: 0, expense: 0 };
  for (const [name, type, color, icon] of DEFAULT_CATEGORIES) {
    insert({ name, type, color, icon, sort_order: counts[type]++, hidden: false, updated_at });
  }
}

// AUTOINCREMENT để mã đã xoá không được cấp lại: tab cũ còn giữ mã đó sẽ sửa/xoá nhầm mục mới.
function createV1(db) {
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

const bool = (name, fallback) => `${name} INTEGER NOT NULL DEFAULT ${fallback} CHECK (${name} IN (0, 1))`;

/** Ví, chuyển khoản, thùng rác, định kỳ. Chạy bên trong transaction của migrate(), lúc khoá ngoại đang tắt. */
function upgradeToV2(db) {
  db.function('new_uid', () => randomUUID());
  db.exec(`
    CREATE TABLE wallets (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      uid              TEXT NOT NULL UNIQUE,
      name             TEXT NOT NULL UNIQUE,
      type             TEXT NOT NULL CHECK (type IN ('cash', 'bank', 'ewallet', 'card', 'other')),
      icon             TEXT NOT NULL,
      color            TEXT NOT NULL,
      initial_balance  INTEGER NOT NULL DEFAULT 0 CHECK (typeof(initial_balance) = 'integer'),
      sort_order       INTEGER NOT NULL,
      ${bool('archived', 0)},
      ${bool('include_in_total', 1)},
      updated_at       TEXT NOT NULL
    );
    CREATE TABLE recurring (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      uid             TEXT NOT NULL UNIQUE,
      type            TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
      amount          INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount > 0),
      category_id     INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
      wallet_id       INTEGER NOT NULL REFERENCES wallets(id) ON DELETE RESTRICT,
      to_wallet_id    INTEGER REFERENCES wallets(id) ON DELETE RESTRICT,
      note            TEXT NOT NULL DEFAULT '',
      freq            TEXT NOT NULL CHECK (freq IN ('daily', 'weekly', 'monthly', 'yearly')),
      interval        INTEGER NOT NULL CHECK (interval BETWEEN 1 AND 365),
      start_date      TEXT NOT NULL,
      end_date        TEXT,
      max_count       INTEGER CHECK (max_count BETWEEN 1 AND 1000),
      mode            TEXT NOT NULL CHECK (mode IN ('auto', 'confirm')),
      ${bool('active', 1)},
      last_generated  TEXT,
      generated_count INTEGER NOT NULL DEFAULT 0,
      updated_at      TEXT NOT NULL,
      CHECK (CASE type
        WHEN 'transfer' THEN category_id IS NULL AND to_wallet_id IS NOT NULL AND to_wallet_id <> wallet_id
        ELSE category_id IS NOT NULL AND to_wallet_id IS NULL END)
    );
    CREATE TABLE budget_total (
      id            INTEGER PRIMARY KEY CHECK (id = 1),
      monthly_limit INTEGER NOT NULL CHECK (typeof(monthly_limit) = 'integer' AND monthly_limit > 0)
    );
    CREATE TABLE categories_v2 (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      uid        TEXT NOT NULL UNIQUE,
      name       TEXT NOT NULL,
      type       TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      color      TEXT NOT NULL,
      icon       TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      ${bool('hidden', 0)},
      updated_at TEXT NOT NULL,
      UNIQUE (name, type)
    );
    CREATE TABLE transactions_v2 (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      uid             TEXT NOT NULL UNIQUE,
      date            TEXT NOT NULL,
      type            TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer', 'adjustment')),
      amount          INTEGER NOT NULL CHECK (typeof(amount) = 'integer'),
      category_id     INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
      wallet_id       INTEGER NOT NULL REFERENCES wallets(id) ON DELETE RESTRICT,
      to_wallet_id    INTEGER REFERENCES wallets(id) ON DELETE RESTRICT,
      note            TEXT NOT NULL DEFAULT '',
      ${bool('pending', 0)},
      recurring_id    INTEGER REFERENCES recurring(id) ON DELETE RESTRICT,
      occurrence_date TEXT,
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL,
      deleted_at      TEXT,
      CHECK (CASE type
        WHEN 'transfer' THEN amount > 0 AND category_id IS NULL AND to_wallet_id IS NOT NULL AND to_wallet_id <> wallet_id
        WHEN 'adjustment' THEN amount <> 0 AND category_id IS NULL AND to_wallet_id IS NULL
        ELSE amount > 0 AND category_id IS NOT NULL AND to_wallet_id IS NULL END)
    );
  `);
  const now = nowIso();
  const walletId = inserter(db, 'wallets')({ ...DEFAULT_WALLET, updated_at: now });
  // sort_order bằng nhau thì sắp theo tên, tức là giữ đúng thứ tự người dùng đang thấy ở bản 1.
  db.prepare(`
    INSERT INTO categories_v2 (id, uid, name, type, color, icon, sort_order, hidden, updated_at)
    SELECT id, new_uid(), name, type, color, icon, 0, 0, ? FROM categories`).run(now);
  db.prepare(`
    INSERT INTO transactions_v2 (id, uid, date, type, amount, category_id, wallet_id, note, created_at, updated_at)
    SELECT id, new_uid(), date, type, amount, category_id, ?, note, created_at, created_at FROM transactions`).run(walletId);

  for (const [table, columns] of [
    ['categories', 'id, name, type, color, icon'],
    ['transactions', 'id, date, type, amount, category_id, note, created_at'],
  ]) {
    assertSameRows(db, table, `${table}_v2`, columns);
    // Bỏ bảng cũ là mất mốc AUTOINCREMENT của nó, nên phải chuyển sang bảng mới.
    const seq = db.prepare('SELECT seq FROM sqlite_sequence WHERE name = ?').get(table)?.seq ?? 0;
    db.exec(`DROP TABLE ${table}; ALTER TABLE ${table}_v2 RENAME TO ${table};`);
    db.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(table);
    db.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(table, seq);
  }
  db.exec(`
    CREATE INDEX idx_transactions_date ON transactions(date);
    CREATE INDEX idx_transactions_category ON transactions(category_id, date);
    CREATE INDEX idx_transactions_wallet ON transactions(wallet_id);
    CREATE INDEX idx_transactions_to_wallet ON transactions(to_wallet_id) WHERE to_wallet_id IS NOT NULL;
    CREATE INDEX idx_transactions_recurring ON transactions(recurring_id) WHERE recurring_id IS NOT NULL;
    CREATE INDEX idx_transactions_deleted ON transactions(deleted_at) WHERE deleted_at IS NOT NULL;
  `);
  if (db.prepare('PRAGMA foreign_key_check').all().length > 0) {
    throw new Error('Không nâng cấp được: dữ liệu có liên kết hỏng. File được giữ nguyên.');
  }
  db.exec('PRAGMA user_version = 2');
}

/** Khoá chống trùng của giao dịch nhập từ sao kê ngân hàng. */
function upgradeToV3(db) {
  db.exec(`
    ALTER TABLE transactions ADD COLUMN import_key TEXT;
    CREATE TABLE import_keys (
      key        TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    ) WITHOUT ROWID;
    PRAGMA user_version = 3;
  `);
}

function assertSameRows(db, before, after, columns) {
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  const lost = db.prepare(`SELECT ${columns} FROM ${before} EXCEPT SELECT ${columns} FROM ${after}`).all().length;
  if (lost > 0 || count(before) !== count(after)) {
    throw new Error('Không nâng cấp được: dữ liệu sau nâng cấp không khớp. File được giữ nguyên.');
  }
}
