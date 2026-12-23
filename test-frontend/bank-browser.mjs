// Đi hết luồng nhập sao kê trên Chrome thật, ở cả hai chế độ dữ liệu, với file giả lập. Không nằm trong `npm test` vì cần Chrome.
// Chạy: node test-frontend/bank-browser.mjs [thư mục lưu ảnh]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../server/static.js';
import { csv, ole, xlsx } from './statement-files.mjs';
import { html, mb, momo, vcb } from './statement-fixtures.mjs';

const CHROME = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const shots = process.argv[2] && resolve(process.argv[2]);
if (shots) mkdirSync(shots, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'sct-bank-'));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const cleanup = [];
async function until(what, fn, ms = 60000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Chờ quá lâu: ${what}`);
    await sleep(40);
  }
}

/* ---------- File giả lập ---------- */
const day = (i) => `${String((i % 28) + 1).padStart(2, '0')}/${String((Math.floor(i / 28) % 12) + 1).padStart(2, '0')}/${2020 + Math.floor(i / 336) % 6}`;
function bigCsv(n) {
  const rows = [['Ngày giao dịch', 'Số tiền ghi nợ', 'Số tiền ghi có', 'Số dư', 'Nội dung', 'Số tham chiếu']];
  const names = ['PHO GA 12', 'HIGHLANDS COFFEE', 'CAY XANG SO 5', 'SIEU THI A', 'NGUYEN VAN BO'];
  let balance = 1e9;
  // Ngày phải tăng dần để chuỗi số dư có nghĩa.
  const step = Math.ceil(n / 2000);
  for (let i = 0; i < n; i++) {
    const amount = 1000 * (1 + (i * 37) % 90);
    const into = i % 9 === 0;
    balance += into ? amount : -amount;
    rows.push([day(Math.floor(i / step)), into ? '' : amount, into ? amount : '', balance, `${names[i % 5]} thanh toan`, `R${i}`]);
  }
  return csv(rows);
}
/** Kỳ sau của tài khoản MB: hai dòng cuối kỳ trước lặp lại, thêm hai dòng mới; số dư nối liền. */
const NEXT = [
  ['03/09/2026 04:00:00', '03/09/2026', 'SMS.202609', '2,500', null, '2,947,500', 'DICH VU SMS GOI CO BAN', null],
  ['03/09/2026 04:00:00', '03/09/2026', 'SMS.202609', '25,000', null, '2,922,500', 'DICH VU SMS GOI CO BAN', null],
  ['05/09/2026 10:00:00', '05/09/2026', 'FT010', '150,000', null, '2,772,500', 'CONG TY A thanh toan', 'CONG TY A'],
  ['06/09/2026 10:00:00', '06/09/2026', 'FT011', null, '500,000', '3,272,500', 'LE THI CUC chuyen tien', 'LE THI CUC'],
];
const EVIL = '<img src=x onerror="window.hacked=1">';
const FILES = {
  'vietcombank-thang10.xlsx': xlsx(vcb()),
  'mb-ky1.xlsx': xlsx(mb()),
  'mb-ky2.xlsx': xlsx(mb(NEXT, { opening: '2,950,000', closing: '3,272,500', totals: ['177,500', '500,000'] })),
  'momo.xlsx': xlsx(momo()),
  'vcb-web.xls': html(vcb()),
  'la.csv': csv([['Bao cao thang 9'], ['Moc', 'Dien giai gi do', 'Con so', 'X'], ['01/09/2026', `Tien dien ${EVIL}`, '350,000', 'a'], ['02/09/2026', 'Tien nuoc', '90,000', 'b'], ['04/09/2026', 'Mua sach', '120,000', 'c']]),
  'usd.csv': csv([['Currency', 'USD'], ['Date', 'Debit', 'Credit', 'Balance', 'Description'], ['01/09/2026', '', '5000', '15000', 'IN'], ['02/09/2026', '2000', '', '13000', 'OUT'], ['03/09/2026', '1000', '', '12000', 'OUT']]),
  'co-mat-khau.xlsx': ole(['EncryptedPackage', 'EncryptionInfo']),
  'cu.xls': ole(['Workbook']),
  'ghi-chu.txt': new TextEncoder().encode('Hôm nay đi chợ, mua rau.\nTối nấu cơm.\nMai, mốt, rồi ngày kia nghỉ.\n'),
  'saoke.pdf': new TextEncoder().encode('%PDF-1.7\n1 0 obj'),
  'lon.csv': bigCsv(50000),
};
for (const [name, bytes] of Object.entries(FILES)) writeFileSync(join(work, name), bytes);

/* ---------- Máy chủ và Chrome ---------- */
async function staticHost() {
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path.startsWith('/api')) { res.writeHead(404).end(); return; }
    serveStatic(req, res, join(ROOT, 'public'), path).catch(() => { if (!res.headersSent) res.writeHead(404); res.end(); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const stop = () => { server.closeAllConnections(); server.close(); };
  cleanup.push(stop);
  return { url: `http://127.0.0.1:${server.address().port}/`, stop };
}
async function appServer(name) {
  const port = 5200 + Math.floor(Math.random() * 700);
  const child = spawn(process.execPath, [join(ROOT, 'server/index.js')], { env: { ...process.env, PORT: String(port), DB_PATH: join(work, name) }, stdio: 'ignore' });
  cleanup.push(async () => { child.kill(); await sleep(200); });
  const url = `http://127.0.0.1:${port}/`;
  await until('server', () => fetch(`${url}api/health`).then((r) => r.ok, () => false));
  return url;
}
async function startChrome() {
  const profile = join(work, 'profile');
  const child = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort');
  await until('Chrome', () => existsSync(portFile) && readFileSync(portFile, 'utf8').includes('/devtools'));
  const [port, path] = readFileSync(portFile, 'utf8').split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  const waiting = new Map();
  const listeners = new Map();
  let id = 0;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const { ok, bad } = waiting.get(m.id); waiting.delete(m.id); if (m.error) bad(new Error(m.error.message)); else ok(m.result); } else listeners.get(m.sessionId)?.(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { waiting.set(++id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  cleanup.push(async () => { await Promise.race([send('Browser.close').catch(() => {}), sleep(3000)]); if (child.exitCode === null) { child.kill(); await sleep(500); } });

  /** Mỗi trang một ngữ cảnh riêng: IndexedDB và localStorage bắt đầu từ trống. */
  return async function openPage(url, { width = 390, height = 844, dark = false, lang = 'vi-VN' } = {}) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const page = { errors: [], call, requests: [] };
    listeners.set(sessionId, (m) => {
      if (m.method === 'Runtime.exceptionThrown') page.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') page.errors.push(m.params.args.map((a) => a.description ?? a.value).join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/api\/health/.test(m.params.entry.url ?? '')) page.errors.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
      if (m.method === 'Network.requestWillBeSent') page.requests.push({ url: m.params.request.url, body: m.params.request.postData ?? '' });
    });
    for (const d of ['Runtime', 'Page', 'DOM', 'Log', 'Network']) await call(`${d}.enable`);
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'languages', { get: () => ['${lang}'] });` });
    page.size = async (w, h, dk = dark) => {
      page.now = [w, h, dk];
      await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 });
      await call('Emulation.setTouchEmulationEnabled', { enabled: w < 800 });
      await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dk ? 'dark' : 'light' }] });
    };
    await page.size(width, height);
    page.run = async (fn, ...args) => {
      const r = await call('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    page.wait = (what, fn, ...args) => until(what, () => page.run(fn, ...args).catch(() => false));
    page.goto = async (to) => { await call('Page.navigate', { url: to }); await sleep(150); };
    page.click = async (selector, text) => {
      await page.wait(`nút ${selector} ${text ?? ''}`, (q, x) => [...document.querySelectorAll(q)].some((e) => (!x || e.textContent.trim().startsWith(x)) && !e.disabled), selector, text);
      await page.run((q, x) => [...document.querySelectorAll(q)].find((e) => (!x || e.textContent.trim().startsWith(x)) && !e.disabled).click(), selector, text);
    };
    page.text = () => page.run(() => document.getElementById('view').innerText);
    page.step = (name) => page.wait(`bước "${name}"`, (x) => document.getElementById('bank-step')?.textContent.startsWith(x), name);
    page.shot = async (name, full = true) => {
      if (!shots) return;
      await sleep(260);
      // Nới khung nhìn cho vừa cả trang, để thanh dính đáy nằm đúng chỗ chứ không đè giữa ảnh.
      const [w, h, dk] = page.now;
      if (full) await page.size(w, Math.min(5000, Math.max(h, await page.run(() => document.documentElement.scrollHeight))), dk);
      await sleep(80);
      writeFileSync(join(shots, `${name}.png`), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      if (full) await page.size(w, h, dk);
    };
    /** Mọi nút, ô nhập đều có tên cho trình đọc màn hình. */
    page.named = async (what) => {
      const { nodes } = await call('Accessibility.getFullAXTree');
      const bare = nodes.filter((n) => !n.ignored && ['button', 'checkbox', 'textbox', 'searchbox', 'combobox', 'spinbutton', 'link', 'radio', 'Date', 'DisclosureTriangle'].includes(n.role?.value) && !n.name?.value?.trim());
      assert.deepEqual(bare.map((n) => [n.role.value, n.backendDOMNodeId]), [], `thiếu tên: ${what}`);
    };
    /** Không có gì tràn ngang ở bề rộng hiện tại. */
    page.fits = async (what) => assert.ok(await page.run(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `tràn ngang: ${what}`);
    page.close = () => send('Target.disposeBrowserContext', { browserContextId });
    await page.goto(url);
    return page;
  };
}

/* ---------- Việc làm trong trang ---------- */
const api = (page, name, ...args) => page.run(async (n, list) => {
  const { api: live } = await import('./js/api.js');
  return live[n](...list);
}, name, args);
const ready = (page) => page.wait('ứng dụng', () => !!document.querySelector('#view h1') && !document.querySelector('#view').hasAttribute('aria-busy'));
const count = async (page) => (await api(page, 'transactions', { limit: 1 })).total;
const openImport = async (page, base) => { await page.goto(`${base}#/nhap-sao-ke`); await page.wait('màn hình nhập', () => !!document.querySelector('.bank #bank-step')); };
async function pickFile(page, name) {
  await page.wait('ô chọn file', () => !!document.querySelector('.bank input[type=file]'));
  const { root } = await page.call('DOM.getDocument');
  const { nodeId } = await page.call('DOM.querySelector', { nodeId: root.nodeId, selector: '.bank input[type=file]' });
  await page.call('DOM.setFileInputFiles', { nodeId, files: [join(work, name)] });
}
async function newWallet(page, name) {
  await page.step('Sao kê này');
  await page.wait('form ví', () => !!document.querySelector('.bank-new input[type=text]'));
  await page.run((v) => {
    document.querySelector('.bank-new').open = true;
    const i = document.querySelector('.bank-new input[type=text]');
    if (v) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }
  }, name);
  await page.click('.bank-new button[type=submit]');
}
const REVIEW = 'Ứng dụng hiểu';
const bar = (page) => page.run(() => document.getElementById('bank-go').textContent);

/* ---------- Kịch bản, chạy nguyên vẹn ở từng chế độ ---------- */
async function scenario(page, base, mode) {
  const at = (name) => `${mode}-${name}`;
  await ready(page);
  await page.click('a', 'Tôi có sao kê ngân hàng');
  await page.wait('màn hình nhập', () => !!document.querySelector('.bank-drop'));
  await page.fits('chọn file');
  await page.shot(at('390-1-chon-file'));

  // 1. File đọc được và khớp số dư; tạo ví mới với số dư ban đầu lấy từ file.
  await pickFile(page, 'vietcombank-thang10.xlsx');
  await page.step('Sao kê này');
  await page.wait('form ví', () => !!document.querySelector('.bank-new form'));
  await page.shot(at('390-2-chon-vi'));
  await newWallet(page);
  await page.step(REVIEW);
  await page.fits('xem trước');
  await page.shot(at('390-3-xem-truoc'));
  let text = await page.text();
  assert.match(text, /Đã đối chiếu với số dư từng dòng trong file: khớp/);
  assert.match(text, /01\/10\/2026 – 05\/10\/2026/);
  assert.equal(await page.run(() => !!document.getElementById('bank-consent')), false, 'file khớp thì không bắt xác nhận');
  assert.equal(await count(page), 0, 'chưa có gì vào sổ trước khi bấm Nhập');
  // Gán danh mục cho một người nhận.
  await page.click('#bank-cat-0');
  await page.wait('hộp danh mục', () => !!document.querySelector('dialog.bank-pick'));
  await page.shot(at('390-4-danh-muc'), false);
  await page.click('dialog .cat-more', '🍜');
  await page.wait('đã gán', () => document.getElementById('bank-cat-0').textContent.includes('Ăn uống') && !document.querySelector('dialog[open]'));
  assert.equal(await page.run(() => document.activeElement.id), 'bank-cat-0', 'tiêu điểm trở về nút vừa bấm');
  await page.click('#bank-go');
  await page.step('Đã nhập 3 khoản');
  await page.wait('so số dư', () => document.getElementById('view').innerText.includes('khớp số dư cuối trong file'));
  await page.shot(at('390-5-xong'));
  assert.equal(await count(page), 3);
  const purse = (await api(page, 'wallets')).find((w) => w.name === 'Vietcombank');
  assert.deepEqual([purse.type, purse.initial_balance, purse.balance], ['bank', 1000000, 2800000]);
  await page.click('a', 'Xem các khoản vừa nhập');
  await page.wait('danh sách của lô', () => document.querySelectorAll('.tx').length === 3);
  await page.shot(at('390-6-lo-vua-nhap'));

  // 2. Nhập lại đúng file đó: mọi dòng đã có, ví được nhớ, danh mục đã học.
  await openImport(page, base);
  await page.click('#bank-again');
  await pickFile(page, 'vietcombank-thang10.xlsx');
  await page.step('Sao kê này');
  await page.wait('ví cũ đứng đầu', () => document.querySelector('.bank-wallets .btn')?.textContent.includes('Như lần trước'));
  await page.click('.bank-wallets .btn');
  await page.step(REVIEW);
  assert.match(await page.text(), /Mọi khoản trong file đã có trong sổ/);
  assert.equal(await page.run(() => document.getElementById('bank-go').disabled), true);

  // 3. Xoá một khoản rồi nhập lại bằng force.
  const pho = (await api(page, 'transactions', { q: 'PHO GA' })).items[0];
  await api(page, 'deleteTransaction', pho.id);
  await page.click('#bank-wallet');
  await page.step('Sao kê này');
  await page.click('.bank .btn.quiet', 'Quay lại');
  await page.step(REVIEW);
  await page.click('#bank-wallet');
  await page.click('.bank-wallets .btn');
  await page.step(REVIEW);
  assert.match(await page.text(), /1 khoản bạn đã xoá trước đây/);
  assert.equal(await page.run(() => document.getElementById('bank-go').disabled), true, 'khoản đã xoá mặc định không chọn');
  await page.shot(at('390-7-da-xoa'));
  await page.click('#bank-gone');
  await page.click('#bank-go');
  await page.step('Đã nhập 1 khoản');
  assert.match(await page.text(), /Bỏ qua 2 khoản đã có/);
  assert.equal(await count(page), 3);

  // 4. Hai kỳ chồng nhau, rồi hoàn tác kỳ sau và nhập lại.
  await page.click('#bank-again');
  await pickFile(page, 'mb-ky1.xlsx');
  await newWallet(page, 'MB');
  await page.step(REVIEW);
  // Gán cho cả nhóm người nhận, và cho một người nhận chỉ có một dòng; kỳ sau phải tự nhận ra.
  await page.click('#bank-group-0');
  await page.click('dialog .cat-more', '🧾');
  await page.wait('cả nhóm được gán', () => [2, 3].every((i) => document.getElementById(`bank-cat-${i}`).textContent.includes('Hoá đơn')) && !document.getElementById('bank-group-0') && !document.querySelector('dialog[open]'));
  await page.click('#bank-cat-0');
  await page.click('dialog .cat-more', '🛒');
  // Sự kiện đóng hộp đến sau khi hộp biến mất, nên phải chờ chính lựa chọn hiện ra.
  await page.wait('đã gán', () => document.getElementById('bank-cat-0').textContent.includes('Mua sắm') && !document.querySelector('dialog[open]'));
  await page.click('#bank-go');
  await page.step('Đã nhập 4 khoản');
  await page.click('#bank-again');
  await pickFile(page, 'mb-ky2.xlsx');
  await page.step('Sao kê này');
  await page.click('.bank-wallets .btn', '🏦MB');
  await page.step(REVIEW);
  assert.match(await page.text(), /2 khoản đã có trong sổ, sẽ không nhập lại/);
  assert.equal(await bar(page), 'Nhập 2 khoản');
  assert.match(await page.run(() => document.getElementById('bank-cat-2').textContent), /Mua sắm/, 'nhớ danh mục theo người nhận');
  await page.click('#bank-go');
  await page.step('Đã nhập 2 khoản');
  assert.match(await page.text(), /Bỏ qua 2 khoản đã có/);
  await page.wait('số dư khớp', () => document.getElementById('view').innerText.includes('3.272.500'));
  assert.equal((await api(page, 'wallets')).find((w) => w.name === 'MB').balance, 3272500);
  assert.equal(await count(page), 9);
  await page.click('#bank-undo-last');
  await page.step('Đã hoàn tác');
  assert.equal(await count(page), 7);
  await page.shot(at('390-8-hoan-tac'));
  await page.click('#bank-again');
  await pickFile(page, 'mb-ky2.xlsx');
  await page.step('Sao kê này');
  await page.click('.bank-wallets .btn', '🏦MB');
  await page.step(REVIEW);
  assert.equal(await bar(page), 'Nhập 2 khoản', 'lô vừa hoàn tác thì nhập lại được ngay, không bị coi là "đã xoá"');
  await page.click('#bank-go');
  await page.step('Đã nhập 2 khoản');
  assert.equal(await count(page), 9);

  // 5. File cần xem lại: bắt đánh dấu trước khi nhập.
  await page.click('#bank-again');
  await pickFile(page, 'momo.xlsx');
  await newWallet(page, 'Ví MoMo');
  await page.step(REVIEW);
  await page.shot(at('390-9-can-xem-lai'));
  assert.match(await page.text(), /lẫn giữa ví và Túi Thần Tài/);
  await page.click('#bank-go');
  assert.equal(await page.run(() => document.activeElement.id), 'bank-consent');
  assert.match(await page.text(), /đánh dấu ô này trước khi nhập/);
  await page.click('#bank-consent');
  await page.click('#bank-go');
  await page.step('Đã nhập');
  const before = await count(page);

  // 6. File lạ phải ghép cột tay; nội dung độc hại chỉ là chữ; lần sau nhớ cách ghép.
  await page.click('#bank-again');
  await pickFile(page, 'la.csv');
  await page.step('Chỉ giúp');
  await page.wait('lưới', () => document.querySelectorAll('.bank-grid tbody tr').length === 5);
  await page.run(() => { for (const b of document.querySelectorAll('.bank-grid [aria-pressed=true]')) b.click(); });
  await page.click('#map-row-2');
  const setCol = (c, v) => page.run((id, x) => { const e = document.getElementById(id); e.value = x; e.dispatchEvent(new Event('change')); }, `map-col-${c}`, v);
  await setCol(0, 'date');
  await setCol(1, 'description');
  await setCol(2, 'amount');
  await page.wait('ô chiều tiền', () => [...document.querySelectorAll('.bank-map-options select')].some((x) => x.value === 'auto' && x.getClientRects().length));
  await page.run(() => { const e = [...document.querySelectorAll('.bank-map-options select')].find((x) => x.value === 'auto'); e.value = 'inverted'; e.dispatchEvent(new Event('change')); });
  await page.wait('kết quả ghép', () => document.querySelector('.bank-outcome').innerText.includes('3 giao dịch'));
  await page.fits('ghép cột');
  await page.shot(at('390-10-ghep-cot'));
  await page.click('#map-use');
  await newWallet(page, 'Sổ lạ');
  await page.step(REVIEW);
  assert.match(await page.text(), /onerror/);
  assert.equal(await page.run(() => window.hacked ?? document.querySelectorAll('#view img').length), 0);
  await page.click('#bank-consent');
  await page.click('#bank-go');
  await page.step('Đã nhập 3 khoản');
  assert.equal(await count(page), before + 3);
  await page.click('#bank-again');
  await pickFile(page, 'la.csv');
  await page.step('Sao kê này');
  await page.click('.bank-wallets .btn', '🏦Sổ lạ');
  await page.step(REVIEW);
  assert.match(await page.text(), /cách ghép cột bạn đã chọn lần trước/);

  // 7. File bị từ chối, và file ngoại tệ bị khoá nút nhập.
  await page.click('.bank-bar .btn', 'Bỏ, không nhập');
  for (const [name, title] of [['co-mat-khau.xlsx', 'File có mật khẩu'], ['cu.xls', 'Định dạng Excel cũ'], ['saoke.pdf', 'Đây là file PDF'], ['ghi-chu.txt', 'File này không phải bảng sao kê']]) {
    await pickFile(page, name);
    await page.step(title);
    if (name.startsWith('co-')) await page.shot(at('390-11-co-mat-khau'));
  }
  // Kéo-thả: thả chệch ra ngoài khung vẫn nhận, trang không bị rời đi.
  await page.run(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['%PDF-1.7'], 'tha.xlsx'));
    document.querySelector('.bank h1').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.step('Đây là file PDF');
  await pickFile(page, 'usd.csv');
  await page.step('Sao kê này');
  await page.click('.bank-wallets .btn');
  await until('nút khoá', () => page.run(() => document.getElementById('bank-go')?.disabled));
  assert.match(await page.text(), /Sổ chỉ ghi được VND/);
  await page.shot(at('390-12-ngoai-te'));
  await page.click('.bank-bar .btn', 'Bỏ, không nhập');

  // 8. Ruột HTML: Worker không đọc được thì tự chạy ở luồng chính. Khác kiểu file nhưng cùng ví nên nhận ra là đã có.
  await pickFile(page, 'vcb-web.xls');
  await page.step('Sao kê này');
  await page.click('.bank-wallets .btn', '🏦Vietcombank');
  await page.step(REVIEW);
  assert.match(await page.text(), /3 khoản đã có trong sổ/);
  await page.click('.bank-bar .btn', 'Bỏ, không nhập');

  // 9. Dán tin: trùng ngày và số tiền với khoản đã nhập từ sao kê thì nhắc và bỏ chọn; tin OTP không hiện lại mã.
  await page.wait('ô dán', () => !!document.getElementById('bank-text'));
  await page.run(() => {
    const a = document.getElementById('bank-text');
    a.value = 'SD TK 1010101010 -50,000VND luc 05-10-2026 20:24:35. SD 2,800,000VND. Ref MBVCB.777.pho ga.CT\n\nYour OTP is 273415, valid in 1 minutes\n\nThanh toán thành công 45.000đ tại Quán Phở X';
    a.dispatchEvent(new Event('input'));
    a.form.requestSubmit();
  });
  await page.step('Các tin này');
  await page.click('.bank-wallets .btn', '🏦Vietcombank');
  await page.step('Xem lại trước khi');
  text = await page.text();
  assert.match(text, /1 khoản có thể đã được ghi/);
  assert.match(text, /mã xác thực/);
  assert.doesNotMatch(text, /273415/);
  assert.equal(await bar(page), 'Nhập 1 khoản');
  await page.click('#bank-open-1');
  await page.wait('sửa tin', () => !!document.getElementById('bank-date-1'));
  await page.shot(at('390-13-dan-tin'));
  await page.run(() => { const d = document.getElementById('bank-date-1'); d.value = '2026-10-07'; d.dispatchEvent(new Event('change')); });
  await page.wait('đã đổi ngày', () => document.getElementById('view').innerText.includes('07/10') && !document.getElementById('view').innerText.includes('Tin không ghi ngày'));
  await page.click('#bank-consent');
  await page.click('#bank-go');
  await page.step('Đã nhập 1 khoản');
  assert.equal((await api(page, 'transactions', { from: '2026-10-07', to: '2026-10-07' })).items[0].amount, 45000);

  // 10. Chuyển giữa hai ví: ví Vietcombank nhận 2.000.000 ngày 03/10; tạo khoản ngược chiều ở ví khác trước khi nhập lại.
  const wallets = await api(page, 'wallets');
  const vcbId = wallets.find((w) => w.name === 'Vietcombank').id;
  const big = (await api(page, 'transactions', { wallet_id: vcbId, type: 'income' })).items[0];
  await api(page, 'deleteTransaction', big.id);
  const cats = await api(page, 'categories');
  const out = await api(page, 'createTransaction', { date: '2026-10-03', type: 'expense', amount: 2000000, category_id: cats.find((c) => c.type === 'expense').id, wallet_id: wallets[0].id, note: 'chuyển sang VCB' });
  await page.click('#bank-again');
  await pickFile(page, 'vietcombank-thang10.xlsx');
  await page.step('Sao kê này');
  await page.click('.bank-wallets .btn', '🏦Vietcombank');
  await page.step(REVIEW);
  await page.click('#bank-gone');
  await page.click('#bank-merge');
  await page.wait('đã gộp', () => document.getElementById('view').innerText.includes('Gộp với khoản ở ví'));
  await page.shot(at('390-14-chuyen-khoan'));
  await page.click('#bank-go');
  await page.step('Đã nhập 1 khoản');
  const moved = (await api(page, 'transactions', { type: 'transfer' })).items;
  assert.deepEqual(moved.map((x) => [x.id, x.wallet_id, x.to_wallet_id, x.amount, x.category_id]), [[out.id, wallets[0].id, vcbId, 2000000, null]]);
  await page.click('#bank-undo-last');
  await page.step('Đã hoàn tác');
  const undone = (await api(page, 'transactions', { q: 'chuyển sang VCB' })).items[0];
  assert.deepEqual([undone.type, undone.wallet_id, undone.category_id], ['expense', wallets[0].id, out.category_id]);

  // 11. 50.000 dòng: giao diện không đứng, huỷ được, ghi và hoàn tác trọn lô.
  const start = await count(page);
  await page.click('#bank-again');
  await page.run(() => { window.longest = 0; let last = performance.now(); window.beat = setInterval(() => { const now = performance.now(); window.longest = Math.max(window.longest, now - last); last = now; }, 16); });
  await pickFile(page, 'lon.csv');
  await page.click('#bank-cancel');
  await page.step('Chọn file');
  const time = {};
  let t0 = Date.now();
  const lap = (name) => { time[name] = Date.now() - t0; t0 = Date.now(); };
  await page.run(() => {
    window.longest = 0;
    window.parts = [];
    const { get, set } = Object.getOwnPropertyDescriptor(HTMLProgressElement.prototype, 'value');
    Object.defineProperty(HTMLProgressElement.prototype, 'value', { configurable: true, get, set(v) { window.parts.push(v); set.call(this, v); } });
  });
  await pickFile(page, 'lon.csv');
  await page.step('Sao kê này');
  const parts = await page.run(() => window.parts);
  assert.ok(parts.length > 10 && parts.at(-1) === 1, `thanh tiến độ: ${parts.length} lần`);
  lap('đọc');
  time['đứng lâu nhất khi đọc'] = Math.round(await page.run(() => window.longest));
  await newWallet(page, 'Lớn');
  await page.step(REVIEW);
  lap('so với sổ và dựng');
  time['đứng lâu nhất khi dựng'] = Math.round(await page.run(() => window.longest));
  await page.shot(at('390-15-file-lon'), false);
  assert.ok(await page.run(() => document.querySelectorAll('.bank-row').length) <= 100);
  await page.run(() => { const p = document.getElementById('bank-page'); p.value = '500'; p.dispatchEvent(new Event('change')); });
  assert.match(await page.text(), /Dòng 49\.901–50\.000 trên 50\.000/);
  await page.run(() => { window.longest = 0; });
  t0 = Date.now();
  await page.click('#bank-go');
  await until('đã nhập 50.000', () => page.run(() => document.getElementById('bank-step')?.textContent.startsWith('Đã nhập 50.000')), 600000);
  lap('ghi');
  time['đứng lâu nhất khi ghi'] = Math.round(await page.run(() => { const n = window.longest; window.longest = 0; return n; }));
  assert.equal(await count(page), start + 50000);
  t0 = Date.now();
  await page.click('#bank-undo-last');
  await until('đã hoàn tác 50.000', () => page.run(() => document.getElementById('bank-step')?.textContent.startsWith('Đã hoàn tác')), 900000);
  lap('hoàn tác');
  time['đứng lâu nhất khi hoàn tác'] = Math.round(await page.run(() => window.longest));
  // Ngưỡng rộng: chỉ để bắt việc lại ghi từng khoản một hoặc làm đứng giao diện.
  assert.ok(time.ghi < 15000 && time['hoàn tác'] < 15000 && time['đứng lâu nhất khi ghi'] < 1000 && time['đứng lâu nhất khi hoàn tác'] < 1000, JSON.stringify(time));
  assert.equal(await count(page), start);
  console.log(`    50.000 dòng (ms): ${JSON.stringify(time)}`);

  // Nội dung file không đi đâu ngoài các khoản đã chọn gửi vào máy chủ của chính người dùng.
  const origin = new URL(base).origin;
  assert.deepEqual(page.requests.filter((r) => !r.url.startsWith(origin) && !/^(data|blob|about|devtools)/.test(r.url)).map((r) => r.url), []);
  assert.deepEqual(page.errors, []);
}

/** Tắt máy chủ tĩnh rồi mở lại: service worker có đủ file, Worker đọc sao kê vẫn chạy. */
async function offline(open, host) {
  const page = await open(host.url);
  await ready(page);
  await page.run(() => navigator.serviceWorker.ready.then(() => true));
  await page.goto(`${host.url}#/tong-quan`);
  await page.call('Page.reload');
  await page.wait('service worker điều khiển trang', () => !!navigator.serviceWorker.controller);
  host.stop();
  await page.call('Page.reload');
  await sleep(300);
  await openImport(page, host.url);
  await pickFile(page, 'mb-ky1.xlsx');
  await newWallet(page);
  await page.step(REVIEW);
  assert.deepEqual(page.errors, []);
  await page.close();
}

/** Ảnh ở các bề rộng, sáng tối, hai ngôn ngữ. */
async function gallery(open, base) {
  if (!shots) return;
  for (const [w, h, dark, lang] of [[360, 740, false, 'vi-VN'], [360, 740, true, 'en-US'], [390, 844, true, 'vi-VN'], [1440, 900, false, 'vi-VN'], [1440, 900, true, 'vi-VN'], [1440, 900, false, 'en-US']]) {
    const page = await open(base, { width: w, height: h, dark, lang });
    const name = (x) => `${w}-${dark ? 'toi' : 'sang'}-${lang.slice(0, 2)}-${x}`;
    await ready(page);
    await openImport(page, base);
    await page.shot(name('1-bat-dau'));
    await page.fits(name('bắt đầu'));
    await page.named(name('bắt đầu'));
    await pickFile(page, 'mb-ky1.xlsx');
    const submit = async () => { await page.wait('form ví', () => !!document.querySelector('.bank-new button[type=submit]')); await page.run(() => { document.querySelector('.bank-new').open = true; }); };
    await submit();
    await page.shot(name('2-vi'));
    await page.click('.bank-new button[type=submit]');
    await page.wait('xem trước', () => !!document.querySelector('.bank-review'));
    await page.shot(name('3-xem-truoc'));
    await page.fits(name('xem trước'));
    await page.named(name('xem trước'));
    await page.click('#bank-go');
    await page.wait('xong', () => !!document.getElementById('bank-undo-last'));
    await page.shot(name('4-xong'));
    await page.click('#bank-again');
    await pickFile(page, 'momo.xlsx');
    await submit();
    await page.click('.bank-new button[type=submit]');
    await page.wait('xem trước', () => !!document.querySelector('.bank-review'));
    await page.shot(name('5-can-xem-lai'));
    await page.click('#bank-remap');
    await page.wait('ghép', () => document.querySelector('.bank-outcome')?.childElementCount > 1);
    await page.fits(name('ghép cột'));
    await page.named(name('ghép cột'));
    await page.shot(name('6-ghep-cot'));
    await page.click('#map-use');
    await page.wait('xem trước', () => !!document.querySelector('.bank-review'));
    await page.click('.bank-bar .btn.quiet');
    await pickFile(page, 'cu.xls');
    await page.wait('lỗi', () => !!document.querySelector('.bank-error'));
    await page.shot(name('7-loi'));
    await page.goto(`${base}#/du-lieu`);
    await ready(page);
    if (w === 390 || (w === 1440 && !dark)) await page.shot(name('8-man-hinh-du-lieu'));
    assert.deepEqual(page.errors, []);
    await page.close();
  }
}

try {
  const open = await startChrome();
  const only = process.env.ONLY;
  const host = await staticHost();
  const local = host.url;
  if (!only || only === 'gallery') { await gallery(open, local); console.log('✔ ảnh các bề rộng'); }
  for (const [mode, base] of [['trinh-duyet', local], ['may-chu', await appServer('bank.db')]]) {
    if (only && only !== mode) continue;
    const page = await open(base);
    try { await scenario(page, base, mode); } catch (e) { console.error('màn hình lúc lỗi:\n', (await page.text().catch(() => '')).slice(0, 1500), page.errors); throw e; }
    console.log(`✔ trọn luồng, chế độ ${mode}`);
    await page.close();
  }
  if (!only || only === 'offline') { await offline(open, host); console.log('✔ tắt mạng vẫn đọc được sao kê'); }
} catch (e) {
  process.exitCode = 1;
  console.error('✖', e);
} finally {
  for (const fn of cleanup.reverse()) await fn();
  await sleep(300);
  try { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { console.warn('Chưa xoá được thư mục tạm:', work, e.code); }
}
