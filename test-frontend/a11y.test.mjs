// Phần khả năng truy cập kiểm được mà không cần trình duyệt: tương phản của bảng màu thật trong app.css và vài luật trong mã nguồn.
// Phần cần Chrome thật nằm ở a11y-browser.mjs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PUBLIC } from './shell.mjs';

const css = readFileSync(`${PUBLIC}css/app.css`, 'utf8');
const vars = (block) => Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
const light = vars(/:root \{([\s\S]*?)\n\}/.exec(css)[1]);
const themes = { sáng: light, tối: { ...light, ...vars(/:root\[data-theme='dark'\] \{([\s\S]*?)\n\}/.exec(css)[1]) } };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [chữ hoặc hình, các nền nó thật sự nằm trên, mức tối thiểu]
const PAIRS = [
  ['--ink', ['--desk', '--paper', '--grid', '--hl', '--accent-soft', '--bad-soft'], 4.5],
  ['--muted', ['--desk', '--paper', '--grid', '--accent-soft'], 4.5],
  ['--accent', ['--desk', '--paper', '--accent-soft'], 4.5],
  ['--accent-ink', ['--accent'], 4.5],
  ['--income-text', ['--desk', '--paper', '--grid'], 4.5],
  ['--bad', ['--desk', '--paper', '--bad-soft'], 4.5],
  ['--bad-ink', ['--bad'], 4.5],
  ['--warn-text', ['--desk', '--paper'], 4.5],
  ['--day-low', ['--day1', '--day2'], 4.5],
  ['--day-high', ['--day3', '--day4'], 4.5],
  ['--control', ['--desk', '--paper'], 3],
  ['--focus', ['--desk', '--paper', '--accent-soft'], 3],
  ['--expense', ['--paper', '--grid'], 3],
  ['--income', ['--paper'], 3],
  ['--warn', ['--paper', '--grid'], 3],
];
for (const [name, v] of Object.entries(themes)) {
  test(`tương phản bảng màu, chế độ ${name}`, () => {
    for (const [fg, backs, need] of PAIRS) for (const bg of backs) assert.ok(ratio(v[fg], v[bg]) >= need, `${fg} ${v[fg]} trên ${bg} ${v[bg]}: ${ratio(v[fg], v[bg]).toFixed(2)} < ${need}`);
  });
}

test('mã nguồn: giảm chuyển động gồm cả nền hộp thoại, không chặn phóng to, không tabindex dương, nút biểu tượng luôn có tên', () => {
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after, ::backdrop/);
  const html = readFileSync(`${PUBLIC}index.html`, 'utf8');
  assert.doesNotMatch(html, /user-scalable|maximum-scale/);
  assert.match(html, /id="toasts"[^>]*aria-atomic="false"/);
  for (const f of readdirSync(`${PUBLIC}js`, { recursive: true }).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(`${PUBLIC}js/${f}`, 'utf8');
    assert.doesNotMatch(src, /tabindex: '[1-9]/, f);
    assert.doesNotMatch(src, /iconButton\('\w+', (''|null|undefined)/, f);
  }
});
