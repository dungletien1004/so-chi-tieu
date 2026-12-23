// Dò dòng tiêu đề và gán vai trò cho cột.
import { cellText, fold, hash, isBlank } from './text.js';
import { parseAmount, parseDate } from './values.js';

/**
 * Tên cột sau chuẩn hoá, xếp theo độ ưu tiên giảm dần trong từng vai trò.
 * Thứ tự vai trò là thứ tự phân xử khi hai vai trò bằng điểm ở cùng một cột.
 */
const NAMES = {
  date: ['ngay giao dich', 'transaction date', 'trans date', 'tnx date', 'txn date', 'ngay gd', 'thoi gian giao dich', 'thoi gian', 'transaction time', 'ngay gio', 'ngay', 'date'],
  date2: ['ngay hach toan', 'accounting date', 'posting date', 'ngay hieu luc', 'efd date', 'value date', 'ngay hl', 'ngay kh thuc hien'],
  time: ['gio giao dich', 'gio', 'time'],
  balance: ['so du sau giao dich', 'so du luy ke', 'accumulated balance', 'so du', 'balance', 'running balance', 'so du cuoi'],
  debit: ['so tien ghi no', 'phat sinh no', 'no tktt', 'debit', 'debit amount', 'ghi no', 'so tien rut ra', 'rut ra', 'rut tien', 'tien ra', 'so tien ra', 'withdrawal', 'dr', 'no'],
  credit: ['so tien ghi co', 'phat sinh co', 'co tktt', 'credit', 'credit amount', 'ghi co', 'so tien gui vao', 'gui vao', 'gui tien', 'tien vao', 'so tien vao', 'deposit', 'cr', 'co'],
  direction: ['cr dr', 'dr cr', 'd c', 'c d', 'no co', 'ghi no ghi co', 'chieu giao dich', 'debit credit'],
  amount: ['so tien', 'so tien giao dich', 'so tien gd', 'amount', 'transaction amount', 'gia tri', 'gia tri giao dich'],
  description: ['noi dung chi tiet', 'transactions in detail', 'noi dung giao dich', 'noi dung', 'dien giai', 'mo ta', 'mo ta giao dich', 'details', 'description', 'transaction description', 'narrative', 'remark', 'remarks', 'loi nhan'],
  description2: ['chi tiet', 'ghi chu', 'note'],
  counterparty: ['don vi thu huong', 'don vi chuyen', 'beneficiary', 'applicant', 'ten doi ung', 'doi tac', 'remitter', 'nguoi thu huong', 'nguoi chuyen', 'ten nguoi thu huong', 'counterparty'],
  counterpartyBank: ['nh doi tac', 'ngan hang doi tac', 'ngan hang doi ung', 'remitter bank'],
  counterpartyAccount: ['tai khoan doi ung', 'so tai khoan doi ung', 'tai khoan thu huong', 'tai khoan', 'account'],
  fromName: ['ten dinh danh tai khoan chuyen'],
  toName: ['ten dinh danh tai khoan nhan'],
  fromAccount: ['tai khoan chuyen'],
  toAccount: ['tai khoan nhan'],
  code: ['so but toan', 'transaction no', 'so chung tu', 'seq no', 'so ct', 'doc no', 'so tham chieu', 'so gd', 'so giao dich', 'reference no', 'reference', 'ref no', 'ma tham chieu', 'ma giao dich', 'transaction id', 'trans code'],
  status: ['trang thai gd', 'trang thai giao dich', 'trang thai', 'status'],
  type: ['loai giao dich', 'transaction type', 'loai gd', 'loai', 'type'],
  fee: ['phi', 'phi giao dich', 'fee', 'thue gtgt', 'thue', 'vat'],
  index: ['stt', 'so thu tu'],
};
export const ROLES = Object.keys(NAMES);
const RANK = new Map(ROLES.map((r, i) => [r, i]));

/** Tên quá ngắn hoặc quá chung: chỉ khớp khi là trọn ô hoặc trọn một phần của ô. */
const WHOLE_ONLY = new Set(['no', 'co', 'cr', 'dr', 'date', 'time', 'gio', 'account', 'type', 'loai', 'note', 'phi', 'fee', 'thue', 'vat', 'tai khoan', 'c d', 'd c', 'no co', 'chi tiet', 'status']);
const EXACT = new Map(), PHRASES = [];
for (const [role, list] of Object.entries(NAMES)) {
  list.forEach((name, i) => {
    if (!EXACT.has(name)) EXACT.set(name, []);
    EXACT.get(name).push([role, i * 0.02]);
    if (!WHOLE_ONLY.has(name)) PHRASES.push([` ${name} `, role, i * 0.02]);
  });
}

const words = (s) => fold(s).replace(/\(\d+\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(?:vnd|usd|eur)\b/g, ' ').replace(/\s+/g, ' ').trim();

let cache = new Map();
/** Chữ của một ô tiêu đề -> Map vai trò -> điểm (3 trọn ô, 2 trọn một phần, 1 chứa cụm từ). */
function scoreCell(raw) {
  const hit = cache.get(raw);
  if (hit) return hit;
  const out = new Map();
  const full = words(raw);
  if (full && raw.length <= 100) {
    const add = (role, s) => { if (s > (out.get(role) ?? 0)) out.set(role, s); };
    const exact = (name, base) => {
      for (const [role, less] of EXACT.get(name) ?? []) {
        // "No." là số thứ tự, "Nợ" mới là ghi nợ. Bản không dấu được xét lại cùng cả dòng ở evaluate().
        if ((name === 'no' || name === 'co') && !(base === 3 && /[ợó]/i.test(raw.normalize('NFC')))) {
          if (base === 3) add(`${role}?`, 3);
        } else add(role, base - less);
      }
    };
    exact(full, 3);
    for (const part of raw.split(/[\n/]/)) exact(words(part), 2);
    for (const [phrase, role, less] of PHRASES) if (` ${full} `.includes(phrase)) add(role, 1 - less);
  }
  if (cache.size > 5000) cache = new Map();
  cache.set(raw, out);
  return out;
}

/** Chấm một hoặc hai dòng tiêu đề và gán mỗi cột một vai trò. */
function evaluate(rows) {
  const cols = new Map(); // cột -> Map vai trò -> điểm
  for (const row of rows) {
    const scored = [];
    row.cells.forEach((v, c) => { if (typeof v === 'string') scored.push([c, scoreCell(v)]); });
    const bare = scored.some(([, s]) => s.has('debit?')) && scored.some(([, s]) => s.has('credit?'));
    for (const [c, scores] of scored) {
      if (!cols.has(c)) cols.set(c, new Map());
      const mine = cols.get(c);
      for (const [key, value] of scores) {
        if (key.endsWith('?') && !bare) continue;
        const role = key.replace('?', '');
        const old = mine.get(role);
        // Hai dòng cùng nói một điều thì chắc hơn một dòng.
        mine.set(role, old === undefined ? value : Math.max(old, value) + (Math.min(old, value) >= 1.5 ? 0.5 : 0));
      }
    }
  }
  const claims = [];
  for (const [c, scores] of cols) for (const [role, score] of scores) claims.push({ c, role, score });
  claims.sort((a, b) => b.score - a.score || RANK.get(a.role) - RANK.get(b.role) || a.c - b.c);
  const columns = {}, scores = {}, used = new Set();
  const take = (skip) => {
    for (const { c, role, score } of claims) {
      if (used.has(c) || columns[role] !== undefined || skip.has(role)) continue;
      columns[role] = c; scores[role] = score; used.add(c);
    }
  };
  take(new Set(['fee']));
  const drop = (role) => { used.delete(columns[role]); delete columns[role]; delete scores[role]; };
  if (columns.debit !== undefined && columns.credit !== undefined) {
    if (columns.amount !== undefined) drop('amount');
  } else if (columns.amount !== undefined) {
    if (columns.debit !== undefined) drop('debit');
    if (columns.credit !== undefined) drop('credit');
  }
  if (columns.date === undefined && columns.date2 !== undefined) {
    columns.date = columns.date2; scores.date = scores.date2;
    delete columns.date2; delete scores.date2;
  }
  // Phí và thuế có thể là nhiều cột; chỉ cần biết để cảnh báo.
  const fees = [...cols].filter(([c, s]) => !used.has(c) && (s.get('fee') ?? 0) >= 1.5).map(([c]) => c);
  let total = 0;
  for (const s of Object.values(scores)) total += s;
  const money = (columns.debit !== undefined && columns.credit !== undefined) || columns.amount !== undefined;
  return { columns, scores, fees, total, complete: columns.date !== undefined && money };
}

const strong = (e) => Object.values(e.scores).filter((s) => s >= 1.5).length;
const isData = (row) => row.cells.some((v) => typeof v === 'number' || (v && typeof v === 'object') || parseDate(v)?.date ||
  (typeof v === 'string' && /\d{3}/.test(v) && !parseAmount(v).error));

export const HEADER_SCAN = 60;

/** Tìm tiêu đề trong một sheet. Trả `{ at, count, columns, scores, fees, total, complete, earlier }` (kể cả khi chưa đủ cột) hoặc null. */
export function findHeader(rows) {
  let best = null;
  const complete = [];
  const n = Math.min(rows.length, HEADER_SCAN);
  for (let i = 0; i < n; i++) {
    if (isData(rows[i])) continue;
    const one = evaluate([rows[i]]);
    if (strong(one) < 2) continue;
    let pick = { ...one, at: i, count: 1 };
    const next = rows[i + 1];
    if (next && next.r === rows[i].r + 1 && !isData(next) && strong(evaluate([next])) >= 2) {
      const two = evaluate([rows[i], next]);
      if ((two.complete && !one.complete) || (two.complete === one.complete && two.total - 0.5 > one.total)) pick = { ...two, at: i, count: 2 };
    }
    if (pick.complete) complete.push(i);
    if (!best || (pick.complete && !best.complete) || (pick.complete === best.complete && pick.total > best.total)) best = pick;
  }
  // Còn một bảng khác nằm trước bảng được chọn (file nhiều tài khoản): không được bỏ qua âm thầm.
  if (best) best.earlier = complete.some((i) => i < best.at && rows.slice(i + 1, best.at).some((row) => row.cells.some((v) => parseDate(v)?.date) && isData(row)));
  return best;
}

/** Gán vai trò cho các dòng tiêu đề người dùng chỉ ra. */
export const rolesOf = (rows) => evaluate(rows);

/** Dấu vân tay của tiêu đề, gồm cả vị trí cột, để nhớ cách ghép cột đã chọn. */
export function fingerprint(rows) {
  const parts = [];
  for (const row of rows) {
    row.cells.forEach((v, c) => { const w = isBlank(v) ? '' : words(cellText(v).slice(0, 100)); if (w) parts.push(`${c}:${w}`); });
    parts.push('|');
  }
  return hash(parts.join(';'));
}

/** Cột bị gộp ngang ở tiêu đề: giá trị có thể nằm ở bất kỳ cột nào trong khoảng gộp. */
export function headerSpans(sheet, headerRows) {
  const spans = new Map();
  if (!headerRows.length) return spans;
  const r1 = headerRows[0].r, r2 = headerRows.at(-1).r;
  const labelled = new Set();
  for (const row of headerRows) row.cells.forEach((v, c) => { if (!isBlank(v)) labelled.add(c); });
  for (const m of sheet.merges) {
    if (m.r1 < r1 || m.r1 > r2 || m.c2 <= m.c1) continue;
    let end = m.c1;
    while (end < Math.min(m.c2, m.c1 + 60) && !labelled.has(end + 1)) end++;
    if (end > m.c1) spans.set(m.c1, Math.max(end, spans.get(m.c1) ?? 0));
  }
  return spans;
}
