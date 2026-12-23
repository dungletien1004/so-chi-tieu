import { invalid } from './errors.js';
import { isDate, isMonth, currentMonth } from './dates.js';

/** 1.000 tỷ: đủ rộng cho cá nhân, và tổng của ~9.000 khoản tối đa vẫn là số nguyên chính xác trong JS. */
export const MAX_AMOUNT = 1_000_000_000_000;
export const MAX_NAME = 50;
export const MAX_NOTE = 500;
export const MAX_IMPORT_KEY = 300;

const TYPES = new Set(['income', 'expense']);
const RECURRING_TYPES = ['income', 'expense', 'transfer'];
export const ENTRY_TYPES = [...RECURRING_TYPES, 'adjustment'];
const WALLET_TYPES = new Set(['cash', 'bank', 'ewallet', 'card', 'other']);
const FREQS = ['daily', 'weekly', 'monthly', 'yearly'];
const MODES = ['auto', 'confirm'];
const graphemes = new Intl.Segmenter('vi', { granularity: 'grapheme' });

export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const isType = (v) => TYPES.has(v);
/**
 * Mã tạo sau khi phục hồi lớn hơn mã lớn nhất trong bản sao lưu, nên phải chừa khoảng trống: vượt
 * 2^53 thì node:sqlite ném lỗi ở mọi lần đọc, vượt 15 chữ số thì route :id không khớp.
 */
export const MAX_ID = 99_999_999_999_999;
export const isId = (v) => Number.isSafeInteger(v) && v > 0 && v <= MAX_ID;

export function requireObject(body) {
  if (!isObject(body)) throw invalid({}, 'Nội dung gửi lên phải là một đối tượng JSON.');
  return body;
}

export function throwIfInvalid(fields) {
  if (Object.keys(fields).length > 0) throw invalid(fields);
}

export function amountError(v) {
  if (!Number.isSafeInteger(v) || v <= 0) return 'Số tiền phải là số nguyên dương.';
  if (v > MAX_AMOUNT) return `Số tiền không được vượt quá ${MAX_AMOUNT.toLocaleString('vi-VN')}.`;
  return null;
}

function isEmoji(s) {
  return typeof s === 'string' && s.length <= 32
    && [...graphemes.segment(s)].length === 1
    && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s);
}

/**
 * Dạng của tên khi lưu và khi so trùng. SQLite lưu UTF-8 nên biến nửa ký tự (emoji bị cắt đôi) thành U+FFFD; phải đổi
 * trước khi so, nếu không hai tên JS thấy khác nhau lại đụng ràng buộc UNIQUE.
 */
export const cleanName = (s) => s.trim().normalize('NFC').toWellFormed();

/** Tên, màu, biểu tượng: phần chung của danh mục và ví. */
function checkLabel(input, noun) {
  const fields = {};
  const value = {};
  const name = typeof input.name === 'string' ? cleanName(input.name) : '';
  if (!name) fields.name = `Tên ${noun} không được để trống.`;
  else if (name.length > MAX_NAME) fields.name = `Tên ${noun} tối đa ${MAX_NAME} ký tự.`;
  value.name = name;

  if (typeof input.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(input.color)) {
    fields.color = 'Màu phải có dạng #rrggbb.';
  } else value.color = input.color.toLowerCase();

  const icon = typeof input.icon === 'string' ? input.icon.trim() : input.icon;
  if (!isEmoji(icon)) fields.icon = 'Biểu tượng phải là đúng 1 emoji.';
  value.icon = icon;
  return { value, fields };
}

/** Không truyền thì giữ `fallback`; chấp nhận cả 0/1. */
export function flag(input, name, fallback, fields) {
  const v = input[name];
  if (v === undefined) return fallback;
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  fields[name] = 'Phải là true hoặc false.';
  return fallback;
}

/** @param current danh mục đang sửa, hoặc undefined khi tạo mới. */
export function checkCategory(input, { withType = true, current } = {}) {
  const { value, fields } = checkLabel(input, 'danh mục');
  if (withType) {
    if (!isType(input.type)) fields.type = 'Loại phải là "income" hoặc "expense".';
    value.type = input.type;
  }
  value.hidden = flag(input, 'hidden', current?.hidden ?? false, fields);
  return { value, fields };
}

/** @param current ví đang sửa: trường tuỳ chọn không gửi lên thì giữ nguyên, để không lỡ tay làm đổi số dư. */
export function checkWallet(input, current) {
  const { value, fields } = checkLabel(input, 'ví');
  if (!WALLET_TYPES.has(input.type)) fields.type = `Loại ví phải là một trong: ${[...WALLET_TYPES].join(', ')}.`;
  value.type = input.type;
  value.initial_balance = input.initial_balance === undefined ? current?.initial_balance ?? 0 : input.initial_balance;
  if (!Number.isSafeInteger(value.initial_balance) || Math.abs(value.initial_balance) > MAX_AMOUNT) {
    fields.initial_balance = `Số dư ban đầu phải là số nguyên, tối đa ${MAX_AMOUNT.toLocaleString('vi-VN')}.`;
  }
  value.include_in_total = flag(input, 'include_in_total', current?.include_in_total ?? true, fields);
  value.archived = flag(input, 'archived', current?.archived ?? false, fields);
  return { value, fields };
}

/** Số tiền theo loại giao dịch: chỉ khoản điều chỉnh được âm. */
export function entryAmountError(type, amount) {
  if (type !== 'adjustment') return amountError(amount);
  if (!Number.isSafeInteger(amount) || amount === 0) return 'Số tiền điều chỉnh phải là số nguyên khác 0.';
  return amountError(Math.abs(amount));
}

/** Loại, số tiền, ghi chú. */
function checkMoney(input, types) {
  const fields = {};
  if (!types.includes(input.type)) fields.type = `Loại phải là một trong: ${types.join(', ')}.`;
  // Loại không dùng được ở đây thì các trường khác được kiểm tra như một khoản thu/chi chưa rõ loại.
  const amount = entryAmountError(fields.type ? null : input.type, input.amount);
  if (amount) fields.amount = amount;

  const rawNote = input.note ?? '';
  let note = '';
  if (typeof rawNote !== 'string') fields.note = 'Ghi chú phải là chuỗi.';
  else {
    note = rawNote.trim();
    if (note.length > MAX_NOTE) fields.note = `Ghi chú tối đa ${MAX_NOTE} ký tự.`;
  }
  return { value: { type: input.type, amount: input.amount, note }, fields };
}

/** Kiểm tra mọi trường trừ danh mục và ví (import CSV tra hai thứ đó theo tên). */
export function checkTransactionBase(input, types = ENTRY_TYPES) {
  const { value, fields } = checkMoney(input, types);
  if (!isDate(input.date)) fields.date = 'Ngày không hợp lệ (cần dạng YYYY-MM-DD, năm 1900-2100).';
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
  if (!walletExists(value.wallet_id)) fields.wallet_id = 'Ví không tồn tại.';

  if (type === 'transfer' || type === 'adjustment') {
    value.category_id = null;
    if (!empty(input.category_id)) fields.category_id = 'Chuyển khoản và điều chỉnh số dư không có danh mục.';
  } else {
    value.category_id = input.category_id;
    const category = isId(input.category_id) ? findCategory(input.category_id) : undefined;
    if (!category) fields.category_id = 'Danh mục không tồn tại.';
    else if (type && category.type !== type) fields.category_id = 'Danh mục không khớp với loại thu/chi.';
  }

  value.to_wallet_id = null;
  if (type === 'transfer') {
    value.to_wallet_id = input.to_wallet_id;
    if (!walletExists(input.to_wallet_id)) fields.to_wallet_id = 'Ví đến không tồn tại.';
    else if (input.to_wallet_id === value.wallet_id) fields.to_wallet_id = 'Ví đến phải khác ví đi.';
  } else if (type && !empty(input.to_wallet_id)) {
    fields.to_wallet_id = 'Chỉ chuyển khoản mới có ví đến.';
  }
}

/** Khoá đã cắt khoảng trắng, null nếu trống, undefined nếu không hợp lệ. */
export function parseImportKey(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const key = raw.trim().toWellFormed(); // để khớp với khoá đọc lại từ DB, xem cleanName
  return key.length > MAX_IMPORT_KEY ? undefined : key || null;
}

export const IMPORT_KEY_ERROR = `Khoá chống trùng phải là chuỗi tối đa ${MAX_IMPORT_KEY} ký tự.`;

/** `refs.importKey`: khoá dùng khi không gửi import_key (giao dịch đang sửa). */
export function checkTransaction(input, refs, types = ENTRY_TYPES) {
  const { value, fields } = checkTransactionBase(input, types);
  checkLinks(input, refs, value, fields);
  value.import_key = input.import_key === undefined ? refs.importKey ?? null : parseImportKey(input.import_key);
  if (value.import_key === undefined) fields.import_key = IMPORT_KEY_ERROR;
  return { value, fields };
}

const intBetween = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;

/** @param current quy tắc đang sửa: end_date, max_count, active không gửi lên thì giữ nguyên. */
export function checkRecurring(input, refs, current) {
  const { value, fields } = checkMoney(input, RECURRING_TYPES);
  checkLinks(input, refs, value, fields);
  const optional = (name) => (input[name] === undefined ? current?.[name] ?? null : input[name]);

  if (!FREQS.includes(input.freq)) fields.freq = `Chu kỳ phải là một trong: ${FREQS.join(', ')}.`;
  if (!intBetween(input.interval, 1, 365)) fields.interval = 'Khoảng cách phải là số nguyên từ 1 đến 365.';
  if (!isDate(input.start_date)) fields.start_date = 'Ngày bắt đầu không hợp lệ (cần dạng YYYY-MM-DD, năm 1900-2100).';
  else if (current?.generated_count > 0 && input.start_date !== current.start_date) {
    fields.start_date = 'Không đổi được ngày bắt đầu khi đã có kỳ được tạo.';
  }
  const endDate = optional('end_date');
  if (endDate !== null) {
    if (!isDate(endDate)) fields.end_date = 'Ngày kết thúc không hợp lệ (cần dạng YYYY-MM-DD, năm 1900-2100).';
    else if (!fields.start_date && endDate < input.start_date) fields.end_date = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
  }
  const maxCount = optional('max_count');
  if (maxCount !== null && !intBetween(maxCount, 1, 1000)) fields.max_count = 'Số kỳ phải là số nguyên từ 1 đến 1000.';
  if (!MODES.includes(input.mode)) fields.mode = 'Cách tạo phải là "auto" hoặc "confirm".';

  Object.assign(value, {
    freq: input.freq, interval: input.interval, start_date: input.start_date,
    end_date: endDate, max_count: maxCount, mode: input.mode,
    active: flag(input, 'active', current?.active ?? true, fields),
  });
  return { value, fields };
}

/** `ids` phải là đúng tập mã trong `existing`, mỗi mã một lần. */
export function orderError(ids, existing) {
  const given = new Set(Array.isArray(ids) ? ids : []);
  const complete = Array.isArray(ids) && ids.length === existing.length
    && given.size === ids.length && existing.every((id) => given.has(id));
  return complete ? null : 'Phải gồm đủ mọi mục, mỗi mục đúng một lần.';
}

// ---- Query string: tham số rỗng coi như không truyền ----

/** clamp: giá trị lớn hơn max được hạ xuống max thay vì báo lỗi. */
export function queryInt(query, name, { fallback, min, max = Number.MAX_SAFE_INTEGER, clamp = false }, fields) {
  const raw = query.get(name);
  if (raw === null || raw === '') return fallback;
  const n = /^\d{1,15}$/.test(raw) ? Number(raw) : NaN;
  if (clamp && n > max) return max;
  if (n >= min && n <= max) return n;
  fields[name] = max === Number.MAX_SAFE_INTEGER
    ? `Phải là số nguyên từ ${min} trở lên.`
    : `Phải là số nguyên từ ${min} đến ${max}.`;
  return fallback;
}

export function queryMonth(query, name, fields) {
  const raw = query.get(name);
  if (!raw) return currentMonth();
  if (!isMonth(raw)) fields[name] = 'Tháng không hợp lệ (cần dạng YYYY-MM).';
  return raw;
}

export function queryDateRange(query, fields) {
  const from = query.get('from') || null;
  const to = query.get('to') || null;
  if (from && !isDate(from)) fields.from = 'Ngày bắt đầu không hợp lệ (cần dạng YYYY-MM-DD).';
  if (to && !isDate(to)) fields.to = 'Ngày kết thúc không hợp lệ (cần dạng YYYY-MM-DD).';
  if (from && to && !fields.from && !fields.to && from > to) {
    fields.to = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
  }
  return { from, to };
}
