import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { createLocalApi } from '../public/js/api-local.js';
import { ticks } from '../public/js/charts-scale.js';
import * as format from '../public/js/format.js';
import { t } from '../public/js/i18n.js';
import en from '../public/js/en.js';
import { settings } from '../public/js/settings.js';
import { memStore } from './memstore.mjs';
import { PUBLIC, stamp } from './shell.mjs';
import { sourceStrings } from './strings.mjs';

afterEach(() => { settings.lang = 'vi'; settings.currency = 'VND'; });
const nbsp = (s) => s.replace(/\u00a0/g, ' ');

test('đọc số tiền kiểu Việt', () => {
  const cases = { '50.000': 50000, '50k': 50000, '1,5tr': 1500000, '1,5 triệu': 1500000, '2 tỷ': 2e9, '1.500.000 ₫': 1500000, '1,500,000': 1500000, '50,000': 50000, 0: 0, '50.000đ': 50000,
    '': null, abc: null, '1,5': null, '50.000,00': null, '-5': null };
  for (const [text, want] of Object.entries(cases)) assert.equal(format.parseMoney(text), want, text);
});

test('đọc và viết số tiền kiểu Anh', () => {
  settings.lang = 'en';
  for (const [text, want] of Object.entries({ '50,000': 50000, '50k': 50000, '1.5m': 1500000, '2b': 2e9, 1.5: null, '1,500,000': 1500000 })) assert.equal(format.parseMoney(text), want, text);
  settings.currency = 'USD';
  assert.equal(format.money(1500), '$1,500');
  assert.equal(format.compact(1500000), '1.5M');
  assert.equal(t('{count} khoản', { count: 1, n: 1 }), '1 entry');
  assert.equal(t('{count} khoản', { count: 2, n: 2 }), '2 entries');
});

test('viết số tiền và ngày kiểu Việt', () => {
  assert.equal(nbsp(format.money(-1234567)), '−1.234.567 ₫');
  assert.equal(nbsp(format.compact(1500000)), '1,5 tr');
  assert.equal(format.spell(1550000), '1 triệu 550 nghìn đồng');
  assert.equal(format.dateText('2026-03-05'), '05/03/2026');
  assert.equal(format.addMonths('2026-01', -1), '2025-12');
  assert.deepEqual(format.monthRange('2024-02'), { from: '2024-02-01', to: '2024-02-29' });
});

test('mốc trục phủ hết giá trị lớn nhất', () => {
  for (const max of [1, 3, 7, 99, 100, 15.5e6, 2.4e9]) {
    const m = ticks(max, 4);
    assert.ok(m.at(-1) >= max && m.length <= 6 && m[0] === 0, `${max}: ${m}`);
  }
});

test('danh mục mặc định theo ngôn ngữ lúc khởi tạo, chỉ tạo một lần', async () => {
  settings.lang = 'en';
  const api = createLocalApi(memStore());
  await api.init();
  const cats = await api.categories();
  assert.ok(cats.some((c) => c.name === 'Salary'));
  settings.lang = 'vi';
  for (const c of cats) await api.deleteCategory(c.id);
  await api.init();
  assert.deepEqual(await api.categories(), []);
});

test('dữ liệu mẫu: không có ngày tương lai, xoá mẫu thì giữ khoản tự ghi và khoản đã sửa', async () => {
  for (const currency of ['VND', 'USD', 'KRW']) {
    settings.currency = currency;
    const api = createLocalApi(memStore());
    await api.init();
    assert.equal(await api.hasSample(), false);
    await api.addSample();
    assert.equal(await api.hasSample(), true);
    const all = await api.transactions({ limit: 500 });
    assert.ok(all.total > 50 && all.items.every((x) => x.date <= format.today() && Number.isInteger(x.amount) && x.amount > 0));
    await assert.rejects(api.addSample(), { code: 'CONFLICT' });
    const { id, created_at, ...edited } = all.items[0];
    await api.updateTransaction(id, { ...edited, note: 'đã sửa' });
    const mine = await api.createTransaction({ ...edited, note: 'tự ghi' });
    await api.setBudget((await api.budgets())[0].category_id, { monthly_limit: 777 });
    await api.removeSample();
    assert.deepEqual((await api.transactions({})).items.map((x) => x.id).sort((a, b) => a - b), [id, mine.id].sort((a, b) => a - b));
    assert.deepEqual((await api.budgets()).map((b) => b.monthly_limit), [777]);
    assert.equal(await api.hasSample(), false);
  }
});

test('xoá sạch rồi có lại danh mục mặc định', async () => {
  const api = createLocalApi(memStore());
  await api.init();
  await api.addSample();
  await api.wipe();
  assert.equal((await api.transactions({})).total, 0);
  assert.equal((await api.categories()).length, 13);
  assert.equal(await api.hasSample(), false);
});

test('mọi chuỗi giao diện đều có bản tiếng Anh, giữ đủ tham số', () => {
  const vars = (s) => [...new Set(s.match(/\{\w+\}/g))].sort().join();
  for (const key of sourceStrings()) {
    assert.ok(Object.hasOwn(en, key), `en.js thiếu: ${key}`);
    for (const form of en[key].split('|')) assert.equal(vars(form), vars(key), key);
  }
});

test('không có URL tuyệt đối hay địa chỉ mạng trong public/', () => {
  for (const f of readdirSync(PUBLIC, { recursive: true })) {
    if (!/\.(html|css|js|webmanifest)$/.test(f)) continue;
    const src = readFileSync(PUBLIC + f, 'utf8').replaceAll('http://www.w3.org/2000/svg', '').replaceAll('http://127.0.0.1:5173', '')
      .replace(/<!-- dat-link:[\s\S]*?<!-- \/dat-link -->/g, ''); // địa chỉ thật của dự án, do tools/dat-link.mjs điền
    assert.doesNotMatch(src, /https?:\/\//, f);
    assert.doesNotMatch(src, /(href|src)="\/|url\(\/|fetch\('\/|from '\/|"(src|start_url|scope|url)": "\//, f);
    assert.doesNotMatch(src, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/, f);
  }
});

test('sw.js khớp nội dung public/ (nếu lỗi: node test-frontend/stamp-sw.mjs)', () => {
  const src = readFileSync(PUBLIC + 'sw.js', 'utf8').replaceAll('\r\n', '\n');
  assert.equal(src, stamp(src));
});
