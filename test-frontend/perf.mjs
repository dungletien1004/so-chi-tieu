// Đo sổ lớn trên Chrome thật, có và không giảm tốc CPU 4×.
// Chạy: node test-frontend/perf.mjs <thư mục tạm> [commit cần đo, mặc định là mã hiện tại] [số giao dịch]
import { finish, NEW, publicOf, ready, sleep, startChrome, staticHost } from './chrome.mjs';

const commit = process.argv[3] && process.argv[3] !== '.' ? process.argv[3] : null;
const COUNT = Number(process.argv[4] ?? 50000);

/** Sổ bản 1 trải đều 8 năm tới hôm nay, ghi thẳng vào IndexedDB. */
export const seedV1 = (page, count) => page.run((n) => new Promise((ok, bad) => {
  const req = indexedDB.open('sochitieu', 1);
  req.onerror = () => bad(req.error);
  req.onupgradeneeded = () => {
    const [db, tr] = [req.result, req.transaction];
    for (const name of ['categories', 'transactions']) db.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
    for (const name of ['date', 'category_id']) tr.objectStore('transactions').createIndex(name, name);
    db.createObjectStore('budgets', { keyPath: 'category_id' }).put({ category_id: 1, monthly_limit: 3000000 });
    db.createObjectStore('meta', { keyPath: 'key' }).put({ key: 'seeded' });
    const cats = ['Ăn uống', 'Đi lại', 'Nhà ở', 'Hoá đơn', 'Mua sắm', 'Giải trí', 'Sức khoẻ', 'Giáo dục', 'Khác', 'Lương', 'Thưởng'];
    cats.forEach((name, i) => tr.objectStore('categories').put({ id: i + 1, name, type: i < 9 ? 'expense' : 'income', color: '#112233', icon: '🍜' }));
    const day = (i) => { const d = new Date(Date.now() - (n - i) / n * 8 * 365 * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    for (let i = 1; i <= n; i++) {
      const income = i % 40 === 0;
      tr.objectStore('transactions').put({ id: i, date: day(i), type: income ? 'income' : 'expense', amount: 1000 * (1 + (i * 7919) % 300), category_id: income ? 10 : 1 + (i * 31) % 9, note: `khoản số ${i % 700}`, created_at: new Date(Date.now() - (n - i) * 5e6).toISOString() });
    }
  };
  req.onsuccess = () => { req.result.close(); ok(); };
}), count);

/** Ghi lại thời điểm màn hình dựng xong (h1 có mặt, hết aria-busy), tính từ lúc bắt đầu mở trang. */
export const WATCH = `
  window.painted = [];
  document.addEventListener('DOMContentLoaded', () => {
    const view = document.getElementById('view');
    if (view) new MutationObserver(() => { if (view.querySelector('h1') && !view.hasAttribute('aria-busy')) window.painted.push(performance.now()); })
      .observe(view, { childList: true, attributes: true, attributeFilter: ['aria-busy'] });
  });`;

/** Từ lúc bấm Lưu ở ô nhập nhanh tới khi màn hình có khoản mới, rồi sửa khoản đó qua API và vẽ lại. */
export const edit = (page) => page.run(async () => {
  const { api } = await import('./js/api.js');
  const { changed } = await import('./js/store.js');
  const next = async (go) => { const n = window.painted.length; const t = performance.now(); await go(); while (window.painted.length === n) await new Promise((ok) => setTimeout(ok, 1)); return Math.round(window.painted.at(-1) - t); };
  const q = document.getElementById('quick');
  const add = await next(() => { q.value = `đo thử ${Math.random()} 35k`; q.dispatchEvent(new Event('input', { bubbles: true })); q.form.requestSubmit(); });
  await new Promise((ok) => setTimeout(ok, 300));
  const { items: [x] } = await api.transactions({ limit: 1 });
  let saved;
  const update = await next(async () => { const t = performance.now(); await api.updateTransaction(x.id, { ...x, amount: 777 }); saved = Math.round(performance.now() - t); changed(); });
  return { 'thêm + vẽ lại': add, 'sửa + vẽ lại': update, 'riêng lời gọi sửa': saved };
});
const calls = (page) => page.run(async () => {
  const { api } = await import('./js/api.js');
  const month = new Date().toISOString().slice(0, 7);
  const today = new Date().toISOString().slice(0, 10);
  const out = {};
  for (const [name, ...args] of [['wallets'], ['categories'], ['summary', month], ['trend', 12, month], ['budgets', month], ['budgetTotal', month], ['transactions', { limit: 6, from: `${month}-01` }], ['transactions', { limit: 500 }],
    ['transactions', { limit: 50, q: 'số 12' }], ['pendingTransactions'], ['trash'], ['runRecurring', today], ['checkImport', ['a']]]) {
    if (!api[name]) continue;
    const t = performance.now();
    await api[name](...args);
    out[`${name}${args[0]?.limit ? ` ${JSON.stringify(args[0])}` : ''}`] = Math.round((performance.now() - t) * 10) / 10;
  }
  const heavy = async (name, ...args) => {
    if (!api[name]) return undefined;
    const t = performance.now();
    const v = await api[name](...args);
    out[`nặng: ${name}`] = Math.round(performance.now() - t);
    return v;
  };
  const file = await heavy('backup');
  await heavy('importTransactions', Array.from({ length: 5000 }, (_, i) => ({ date: today, type: 'expense', amount: 5, category_id: 1, import_key: `đo-${i}` })));
  await heavy('restore', await file.text());
  out['bộ nhớ JS (MB)'] = Math.round(performance.memory.usedJSHeapSize / 1e6);
  return out;
});

export async function measure(open, root, count, rate) {
  const host = await staticHost(root);
  const blank = await open(`${host.url}manifest.webmanifest`);
  await seedV1(blank, count);
  await blank.close();
  const page = await open('about:blank', { before: WATCH });
  await page.call('Emulation.setCPUThrottlingRate', { rate });
  const result = {};
  const visit = async (hash = '') => {
    await page.goto(host.url + hash);
    await ready(page);
    const ms = await page.run(() => Math.round(window.painted[0]));
    await sleep(700 * rate);
    return ms;
  };
  result['nâng cấp + mở lần đầu'] = await visit();
  const median = async (fn, n = 3) => { const list = []; for (let i = 0; i < n; i++) list.push(await fn()); return list.sort((a, b) => a - b)[n >> 1]; };
  const reopen = (hash) => median(async () => { await page.goto('about:blank'); return visit(hash); });
  result['mở Tổng quan'] = await reopen('');
  result['trên Tổng quan'] = await edit(page);
  result['mở Giao dịch'] = await reopen('#/giao-dich');
  result['trên Giao dịch'] = await edit(page);
  result['từng lời gọi'] = await calls(page);
  if (page.errors.length) result.errors = page.errors;
  await page.close();
  return result;
}

if (process.argv[1]?.endsWith('perf.mjs')) {
  try {
    const open = await startChrome();
    const root = commit ? publicOf(commit) : NEW;
    for (const rate of [1, 4]) console.log(`CPU ${rate}×, ${COUNT} giao dịch (ms):`, JSON.stringify(await measure(open, root, COUNT, rate), null, 1));
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await finish(); }
}
