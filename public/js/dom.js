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

// Nét 2px, khung 24, đầu tròn. Emoji chỉ dành cho danh mục và ví.
const ICONS = {
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M6 9.5l6 6 6-6',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  close: 'M6 6l12 12M18 6L6 18',
  ok: 'M5 12.5l5 5L20 7',
  warn: 'M12 4l9.5 16h-19zM12 10v4.5M12 17.2v.01',
  plus: 'M12 5v14M5 12h14',
  filter: 'M4 6h16M7 12h10M10.5 18h3',
  chart: 'M5 20v-8M12 20V5M19 20v-11',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  gauge: 'M4 17a8 8 0 1 1 16 0M12 17l4-5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  tag: 'M4 12.5V4h8.5l8 8-8.5 8.5zM8.5 8.5h.01',
  save: 'M12 4v10M7.5 10l4.5 4.5L16.5 10M5 19.5h14',
  sliders: 'M4 7h7M17 7h3M4 17h3M13 17h7M14 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M10 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
  phone: 'M7 3h10v18H7zM11 18h2',
  wallet: 'M4 7.5V18a1.5 1.5 0 0 0 1.5 1.5H20V8H5.5A1.5 1.5 0 0 1 4 6.5A1.5 1.5 0 0 1 5.5 5H17M16 13.7h.01',
  repeat: 'M5 11V9a2.5 2.5 0 0 1 2.5-2.5H19M16 3.5l3 3-3 3M19 13v2a2.5 2.5 0 0 1-2.5 2.5H5M8 20.5l-3-3 3-3',
  up: 'M6 14.5l6-6 6 6',
  swap: 'M7 4v15M4 16l3 3 3-3M17 20V5M14 8l3-3 3 3',
  sort: 'M4 7h9M4 12h9M4 17h9M18 5v14M15.5 16.5L18 19l2.5-2.5',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  bank: 'M4 10l8-5.5 8 5.5zM6.5 13v4M12 13v4M17.5 13v4M4 20h16',
  user: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c1-5 4-6 8-6M15 16l5 5M20 16l-5 5',
};
export const icon = (name) =>
  s('svg', { viewBox: '0 0 24 24', class: 'ico', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));
