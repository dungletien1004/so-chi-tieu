import { randomUUID } from 'node:crypto';

/** Mọi trường của từng bảng, đúng thứ tự trả ra API và ghi vào bản sao lưu. */
export const COLUMNS = {
  wallets: ['id', 'uid', 'name', 'type', 'icon', 'color', 'initial_balance', 'sort_order', 'archived', 'include_in_total', 'updated_at'],
  categories: ['id', 'uid', 'name', 'type', 'color', 'icon', 'sort_order', 'hidden', 'updated_at'],
  transactions: ['id', 'uid', 'date', 'type', 'amount', 'category_id', 'wallet_id', 'to_wallet_id', 'note', 'pending',
    'recurring_id', 'occurrence_date', 'import_key', 'created_at', 'updated_at', 'deleted_at'],
  recurring: ['id', 'uid', 'type', 'amount', 'category_id', 'wallet_id', 'to_wallet_id', 'note', 'freq', 'interval',
    'start_date', 'end_date', 'max_count', 'mode', 'active', 'last_generated', 'generated_count', 'updated_at'],
};
// SQLite không có kiểu boolean: cột lưu 0/1, API trả true/false.
const BOOLEANS = ['archived', 'include_in_total', 'hidden', 'pending', 'active'];

/** Điều kiện SQL của giao dịch được tính vào danh sách, số dư, ngân sách, báo cáo và CSV. */
export const LIVE = 'deleted_at IS NULL AND pending = 0';

export const nowIso = () => new Date().toISOString();

export function toRecord(row) {
  if (!row) return undefined;
  const record = { ...row };
  for (const key of BOOLEANS) if (key in record) record[key] = record[key] === 1;
  return record;
}

/** `rest` là phần SQL cố định sau tên bảng (WHERE/ORDER BY), giá trị luôn đi qua `params`. */
export const findAll = (db, table, rest = '', ...params) =>
  db.prepare(`SELECT ${COLUMNS[table].join(', ')} FROM ${table} ${rest}`).all(...params).map(toRecord);

export const findById = (db, table, id) =>
  toRecord(db.prepare(`SELECT ${COLUMNS[table].join(', ')} FROM ${table} WHERE id = ?`).get(id));

/** Như findById nhưng chuẩn bị câu lệnh một lần, dùng khi tra nhiều mã. */
export function finder(db, table) {
  const statement = db.prepare(`SELECT ${COLUMNS[table].join(', ')} FROM ${table} WHERE id = ?`);
  return (id) => toRecord(statement.get(id));
}

const toSql = (v) => (typeof v === 'boolean' ? Number(v) : v ?? null);

/** Trả hàm thêm một bản ghi và cho lại mã của nó; `uid` tự sinh khi không truyền. */
export function inserter(db, table) {
  const columns = COLUMNS[table];
  const statement = db.prepare(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`);
  return (record) => Number(statement.run(
    ...columns.map((c) => toSql(c === 'uid' ? record.uid ?? randomUUID() : record[c]))).lastInsertRowid);
}

/** Tên cột trong `changes` luôn do mã nguồn đặt, không lấy từ người dùng. */
export function updateById(db, table, id, changes) {
  const entries = Object.entries({ ...changes, updated_at: nowIso() });
  db.prepare(`UPDATE ${table} SET ${entries.map(([c]) => `${c} = ?`).join(', ')} WHERE id = ?`)
    .run(...entries.map(([, v]) => toSql(v)), id);
}

/** Mục mới nằm cuối danh sách. Danh mục xếp riêng theo từng type. */
export function nextSortOrder(db, table, type) {
  const { n } = type === undefined
    ? db.prepare(`SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM ${table}`).get()
    : db.prepare(`SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM ${table} WHERE type = ?`).get(type);
  return n;
}

/** Gán sort_order = vị trí trong `ids`; chỉ ghi những mục thực sự đổi chỗ. */
export function applyOrder(db, table, ids) {
  const update = db.prepare(`UPDATE ${table} SET sort_order = ?, updated_at = ? WHERE id = ? AND sort_order <> ?`);
  const now = nowIso();
  ids.forEach((id, i) => update.run(i, now, id, i));
}

/** Ví dùng khi không chỉ định: ví chưa lưu trữ đứng đầu danh sách. */
export const defaultWallet = (db) =>
  findAll(db, 'wallets', 'WHERE archived = 0 ORDER BY sort_order, id LIMIT 1')[0];

/**
 * Sổ ghi nhớ khoá sao kê đã nhập. Tách khỏi transactions để giao dịch bị xoá hẳn rồi thì kỳ sao kê sau vẫn không nhập lại nó.
 * add() trả true nếu khoá chưa từng có.
 */
export function importKeys(db) {
  const find = db.prepare('SELECT 1 FROM import_keys WHERE key = ?');
  const insert = db.prepare('INSERT INTO import_keys (key, created_at) VALUES (?, ?) ON CONFLICT DO NOTHING');
  return {
    has: (key) => find.get(key) !== undefined,
    add: (key, createdAt) => Number(insert.run(key, createdAt).changes) === 1,
  };
}
