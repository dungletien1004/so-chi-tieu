// Đọc sao kê ngân hàng: byte của file -> giao dịch chuẩn hoá, cách ghép cột, kết quả đối chiếu và cảnh báo.
import { looksTabular, readCsv } from './csv.js';
import { describe } from './describe.js';
import { detectFormat } from './detect.js';
import { LIMITS, StatementError, tooLarge } from './errors.js';
import { HEADER_SCAN, ROLES, findHeader, fingerprint, rolesOf } from './header.js';
import { readHtml } from './html.js';
import { createMeter } from './progress.js';
import { inferColumns, inferSigns, reconcile } from './reconcile.js';
import { clipRow, readPreamble, readTable } from './table.js';
import { cellText, fold, hash, isBlank, label } from './text.js';
import { foreignCurrency, looksSwapped, parseDate } from './values.js';
import { readXlsx } from './xlsx.js';

export { StatementError, LIMITS } from './errors.js';
export { ROLES } from './header.js';
export { parseBankMessage, parseBankMessages } from './message.js';

const PREVIEW_ROWS = 80;
const READ = 0.7; // phần của việc đọc file trong thanh tiến độ; còn lại là dựng giao dịch

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @param {object} [options]
 * @param {string} [options.fileName]      chỉ dùng để đoán ngân hàng
 * @param {string} [options.account]       ghi đè số tài khoản trong khoá chống trùng
 * @param {number} [options.sheet]         chỉ xét sheet này
 * @param {object} [options.mapping]       ánh xạ người dùng chọn: { sheet, headerRows?, firstRow?, columns, amountSign?, dateOrder? }
 * @param {object} [options.savedMappings] { [fingerprint]: { columns, amountSign?, dateOrder? } } đã nhớ từ lần trước
 * @param {string} [options.today]         YYYY-MM-DD, để phát hiện ngày ở tương lai
 * @param {Function} [options.DOMParser]
 * @param {(done: number, stage: 'unzip'|'cells'|'rows') => void} [options.onProgress] tỉ lệ ước lượng 0..1, chỉ tăng
 * @param {AbortSignal} [options.signal]   huỷ giữa chừng; hàm ném `signal.reason` (AbortError) chứ không phải StatementError
 * @returns {Promise<object>} xem `build` và `unresolved`
 */
export async function parseStatement(input, options = {}) {
  const meter = createMeter(options);
  try {
    options.signal?.throwIfAborted();
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.length > LIMITS.file) throw tooLarge('file');
    const format = detectFormat(bytes);
    const book = format === 'xlsx' ? await readXlsx(bytes, { meter, upTo: READ })
      : format === 'html' ? readHtml(bytes, options.DOMParser)
        : await readCsv(bytes, (rows) => { const h = findHeader(rows); return h ? h.total + (h.complete ? 20 : 0) : 0; }, meter.span(0, READ, 'cells'));
    if (!book.sheets.some((s) => s.rows.length)) throw new StatementError('EMPTY_FILE');
    const result = await interpret({ ...book, format, tick: meter.span(READ, 0.99, 'rows') }, options);
    options.onProgress?.(1, 'rows');
    return result;
  } catch (err) {
    if (options.signal?.aborted) throw options.signal.reason;
    throw err instanceof StatementError ? err : new StatementError('INTERNAL', {}, err);
  }
}

async function interpret(book, options) {
  if (options.mapping) return build(book, checkMapping(book, options.mapping), options);
  const pool = book.sheets.map((sheet, index) => ({ sheet, index }))
    .filter((x) => x.sheet.rows.length && (options.sheet === undefined || x.index === options.sheet));
  if (!pool.length) throw new StatementError('INVALID_MAPPING', { field: 'sheet' });

  const saved = findSaved(pool, options.savedMappings);
  if (saved) return build(book, saved, options);

  for (const x of pool) x.header = findHeader(x.sheet.rows);
  pool.sort((a, b) => a.sheet.hidden - b.sheet.hidden || !!b.header?.complete - !!a.header?.complete ||
    (b.header?.total ?? 0) - (a.header?.total ?? 0) || b.sheet.rows.length - a.sheet.rows.length);
  const found = pool.filter((x) => x.header?.complete);
  if (found.length) {
    const { sheet, index, header } = found[0];
    const plan = {
      index, sheet, source: 'header', columns: header.columns, scores: header.scores, fees: header.fees,
      headerRows: sheet.rows.slice(header.at, header.at + header.count), start: header.at + header.count,
      others: [...(header.earlier ? [index] : []), ...found.slice(1).map((x) => x.index)],
    };
    const first = await build(book, plan, options);
    if (first.balance.status !== 'mismatch' || first.balance.matched * 2 >= first.balance.checked) return first;
    const trusted = (r) => r.balance.status === 'verified' && r.balance.checked >= 3;
    if (plan.columns.debit !== undefined) {
      const swapped = await build(book, { ...plan, columns: { ...plan.columns, debit: plan.columns.credit, credit: plan.columns.debit }, note: 'DEBIT_CREDIT_SWAPPED' }, options);
      if (trusted(swapped)) return swapped;
    } else {
      const inverted = await build(book, { ...plan, amountSign: 'inverted', note: 'SIGN_INVERTED' }, options);
      if (trusted(inverted)) return inverted;
    }
    const other = inferColumns(sheet.rows, plan.columns, plan.start, openingOf(book, plan));
    if (other?.proven) {
      const r = await build(book, { ...plan, columns: other.columns, source: 'inferred' }, options);
      if (trusted(r)) return r;
    }
    return first;
  }

  let guess = null;
  for (const { sheet, index, header } of pool) {
    const from = header ? header.at + header.count : 0;
    const plan = { index, sheet, headerRows: header ? sheet.rows.slice(header.at, from) : [], start: from, scores: header?.scores ?? {}, fees: header?.fees ?? [], source: 'inferred' };
    const inferred = inferColumns(sheet.rows, header?.columns ?? {}, from, openingOf(book, plan));
    if (inferred?.proven) {
      const r = await build(book, { ...plan, columns: inferred.columns, start: header ? from : inferred.start }, options);
      if (r.balance.status === 'verified') return r;
    }
    if (!guess || (inferred && !guess.inferred)) guess = { plan, inferred, columns: inferred?.columns ?? header?.columns ?? {} };
  }
  // Mọi file chữ đều tách được theo dấu phẩy. Không có gì giống bảng thì ghép cột tay cũng vô ích, nên nói thẳng là chọn nhầm file.
  if (book.format === 'csv' && !book.declared && !guess.plan.headerRows.length && !looksTabular(guess.plan.sheet.rows)) throw new StatementError('UNSUPPORTED_FORMAT', { kind: 'text' });
  return unresolved(book, guess, options);
}

/* ---------- Ánh xạ do người dùng chọn hoặc đã nhớ ---------- */
function checkMapping(book, m) {
  const bad = (field) => new StatementError('INVALID_MAPPING', { field });
  const index = m.sheet ?? 0, sheet = book.sheets[index];
  if (!sheet) throw bad('sheet');
  const columns = {};
  for (const [role, c] of Object.entries(m.columns ?? {})) {
    if (c === null || c === undefined) continue;
    if (!ROLES.includes(role) || !Number.isInteger(c) || c < 0 || c >= LIMITS.columns) throw bad(role);
    columns[role] = c;
  }
  if (columns.date === undefined) throw bad('date');
  const two = columns.debit !== undefined || columns.credit !== undefined;
  if (two === (columns.amount !== undefined)) throw bad('amount');
  const key = ['date', 'debit', 'credit', 'amount', 'balance'].map((r) => columns[r]).filter((c) => c !== undefined);
  if (new Set(key).size !== key.length) throw bad('columns');
  if (m.amountSign !== undefined && !['auto', 'signed', 'inverted', 'in', 'out'].includes(m.amountSign)) throw bad('amountSign');
  if (m.dateOrder !== undefined && !['dmy', 'mdy'].includes(m.dateOrder)) throw bad('dateOrder');
  if (m.headerRows !== undefined && !Array.isArray(m.headerRows)) throw bad('headerRows');
  if (m.firstRow !== undefined && m.firstRow !== null && !Number.isInteger(m.firstRow)) throw bad('firstRow');
  const headerRows = sheet.rows.filter((row) => m.headerRows?.includes(row.r));
  const from = m.firstRow ?? (headerRows.length ? headerRows.at(-1).r + 1 : 1);
  const at = sheet.rows.findIndex((row) => row.r >= from);
  return { index, sheet, source: 'user', columns, headerRows, start: at < 0 ? sheet.rows.length : at, scores: {}, fees: headerRows.length ? rolesOf(headerRows).fees : [], amountSign: m.amountSign, dateOrder: m.dateOrder };
}

function findSaved(pool, saved) {
  if (!saved || !Object.keys(saved).length) return null;
  for (const { sheet, index } of pool) {
    for (let i = 0; i < Math.min(HEADER_SCAN, sheet.rows.length); i++) {
      for (const count of [2, 1]) {
        const headerRows = sheet.rows.slice(i, i + count);
        const print = fingerprint(headerRows);
        if (headerRows.length === count && Object.hasOwn(saved, print)) {
          const m = saved[print];
          return { ...checkMapping({ sheets: [sheet] }, { ...m, sheet: 0, headerRows: headerRows.map((r) => r.r), firstRow: null }), index, source: 'saved' };
        }
      }
    }
  }
  return null;
}

/* ---------- Thông tin quanh bảng ---------- */
const preambleRows = (book, plan) => [
  ...book.sheets.slice(0, plan.index).flatMap((s) => s.rows.slice(0, HEADER_SCAN)),
  ...plan.sheet.rows.slice(0, Math.min(plan.start - plan.headerRows.length, HEADER_SCAN)),
];
function openingOf(book, plan) {
  const top = readPreamble(preambleRows(book, plan)).opening;
  return top ?? readPreamble(plan.sheet.rows.slice(plan.start, plan.start + 3)).opening;
}

const BANKS = [
  ['vietcombank', /vietcombank|\bvcb\b|ngoai thuong/], ['techcombank', /techcombank|\btcb\b|ky thuong/], ['mb', /\bmb ?bank\b|\bmb\b|quan doi/],
  ['bidv', /\bbidv\b|dau tu va phat trien/], ['vietinbank', /vietinbank|cong thuong/], ['agribank', /agribank|nong nghiep/], ['tpbank', /\btp ?bank\b|tien phong/],
  ['vpbank', /\bvp ?bank\b|thinh vuong/], ['sacombank', /sacombank|sai gon thuong tin/], ['momo', /\bmomo\b/], ['acb', /\bacb\b|a chau/],
];
function bankOf(plan, rows, fileName) {
  const head = plan.headerRows.flatMap((r) => r.cells.map(label)).join(' | ');
  if (/\b(no|co) tktt\b/.test(head)) return 'techcombank';
  if (/ten dinh danh tai khoan/.test(head)) return 'momo';
  if (/ma gdv/.test(head)) return 'bidv';
  for (const text of [rows.flatMap((r) => r.cells.map(label)).join(' | ') + ` | ${fold(plan.sheet.name).replace(/_/g, ' ')}`, fold(fileName ?? '').replace(/[_-]/g, ' ')]) {
    const hit = BANKS.find(([, re]) => re.test(text));
    if (hit) return hit[0];
  }
  return null;
}

const ACCOUNT = /^\W*(?:so tai khoan|tai khoan|so tk|tk|account number|account no|account|a\/c)\b(?! doi)/;
const digits = (s) => /(?:^|[^\da-z])([\dx*][\dx* .-]{4,28}[\dx*])(?![\da-z])/.exec(s)?.[1].replace(/[ .-]/g, '') ?? null;
function accountOf(rows) {
  for (const row of rows) {
    for (let c = 0; c < row.cells.length; c++) {
      const v = row.cells[c];
      if (typeof v !== 'string' || !ACCOUNT.test(label(v))) continue;
      const own = digits(label(v));
      if (own && /\d{3}/.test(own)) return own;
      const next = row.cells.slice(c + 1).find((x) => !isBlank(x));
      const found = next === undefined ? null : digits(label(next));
      if (found && /\d{3}/.test(found)) return found;
    }
  }
  return null;
}

function currencyOf(plan, rows) {
  const head = plan.headerRows.flatMap((r) => r.cells.map(label)).join(' ');
  const inHeader = foreignCurrency(head);
  if (inHeader) return inHeader;
  let mentioned = null;
  for (const row of rows) {
    const cells = row.cells.map(label);
    const at = cells.findIndex((s) => s && /^\W*(loai tien(?! gui)|tien te|don vi tien|currency|ccy)/.test(s));
    if (at < 0) { for (const s of cells) if (s && !/\bvnd\b/.test(s)) mentioned ??= foreignCurrency(s); continue; }
    const value = (s) => (s ?? '').replace(/loai tien|tien te|don vi(?: tien)?|currency|ccy|\b(?:te|code|unit)\b/g, ' ').replace(/[^a-z]+/g, ' ').trim();
    const text = value(cells[at]) || value(cells.slice(at + 1).find(Boolean));
    if (!text) continue;
    // Tên tiền không nhận ra ("US Dollar", "NZD") không được mặc định là VND.
    return foreignCurrency(text) ?? (/\b(?:vnd|dong|d)\b/.test(text) ? 'VND' : 'OTHER');
  }
  return mentioned;
}

const DAY = '(\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}|\\d{4}-\\d{2}-\\d{2})(?:\\s+\\d{1,2}:\\d{2}(?::\\d{2})?)?';
const PERIOD = new RegExp(`\\b(?:tu|from)\\b\\D{0,60}${DAY}\\D{0,60}?\\b(?:den|to|toi)\\b\\D{0,60}${DAY}`);
/** Kỳ sao kê ghi ở đầu file: bằng chứng duy nhất độc lập với cột ngày. */
function statedPeriod(rows) {
  const m = PERIOD.exec(rows.flatMap((r) => r.cells.map(label)).filter(Boolean).join(' | '));
  const from = m && parseDate(m[1])?.date, to = m && parseDate(m[2])?.date;
  return from && to && from <= to ? { from, to } : null;
}

const preview = (book) => book.sheets.slice(0, 10).map((s, index) => ({
  index, name: s.name, hidden: s.hidden, rowCount: s.rows.length,
  columnCount: Math.min(60, s.rows.slice(0, 2000).reduce((n, r) => Math.max(n, r.cells.length), 0)),
  rows: s.rows.slice(0, PREVIEW_ROWS).map((row) => ({ row: row.r, cells: clipRow(row) })),
}));

const describeMapping = (plan, confidence, extra = {}) => ({
  sheet: plan.index, sheetName: plan.sheet.name, headerRows: plan.headerRows.map((r) => r.r),
  firstRow: plan.sheet.rows[plan.start]?.r ?? null, columns: { ...plan.columns },
  amountSign: plan.amountSign ?? 'auto', dateOrder: plan.dateOrder ?? 'dmy',
  source: plan.source, confidence, fingerprint: plan.headerRows.length ? fingerprint(plan.headerRows) : null, ...extra,
});

const fileInfo = (book) => ({ format: book.format, encoding: book.encoding ?? null, delimiter: book.delimiter ?? null });
function fileWarnings(book, warn, cut = false) {
  if (book.guessed) warn('ENCODING_GUESSED', 'check', { encoding: book.encoding });
  if (book.unclosed || cut) warn('CSV_UNCLOSED_QUOTE', 'check');
  if (book.truncated) warn('COLUMNS_TRUNCATED', 'check', { limit: LIMITS.columns });
}

/** Không tự hiểu được: trả lưới xem trước và gợi ý để người dùng ghép tay. */
function unresolved(book, { plan, inferred, columns }, options) {
  const warnings = [];
  const warn = (code, level, params = {}) => warnings.push({ code, level, ...params });
  warn('NO_TABLE_FOUND', 'check', { missing: [...(columns.date === undefined ? ['date'] : []), ...(columns.amount === undefined && (columns.debit === undefined || columns.credit === undefined) ? ['amount'] : [])] });
  fileWarnings(book, warn);
  const rows = preambleRows(book, plan);
  return {
    status: 'mapping', ...fileInfo(book), bank: bankOf(plan, rows, options.fileName), account: options.account ?? accountOf(rows), currency: currencyOf(plan, rows), period: null,
    transactions: [], mapping: describeMapping({ ...plan, columns, source: 'suggested' }, 'none', { numericColumns: inferred?.numeric ?? [] }),
    balance: emptyBalance('NO_TABLE'), warnings, skipped: [], skippedCount: 0, preview: preview(book),
  };
}

const emptyBalance = (reason) => ({
  status: 'unverified', reason, method: null, order: null, checked: 0, matched: 0, firstMismatch: null,
  opening: null, closing: null, closingMatches: null, totals: null, totalsMatch: null,
});
const vnd = (cents) => (cents === null || cents === undefined ? null : cents / 100);

/* ---------- Chiều tiền ---------- */
/** Gán `signed` (xu, có dấu) cho từng bản ghi; `why` là lý do khi không gán được. */
function applySigns(records, plan, opening, warn) {
  const mode = plan.amountSign ?? 'auto';
  if (plan.columns.amount === undefined) {
    const negative = records.filter((r) => r.debit < 0).length, positive = records.filter((r) => r.debit > 0).length;
    for (const r of records) {
      if (r.debit && r.credit) { r.signed = 0; r.why = 'BOTH_SIDES'; continue; }
      // Cột nợ ghi toàn số âm chỉ là cách trình bày; số âm lẫn trong số dương là bút toán đảo.
      r.signed = r.debit ? (r.debit < 0 && !positive ? r.debit : -r.debit) : r.credit;
    }
    if ((negative && positive) || records.some((r) => r.credit < 0)) warn('NEGATIVE_IN_COLUMN', 'check');
    return;
  }
  if (mode === 'in' || mode === 'out') { for (const r of records) r.signed = mode === 'in' ? r.size : -r.size; return; }
  const flip = mode === 'inverted' ? -1 : 1;
  const asSigned = () => { for (const r of records) r.signed = flip * r.amount; };
  if (mode === 'signed' || mode === 'inverted' || records.some((r) => r.amount < 0 || r.plus)) return asSigned();
  if (!records.length) return undefined;
  if (records.filter((r) => r.direction).length >= records.length * 0.9) {
    for (const r of records) { r.signed = r.direction * r.size; if (!r.signed) r.why = 'DIRECTION_UNKNOWN'; }
    return undefined;
  }
  // Toàn số dương, không có cột chiều: hoặc toàn tiền vào, hoặc cột không ghi dấu. Để số dư quyết định.
  const signs = inferSigns(records, opening);
  let known = 0;
  records.forEach((r, i) => { r.signed = (signs?.[i] ?? 0) * r.size; if (r.signed) known++; else r.why = 'DIRECTION_UNKNOWN'; });
  if (known) warn('DIRECTION_FROM_BALANCE', 'check', { count: known });
  return undefined;
}

/* ---------- Ghép kết quả ---------- */
const PROBLEMS = new Set(['BAD_AMOUNT', 'BAD_DATE', 'NO_DATE', 'COLUMN_COUNT', 'BOTH_SIDES', 'DIRECTION_UNKNOWN', 'FRACTIONAL_AMOUNT', 'AMOUNT_TOO_LARGE']);

async function build(book, plan, options) {
  const warnings = [];
  const warn = (code, level, params = {}) => warnings.push({ code, level, ...params });
  const rows = preambleRows(book, plan);
  const bank = bankOf(plan, rows, options.fileName);
  const table = await readTable(plan.sheet, plan, { date1904: book.date1904, wide: book.format === 'csv', tick: (part) => book.tick(part * 0.6) });
  const top = readPreamble(rows);
  const opening = table.opening ?? top.opening ?? table.openingBelow, closing = table.closing ?? top.closing;
  const { flags } = table;
  const skipped = table.skipped;
  let { skippedCount } = table;
  const skip = (r, reason) => { skippedCount++; skipped.push({ row: r.row, reason, cells: clipRow(r.source) }); };

  const states = new Set();
  let live = table.records.filter((r) => {
    if (r.state === 'ok') return true;
    states.add(r.status);
    skip(r, 'STATUS_NOT_SUCCESS');
    return false;
  });
  if (states.size) warn('STATUS_SKIPPED', 'info', { count: table.records.length - live.length, values: [...states].slice(0, 10) });
  if (table.records.some((r) => r.state === 'unknown')) warn('STATUS_UNKNOWN', 'check', { values: [...states].slice(0, 10) });
  if (bank === 'momo') {
    // Nạp Túi Thần Tài sinh hai dòng; bỏ dòng ở phía túi, giữ dòng ở phía ví.
    live = live.filter((r) => {
      if (label(r.fromAccount) !== 'momo_root' || !/^nap tien vao tui than tai/.test(label(r.type))) return true;
      skip(r, 'INTERNAL_MIRROR');
      return false;
    });
    const pockets = new Map();
    for (const r of live) if (/tui than tai/.test(label(r.type))) pockets.set(`${r.date}${r.time}${r.amount}`, r.row);
    const pair = [...live].find((r) => pockets.has(`${r.date}${r.time}${-r.amount}`));
    if (pair) warn('POSSIBLE_INTERNAL_PAIR', 'check', { row: pair.row });
  }

  for (const r of live) r.when = `${r.date}${r.time ?? ''}`;
  applySigns(live, plan, opening, warn);
  const known = live.filter((r) => { if (r.signed) return true; skip(r, r.why ?? 'DIRECTION_UNKNOWN'); return false; });

  const balance = checkBalance(known, { plan, bank, opening, closing, totals: table.totals });
  const counts = {};
  const account = options.account ?? accountOf(rows);
  const transactions = [], seen = new Map();
  for (const [i, r] of known.entries()) {
    if (i % 1000 === 0) { const wait = book.tick(0.6 + 0.4 * (i / known.length)); if (wait) await wait; }
    if (r.signed % 100) { flags.fraction++; skip(r, 'FRACTIONAL_AMOUNT'); continue; }
    const amount = r.signed / 100;
    if (Math.abs(amount) > LIMITS.amount) { skip(r, 'AMOUNT_TOO_LARGE'); continue; }
    const name = r.counterparty || (amount < 0 ? r.to : r.from);
    const { description, counterparty } = describe(r.raw, { incoming: amount > 0, counterparty: name });
    const tx = { row: r.row, date: r.date, time: r.time, amount, description, rawDescription: r.raw, counterparty, code: r.code, type: r.type, balance: vnd(r.balance), key: '' };
    const base = dedupeKey(account, tx);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    tx.key = n > 1 ? `${base}#${n}` : base; // hai dòng giống hệt nhau trong một file là hai giao dịch
    transactions.push(tx);
  }
  for (const s of skipped) if (PROBLEMS.has(s.reason)) counts[s.reason] = (counts[s.reason] ?? 0) + 1;

  /* Cảnh báo */
  fileWarnings(book, warn, table.cut);
  if (Object.keys(counts).length) warn('ROWS_UNREADABLE', 'check', { counts });
  if (plan.note) warn(plan.note, 'check');
  if (plan.source === 'inferred') warn('COLUMNS_INFERRED', 'check');
  if (plan.others?.length) warn('OTHER_TABLES', 'check', { sheets: plan.others });
  if (table.secondTable) warn('OTHER_TABLES', 'check', { sheets: [plan.index] });
  const currency = currencyOf(plan, rows) ?? (flags.currency ? 'OTHER' : null);
  if (currency && currency !== 'VND') warn('FOREIGN_CURRENCY', 'check', { currency });
  if (flags.mdy) warn('DATE_ORDER_SUSPECT', 'check', { count: flags.mdy });
  if (flags.stringDates && flags.cellDates) warn('MIXED_DATE_TYPES', 'check', { text: flags.stringDates, cell: flags.cellDates });
  if (flags.serialGuess) warn('DATE_SERIAL_GUESSED', 'check', { count: flags.serialGuess });
  if (flags.seps.size > 1) warn('MIXED_SEPARATORS', 'check', { separators: [...flags.seps] });
  if (flags.badBalance) warn('BALANCE_UNREADABLE', 'check', { count: flags.badBalance });
  const feeRows = plan.fees?.length ? known.filter((r) => plan.fees.some((c) => /[1-9]/.test(cellText(r.source.cells[c])))).length : 0;
  if (feeRows) warn('FEE_COLUMNS_IGNORED', 'check', { columns: plan.fees, count: feeRows });
  const said = statedPeriod(rows), outside = said ? transactions.filter((x) => x.date < said.from || x.date > said.to).length : 0;
  if (outside) warn('OUTSIDE_PERIOD', 'check', { count: outside, ...said });
  // Kỳ ghi trong file đã xác nhận ngày, hoặc người dùng đã tự chọn thứ tự, thì không cần nghi nữa.
  if (!flags.mdy && !plan.dateOrder && (outside || !said) && looksSwapped(transactions.map((x) => x.date))) {
    if (flags.cellDates) warn('EXCEL_DATES_SUSPECT', 'check', { count: transactions.length });
    else warn('DATE_ORDER_SUSPECT', 'check', { count: transactions.length });
  }
  // "150.000" mở bằng Excel tiếng Anh thành số 150: mọi con số cùng nhỏ đi 1.000 lần nên số dư vẫn khớp.
  if (transactions.length && [opening ?? 0, closing ?? 0, ...known.flatMap((r) => [r.signed, r.balance ?? 0])].every((x) => Math.abs(x) < 100000)) warn('AMOUNTS_TINY', 'check');
  const limit = tomorrow(options.today);
  const future = transactions.filter((x) => x.date > limit).length;
  if (future) warn('FUTURE_DATES', 'check', { count: future });
  if (table.afterEnd) warn('ROWS_AFTER_END', !table.secondTable && (balance.closingMatches || balance.method === 'chain') ? 'info' : 'check', { count: table.afterEnd });
  if (balance.status === 'mismatch' || balance.status === 'partial') {
    if (balance.firstMismatch) warn('BALANCE_MISMATCH', 'check', balance.firstMismatch);
    if (balance.closingMatches === false) warn('CLOSING_MISMATCH', 'check', { closing: balance.closing });
    if (balance.totalsMatch === false) warn('TOTALS_MISMATCH', 'check', { totals: balance.totals });
    if (balance.gaps) warn('NOT_VERIFIED', 'check', { reason: 'BALANCE_GAPS', count: balance.gaps });
  } else if (balance.status === 'unverified' && transactions.length) warn('NOT_VERIFIED', 'check', { reason: balance.reason });
  if (!transactions.length) warn('NO_TRANSACTIONS', 'check');

  delete balance.gaps;
  const user = plan.source === 'user' || plan.source === 'saved';
  const weak = ['date', 'debit', 'credit', 'amount'].some((r) => plan.scores?.[r] !== undefined && plan.scores[r] < 1.5);
  const unsure = Object.keys(counts).length > 0;
  let status = warnings.some((w) => w.level === 'check') ? 'review' : 'ready';
  if (!transactions.length) status = unsure || states.size || table.records.length || table.stray || user ? 'mapping' : 'empty';
  else if (!user && (flags.mdy || (counts.DIRECTION_UNKNOWN ?? 0) * 2 > live.length || (balance.status === 'mismatch' && balance.checked && balance.matched * 2 < balance.checked))) status = 'mapping';
  const dates = transactions.map((x) => x.date);
  return {
    status, ...fileInfo(book), bank, account, currency,
    period: dates.length ? { from: dates.reduce((a, b) => (a < b ? a : b)), to: dates.reduce((a, b) => (a > b ? a : b)) } : null,
    transactions,
    mapping: describeMapping(plan, user ? 'user' : plan.source === 'inferred' || weak ? 'low' : balance.status === 'verified' ? 'high' : 'medium'),
    balance, warnings, skipped: skipped.sort((a, b) => a.row - b.row), skippedCount, preview: preview(book),
  };
}

function tomorrow(today) {
  const d = today ? new Date(`${today}T00:00:00Z`) : new Date();
  return new Date(d.getTime() + 86400000).toISOString().slice(0, 10);
}

/** Tài khoản + mã + ngày + số tiền có dấu + số dư. Thiếu mã thì thêm mô tả. */
export function dedupeKey(account, { code, date, amount, balance, rawDescription }) {
  // Excel lưu mã "000123" thành số 123, nên bỏ số 0 ở đầu.
  let id = code ? fold(code).replace(/\s+/g, '').replace(/^0+(?=\d+$)/, '') : `~${fold(rawDescription).replace(/[^a-z0-9]+/g, '')}`;
  // Máy chủ giới hạn khoá 300 ký tự; một ô mã bất thường không được làm hỏng cả lô nhập.
  // Phần bị cắt được thay bằng mã băm, để hai mô tả dài chỉ khác nhau ở cuối không trùng khoá.
  if (id.length > 120) id = `${id.slice(0, 105)}~${hash(id)}`;
  return `sk1|${String(account ?? '').slice(0, 60)}|${id}|${date}|${amount}|${balance ?? ''}`;
}

function checkBalance(items, { plan, bank, opening, closing, totals }) {
  const out = emptyBalance(null);
  Object.assign(out, { opening: vnd(opening), closing: vnd(closing), totals: totals && { debit: vnd(totals.debit), credit: vnd(totals.credit) } });
  // Số dư của MoMo trộn giữa ví và túi.
  if (bank === 'momo') return { ...out, reason: 'MIXED_WALLETS' };
  if (!items.length) return { ...out, reason: 'NO_ROWS' };
  let sum = 0, debit = 0, credit = 0;
  for (const x of items) { sum += x.signed; if (x.signed < 0) debit -= x.signed; else credit += x.signed; }
  if (totals) out.totalsMatch = totals.debit === debit && totals.credit === credit;
  const whole = opening !== null && closing !== null ? opening + sum === closing : null;
  const c = plan.columns.balance === undefined ? null : reconcile(items, opening);
  if (c?.checked) {
    Object.assign(out, {
      method: 'chain', order: c.order, checked: c.checked, matched: c.matched,
      firstMismatch: c.first && { row: c.first.row, expected: vnd(c.first.expected), actual: vnd(c.first.actual) },
    });
    out.closingMatches = closing === null ? null : c.last === null ? whole : c.last === closing;
    // `fromZero`: dòng đầu có số tiền đúng bằng số dư, có thể là số dư mang sang chứ không phải tiền vào.
    // Dòng nằm ngoài chuỗi số dư (thiếu ô số dư ở đầu hay cuối, file CSV bị cắt giữa dòng) thì chưa ai kiểm.
    const gaps = out.totalsMatch || whole ? 0 : c.lead + (out.closingMatches ? 0 : c.tail) + (c.fromZero ? 1 : 0);
    if (c.matched === c.checked) {
      // Dòng tổng có thể chỉ là tổng của một trang; chuỗi số dư khép kín là bằng chứng mạnh hơn.
      if (out.closingMatches && opening !== null) out.totalsMatch ||= null;
      out.status = out.closingMatches === false || out.totalsMatch === false ? 'mismatch' : 'verified';
      if (gaps && out.status === 'verified') Object.assign(out, { status: 'partial', reason: 'BALANCE_GAPS', gaps });
    } else out.status = c.matched / c.checked >= 0.95 ? 'partial' : 'mismatch';
    return out;
  }
  out.closingMatches = whole;
  if (out.totalsMatch === false || whole === false) out.status = 'mismatch';
  else if (out.totalsMatch || whole) { out.status = 'verified'; out.method = out.totalsMatch ? 'totals' : 'summary'; }
  else out.reason = plan.columns.balance === undefined ? 'NO_BALANCE_COLUMN' : 'TOO_FEW_ROWS';
  return out;
}
