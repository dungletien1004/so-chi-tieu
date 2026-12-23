import { addMonths, monthDays } from '../dates.js';
import { queryInt, queryMonth, throwIfInvalid } from '../validate.js';

const SUMS = `TOTAL(CASE WHEN type = 'income' THEN amount END) AS income,
              TOTAL(CASE WHEN type = 'expense' THEN amount END) AS expense`;

const monthRange = (month) => [`${month}-01`, `${month}-31`];

const monthTotals = (db, month) =>
  db.prepare(`SELECT ${SUMS} FROM transactions WHERE date BETWEEN ? AND ?`).get(...monthRange(month));

function summary({ db, query }) {
  const month = queryMonth(query, 'month');
  const range = monthRange(month);
  const { income, expense } = monthTotals(db, month);
  const byCategory = db.prepare(`
    SELECT category_id, type, TOTAL(amount) AS total, COUNT(*) AS count
    FROM transactions WHERE date BETWEEN ? AND ?
    GROUP BY category_id, type ORDER BY total DESC, category_id`).all(...range);
  const days = new Map(db.prepare(`
    SELECT date, ${SUMS} FROM transactions WHERE date BETWEEN ? AND ? GROUP BY date`)
    .all(...range).map((row) => [row.date, row]));
  return {
    json: {
      month,
      income,
      expense,
      balance: income - expense,
      prev: monthTotals(db, addMonths(month, -1)),
      by_category: byCategory,
      by_day: monthDays(month).map((date) => days.get(date) ?? { date, income: 0, expense: 0 }),
    },
  };
}

function trend({ db, query }) {
  const fields = {};
  const count = queryInt(query, 'months', { fallback: 12, min: 1, max: 36 }, fields);
  throwIfInvalid(fields);
  const end = queryMonth(query, 'end');
  const start = addMonths(end, 1 - count);
  const rows = new Map(db.prepare(`
    SELECT substr(date, 1, 7) AS month, ${SUMS} FROM transactions
    WHERE date BETWEEN ? AND ? GROUP BY 1`)
    .all(`${start}-01`, `${end}-31`).map((row) => [row.month, row]));
  return {
    json: Array.from({ length: count }, (_, i) => {
      const month = addMonths(start, i);
      return rows.get(month) ?? { month, income: 0, expense: 0 };
    }),
  };
}

export const reportRoutes = [
  ['GET', '/api/reports/summary', summary],
  ['GET', '/api/reports/trend', trend],
];
