import { DEFAULT_WALLET } from './db.js';
import { isDate } from './dates.js';
import { invalid } from './errors.js';
import { COLUMNS, nowIso } from './records.js';
import {
  amountError, checkCategory, checkRecurring, checkTransaction, checkWallet, flag, isId, isObject, MAX_ID, throwIfInvalid,
} from './validate.js';

export const BACKUP_VERSION = 2;
const MAX_REPORTED_ERRORS = 20;
const LISTS = {
  1: ['categories', 'transactions', 'budgets'],
  2: ['wallets', 'categories', 'transactions', 'budgets', 'recurring'],
};
const V1_WALLET_ID = 1;

const isTimestamp = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v));
const isUid = (v) =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const isCount = (v) => Number.isSafeInteger(v) && v >= 0 && v <= MAX_ID;

/**
 * Kiểm tra toàn bộ file sao lưu (bản 1 hoặc 2) trước khi đụng tới DB.
 * Bản 1 được chuyển thành dạng bản 2: mọi giao dịch thuộc ví mặc định, `uid` để trống cho inserter tự sinh.
 */
export function checkBackup(body) {
  const { version } = body;
  if (version !== 1 && version !== 2) throw invalid({ version: 'Phiên bản sao lưu không được hỗ trợ.' });
  const isV1 = version === 1;
  const missing = {};
  for (const key of LISTS[version]) {
    if (!Array.isArray(body[key])) missing[key] = 'Phải là một danh sách.';
  }
  throwIfInvalid(missing);

  const now = nowIso();
  const fields = {};
  let errorCount = 0;
  const report = (key, message) => { if (errorCount++ < MAX_REPORTED_ERRORS) fields[key] = message; };
  const collect = (key, check) => body[key].map((item, i) => {
    const result = isObject(item) ? check(item) : { fields: { '': 'Phải là một đối tượng.' } };
    for (const [name, message] of Object.entries(result.fields)) report(`${key}[${i}]${name && `.${name}`}`, message);
    return result.value;
  });
  const uniqueId = (seen, id, errors, name = 'id') => {
    if (!isId(id)) errors[name] = Number.isSafeInteger(id) && id > 0 ? 'Mã quá lớn.' : 'Mã phải là số nguyên dương.';
    else if (seen.has(id)) errors[name] = 'Mã bị trùng.';
  };

  /** Danh sách có `id`: kiểm tra mã, uid, updated_at và (bản 2) sự có mặt của mọi trường. */
  const collectRecords = (table, check) => {
    const byId = new Map();
    const uids = new Set();
    const list = collect(table, (item) => {
      const result = check(item);
      const { value, fields: errors } = result;
      uniqueId(byId, item.id, errors);
      value.id = item.id;
      if (!isV1) {
        if (!isUid(item.uid)) errors.uid = 'uid phải là UUID v4 viết thường.';
        else if (uids.has(item.uid)) errors.uid = 'uid bị trùng.';
        uids.add(item.uid);
        if (!isTimestamp(item.updated_at)) errors.updated_at = 'Thời điểm sửa không hợp lệ.';
        // Đoán giá trị cho trường bị thiếu có thể làm sai số dư hay làm sống lại mục đã xoá, nên báo lỗi.
        for (const name of COLUMNS[table]) if (item[name] === undefined) errors[name] ??= 'Thiếu trường này.';
        value.uid = item.uid;
        value.updated_at = item.updated_at;
      }
      byId.set(item.id, value);
      return result;
    });
    return { list, byId };
  };
  const names = new Set();
  const uniqueName = ({ value, fields: errors }, scope, message) => {
    const key = `${scope}:${value.name}`;
    if (names.has(key)) errors.name ??= message;
    names.add(key);
  };
  const sortOrder = (item, { value, fields: errors }) => {
    value.sort_order = item.sort_order;
    if (!isCount(item.sort_order)) errors.sort_order = 'Thứ tự phải là số nguyên không âm.';
  };

  const wallets = isV1
    ? { list: [{ ...DEFAULT_WALLET, id: V1_WALLET_ID, updated_at: now }], byId: new Map([[V1_WALLET_ID, true]]) }
    : collectRecords('wallets', (item) => {
      const result = checkWallet(item);
      uniqueName(result, 'wallet', 'Ví bị trùng tên.');
      sortOrder(item, result);
      return result;
    });
  if (!wallets.list.some((w) => w?.archived === false)) report('wallets', 'Phải có ít nhất một ví đang hoạt động.');

  const categories = collectRecords('categories', (item) => {
    const result = checkCategory(item);
    uniqueName(result, result.value.type, 'Danh mục bị trùng tên.');
    if (isV1) Object.assign(result.value, { sort_order: 0, hidden: false, updated_at: now });
    else sortOrder(item, result);
    return result;
  });

  const refs = {
    findCategory: (id) => categories.byId.get(id),
    hasWallet: (id) => wallets.byId.has(id),
    walletId: isV1 ? V1_WALLET_ID : undefined,
  };

  const recurring = isV1 ? { list: [], byId: new Map() } : collectRecords('recurring', (item) => {
    const result = checkRecurring(item, refs);
    const { value, fields: errors } = result;
    const { last_generated: last, generated_count: count } = item;
    if (last !== null && !isDate(last)) errors.last_generated = 'Ngày không hợp lệ.';
    // Đã sinh mà không biết kỳ cuối thì lần chạy sau sẽ sinh trùng. Chiều ngược lại hợp lệ: các kỳ bị bỏ qua khi bật lại.
    if (!isCount(count) || (count > 0 && last === null)) errors.generated_count = 'Số kỳ đã tạo không khớp với kỳ cuối.';
    Object.assign(value, { last_generated: last, generated_count: count });
    return result;
  });

  const transactions = collectRecords('transactions', (item) => {
    const result = isV1
      ? checkTransaction({ ...item, wallet_id: undefined, to_wallet_id: undefined }, refs, ['income', 'expense'])
      : checkTransaction(item, refs);
    const { value, fields: errors } = result;
    if (!isTimestamp(item.created_at)) errors.created_at = 'Thời điểm tạo không hợp lệ.';
    value.created_at = item.created_at;
    if (isV1) return Object.assign(result, { value: { ...value, pending: false, updated_at: item.created_at } });

    if (item.recurring_id !== null && !recurring.byId.has(item.recurring_id)) errors.recurring_id = 'Khoản định kỳ không tồn tại.';
    if (item.occurrence_date !== null && !isDate(item.occurrence_date)) errors.occurrence_date = 'Ngày không hợp lệ.';
    if (item.deleted_at !== null && !isTimestamp(item.deleted_at)) errors.deleted_at = 'Thời điểm xoá không hợp lệ.';
    Object.assign(value, {
      pending: flag(item, 'pending', false, errors), recurring_id: item.recurring_id, occurrence_date: item.occurrence_date,
      // Thùng rác so sánh thời điểm theo chuỗi nên phải cùng một múi giờ.
      deleted_at: item.deleted_at === null || errors.deleted_at ? null : new Date(item.deleted_at).toISOString(),
    });
    return result;
  });

  const budgetIds = new Set();
  const budgets = collect('budgets', (item) => {
    const errors = {};
    uniqueId(budgetIds, item.category_id, errors, 'category_id');
    budgetIds.add(item.category_id);
    if (!errors.category_id && categories.byId.get(item.category_id)?.type !== 'expense') {
      errors.category_id = 'Hạn mức phải thuộc một danh mục chi có trong bản sao lưu.';
    }
    const limit = amountError(item.monthly_limit);
    if (limit) errors.monthly_limit = limit;
    return { value: { category_id: item.category_id, monthly_limit: item.monthly_limit }, fields: errors };
  });

  const budgetTotal = isV1 ? null : body.budget_total;
  const totalError = budgetTotal === null ? null : amountError(budgetTotal);
  if (totalError) report('budget_total', totalError);

  if (errorCount) throw invalid(fields, `Bản sao lưu có ${errorCount} lỗi; dữ liệu hiện tại được giữ nguyên.`);
  return {
    wallets: wallets.list, categories: categories.list, recurring: recurring.list, transactions: transactions.list,
    budgets, budgetTotal,
  };
}
