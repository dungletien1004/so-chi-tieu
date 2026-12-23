// Trình tạo ZIP/XLSX tối thiểu cho test, cố ý làm được cả file sai. Không phải mã sản phẩm.
import { crc32, deflateRawSync } from 'node:zlib';

const enc = new TextEncoder();
const bytesOf = (x) => (typeof x === 'string' ? enc.encode(x) : x);

/**
 * entries: [{ name, data, store?, descriptor?, lie?: { size?, crc?, packed? } }]
 * `store` không nén; `descriptor` ghi kích thước 0 ở header cục bộ; `lie` ghi sai trong central directory.
 */
export function zip(entries) {
  const parts = [], central = [];
  let at = 0;
  const add = (b) => { parts.push(b); at += b.length; };
  for (const e of entries) {
    const name = enc.encode(e.name), raw = bytesOf(e.data);
    const packed = e.packed ?? (e.store ? raw : deflateRawSync(raw));
    const crc = e.lie?.crc ?? crc32(raw), size = e.lie?.size ?? raw.length, method = e.store ? 0 : 8;
    const flags = (e.descriptor ? 8 : 0) | (e.encrypted ? 1 : 0), start = at;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(method, 8);
    if (!e.descriptor) { h.writeUInt32LE(crc, 14); h.writeUInt32LE(packed.length, 18); h.writeUInt32LE(size, 22); }
    h.writeUInt16LE(name.length, 26);
    add(h); add(name); add(packed);
    if (e.descriptor) {
      const d = Buffer.alloc(16);
      d.writeUInt32LE(0x08074b50, 0); d.writeUInt32LE(crc, 4); d.writeUInt32LE(packed.length, 8); d.writeUInt32LE(size, 12);
      add(d);
    }
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(method, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(e.lie?.packed ?? packed.length, 20); c.writeUInt32LE(size, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(start, 42);
    central.push(c, name);
  }
  const dirAt = at;
  for (const c of central) add(c);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(at - dirAt, 12); end.writeUInt32LE(dirAt, 16);
  add(end);
  return new Uint8Array(Buffer.concat(parts));
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function colName(c) {
  let s = '';
  for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
}
/** Ngày -> số serial, tính độc lập với mã sản phẩm: đếm ngày từ mốc 1899-12-30. */
export function serial(date, time = '00:00:00', date1904 = false) {
  const [y, m, d] = date.split('-').map(Number), [h, mi, s] = time.split(':').map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000 - (date1904 ? 1462 : 0) + (h * 3600 + mi * 60 + s) / 86400;
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/**
 * sheets: [{ name, rows, merges?, dimension?, hidden?, path? }]; rows là mảng dòng, mỗi dòng là mảng ô
 * (chuỗi, số, null, `{ serial }`, `{ rich: [...] }`, `{ xml }` để chèn thẳng). Dòng `null` là dòng trống.
 */
export function xlsx(sheets, { inline = false, date1904 = false, zipOptions = {}, prefix = '', refs = true, extra = [] } = {}) {
  if (Array.isArray(sheets[0])) sheets = [{ name: 'Sheet1', rows: sheets }];
  const strings = [], index = new Map();
  const shared = (body) => { if (!index.has(body)) { index.set(body, strings.length); strings.push(body); } return index.get(body); };
  const p = prefix ? `${prefix}:` : '';
  const cell = (v, r, c) => {
    if (v === null || v === undefined || v === '') return '';
    const ref = refs ? ` r="${colName(c)}${r}"` : '';
    if (typeof v === 'object' && v.xml) return v.xml;
    if (typeof v === 'object' && 'serial' in v) return `<${p}c${ref} s="${v.style ?? 1}"><${p}v>${v.serial}</${p}v></${p}c>`;
    if (typeof v === 'number') return `<${p}c${ref}><${p}v>${v}</${p}v></${p}c>`;
    const body = v.rich
      ? v.rich.map((x) => `<${p}r><${p}rPr><${p}b/></${p}rPr><${p}t xml:space="preserve">${esc(x)}</${p}t></${p}r>`).join('') + `<${p}rPh sb="0" eb="1"><${p}t>PHIEN AM</${p}t></${p}rPh>`
      : `<${p}t xml:space="preserve">${esc(v)}</${p}t>`;
    return inline ? `<${p}c${ref} t="inlineStr"><${p}is>${body}</${p}is></${p}c>` : `<${p}c${ref} t="s"><${p}v>${shared(body)}</${p}v></${p}c>`;
  };
  const files = [], paths = sheets.map((s, i) => s.path ?? `worksheets/sheet${i + 1}.xml`);
  sheets.forEach((s, i) => {
    const body = s.rows.map((row, k) => (row ? `<${p}row${refs ? ` r="${k + 1}"` : ''}>${row.map((v, c) => cell(v, k + 1, c)).join('')}</${p}row>` : '')).join('');
    const merges = s.merges?.length ? `<${p}mergeCells>${s.merges.map((m) => `<${p}mergeCell ref="${m}"/>`).join('')}</${p}mergeCells>` : '';
    const ns = prefix ? NS.replace('xmlns=', `xmlns:${prefix}=`) : NS;
    files.push({ name: `xl/${paths[i]}`, data: `${HEAD}<${p}worksheet ${ns}>${s.dimension ? `<${p}dimension ref="${s.dimension}"/>` : ''}<${p}sheetData>${body}</${p}sheetData>${merges}</${p}worksheet>` });
  });
  const all = [
    { name: '[Content_Types].xml', data: `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>` },
    { name: '_rels/.rels', data: `${HEAD}<Relationships xmlns="x"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${HEAD}<workbook ${NS}><workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 5}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 10}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${HEAD}<Relationships xmlns="x">${paths.map((x, i) => `<Relationship Id="rId${i + 10}" Type="${REL}/worksheet" Target="${x}"/>`).join('')}<Relationship Id="rId1" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `${HEAD}<styleSheet ${NS}><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm:ss"/><numFmt numFmtId="165" formatCode="#,##0&quot;d&quot;;[Red]-#,##0"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/><xf numFmtId="165"/></cellXfs></styleSheet>` },
    ...files,
    ...(strings.length ? [{ name: 'xl/sharedStrings.xml', data: `${HEAD}<sst ${NS}>${strings.map((s) => `<si>${s}</si>`).join('')}</sst>` }] : []),
    ...extra,
  ];
  return zip(all.map((e) => ({ ...zipOptions, ...e })));
}

export function csv(rows, { delimiter = ',', bom = false, eol = '\r\n' } = {}) {
  const width = rows.reduce((n, r) => Math.max(n, r?.length ?? 0), 0);
  const quote = (v) => { const s = String(v ?? ''); return s.includes(delimiter) || /["\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return enc.encode((bom ? '\ufeff' : '') + rows.map((r) => Array.from({ length: width }, (_, c) => quote(r?.[c])).join(delimiter)).join(eol) + eol);
}

/** Vỏ OLE giả: chỉ có chữ ký và tên luồng, đủ cho việc nhận dạng. */
export function ole(streams) {
  const b = Buffer.alloc(4096);
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(b);
  streams.forEach((s, i) => b.write(s, 1024 + i * 128, 'utf16le'));
  return new Uint8Array(b);
}

/** DOMParser tí hon cho Node: đủ table/tr/td lồng nhau, br, colspan, rowspan. Trình duyệt thật dùng DOMParser của nó. */
export class FakeDOMParser {
  parseFromString(html) {
    const root = el('ROOT');
    let at = root;
    const text = (s) => { if (s) at.childNodes.push({ nodeType: 3, nodeValue: s.replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') }); };
    let i = 0;
    for (const m of html.matchAll(/<(\/?)([a-z][\w:]*)((?:"[^"]*"|[^>"])*)>|<![^>]*>/gi)) {
      text(html.slice(i, m.index));
      i = m.index + m[0].length;
      const tag = m[2]?.toUpperCase();
      if (!tag || tag === 'META') continue;
      if (m[1]) { let n = at; while (n && n.tagName !== tag) n = n.parent; if (n) at = n.parent; continue; }
      const node = el(tag, at, m[3]);
      at.childNodes.push(node);
      if (tag !== 'BR') at = node;
    }
    const walk = (n, f) => { for (const c of n.childNodes ?? []) { if (c.nodeType === 1) { f(c); walk(c, f); } } };
    const own = (n, tags) => { const out = []; (function go(x) { for (const c of x.childNodes) if (c.nodeType === 1) { if (tags.includes(c.tagName)) out.push(c); else if (c.tagName !== 'TABLE') go(c); } })(n); return out; };
    const tables = [];
    walk(root, (n) => {
      if (n.tagName === 'TABLE') { n.rows = own(n, ['TR']); tables.push(n); }
      if (n.tagName === 'TR') n.cells = own(n, ['TD', 'TH']);
    });
    return { querySelectorAll: () => tables };
  }
}
function el(tagName, parent = null, attrs = '') {
  const num = (n) => Number(new RegExp(`${n}="?(\\d+)`, 'i').exec(attrs)?.[1] ?? 1);
  return { nodeType: 1, tagName, parent, childNodes: [], colSpan: num('colspan'), rowSpan: num('rowspan') };
}
