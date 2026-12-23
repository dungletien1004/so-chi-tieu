import { invalid, notFound } from '../errors.js';
import { amountError, queryMonth, requireObject, throwIfInvalid } from '../validate.js';
import { requireCategory } from './categories.js';

function list({ db, query }) {
  const month = queryMonth(query, 'month');
  return {
    json: db.prepare(`
      SELECT b.category_id, b.monthly_limit, TOTAL(t.amount) AS spent
      FROM budgets b
      LEFT JOIN transactions t
        ON t.category_id = b.category_id AND t.type = 'expense' AND t.date BETWEEN ? AND ?
      GROUP BY b.category_id
      ORDER BY b.category_id`).all(`${month}-01`, `${month}-31`),
  };
}

function put({ db, id, body }) {
  const category = requireCategory(db, id);
  const limit = requireObject(body).monthly_limit;
  if (category.type !== 'expense') {
    throw invalid({ category_id: 'Chỉ đặt được hạn mức cho danh mục chi.' });
  }
  const error = amountError(limit);
  throwIfInvalid(error ? { monthly_limit: error } : {});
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

export const budgetRoutes = [
  ['GET', '/api/budgets', list],
  ['PUT', '/api/budgets/:id', put],
  ['DELETE', '/api/budgets/:id', remove],
];
