import { foldText, inTransaction } from '../db.js';
import { conflict, invalid, invalidField, notFound } from '../errors.js';
import { findAll, findById, finder, importKeys, inserter, LIVE, nowIso, updateById } from '../records.js';
import {
  checkTransaction, ENTRY_TYPES, entryAmountError, flag, isId, isObject, MAX_IMPORT_KEY, parseImportKey,
  queryDateRange, queryInt, requireObject, throwIfInvalid,
} from '../validate.js';
import { isDate } from '../dates.js';
import { linkRefs } from './wallets.js';

const MAX_BULK = 100_000;
const MAX_IMPORT = 100_000;
const MAX_REPORTED_ERRORS = 20;
const BULK_ACTIONS = ['delete', 'restore', 'set_category', 'set_wallet'];

/** Mọi nơi ngoài thùng rác trả giao dịch không kèm deleted_at. */
export const withoutDeleted = ({ deleted_at: _, ...transaction }) => transaction;

/** Giao dịch không nằm trong thùng rác (kể cả đang chờ xác nhận), hoặc undefined. */
function findActive(db, id) {
  const transaction = findById(db, 'transactions', id);
  return transaction?.deleted_at === null ? transaction : undefined;
}

function requireActive(db, id) {
  const transaction = findActive(db, id);
  if (!transaction) throw notFound('Không tìm thấy giao dịch.');
  return transaction;
}

function list({ db, query }) {
  const fields = {};
  const { from, to } = queryDateRange(query, fields);
  const type = query.get('type') || null;
  if (type && !ENTRY_TYPES.includes(type)) fields.type = `Loại phải là một trong: ${ENTRY_TYPES.join(', ')}.`;
  const categoryId = queryInt(query, 'category_id', { fallback: null, min: 1 }, fields);
  const walletId = queryInt(query, 'wallet_id', { fallback: null, min: 1 }, fields);
  const limit = queryInt(query, 'limit', { fallback: 50, min: 1, max: 500, clamp: true }, fields);
  const offset = queryInt(query, 'offset', { fallback: 0, min: 0 }, fields);
  throwIfInvalid(fields);

  const where = [LIVE];
  const params = [];
  const add = (sql, ...values) => { where.push(sql); params.push(...values); };
  if (from) add('date >= ?', from);
  if (to) add('date <= ?', to);
  if (type) add('type = ?', type);
  if (categoryId) add('category_id = ?', categoryId);
  if (walletId) add('(wallet_id = ? OR to_wallet_id = ?)', walletId, walletId);
  const q = foldText(query.get('q')).trim();
  if (q) add('instr(fold(note), ?) > 0', q);
  // `where` chỉ chứa các mảnh SQL cố định ở trên; mọi giá trị đều đi qua tham số.
  const filter = `WHERE ${where.join(' AND ')}`;

  // TOTAL() trả số thực nên không ném lỗi tràn như SUM() khi tổng cực lớn.
  const totals = db.prepare(`
    SELECT COUNT(*) AS total,
           TOTAL(CASE WHEN type = 'income' THEN amount END) AS sum_income,
           TOTAL(CASE WHEN type = 'expense' THEN amount END) AS sum_expense
    FROM transactions ${filter}`).get(...params);
  const items = findAll(db, 'transactions', `${filter} ORDER BY date DESC, id DESC LIMIT ? OFFSET ?`, ...params, limit, offset);
  return { json: { items: items.map(withoutDeleted), ...totals } };
}

const listPending = ({ db }) => ({
  json: findAll(db, 'transactions', 'WHERE deleted_at IS NULL AND pending = 1 ORDER BY date, id').map(withoutDeleted),
});

function parseBody(body, refs) {
  const { value, fields } = checkTransaction(requireObject(body), refs);
  throwIfInvalid(fields);
  return value;
}

const respond = (db, id) => withoutDeleted(findById(db, 'transactions', id));

function create({ db, body }) {
  const now = nowIso();
  const value = parseBody(body, linkRefs(db));
  const id = inTransaction(db, () => {
    if (value.import_key !== null) importKeys(db).add(value.import_key, now);
    return inserter(db, 'transactions')({ ...value, pending: false, created_at: now, updated_at: now });
  });
  return { status: 201, json: respond(db, id) };
}

function update({ db, id, body }) {
  const current = requireActive(db, id);
  // Không gửi wallet_id thì giữ ví cũ: chuyển sang ví mặc định sẽ âm thầm làm sai số dư hai ví.
  const value = parseBody(body, { ...linkRefs(db, current.wallet_id), importKey: current.import_key });
  inTransaction(db, () => {
    if (value.import_key !== null) importKeys(db).add(value.import_key, nowIso());
    updateById(db, 'transactions', id, value);
  });
  return { json: respond(db, id) };
}

/** Khoá đang gắn với giao dịch chưa bị xoá (kể cả đang chờ xác nhận). */
const liveKeys = (db) => new Set(db.prepare(
  'SELECT import_key FROM transactions WHERE import_key IS NOT NULL AND deleted_at IS NULL').all().map((t) => t.import_key));

/**
 * Khôi phục các khoản này có làm một dòng sao kê được tính hai lần không: khoá đang gắn với giao dịch còn sống
 * (đã nhập lại bằng `force`), hoặc hai khoản cùng khoá được khôi phục một lượt.
 */
export function assertKeysFree(db, transactions) {
  const taken = liveKeys(db);
  let count = 0;
  for (const { import_key: key } of transactions) {
    if (key === null) continue;
    if (taken.has(key)) count++;
    taken.add(key);
  }
  if (count) {
    throw conflict('Không khôi phục được vì sổ đang có một giao dịch khác từ cùng dòng sao kê. Xoá giao dịch đó trước nếu muốn dùng bản này.',
      'IMPORT_KEY_ALIVE', { count });
  }
}

function checkImport({ db, body }) {
  const { keys } = requireObject(body);
  if (!Array.isArray(keys) || keys.length < 1 || keys.length > MAX_IMPORT || !keys.every((k) => k !== null && parseImportKey(k))) {
    throw invalid({ keys: `Phải là danh sách từ 1 đến ${MAX_IMPORT} khoá, mỗi khoá là chuỗi 1 đến ${MAX_IMPORT_KEY} ký tự.` });
  }
  const known = importKeys(db);
  const live = liveKeys(db);
  const existing = keys.filter((key) => known.has(parseImportKey(key)));
  return { json: { existing, deleted: existing.filter((key) => !live.has(parseImportKey(key))) } };
}

/** Tra danh mục và ví một lần cho mỗi mã: một lô có hàng chục nghìn dòng nhưng chỉ vài danh mục. */
function remembered({ findCategory, hasWallet, ...rest }) {
  const once = (find) => {
    const seen = new Map();
    return (id) => { if (!seen.has(id)) seen.set(id, find(id)); return seen.get(id); };
  };
  return { ...rest, findCategory: once(findCategory), hasWallet: once(hasWallet) };
}

/**
 * Nhập một lô giao dịch đọc từ sao kê; khoá đã từng nhập thì bỏ qua, kể cả khi giao dịch đó đã bị xoá.
 * `force`: người dùng chủ động nhập lại những khoản đã xoá, nên chỉ bỏ qua khoá đang có giao dịch mang nó.
 */
function importItems({ db, body }) {
  const { items } = requireObject(body);
  const invalidInput = {};
  const force = flag(body, 'force', false, invalidInput);
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_IMPORT) {
    invalidInput.items = `Phải là danh sách từ 1 đến ${MAX_IMPORT} giao dịch.`;
  }
  throwIfInvalid(invalidInput);
  const refs = remembered(linkRefs(db));
  const errors = [];
  const values = items.map((item, i) => {
    if (!isObject(item)) {
      errors.push([`items[${i}]`, 'Phải là một đối tượng.']);
      return undefined;
    }
    const { value, fields } = checkTransaction(item, refs);
    if (value.import_key === null) fields.import_key = 'Thiếu khoá chống trùng.';
    for (const [name, message] of Object.entries(fields)) errors.push([`items[${i}].${name}`, message]);
    return value;
  });
  if (errors.length > 0) {
    throw invalid(Object.fromEntries(errors.slice(0, MAX_REPORTED_ERRORS)), `Có ${errors.length} lỗi; chưa nhập giao dịch nào.`, 'ITEMS_INVALID', { count: errors.length });
  }

  const ids = inTransaction(db, () => {
    const known = importKeys(db);
    const insert = inserter(db, 'transactions');
    const now = nowIso();
    const taken = force ? liveKeys(db) : new Set();
    const made = [];
    for (const value of values) {
      const isNew = known.add(value.import_key, now);
      if (force ? taken.has(value.import_key) : !isNew) continue;
      taken.add(value.import_key);
      made.push(insert({ ...value, pending: false, created_at: now, updated_at: now }));
    }
    return made;
  });
  return { json: { imported: ids.length, skipped: items.length - ids.length, ids } };
}

/** Khoản chờ xác nhận bị xoá hẳn (bỏ qua kỳ này); còn lại vào thùng rác. */
function discard(db, transaction, now) {
  if (transaction.pending) db.prepare('DELETE FROM transactions WHERE id = ?').run(transaction.id);
  else updateById(db, 'transactions', transaction.id, { deleted_at: now });
}

function remove({ db, id }) {
  discard(db, requireActive(db, id), nowIso());
  return { status: 204 };
}

function bulk({ db, body }) {
  const { ids, action, category_id: categoryId, wallet_id: walletId } = requireObject(body);
  const refs = linkRefs(db);
  const fields = {};
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_BULK || !ids.every(isId)) {
    fields.ids = `Phải là danh sách từ 1 đến ${MAX_BULK} mã giao dịch.`;
  }
  if (!BULK_ACTIONS.includes(action)) fields.action = `Thao tác phải là một trong: ${BULK_ACTIONS.join(', ')}.`;
  const category = action === 'set_category' && isId(categoryId) ? refs.findCategory(categoryId) : undefined;
  if (action === 'set_category' && !category) fields.category_id = 'Danh mục không tồn tại.';
  if (action === 'set_wallet' && !(isId(walletId) && refs.hasWallet(walletId))) fields.wallet_id = 'Ví không tồn tại.';
  const skipMissing = flag(body, 'skip_missing', false, fields);
  throwIfInvalid(fields);

  const affected = inTransaction(db, () => {
    const find = finder(db, 'transactions');
    const found = [...new Set(ids)].map((id) => { const t = find(id); return t && (t.deleted_at !== null) === (action === 'restore') ? t : undefined; });
    const transactions = skipMissing ? found.filter(Boolean) : found;
    if (transactions.includes(undefined)) throw invalidField('ids', action === 'restore' ? 'Có giao dịch không nằm trong thùng rác.' : 'Có giao dịch không tồn tại hoặc đã bị xoá.', 'TRANSACTIONS_MISSING');
    if (action === 'restore') assertKeysFree(db, transactions);
    if (action === 'set_category' && transactions.some((t) => t.type !== category.type)) {
      throw invalidField('category_id', 'Có giao dịch không cùng loại thu/chi với danh mục.', 'CATEGORY_TYPE_MISMATCH');
    }
    if (action === 'set_wallet' && transactions.some((t) => t.to_wallet_id === walletId)) {
      throw invalidField('wallet_id', 'Có khoản chuyển tiền sẽ có ví đi trùng ví đến.', 'SAME_WALLET');
    }
    const now = nowIso();
    const purge = db.prepare('DELETE FROM transactions WHERE id = ?');
    const [column, value] = { delete: ['deleted_at', now], restore: ['deleted_at', null], set_category: ['category_id', categoryId], set_wallet: ['wallet_id', walletId] }[action];
    const change = db.prepare(`UPDATE transactions SET ${column} = ?, updated_at = ? WHERE id = ?`);
    for (const t of transactions) {
      if (action === 'delete' && t.pending) purge.run(t.id); // bỏ qua kỳ này, như discard()
      else change.run(value, now, t.id);
    }
    return transactions.length;
  });
  return { json: { affected } };
}

function confirm({ db, id, body }) {
  const current = requireActive(db, id);
  if (!current.pending) throw conflict('Giao dịch này không ở trạng thái chờ xác nhận.', 'NOT_PENDING');
  const { amount = current.amount, date = current.date } = requireObject(body ?? {});
  const fields = {};
  const error = entryAmountError(current.type, amount);
  if (error) fields.amount = error;
  if (!isDate(date)) fields.date = 'Ngày không hợp lệ (cần dạng YYYY-MM-DD, năm 1900-2100).';
  throwIfInvalid(fields);
  updateById(db, 'transactions', id, { amount, date, pending: false });
  return { json: respond(db, id) };
}

export const transactionRoutes = [
  ['GET', '/api/transactions', list],
  ['POST', '/api/transactions', create],
  ['GET', '/api/transactions/pending', listPending],
  ['POST', '/api/transactions/bulk', bulk],
  ['POST', '/api/transactions/import', importItems],
  ['POST', '/api/transactions/import/check', checkImport],
  ['POST', '/api/transactions/:id/confirm', confirm],
  ['PUT', '/api/transactions/:id', update],
  ['DELETE', '/api/transactions/:id', remove],
];
