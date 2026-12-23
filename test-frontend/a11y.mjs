// Các phép kiểm khả năng truy cập chạy ngay trong trang (Chrome thật), dùng cho a11y-browser.mjs. Hàm nào cũng trả về danh sách lỗi, rỗng là đạt.
// Không thay được trình đọc màn hình thật: chỉ kiểm những gì trình duyệt đưa cho công nghệ hỗ trợ và những gì đo được.

/** Tương phản của mọi chữ đang hiện, viền ô nhập và biểu tượng trong nút: tính từ màu thật sau khi chồng nền, độ mờ và nền sọc. */
export function contrast() {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = (css) => {
    if (cache.has(css)) return cache.get(css);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    cache.set(css, [r, g, b, a / 255]);
    return cache.get(css);
  };
  const over = ([r, g, b, a], [x, y, z]) => [r * a + x * (1 - a), g * a + y * (1 - a), b * a + z * (1 - a), 1];
  const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const hex = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  const margin = rgba(getComputedStyle(document.documentElement).getPropertyValue('--margin'));
  /** Các nền có thể nằm dưới `el`, mỗi nền kèm hàm trộn một màu vẽ trên đó (tính cả độ mờ của tổ tiên). */
  function under(el, self = true) {
    const chain = [];
    for (let e = self ? el : el.parentElement; e; e = e.parentElement) chain.unshift(e);
    let states = [{ bg: [255, 255, 255, 1], mix: (c) => c }];
    for (const e of chain) {
      const cs = getComputedStyle(e);
      const layers = [rgba(cs.backgroundColor)];
      // Nền sọc (giấy kẻ, vệt bút dạ): chữ phải đọc được trên từng màu của sọc; lề đỏ thì không có chữ nào nằm trên.
      const stripes = cs.backgroundImage === 'none' ? [] : (cs.backgroundImage.match(/(?:rgba?|color|oklab|srgb)\([^()]*\)/g) || []).map(rgba).filter((c) => c[3] && c.join() !== margin.join());
      const alpha = Number(cs.opacity);
      states = states.flatMap(({ bg, mix }) => {
        const base = over(layers[0], bg);
        const fade = (c) => mix(alpha < 1 ? over([c[0], c[1], c[2], alpha], bg) : c);
        return [base, ...stripes.map((c) => over(c, base))].map((b) => ({ bg: b, mix: fade }));
      }).slice(0, 64);
    }
    return states;
  }
  const worst = (color, states) => states.map(({ bg, mix }) => { const [f, b] = [mix(over(color, bg)), mix(bg)]; return { r: ratio(f, b), f, b }; }).sort((a, b) => a.r - b.r)[0];
  const name = (el) => { const e = el.closest('[id],[class]') ?? el; return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : ''}`; };
  const off = (el) => !!el.closest(':disabled, [aria-disabled=true], [inert]') || !!el.closest('label,.date-face')?.querySelector('input:disabled');
  const seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('.sr') && !(el.getBoundingClientRect().width <= 1);
  const out = new Map();
  const check = (el, what, color, need, states) => {
    const w = worst(color, states);
    if (w.r < need - 0.005) out.set(`${what} ${name(el)} ${hex(w.f)}/${hex(w.b)}`, `tương phản ${w.r.toFixed(2)} < ${need}: ${what} ${name(el)}, ${hex(w.f)} trên ${hex(w.b)}`);
  };
  const size = (cs) => { const px = parseFloat(cs.fontSize); return px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700) ? 3 : 4.5; };
  const modal = [...document.querySelectorAll('dialog[open]')].at(-1);
  const root = modal ?? document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    if (!/[\p{L}\p{N}%₫$+=−]/u.test(node.data) || el.closest('script,noscript,option,style') || !seen(el) || off(el)) continue;
    const cs = getComputedStyle(el);
    const range = document.createRange();
    range.selectNodeContents(node);
    if (range.getBoundingClientRect().width <= 1) continue;
    check(el, `“${node.data.trim().slice(0, 24)}”`, rgba(el instanceof SVGElement ? cs.fill : cs.color), size(cs), under(el));
  }
  for (const el of root.querySelectorAll('input:not([type=radio],[type=checkbox],[type=color],[type=file]),select,textarea')) {
    if (!seen(el) || off(el)) continue;
    const cs = getComputedStyle(el);
    const own = under(el);
    check(el, 'chữ trong ô', rgba(cs.color), size(cs), own);
    if (el.placeholder) check(el, 'chữ gợi ý', rgba(getComputedStyle(el, '::placeholder').color), 4.5, own);
    const box = el.closest('.quick-row') ?? el;
    const b = getComputedStyle(box);
    const sides = ['Top', 'Bottom'].map((s) => (parseFloat(b[`border${s}Width`]) ? worst(rgba(b[`border${s}Color`]), under(box, false)).r : 0));
    // Ô chọn không viền vẫn có mũi tên và chữ màu nút, nên không tính.
    if (Math.max(...sides) < 3 && !(el.tagName === 'SELECT')) out.set(`viền ${name(el)}`, `viền ô nhập ${Math.max(...sides).toFixed(2)} < 3: ${name(el)}`);
  }
  for (const el of root.querySelectorAll('.iconbtn .ico, .btn .ico, .bank-points .ico, .toast .ico, .state .ico')) if (seen(el) && !off(el)) check(el, 'biểu tượng', rgba(getComputedStyle(el).stroke), 3, under(el));
  for (const el of root.querySelectorAll('.bar span, .ranking i, .key')) {
    if (seen(el) && el.getBoundingClientRect().width > 1) check(el, 'hình', rgba(getComputedStyle(el).backgroundColor), 3, under(el, false));
  }
  // Cột vẽ nhạt phải còn đường viền đủ rõ.
  for (const el of root.querySelectorAll('.col')) {
    const cs = getComputedStyle(el);
    const [r, g, b, a] = rgba(cs.stroke === 'none' ? cs.fill : cs.stroke);
    check(el, 'cột', [r, g, b, a * Number(cs.opacity)], 3, under(el.closest('.chart')));
  }
  return [...out.values()];
}

/** Lỗi cấu trúc: id trùng, vùng tương tác lồng nhau, tham chiếu gãy, tên khác chữ nhìn thấy, lang sai, tabindex dương, thiếu h1. */
export function structure({ loading = false } = {}) {
  const out = [];
  const tag = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${el.getAttribute('class') ?? ''} “${el.textContent.trim().slice(0, 30)}”`;
  const ids = new Map();
  for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push(`id trùng: ${id} ×${n}`);
  const LIVE = 'a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';
  for (const el of document.querySelectorAll('a[href],button,summary,[role=button],[role=slider]')) if (el.querySelector(LIVE)) out.push(`điều khiển lồng nhau: ${tag(el)}`);
  for (const el of document.querySelectorAll('label')) if (el.querySelectorAll('button,input,select,textarea,a[href]').length > 1) out.push(`nhãn chứa nhiều điều khiển: ${tag(el)}`);
  for (const attr of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'for']) {
    for (const el of document.querySelectorAll(`[${attr}]`)) for (const id of el.getAttribute(attr).split(/\s+/)) if (id && !document.getElementById(id)) out.push(`${attr} trỏ tới id không có (${id}): ${tag(el)}`);
  }
  for (const el of document.querySelectorAll('[tabindex]')) if (el.tabIndex > 0) out.push(`tabindex dương: ${tag(el)}`);
  for (const el of document.querySelectorAll('[aria-hidden=true]')) if (!el.closest('[inert]') && [...el.querySelectorAll(LIVE)].some((x) => x.checkVisibility())) out.push(`điều khiển nằm trong aria-hidden: ${tag(el)}`);
  for (const el of document.querySelectorAll('a[href],button')) {
    // 2.5.3: người ra lệnh bằng giọng nói đọc đúng chữ họ thấy. Ô lịch viết tắt số tiền nên chỉ so con số ngày.
    const label = el.getAttribute('aria-label');
    if (!label || !el.checkVisibility()) continue;
    const text = [...el.childNodes].filter((n) => !(n.nodeType === 1 && (n.ariaHidden === 'true' || n.matches('.sr')))).map((n) => n.textContent).join(' ').trim();
    const word = el.matches('.day-cell') ? text.split(/\s/)[0] : text;
    if (/[\p{L}\p{N}]/u.test(word) && !label.toLowerCase().includes(word.toLowerCase())) out.push(`tên không chứa chữ nhìn thấy: “${text}” / “${label}”`);
  }
  for (const el of document.querySelectorAll('[role=radiogroup],[role=group],[role=region],[role=toolbar],[role=slider],nav,dialog')) if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) out.push(`nhóm không tên: ${tag(el)}`);
  for (const el of document.querySelectorAll('input[type=radio]')) if (el.checkVisibility() && !el.closest('fieldset,[role=radiogroup],[role=group]')) out.push(`nút chọn không thuộc nhóm có tên: ${tag(el.parentElement)}`);
  if (!loading && document.querySelectorAll('h1').length !== 1) out.push(`có ${document.querySelectorAll('h1').length} thẻ h1`);
  let last = 0;
  for (const el of document.querySelectorAll(document.querySelector('dialog[open]') ? 'dialog[open] :is(h2,h3,h4)' : 'main :is(h1,h2,h3,h4)')) {
    if (!el.checkVisibility()) continue;
    const level = Number(el.tagName[1]);
    if (last && level > last + 1) out.push(`nhảy cấp tiêu đề h${last} → h${level}: ${tag(el)}`);
    last = level;
  }
  return [...new Set(out)];
}

/** Vùng chạm dưới 24×24 px (2.5.8). Nhãn bao quanh ô đánh dấu tính là vùng chạm của ô; link nằm trong câu được miễn. */
export function targets(min = 24) {
  const out = [];
  const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
  for (const el of root.querySelectorAll('a[href],button,select,summary,input,textarea,[role=slider]')) {
    if (!el.checkVisibility() || el.disabled || el.closest('[inert]') || el.matches('.skip')) continue;
    const zone = el.matches('input[type=checkbox],input[type=radio],input[type=file],.quick-input') ? el.closest('label,.quick-row') ?? el : el;
    const r = zone.getBoundingClientRect();
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
    if (r.width < min || r.height < min) out.push(`vùng chạm ${Math.round(r.width)}×${Math.round(r.height)} < ${min}: ${el.tagName.toLowerCase()}#${el.id}.${el.className} “${(el.ariaLabel ?? el.textContent).trim().slice(0, 24)}”`);
  }
  return [...new Set(out)];
}

/** Tràn ngang, chữ bị cắt mà không cuộn tới được, và chữ đè lên nhau. */
export function reflow() {
  const out = [];
  const html = document.documentElement;
  if (html.scrollWidth > html.clientWidth) {
    const wide = [...document.querySelectorAll('body *')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > html.clientWidth + 1 && !e.closest('#nav,.table-scroll,.filter-chips,.suggest.row,.sample')).slice(0, 12);
    out.push(`trang tràn ngang ${html.scrollWidth} > ${html.clientWidth}: ${wide.map((e) => `${e.tagName}.${e.getAttribute('class')} ${Math.round(e.getBoundingClientRect().left)}–${Math.round(e.getBoundingClientRect().right)}`).join(', ')}`);
  }
  const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('#view') ?? document.body;
  if (root.matches('dialog') && root.scrollWidth > root.clientWidth + 1) out.push(`hộp thoại tràn ngang ${root.scrollWidth} > ${root.clientWidth}`);
  const boxes = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!walker.currentNode.data.trim() || !el.checkVisibility({ opacityProperty: true }) || el.closest('option,.sr,.sticky,.bank-bar,.table-scroll,.filter-chips,.suggest.row,.sample,svg,[inert],.pickbar,.tip,.day,.actions.sticky,.saved-note')) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    const r = range.getBoundingClientRect();
    if (r.width <= 1 || el.getBoundingClientRect().width <= 1) continue;
    if (r.right > html.clientWidth + 1 || r.left < -1) out.push(`chữ ra ngoài màn hình: “${walker.currentNode.data.trim().slice(0, 30)}”`);
    // Chữ xuống dòng thì so từng dòng, không so khung bao cả đoạn.
    const clip = el.closest('.tx-title,.tx-note,.cut,.bank-title span')?.getBoundingClientRect(); // phần đã cắt bằng dấu … thì không vẽ ra
    for (const line of range.getClientRects()) if (!clip || line.top < clip.bottom - 4) boxes.push({ r: clip ? new DOMRect(line.left, line.top, Math.min(line.right, clip.right) - line.left, line.height) : line, el, text: walker.currentNode.data.trim().slice(0, 24) });
  }
  // Chiều cao dòng tự nhiên của chữ có thể lấn vài px vào dòng kế; chỉ báo khi đè thật.
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < Math.min(boxes.length, i + 40); j++) {
    const [a, b] = [boxes[i], boxes[j]];
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const hgt = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 2 && hgt > Math.min(a.r.height, b.r.height) * 0.45 && a.text !== b.text) out.push(`chữ đè nhau: “${a.text}” và “${b.text}”`);
  }
  // Khung cao cố định mà chữ tràn ra ngoài.
  for (const el of document.querySelectorAll('.strip, #nav a, .day-cell')) {
    if (!el.checkVisibility()) continue;
    const box = el.getBoundingClientRect();
    const inner = document.createRange();
    inner.selectNodeContents(el);
    const r = inner.getBoundingClientRect();
    if (r.top < box.top - 3 || r.bottom > box.bottom + 3 || r.right > box.right + 5 || r.left < box.left - 5) out.push(`chữ tràn khỏi khung: ${el.className} “${el.textContent.trim().slice(0, 30)}”`);
  }
  for (const el of root.querySelectorAll('.btn, .cat-name, legend, label, h1, h2, .figure')) {
    if (el.checkVisibility() && el.getBoundingClientRect().width > 1 && getComputedStyle(el).overflow === 'hidden' && el.scrollWidth > el.clientWidth + 1) out.push(`chữ bị cắt: “${el.textContent.trim().slice(0, 30)}”`);
  }
  return [...new Set(out)];
}

const CONTROLS = ['button', 'checkbox', 'textbox', 'searchbox', 'combobox', 'spinbutton', 'link', 'radio', 'slider', 'Date', 'DateTime', 'InputTime', 'ColorWell', 'DisclosureTriangle', 'dialog', 'alertdialog', 'progressbar', 'ProgressIndicator', 'listbox', 'menuitem'];
/** Những gì trình đọc màn hình nhận được: vai trò, tên, mô tả, giá trị của từng phần tử trong cây accessibility của Chrome. */
export async function axTree(page) {
  const { nodes } = await page.call('Accessibility.getFullAXTree');
  return nodes.filter((n) => !n.ignored).map((n) => ({ role: n.role?.value, name: n.name?.value?.trim() ?? '', description: n.description?.value ?? '', value: n.value?.value, props: Object.fromEntries((n.properties ?? []).map((p) => [p.name, p.value.value])), dom: n.backendDOMNodeId }));
}
export async function names(page, lang) {
  const out = [];
  // Chữ lấy từ file của ngân hàng, tên sổ và nút chọn emoji (tên của nút chính là emoji) thì giữ nguyên.
  const quoted = await page.run(() => [...document.querySelectorAll('.raw, .bank-title, .bank-groups .name, .bank-grid td, .pick, .bank-sample')].map((e) => e.textContent.trim()));
  const own = (n) => n.role === 'InlineTextBox' || quoted.some((x) => x && (x.includes(n.name) || n.name.includes(x)));
  for (const n of await axTree(page)) {
    if (CONTROLS.includes(n.role) && !n.name) out.push(`không có tên: ${n.role} (node ${n.dom})`);
    // Chữ có dấu tiếng Việt lọt vào bản tiếng Anh; tên ngôn ngữ "Tiếng Việt" thì đúng là phải để nguyên.
    if (lang === 'en' && !own(n) && /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(`${n.name} ${n.description}`.replaceAll('Sổ Chi Tiêu', '').replaceAll('Vietnamese đồng', '')) && !/Tiếng Việt$/.test(n.name)) out.push(`còn tiếng Việt trong bản tiếng Anh: ${n.role} “${n.name.slice(0, 60)}”`);
    if (CONTROLS.includes(n.role) && /[\p{Ll}%₫][\p{Lu}](?=\p{Ll})/u.test(n.name.replace(/MoMo|TPBank|VPBank|VietinBank|BoB/g, ''))) out.push(`chữ dính nhau trong tên: ${n.role} “${n.name.slice(0, 80)}”`);
    if (CONTROLS.includes(n.role) && n.role !== 'combobox' && n.role !== 'listbox' && !own(n) && /\p{Extended_Pictographic}/u.test(n.name.replace(/[0-9#*©®]/g, ''))) out.push(`emoji trong tên: ${n.role} “${n.name.slice(0, 60)}”`);
  }
  return [...new Set(out)];
}
