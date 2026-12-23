import { inTransaction } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { applyOrder, defaultWallet, findAll, findById, inserter, LIVE, nextSortOrder, nowIso, updateById } from '../records.js';
import { checkWallet, orderError, requireObject, throwIfInvalid } from '../validate.js';

export function requireWallet(db, id) {
  const wallet = findById(db, 'wallets', id);
  if (!wallet) throw notFound('Không tìm thấy ví.');
  return wallet;
}

/** Cách tra danh mục và ví cho validate.js. `walletId`: ví dùng khi client không gửi wallet_id. */
export const linkRefs = (db, walletId = defaultWallet(db)?.id) => ({
  findCategory: (id) => findById(db, 'categories', id),
  hasWallet: (id) => findById(db, 'wallets', id) !== undefined,
  walletId,
});

/** Số dư luôn tính lại từ giao dịch, không lưu số cộng dồn. */
function withBalances(db, wallets) {
  const moves = db.prepare(`
    SELECT
      (SELECT TOTAL(CASE WHEN type IN ('income', 'adjustment') THEN amount ELSE -amount END)
         FROM transactions WHERE wallet_id = :id AND ${LIVE})
      + (SELECT TOTAL(amount) FROM transactions WHERE to_wallet_id = :id AND ${LIVE}) AS total`);
  return wallets.map((w) => ({ ...w, balance: w.initial_balance + moves.get({ id: w.id }).total }));
}

const allWallets = (db) => withBalances(db, findAll(db, 'wallets', 'ORDER BY sort_order, id'));
const walletById = (db, id) => withBalances(db, [requireWallet(db, id)])[0];

const assertAnotherActive = (db, id, action, message) => {
  if (!db.prepare('SELECT 1 FROM wallets WHERE archived = 0 AND id <> ?').get(id)) throw conflict(message, 'LAST_ACTIVE_WALLET', { action });
};

function assertUnique(db, name, exceptId = 0) {
  if (db.prepare('SELECT 1 FROM wallets WHERE name = ? AND id <> ?').get(name, exceptId)) {
    throw conflict(`Ví "${name}" đã tồn tại.`, 'NAME_TAKEN', { entity: 'wallet', name });
  }
}

const list = ({ db }) => ({ json: allWallets(db) });

function create({ db, body }) {
  const { value, fields } = checkWallet(requireObject(body));
  throwIfInvalid(fields);
  assertUnique(db, value.name);
  const id = inserter(db, 'wallets')({
    ...value, archived: false, sort_order: nextSortOrder(db, 'wallets'), updated_at: nowIso(),
  });
  return { status: 201, json: walletById(db, id) };
}

function update({ db, id, body }) {
  const current = requireWallet(db, id);
  const { value, fields } = checkWallet(requireObject(body), current);
  throwIfInvalid(fields);
  assertUnique(db, value.name, id);
  if (value.archived && !current.archived) {
    assertAnotherActive(db, id, 'archive', 'Không thể lưu trữ ví cuối cùng còn hoạt động.');
  }
  updateById(db, 'wallets', id, value);
  return { json: walletById(db, id) };
}

function order({ db, body }) {
  const { ids } = requireObject(body);
  const error = orderError(ids, findAll(db, 'wallets').map((w) => w.id));
  throwIfInvalid(error ? { ids: error } : {});
  inTransaction(db, () => applyOrder(db, 'wallets', ids));
  return { json: allWallets(db) };
}

function remove({ db, id }) {
  requireWallet(db, id);
  assertAnotherActive(db, id, 'delete', 'Không thể xoá: phải còn ít nhất một ví đang hoạt động.');
  const uses = (table, extra = '') => db.prepare(
    `SELECT COUNT(*) AS n FROM ${table} WHERE (wallet_id = :id OR to_wallet_id = :id) ${extra}`).get({ id }).n;
  const transactions = uses('transactions', 'AND deleted_at IS NULL');
  if (transactions > 0) {
    throw conflict(`Không thể xoá: ví còn ${transactions} giao dịch. Bạn có thể lưu trữ ví thay vì xoá.`, 'HAS_TRANSACTIONS',
      { entity: 'wallet', count: transactions, pending: uses('transactions', 'AND deleted_at IS NULL AND pending = 1') });
  }
  const rules = uses('recurring');
  if (rules > 0) throw conflict(`Không thể xoá: ví đang được ${rules} khoản định kỳ sử dụng.`, 'HAS_RECURRING', { entity: 'wallet', count: rules });
  inTransaction(db, () => {
    // Đến đây chỉ còn giao dịch trong thùng rác.
    db.prepare('DELETE FROM transactions WHERE wallet_id = :id OR to_wallet_id = :id').run({ id });
    db.prepare('DELETE FROM wallets WHERE id = ?').run(id);
  });
  return { status: 204 };
}

export const walletRoutes = [
  ['GET', '/api/wallets', list],
  ['POST', '/api/wallets', create],
  ['PUT', '/api/wallets/order', order],
  ['PUT', '/api/wallets/:id', update],
  ['DELETE', '/api/wallets/:id', remove],
];
