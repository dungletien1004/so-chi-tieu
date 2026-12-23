// Từ lưới ô và cách ghép cột -> các bản ghi giao dịch. Chưa xét chiều tiền của cột không dấu và chưa đối chiếu số dư.
import { cellText, fold, isBlank, label } from './text.js';
import { headerSpans } from './header.js';
import { parseAmount, parseDate, parseTime, serialToDate } from './values.js';

const OPENING = /^\W*(so du dau|du dau ky|so du ban dau|so du (?:mang|chuyen) sang|so du ky truoc|so du truoc|(?:opening|beginning|starting) balance|balance (?:b\/f|brought forward)|brought forward)/;
const CLOSING = /^\W*(so du cuoi|du cuoi ky|(?:closing|ending) balance|balance (?:c\/f|carried forward)|carried forward)/;
const TOTAL = /^\W*(tong\b|total\b|cong$|cong\s*(phat sinh|doanh so|so|trang|tien|ps|:))/;
const FAILED = /that bai|khong thanh cong|huy|loi|fail|cancel|reject|tu choi|dang xu ly|cho xu ly|pending/;
const SUCCESS = /^(thanh cong|da thanh cong|hoan thanh|hoan tat|success|successful|completed|complete)\b/;
const OUT = new Set(['d', 'dr', 'no', 'debit', 'ghi no', 'chi', 'tien ra', 'ra', 'out', '-', 'rut', 'rut tien', 'phat sinh no']);
const IN = new Set(['c', 'cr', 'co', 'credit', 'ghi co', 'thu', 'tien vao', 'vao', 'in', '+', 'gui', 'gui tien', 'nop tien', 'phat sinh co']);
export const directionOf = (text) => (OUT.has(text) ? -1 : IN.has(text) ? 1 : 0);

/** Số tiền đi kèm một nhãn: sau dấu hai chấm trong cùng ô, hoặc ô số đầu tiên bên phải. */
function labelledAmount(row, at) {
  const own = cellText(row.cells[at]).slice(0, 300).split(':').slice(1).pop();
  if (own && /\d/.test(own)) { const a = parseAmount(own); if (!a.error && !a.none) return a.cents; }
  for (let c = at + 1; c < row.cells.length; c++) {
    const v = row.cells[c];
    if (isBlank(v)) continue;
    const a = parseAmount(v);
    if (!a.error && !a.none) return a.cents;
    if (typeof v === 'string' && /so du|balance/.test(label(v))) return null;
  }
  return null;
}

/** Nhận dòng số dư đầu, số dư cuối, dòng tổng. */
export function markerOf(row) {
  for (let c = 0; c < row.cells.length; c++) {
    const v = row.cells[c];
    if (typeof v !== 'string') continue;
    const t = label(v);
    if (OPENING.test(t)) return { kind: 'opening', at: c };
    if (CLOSING.test(t)) return { kind: 'closing', at: c };
    if (TOTAL.test(t)) return { kind: 'total', at: c };
  }
  return null;
}

/** Số dư đầu/cuối nêu ở phần thông tin phía trên bảng. Một dòng có thể chứa cả hai. */
export function readPreamble(rows) {
  const out = { opening: null, closing: null };
  for (const row of rows) {
    row.cells.forEach((v, c) => {
      if (typeof v !== 'string') return;
      const t = label(v);
      if (OPENING.test(t)) out.opening ??= labelledAmount(row, c);
      else if (CLOSING.test(t)) out.closing ??= labelledAmount(row, c);
    });
  }
  return out;
}

export const clipRow = (row) => Array.from({ length: Math.min(row.cells.length, 60) }, (_, c) => cellText(row.cells[c]).slice(0, 160));

const MAX_SKIPPED = 5000;

/**
 * `map`: { headerRows: [dòng của lưới], start: chỉ số dòng dữ liệu đầu, columns, dateOrder }.
 * Trả records (tiền theo xu), skipped, số dư đầu/cuối, dòng tổng và các dấu hiệu đáng ngờ. `tick`: xem progress.js.
 */
export async function readTable(sheet, map, { date1904 = false, wide = false, tick } = {}) {
  const { columns: col, headerRows, start, dateOrder = 'dmy' } = map;
  const spans = headerSpans(sheet, headerRows);
  const get = (row, role) => {
    const c = col[role];
    if (c === undefined || c === null) return undefined;
    let v = row.cells[c];
    if (isBlank(v)) for (let k = c + 1, e = spans.get(c) ?? c; k <= e && isBlank(v); k++) v = row.cells[k];
    return v;
  };
  const text = (row, role) => cellText(get(row, role)).trim();
  // Ngày gộp dọc cho nhiều giao dịch. Chỉ mở rộng ngày, không bao giờ mở rộng số tiền.
  const mergedDates = new Map();
  if (sheet.merges.length) {
    const vertical = sheet.merges.filter((m) => m.r2 > m.r1 && m.c1 <= col.date && m.c2 >= col.date);
    if (vertical.length) {
      const byRow = new Map(sheet.rows.map((row) => [row.r, row]));
      for (const m of vertical) {
        const v = byRow.get(m.r1)?.cells[m.c1];
        if (parseDate(v, dateOrder)?.date) {
          // Vùng gộp hợp lệ không chồng nhau; dừng ở dòng đã có để file khai hàng triệu vùng trùng không làm treo.
          for (let r = m.r1 + 1; r <= Math.min(m.r2, m.r1 + 1000) && !mergedDates.has(r); r++) mergedDates.set(r, v);
        }
      }
    }
  }
  const headerLabel = headerRows.map((h) => label(h.cells[col.date]));
  const twoSided = col.debit !== undefined || col.credit !== undefined;
  // Ô tiền chiếm nhiều hơn số cột của tiêu đề: file CSV không bọc ngoặc kép quanh "50,000".
  const width = wide && headerRows.length ? Math.max(...headerRows.map((h) => h.cells.length)) : Infinity;

  const out = {
    records: [], skipped: [], skippedCount: 0, opening: null, openingBelow: null, closing: null, totals: null, afterEnd: 0, secondTable: false, stray: 0, cut: false,
    flags: { mdy: 0, stringDates: 0, cellDates: 0, serialGuess: 0, seps: new Set(), currency: false, badBalance: 0, fraction: 0 },
  };
  const skip = (row, reason) => { out.skippedCount++; if (out.skipped.length < MAX_SKIPPED) out.skipped.push({ row: row.r, reason, cells: clipRow(row) }); };
  // Cùng một tiêu đề, hoặc "Số dư đầu kỳ" mới, sau khi bảng đã kết thúc: nhiều khả năng là tài khoản thứ hai.
  const money = ['debit', 'credit', 'amount', 'balance'].map((r) => col[r]).filter((c) => c !== undefined && c !== null);
  const again = (row) => headerRows.some((h) => !isBlank(h.cells[col.date]) && [col.date, ...money].every((c) => label(h.cells[c]) === label(row.cells[c])));
  const isStray = (row) => row.cells.some((v, c) => {
    if (Object.values(col).includes(c)) return false;
    const a = parseAmount(v);
    return !a.error && Math.abs(a.cents) >= 100000;
  });
  let restarted = false;
  const quiet = []; // dòng có ngày và số dư nhưng không có số tiền
  let last = null, ended = false, pendingEnd = false, lastRow = null;

  for (let i = start; i < sheet.rows.length; i++) {
    if (tick && i % 1000 === 0) { const wait = tick(i / sheet.rows.length); if (wait) await wait; }
    const row = sheet.rows[i];
    let dateCell = get(row, 'date'), serial = false;
    if (isBlank(dateCell) && mergedDates.has(row.r)) dateCell = mergedDates.get(row.r);
    if (typeof dateCell === 'number' && dateCell > 36525 && dateCell < 73051) { // ngày mất định dạng, 2000-2099
      dateCell = serialToDate(dateCell, date1904); serial = true;
    }
    const day = parseDate(dateCell, dateOrder);
    const amounts = (twoSided ? ['debit', 'credit'] : ['amount']).map((role) => parseAmount(get(row, role)));
    const moved = amounts.some((a) => a.cents), broken = amounts.some((a) => a.error);

    if (day?.date && (moved || broken)) {
      const desc = [text(row, 'description'), text(row, 'description2')].filter(Boolean).join(' ');
      // Vài ngân hàng ghi ngày ngay trên dòng số dư đầu/cuối kỳ.
      const isMarker = desc && (OPENING.test(label(desc)) || CLOSING.test(label(desc)));
      if (!isMarker) {
        if (ended) { out.afterEnd++; skip(row, 'AFTER_END'); continue; }
        if (row.cells.length > width && row.cells.slice(width).some((v) => !isBlank(v))) { skip(row, 'COLUMN_COUNT'); continue; }
        if (broken) {
          if (amounts.some((a) => a.error === 'CURRENCY')) out.flags.currency = true;
          skip(row, 'BAD_AMOUNT');
          continue;
        }
        const rec = record(row, day, amounts, desc);
        if (pendingEnd) {
          // Sau "Số dư cuối kỳ" chỉ đọc tiếp khi số dư nối liền, tức đó là số dư cuối trang hay cuối tháng.
          const prev = out.records.at(-1);
          const linked = rec.balance !== null && prev.balance !== null &&
            [rec.size, prev.size].some((s) => Math.abs(rec.balance - prev.balance) === s);
          if (!linked) { ended = true; out.afterEnd++; skip(row, 'AFTER_END'); continue; }
          pendingEnd = restarted = false;
        }
        if (serial) out.flags.serialGuess++;
        if (typeof dateCell === 'string') out.flags.stringDates++; else out.flags.cellDates++;
        for (const a of amounts) if (a.sep) out.flags.seps.add(a.sep);
        out.records.push(rec);
        lastRow = row;
        continue;
      }
    }
    if ((ended || pendingEnd) && !restarted) restarted = again(row) || markerOf(row)?.kind === 'opening';
    if (ended) continue;
    if (day?.swapped && moved) { out.flags.mdy++; skip(row, 'BAD_DATE'); continue; }
    const marker = markerOf(row);
    if (marker) {
      if (marker.kind === 'opening') {
        const value = labelledAmount(row, marker.at);
        if (!out.records.length) out.opening ??= value;
        else last = { value, count: out.records.length };
      }
      else if (marker.kind === 'closing') {
        out.closing = labelledAmount(row, marker.at) ?? out.closing;
        if (out.records.length) pendingEnd = true;
      } else if (twoSided && !amounts.some((a) => a.error)) {
        if (moved) out.totals = { debit: Math.abs(amounts[0].cents), credit: Math.abs(amounts[1].cents) };
      }
      skip(row, marker.kind.toUpperCase());
      continue;
    }
    if (pendingEnd) { skip(row, 'NOT_A_TRANSACTION'); continue; }
    if (headerRows.length && !isBlank(dateCell) && headerLabel.includes(label(dateCell))) { skip(row, 'HEADER_REPEAT'); continue; }
    if (day?.date) {
      if (isStray(row)) out.stray++;
      const kept = out.skipped.length;
      skip(row, 'NO_AMOUNT');
      const b = parseAmount(get(row, 'balance'));
      if (!b.error && !b.none && out.skipped.length > kept) quiet.push({ entry: out.skipped[kept], cents: b.cents, at: out.records.length });
      continue;
    }
    if (moved) { skip(row, isBlank(dateCell) ? 'NO_DATE' : 'BAD_DATE'); continue; }
    // Mô tả tràn xuống dòng riêng ngay dưới giao dịch (cổng cũ của ACB).
    const filled = [];
    row.cells.forEach((v, c) => { if (!isBlank(v)) filled.push(c); });
    const prev = out.records.at(-1);
    if (prev && filled.length === 1 && lastRow?.r === row.r - 1 && (filled[0] === col.description || !prev.raw)) {
      prev.raw = `${prev.raw}${prev.raw ? '\n' : ''}${cellText(row.cells[filled[0]])}`;
      lastRow = row;
      continue;
    }
    skip(row, 'NOT_A_TRANSACTION');
  }
  // Số dư đổi mà không có số tiền: giao dịch bị mất ô tiền, không phải dòng số dư cuối ngày.
  quiet.forEach((q, i) => {
    const near = [out.records[q.at - 1]?.balance, out.records[q.at]?.balance, out.opening, out.closing, quiet[i - 1]?.cents];
    if (!near.includes(q.cents) && (out.records.length || i)) q.entry.reason = 'BAD_AMOUNT';
  });
  // Dòng CSV cuối ngắn hơn tiêu đề và bắt đầu bằng số, ngay sau một giao dịch: file bị cắt giữa dòng.
  const tail = sheet.rows.at(-1);
  if (lastRow && tail.r === lastRow.r + 1 && tail.cells.length < width && width !== Infinity) out.cut = /^\d/.test(cellText(tail.cells.find((v) => !isBlank(v))));
  out.secondTable = restarted && out.afterEnd > 0;
  // Số dư đầu kỳ nằm dưới mọi giao dịch (file mới nhất ở trên); nằm giữa bảng thì chỉ là số dư đầu của một tháng.
  if (last?.count === out.records.length) out.openingBelow = last.value;
  return out;

  function record(row, day, amounts, desc) {
    const balance = parseAmount(get(row, 'balance'));
    if (balance.error) out.flags.badBalance++;
    const type = text(row, 'type');
    const [a, b] = amounts;
    let time = day.time ?? null;
    if (!time && col.time !== undefined) time = parseTime(get(row, 'time'));
    const status = label(get(row, 'status'));
    return {
      row: row.r, date: day.date, time,
      debit: twoSided ? a.cents : 0, credit: twoSided ? b.cents : 0, amount: twoSided ? 0 : a.cents, plus: !!a.plus,
      size: twoSided ? Math.abs(b.cents - a.cents) : Math.abs(a.cents),
      balance: balance.error || balance.none ? null : balance.cents,
      raw: desc || type, type, direction: directionOf(label(get(row, 'direction'))) || directionOf(fold(type)),
      code: text(row, 'code') || day.rest || '',
      counterparty: text(row, 'counterparty'),
      from: text(row, 'fromName'), to: text(row, 'toName'), fromAccount: text(row, 'fromAccount'),
      state: !status || SUCCESS.test(status) ? 'ok' : FAILED.test(status) ? 'failed' : 'unknown', status: text(row, 'status'),
      source: row,
    };
  }
}
