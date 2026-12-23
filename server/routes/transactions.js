import { foldText } from '../db.js';
import { notFound } from '../errors.js';
import {
  checkTransaction, isType, queryDateRange, queryInt, requireObject, throwIfInvalid,
} from '../validate.js';
import { getCategory } from './categories.js';

const COLUMNS = 'id, date, type, amount, category_id, note, created_at';

const getTransaction = (db, id) => db.prepare(`SELECT ${COLUMNS} FROM transactions WHERE id = ?`).get(id);

function requireTransaction(db, id) {
  if (!getTransaction(db, id)) throw notFound('Không tìm thấy giao dịch.');
}

function list({ db, query }) {
  const fields = {};
  const { from, to } = queryDateRange(query, fields);
  const type = query.get('type') || null;
  if (type && !isType(type)) fields.type = 'Loại phải là "income" hoặc "expense".';
  const categoryId = queryInt(query, 'category_id', { fallback: null, min: 1 }, fields);
  const limit = queryInt(query, 'limit', { fallback: 50, min: 1, max: 500, clamp: true }, fields);
  const offset = queryInt(query, 'offset', { fallback: 0, min: 0 }, fields);
  throwIfInvalid(fields);

  const where = [];
  const params = [];
  const add = (sql, value) => { where.push(sql); params.push(value); };
  if (from) add('date >= ?', from);
  if (to) add('date <= ?', to);
  if (type) add('type = ?', type);
  if (categoryId) add('category_id = ?', categoryId);
  const q = foldText(query.get('q')).trim();
  if (q) add('instr(fold(note), ?) > 0', q);
  // `where` chỉ chứa các mảnh SQL cố định ở trên; mọi giá trị đều đi qua tham số.
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';

  // TOTAL() trả số thực nên không ném lỗi tràn như SUM() khi tổng cực lớn.
  const totals = db.prepare(`
    SELECT COUNT(*) AS total,
           TOTAL(CASE WHEN type = 'income' THEN amount END) AS sum_income,
           TOTAL(CASE WHEN type = 'expense' THEN amount END) AS sum_expense
    FROM transactions ${filter}`).get(...params);
  const items = db.prepare(`
    SELECT ${COLUMNS} FROM transactions ${filter}
    ORDER BY date DESC, id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  return { json: { items, ...totals } };
}

function parseBody(db, body) {
  const { value, fields } = checkTransaction(requireObject(body), (id) => getCategory(db, id));
  throwIfInvalid(fields);
  return value;
}

function create({ db, body }) {
  const t = parseBody(db, body);
  const { lastInsertRowid } = db.prepare(`
    INSERT INTO transactions (date, type, amount, category_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(t.date, t.type, t.amount, t.category_id, t.note, new Date().toISOString());
  return { status: 201, json: getTransaction(db, lastInsertRowid) };
}

function update({ db, id, body }) {
  requireTransaction(db, id);
  const t = parseBody(db, body);
  db.prepare('UPDATE transactions SET date = ?, type = ?, amount = ?, category_id = ?, note = ? WHERE id = ?')
    .run(t.date, t.type, t.amount, t.category_id, t.note, id);
  return { json: getTransaction(db, id) };
}

function remove({ db, id }) {
  requireTransaction(db, id);
  db.prepare('DELETE FROM transactions WHERE id = ?').run(id);
  return { status: 204 };
}

export const transactionRoutes = [
  ['GET', '/api/transactions', list],
  ['POST', '/api/transactions', create],
  ['PUT', '/api/transactions/:id', update],
  ['DELETE', '/api/transactions/:id', remove],
];
