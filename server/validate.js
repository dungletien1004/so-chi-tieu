import { invalid } from './errors.js';
import { isDate, isMonth, currentMonth } from './dates.js';

/** 1.000 tỷ: đủ rộng cho cá nhân, và tổng của ~9.000 khoản tối đa vẫn là số nguyên chính xác trong JS. */
export const MAX_AMOUNT = 1_000_000_000_000;
export const MAX_NAME = 50;
export const MAX_NOTE = 500;

const TYPES = new Set(['income', 'expense']);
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

/** @returns {{ value: object, fields: object }} */
export function checkCategory(input, { withType = true } = {}) {
  const fields = {};
  const value = {};
  const name = typeof input.name === 'string' ? input.name.trim().normalize('NFC') : '';
  if (!name) fields.name = 'Tên danh mục không được để trống.';
  else if (name.length > MAX_NAME) fields.name = `Tên danh mục tối đa ${MAX_NAME} ký tự.`;
  value.name = name;

  if (withType) {
    if (!isType(input.type)) fields.type = 'Loại phải là "income" hoặc "expense".';
    value.type = input.type;
  }

  if (typeof input.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(input.color)) {
    fields.color = 'Màu phải có dạng #rrggbb.';
  } else value.color = input.color.toLowerCase();

  const icon = typeof input.icon === 'string' ? input.icon.trim() : input.icon;
  if (!isEmoji(icon)) fields.icon = 'Biểu tượng phải là đúng 1 emoji.';
  value.icon = icon;
  return { value, fields };
}

/** Kiểm tra mọi trường trừ danh mục (import CSV tra danh mục theo tên). */
export function checkTransactionBase(input) {
  const fields = {};
  if (!isDate(input.date)) fields.date = 'Ngày không hợp lệ (cần dạng YYYY-MM-DD, năm 1900-2100).';
  if (!isType(input.type)) fields.type = 'Loại phải là "income" hoặc "expense".';
  const amount = amountError(input.amount);
  if (amount) fields.amount = amount;

  const rawNote = input.note ?? '';
  let note = '';
  if (typeof rawNote !== 'string') fields.note = 'Ghi chú phải là chuỗi.';
  else {
    note = rawNote.trim();
    if (note.length > MAX_NOTE) fields.note = `Ghi chú tối đa ${MAX_NOTE} ký tự.`;
  }
  return { value: { date: input.date, type: input.type, amount: input.amount, note }, fields };
}

/** @param findCategory (id) => category | undefined */
export function checkTransaction(input, findCategory) {
  const { value, fields } = checkTransactionBase(input);
  const category = isId(input.category_id) ? findCategory(input.category_id) : undefined;
  if (!category) fields.category_id = 'Danh mục không tồn tại.';
  else if (!fields.type && category.type !== input.type) {
    fields.category_id = 'Danh mục không khớp với loại thu/chi.';
  }
  value.category_id = input.category_id;
  return { value, fields };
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

export function queryMonth(query, name) {
  const raw = query.get(name);
  if (!raw) return currentMonth();
  if (!isMonth(raw)) throw invalid({ [name]: 'Tháng không hợp lệ (cần dạng YYYY-MM).' });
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
