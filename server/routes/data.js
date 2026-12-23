import { parseCsv, stringifyCsv, unescapeFormula } from '../csv.js';
import { today } from '../dates.js';
import { inTransaction } from '../db.js';
import { invalid } from '../errors.js';
import {
  amountError, checkCategory, checkTransaction, checkTransactionBase, isId, isObject, MAX_NAME,
  queryDateRange, requireObject, throwIfInvalid,
} from '../validate.js';

const CSV_COLUMNS = ['date', 'type', 'category', 'amount', 'note'];
const NEW_CATEGORY = { color: '#64748b', icon: '🏷️' };
const MAX_REPORTED_ERRORS = 20;

const attachment = (name) => ({ 'Content-Disposition': `attachment; filename="${name}"` });

function exportCsv({ db, query }) {
  const fields = {};
  const { from, to } = queryDateRange(query, fields);
  throwIfInvalid(fields);
  const rows = db.prepare(`
    SELECT t.date, t.type, c.name AS category, t.amount, t.note
    FROM transactions t JOIN categories c ON c.id = t.category_id
    WHERE t.date >= ? AND t.date <= ?
    ORDER BY t.date, t.id`).all(from ?? '0000-00-00', to ?? '9999-99-99');
  return {
    text: stringifyCsv([CSV_COLUMNS, ...rows.map((row) => CSV_COLUMNS.map((c) => row[c]))]),
    headers: { 'Content-Type': 'text/csv; charset=utf-8', ...attachment(`sochitieu-${today()}.csv`) },
  };
}

function importCsv({ db, body }) {
  const { csv } = requireObject(body);
  if (typeof csv !== 'string' || !csv.trim()) throw invalid({ csv: 'Thiếu nội dung CSV.' });

  const [header, ...records] = parseCsv(csv);
  const names = (header?.cells ?? []).map((c) => c.trim().toLowerCase());
  const missing = CSV_COLUMNS.filter((c) => c !== 'note' && !names.includes(c));
  if (!header || header.error || missing.length) {
    throw invalid({ csv: `Dòng tiêu đề phải có các cột: ${CSV_COLUMNS.join(',')}.` });
  }
  const column = Object.fromEntries(CSV_COLUMNS.map((c) => [c, names.indexOf(c)]));

  const errors = [];
  let imported = 0;
  inTransaction(db, () => {
    const categoryKey = (type, name) => `${type}:${name}`;
    const categories = new Map(db.prepare('SELECT id, name, type FROM categories').all()
      .map((c) => [categoryKey(c.type, c.name), c.id]));
    const addCategory = db.prepare('INSERT INTO categories (name, type, color, icon) VALUES (?, ?, ?, ?)');
    const addTransaction = db.prepare(`
      INSERT INTO transactions (date, type, amount, category_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
    const now = new Date().toISOString();

    for (const { line, cells, error } of records) {
      if (error) { errors.push({ line, message: error }); continue; }
      if (cells.slice(names.length).some((c) => c.trim())) {
        errors.push({ line, message: 'Dòng có nhiều cột hơn tiêu đề (ô chứa dấu phẩy phải đặt trong ngoặc kép).' });
        continue;
      }
      const cell = (name) => cells[column[name]] ?? '';
      const amount = cell('amount').trim();
      const { value, fields } = checkTransactionBase({
        date: cell('date').trim(),
        type: cell('type').trim(),
        amount: /^\d+$/.test(amount) ? Number(amount) : NaN,
        note: unescapeFormula(cell('note')),
      });
      const name = unescapeFormula(cell('category')).trim().normalize('NFC');
      if (!name) fields.category = 'Thiếu tên danh mục.';
      else if (name.length > MAX_NAME) fields.category = `Tên danh mục tối đa ${MAX_NAME} ký tự.`;
      const messages = Object.values(fields);
      if (messages.length) { errors.push({ line, message: messages.join(' ') }); continue; }

      const key = categoryKey(value.type, name);
      if (!categories.has(key)) {
        const { lastInsertRowid } = addCategory.run(name, value.type, NEW_CATEGORY.color, NEW_CATEGORY.icon);
        categories.set(key, lastInsertRowid);
      }
      addTransaction.run(value.date, value.type, value.amount, categories.get(key), value.note, now);
      imported++;
    }
  });
  return { json: { imported, skipped: errors.length, errors } };
}

function backup({ db }) {
  return {
    json: {
      version: 1,
      exported_at: new Date().toISOString(),
      categories: db.prepare('SELECT id, name, type, color, icon FROM categories ORDER BY id').all(),
      transactions: db.prepare(`
        SELECT id, date, type, amount, category_id, note, created_at FROM transactions ORDER BY id`).all(),
      budgets: db.prepare('SELECT category_id, monthly_limit FROM budgets ORDER BY category_id').all(),
    },
    headers: attachment(`sochitieu-${today()}.json`),
  };
}

const isTimestamp = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v));

/** Kiểm tra toàn bộ file sao lưu trước khi đụng tới DB. */
function checkBackup(body) {
  if (body.version !== 1) throw invalid({ version: 'Phiên bản sao lưu không được hỗ trợ.' });
  const missing = {};
  for (const key of ['categories', 'transactions', 'budgets']) {
    if (!Array.isArray(body[key])) missing[key] = 'Phải là một danh sách.';
  }
  throwIfInvalid(missing);

  const fields = {};
  let errorCount = 0;
  const collect = (key, check) => body[key].map((item, i) => {
    const result = isObject(item) ? check(item) : { fields: { '': 'Phải là một đối tượng.' } };
    for (const [name, message] of Object.entries(result.fields)) {
      if (errorCount++ < MAX_REPORTED_ERRORS) fields[`${key}[${i}]${name && `.${name}`}`] = message;
    }
    return result.value;
  });
  const uniqueId = (seen, id, errors, name = 'id') => {
    if (!isId(id)) errors[name] = Number.isSafeInteger(id) && id > 0 ? 'Mã quá lớn.' : 'Mã phải là số nguyên dương.';
    else if (seen.has(id)) errors[name] = 'Mã bị trùng.';
  };

  const categoryById = new Map();
  const categoryNames = new Set();
  const categories = collect('categories', (item) => {
    const result = checkCategory(item);
    uniqueId(categoryById, item.id, result.fields);
    const key = `${result.value.type}:${result.value.name}`;
    if (categoryNames.has(key)) result.fields.name ??= 'Danh mục bị trùng tên.';
    categoryNames.add(key);
    result.value.id = item.id;
    categoryById.set(item.id, result.value);
    return result;
  });

  const transactionIds = new Set();
  const transactions = collect('transactions', (item) => {
    const result = checkTransaction(item, (id) => categoryById.get(id));
    uniqueId(transactionIds, item.id, result.fields);
    transactionIds.add(item.id);
    if (!isTimestamp(item.created_at)) result.fields.created_at = 'Thời điểm tạo không hợp lệ.';
    Object.assign(result.value, { id: item.id, created_at: item.created_at });
    return result;
  });

  const budgetIds = new Set();
  const budgets = collect('budgets', (item) => {
    const errors = {};
    uniqueId(budgetIds, item.category_id, errors, 'category_id');
    budgetIds.add(item.category_id);
    if (!errors.category_id && categoryById.get(item.category_id)?.type !== 'expense') {
      errors.category_id = 'Hạn mức phải thuộc một danh mục chi có trong bản sao lưu.';
    }
    const limit = amountError(item.monthly_limit);
    if (limit) errors.monthly_limit = limit;
    return { value: { category_id: item.category_id, monthly_limit: item.monthly_limit }, fields: errors };
  });

  if (errorCount) throw invalid(fields, `Bản sao lưu có ${errorCount} lỗi; dữ liệu hiện tại được giữ nguyên.`);
  return { categories, transactions, budgets };
}

function restore({ db, body }) {
  const { categories, transactions, budgets } = checkBackup(requireObject(body));
  inTransaction(db, () => {
    db.exec('DELETE FROM budgets; DELETE FROM transactions; DELETE FROM categories;');
    const addCategory = db.prepare('INSERT INTO categories (id, name, type, color, icon) VALUES (?, ?, ?, ?, ?)');
    for (const c of categories) addCategory.run(c.id, c.name, c.type, c.color, c.icon);
    const addTransaction = db.prepare(`
      INSERT INTO transactions (id, date, type, amount, category_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const t of transactions) {
      addTransaction.run(t.id, t.date, t.type, t.amount, t.category_id, t.note, t.created_at);
    }
    const addBudget = db.prepare('INSERT INTO budgets (category_id, monthly_limit) VALUES (?, ?)');
    for (const b of budgets) addBudget.run(b.category_id, b.monthly_limit);
  });
  return {
    json: { categories: categories.length, transactions: transactions.length, budgets: budgets.length },
  };
}

export const dataRoutes = [
  ['GET', '/api/export.csv', exportCsv],
  ['POST', '/api/import', importCsv],
  ['GET', '/api/backup', backup],
  ['POST', '/api/restore', restore],
];
