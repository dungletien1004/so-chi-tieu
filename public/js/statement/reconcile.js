// Đối chiếu số dư, suy chiều tiền và suy cột tiền từ hệ thức: số dư trước + có − nợ = số dư sau.
import { markerOf } from './table.js';
import { isBlank } from './text.js';
import { parseAmount, parseDate } from './values.js';

/**
 * Đối chiếu theo một thứ tự. `items`: [{ signed, balance, row }] theo thứ tự trong file.
 * Dòng thiếu số dư được cộng dồn vào mắt xích sau.
 */
function chain(items, order, opening) {
  const n = items.length;
  let prev = order === 'desc' && opening === null ? null : opening;
  // `lead`, `tail`: số dòng đứng trước số dư đầu tiên và sau số dư cuối cùng, tức không mắt xích nào kiểm được.
  let pending = 0, checked = 0, matched = 0, first = null, last = null, lead = 0, tail = 0, fromZero = false;
  for (let k = 0; k < n; k++) {
    const x = items[order === 'desc' ? n - 1 - k : k];
    pending += x.signed;
    if (x.balance === null) { tail++; continue; }
    if (prev === null) { lead = tail; fromZero = pending === x.balance; }
    tail = 0;
    if (prev !== null) {
      checked++;
      if (prev + pending === x.balance) matched++;
      else first ??= { row: x.row, expected: prev + pending, actual: x.balance };
    }
    prev = x.balance; last = x.balance; pending = 0;
  }
  return { order, checked, matched, first, last: last === null ? null : last + pending, lead, tail, fromZero };
}

/**
 * File xếp ngày một chiều nhưng trong ngày lại chiều kia: mỗi số dư trước phải là số dư sau của một dòng khác.
 * Đúng một dòng không có dòng đứng trước, và số dư trước của nó phải bằng số dư đầu kỳ nếu biết;
 * thiếu điều kiện này thì file mất giao dịch đầu tiên vẫn "khớp".
 */
function unordered(items, opening) {
  if (items.length < 4 || items.some((x) => x.balance === null)) return null;
  const after = new Map();
  for (const x of items) after.set(x.balance, (after.get(x.balance) ?? 0) + 1);
  const heads = [];
  for (const x of items) {
    const before = x.balance - x.signed, n = after.get(before) ?? 0;
    if (n > 0) after.set(before, n - 1); else heads.push(before);
  }
  if (heads.length > 1 || (heads.length && opening !== null && heads[0] !== opening)) return null;
  if (!heads.length && opening !== null && !items.some((x) => x.balance === opening)) return null;
  const last = heads.length ? [...after].find(([, n]) => n > 0)[0] : opening;
  return { order: 'mixed', checked: items.length - 1, matched: items.length - 1, first: null, last, lead: 0, tail: 0 };
}

const ratio = (x) => (x.checked ? x.matched / x.checked : 0);

export function reconcile(items, opening) {
  const asc = chain(items, 'asc', opening), desc = chain(items, 'desc', opening);
  // Bằng nhau thì theo chiều ngày trong file.
  const trend = items.length ? Math.sign((items.at(-1).when > items[0].when) - (items.at(-1).when < items[0].when)) : 0;
  const best = ratio(desc) > ratio(asc) || (ratio(desc) === ratio(asc) && trend < 0) ? desc : asc;
  if (best.checked && best.matched < best.checked) return unordered(items, opening) ?? best;
  return best;
}

/**
 * Suy dấu của số tiền không dấu từ biến động số dư. Trả mảng dấu (0 là không suy được),
 * hoặc null khi hai chiều thứ tự cho hai kết quả khác nhau và ngày không phân xử được.
 */
export function inferSigns(items, opening) {
  const run = (order) => {
    const n = items.length, signs = new Array(n).fill(0);
    let prev = opening, hits = 0;
    for (let k = 0; k < n; k++) {
      const i = order === 'desc' ? n - 1 - k : k, x = items[i];
      if (prev !== null && x.balance !== null && x.size && Math.abs(x.balance - prev) === x.size) { signs[i] = Math.sign(x.balance - prev); hits++; }
      prev = x.balance;
    }
    return { signs, hits };
  };
  const asc = run('asc'), desc = run('desc');
  if (asc.hits !== desc.hits) return asc.hits > desc.hits ? asc.signs : desc.signs;
  if (!asc.hits) return new Array(items.length).fill(0);
  if (items[0].when === items.at(-1).when) return null;
  return items[0].when < items.at(-1).when ? asc.signs : desc.signs;
}

/**
 * Suy cột từ dữ liệu khi tiêu đề thiếu hoặc lạ. Chỉ nhận bộ cột thoả hệ thức số dư ở mọi dòng.
 * `known` là các vai trò đã biết từ tiêu đề. Trả `{ columns, proven, start }` hoặc null.
 */
export function inferColumns(rows, known, from, opening) {
  const stats = new Map();
  const stat = (c) => { if (!stats.has(c)) stats.set(c, { dates: 0, chars: 0, texts: 0 }); return stats.get(c); };
  const sample = rows.slice(from, from + 1000);
  for (const row of sample) {
    row.cells.forEach((v, c) => {
      if (isBlank(v)) return;
      if (parseDate(v)?.date) stat(c).dates++;
      else if (typeof v === 'string' && parseAmount(v).error) { stat(c).texts++; stat(c).chars += Math.min(v.length, 200); }
    });
  }
  let date = known.date;
  if (date === undefined || !stats.get(date)?.dates) {
    date = undefined;
    for (const [c, s] of [...stats].sort((a, b) => a[0] - b[0])) if (s.dates && s.dates > (stats.get(date)?.dates ?? 0)) date = c;
  }
  if (date === undefined) return null;
  const data = [];
  for (const row of sample) {
    if (parseDate(row.cells[date])?.date) data.push(row);
    else if (data.length && markerOf(row)?.kind === 'closing') break; // phía sau có thể là phụ lục
  }
  if (!data.length) return null;
  const cols = new Map(); // cột số -> mảng tiền theo dòng dữ liệu, null là trống
  const taken = new Set(['code', 'index', 'counterpartyAccount', 'time', 'fromAccount', 'toAccount'].map((r) => known[r]));
  taken.add(date);
  for (const c of new Set(data.flatMap((row) => Object.keys(row.cells).map(Number)))) {
    if (taken.has(c)) continue;
    const list = data.map((row) => parseAmount(row.cells[c]));
    const good = list.filter((a) => !a.error && !a.none).length, bad = list.filter((a) => a.error).length;
    if (good && bad <= data.length * 0.1) cols.set(c, list.map((a) => (a.error || a.none ? null : a.cents)));
  }
  const columns = { ...known, date };
  for (const r of ['debit', 'credit', 'amount', 'balance']) delete columns[r];
  if (columns.description === undefined) {
    let best = 0;
    for (const [c, s] of stats) {
      if (!Object.values(columns).includes(c) && !cols.has(c) && s.chars > best) { best = s.chars; columns.description = c; }
    }
  }
  const start = rows.indexOf(data[0]);
  const numeric = [...cols.keys()].slice(0, 12);
  const when = data.map((row) => { const d = parseDate(row.cells[date]); return `${d.date}${d.time ?? ''}`; });
  let win = null, tie = false;
  const attempt = (balance, pick, signedOf) => {
    const items = [];
    data.forEach((row, i) => {
      const signed = signedOf(i);
      if (signed) items.push({ signed, balance: cols.get(balance)[i], row: row.r, when: when[i] });
    });
    // Mọi dòng phải có tiền và số dư, nếu không thì cột rác ngắn cũng "khớp".
    if (items.length < data.length * 0.9 || items.some((x) => x.balance === null)) return;
    const r = reconcile(items, opening);
    if (r.checked < 3 || r.matched < r.checked) return;
    if (win && win.checked === r.checked) tie = true;
    if (!win || r.checked > win.checked) { win = { checked: r.checked, pick: { balance, ...pick } }; tie = false; }
  };
  for (const b of numeric) {
    for (const x of numeric) {
      if (x === b) continue;
      attempt(b, { amount: x }, (i) => cols.get(x)[i]);
      for (const y of numeric) {
        if (y !== b && y !== x) attempt(b, { debit: x, credit: y }, (i) => (cols.get(x)[i] && cols.get(y)[i] ? 0 : (cols.get(y)[i] ?? 0) - Math.abs(cols.get(x)[i] ?? 0)));
      }
    }
  }
  if (win && !tie) return { columns: { ...columns, ...win.pick }, proven: true, start };
  if (known.balance !== undefined) columns.balance = known.balance;
  for (const r of ['debit', 'credit', 'amount']) if (known[r] !== undefined) columns[r] = known[r];
  return { columns, proven: false, start, numeric };
}
