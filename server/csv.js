const BOM = '\ufeff';
// Ký tự đầu ô khiến Excel/Sheets hiểu nội dung là công thức.
const RISKY = /^'*[=+\-@\t\r\n]/;
const ESCAPED = /^'+[=+\-@\t\r\n]/;

/**
 * Thêm một dấu ' trước ô nguy hiểm. Ô vốn đã có dạng '=... cũng được thêm
 * một dấu ' nữa, nhờ vậy unescapeFormula luôn khôi phục đúng nguyên bản.
 */
export const escapeFormula = (s) => (RISKY.test(s) ? `'${s}` : s);
export const unescapeFormula = (s) => (ESCAPED.test(s) ? s.slice(1) : s);

const quote = (s) => (/[",\r\n]|^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);

// Số (kể cả số âm của khoản điều chỉnh) không thể là công thức nên giữ nguyên để bảng tính vẫn cộng được.
const toCell = (v) => (typeof v === 'number' ? String(v) : quote(escapeFormula(String(v))));

/** rows: mảng các mảng giá trị. Kết quả có BOM và dùng CRLF. */
export function stringifyCsv(rows) {
  return BOM + rows.map((row) => row.map(toCell).join(',') + '\r\n').join('');
}

/**
 * @returns {{ line: number, cells: string[], error: string|null }[]}
 * line là số dòng vật lý (từ 1) nơi bản ghi bắt đầu. Dòng trống bị bỏ qua.
 * Bản ghi có dấu ngoặc kép hỏng: chỉ bỏ dòng vật lý đầu của nó rồi đọc tiếp từ dòng sau,
 * để không nuốt mất các dòng hợp lệ phía sau.
 */
export function parseCsv(text) {
  if (text.startsWith(BOM)) text = text.slice(1);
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
          record.error = doomed ? doomedError : 'Dấu ngoặc kép không được đóng.';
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
        record.error = 'Có ký tự thừa sau dấu ngoặc kép đóng.';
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
