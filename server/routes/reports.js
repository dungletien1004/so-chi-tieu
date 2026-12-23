import { addMonths, monthDays } from '../dates.js';
import { LIVE } from '../records.js';
import { queryInt, queryMonth, throwIfInvalid } from '../validate.js';

const SUMS = `TOTAL(CASE WHEN type = 'income' THEN amount END) AS income,
              TOTAL(CASE WHEN type = 'expense' THEN amount END) AS expense`;
// Chuyển khoản và điều chỉnh số dư không phải thu hay chi. `:wallet` null nghĩa là mọi ví.
const FROM_ENTRIES = `
  FROM transactions
  WHERE type IN ('income', 'expense') AND ${LIVE}
    AND date BETWEEN :from AND :to AND (:wallet IS NULL OR wallet_id = :wallet)`;

const range = (first, last, wallet) => ({ from: `${first}-01`, to: `${last}-31`, wallet });

const queryWallet = (query, fields) => queryInt(query, 'wallet_id', { fallback: null, min: 1 }, fields);

const monthTotals = (db, month, wallet) =>
  db.prepare(`SELECT ${SUMS} ${FROM_ENTRIES}`).get(range(month, month, wallet));

function summary({ db, query }) {
  const fields = {};
  const month = queryMonth(query, 'month', fields);
  const wallet = queryWallet(query, fields);
  throwIfInvalid(fields);
  const params = range(month, month, wallet);
  const { income, expense } = monthTotals(db, month, wallet);
  const byCategory = db.prepare(`
    SELECT category_id, type, TOTAL(amount) AS total, COUNT(*) AS count ${FROM_ENTRIES}
    GROUP BY category_id, type ORDER BY total DESC, category_id`).all(params);
  const days = new Map(db.prepare(`SELECT date, ${SUMS} ${FROM_ENTRIES} GROUP BY date`)
    .all(params).map((row) => [row.date, row]));
  return {
    json: {
      month,
      income,
      expense,
      balance: income - expense,
      prev: monthTotals(db, addMonths(month, -1), wallet),
      by_category: byCategory,
      by_day: monthDays(month).map((date) => days.get(date) ?? { date, income: 0, expense: 0 }),
    },
  };
}

function trend({ db, query }) {
  const fields = {};
  const count = queryInt(query, 'months', { fallback: 12, min: 1, max: 36 }, fields);
  const end = queryMonth(query, 'end', fields);
  const wallet = queryWallet(query, fields);
  throwIfInvalid(fields);
  const start = addMonths(end, 1 - count);
  const rows = new Map(db.prepare(`SELECT substr(date, 1, 7) AS month, ${SUMS} ${FROM_ENTRIES} GROUP BY 1`)
    .all(range(start, end, wallet)).map((row) => [row.month, row]));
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
