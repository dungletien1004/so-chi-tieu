// Bộ quét XML tối thiểu cho các phần của XLSX. Chạy tuyến tính, không hỗ trợ DTD nên không có bom thực thể.
import { corrupt } from './errors.js';

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export const unescapeXml = (s) => (s.includes('&') ? s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,4});/gi, (all, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? all;
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}) : s);

const patterns = new Map();
/** Giá trị thuộc tính theo tên cục bộ, hoặc null. */
export function attr(tag, name) {
  let re = patterns.get(name);
  if (!re) patterns.set(name, (re = new RegExp(`\\s(?:\\w+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)));
  const m = re.exec(tag);
  return m ? unescapeXml(m[1] ?? m[2]) : null;
}

const local = (name) => { const i = name.indexOf(':'); return i < 0 ? name : name.slice(i + 1); };

/** `open(tên, thẻ)`, `close(tên)`, `text(chuỗi)`; tên đã bỏ tiền tố namespace. `tick`: xem progress.js. */
export async function scanXml(xml, { open, close, text }, tick) {
  const stack = [];
  let i = 0;
  for (let n = 1; ; n++) {
    if (tick && n % 5000 === 0) { const wait = tick(i / xml.length); if (wait) await wait; }
    const lt = xml.indexOf('<', i);
    if (lt < 0) {
      if (stack.length || !i) throw corrupt('xml-truncated');
      return;
    }
    if (lt > i && stack.length) text(unescapeXml(xml.slice(i, lt)));
    const c = xml.charCodeAt(lt + 1);
    if (c === 47) { // </
      const gt = xml.indexOf('>', lt);
      if (gt < 0) throw corrupt('xml-truncated');
      const name = xml.slice(lt + 2, gt).trimEnd();
      if (stack.pop() !== name) throw corrupt('xml-nesting');
      close(local(name));
      i = gt + 1;
    } else if (c === 33) { // <!
      if (xml.startsWith('<!--', lt)) {
        const e = xml.indexOf('-->', lt + 4);
        if (e < 0) throw corrupt('xml-truncated');
        i = e + 3;
      } else if (xml.startsWith('<![CDATA[', lt)) {
        const e = xml.indexOf(']]>', lt + 9);
        if (e < 0) throw corrupt('xml-truncated');
        if (stack.length) text(xml.slice(lt + 9, e));
        i = e + 3;
      } else throw corrupt('xml-doctype');
    } else if (c === 63) { // <?
      const e = xml.indexOf('?>', lt);
      if (e < 0) throw corrupt('xml-truncated');
      i = e + 2;
    } else {
      let gt = lt + 1, quote = 0;
      for (; gt < xml.length; gt++) {
        const q = xml.charCodeAt(gt);
        if (quote) { if (q === quote) quote = 0; } else if (q === 34 || q === 39) quote = q; else if (q === 62) break;
      }
      if (gt >= xml.length) throw corrupt('xml-truncated');
      const empty = xml.charCodeAt(gt - 1) === 47;
      const tag = xml.slice(lt + 1, empty ? gt - 1 : gt);
      const ws = tag.search(/\s/);
      const name = ws < 0 ? tag : tag.slice(0, ws);
      if (!name) throw corrupt('xml-tag');
      open(local(name), tag);
      if (empty) close(local(name));
      else if (stack.push(name) > 64) throw corrupt('xml-depth');
      i = gt + 1;
    }
  }
}

export function decodeXml(bytes) {
  const enc = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(bytes);
}
