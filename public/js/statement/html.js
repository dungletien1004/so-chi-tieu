// Bảng HTML đội lốt .xls. Đây là nhánh duy nhất cần DOM; DOMParser không chạy script và không tải tài nguyên.
import { LIMITS, StatementError, corrupt, tooLarge } from './errors.js';
import { decodeText } from './csv.js';

const BLOCK = new Set(['P', 'DIV', 'LI', 'TR']);
const SKIP = new Set(['TABLE', 'SCRIPT', 'STYLE']);

function textOf(node) {
  let out = '';
  for (const child of node.childNodes) {
    if (child.nodeType === 3) out += child.nodeValue.replace(/[\s\u00a0]+/g, ' ');
    else if (child.nodeType !== 1 || SKIP.has(child.tagName.toUpperCase())) continue;
    else if (child.tagName.toUpperCase() === 'BR') out += '\n';
    else {
      const inner = textOf(child);
      out += BLOCK.has(child.tagName.toUpperCase()) && out && inner ? `\n${inner}` : inner;
    }
  }
  return out;
}

/** Nối mọi bảng thành một lưới: phần đầu trang và từng trang in thường là các bảng riêng. */
export function tablesToSheet(doc) {
  const rows = [], merges = [];
  let r = 0, count = 0, truncated = false;
  for (const table of doc.querySelectorAll('table')) {
    let busy = []; // số dòng còn bị rowspan phía trên chiếm, theo cột
    for (const tr of table.rows) {
      if (++r > LIMITS.rows) throw tooLarge('rows');
      const cells = [];
      let c = 0;
      const next = busy.map((n) => Math.max(0, n - 1));
      for (const td of tr.cells) {
        while (busy[c] > 0) c++;
        if (c >= LIMITS.columns) { truncated = true; break; }
        if (++count > LIMITS.cells) throw tooLarge('cells');
        const cols = Math.min(LIMITS.columns - c, Math.max(1, td.colSpan || 1)), span = Math.max(1, td.rowSpan || 1);
        const v = textOf(td).replace(/ *\n */g, '\n').trim();
        if (v) cells[c] = v;
        if (cols > 1 || span > 1) merges.push({ c1: c, r1: r, c2: c + cols - 1, r2: r + span - 1 });
        if (span > 1) for (let k = c; k < c + cols; k++) next[k] = span - 1;
        c += cols;
      }
      busy = Array.from(next, (n) => n ?? 0);
      if (cells.length) rows.push({ r, cells });
    }
  }
  return { sheet: { name: '', hidden: false, rows, merges }, truncated };
}

const MAX_OPEN = 5000;
/** Thẻ hay được bỏ thẻ đóng một cách hợp lệ, hoặc không có thẻ đóng: không làm cây sâu thêm. */
const LOOSE = new Set(['tr', 'td', 'th', 'tbody', 'thead', 'tfoot', 'col', 'colgroup', 'caption', 'p', 'li', 'br', 'hr', 'img', 'meta', 'link', 'input', 'base', 'option']);
/** Trình phân tích HTML của trình duyệt chạy bậc hai theo số thẻ lồng nhau: 1 MB "<div>" làm Chrome treo gần một phút. */
function checkDepth(text) {
  const open = new Map();
  let depth = 0;
  for (const [, slash, tag] of text.matchAll(/<(\/?)([a-z][a-z0-9]{0,20})/gi)) {
    const name = tag.toLowerCase(), n = open.get(name) ?? 0;
    if (LOOSE.has(name) || (slash && !n)) continue;
    open.set(name, slash ? n - 1 : n + 1);
    depth += slash ? -1 : 1;
    if (depth > MAX_OPEN) throw corrupt('html-depth');
  }
}

export function readHtml(bytes, Parser = globalThis.DOMParser) {
  if (!Parser) throw new StatementError('NO_HTML_PARSER');
  const { text, encoding, guessed } = decodeText(bytes);
  checkDepth(text);
  const { sheet, truncated } = tablesToSheet(new Parser().parseFromString(text.normalize('NFC'), 'text/html'));
  return { sheets: [sheet], encoding, guessed: !!guessed, truncated };
}
