// Kiểm tra trên Chrome thật những thứ kho giả lập không mô phỏng được: nâng cấp IndexedDB, service worker, giao diện.
// Không nằm trong `npm test` vì cần Chrome và lịch sử git. Chạy: node test-frontend/browser.mjs [thư mục tạm]
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appServer, finish, NEW, publicOf, ready, sleep, startChrome, staticHost, until, work } from './chrome.mjs';
import { V2 } from './browser-v2.mjs';
import { edit, WATCH } from './perf.mjs';

// Bản cuối cùng dùng từng phiên bản IndexedDB cũ.
const OLD_COMMITS = { v1: '3dd1950', v2: '88e75a3', v3: '5757804' };

/* ---------- Việc làm trong trang ---------- */
const api = (page, name, ...args) => page.run(async (n, list) => {
  const { api: live } = await import('./js/api.js');
  const v = await live[n](...list);
  return v instanceof Blob ? JSON.parse(await v.text()) : v;
}, name, args);
/** Đọc thẳng IndexedDB, không qua mã của ứng dụng. */
const rawDump = (page) => page.run(() => new Promise((ok, bad) => {
  const req = indexedDB.open('sochitieu');
  req.onerror = () => bad(req.error);
  req.onsuccess = async () => {
    const db = req.result;
    const out = { version: db.version };
    const tr = db.transaction([...db.objectStoreNames]);
    for (const n of db.objectStoreNames) out[n] = await new Promise((done) => { tr.objectStore(n).getAll().onsuccess = (e) => done(e.target.result); });
    db.close();
    ok(out);
  };
}));
const addQuick = async (page, text) => {
  const before = (await api(page, 'transactions', { limit: 1 })).total;
  await page.goto((await page.run(() => location.origin + location.pathname)) + '#/giao-dich');
  await ready(page);
  await page.wait('ô nhập nhanh', () => !!document.getElementById('quick')?.getClientRects().length);
  await page.run((v) => { const q = document.getElementById('quick'); q.value = v; q.dispatchEvent(new Event('input', { bubbles: true })); q.form.requestSubmit(); }, text);
  await until('khoản được lưu', async () => (await api(page, 'transactions', { limit: 1 })).total === before + 1);
};
const pick = (list, keys) => list.map((x) => Object.fromEntries(keys.map((k) => [k, x[k]])));
/** meta trừ mã phiên bản của bộ đệm. */
const noRev = (list) => list.filter((x) => x.key !== 'rev');
const noTime = ({ exported_at: _, ...x }) => x;

/** Bấm qua giao diện: thêm bằng ô nhập nhanh, sửa bằng form, xoá rồi hoàn tác, xoá hẳn vào thùng rác. */
async function exerciseUi(page) {
  await addQuick(page, 'bún chả 55k');
  const [made] = (await api(page, 'transactions', { limit: 1, q: 'bún chả' })).items;
  assert.deepEqual([made.amount, made.type, made.pending], [55000, 'expense', false]);
  await page.click(`#tx-${made.id}`);
  await page.wait('form sửa', () => !!document.querySelector('dialog[open] form'));
  await page.run(() => {
    const input = document.querySelector('dialog[open] input[inputmode]');
    input.value = '61000';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.wait('nút Lưu ghi rõ số tiền', () => document.querySelector('dialog[open] .save').textContent.includes('61.000'));
  await page.click('dialog[open] .save');
  await until('đã sửa', async () => (await api(page, 'transactions', { q: 'bún chả' })).items[0]?.amount === 61000);
  const edited = (await api(page, 'transactions', { q: 'bún chả' })).items[0];
  assert.deepEqual([edited.id, edited.wallet_id, edited.uid], [made.id, made.wallet_id, made.uid]);
  await page.wait('hết hộp thoại', () => !document.querySelector('dialog[open]'));
  const remove = async () => {
    await page.click(`#del-${made.id}`);
    await until('đã xoá', async () => !(await api(page, 'transactions', { q: 'bún chả' })).total);
    assert.equal(await page.run(() => !!document.querySelector('dialog[open]')), false, 'có thùng rác thì không hỏi lại');
  };
  await remove();
  await page.click('#toasts button', 'Hoàn tác');
  await until('đã hoàn tác', async () => (await api(page, 'transactions', { q: 'bún chả' })).total === 1);
  const back = (await api(page, 'transactions', { q: 'bún chả' })).items[0];
  assert.deepEqual([back.id, back.uid, back.amount, back.created_at], [edited.id, edited.uid, 61000, edited.created_at]);
  await page.wait('dòng trở lại', (id) => !!document.getElementById(`tx-${id}`), made.id);
  await remove();
  const trash = await api(page, 'trash');
  assert.equal(trash.items[0].id, made.id);
  await page.wait('dòng biến mất', (id) => !document.getElementById(`tx-${id}`), made.id);
}

/** Khôi phục bằng đúng các bước của người dùng: chọn file, xem trước, đồng ý, thay. */
async function restoreByUi(page, data, name) {
  const file = join(work, name);
  writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  await page.goto((await page.run(() => location.origin + location.pathname)) + '#/du-lieu');
  await page.wait('màn hình Dữ liệu', () => !!document.querySelector('input[type=file][accept*=json]'));
  const { root } = await page.call('DOM.getDocument');
  const { nodeId } = await page.call('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file][accept*=json]' });
  await page.call('DOM.setFileInputFiles', { nodeId, files: [file] });
  // Chọn file xong là hộp xem trước tự mở.
  await page.wait('hộp xác nhận', () => !!document.querySelector('dialog[open] input[type=checkbox]'));
  const preview = await page.run(() => document.querySelector('dialog[open]').innerText);
  await page.click('dialog[open] input[type=checkbox]');
  await page.click('dialog[open] button', 'Thay bằng file này');
  await page.wait('khôi phục xong', () => !document.querySelector('dialog[open]'));
  return preview;
}

/* ---------- Các bước ---------- */
const steps = [];
const step = (name, fn) => steps.push([name, fn]);
let open;
let old;
let old2;
let old3;
let main; // trang ở chế độ trình duyệt, dùng xuyên suốt
let server; // trang ở chế độ máy chủ

async function seedV1(page) {
  await ready(page);
  await addQuick(page, 'cà phê 35k');
  await addQuick(page, 'hôm qua grab 52k');
  await api(page, 'createTransaction', { date: '2024-02-29', type: 'income', amount: 1e12, category_id: 10, note: '=1 "x"\n🍜' });
  await api(page, 'createTransaction', { date: '2025-01-31', type: 'expense', amount: 7, category_id: 3, note: '' });
  await api(page, 'deleteTransaction', 4); // mã 4 không được cấp lại sau nâng cấp
  await api(page, 'createCategory', { name: 'Thú cưng', type: 'expense', color: '#123456', icon: '🐶' });
  await api(page, 'setBudget', 1, { monthly_limit: 3000000 });
  const dump = await rawDump(page);
  assert.deepEqual([dump.version, dump.transactions.length, dump.categories.length, 'wallets' in dump], [1, 3, 14, false]);
  return dump;
}
async function seedV2(page) {
  await ready(page);
  await api(page, 'createWallet', { name: 'Ngân hàng', type: 'bank', icon: '🏦', color: '#0ea5e9', initial_balance: -70 });
  const spend = { date: '2026-01-31', type: 'expense', amount: 7, category_id: 1, note: '🍜' };
  await api(page, 'createTransaction', spend);
  await api(page, 'createTransaction', { ...spend, type: 'transfer', category_id: null, wallet_id: 1, to_wallet_id: 2 });
  await api(page, 'createTransaction', { ...spend, type: 'adjustment', category_id: null, amount: -5 });
  await api(page, 'createTransaction', spend);
  await api(page, 'deleteTransaction', 4);
  await api(page, 'createRecurring', { ...spend, freq: 'yearly', interval: 1, start_date: '2024-02-29', max_count: 1, mode: 'confirm' });
  await api(page, 'runRecurring', '2024-02-29');
  await api(page, 'setBudgetTotal', { monthly_limit: 77 });
}
function assertUpgraded(before, after) {
  assert.equal(after.version, 5);
  for (const key of ['categories', 'transactions', 'budgets']) {
    assert.equal(after[key].length, before[key].length);
    assert.deepEqual(after[key].map((x, i) => pick([x], Object.keys(before[key][i]))[0]), before[key], key);
  }
  assert.deepEqual(after.wallets.map((w) => [w.id, w.name, w.initial_balance]), [[1, 'Tiền mặt', 0]]);
  assert.ok(after.transactions.every((x) => x.wallet_id === 1 && x.uid && x.deleted_at === null && x.pending === false && x.import_key === null));
}

step('sổ do bản 1 thật tạo ra được nâng cấp khi người dùng bấm "Cập nhật"', async () => {
  const host = await staticHost(old);
  main = await open(host.url, { lang: 'en-US' }); // máy tiếng Anh nhưng đã dùng sổ tiếng Việt từ bản cũ: cập nhật không được đổi ngôn ngữ
  const before = await seedV1(main);
  await main.wait('service worker bản 1', () => navigator.serviceWorker.controller || (navigator.serviceWorker.ready.then(() => location.reload()), false));
  await ready(main);
  host.root = NEW;
  await main.run(async () => { await (await navigator.serviceWorker.ready).update(); });
  await main.click('#toasts button', 'Cập nhật');
  await main.wait('bản mới', async () => typeof (await import('./js/api.js')).api?.checkImport === 'function');
  await ready(main);
  const after = await rawDump(main);
  assertUpgraded(before, after);
  assert.equal(await main.run(() => document.documentElement.lang), 'vi');
  assert.deepEqual(noTime(await api(main, 'beforeUpgrade')), { version: 1, categories: before.categories, transactions: before.transactions, budgets: before.budgets });
  const sum = before.transactions.reduce((a, x) => a + (x.type === 'income' ? x.amount : -x.amount), 0);
  assert.equal((await api(main, 'wallets'))[0].balance, sum);
  await main.goto(`${host.url}#/giao-dich?all=1`);
  await ready(main);
  assert.equal(await main.run(() => document.querySelectorAll('.tx').length), 3);
  assert.equal((await api(main, 'createTransaction', { date: '2025-01-31', type: 'expense', amount: 7, category_id: 3 })).id, 5);
});

step('chế độ trình duyệt: thêm, sửa, xoá qua giao diện', () => exerciseUi(main));

step('khoản định kỳ đến hạn được sinh khi mở ứng dụng; danh mục ẩn không có trong lưới chọn', async () => {
  await api(main, 'createRecurring', { type: 'expense', amount: 9, category_id: 1, note: 'mỗi ngày', freq: 'daily', interval: 1, start_date: '2023-01-01', max_count: 1000, mode: 'auto' });
  await api(main, 'createRecurring', { type: 'expense', amount: 9, category_id: 1, note: 'chờ', freq: 'yearly', interval: 1, start_date: '2024-02-29', mode: 'confirm' });
  const cat = (await api(main, 'categories')).find((c) => c.name === 'Giải trí');
  await api(main, 'updateCategory', cat.id, { ...cat, hidden: true });
  await main.call('Page.reload');
  await sleep(300);
  await ready(main);
  assert.equal((await api(main, 'transactions', { q: 'mỗi ngày' })).total, 1000);
  assert.ok((await api(main, 'pendingTransactions')).length >= 1);
  await main.click('#add-tx');
  await main.wait('form', () => !!document.querySelector('dialog[open] .cat-grid'));
  await main.click('dialog[open] .cat-more'); // lưới chỉ hiện các danh mục hay dùng, phải mở hết mới kiểm được
  const names = await main.run(() => [...document.querySelectorAll('dialog[open] .cat-name')].map((e) => e.textContent));
  assert.ok(names.includes('Ăn uống') && !names.includes('Giải trí'), names.join());
  await main.run(() => document.querySelector('dialog[open]').close());
});

step('chuyển khoản và điều chỉnh số dư hiện trong danh sách, bấm vào sửa được và xoá được; mọi màn hình mở được', async () => {
  await api(main, 'createWallet', { name: 'Ngân hàng', type: 'bank', icon: '🏦', color: '#0ea5e9', initial_balance: 500 });
  const move = await api(main, 'createTransaction', { date: '2099-01-01', type: 'transfer', amount: 40, wallet_id: 1, to_wallet_id: 2 });
  await api(main, 'createTransaction', { date: '2099-01-01', type: 'adjustment', amount: -5, wallet_id: 2 });
  for (const route of ['tong-quan', 'ngan-sach', 'vi', 'dinh-ky', 'thung-rac', 'danh-muc', 'du-lieu', 'cai-dat', 'them', 'giao-dich?all=1']) {
    await main.run((r) => { location.hash = `#/${r}`; }, route);
    await sleep(200);
    await ready(main);
    assert.ok(!(await main.text()).includes('gặp lỗi'), route);
    if (route === 'du-lieu') assert.equal(await main.run(() => !!document.getElementById('d-before')), true, 'sổ nâng cấp từ bản 1 có nút tải bản cũ');
  }
  const text = await main.text();
  assert.ok(text.includes('Chuyển khoản') && text.includes('Điều chỉnh số dư'));
  await main.click(`#tx-${move.id}`);
  await main.wait('form chuyển khoản', () => document.querySelector('dialog[open] h2')?.textContent === 'Sửa chuyển khoản');
  assert.deepEqual(await main.run(() => [...document.querySelectorAll('.wallet-pair select')].map((s) => s.selectedOptions[0].textContent)), ['💵 Tiền mặt', '🏦 Ngân hàng']);
  await main.click('dialog[open] button', 'Xoá');
  await until('vào thùng rác', async () => (await api(main, 'trash')).items[0].id === move.id);
  await main.click('#toasts button', 'Hoàn tác');
  await until('khôi phục', async () => (await api(main, 'transactions', { type: 'transfer' })).items[0]?.id === move.id);
});

step('sổ mẫu tách hẳn sổ thật: ghi thử không chạm IndexedDB, quay về thì sổ thật còn nguyên và tự sinh khoản định kỳ của nó', async () => {
  const page = await open((await staticHost(NEW)).url);
  await ready(page);
  assert.equal(await page.run(() => document.body.dataset.screen), 'welcome');
  const before = await rawDump(page);
  await page.click('.welcome-more .wide');
  await page.wait('sổ mẫu', () => !document.getElementById('sample-strip').hidden && !!document.querySelector('.ledger') && document.body.dataset.screen === 'tong-quan');
  await addQuick(page, 'thử 9k');
  for (const route of ['ngan-sach', 'danh-muc', 'du-lieu', 'giao-dich?all=1']) {
    await page.run((r) => { location.hash = `#/${r}`; }, route);
    await sleep(200);
    await ready(page);
    assert.ok(!(await page.text()).includes('gặp lỗi'), route);
  }
  assert.deepEqual(await rawDump(page), before);
  await page.click('#sample-close');
  await page.wait('sổ của mình', () => document.body.dataset.screen === 'welcome');
  assert.equal(await page.run(async () => (await import('./js/api.js')).api.mode), 'local');
  assert.deepEqual(await rawDump(page), before);
  // Quy tắc của sổ thật đến hạn trong lúc đang xem sổ mẫu: quay về là được sinh, và chỉ sinh trong sổ thật.
  await api(page, 'createRecurring', { type: 'expense', amount: 9, category_id: 1, note: 'của tôi', freq: 'daily', interval: 1, start_date: await page.run(async () => (await import('./js/format.js')).today()), max_count: 1, mode: 'auto' });
  await page.click('.welcome-more .wide');
  await page.wait('sổ mẫu lần hai', () => document.body.dataset.screen === 'tong-quan' && !document.getElementById('sample-strip').hidden);
  assert.equal((await api(page, 'transactions', { q: 'của tôi' })).total, 0);
  await page.click('#sample-close');
  await page.wait('khoản định kỳ của sổ thật', () => document.getElementById('sample-strip').hidden && document.querySelector('.tx-title')?.textContent === 'của tôi');
  assert.deepEqual(page.errors, []);
  await page.close();
});

step('chế độ máy chủ: thêm, sửa, xoá qua giao diện', async () => {
  server = await open(await appServer('server.db'));
  await ready(server);
  assert.equal(await server.run(async () => (await import('./js/api.js')).api.mode), 'server');
  await exerciseUi(server);
});

for (const [mode, start] of [['trình duyệt', async () => (await staticHost(NEW)).url], ['máy chủ', () => appServer('v2ui.db')]]) {
  let page;
  for (const [name, fn] of V2) {
    step(`${mode}: ${name}`, async () => {
      page ??= await open(await start());
      await ready(page);
      try { await fn(page, api); } catch (e) {
        e.message += `\n--- màn hình ---\n${(await page.text().catch(() => '')).slice(0, 1500)}\n${page.errors.join('\n')}`;
        throw e;
      }
      assert.deepEqual(page.errors, []);
      if (fn === V2.at(-1)[1]) await page.close();
    });
  }
}

step('sao lưu trình duyệt → máy chủ → trình duyệt giữ nguyên từng trường', async () => {
  const fromLocal = await api(main, 'backup');
  assert.ok(fromLocal.transactions.length > 1000 && fromLocal.recurring.length === 2 && fromLocal.transactions.some((x) => x.deleted_at) && fromLocal.transactions.some((x) => x.pending));
  const balances = (await api(main, 'wallets')).map((w) => w.balance);
  const preview = await restoreByUi(server, fromLocal, 'tu-trinh-duyet.json');
  assert.ok(preview.includes((await api(main, 'transactions')).total.toLocaleString('vi-VN')), preview);
  assert.deepEqual(noTime(await api(server, 'backup')), noTime(fromLocal));
  assert.deepEqual((await api(server, 'wallets')).map((w) => w.balance), balances);

  await addQuick(server, 'trà đá 5k');
  await api(server, 'setBudgetTotal', { monthly_limit: 77 });
  const fromServer = await api(server, 'backup');
  await restoreByUi(main, fromServer, 'tu-may-chu.json');
  assert.deepEqual(noTime(await api(main, 'backup')), noTime(fromServer));
  assert.deepEqual((await api(main, 'wallets')).map((w) => w.balance), (await api(server, 'wallets')).map((w) => w.balance));
  const old1 = noTime(await api(main, 'beforeUpgrade'));
  await restoreByUi(server, { ...old1, exported_at: '2025-01-01T00:00:00Z' }, 'ban-1.json');
  await restoreByUi(main, { ...old1, exported_at: '2025-01-01T00:00:00Z' }, 'ban-1.json');
  for (const p of [server, main]) assert.deepEqual([(await api(p, 'transactions')).total, (await api(p, 'wallets')).length], [3, 1]);
});

step('IndexedDB thật và server thật cho cùng kết quả qua một chuỗi thao tác', async () => {
  // DB riêng: mã đã cấp của sổ trước vẫn được nhớ, nên dùng chung thì hai bên lệch mã.
  const page = await open(await appServer('so-khop.db'));
  await ready(page);
  const count = await page.run(async () => {
    const { createLocalApi } = await import('./js/api-local.js');
    const { httpApi } = await import('./js/api-http.js');
    const { openStore } = await import('./js/idb.js');
    const local = createLocalApi(openStore('so-khop'));
    await local.init();
    const clean = (v) => JSON.stringify(v ?? null, (k, x) => (['message', 'uid', 'created_at', 'updated_at', 'deleted_at', 'exported_at'].includes(k) && x !== null ? '*' : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
    const one = async (a, name, args) => {
      try { const v = await a[name](...args); return clean(v instanceof Blob ? await v.text().then((s) => (s[0] === '{' ? JSON.parse(s) : s)) : v); } catch (e) { if (!e.code) throw e; return clean({ code: e.code, status: e.status, fields: e.fields && Object.keys(e.fields) }); }
    };
    const base = JSON.stringify({ version: 1, categories: [{ id: 1, name: 'Ăn', type: 'expense', color: '#112233', icon: '🍜' }, { id: 2, name: 'Xe', type: 'expense', color: '#112233', icon: '🛵' }, { id: 3, name: 'Lương', type: 'income', color: '#112233', icon: '💰' }], transactions: [], budgets: [] });
    const w = (name) => ({ name, type: 'bank', icon: '🏦', color: '#0ea5e9' });
    const tx = (x) => ({ date: '2024-02-29', type: 'expense', amount: 10, category_id: 1, note: 'Phở', ...x });
    const rule = (x) => ({ type: 'expense', amount: 5, category_id: 1, note: '', freq: 'monthly', interval: 1, start_date: '2024-01-31', mode: 'confirm', ...x });
    const ops = [['restore', base], ['createWallet', w('B')], ['createWallet', w('B')], ['createWallet', w('C')], ['orderWallets', [3, 1, 2]], ['createTransaction', tx()], ['createTransaction', tx({ type: 'transfer', category_id: null, wallet_id: 1, to_wallet_id: 2 })],
      ['createTransaction', tx({ type: 'adjustment', category_id: null, amount: -3, wallet_id: 2 })], ['createTransaction', tx({ type: 'income', category_id: 3, date: '2024-03-01' })], ['createTransaction', {}], ['updateTransaction', 1, tx({ amount: 11 })],
      ['deleteTransaction', 2], ['deleteTransaction', 2], ['trash'], ['deleteWallet', 2], ['restoreTransaction', 2], ['bulkTransactions', { ids: [1, 4], action: 'delete' }], ['bulkTransactions', { ids: [1, 3], action: 'delete' }], ['bulkTransactions', { ids: [2, 3], action: 'delete' }],
      ['deleteWallet', 2], ['purgeTransaction', 1], ['purgeTransaction', 1], ['createRecurring', rule()], ['createRecurring', rule({ mode: 'auto', freq: 'daily', category_id: 2 })], ['runRecurring', '2027-12-31'], ['runRecurring', '2027-12-31'], ['runRecurring', '2027-12-31'],
      ['pendingTransactions'], ['mergeCategory', 2, 1], ['deleteCategory', 1], ['deleteRecurring', 1], ['deleteRecurring', 2], ['pendingTransactions'], ['setBudget', 1, { monthly_limit: 9 }], ['setBudgetTotal', { monthly_limit: 5 }], ['budgets', '2024-02'], ['budgetTotal', '2024-02'],
      ['deleteBudgetTotal'], ['deleteBudgetTotal'], ['orderCategories', 'expense', [1]], ['summary', '2024-02'], ['trend', 5, '2024-05', undefined, 1], ['transactions', { from: '2024-02-01', to: '2024-03-01', q: 'PHỞ' }], ['transactions', { wallet_id: 1 }], ['exportCsv', '2024-02-01', '2024-03-10'],
      ['importCsv', 'date,type,category,amount,note,wallet,to_wallet\n2024-01-01,transfer,,5,,Mới,Tiền mặt\n2024-01-01,expense,Lạ,5,,,\n2024-01-01,expense,,5,,,'], ['upcoming', '2024-01-01', '2024-12-31'], ['emptyTrash'], ['trash'], ['wallets'], ['categories'], ['recurring'], ['importTransactions', [tx({ import_key: 'k1' }), tx({ import_key: 'k2' }), tx({ import_key: 'k1' })]], ['importTransactions', [tx({ import_key: 'k1' }), {}]], ['transactions', { limit: 2 }], ['checkImport', ['k2', 'k3', ' k1 ']],
      ['restore', '{"version":2}']];
    for (const [name, ...args] of ops) {
      for (const [n, a] of [[name, args], ['backup', []]]) {
        const [x, y] = [await one(local, n, a), await one(httpApi, n, a)];
        if (x !== y) throw new Error(`${name} ${JSON.stringify(args).slice(0, 80)} (${n})\ntrình duyệt: ${x.slice(0, 600)}\nserver:      ${y.slice(0, 600)}`);
      }
    }
    return ops.length;
  });
  assert.ok(count > 50);
  assert.deepEqual(page.errors, []);
});

step('nâng cấp hỏng giữa chừng: báo rõ, sổ bản 1 còn nguyên, tải được dữ liệu cũ, thử lại thì xong', async () => {
  const host = await staticHost(old);
  let page = await open(host.url);
  const before = await seedV1(page);
  await page.run(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  await page.close();
  host.root = NEW;
  page = await open(host.url, { before: 'let n = 0; const real = crypto.randomUUID.bind(crypto); crypto.randomUUID = () => { if (++n > 9) throw new Error("hỏng có chủ ý"); return real(); };' });
  await page.wait('thông báo', () => document.getElementById('view').innerText.includes('Chưa nâng cấp được sổ'));
  const text = await page.text();
  assert.ok(text.includes('Dữ liệu cũ vẫn còn nguyên') && !text.includes('biết tiền đi đâu'), text);
  assert.deepEqual(await rawDump(page), before);
  const rescued = await page.run(async () => {
    const { openStore } = await import('./js/idb.js');
    const e = await openStore().tx('readonly', () => {}).catch((x) => x);
    return JSON.parse(await (await e.rescue()).text());
  });
  assert.deepEqual(noTime(rescued), { version: 1, categories: before.categories, transactions: before.transactions, budgets: before.budgets });
  await page.call('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: work });
  await page.click('button', 'Tải dữ liệu cũ về máy');
  const file = await until('file tải về', () => { const d = new Date(); const p = join(work, `sochitieu-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`); return existsSync(p) && p; });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).transactions, before.transactions);
  assert.ok(page.errors.some((e) => e.includes('hỏng có chủ ý')));
  page.errors.length = 0;
  await page.run(() => { delete crypto.randomUUID; });
  await page.click('button', 'Thử lại');
  await ready(page);
  assertUpgraded(before, await rawDump(page));
});

step('sổ bản 2 lên bản mới: hỏng thì còn nguyên và tải được file bản 2, thử lại thì xong; rồi nhập sao kê', async () => {
  const host = await staticHost(old2);
  let page = await open(host.url);
  await seedV2(page);
  const before = await rawDump(page);
  assert.deepEqual([before.version, before.transactions.length, 'import_key' in before.transactions[0]], [2, 5, false]);
  const backup = noTime(await api(page, 'backup'));
  const wallets = await api(page, 'wallets');
  await page.run(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  await page.close();
  host.root = NEW;
  page = await open(host.url, { before: 'window.realPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (x) { if (this.name === "transactions" && x.id === 4) throw new Error("hỏng có chủ ý"); return realPut.call(this, x); };' });
  await page.wait('thông báo', () => document.getElementById('view').innerText.includes('Chưa nâng cấp được sổ'));
  assert.deepEqual(await rawDump(page), before);
  const rescued = await page.run(async () => {
    const { openStore } = await import('./js/idb.js');
    const e = await openStore().tx('readonly', () => {}).catch((x) => x);
    return JSON.parse(await (await e.rescue()).text());
  });
  const withKey = { ...backup, transactions: backup.transactions.map((x) => ({ ...x, import_key: null })), import_keys: [] };
  assert.deepEqual(noTime(rescued), withKey);
  page.errors.length = 0;
  await page.run(() => { IDBObjectStore.prototype.put = window.realPut; });
  await page.click('button', 'Thử lại');
  await ready(page);
  const after = await rawDump(page);
  assert.equal(after.version, 5);
  for (const key of ['wallets', 'categories', 'recurring', 'budgets', 'old']) assert.deepEqual(after[key], before[key], key);
  assert.deepEqual(noRev(after.meta), before.meta);
  assert.deepEqual(after.transactions, before.transactions.map((x) => ({ ...x, import_key: null })));
  assert.deepEqual(noTime(await api(page, 'backup')), withKey);
  assert.deepEqual(await api(page, 'wallets'), wallets);

  const item = (import_key) => ({ date: '2026-01-01', type: 'expense', amount: 5, category_id: 1, import_key });
  assert.deepEqual(await api(page, 'importTransactions', [item('a'), item('b'), item('a')]), { imported: 2, skipped: 1, ids: [6, 7] });
  await api(page, 'deleteTransaction', 6);
  assert.deepEqual(await api(page, 'checkImport', ['a', 'b', 'c']), { existing: ['a', 'b'], deleted: ['a'] });
  assert.deepEqual(await api(page, 'importTransactions', [item('a'), item('b')], { force: true }), { imported: 1, skipped: 1, ids: [8] });
  await assert.rejects(api(page, 'restoreTransaction', 6), /cùng dòng sao kê/);
  assert.deepEqual(page.errors, []);
});

step('sổ bản 3 lên bản mới không đổi gì; hai tab thật cùng ghi không lệch nhau', async () => {
  const host = await staticHost(old3);
  let page = await open(host.url);
  await seedV2(page);
  await api(page, 'importTransactions', [{ date: '2026-01-01', type: 'expense', amount: 5, category_id: 1, import_key: 'a' }]);
  const before = await rawDump(page);
  assert.equal(before.version, 3);
  await page.run(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); });
  // Tab còn chạy mã cũ không được ghi tiếp vào sổ đã nâng cấp: nó không báo cho bộ đệm của tab mới.
  const stale = page;
  host.root = NEW;
  page = await open(`${host.url}#/giao-dich`);
  await ready(page);
  const after = await rawDump(page);
  assert.equal(after.version, 5);
  assert.deepEqual([after.key_packs.flatMap((x) => x.keys), 'import_keys' in after], [before.import_keys, false]);
  for (const key of Object.keys(before).filter((k) => !['version', 'meta', 'import_keys'].includes(k))) assert.deepEqual(after[key], before[key], key);
  assert.deepEqual(noRev(after.meta), before.meta);
  await assert.rejects(api(stale, 'createTransaction', { date: '2026-01-01', type: 'expense', amount: 1, category_id: 1 }));
  await stale.close();

  const other = await open(`${host.url}#/giao-dich`);
  await ready(other);
  await addQuick(page, 'chè bưởi 25k');
  await other.wait('khoản hiện ở tab kia', () => document.getElementById('view').innerText.includes('chè bưởi'));
  await Promise.all([page, other].flatMap((p, i) => Array.from({ length: 25 }, (_, n) => api(p, 'createTransaction', { date: '2026-02-01', type: 'expense', amount: 1 + n + i * 100, category_id: 1 }))));
  const [x, y] = [noTime(await api(page, 'backup')), noTime(await api(other, 'backup'))];
  assert.equal(x.transactions.length, before.transactions.length + 51);
  assert.deepEqual(x, y);
  assert.deepEqual(x.transactions.map((t) => t.id), (await rawDump(page)).transactions.map((t) => t.id));
  assert.deepEqual([page.errors, other.errors], [[], []]);
  await other.close();
});

step('rời trang ngay lúc sổ đang được tạo rồi mở lại: không treo, kể cả sau nút Quay lại', async () => {
  for (const wait of [30, 50, 65, 80, 95, 110, 130, 180]) {
    const host = await staticHost(NEW); // mỗi lượt một địa chỉ mới, tức là sổ chưa tồn tại
    const page = await open('about:blank');
    await page.call('Page.navigate', { url: host.url });
    await sleep(wait);
    await page.call('Page.navigate', { url: `${host.url}gioi-thieu.html` });
    await sleep(250);
    await page.call('Page.navigate', { url: host.url });
    const start = Date.now();
    await until(`mở lại sau khi rời ở ${wait} ms`, () => page.run(() => !!document.querySelector('#view h1')).catch(() => false), 7000);
    assert.ok(Date.now() - start < 6000);
    assert.deepEqual([(await api(page, 'categories')).length, (await api(page, 'wallets')).length], [13, 1]);
    // Trang bị cất đã nhả kết nối; quay lại nó thì tự mở lại và ghi được.
    await page.call('Page.navigate', { url: `${host.url}gioi-thieu.html` });
    await sleep(150);
    await page.run(() => { history.back(); });
    await sleep(300);
    await ready(page);
    await api(page, 'createTransaction', { date: '2026-01-01', type: 'expense', amount: 5, category_id: 1 });
    assert.equal((await rawDump(page)).transactions.length, 1);
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

step('trình duyệt im lặng khi mở sổ: báo lỗi có nút thử lại; sổ tạo dở thì được hoàn tất', async () => {
  const host = await staticHost(NEW);
  const page = await open(host.url, { before: 'window.realOpen = IDBFactory.prototype.open; IDBFactory.prototype.open = function () { return new EventTarget(); };' });
  await page.wait('thông báo', () => document.getElementById('view').innerText.includes('Trình duyệt chưa mở được sổ'));
  await page.run(() => { IDBFactory.prototype.open = window.realOpen; });
  await page.call('Page.removeScriptToEvaluateOnNewDocument', { identifier: page.sabotage });
  await page.click('button', 'Thử lại');
  await ready(page);
  // Có kho rồi nhưng chưa kịp ghi ví và danh mục.
  await page.run(() => new Promise((ok, bad) => {
    const req = indexedDB.open('sochitieu');
    req.onerror = bad;
    req.onsuccess = () => { const tr = req.result.transaction(['wallets', 'categories', 'meta'], 'readwrite'); for (const n of ['wallets', 'categories', 'meta']) tr.objectStore(n).clear(); tr.oncomplete = () => { req.result.close(); ok(); }; };
  }));
  await page.call('Page.reload');
  await sleep(200);
  await ready(page);
  assert.deepEqual([(await api(page, 'categories')).length, (await api(page, 'wallets')).length], [13, 1]);
  assert.deepEqual(page.errors, []);
  await page.close();
});

/** Sổ bản 1 có 50.000 khoản; trang trả về vẫn giữ kết nối, như một tab chạy bản cũ. */
async function holdBigV1(host) {
  const first = await open(`${host.url}manifest.webmanifest`);
  await first.run(() => new Promise((ok) => {
    const req = indexedDB.open('sochitieu', 1);
    req.onupgradeneeded = () => {
      for (const n of ['categories', 'transactions']) req.result.createObjectStore(n, { keyPath: 'id', autoIncrement: true });
      for (const n of ['date', 'category_id']) req.transaction.objectStore('transactions').createIndex(n, n);
      req.result.createObjectStore('budgets', { keyPath: 'category_id' });
      req.result.createObjectStore('meta', { keyPath: 'key' }).put({ key: 'seeded' });
      req.transaction.objectStore('categories').put({ id: 1, name: 'Ăn', type: 'expense', color: '#112233', icon: '🍜' });
      for (let id = 1; id <= 50000; id++) req.transaction.objectStore('transactions').put({ id, date: `2025-0${1 + (id % 9)}-1${id % 10}`, type: 'expense', amount: id, category_id: 1, note: `khoản ${id}`, created_at: '2025-01-01T00:00:00.000Z' });
    };
    req.onsuccess = () => { window.held = req.result; ok(); };
  }));
  return first;
}

step('tab khác giữ sổ thì báo thay vì treo; tab đó đóng thì thử lại được', async () => {
  const host = await staticHost(old);
  const first = await holdBigV1(host);
  host.root = NEW;
  const page = await open('about:blank', { before: `${WATCH}
    window.told = [];
    document.addEventListener('DOMContentLoaded', () => document.getElementById('view') && new MutationObserver(() => { const x = document.querySelector('#view .loading')?.textContent; if (x) window.told.push(x); }).observe(document.getElementById('view'), { childList: true }));` });
  await page.call('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(host.url);
  await page.wait('thông báo', () => document.getElementById('view').innerText.includes('đang mở ở một tab khác'));
  await first.close();
  const start = Date.now();
  await page.click('button', 'Thử lại');
  await ready(page);
  console.log(`    50.000 giao dịch: nâng cấp và mở Tổng quan trong ${Date.now() - start} ms`);
  assert.equal((await api(page, 'wallets'))[0].balance, -(50000 * 50001) / 2);
  await page.call('Emulation.setCPUThrottlingRate', { rate: 1 });
  const told = await page.run(() => window.told.filter((x) => x.includes('nâng cấp')));
  assert.ok(new Set(told).size > 5, `tiến độ: ${told}`);
  // Ngưỡng rộng gấp nhiều lần số đo thật (xem perf.mjs), chỉ để bắt việc lại đọc cả sổ ở mỗi thao tác.
  await page.goto('about:blank');
  await page.goto(host.url);
  await ready(page);
  const reopened = await page.run(() => Math.round(window.painted[0]));
  const spent = await edit(page);
  console.log(`    mở lại: ${reopened} ms; ${JSON.stringify(spent)}`);
  assert.ok(reopened < 4000 && Object.values(spent).every((ms) => ms < 1000));
  assert.deepEqual(page.errors, []);
});

step('máy rất chậm: đang nâng cấp thì không tab nào báo lỗi oan, tab thứ hai cũng thấy tiến độ', async () => {
  const host = await staticHost(old);
  const first = await holdBigV1(host);
  host.root = NEW;
  const watch = "window.said = []; document.addEventListener('DOMContentLoaded', () => { const v = document.getElementById('view'); if (v) new MutationObserver(() => window.said.push(v.innerText)).observe(v, { childList: true }); });";
  const pages = [];
  for (let i = 0; i < 2; i++) {
    const page = await open('about:blank', { before: watch });
    await page.call('Emulation.setCPUThrottlingRate', { rate: 8 });
    pages.push(page);
  }
  const [page, second] = pages;
  await page.goto(host.url);
  await page.wait('thông báo', () => document.getElementById('view').innerText.includes('đang mở ở một tab khác'));
  await page.run(() => { window.said = []; });
  await first.close();
  const start = Date.now();
  await page.click('button', 'Thử lại');
  await page.wait('đang nâng cấp', () => window.said.some((x) => x.includes('Đang nâng cấp sổ')));
  await second.goto(host.url);
  await Promise.all(pages.map(ready));
  console.log(`    CPU 8×: ${Date.now() - start} ms`);
  for (const p of pages) {
    const said = (await p.run(() => window.said)).join('\n');
    assert.doesNotMatch(said, /chưa mở được sổ|Chưa tải được/);
    assert.match(said, /Đang nâng cấp sổ/);
    assert.equal((await api(p, 'wallets'))[0].balance, -(50000 * 50001) / 2);
    assert.deepEqual(p.errors, []);
    await p.close();
  }
});

try {
  old = publicOf(OLD_COMMITS.v1);
  old2 = publicOf(OLD_COMMITS.v2);
  old3 = publicOf(OLD_COMMITS.v3);
  open = await startChrome();
  // ONLY=mẫu tên bước: chỉ chạy các bước đó, dùng khi đang sửa một phần. LAPS=n: lặp lại, để tìm lỗi lúc có lúc không.
  const chosen = steps.filter(([n]) => !process.env.ONLY || new RegExp(process.env.ONLY).test(n));
  for (const [name, fn] of Array.from({ length: Number(process.env.LAPS ?? 1) }, () => chosen).flat()) {
    await fn();
    for (const p of [main, server]) if (p) assert.deepEqual(p.errors, [], `lỗi trong console: ${name}`);
    console.log(`✔ ${name}`);
  }
} catch (e) {
  process.exitCode = 1;
  console.error('✖', e);
  for (const p of [main, server]) if (p?.errors.length) console.error('console:', p.errors);
} finally {
  await finish();
}
