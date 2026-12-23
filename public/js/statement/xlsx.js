// XLSX -> danh sách sheet `{ name, hidden, rows: [{ r, cells }], merges }`. `r` là số dòng thật trong Excel (từ 1).
import { LIMITS, StatementError, corrupt, tooLarge } from './errors.js';
import { serialToDate } from './values.js';
import { attr, decodeXml, scanXml } from './xml.js';
import { openZip } from './zip.js';

const none = () => {};
const clean = (s) => s.replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\r\n?/g, '\n').trim();

export async function readXlsx(bytes) {
  const zip = openZip(bytes);
  if (zip.has('EncryptedPackage')) throw new StatementError('PASSWORD_PROTECTED');
  const xml = async (name) => { const b = await zip.read(name); return b && decodeXml(b); };
  const rootRels = await relations(xml, '_rels/.rels', '');
  const bookPath = Object.values(rootRels).find((x) => x.type === 'officeDocument')?.target ?? 'xl/workbook.xml';
  const known = zip.has(bookPath) && /\.xml$/i.test(bookPath) && !/^(word|ppt)\//i.test(bookPath);
  if (!known) throw new StatementError('UNSUPPORTED_FORMAT', { kind: zipKind(zip) });

  const sheets = [];
  let date1904 = false;
  scanXml(await xml(bookPath), {
    open(name, tag) {
      if (name === 'workbookPr') date1904 = /^(1|true)$/.test(attr(tag, 'date1904') ?? '');
      if (name === 'sheet') sheets.push({ name: attr(tag, 'name') ?? '', id: attr(tag, 'id'), hidden: /hidden/i.test(attr(tag, 'state') ?? '') });
    }, close: none, text: none,
  });
  if (sheets.length > LIMITS.sheets) throw tooLarge('sheets');
  const dir = bookPath.replace(/[^/]*$/, '');
  const rels = await relations(xml, `${dir}_rels/${bookPath.slice(dir.length)}.rels`, dir);
  const part = (type) => Object.values(rels).find((x) => x.type === type)?.target;
  const strings = sharedStrings(await xml(part('sharedStrings') ?? `${dir}sharedStrings.xml`));
  const dateStyles = readStyles(await xml(part('styles') ?? `${dir}styles.xml`));

  const out = [];
  const usage = { rows: 0, cells: 0 };
  let truncated = false;
  for (const s of sheets) {
    const rel = rels[s.id];
    if (rel && rel.type !== 'worksheet') continue; // chartsheet, macrosheet
    const source = rel && await xml(rel.target);
    if (!source) throw corrupt('xlsx-sheet-missing');
    const sheet = readSheet(source, { strings, dateStyles, date1904, usage });
    truncated ||= sheet.truncated;
    out.push({ name: s.name, hidden: s.hidden, rows: sheet.rows, merges: sheet.merges });
  }
  if (!out.length) throw corrupt('xlsx-no-sheet');
  return { sheets: out, date1904, truncated };
}

function zipKind(zip) {
  const names = zip.names();
  if (names.includes('xl/workbook.bin')) return 'xlsb';
  if (names.some((n) => n.startsWith('word/'))) return 'docx';
  if (names.includes('mimetype') && names.includes('content.xml')) return 'ods';
  return 'zip';
}

async function relations(xml, path, dir) {
  const out = Object.create(null);
  const source = await xml(path);
  if (!source) return out;
  scanXml(source, {
    open(name, tag) {
      if (name !== 'Relationship' || attr(tag, 'TargetMode') === 'External') return;
      const target = attr(tag, 'Target') ?? '';
      const parts = [];
      for (const p of (target.startsWith('/') ? target : dir + target).split('/')) {
        if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p);
      }
      out[attr(tag, 'Id')] = { type: (attr(tag, 'Type') ?? '').split('/').pop(), target: parts.join('/') };
    }, close: none, text: none,
  });
  return out;
}

/** Nối mọi `<t>` của một mục, bỏ phần phiên âm `<rPh>`. */
function sharedStrings(xml) {
  const out = [];
  if (!xml) return out;
  let buf = '', inText = false, phonetic = false;
  scanXml(xml, {
    open(name) { if (name === 'si') buf = ''; else if (name === 't') inText = !phonetic; else if (name === 'rPh') phonetic = true; },
    close(name) { if (name === 'si') out.push(clean(buf)); else if (name === 't') inText = false; else if (name === 'rPh') phonetic = false; },
    text(s) { if (inText) buf += s; },
  });
  return out;
}

const BUILTIN_DATES = new Set([14, 15, 16, 17, 22, ...range(27, 36), ...range(50, 58)]);
function range(a, b) { return Array.from({ length: b - a + 1 }, (_, i) => a + i); }

/** Mảng theo chỉ số `s` của ô: ô này có định dạng ngày hay không. */
function readStyles(xml) {
  const custom = new Map(), styles = [];
  if (!xml) return styles;
  let inXfs = false;
  scanXml(xml, {
    open(name, tag) {
      if (name === 'numFmt') {
        const code = (attr(tag, 'formatCode') ?? '').split(';')[0].replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').replace(/s[.,]0+/gi, 's');
        // Cần ngày hoặc năm; chỉ có "m" thì có thể là phút.
        custom.set(+attr(tag, 'numFmtId'), /[dy]/i.test(code) && !/general|[#0?]/i.test(code));
      } else if (name === 'cellXfs') inXfs = true;
      else if (name === 'xf' && inXfs) {
        const id = +(attr(tag, 'numFmtId') ?? 0);
        styles.push(custom.get(id) ?? BUILTIN_DATES.has(id));
      }
    },
    close(name) { if (name === 'cellXfs') inXfs = false; },
    text: none,
  });
  return styles;
}

/** "AQ12" -> [cột từ 0, dòng]; null khi sai dạng. */
export function parseRef(ref) {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(ref);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1].toUpperCase()) col = col * 26 + ch.charCodeAt(0) - 64;
  return [col - 1, +m[2]];
}

function readSheet(xml, { strings, dateStyles, date1904, usage }) {
  const rows = [], merges = [];
  let truncated = false, row = null, lastRow = 0, lastCol = -1, col = 0, type = '', style = 0;
  let buf = '', capture = false, inCell = false, phonetic = false;
  scanXml(xml, {
    open(name, tag) {
      if (name === 'c') {
        const ref = attr(tag, 'r');
        const pos = ref === null ? null : parseRef(ref);
        if (ref !== null && !pos) throw corrupt('xlsx-ref');
        col = pos ? pos[0] : lastCol + 1;
        lastCol = col;
        type = attr(tag, 't') ?? 'n';
        style = +(attr(tag, 's') ?? 0);
        buf = '';
        inCell = true;
        if (++usage.cells > LIMITS.cells) throw tooLarge('cells');
      } else if (name === 'v' || name === 't') capture = inCell && !phonetic;
      else if (name === 'rPh') phonetic = true;
      else if (name === 'row') {
        lastRow = Number(attr(tag, 'r') ?? lastRow + 1);
        if (!Number.isInteger(lastRow) || lastRow < 1) throw corrupt('xlsx-ref');
        if (++usage.rows > LIMITS.rows) throw tooLarge('rows');
        row = { r: lastRow, cells: [] };
        lastCol = -1;
      } else if (name === 'mergeCell') {
        const [a, b] = (attr(tag, 'ref') ?? '').split(':').map(parseRef);
        if (a && b) merges.push({ c1: a[0], r1: a[1], c2: b[0], r2: b[1] });
      }
    },
    close(name) {
      if (name === 'v' || name === 't') capture = false;
      else if (name === 'rPh') phonetic = false;
      else if (name === 'c') {
        inCell = false;
        if (!row || buf === '') return;
        if (col >= LIMITS.columns) { truncated = true; return; }
        const v = value();
        if (v !== '') row.cells[col] = v;
      } else if (name === 'row') {
        if (row?.cells.length) rows.push(row);
        row = null;
      }
    },
    text(s) { if (capture) buf += s; },
  });
  // Dòng không theo thứ tự là hợp lệ với vài bộ ghi; phần sau của thư viện cần thứ tự tăng.
  if (rows.some((x, i) => i && x.r < rows[i - 1].r)) rows.sort((a, b) => a.r - b.r);
  return { rows, merges, truncated };

  function value() {
    if (type === 's') {
      const s = strings[+buf];
      if (s === undefined) throw corrupt('xlsx-shared-string');
      return s;
    }
    if (type === 'inlineStr' || type === 'str' || type === 'e') return clean(buf);
    if (type === 'b') return buf.trim() === '1' ? 'TRUE' : 'FALSE';
    if (type === 'd') {
      const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}:\d{2}))?/.exec(buf.trim());
      return m ? { date: m[1], time: m[2] ?? null } : clean(buf);
    }
    const n = Number(buf);
    if (buf.trim() === '' || !Number.isFinite(n)) return clean(buf);
    return (dateStyles[style] && serialToDate(n, date1904)) || n;
  }
}
