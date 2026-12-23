-- Schema bản 2 đúng như đã phát hành (trích từ một DB do bản đó tạo). Không sửa file này.
CREATE TABLE budgets (
      category_id   INTEGER PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE,
      monthly_limit INTEGER NOT NULL CHECK (typeof(monthly_limit) = 'integer' AND monthly_limit > 0)
    );
CREATE TABLE wallets (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      uid              TEXT NOT NULL UNIQUE,
      name             TEXT NOT NULL UNIQUE,
      type             TEXT NOT NULL CHECK (type IN ('cash', 'bank', 'ewallet', 'card', 'other')),
      icon             TEXT NOT NULL,
      color            TEXT NOT NULL,
      initial_balance  INTEGER NOT NULL DEFAULT 0 CHECK (typeof(initial_balance) = 'integer'),
      sort_order       INTEGER NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
      include_in_total INTEGER NOT NULL DEFAULT 1 CHECK (include_in_total IN (0, 1)),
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
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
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
CREATE TABLE "categories" (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      uid        TEXT NOT NULL UNIQUE,
      name       TEXT NOT NULL,
      type       TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      color      TEXT NOT NULL,
      icon       TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
      updated_at TEXT NOT NULL,
      UNIQUE (name, type)
    );
CREATE TABLE "transactions" (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      uid             TEXT NOT NULL UNIQUE,
      date            TEXT NOT NULL,
      type            TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer', 'adjustment')),
      amount          INTEGER NOT NULL CHECK (typeof(amount) = 'integer'),
      category_id     INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
      wallet_id       INTEGER NOT NULL REFERENCES wallets(id) ON DELETE RESTRICT,
      to_wallet_id    INTEGER REFERENCES wallets(id) ON DELETE RESTRICT,
      note            TEXT NOT NULL DEFAULT '',
      pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1)),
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
CREATE INDEX idx_transactions_date ON transactions(date);
CREATE INDEX idx_transactions_category ON transactions(category_id, date);
CREATE INDEX idx_transactions_wallet ON transactions(wallet_id);
CREATE INDEX idx_transactions_to_wallet ON transactions(to_wallet_id) WHERE to_wallet_id IS NOT NULL;
CREATE INDEX idx_transactions_recurring ON transactions(recurring_id) WHERE recurring_id IS NOT NULL;
CREATE INDEX idx_transactions_deleted ON transactions(deleted_at) WHERE deleted_at IS NOT NULL;
PRAGMA user_version = 2;
