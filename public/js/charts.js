import { ticks } from './charts-scale.js';
import { h, s } from './dom.js';
import { compact, money, percent } from './format.js';
import { t } from './i18n.js';

/** Tooltip nằm trong khung biểu đồ; là vùng status để đọc được khi dùng phím mũi tên. */
function makeTip(wrap) {
  const tip = h('div', { class: 'tip', role: 'status', hidden: true });
  wrap.append(tip);
  return {
    show(x, y, title, lines) {
      tip.replaceChildren(h('strong', {}, title), ...lines.map(([cls, label, value]) =>
        h('div', { class: 'tip-row' }, cls && h('span', { class: `key ${cls}` }), h('span', {}, label), h('b', {}, value))));
      tip.hidden = false;
      const max = wrap.clientWidth - tip.offsetWidth;
      tip.style.left = `${Math.max(0, Math.min(max, x - tip.offsetWidth / 2))}px`;
      tip.style.top = `${Math.max(0, y - tip.offsetHeight - 8)}px`;
    },
    hide() { tip.hidden = true; },
  };
}

// Trên cảm ứng tooltip ở lại sau khi nhấc tay; chạm ra ngoài thì ẩn.
const charts = new Set();
document.addEventListener('pointerdown', (e) => {
  for (const c of charts) {
    if (!c.wrap.isConnected) charts.delete(c);
    else if (!c.wrap.contains(e.target)) c.clear();
  }
});

/** Bảng số liệu tương đương biểu đồ. */
export const dataTable = (caption, head, rows) =>
  h('details', { class: 'as-table' }, h('summary', {}, t('Xem dạng bảng')),
    h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': caption },
      h('table', {}, h('caption', { class: 'sr' }, caption),
        h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => (i ? h('td', {}, x) : h('th', { scope: 'row' }, x)))))))));

/**
 * Biểu đồ cột. `panels`: [{ title?, height, series: ['expense', ...] }], xếp chồng và dùng chung trục ngang;
 * mỗi khung có thang riêng. `tick(i, band)` trả về [dòng 1, dòng 2?] hoặc null.
 */
export function columnChart({ label, data, panels, tick, tipTitle, tipLines }) {
  const wrap = h('div', {
    class: 'chart', tabindex: '0', role: 'group', 'aria-roledescription': t('biểu đồ'),
    'aria-label': `${label}. ${t('Dùng phím mũi tên trái, phải để xem từng cột.')}`,
  });
  const LEFT = 52;
  let at = -1;
  let geo = null;
  let svg = null;
  const tip = makeTip(wrap);

  function draw(width) {
    const band = (width - LEFT - 4) / data.length;
    const parts = [];
    let y = 0;
    for (const p of panels) {
      const base = y + (p.title ? 26 : 10) + p.height;
      const marks = ticks(Math.max(...data.flatMap((d) => p.series.map((k) => d[k]))), p.height > 110 ? 4 : 2);
      const max = marks.at(-1) || 1;
      if (p.title) parts.push(s('text', { x: 0, y: y + 12, class: 'panel-title' }, p.title));
      for (const v of marks) {
        const gy = Math.round(base - (v / max) * p.height) + 0.5;
        parts.push(s('line', { x1: LEFT, x2: width, y1: gy, y2: gy, class: v ? 'grid' : 'axis' }),
          s('text', { x: LEFT - 8, y: gy + 4, class: 'tick end' }, compact(v)));
      }
      const n = p.series.length;
      const bw = Math.max(2, Math.min(24, (band * 0.72 - 2 * (n - 1)) / n));
      data.forEach((d, i) => p.series.forEach((k, j) => {
        if (!d[k]) return;
        const bh = Math.max(1.5, (d[k] / max) * p.height);
        const x = LEFT + band * (i + 0.5) - (n * bw + (n - 1) * 2) / 2 + j * (bw + 2);
        const r = Math.min(4, bw / 2, bh);
        parts.push(s('path', { class: `col ${k}`,
          d: `M${x} ${base}v${-(bh - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${bh - r}z` }));
      }));
      y = base + (p === panels.at(-1) ? 0 : 14);
    }
    let twoLines = false;
    data.forEach((_, i) => tick(i, band)?.forEach((line, j) => {
      if (!line) return;
      twoLines ||= j > 0;
      parts.push(s('text', { x: LEFT + band * (i + 0.5), y: y + 18 + j * 15, class: 'tick mid' }, line));
    }));
    const height = y + (twoLines ? 40 : 26);
    const cursor = s('rect', { class: 'cursor', y: 0, height: y, width: band, x: -999 });
    const next = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' }, cursor, parts);
    if (svg) svg.replaceWith(next); else wrap.prepend(next);
    svg = next;
    geo = { band, cursor };
    if (at >= 0) select(at);
  }

  function select(i) {
    at = Math.max(0, Math.min(data.length - 1, i));
    const x = LEFT + geo.band * at;
    geo.cursor.setAttribute('x', x);
    tip.show(x + geo.band / 2, 44, tipTitle(data[at]), tipLines(data[at]));
  }
  const clear = () => { at = -1; geo?.cursor.setAttribute('x', -999); tip.hide(); };
  charts.add({ wrap, clear });
  const follow = (e) => {
    const x = e.clientX - wrap.getBoundingClientRect().left - LEFT;
    if (!geo || x < 0) { clear(); return; }
    const i = Math.min(data.length - 1, Math.floor(x / geo.band));
    if (i !== at) select(i);
  };
  wrap.addEventListener('pointermove', follow);
  wrap.addEventListener('pointerdown', follow);
  wrap.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); });
  wrap.addEventListener('blur', clear);
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') clear();
    const to = { ArrowRight: at + 1, ArrowLeft: at < 0 ? data.length - 1 : at - 1, Home: 0, End: data.length - 1 }[e.key];
    if (to === undefined || !geo) return;
    e.preventDefault();
    select(to);
  });
  new ResizeObserver(([entry]) => {
    const w = Math.floor(entry.contentRect.width);
    if (w > 0 && w !== Number(svg?.getAttribute('width'))) draw(w);
  }).observe(wrap);
  return wrap;
}

/** Donut + chú giải dạng danh sách liên kết. items: [{ name, icon, color, total, href }]. */
export function donut({ label, items, total, center }) {
  const R = 80;
  const C = 100;
  const wrap = h('div', { class: 'donut' });
  const tip = makeTip(wrap);
  const pt = (a) => `${C + R * Math.sin(a)} ${C - R * Math.cos(a)}`;
  const gap = 2 / R;
  const rows = [];
  let a0 = 0;
  const arcs = items.map((it, i) => {
    const a1 = a0 + (it.total / total) * Math.PI * 2;
    const from = a0 + gap / 2;
    const to = Math.max(from + 0.01, a1 - gap / 2);
    a0 = a1;
    const arc = s('path', { class: 'arc', d: items.length === 1
      ? `M${C} ${C - R}A${R} ${R} 0 1 1 ${C} ${C + R}A${R} ${R} 0 1 1 ${C} ${C - R}`
      : `M${pt(from)}A${R} ${R} 0 ${to - from > Math.PI ? 1 : 0} 1 ${pt(to)}` });
    arc.style.stroke = it.color;
    const show = (e) => {
      const b = wrap.getBoundingClientRect();
      lit(i);
      tip.show(e.clientX - b.left, e.clientY - b.top, it.name, [[null, percent(it.total / total), money(it.total)]]);
    };
    arc.addEventListener('pointermove', show);
    arc.addEventListener('pointerdown', show);
    arc.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') lit(-1); });
    return arc;
  });
  const svg = s('svg', { viewBox: '0 0 200 200', role: 'img', 'aria-label': label }, arcs,
    s('text', { x: C, y: C - 8, class: 'donut-cap' }, center), s('text', { x: C, y: C + 16, class: 'donut-sum' }, compact(total)));
  function lit(i) {
    svg.classList.toggle('dim', i >= 0);
    arcs.forEach((a, j) => a.classList.toggle('lit', j === i));
    rows.forEach((r, j) => r.classList.toggle('lit', j === i));
    if (i < 0) tip.hide();
  }
  wrap.prepend(svg);
  charts.add({ wrap, clear: () => lit(-1) });
  const legend = h('ul', { class: 'legend-list' }, items.map((it, i) => {
    const li = h('li', { onpointerenter: () => lit(i), onpointerleave: () => lit(-1) },
      h('a', { href: it.href }, h('span', { class: 'swatch', style: { background: it.color } }),
        h('span', { class: 'grow' }, it.icon ? `${it.icon} ${it.name}` : it.name),
        h('span', { class: 'share' }, percent(it.total / total)), h('span', { class: 'amt' }, money(it.total))));
    rows.push(li);
    return li;
  }));
  return h('div', { class: 'donut-row' }, wrap, legend);
}
