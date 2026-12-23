// Logic thuần của chế độ trình duyệt: kiểm tra dữ liệu, lọc, số dư, báo cáo, CSV, sao lưu.
// Không đụng DOM hay IndexedDB, nên test được bằng `node --test`. Phải cho cùng kết quả với server/.
import { ApiError } from './errors.js';
import { MAX_AMOUNT, addMonths, daysBetween, isDate, isMonth, monthRange, num, thisMonth } from './format.js';
import { t } from './i18n.js';
import { fieldText, reasonText } from './reasons.js';

export const invalid = (fields) =>
  new ApiError(t('Dữ liệu chưa hợp lệ. Kiểm tra lại các ô đã nhập.'), { status: 400, code: 'VALIDATION', fields });
export const notFound = () =>
  new ApiError(t('Mục này không còn nữa. Tải lại trang để xem dữ liệu mới nhất.'), { status: 404, code: 'NOT_FOUND' });
export const conflict = (reason, detail) => new ApiError(reasonText(reason, detail), { status: 409, code: 'CONFLICT', reason, detail });
/** Lỗi ở đúng một ô, có lý do riêng. */
export function invalidField(name, reason) {
  const e = invalid({ [name]: fieldText(reason) });
  e.reason = reason;
  return e;
}
const invalidMany = (reason, count, fields) => new ApiError(reasonText(reason, { count }), { status: 400, code: 'VALIDATION', fields, reason, detail: { count } });
export function throwIfInvalid(fields) {
  if (Object.keys(fields).length) throw invalid(fields);
}

const TYPES = ['income', 'expense'];
const RECURRING_TYPES = [...TYPES, 'transfer'];
const ENTRY_TYPES = [...RECURRING_TYPES, 'adjustment'];
const WALLET_TYPES = ['cash', 'bank', 'ewallet', 'card', 'other'];
const FREQS = ['daily', 'weekly', 'monthly', 'yearly'];
const MODES = ['auto', 'confirm'];
export const MAX_NAME = 50;
export const MAX_NOTE = 500;
const MAX_IMPORT_KEY = 300;
const MAX_ID = 99_999_999_999_999;
const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
export const isType = (v) => TYPES.includes(v);
export const isId = (v) => Number.isSafeInteger(v) && v > 0 && v <= MAX_ID;
export function requireObject(body) {
  if (!isObject(body)) throw invalid({});
  return body;
}

/* ---------- Bản ghi ---------- */
/** Mọi trường của từng bảng, đúng thứ tự ghi vào bản sao lưu; trùng COLUMNS trong server/records.js. */
export const COLUMNS = {
  wallets: ['id', 'uid', 'name', 'type', 'icon', 'color', 'initial_balance', 'sort_order', 'archived', 'include_in_total', 'updated_at'],
  categories: ['id', 'uid', 'name', 'type', 'color', 'icon', 'sort_order', 'hidden', 'updated_at'],
  transactions: ['id', 'uid', 'date', 'type', 'amount', 'category_id', 'wallet_id', 'to_wallet_id', 'note', 'pending',
    'recurring_id', 'occurrence_date', 'import_key', 'created_at', 'updated_at', 'deleted_at'],
  recurring: ['id', 'uid', 'type', 'amount', 'category_id', 'wallet_id', 'to_wallet_id', 'note', 'freq', 'interval',
    'start_date', 'end_date', 'max_count', 'mode', 'active', 'last_generated', 'generated_count', 'updated_at'],
};

/** UUID v4. crypto.randomUUID chỉ có ở https và localhost, còn trang có thể được mở qua http trong mạng nhà. */
export function newUid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return [...bytes].map((b, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')).join('');
}

/** Bản ghi đủ trường để lưu. Không có `id` thì để kho tự cấp; trường thiếu thành null. */
export function makeRecord(table, value) {
  const out = {};
  for (const c of COLUMNS[table]) {
    if (c === 'id' && value.id === undefined) continue;
    out[c] = c === 'uid' ? value.uid ?? newUid() : value[c] ?? null;
  }
  return out;
}

/** Giao dịch được tính vào danh sách, số dư, ngân sách, báo cáo và CSV. */
export const isLive = (x) => x.deleted_at === null && !x.pending;
export const withoutDeleted = ({ deleted_at: _, ...x }) => x;

const collator = new Intl.Collator('vi');
export const byCategoryOrder = (a, b) =>
  (a.type < b.type ? -1 : a.type > b.type ? 1 : 0) || a.sort_order - b.sort_order || collator.compare(a.name, b.name) || a.id - b.id;
export const bySortOrder = (a, b) => a.sort_order - b.sort_order || a.id - b.id;
export const nextSortOrder = (list) => list.reduce((max, x) => Math.max(max, x.sort_order), -1) + 1;
/** Ví dùng khi không chỉ định: ví chưa lưu trữ đứng đầu danh sách. */
export const pickDefaultWallet = (wallets) => wallets.filter((w) => !w.archived).sort(bySortOrder)[0];

/** Số dư luôn tính lại từ giao dịch. */
export function withBalances(wallets, transactions) {
  const moved = new Map(wallets.map((w) => [w.id, 0]));
  const add = (id, n) => moved.set(id, (moved.get(id) ?? 0) + n);
  for (const x of transactions) {
    if (!isLive(x)) continue;
    add(x.wallet_id, x.type === 'income' || x.type === 'adjustment' ? x.amount : -x.amount);
    if (x.to_wallet_id !== null) add(x.to_wallet_id, x.amount);
  }
  return wallets.map((w) => ({ ...w, balance: w.initial_balance + moved.get(w.id) }));
}

/* ---------- Kiểm tra đầu vào: cùng giới hạn, cùng khoá lỗi và cùng thứ tự với server/validate.js ---------- */
// Mỗi hàm check* trả { value, fields }; nơi gọi tự quyết khi nào ném lỗi.
function amountError(n) {
  if (!Number.isSafeInteger(n) || n <= 0) return t('Số tiền phải là số nguyên lớn hơn 0.');
  return n > MAX_AMOUNT ? t('Số tiền tối đa là {max}.', { max: num(MAX_AMOUNT) }) : null;
}
/** Chỉ khoản điều chỉnh được âm. */
export function entryAmountError(type, amount) {
  if (type !== 'adjustment') return amountError(amount);
  if (!Number.isSafeInteger(amount) || amount === 0) return t('Số tiền điều chỉnh phải là số nguyên khác 0.');
  return amountError(Math.abs(amount));
}
const dateError = (v) => (isDate(v) ? null : t('Ngày phải có dạng YYYY-MM-DD, từ năm 1900 đến 2100.'));

const graphemes = new Intl.Segmenter('vi', { granularity: 'grapheme' });
export function isEmoji(s) {
  return typeof s === 'string' && s.length <= 32 && [...graphemes.segment(s)].length === 1 &&
    /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s);
}

/** Nửa ký tự còn lại khi chuỗi bị cắt giữa một emoji thành U+FFFD, như SQLite làm khi lưu. (toWellFormed chưa có ở trình duyệt cũ.) */
const wellFormed = (s) => s.replace(/[\ud800-\udfff]/gu, '\ufffd');
/** Dạng của tên khi lưu và khi so trùng. */
const cleanName = (s) => wellFormed(s.trim().normalize('NFC'));

/** Tên, màu, biểu tượng: phần chung của danh mục và ví. */
function checkLabel(input, { empty, long }) {
  const fields = {};
  const name = typeof input.name === 'string' ? cleanName(input.name) : '';
  if (!name) fields.name = empty;
  else if (name.length > MAX_NAME) fields.name = long;
  const colorOk = typeof input.color === 'string' && /^#[0-9a-f]{6}$/i.test(input.color);
  if (!colorOk) fields.color = t('Chọn một màu.');
  const icon = typeof input.icon === 'string' ? input.icon.trim() : input.icon;
  if (!isEmoji(icon)) fields.icon = t('Biểu tượng phải là đúng một emoji.');
  return { value: { name, color: colorOk ? input.color.toLowerCase() : null, icon }, fields };
}

/** Không truyền thì giữ `fallback`; chấp nhận cả 0/1. */
function flag(input, name, fallback, fields) {
  const v = input[name];
  if (v === undefined) return fallback;
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  fields[name] = t('Giá trị chưa hợp lệ.');
  return fallback;
}

/** @param current danh mục đang sửa, hoặc undefined khi tạo mới. */
export function checkCategory(input, { withType = true, current } = {}) {
  const { value, fields } = checkLabel(input, { empty: t('Nhập tên danh mục.'), long: t('Tên danh mục dài tối đa 50 ký tự.') });
  if (withType) {
    if (!isType(input.type)) fields.type = t('Chọn thu hoặc chi.');
    value.type = input.type;
  }
  value.hidden = flag(input, 'hidden', current?.hidden ?? false, fields);
  return { value, fields };
}

/** @param current ví đang sửa: trường tuỳ chọn không gửi thì giữ nguyên, để không lỡ tay làm đổi số dư. */
export function checkWallet(input, current) {
  const { value, fields } = checkLabel(input, { empty: t('Nhập tên ví.'), long: t('Tên ví dài tối đa 50 ký tự.') });
  if (!WALLET_TYPES.includes(input.type)) fields.type = t('Chọn loại ví.');
  value.type = input.type;
  value.initial_balance = input.initial_balance === undefined ? current?.initial_balance ?? 0 : input.initial_balance;
  if (!Number.isSafeInteger(value.initial_balance) || Math.abs(value.initial_balance) > MAX_AMOUNT) {
    fields.initial_balance = t('Số dư ban đầu phải là số nguyên, tối đa {max}.', { max: num(MAX_AMOUNT) });
  }
  value.include_in_total = flag(input, 'include_in_total', current?.include_in_total ?? true, fields);
  value.archived = flag(input, 'archived', current?.archived ?? false, fields);
  return { value, fields };
}

/** Loại, số tiền, ghi chú. */
function checkMoney(input, types) {
  const fields = {};
  if (!types.includes(input.type)) fields.type = t('Loại giao dịch chưa hợp lệ.');
  // Loại không dùng được thì các trường khác được kiểm tra như một khoản thu/chi chưa rõ loại.
  const amount = entryAmountError(fields.type ? null : input.type, input.amount);
  if (amount) fields.amount = amount;
  const raw = input.note ?? '';
  const note = typeof raw === 'string' ? raw.trim() : '';
  if (typeof raw !== 'string') fields.note = t('Ghi chú phải là chữ.');
  else if (note.length > MAX_NOTE) fields.note = t('Ghi chú dài tối đa {n} ký tự.', { n: MAX_NOTE });
  return { value: { type: input.type, amount: input.amount, note: wellFormed(note) }, fields };
}

/** Mọi trường trừ danh mục và ví, vì CSV tra hai thứ đó theo tên. */
function checkBase(input, types = ENTRY_TYPES) {
  const { value, fields } = checkMoney(input, types);
  const date = dateError(input.date);
  if (date) fields.date = date;
  value.date = input.date;
  return { value, fields };
}

/**
 * Bảng quy tắc danh mục/ví theo loại giao dịch; ghi kết quả vào `value` và `fields`.
 * @param refs { findCategory(id), hasWallet(id), walletId: ví dùng khi không truyền wallet_id }
 */
function checkLinks(input, { findCategory, hasWallet, walletId }, value, fields) {
  const type = fields.type ? null : input.type;
  const empty = (v) => v === undefined || v === null;
  const walletExists = (id) => isId(id) && hasWallet(id);

  value.wallet_id = input.wallet_id ?? walletId ?? null;
  if (!walletExists(value.wallet_id)) fields.wallet_id = t('Chọn ví.');

  if (type === 'transfer' || type === 'adjustment') {
    value.category_id = null;
    if (!empty(input.category_id)) fields.category_id = t('Chuyển khoản và điều chỉnh số dư không có danh mục.');
  } else {
    value.category_id = input.category_id;
    const category = isId(input.category_id) ? findCategory(input.category_id) : undefined;
    if (!category) fields.category_id = t('Chọn danh mục.');
    else if (type && category.type !== type) fields.category_id = t('Danh mục này không cùng loại thu/chi với giao dịch.');
  }

  value.to_wallet_id = null;
  if (type === 'transfer') {
    value.to_wallet_id = input.to_wallet_id;
    if (!walletExists(input.to_wallet_id)) fields.to_wallet_id = t('Chọn ví đến.');
    else if (input.to_wallet_id === value.wallet_id) fields.to_wallet_id = t('Ví đến phải khác ví đi.');
  } else if (type && !empty(input.to_wallet_id)) fields.to_wallet_id = t('Chỉ chuyển khoản mới có ví đến.');
}

/** Khoá chống trùng đã cắt khoảng trắng, null nếu trống, undefined nếu không hợp lệ. */
export function parseImportKey(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const key = wellFormed(raw.trim());
  return key.length > MAX_IMPORT_KEY ? undefined : key || null;
}
const importKeyError = () => t('Khoá chống trùng phải là chuỗi tối đa {n} ký tự.', { n: MAX_IMPORT_KEY });

/** `refs.importKey`: khoá dùng khi không gửi import_key (giao dịch đang sửa). */
export function checkTransaction(input, refs, types = ENTRY_TYPES) {
  const { value, fields } = checkBase(input, types);
  checkLinks(input, refs, value, fields);
  value.import_key = input.import_key === undefined ? refs.importKey ?? null : parseImportKey(input.import_key);
  if (value.import_key === undefined) fields.import_key = importKeyError();
  return { value, fields };
}

export function checkConfirm(body, current) {
  const { amount = current.amount, date = current.date } = requireObject(body);
  const errors = { amount: entryAmountError(current.type, amount), date: dateError(date) };
  throwIfInvalid(Object.fromEntries(Object.entries(errors).filter(([, message]) => message)));
  return { amount, date };
}

const intBetween = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;

/** @param current quy tắc đang sửa: end_date, max_count, active không gửi thì giữ nguyên. */
export function checkRecurring(input, refs, current) {
  const { value, fields } = checkMoney(input, RECURRING_TYPES);
  checkLinks(input, refs, value, fields);
  const optional = (name) => (input[name] === undefined ? current?.[name] ?? null : input[name]);

  if (!FREQS.includes(input.freq)) fields.freq = t('Chọn chu kỳ lặp.');
  if (!intBetween(input.interval, 1, 365)) fields.interval = t('Khoảng cách phải là số nguyên từ 1 đến 365.');
  const start = dateError(input.start_date);
  if (start) fields.start_date = start;
  else if (current?.generated_count > 0 && input.start_date !== current.start_date) {
    fields.start_date = t('Không đổi được ngày bắt đầu khi đã có kỳ được tạo.');
  }
  const end_date = optional('end_date');
  if (end_date !== null) {
    if (!isDate(end_date)) fields.end_date = dateError(end_date);
    else if (!fields.start_date && end_date < input.start_date) fields.end_date = t('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  }
  const max_count = optional('max_count');
  if (max_count !== null && !intBetween(max_count, 1, 1000)) fields.max_count = t('Số kỳ phải là số nguyên từ 1 đến 1000.');
  if (!MODES.includes(input.mode)) fields.mode = t('Chọn cách ghi: tự động hoặc chờ xác nhận.');

  Object.assign(value, {
    freq: input.freq, interval: input.interval, start_date: input.start_date, end_date, max_count, mode: input.mode,
    active: flag(input, 'active', current?.active ?? true, fields),
  });
  return { value, fields };
}

/** resume_from chỉ có nghĩa khi sau yêu cầu này quy tắc đang chạy. */
export function checkResume(resumeFrom, { value, fields }) {
  if (resumeFrom === undefined) return;
  if (!isDate(resumeFrom)) fields.resume_from = dateError(resumeFrom);
  else if (!fields.active && !value.active) {
    fields.resume_from = t('Chỉ dùng được khi khoản định kỳ đang chạy.');
  }
}

export function checkToday(today) {
  const error = dateError(today);
  throwIfInvalid(error ? { today: error } : {});
}

const MAX_BULK = 100_000;
const BULK_ACTIONS = ['delete', 'restore', 'set_category', 'set_wallet'];
/** Bước kiểm tra chỉ dựa vào yêu cầu, trước khi tra từng giao dịch. */
export function checkBulk(body, { findCategory, hasWallet }) {
  const { ids, action, category_id, wallet_id } = requireObject(body);
  const fields = {};
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_BULK || !ids.every(isId)) {
    fields.ids = t('Chọn từ 1 đến {max} giao dịch.', { max: num(MAX_BULK) });
  }
  if (!BULK_ACTIONS.includes(action)) fields.action = t('Giá trị chưa hợp lệ.');
  const category = action === 'set_category' && isId(category_id) ? findCategory(category_id) : undefined;
  if (action === 'set_category' && !category) fields.category_id = t('Chọn danh mục.');
  if (action === 'set_wallet' && !(isId(wallet_id) && hasWallet(wallet_id))) fields.wallet_id = t('Chọn ví.');
  const skipMissing = flag(body, 'skip_missing', false, fields);
  throwIfInvalid(fields);
  return { ids: [...new Set(ids)], action, category, wallet_id, skipMissing };
}

const MAX_IMPORT = 100_000;
const isBatch = (list) => Array.isArray(list) && list.length >= 1 && list.length <= MAX_IMPORT;

export function checkImportKeys(body) {
  const { keys } = requireObject(body);
  if (!isBatch(keys) || !keys.every(parseImportKey)) {
    throw invalid({ keys: t('Phải là danh sách từ 1 đến {max} khoá chống trùng.', { max: num(MAX_IMPORT) }) });
  }
  return keys;
}

/**
 * Lô giao dịch đọc từ sao kê: một mục sai thì không nhập gì.
 * @param wire  chuyển từng mục như khi gửi qua JSON
 * @param pause (số mục đã xét) được chờ sau mỗi nhóm, để lô lớn không làm đứng giao diện
 */
export async function checkImportItems({ items, force: again }, refs, { wire, pause }) {
  const invalidInput = {};
  const force = flag({ force: again }, 'force', false, invalidInput);
  if (!isBatch(items)) invalidInput.items = t('Chọn từ 1 đến {max} giao dịch.', { max: num(MAX_IMPORT) });
  throwIfInvalid(invalidInput);
  const errors = [];
  const check = (item, i) => {
    if (!isObject(item)) {
      errors.push([`items[${i}]`, t('Giá trị chưa hợp lệ.')]);
      return undefined;
    }
    const { value, fields } = checkTransaction(item, refs);
    if (value.import_key === null) fields.import_key = t('Thiếu khoá chống trùng.');
    for (const [name, message] of Object.entries(fields)) errors.push([`items[${i}].${name}`, message]);
    return value;
  };
  const values = [];
  for (let i = 0; i < items.length; i++) {
    if (i && i % 2000 === 0) await pause(i);
    values.push(check(wire(items[i]), i));
  }
  if (errors.length) {
    throw invalidMany('ITEMS_INVALID', errors.length, Object.fromEntries(errors.slice(0, MAX_REPORTED)));
  }
  return { values, force };
}

/** `ids` phải là đúng tập mã của `list`, mỗi mã một lần. */
export function checkOrder(ids, list) {
  const given = new Set(Array.isArray(ids) ? ids : []);
  const complete = Array.isArray(ids) && ids.length === list.length && given.size === ids.length && list.every((x) => given.has(x.id));
  if (!complete) throw invalid({ ids: t('Phải gồm đủ mọi mục, mỗi mục đúng một lần.') });
}

export function checkLimit(body) {
  const { monthly_limit } = requireObject(body);
  const error = amountError(monthly_limit);
  if (error) throw invalid({ monthly_limit: error });
  return monthly_limit;
}

/* ---------- Tham số truy vấn: '', null, undefined coi như không truyền, giống qs() của adapter HTTP ---------- */
const param = (query, name) => String(query[name] ?? '');

function queryInt(query, name, { fallback, min, max = Number.MAX_SAFE_INTEGER, clamp = false }, fields) {
  const raw = param(query, name);
  if (raw === '') return fallback;
  const n = /^\d{1,15}$/.test(raw) ? Number(raw) : NaN;
  if (clamp && n > max) return max;
  if (n >= min && n <= max) return n;
  fields[name] = t('Giá trị chưa hợp lệ.');
  return fallback;
}
function queryMonth(query, name, fields) {
  const raw = param(query, name) || thisMonth();
  if (!isMonth(raw)) fields[name] = t('Tháng chưa đúng.');
  return raw;
}
function queryRange(query, fields) {
  const from = param(query, 'from');
  const to = param(query, 'to');
  if (from && !isDate(from)) fields.from = t('Chọn ngày hợp lệ.');
  if (to && !isDate(to)) fields.to = t('Chọn ngày hợp lệ.');
  if (from && to && !fields.from && !fields.to && from > to) fields.to = t('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  return { from, to };
}
const queryWallet = (query, fields) => queryInt(query, 'wallet_id', { fallback: null, min: 1 }, fields);
/** Chạy `read(fields)`, ném lỗi nếu có tham số sai. */
function checked(read) {
  const fields = {};
  const value = read(fields);
  throwIfInvalid(fields);
  return value;
}

const fold = (text) => wellFormed(String(text ?? '')).normalize('NFC').toLocaleLowerCase('vi');

export const checkFilter = (query = {}) => checked((fields) => {
  const range = queryRange(query, fields);
  const type = param(query, 'type');
  if (type && !ENTRY_TYPES.includes(type)) fields.type = t('Loại giao dịch chưa hợp lệ.');
  return {
    ...range, type, q: fold(query.q).trim(),
    category_id: queryInt(query, 'category_id', { fallback: null, min: 1 }, fields),
    wallet_id: queryWallet(query, fields),
    limit: queryInt(query, 'limit', { fallback: 50, min: 1, max: 500, clamp: true }, fields),
    offset: queryInt(query, 'offset', { fallback: 0, min: 0 }, fields),
  };
});
export const checkRange = (from, to) => checked((fields) => queryRange({ from, to }, fields));
export const checkMonth = (month) => checked((fields) => queryMonth({ month }, 'month', fields));
export const checkSummary = (month, wallet_id) => checked((fields) => ({
  month: queryMonth({ month }, 'month', fields), wallet_id: queryWallet({ wallet_id }, fields),
}));
export const checkTrend = (months, end, wallet_id) => checked((fields) => ({
  months: queryInt({ months }, 'months', { fallback: 12, min: 1, max: 36 }, fields),
  end: queryMonth({ end }, 'end', fields), wallet_id: queryWallet({ wallet_id }, fields),
}));

const MAX_UPCOMING_DAYS = 366;
export const checkUpcoming = (from, to) => checked((fields) => {
  const range = queryRange({ from, to }, fields);
  if (!range.from) fields.from = t('Chọn ngày hợp lệ.');
  if (!range.to) fields.to = t('Chọn ngày hợp lệ.');
  if (!fields.from && !fields.to && daysBetween(range.from, range.to) >= MAX_UPCOMING_DAYS) {
    fields.to = t('Khoảng ngày tối đa {n} ngày.', { n: MAX_UPCOMING_DAYS });
  }
  return range;
});

/* ---------- Danh sách giao dịch ---------- */
export const oldestFirst = (a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1);

/** `list` xếp mới nhất trước; `f` là kết quả của checkFilter. */
export function queryTransactions(list, f) {
  const hit = list.filter((x) => isLive(x) &&
    (!f.from || x.date >= f.from) && (!f.to || x.date <= f.to) && (!f.type || x.type === f.type) &&
    (!f.category_id || x.category_id === f.category_id) &&
    (!f.wallet_id || x.wallet_id === f.wallet_id || x.to_wallet_id === f.wallet_id) && (!f.q || fold(x.note).includes(f.q)));
  const sum = totals(hit);
  return {
    items: hit.slice(f.offset, f.offset + f.limit).map(withoutDeleted),
    total: hit.length, sum_income: sum.income, sum_expense: sum.expense,
  };
}

/** Chuyển khoản và điều chỉnh số dư không phải thu hay chi. */
function totals(list) {
  const out = { income: 0, expense: 0 };
  for (const x of list) if (isType(x.type)) out[x.type] += x.amount;
  return out;
}

/* ---------- Báo cáo ---------- */
/** Những khoản thu/chi được tính vào báo cáo; `wallet_id` null là mọi ví. */
export const reportable = (list, wallet_id = null) =>
  list.filter((x) => isLive(x) && isType(x.type) && (wallet_id === null || x.wallet_id === wallet_id));

/** `list` đã qua reportable, giống mọi hàm báo cáo bên dưới. */
export function summary(list, month) {
  const prevMonth = addMonths(month, -1);
  const inMonth = list.filter((x) => x.date.startsWith(month));
  const { income, expense } = totals(inMonth);
  const cats = new Map();
  const days = new Map();
  const last = Number(monthRange(month).to.slice(8));
  for (let d = 1; d <= last; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    days.set(date, { date, income: 0, expense: 0 });
  }
  for (const x of inMonth) {
    days.get(x.date)[x.type] += x.amount;
    const c = cats.get(x.category_id) || { category_id: x.category_id, type: x.type, total: 0, count: 0 };
    c.total += x.amount;
    c.count += 1;
    cats.set(x.category_id, c);
  }
  return {
    month, income, expense, balance: income - expense,
    prev: totals(list.filter((x) => x.date.startsWith(prevMonth))),
    by_category: [...cats.values()].sort((a, b) => b.total - a.total || a.category_id - b.category_id),
    by_day: [...days.values()],
  };
}

export function trend(list, months, end) {
  const out = new Map();
  for (let i = months - 1; i >= 0; i--) {
    const month = addMonths(end, -i);
    out.set(month, { month, income: 0, expense: 0 });
  }
  for (const x of list) {
    const row = out.get(x.date.slice(0, 7));
    if (row) row[x.type] += x.amount;
  }
  return [...out.values()];
}

export function budgetsWithSpent(budgets, list) {
  const spent = new Map();
  for (const x of list) if (x.type === 'expense') spent.set(x.category_id, (spent.get(x.category_id) || 0) + x.amount);
  return budgets.map((b) => ({ category_id: b.category_id, monthly_limit: b.monthly_limit, spent: spent.get(b.category_id) || 0 }));
}
export const totalSpent = (list) => totals(list).expense;

/* ---------- CSV ---------- */
const CSV_COLUMNS = ['date', 'type', 'category', 'amount', 'note', 'wallet', 'to_wallet'];
const REQUIRED_COLUMNS = ['date', 'type', 'category', 'amount'];

// Ô bắt đầu bằng các ký tự này bị Excel hiểu là công thức nên khi xuất phải thêm dấu ' ở trước.
// Quy tắc giống hệt server/csv.js để file CSV đi qua lại giữa hai chế độ không đổi nội dung.
const RISKY = /^'*[=+\-@\t\r\n]/;
const ESCAPED = /^'+[=+\-@\t\r\n]/;
const unescapeFormula = (text) => (ESCAPED.test(text) ? text.slice(1) : text);
function csvCell(value) {
  if (typeof value === 'number') return String(value); // số âm không phải công thức
  const text = RISKY.test(value) ? "'" + value : value;
  return /[",\r\n]|^\s|\s$/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

/** `categories`, `wallets`: Map theo id. */
export function toCsv(list, categories, wallets) {
  const rows = [CSV_COLUMNS, ...list.map((x) => [x.date, x.type, categories.get(x.category_id)?.name ?? '', x.amount, x.note,
    wallets.get(x.wallet_id)?.name ?? '', wallets.get(x.to_wallet_id)?.name ?? ''])];
  return '\ufeff' + rows.map((r) => r.map(csvCell).join(',') + '\r\n').join('');
}

/** Trả về [{ line, cells, error }]; `line` là dòng trong file nơi bản ghi bắt đầu. Bỏ qua dòng trống. */
export function parseCsv(text) {
  if (text.startsWith('\ufeff')) text = text.slice(1);
  const n = text.length;
  const records = [];
  let i = 0;
  let line = 1;
  // Một bản ghi hỏng đã đi qua mọi chỗ xuống dòng trước doomedEnd khi đang ở trong ngoặc kép.
  // Bản ghi sau mà cũng xuống dòng trong ngoặc kép ở vùng đó thì chắc chắn hỏng y như vậy, nên
  // dừng ngay; nếu không, thời gian đọc sẽ tăng theo bình phương số dòng.
  let doomedEnd = 0;
  let doomedError = null;

  while (i < n) {
    const recordStart = i;
    const record = { line, cells: [], error: null };
    let sawQuote = false;

    for (;;) {
      const quoted = text[i] === '"';
      let cell;
      if (quoted) {
        sawQuote = true;
        const start = ++i;
        let closed = false;
        let doomed = false;
        while (i < n) {
          const c = text[i];
          if (c === '"') {
            if (text[i + 1] !== '"') { closed = true; break; }
            i += 2;
            continue;
          }
          if (c === '\n' || (c === '\r' && text[i + 1] !== '\n')) {
            if (i < doomedEnd) { doomed = true; break; }
            line++;
          }
          i++;
        }
        if (!closed) {
          record.error = doomed ? doomedError : t('Dấu ngoặc kép không được đóng.');
          break;
        }
        cell = text.slice(start, i).replaceAll('""', '"');
        i++;
      }
      const start = i;
      while (i < n && text[i] !== ',' && text[i] !== '\n' && text[i] !== '\r') i++;
      const rest = text.slice(start, i);
      if (!quoted) cell = rest;
      else if (rest.trim()) {
        record.error = t('Có ký tự thừa sau dấu ngoặc kép đóng.');
        break;
      }
      record.cells.push(cell);
      if (text[i] !== ',') break;
      i++;
    }

    if (record.error) {
      if (i > doomedEnd) {
        doomedEnd = i;
        doomedError = record.error;
      }
      line = record.line;
      i = recordStart;
      while (i < n && text[i] !== '\n' && text[i] !== '\r') i++;
    }
    if (i < n) {
      i += text[i] === '\r' && text[i + 1] === '\n' ? 2 : 1;
      line++;
    }
    const blank = !sawQuote && record.cells.length === 1 && record.cells[0].trim() === '';
    if (!blank) records.push(record);
  }
  return records;
}

/** Bảng quy tắc danh mục/ví theo loại giao dịch, áp cho tên trong một dòng CSV. */
function nameErrors({ type, category, wallet, toWallet }) {
  const errors = [];
  if (type === 'transfer' || type === 'adjustment') {
    if (category) errors.push(t('Chuyển khoản và điều chỉnh số dư không có danh mục.'));
  } else if (!category) errors.push(t('Thiếu tên danh mục.'));
  if (type === 'transfer') {
    if (!toWallet) errors.push(t('Thiếu ví đến.'));
    else if (toWallet === wallet) errors.push(t('Ví đến phải khác ví đi.'));
  } else if (toWallet) errors.push(t('Chỉ chuyển khoản mới có ví đến.'));
  if (category.length > MAX_NAME) errors.push(t('Tên danh mục dài tối đa 50 ký tự.'));
  if (wallet.length > MAX_NAME || toWallet.length > MAX_NAME) errors.push(t('Tên ví dài tối đa 50 ký tự.'));
  return errors;
}

/** Đọc nội dung CSV thành các dòng hợp lệ và danh sách lỗi theo dòng. `defaultName`: ví dùng khi ô ví trống. */
export function readImport(csv, defaultName) {
  if (typeof csv !== 'string' || !csv.trim()) throw invalidField('csv', 'CSV_EMPTY');
  const [head, ...records] = parseCsv(csv);
  const names = (head?.cells ?? []).map((c) => c.trim().toLowerCase());
  if (!head || head.error || REQUIRED_COLUMNS.some((c) => !names.includes(c))) {
    throw invalidField('csv', 'CSV_BAD_HEADER');
  }
  const valid = [];
  const errors = [];
  for (const { line, cells, error } of records) {
    if (error) { errors.push({ line, message: error }); continue; }
    if (cells.slice(names.length).some((c) => c.trim())) {
      errors.push({ line, message: t('Dòng có nhiều cột hơn dòng đầu (ô chứa dấu phẩy phải đặt trong ngoặc kép).') });
      continue;
    }
    const cell = (c) => cells[names.indexOf(c)] ?? '';
    const nameCell = (c) => cleanName(unescapeFormula(cell(c)));
    const amount = cell('amount').trim();
    const { fields, value } = checkBase({
      date: cell('date').trim(), type: cell('type').trim(),
      amount: /^-?\d+$/.test(amount) ? Number(amount) : NaN, note: unescapeFormula(cell('note')),
    });
    const link = { category: nameCell('category'), wallet: nameCell('wallet') || defaultName, toWallet: nameCell('to_wallet') };
    const messages = [...Object.values(fields), ...(fields.type ? [] : nameErrors({ type: value.type, ...link }))];
    if (messages.length) errors.push({ line, message: messages.join(' ') });
    else valid.push({ value, ...link });
  }
  return { valid, errors };
}
// Danh mục và ví được tạo khi file CSV nhắc tới tên chưa có; trùng server/routes/data.js.
export const CSV_CATEGORY = { color: '#64748b', icon: '🏷️', hidden: false };
export const CSV_WALLET = { type: 'other', icon: '👛', color: '#64748b', initial_balance: 0, archived: false, include_in_total: true };

/* ---------- Sao lưu ---------- */
const MAX_REPORTED = 20;
const LISTS = {
  1: ['categories', 'transactions', 'budgets'],
  2: ['wallets', 'categories', 'transactions', 'budgets', 'recurring'],
};
const V1_WALLET_ID = 1;
// Trường thêm sau khi bản 2 đã phát hành: file cũ thiếu thì coi là null.
const OPTIONAL = ['import_key'];
const isStamp = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v));
const isUid = (v) =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const isCount = (v) => Number.isSafeInteger(v) && v >= 0 && v <= MAX_ID;

/** Có đúng khung của file sao lưu bản 1 hoặc 2 không (chưa xét từng bản ghi). */
export const looksLikeBackup = (data) =>
  isObject(data) && (data.version === 1 || data.version === 2) && LISTS[data.version].every((key) => Array.isArray(data[key]));

/**
 * Kiểm tra toàn bộ file sao lưu (bản 1 hoặc 2) trước khi thay dữ liệu; cùng quy tắc với server/backup.js.
 * Bản 1 được chuyển thành dạng bản 2: mọi giao dịch thuộc ví mặc định, `uid` để trống cho makeRecord tự sinh.
 */
export function checkBackup(data) {
  const { version } = requireObject(data);
  if (version !== 1 && version !== 2) throw invalidField('version', 'BACKUP_VERSION');
  const isV1 = version === 1;
  const missing = {};
  for (const key of LISTS[version]) if (!Array.isArray(data[key])) missing[key] = t('File sao lưu thiếu một phần dữ liệu.');
  if (!isV1 && data.import_keys !== undefined && !Array.isArray(data.import_keys)) missing.import_keys = t('Giá trị chưa hợp lệ.');
  throwIfInvalid(missing);

  const now = new Date().toISOString();
  const fields = {};
  let count = 0;
  const report = (key, message) => { if (count++ < MAX_REPORTED) fields[key] = message; };
  const collect = (key, check) => data[key].map((item, i) => {
    const result = isObject(item) ? check(item) : { fields: { '': t('Giá trị chưa hợp lệ.') } };
    for (const [name, message] of Object.entries(result.fields)) report(`${key}[${i}]${name && `.${name}`}`, message);
    return result.value;
  });
  const uniqueId = (seen, id, errors, name = 'id') => {
    if (!isId(id)) errors[name] = t('Mã phải là số nguyên dương.');
    else if (seen.has(id)) errors[name] = t('Mã bị trùng.');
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
        if (!isUid(item.uid) || uids.has(item.uid)) errors.uid = t('Mã nhận dạng không hợp lệ hoặc bị trùng.');
        uids.add(item.uid);
        if (!isStamp(item.updated_at)) errors.updated_at = t('Thời điểm sửa không hợp lệ.');
        // Đoán giá trị cho trường bị thiếu có thể làm sai số dư hay làm sống lại mục đã xoá, nên báo lỗi.
        for (const name of COLUMNS[table]) if (item[name] === undefined && !OPTIONAL.includes(name)) errors[name] ??= t('Thiếu trường này.');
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
    const key = JSON.stringify([scope, value.name]);
    if (names.has(key)) errors.name ??= message;
    names.add(key);
  };
  const sortOrder = (item, { value, fields: errors }) => {
    value.sort_order = item.sort_order;
    if (!isCount(item.sort_order)) errors.sort_order = t('Giá trị chưa hợp lệ.');
  };

  const wallets = isV1
    ? { list: [{ ...defaultWallet(), id: V1_WALLET_ID, updated_at: now }], byId: new Map([[V1_WALLET_ID, true]]) }
    : collectRecords('wallets', (item) => {
      const result = checkWallet(item);
      uniqueName(result, 'wallet', t('Ví bị trùng tên.'));
      sortOrder(item, result);
      return result;
    });
  if (!wallets.list.some((w) => w?.archived === false)) report('wallets', t('Phải có ít nhất một ví đang dùng.'));

  const categories = collectRecords('categories', (item) => {
    const result = checkCategory(item);
    uniqueName(result, result.value.type, t('Danh mục bị trùng tên.'));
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
    const { last_generated: last, generated_count: made } = item;
    if (last !== null && !isDate(last)) errors.last_generated = t('Ngày không hợp lệ.');
    // Đã sinh mà không biết kỳ cuối thì lần chạy sau sẽ sinh trùng. Chiều ngược lại hợp lệ: các kỳ bị bỏ qua khi bật lại.
    if (!isCount(made) || (made > 0 && last === null)) errors.generated_count = t('Số kỳ đã tạo không khớp với kỳ cuối.');
    Object.assign(value, { last_generated: last, generated_count: made });
    return result;
  });

  const transactions = collectRecords('transactions', (item) => {
    const result = isV1
      ? checkTransaction({ ...item, wallet_id: undefined, to_wallet_id: undefined, import_key: undefined }, refs, TYPES)
      : checkTransaction(item, refs);
    const { value, fields: errors } = result;
    if (!isStamp(item.created_at)) errors.created_at = t('Thời điểm tạo không hợp lệ.');
    value.created_at = item.created_at;
    if (isV1) {
      Object.assign(value, { pending: false, updated_at: item.created_at });
      return result;
    }
    if (item.recurring_id !== null && !recurring.byId.has(item.recurring_id)) errors.recurring_id = t('Khoản định kỳ không tồn tại.');
    if (item.occurrence_date !== null && !isDate(item.occurrence_date)) errors.occurrence_date = t('Ngày không hợp lệ.');
    if (item.deleted_at !== null && !isStamp(item.deleted_at)) errors.deleted_at = t('Thời điểm xoá không hợp lệ.');
    Object.assign(value, {
      pending: flag(item, 'pending', false, errors), recurring_id: item.recurring_id, occurrence_date: item.occurrence_date,
      // Thùng rác so sánh thời điểm theo chuỗi nên phải cùng một múi giờ.
      deleted_at: item.deleted_at === null || errors.deleted_at ? null : new Date(item.deleted_at).toISOString(),
    });
    return result;
  });

  const seen = new Set();
  const budgets = collect('budgets', (item) => {
    const errors = {};
    uniqueId(seen, item.category_id, errors, 'category_id');
    seen.add(item.category_id);
    if (!errors.category_id && categories.byId.get(item.category_id)?.type !== 'expense') {
      errors.category_id = t('Hạn mức phải thuộc một danh mục chi có trong bản sao lưu.');
    }
    const limit = amountError(item.monthly_limit);
    if (limit) errors.monthly_limit = limit;
    return { value: { category_id: item.category_id, monthly_limit: item.monthly_limit }, fields: errors };
  });

  const budget_total = isV1 ? null : data.budget_total;
  const totalError = budget_total === null ? null : amountError(budget_total);
  if (totalError) report('budget_total', totalError);

  const seenKeys = new Set();
  const import_keys = isV1 || !data.import_keys ? [] : collect('import_keys', (item) => {
    const errors = {};
    const key = parseImportKey(item.key);
    if (!key) errors.key = importKeyError();
    else if (seenKeys.has(key)) errors.key = t('Mã bị trùng.');
    seenKeys.add(key);
    if (!isStamp(item.created_at)) errors.created_at = t('Thời điểm tạo không hợp lệ.');
    return { value: { key, created_at: item.created_at }, fields: errors };
  });

  if (count) {
    throw invalidMany('BACKUP_INVALID', count, fields);
  }
  // Khoá của giao dịch luôn phải được ghi nhớ, dù file cũ không có danh sách này hay danh sách bị thiếu.
  for (const x of transactions.list) {
    if (x.import_key === null || seenKeys.has(x.import_key)) continue;
    seenKeys.add(x.import_key);
    import_keys.push({ key: x.import_key, created_at: x.created_at });
  }
  return {
    wallets: wallets.list, categories: categories.list, recurring: recurring.list, transactions: transactions.list,
    budgets, budget_total, import_keys,
  };
}

/* ---------- Danh mục, ví mặc định và dữ liệu mẫu ---------- */
// Trùng với danh mục mặc định của server/db.js.
const DEFAULTS = [
  ['food', 'expense', 'Ăn uống', '#ef4444', '🍜'],
  ['move', 'expense', 'Đi lại', '#f97316', '🛵'],
  ['home', 'expense', 'Nhà ở', '#8b5cf6', '🏠'],
  ['bill', 'expense', 'Hoá đơn', '#0ea5e9', '🧾'],
  ['shop', 'expense', 'Mua sắm', '#ec4899', '🛒'],
  ['fun', 'expense', 'Giải trí', '#eab308', '🎬'],
  ['health', 'expense', 'Sức khoẻ', '#14b8a6', '💊'],
  ['learn', 'expense', 'Giáo dục', '#3b82f6', '📚'],
  ['other', 'expense', 'Khác', '#64748b', '📦'],
  ['salary', 'income', 'Lương', '#22c55e', '💰'],
  ['bonus', 'income', 'Thưởng', '#84cc16', '🎁'],
  ['invest', 'income', 'Đầu tư', '#10b981', '📈'],
  ['income', 'income', 'Thu khác', '#6b7280', '💵'],
];
/** Đủ trường của kho mới: thứ tự theo vị trí trong danh sách trên, đếm riêng từng loại. */
export const defaultCategories = () => DEFAULTS.map(([, type, name, color, icon], i) => ({
  name: t(name), type, color, icon, hidden: false, sort_order: DEFAULTS.slice(0, i).filter((d) => d[1] === type).length,
}));
/** Ví có sẵn: sổ mới, sổ nâng cấp từ bản 1, và khi khôi phục file bản 1. */
export const defaultWallet = () => ({
  name: t('Tiền mặt'), type: 'cash', icon: '💵', color: '#22c55e',
  initial_balance: 0, sort_order: 0, archived: false, include_in_total: true,
});

// Mức quy đổi xấp xỉ để số mẫu trông tự nhiên ở từng tiền tệ; không phải tỷ giá.
const SCALE = { VND: 1, KRW: 1 / 18, JPY: 1 / 160, TWD: 1 / 800, THB: 1 / 700, CNY: 1 / 3500 };

/** { food: id, move: id… } của các danh mục mặc định còn trong sổ, nhận ra theo tên rồi tới biểu tượng. */
export function defaultCategoryIds(categories) {
  const ids = {};
  for (const [key, type, name, , icon] of DEFAULTS) {
    const hit = categories.find((c) => c.type === type && (c.name === t(name) || c.name === name)) ||
      categories.find((c) => c.type === type && c.icon === icon);
    if (hit) ids[key] = hit.id;
  }
  return ids;
}

/** Khoảng 4 tháng dữ liệu mẫu tính tới `now`. Danh mục mẫu nào người dùng đã xoá thì bỏ qua. */
export function sampleData(categories, now, currency) {
  const scale = SCALE[currency] ?? 1 / 20000;
  const cat = defaultCategoryIds(categories);
  let seed = 20260101;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const between = (a, b) => Math.max(1, scale === 1 ? Math.round((a + rnd() * (b - a)) / 1000) * 1000 : Math.round((a + rnd() * (b - a)) * scale));
  const transactions = [];
  const push = (date, type, key, amount, note) => {
    if (cat[key] && date <= now) transactions.push({ date, type, amount, category_id: cat[key], note: t(note) });
  };
  const meals = ['Cơm trưa', 'Phở sáng', 'Cà phê', 'Đi chợ', 'Ăn tối với bạn'];
  const month = now.slice(0, 7);
  for (let back = 3; back >= 0; back--) {
    const m = addMonths(month, -back);
    const last = Number(monthRange(m).to.slice(8));
    const day = (d) => `${m}-${String(Math.min(d, last)).padStart(2, '0')}`;
    push(day(1), 'income', 'salary', between(16e6, 16e6), 'Lương tháng');
    push(day(2), 'expense', 'home', between(4e6, 4e6), 'Tiền thuê nhà');
    push(day(5), 'expense', 'bill', between(420e3, 680e3), 'Điện, nước');
    push(day(6), 'expense', 'bill', between(220e3, 220e3), 'Internet');
    for (let d = 1; d <= last; d++) {
      push(day(d), 'expense', 'food', between(35e3, 160e3), meals[Math.floor(rnd() * meals.length)]);
      if (rnd() < 0.3) push(day(d), 'expense', 'move', between(30e3, 90e3), 'Đổ xăng');
    }
    push(day(9), 'expense', 'shop', between(250e3, 900e3), 'Quần áo');
    push(day(14), 'expense', 'fun', between(120e3, 350e3), 'Xem phim');
    push(day(18), 'expense', 'learn', between(300e3, 500e3), 'Mua sách');
    if (back % 2) push(day(20), 'expense', 'health', between(150e3, 450e3), 'Thuốc cảm');
    if (back === 1) push(day(25), 'income', 'bonus', between(3e6, 3e6), 'Thưởng dự án');
  }
  const limit = (key, amount) => cat[key] && { category_id: cat[key], monthly_limit: Math.max(1, Math.round(amount * scale)) };
  return { transactions, budgets: [limit('food', 3e6), limit('move', 8e5), limit('shop', 3e5), limit('fun', 2.2e5)].filter(Boolean) };
}
