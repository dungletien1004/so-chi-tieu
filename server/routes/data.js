import { BACKUP_VERSION, checkBackup } from '../backup.js';
import { parseCsv, stringifyCsv, unescapeFormula } from '../csv.js';
import { today } from '../dates.js';
import { inTransaction } from '../db.js';
import { invalidField } from '../errors.js';
import { defaultWallet, findAll, importKeys, inserter, LIVE, nextSortOrder, nowIso } from '../records.js';
import { checkTransactionBase, cleanName, MAX_NAME, queryDateRange, requireObject, throwIfInvalid } from '../validate.js';
import { getTotalLimit, setTotalLimit } from './budgets.js';

const CSV_COLUMNS = ['date', 'type', 'category', 'amount', 'note', 'wallet', 'to_wallet'];
const REQUIRED_COLUMNS = ['date', 'type', 'category', 'amount'];
const NEW_CATEGORY = { color: '#64748b', icon: '🏷️', hidden: false };
const NEW_WALLET = {
  type: 'other', icon: '👛', color: '#64748b', initial_balance: 0, archived: false, include_in_total: true,
};

const attachment = (name) => ({ 'Content-Disposition': `attachment; filename="${name}"` });

function exportCsv({ db, query }) {
  const fields = {};
  const { from, to } = queryDateRange(query, fields);
  throwIfInvalid(fields);
  const rows = db.prepare(`
    SELECT t.date, t.type, COALESCE(c.name, '') AS category, t.amount, t.note,
           w.name AS wallet, COALESCE(tw.name, '') AS to_wallet
    FROM transactions t
    JOIN wallets w ON w.id = t.wallet_id
    LEFT JOIN wallets tw ON tw.id = t.to_wallet_id
    LEFT JOIN categories c ON c.id = t.category_id
    WHERE t.date >= ? AND t.date <= ? AND ${LIVE}
    ORDER BY t.date, t.id`).all(from ?? '0000-00-00', to ?? '9999-99-99');
  return {
    text: stringifyCsv([CSV_COLUMNS, ...rows.map((row) => CSV_COLUMNS.map((c) => row[c]))]),
    headers: { 'Content-Type': 'text/csv; charset=utf-8', ...attachment(`sochitieu-${today()}.csv`) },
  };
}

/** Bảng quy tắc danh mục/ví theo loại giao dịch, áp cho tên trong một dòng CSV. */
function checkNames({ type, category, wallet, toWallet }) {
  const errors = [];
  const tooLong = (name, label) => { if (name.length > MAX_NAME) errors.push(`${label} tối đa ${MAX_NAME} ký tự.`); };
  if (type === 'transfer' || type === 'adjustment') {
    if (category) errors.push('Chuyển khoản và điều chỉnh số dư không có danh mục.');
  } else if (!category) errors.push('Thiếu tên danh mục.');
  if (type === 'transfer') {
    if (!toWallet) errors.push('Thiếu ví đến.');
    else if (toWallet === wallet) errors.push('Ví đến phải khác ví đi.');
  } else if (toWallet) errors.push('Chỉ chuyển khoản mới có ví đến.');
  tooLong(category, 'Tên danh mục');
  tooLong(wallet, 'Tên ví');
  tooLong(toWallet, 'Tên ví');
  return errors;
}

function importCsv({ db, body }) {
  const { csv } = requireObject(body);
  if (typeof csv !== 'string' || !csv.trim()) throw invalidField('csv', 'Thiếu nội dung CSV.', 'CSV_EMPTY');

  const [header, ...records] = parseCsv(csv);
  const names = (header?.cells ?? []).map((c) => c.trim().toLowerCase());
  if (!header || header.error || REQUIRED_COLUMNS.some((c) => !names.includes(c))) {
    throw invalidField('csv', `Dòng tiêu đề phải có các cột: ${REQUIRED_COLUMNS.join(',')} (thêm được note,wallet,to_wallet).`, 'CSV_BAD_HEADER');
  }
  const column = Object.fromEntries(CSV_COLUMNS.map((c) => [c, names.indexOf(c)]));

  const errors = [];
  let imported = 0;
  inTransaction(db, () => {
    const now = nowIso();
    /** Tra mã theo tên, chưa có thì tạo; `type` chỉ dùng cho danh mục. */
    const resolver = (table, defaults) => {
      const key = (name, type) => `${type}:${name}`;
      const ids = new Map(findAll(db, table).map((r) => [key(r.name, table === 'categories' ? r.type : undefined), r.id]));
      const insert = inserter(db, table);
      // Hỏi DB một lần cho mỗi type: hỏi lại cho từng mục mới thì file vài chục nghìn tên khác nhau làm server đứng hàng phút.
      const next = new Map();
      return (name, type) => {
        if (!ids.has(key(name, type))) {
          const sort_order = next.get(type) ?? nextSortOrder(db, table, type);
          next.set(type, sort_order + 1);
          ids.set(key(name, type), insert({ ...defaults, ...(type && { type }), name, sort_order, updated_at: now }));
        }
        return ids.get(key(name, type));
      };
    };
    const categoryId = resolver('categories', NEW_CATEGORY);
    const walletId = resolver('wallets', NEW_WALLET);
    const addTransaction = inserter(db, 'transactions');
    const fallbackWallet = defaultWallet(db).name;

    for (const { line, cells, error } of records) {
      if (error) { errors.push({ line, message: error }); continue; }
      if (cells.slice(names.length).some((c) => c.trim())) {
        errors.push({ line, message: 'Dòng có nhiều cột hơn tiêu đề (ô chứa dấu phẩy phải đặt trong ngoặc kép).' });
        continue;
      }
      const cell = (name) => cells[column[name]] ?? '';
      const nameCell = (name) => cleanName(unescapeFormula(cell(name)));
      const amount = cell('amount').trim();
      const { value, fields } = checkTransactionBase({
        date: cell('date').trim(),
        type: cell('type').trim(),
        amount: /^-?\d+$/.test(amount) ? Number(amount) : NaN,
        note: unescapeFormula(cell('note')),
      });
      const link = {
        type: value.type, category: nameCell('category'), wallet: nameCell('wallet') || fallbackWallet, toWallet: nameCell('to_wallet'),
      };
      const messages = [...Object.values(fields), ...(fields.type ? [] : checkNames(link))];
      if (messages.length) { errors.push({ line, message: messages.join(' ') }); continue; }

      addTransaction({
        ...value,
        wallet_id: walletId(link.wallet),
        to_wallet_id: link.toWallet ? walletId(link.toWallet) : null,
        category_id: link.category ? categoryId(link.category, value.type) : null,
        pending: false,
        created_at: now,
        updated_at: now,
      });
      imported++;
    }
  });
  return { json: { imported, skipped: errors.length, errors } };
}

function backup({ db }) {
  const all = (table) => findAll(db, table, 'ORDER BY id');
  return {
    json: {
      version: BACKUP_VERSION,
      exported_at: nowIso(),
      wallets: all('wallets'),
      categories: all('categories'),
      transactions: all('transactions'),
      budgets: db.prepare('SELECT category_id, monthly_limit FROM budgets ORDER BY category_id').all(),
      budget_total: getTotalLimit(db),
      recurring: all('recurring'),
      import_keys: db.prepare('SELECT key, created_at FROM import_keys ORDER BY key').all(),
    },
    headers: attachment(`sochitieu-${today()}.json`),
  };
}

function restore({ db, body }) {
  const { budgets, budgetTotal, importKeys: keys, ...tables } = checkBackup(requireObject(body));
  inTransaction(db, () => {
    db.exec(`DELETE FROM budgets; DELETE FROM budget_total; DELETE FROM transactions; DELETE FROM recurring;
             DELETE FROM categories; DELETE FROM wallets; DELETE FROM import_keys;`);
    // Bảng được tham chiếu phải có trước.
    for (const table of ['wallets', 'categories', 'recurring', 'transactions']) {
      const insert = inserter(db, table);
      for (const record of tables[table]) insert(record);
    }
    const addBudget = db.prepare('INSERT INTO budgets (category_id, monthly_limit) VALUES (?, ?)');
    for (const b of budgets) addBudget.run(b.category_id, b.monthly_limit);
    if (budgetTotal !== null) setTotalLimit(db, budgetTotal);
    const known = importKeys(db);
    for (const { key, created_at } of keys) known.add(key, created_at);
  });
  const count = (table) => tables[table].length;
  return {
    json: {
      wallets: count('wallets'), categories: count('categories'), transactions: count('transactions'),
      budgets: budgets.length, recurring: count('recurring'),
    },
  };
}

export const dataRoutes = [
  ['GET', '/api/export.csv', exportCsv],
  ['POST', '/api/import', importCsv],
  ['GET', '/api/backup', backup],
  ['POST', '/api/restore', restore],
];
