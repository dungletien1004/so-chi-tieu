// Logic thuần của chế độ trình duyệt: kiểm tra dữ liệu, lọc, báo cáo, CSV, sao lưu.
// Không đụng DOM hay IndexedDB, nên test được bằng `node --test`.
import { ApiError } from './errors.js';
import { MAX_AMOUNT, addMonths, isDate, isMonth, monthRange, num } from './format.js';
import { t } from './i18n.js';

export const invalid = (fields) =>
  new ApiError(t('Dữ liệu chưa hợp lệ. Kiểm tra lại các ô đã nhập.'), { status: 400, code: 'VALIDATION', fields });
export const notFound = () =>
  new ApiError(t('Mục này không còn nữa. Tải lại trang để xem dữ liệu mới nhất.'), { status: 404, code: 'NOT_FOUND' });
export const conflict = (message) => new ApiError(message, { status: 409, code: 'CONFLICT' });

const TYPES = ['income', 'expense'];
export const MAX_NAME = 50;
export const MAX_NOTE = 500;
const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);

/* ---------- Kiểm tra đầu vào (cùng giới hạn với server/validate.js) ---------- */
function amountError(n) {
  if (!Number.isSafeInteger(n) || n <= 0) return t('Số tiền phải là số nguyên lớn hơn 0.');
  return n > MAX_AMOUNT ? t('Số tiền tối đa là {max}.', { max: num(MAX_AMOUNT) }) : null;
}

const graphemes = new Intl.Segmenter('vi', { granularity: 'grapheme' });
export function isEmoji(s) {
  return typeof s === 'string' && s.length <= 32 && [...graphemes.segment(s)].length === 1 &&
    /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(s);
}

export function checkCategory(body, { withType = true } = {}) {
  const b = isObject(body) ? body : {};
  const fields = {};
  const name = typeof b.name === 'string' ? b.name.trim().normalize('NFC') : '';
  const icon = typeof b.icon === 'string' ? b.icon.trim() : '';
  if (!name) fields.name = t('Nhập tên danh mục.');
  else if (name.length > MAX_NAME) fields.name = t('Tên danh mục dài tối đa 50 ký tự.');
  if (withType && !TYPES.includes(b.type)) fields.type = t('Chọn thu hoặc chi.');
  if (!/^#[0-9a-f]{6}$/i.test(b.color ?? '')) fields.color = t('Chọn một màu.');
  if (!isEmoji(icon)) fields.icon = t('Biểu tượng phải là đúng một emoji.');
  if (Object.keys(fields).length) throw invalid(fields);
  const out = { name, color: b.color.toLowerCase(), icon };
  return withType ? { ...out, type: b.type } : out;
}

/** Mọi trường trừ danh mục, vì CSV tra danh mục theo tên. */
function checkBase(b) {
  const fields = {};
  if (!isDate(b.date)) fields.date = t('Ngày phải có dạng YYYY-MM-DD, từ năm 1900 đến 2100.');
  if (!TYPES.includes(b.type)) fields.type = t('Loại phải là income hoặc expense.');
  const amount = amountError(b.amount);
  if (amount) fields.amount = amount;
  const raw = b.note ?? '';
  const note = typeof raw === 'string' ? raw.trim() : '';
  if (typeof raw !== 'string') fields.note = t('Ghi chú phải là chữ.');
  else if (note.length > MAX_NOTE) fields.note = t('Ghi chú dài tối đa {n} ký tự.', { n: MAX_NOTE });
  return { fields, value: { date: b.date, type: b.type, amount: b.amount, note } };
}

/** `find(id)` trả về danh mục hoặc undefined. */
export function checkTransaction(body, find) {
  const b = isObject(body) ? body : {};
  const { fields, value } = checkBase(b);
  const cat = find(b.category_id);
  if (!cat) fields.category_id = t('Chọn danh mục.');
  else if (!fields.type && cat.type !== b.type) fields.category_id = t('Danh mục này không cùng loại thu/chi với giao dịch.');
  if (Object.keys(fields).length) throw invalid(fields);
  return { ...value, category_id: b.category_id };
}

export function checkLimit(body) {
  const error = amountError(body?.monthly_limit);
  if (error) throw invalid({ monthly_limit: error });
  return body.monthly_limit;
}

export function checkMonth(month) {
  if (!isMonth(month)) throw invalid({ month: t('Tháng chưa đúng.') });
  return month;
}

/* ---------- Truy vấn ---------- */
const fold = (text) => text.normalize('NFC').toLowerCase();

export function checkFilter(f = {}) {
  const fields = {};
  for (const k of ['from', 'to']) if (f[k] && !isDate(f[k])) fields[k] = t('Chọn ngày hợp lệ.');
  if (f.type && !TYPES.includes(f.type)) fields.type = t('Chọn thu hoặc chi.');
  const int = (k, fallback, min) => {
    if (f[k] === undefined || f[k] === null || f[k] === '') return fallback;
    const n = Number(f[k]);
    if (Number.isSafeInteger(n) && n >= min) return n;
    fields[k] = t('Giá trị chưa hợp lệ.');
    return fallback;
  };
  const category_id = int('category_id', 0, 1);
  const limit = Math.min(500, int('limit', 50, 1));
  const offset = int('offset', 0, 0);
  if (f.from && f.to && !fields.from && !fields.to && f.from > f.to) fields.to = t('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  if (Object.keys(fields).length) throw invalid(fields);
  return {
    from: f.from || '', to: f.to || '', type: f.type || '',
    category_id, q: fold(f.q || '').trim(), limit, offset,
  };
}

export const newestFirst = (a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1);

/** `f` là kết quả của checkFilter. */
export function queryTransactions(list, f) {
  const hit = list.filter((x) =>
    (!f.from || x.date >= f.from) && (!f.to || x.date <= f.to) && (!f.type || x.type === f.type) &&
    (!f.category_id || x.category_id === f.category_id) && (!f.q || fold(x.note).includes(f.q)));
  const sum = totals(hit);
  return {
    items: hit.sort(newestFirst).slice(f.offset, f.offset + f.limit),
    total: hit.length, sum_income: sum.income, sum_expense: sum.expense,
  };
}

function totals(list) {
  const out = { income: 0, expense: 0 };
  for (const x of list) out[x.type] += x.amount;
  return out;
}

/* ---------- Báo cáo ---------- */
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

export function budgetsWithSpent(budgets, list, month) {
  const spent = new Map();
  for (const x of list) {
    if (x.type === 'expense' && x.date.startsWith(month)) spent.set(x.category_id, (spent.get(x.category_id) || 0) + x.amount);
  }
  return budgets.map((b) => ({ category_id: b.category_id, monthly_limit: b.monthly_limit, spent: spent.get(b.category_id) || 0 }));
}

/* ---------- CSV ---------- */
const COLUMNS = ['date', 'type', 'category', 'amount', 'note'];

// Ô bắt đầu bằng các ký tự này bị Excel hiểu là công thức nên khi xuất phải thêm dấu ' ở trước.
// Quy tắc giống hệt server/csv.js để file CSV đi qua lại giữa hai chế độ không đổi nội dung.
const RISKY = /^'*[=+\-@\t\r\n]/;
const ESCAPED = /^'+[=+\-@\t\r\n]/;
const unescapeFormula = (text) => (ESCAPED.test(text) ? text.slice(1) : text);
function csvCell(value) {
  let text = String(value);
  if (RISKY.test(text)) text = "'" + text;
  return /[",\r\n]|^\s|\s$/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

/** `find(id)` trả về danh mục. */
export function toCsv(list, find) {
  const rows = [COLUMNS, ...list.map((x) => [x.date, x.type, find(x.category_id)?.name ?? '', x.amount, x.note])];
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

/** Đọc nội dung CSV thành các dòng hợp lệ và danh sách lỗi theo dòng. */
export function readImport(csv) {
  if (typeof csv !== 'string' || !csv.trim()) throw invalid({ csv: t('File trống.') });
  const [head, ...records] = parseCsv(csv);
  const names = (head?.cells ?? []).map((c) => c.trim().toLowerCase());
  const missing = COLUMNS.filter((c) => c !== 'note' && !names.includes(c));
  if (missing.length || head.error) {
    throw invalid({ csv: t('Dòng đầu của file phải có các cột: date,type,category,amount,note.') });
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
    const amount = cell('amount').trim();
    const { fields, value } = checkBase({
      date: cell('date').trim(), type: cell('type').trim(),
      amount: /^\d+$/.test(amount) ? Number(amount) : NaN, note: unescapeFormula(cell('note')),
    });
    const category = unescapeFormula(cell('category')).trim().normalize('NFC');
    if (!category) fields.category = t('Thiếu tên danh mục.');
    else if (category.length > MAX_NAME) fields.category = t('Tên danh mục dài tối đa 50 ký tự.');
    const messages = Object.values(fields);
    if (messages.length) errors.push({ line, message: messages.join(' ') });
    else valid.push({ ...value, category });
  }
  return { valid, errors };
}

/* ---------- Sao lưu ---------- */
const MAX_REPORTED = 20;
const isStamp = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v));

/** Kiểm tra toàn bộ file sao lưu trước khi thay dữ liệu; trả về bản đã chuẩn hoá. Khoá lỗi có dạng transactions[3].amount. */
export function checkBackup(data) {
  if (!isObject(data) || data.version !== 1 || ![data.categories, data.transactions, data.budgets].every(Array.isArray)) {
    throw new ApiError(t('Đây không phải file sao lưu của Sổ Chi Tiêu.'), { status: 400, code: 'VALIDATION', fields: {} });
  }
  const fields = {};
  let count = 0;
  /** check(item, bad): trả về giá trị sạch, ném lỗi VALIDATION hoặc gọi bad(tên, câu báo). */
  const collect = (key, check) => data[key].map((item, i) => {
    const bad = (name, message) => { if (count++ < MAX_REPORTED) fields[`${key}[${i}].${name}`] = message; };
    try { return check(isObject(item) ? item : {}, bad); } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      for (const [name, message] of Object.entries(e.fields)) bad(name, message);
      return null;
    }
  });
  const uniqueId = (seen, id, bad, name = 'id') => {
    if (!Number.isSafeInteger(id) || id <= 0 || id > 99_999_999_999_999) bad(name, t('Mã phải là số nguyên dương.'));
    else if (seen.has(id)) bad(name, t('Mã bị trùng.'));
  };

  const cats = new Map();
  const names = new Set();
  const categories = collect('categories', (c, bad) => {
    uniqueId(cats, c.id, bad);
    const out = { id: c.id, ...checkCategory(c) };
    const key = `${out.type}/${out.name}`;
    if (names.has(key)) bad('name', t('Danh mục bị trùng tên.'));
    names.add(key);
    cats.set(c.id, out);
    return out;
  });
  const ids = new Set();
  const transactions = collect('transactions', (x, bad) => {
    uniqueId(ids, x.id, bad);
    ids.add(x.id);
    if (!isStamp(x.created_at)) bad('created_at', t('Thời điểm tạo không hợp lệ.'));
    return { id: x.id, ...checkTransaction(x, (id) => cats.get(id)), created_at: x.created_at };
  });
  const seen = new Set();
  const budgets = collect('budgets', (b, bad) => {
    uniqueId(seen, b.category_id, bad, 'category_id');
    seen.add(b.category_id);
    if (cats.get(b.category_id)?.type !== 'expense') bad('category_id', t('Hạn mức phải thuộc một danh mục chi có trong bản sao lưu.'));
    return { category_id: b.category_id, monthly_limit: checkLimit(b) };
  });
  if (count) {
    throw new ApiError(t('Bản sao lưu có {n} lỗi; dữ liệu hiện tại được giữ nguyên.', { n: count }), { status: 400, code: 'VALIDATION', fields });
  }
  return { categories, transactions, budgets };
}

/* ---------- Danh mục mặc định và dữ liệu mẫu ---------- */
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
export const defaultCategories = () => DEFAULTS.map(([, type, name, color, icon]) => ({ name: t(name), type, color, icon }));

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
