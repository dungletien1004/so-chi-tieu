// Tạo phần tử DOM. Chuỗi luôn đi qua text node nên dữ liệu người dùng không bao giờ thành HTML.
const SVG = 'http://www.w3.org/2000/svg';

function fill(el, props, children) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === undefined || c === null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const h = (tag, props, ...children) => fill(document.createElement(tag), props, children);
export const s = (tag, props, ...children) => fill(document.createElementNS(SVG, tag), props, children);

const ICONS = {
  trash: 'M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6',
  left: 'M12 5l-5 5 5 5',
  right: 'M8 5l5 5-5 5',
  copy: 'M7 7h9v9H7zM13 7V4H4v9h3',
  edit: 'M4 16l.8-3.6L13 4.2 15.8 7l-8.2 8.2z',
  close: 'M5 5l10 10M15 5L5 15',
  ok: 'M4 10.6l4 4 8-9',
  warn: 'M10 3l8 14H2zM10 8v4M10 14.4v.01',
};
export const icon = (name) =>
  s('svg', { viewBox: '0 0 20 20', class: 'ico', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));
