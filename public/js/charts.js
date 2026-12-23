import { ticks } from './charts-scale.js';
import { h, s } from './dom.js';
import { compact } from './format.js';
import { t } from './i18n.js';

/** Tooltip nằm trong khung biểu đồ; trình đọc màn hình đọc cùng nội dung qua aria-valuetext của biểu đồ. */
function makeTip(wrap) {
  const tip = h('div', { class: 'tip', 'aria-hidden': 'true', hidden: true });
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

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const c of charts) c.clear(); });

/** Bảng số liệu tương đương biểu đồ. */
export const dataTable = (caption, head, rows) =>
  h('details', { class: 'as-table' }, h('summary', {}, t('Xem dạng bảng')),
    h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': caption },
      h('table', {}, h('caption', { class: 'sr' }, caption),
        h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => (i ? h('td', {}, x) : h('th', { scope: 'row' }, x)))))))));

/**
 * Biểu đồ cột. `panels`: [{ title?, height, series: ['expense', ...] }], xếp chồng và dùng chung trục ngang;
 * mỗi khung có thang riêng. `tick(i, band)` trả về [dòng 1, dòng 2?] hoặc null; `faded(d, series)`: cột vẽ nhạt.
 */
export function columnChart({ label, data, panels, tick, faded, tipTitle, tipLines }) {
  const wrap = h('div', {
    // Vai trò slider để trình đọc màn hình chuyển phím mũi tên cho biểu đồ và đọc từng cột đúng một lần.
    class: 'chart', tabindex: '0', role: 'slider', 'aria-roledescription': t('biểu đồ'), 'aria-valuemin': '1', 'aria-valuemax': String(data.length),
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
        parts.push(s('path', { class: `col ${k}${faded?.(d, k) ? ' faded' : ''}`,
          d: `M${x} ${base}v${-(bh - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${bh - r}z` }));
      }));
      y = base + (p === panels.at(-1) ? 0 : 14);
    }
    let twoLines = false;
    data.forEach((_, i) => tick(i, band)?.forEach((line, j) => {
      if (!line) return;
      twoLines ||= j > 0;
      // Nhãn dài dưới cột cuối ("đang ghi") canh theo mép phải để không bị cắt.
      const edge = j > 0 && i === data.length - 1 && band < 56;
      parts.push(s('text', { x: edge ? width : LEFT + band * (i + 0.5), y: y + 18 + j * 15, class: `tick ${edge ? 'end' : 'mid'}` }, line));
    }));
    const height = y + (twoLines ? 40 : 26);
    const cursor = s('rect', { class: 'cursor', y: 0, height: y, width: band, x: -999 });
    const next = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' }, cursor, parts);
    if (svg) svg.replaceWith(next); else wrap.prepend(next);
    svg = next;
    geo = { band, cursor };
    if (at >= 0) select(at);
  }

  function speak(i) {
    wrap.setAttribute('aria-valuenow', String(i + 1));
    wrap.setAttribute('aria-valuetext', `${tipTitle(data[i])}: ${tipLines(data[i]).map(([, name, value]) => `${name} ${value}`).join(', ')}`);
  }
  speak(data.length - 1);
  function select(i) {
    at = Math.max(0, Math.min(data.length - 1, i));
    const x = LEFT + geo.band * at;
    geo.cursor.setAttribute('x', x);
    tip.show(x + geo.band / 2, 44, tipTitle(data[at]), tipLines(data[at]));
    speak(at);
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
  wrap.addEventListener('focus', () => { if (geo && at < 0 && wrap.matches(':focus-visible')) select(data.length - 1); });
  wrap.addEventListener('keydown', (e) => {
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at < 0 ? data.length - 1 : at - 1, ArrowDown: at < 0 ? data.length - 1 : at - 1, Home: 0, End: data.length - 1 }[e.key];
    if (to === undefined || !geo) return;
    e.preventDefault();
    select(to);
  });
  new ResizeObserver(([entry]) => {
    const w = Math.floor(entry.contentRect.width);
    if (w > 0 && w !== Number(svg?.getAttribute('width'))) requestAnimationFrame(() => draw(w));
  }).observe(wrap);
  return wrap;
}
