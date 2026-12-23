import { invalidField, notFound } from '../errors.js';
import { LIVE } from '../records.js';
import { amountError, queryMonth, requireObject, throwIfInvalid } from '../validate.js';
import { requireCategory } from './categories.js';

function parseMonth(query) {
  const fields = {};
  const month = queryMonth(query, 'month', fields);
  throwIfInvalid(fields);
  return [`${month}-01`, `${month}-31`];
}

function parseLimit(body) {
  const limit = requireObject(body).monthly_limit;
  const error = amountError(limit);
  throwIfInvalid(error ? { monthly_limit: error } : {});
  return limit;
}

function list({ db, query }) {
  const range = parseMonth(query);
  return {
    json: db.prepare(`
      SELECT b.category_id, b.monthly_limit, TOTAL(t.amount) AS spent
      FROM budgets b
      LEFT JOIN transactions t
        ON t.category_id = b.category_id AND t.type = 'expense' AND t.date BETWEEN ? AND ? AND ${LIVE}
      GROUP BY b.category_id
      ORDER BY b.category_id`).all(...range),
  };
}

function put({ db, id, body }) {
  const category = requireCategory(db, id);
  requireObject(body);
  if (category.type !== 'expense') {
    throw invalidField('category_id', 'Chỉ đặt được hạn mức cho danh mục chi.', 'EXPENSE_ONLY');
  }
  const limit = parseLimit(body);
  db.prepare(`
    INSERT INTO budgets (category_id, monthly_limit) VALUES (?, ?)
    ON CONFLICT (category_id) DO UPDATE SET monthly_limit = excluded.monthly_limit`).run(id, limit);
  return { json: { category_id: id, monthly_limit: limit } };
}

function remove({ db, id }) {
  const { changes } = db.prepare('DELETE FROM budgets WHERE category_id = ?').run(id);
  if (Number(changes) === 0) throw notFound('Danh mục này chưa có hạn mức.');
  return { status: 204 };
}

export const getTotalLimit = (db) => db.prepare('SELECT monthly_limit FROM budget_total').get()?.monthly_limit ?? null;

export const setTotalLimit = (db, limit) => db.prepare(`
  INSERT INTO budget_total (id, monthly_limit) VALUES (1, ?)
  ON CONFLICT (id) DO UPDATE SET monthly_limit = excluded.monthly_limit`).run(limit);

function getTotal({ db, query }) {
  const range = parseMonth(query);
  const { spent } = db.prepare(`
    SELECT TOTAL(amount) AS spent FROM transactions
    WHERE type = 'expense' AND date BETWEEN ? AND ? AND ${LIVE}`).get(...range);
  return { json: { monthly_limit: getTotalLimit(db), spent } };
}

function putTotal({ db, body }) {
  const limit = parseLimit(body);
  setTotalLimit(db, limit);
  return { json: { monthly_limit: limit } };
}

function removeTotal({ db }) {
  const { changes } = db.prepare('DELETE FROM budget_total').run();
  if (Number(changes) === 0) throw notFound('Chưa đặt hạn mức tổng.');
  return { status: 204 };
}

export const budgetRoutes = [
  ['GET', '/api/budgets', list],
  ['GET', '/api/budgets/total', getTotal],
  ['PUT', '/api/budgets/total', putTotal],
  ['DELETE', '/api/budgets/total', removeTotal],
  ['PUT', '/api/budgets/:id', put],
  ['DELETE', '/api/budgets/:id', remove],
];
