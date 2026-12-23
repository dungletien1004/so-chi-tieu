import { inTransaction } from '../db.js';
import { conflict, invalid, invalidField, notFound } from '../errors.js';
import { applyOrder, findAll, findById, inserter, nextSortOrder, nowIso, updateById } from '../records.js';
import { checkCategory, isId, isType, orderError, requireObject, throwIfInvalid } from '../validate.js';

export function requireCategory(db, id) {
  const category = findById(db, 'categories', id);
  if (!category) throw notFound('Không tìm thấy danh mục.');
  return category;
}

function assertUnique(db, name, type, exceptId = 0) {
  if (db.prepare('SELECT 1 FROM categories WHERE name = ? AND type = ? AND id <> ?').get(name, type, exceptId)) {
    throw conflict(`Danh mục "${name}" đã tồn tại.`, 'NAME_TAKEN', { entity: 'category', name });
  }
}

// SQLite so chuỗi theo byte, sẽ đẩy "Ăn uống", "Đi lại" xuống cuối; sắp theo bảng chữ cái tiếng Việt.
const collator = new Intl.Collator('vi');

const allCategories = (db) => findAll(db, 'categories').sort((a, b) =>
  (a.type < b.type ? -1 : a.type > b.type ? 1 : 0)
  || a.sort_order - b.sort_order || collator.compare(a.name, b.name) || a.id - b.id);

const list = ({ db }) => ({ json: allCategories(db) });

function create({ db, body }) {
  const { value, fields } = checkCategory(requireObject(body));
  throwIfInvalid(fields);
  assertUnique(db, value.name, value.type);
  const id = inserter(db, 'categories')({
    ...value, sort_order: nextSortOrder(db, 'categories', value.type), updated_at: nowIso(),
  });
  return { status: 201, json: findById(db, 'categories', id) };
}

function update({ db, id, body }) {
  const current = requireCategory(db, id);
  const { value, fields } = checkCategory(requireObject(body), { withType: false, current });
  if (body.type !== undefined && body.type !== current.type) {
    fields.type = 'Không thể đổi loại của danh mục.';
  }
  throwIfInvalid(fields);
  assertUnique(db, value.name, current.type, id);
  updateById(db, 'categories', id, value);
  return { json: findById(db, 'categories', id) };
}

function order({ db, body }) {
  const { type, ids } = requireObject(body);
  if (!isType(type)) throw invalid({ type: 'Loại phải là "income" hoặc "expense".' });
  const ofType = () => allCategories(db).filter((c) => c.type === type);
  const error = orderError(ids, ofType().map((c) => c.id));
  throwIfInvalid(error ? { ids: error } : {});
  inTransaction(db, () => applyOrder(db, 'categories', ids));
  return { json: ofType() };
}

function merge({ db, id, body }) {
  const source = requireCategory(db, id);
  const intoId = requireObject(body).into_id;
  const target = isId(intoId) ? findById(db, 'categories', intoId) : undefined;
  if (!target) throw invalidField('into_id', 'Danh mục đích không tồn tại.', 'INTO_NOT_FOUND');
  if (target.id === id) throw invalidField('into_id', 'Danh mục đích phải khác danh mục nguồn.', 'INTO_SAME');
  if (target.type !== source.type) throw invalidField('into_id', 'Hai danh mục phải cùng loại thu/chi.', 'INTO_TYPE_MISMATCH');
  const moved = inTransaction(db, () => {
    const now = nowIso();
    const move = (table) => Number(db.prepare(
      `UPDATE ${table} SET category_id = ?, updated_at = ? WHERE category_id = ?`).run(intoId, now, id).changes);
    const transactions = move('transactions');
    move('recurring');
    db.prepare('DELETE FROM categories WHERE id = ?').run(id); // budget bị xoá theo (ON DELETE CASCADE)
    return transactions;
  });
  return { json: { moved } };
}

function remove({ db, id }) {
  requireCategory(db, id);
  const count = (sql) => db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(id).n;
  const transactions = count('transactions WHERE category_id = ? AND deleted_at IS NULL');
  if (transactions > 0) {
    const pending = count('transactions WHERE category_id = ? AND deleted_at IS NULL AND pending = 1');
    throw conflict(`Không thể xoá: danh mục còn ${transactions} giao dịch.`, 'HAS_TRANSACTIONS', { entity: 'category', count: transactions, pending });
  }
  const rules = count('recurring WHERE category_id = ?');
  if (rules > 0) throw conflict(`Không thể xoá: danh mục đang được ${rules} khoản định kỳ sử dụng.`, 'HAS_RECURRING', { entity: 'category', count: rules });
  inTransaction(db, () => {
    // Đến đây chỉ còn giao dịch trong thùng rác.
    db.prepare('DELETE FROM transactions WHERE category_id = ?').run(id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id); // budget bị xoá theo (ON DELETE CASCADE)
  });
  return { status: 204 };
}

export const categoryRoutes = [
  ['GET', '/api/categories', list],
  ['POST', '/api/categories', create],
  ['PUT', '/api/categories/order', order],
  ['PUT', '/api/categories/:id', update],
  ['DELETE', '/api/categories/:id', remove],
  ['POST', '/api/categories/:id/merge', merge],
];
