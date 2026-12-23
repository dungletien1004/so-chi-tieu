// Những lỗi giao diện chỉ thấy được trên Chrome thật: bấm đúp, hai tab, khôi phục giữa chừng, qua nửa đêm, dữ liệu độc, số trên màn hình so với API.
// Không nằm trong `npm test`. Chạy: node test-frontend/ui-browser.mjs [thư mục tạm]; ONLY=mẫu để chỉ chạy vài bước. Bước nào hỏng thì ghi lại rồi chạy tiếp.
import assert from 'node:assert/strict';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appServer, finish, NEW, ready, sleep, startChrome, staticHost, until, work } from './chrome.mjs';

const steps = [];
const step = (name, fn, { modes = ['trình duyệt', 'máy chủ'] } = {}) => { for (const mode of modes) steps.push([`${mode}: ${name}`, fn, mode]); };
let open;

/* ---------- Công cụ ---------- */
const api = (page, name, ...args) => page.run(async (n, list) => {
  const { api: live } = await import('./js/api.js');
  const v = await live[n](...list);
  return v instanceof Blob ? JSON.parse(await v.text()) : v;
}, name, args);
const count = async (page, filter = {}) => (await api(page, 'transactions', { ...filter, limit: 1 })).total;
const today = (page) => page.run(async () => (await import('./js/format.js')).today());
/** Bấm chuột thật vào giữa phần tử, `times` lần cách nhau `gap` ms, vị trí không đổi dù màn hình đã khác. */
async function tap(page, selector, { times = 1, gap = 120, text } = {}) {
  await page.wait(`thấy ${selector}`, (s, x) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length && (!x || e.textContent.trim() === x)), selector, text);
  await sleep(250); // chờ hiệu ứng mở hộp thoại
  const [x, y] = await page.run((s, w) => {
    const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length && (!w || e.textContent.trim() === w));
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }, selector, text);
  for (let i = 1; i <= times; i++) {
    for (const type of ['mousePressed', 'mouseReleased']) await page.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: i });
    if (i < times) await sleep(gap);
  }
}
const key = async (page, k, code = k) => { for (const type of ['keyDown', 'keyUp']) await page.call('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: k === 'Enter' ? 13 : 0, text: type === 'keyDown' && k === 'Enter' ? '\r' : undefined }); };
const write = async (page, text) => { for (const c of text) await page.call('Input.insertText', { text: c }); };
const fill = (page, selector, value) => page.run((s, v) => { const el = document.querySelector(s); el.focus(); el.value = v; for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true })); }, selector, value);
const go = async (page, route) => { await page.run((r) => { location.hash = `#/${r}`; }, route); await sleep(150); await ready(page); };
const quiet = (page) => page.wait('hết hộp thoại', () => !document.querySelector('dialog[open]'));
const settled = async (page) => { await sleep(700); await ready(page); };
const entry = (date, more) => ({ date, type: 'expense', amount: 1000, category_id: 1, note: '', ...more });
async function pickFile(page, selector, name, text) {
  await page.run((s, n, x) => { const input = document.querySelector(s); const d = new DataTransfer(); d.items.add(new File([x], n)); input.files = d.files; input.dispatchEvent(new Event('change')); }, selector, name, text);
}
async function restoreByUi(page, data) {
  await go(page, 'du-lieu');
  await pickFile(page, 'input[type=file][accept*=json]', 'so.json', JSON.stringify(data));
  await page.wait('hộp khôi phục', () => !!document.querySelector('dialog[open] .danger, dialog[open] .primary'));
  await page.run(() => { const c = document.querySelector('dialog[open] .consent input'); if (c) c.checked = true; [...document.querySelectorAll('dialog[open] .actions .btn')].at(-1).click(); });
  await quiet(page);
  await sleep(300);
  await ready(page);
}
/** Cùng mã nhưng danh mục 1 và 2 đổi chỗ cho nhau. */
const swapped = (data) => ({ ...data, categories: data.categories.map((c) => ({ ...c, name: { 1: 'Tên mới A', 2: 'Tên mới B' }[c.id] ?? c.name })) });

/* ---------- Bấm đúp ---------- */
step('màn hình chào: Enter hai lần chỉ ghi một khoản', async (page) => {
  await page.run(() => document.getElementById('first').focus());
  await write(page, 'phở 45k');
  // Enter lần hai rơi đúng vào quãng sau khi đã ghi xong mà Tổng quan chưa kịp hiện.
  await page.run(() => addEventListener('data-changed', () => setTimeout(() => document.getElementById('first')?.form.requestSubmit()), { once: true }));
  await key(page, 'Enter');
  await settled(page);
  assert.equal(await count(page), 1);
});
step('bấm đúp nút Lưu trong form chỉ ghi một khoản', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'giao-dich');
  for (const gap of [60, 110, 160]) {
    const before = await count(page);
    await tap(page, '#add-tx');
    await page.wait('form', () => !!document.querySelector('dialog[open] input.money'));
    await fill(page, 'dialog[open] input.money', '50k');
    await page.run(() => document.querySelector('dialog[open] .cat input').click());
    await tap(page, 'dialog[open] .save', { times: 2, gap });
    await quiet(page);
    await settled(page);
    assert.equal(await count(page), before + 1, `cách nhau ${gap} ms`);
    assert.equal(await page.run(() => !!document.querySelector('dialog[open]')), false);
  }
});
step('bấm đúp nút xoá trên một dòng không xoá luôn dòng kế', async (page) => {
  const d = await today(page);
  for (let i = 0; i < 6; i++) await api(page, 'createTransaction', entry(d, { note: `k${i}` }));
  await go(page, 'giao-dich');
  await page.run(() => location.reload());
  await sleep(300);
  await ready(page);
  for (const gap of [40, 150, 300]) {
    const before = await count(page);
    await tap(page, '.tx-tools [id^=del-]', { times: 2, gap });
    await settled(page);
    assert.equal(await count(page), before - 1, `cách nhau ${gap} ms`);
    assert.equal(await page.run(() => document.querySelectorAll('#toasts .bad').length), 0, 'không báo lỗi oan');
  }
  await go(page, 'thung-rac');
  await tap(page, '[id^=t-back-]', { times: 2, gap: 200 });
  await settled(page);
  assert.equal((await api(page, 'trash')).total, 2);
});
step('bấm nhanh nút tháng trước, trang trước vẫn đi đủ số bước và không ra trang 0', async (page) => {
  const d = await today(page);
  await api(page, 'importTransactions', Array.from({ length: 120 }, (_, i) => entry(d, { import_key: `k${i}` })));
  await go(page, 'giao-dich?all=1&page=2');
  await page.run(() => { const b = document.getElementById('pg-prev'); b.click(); b.click(); });
  await settled(page);
  assert.equal(await page.run(() => document.querySelectorAll('#view .tx').length), 50);
  await go(page, 'tong-quan');
  await tap(page, '#month-prev', { times: 2, gap: 250 });
  await settled(page);
  const m = await page.run(() => new URLSearchParams(location.hash.split('?')[1]).get('thang'));
  assert.equal(m, await page.run(async () => { const f = await import('./js/format.js'); return f.addMonths(f.thisMonth(), -2); }));
});
step('khoản chờ: bấm hai lần chỉ ghi một lần, lỗi thì không báo là đã ghi', async (page) => {
  const d = await today(page);
  await api(page, 'createTransaction', entry(d));
  await api(page, 'createRecurring', { type: 'expense', amount: 7000, category_id: 1, note: 'tiền net', freq: 'monthly', interval: 1, start_date: d, mode: 'confirm' });
  await api(page, 'runRecurring', d);
  await go(page, 'dinh-ky');
  const told = await page.run(async () => {
    const { api: live } = await import('./js/api.js');
    const real = live.confirmTransaction;
    live.confirmTransaction = () => new Promise((_, bad) => setTimeout(() => bad(Object.assign(new Error('hỏng'), { name: 'ApiError' })), 200));
    const b = document.querySelector('[id^=p-ok-]');
    b.click(); b.click();
    await new Promise((ok) => setTimeout(ok, 100));
    const text = document.getElementById('toasts').innerText;
    await new Promise((ok) => setTimeout(ok, 500));
    live.confirmTransaction = real;
    return text;
  });
  assert.ok(!told.includes('Đã ghi'), told);
  await ready(page);
  await tap(page, '[id^=p-ok-]', { times: 2, gap: 60 });
  await settled(page);
  assert.equal(await count(page), 2);
  assert.equal(await page.run(() => [...document.querySelectorAll('#toasts .bad')].filter((x) => !x.textContent.includes('hỏng')).length), 0);
});
step('bấm đúp vào việc của ví chỉ mở một hộp thoại', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'vi');
  await tap(page, '[id^=w-more-]');
  await tap(page, 'dialog[open] .pick-list button', { times: 2, gap: 80 });
  await sleep(700);
  assert.equal(await page.run(() => document.querySelectorAll('dialog[open]').length), 1);
});

/* ---------- Khôi phục, hai tab ---------- */
step('khôi phục xong ghi khoản ngay tại màn hình dữ liệu: dùng danh mục của sổ mới', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'giao-dich');
  await restoreByUi(page, swapped(await api(page, 'backup')));
  await tap(page, '#add-tx');
  await page.wait('form', () => !!document.querySelector('dialog[open] .cat'));
  const names = await page.run(() => [...document.querySelectorAll('dialog[open] .cat-name')].map((x) => x.textContent));
  assert.ok(names.includes('Tên mới A') && !names.includes('Ăn uống'), names.join());
});
step('hai tab: đóng form thì thấy thứ tab kia vừa ghi; tab kia khôi phục thì form đang mở bị đóng', async (page, url) => {
  const [tx] = [await api(page, 'createTransaction', entry(await today(page), { note: 'gốc' }))];
  await go(page, 'giao-dich');
  const other = await open(`${url}#/giao-dich`);
  await ready(other);
  await other.run((id) => document.getElementById(`tx-${id}`).click(), tx.id);
  await other.wait('form', () => !!document.querySelector('dialog[open] input.money'));
  await fill(page, '#quick', 'từ tab kia 25k');
  await page.run(() => document.getElementById('quick').form.requestSubmit());
  await until('đã ghi', async () => (await count(page)) === 2);
  await sleep(300);
  assert.equal(await other.run(() => !!document.querySelector('dialog[open]')), true, 'không giật form khỏi tay người dùng');
  await other.run(() => document.querySelector('dialog[open] .iconbtn').click());
  await other.wait('khoản mới hiện sau khi đóng form', () => document.getElementById('view').innerText.includes('từ tab kia'));

  await other.run((id) => document.getElementById(`tx-${id}`).click(), tx.id);
  await other.wait('form', () => !!document.querySelector('dialog[open] input.money'));
  const data = await api(page, 'backup');
  await page.call('Page.bringToFront'); // tab bị che không phát sự kiện đóng hộp thoại cho tới khi hiện lại
  await restoreByUi(page, { ...data, transactions: data.transactions.map((x) => ({ ...x, note: 'thuộc sổ khác' })) });
  await other.wait('form tự đóng', () => !document.querySelector('dialog[open]'));
  await other.wait('dữ liệu mới', () => document.getElementById('view').innerText.includes('thuộc sổ khác'));
  assert.deepEqual(other.errors, []);
  await other.close();
});
step('khôi phục xong thì lời mời hoàn tác và phần sửa dở của sổ cũ không còn', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'giao-dich');
  await fill(page, '#quick', 'chè 20k');
  await fill(page, '#quick-cat', '2');
  const data = await api(page, 'backup');
  await go(page, 'giao-dich');
  await page.run(() => document.querySelector('[id^=del-]').click());
  await page.wait('lời mời', () => !!document.querySelector('.undoable'));
  await restoreByUi(page, swapped(data));
  assert.equal(await page.run(() => !!document.querySelector('.undoable')), false);
  await go(page, 'giao-dich');
  assert.equal(await page.run(() => document.getElementById('quick').value), '');
});

step('đang nhập sao kê thì không khôi phục hay xoá sạch được, ở tab này lẫn tab khác; nhập xong thì được', async (page, url, mode) => {
  await api(page, 'createTransaction', entry(await today(page), { note: 'gốc' }));
  const data = await api(page, 'backup');
  await page.run(async () => { const { api: live } = await import('./js/api.js'); const real = live.importTransactions; live.importTransactions = async (...a) => { await new Promise((ok) => { window.letGo = ok; }); return real(...a); }; });
  await go(page, 'nhap-sao-ke');
  await fill(page, '#bank-text', 'TK 0011xxx234 -50,000 VND luc 05-09-2026 10:15:00. SD 1,950,000 VND. ND: tra tien com');
  await page.run(() => document.getElementById('bank-text').form.requestSubmit());
  await page.wait('chọn ví', () => !!document.querySelector('.bank-wallets .btn'));
  await page.run(() => document.querySelector('.bank-wallets .btn').click());
  await page.wait('xem trước', () => !!document.getElementById('bank-go'));
  await page.run(() => { document.getElementById('bank-consent').click(); document.getElementById('bank-go').click(); });
  await page.wait('đang ghi', () => !!window.letGo);
  const other = await open(`${url}#/du-lieu`);
  await ready(other);
  const attempt = async (p, wipe) => {
    await p.call('Page.bringToFront');
    await go(p, 'du-lieu');
    if (wipe) await p.run(() => document.querySelector('.wipe .btn').click()); else await pickFile(p, 'input[type=file][accept*=json]', 'so.json', JSON.stringify(data));
    await p.wait('hộp xác nhận', () => !!document.querySelector('dialog[open] .consent input'));
    await p.run(() => { document.querySelector('dialog[open] .consent input').checked = true; [...document.querySelectorAll('dialog[open] .actions .btn')].at(-1).click(); });
    await p.wait('báo bận', () => document.querySelector('dialog[open] .form-error:not([hidden])')?.textContent.includes('đang bận'));
    await p.run(() => document.querySelector('dialog[open] .iconbtn').click());
    await quiet(p);
  };
  for (const p of [page, other]) { await attempt(p, false); if (mode === 'trình duyệt') await attempt(p, true); }
  await page.run(() => window.letGo());
  await until('nhập xong', async () => (await count(page)) === 2);
  await sleep(200);
  await other.close();
  await page.call('Page.bringToFront');
  await restoreByUi(page, data);
  assert.equal(await count(page), 1);
});

/* ---------- Ô nhập ---------- */
step('ô số tiền: gõ từng phím và dán', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'giao-dich');
  await tap(page, '#add-tx');
  await page.wait('form', () => !!document.querySelector('dialog[open] input.money'));
  const typed = async (text) => {
    await page.run(() => { const el = document.querySelector('dialog[open] input.money'); el.value = ''; el.dispatchEvent(new Event('input')); el.focus(); });
    await write(page, text);
    return page.run(async () => { const f = await import('./js/format.js'); return f.calcMoney(document.querySelector('dialog[open] input.money').value); });
  };
  const pasted = (text) => page.run(async (x) => {
    const f = await import('./js/format.js');
    const el = document.querySelector('dialog[open] input.money');
    el.value = x;
    el.setSelectionRange(x.length, x.length);
    el.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }));
    return f.calcMoney(el.value);
  }, text);
  for (const [text, want] of [['50000', 50000], ['50.000', 50000], ['50k', 50000], ['1,5tr', 1500000], ['1.5tr', 1500000], ['1tr2', 1200000], ['1tr250', 1250000], ['2tỷ5', 2500000000], ['35k+20k', 55000], ['3x15k', 45000], ['1tr', 1000000]]) assert.equal(await typed(text), want, `gõ ${text}`);
  for (const [text, want] of [['1.500.000 ₫', 1500000], ['1,500,000', 1500000], ['1tr2', 1200000], ['1.500.000,00', null], ['ăn trưa 35k', null], ['SĐT 0912345678', null], ['-50.000', null]]) assert.equal(await pasted(text), want, `dán ${text}`);
  await fill(page, 'dialog[open] input.money', '9'.repeat(30));
  await page.run(() => document.querySelector('dialog[open] .save').click());
  assert.ok(await page.run(() => document.querySelector('dialog[open] .field-error:not([hidden])').textContent.includes('tối đa')));
});
step('nhập nhanh: thay cả dòng thì phần đã sửa của dòng trước không bám theo', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'giao-dich');
  await fill(page, '#quick', 'phở 45k');
  await fill(page, '#quick-amount', '50k');
  await page.run(() => { const q = document.getElementById('quick'); q.focus(); q.select(); });
  await write(page, 'grab 30k');
  assert.equal(await page.run(() => document.getElementById('quick-amount').value), '30.000');
  // Sửa thêm vào cùng dòng thì vẫn giữ.
  await fill(page, '#quick-amount', '31k');
  await page.run(() => { const q = document.getElementById('quick'); q.focus(); q.setSelectionRange(99, 99); });
  await write(page, ' về nhà');
  await page.run(() => document.getElementById('quick').form.requestSubmit());
  await until('ghi', async () => (await count(page)) === 2);
  const [x] = (await api(page, 'transactions', { q: 'grab' })).items;
  assert.deepEqual([x.amount, x.note], [31000, 'grab về nhà']);
});

/* ---------- Ngày ---------- */
step('mở qua đêm: màn hình và form đang mở đều sang ngày mới', async (page) => {
  await api(page, 'createTransaction', entry(await today(page), { note: 'hôm trước' }));
  await go(page, 'giao-dich?all=1');
  assert.ok((await page.run(() => document.querySelector('.day').innerText)).startsWith('Hôm nay'));
  await tap(page, '#add-tx');
  await page.wait('form', () => !!document.querySelector('dialog[open] input[type=date]'));
  await page.run(() => {
    const Real = Date;
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + 864e5); } static now() { return Real.now() + 864e5; } };
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await sleep(500);
  assert.equal(await page.run(() => document.querySelector('dialog[open] input[type=date]').value), await today(page));
  await page.run(() => document.querySelector('dialog[open] .iconbtn').click());
  await page.wait('nhãn ngày mới', () => document.querySelector('.day').innerText.startsWith('Hôm qua'));
});

/* ---------- Địa chỉ, dữ liệu độc ---------- */
step('địa chỉ lạ và lối tắt không làm hỏng màn hình, không tự ghi gì', async (page, url) => {
  await api(page, 'createTransaction', entry(await today(page)));
  const before = await api(page, 'backup');
  for (const hash of ['constructor', '__proto__', 'toString?x=1', 'giao-dich?moi=constructor', 'giao-dich?moi=thu', 'giao-dich?from=zz&to=2026-99-99&page=-4&category_id=1e9&wallet_id=x&type=__proto__', 'tong-quan?thang=2026-13&vi=99', 'nhap-sao-ke?lo=1', 'thung-rac?xoa=1', 'giao-dich?q=%3Cimg%20src%3Dx%20onerror%3Dpwned%3D1%3E&all=1']) {
    await page.goto('about:blank');
    await page.goto(`${url}#/${hash}`);
    await until(hash, () => page.run(() => !!document.querySelector('#view h1') && !document.querySelector('#view').hasAttribute('aria-busy')).catch(() => false), 5000);
    assert.ok(!(await page.text()).includes('gặp lỗi'), hash);
    if (hash.includes('constructor') && hash.includes('moi')) assert.equal(await page.run(() => document.querySelector('dialog .segmented input:checked')?.value ?? 'expense'), 'expense');
  }
  const { exported_at: _, ...now } = await api(page, 'backup');
  const { exported_at: __, ...was } = before;
  assert.deepEqual(now, was);
});
step('file sao lưu chứa mã HTML: mọi màn hình chỉ hiện chữ, CSP chặn mã chèn', async (page) => {
  const evil = '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>';
  const d = await today(page);
  await api(page, 'createTransaction', entry(d));
  await api(page, 'createRecurring', { type: 'expense', amount: 7000, category_id: 1, note: evil, freq: 'daily', interval: 1, start_date: d, mode: 'confirm' });
  await api(page, 'runRecurring', d);
  const data = await api(page, 'backup');
  const text = JSON.stringify({ ...data, wallets: [...data.wallets, { ...data.wallets[0], id: 9, uid: crypto.randomUUID(), name: '"><b>ví' }], categories: data.categories.map((c) => (c.id === 1 ? { ...c, name: '<img src=x onerror=pwned=1>' } : c)), transactions: data.transactions.map((x) => ({ ...x, note: evil })) })
    .replace('{', '{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},');
  await go(page, 'du-lieu');
  await pickFile(page, 'input[type=file][accept*=json]', `${evil.replaceAll('/', '')}.json`, text);
  await page.wait('xem trước', () => !!document.querySelector('dialog[open] .facts'));
  await page.run(() => { document.querySelector('dialog[open] .consent input').checked = true; [...document.querySelectorAll('dialog[open] .actions .btn')].at(-1).click(); });
  await quiet(page);
  for (const r of ['tong-quan', 'giao-dich', 'ngan-sach', 'vi', 'dinh-ky', 'danh-muc', 'thung-rac', 'nhap-sao-ke', 'du-lieu', 'cai-dat']) {
    await go(page, r);
    assert.deepEqual(await page.run(() => [window.pwned ?? null, {}.polluted ?? null, document.querySelectorAll('#view img, #view script, #view b b').length]), [null, null, 0], r);
  }
  // Giả sử có chỗ sót: mã nội tuyến, javascript:, eval, gửi ra ngoài đều phải bị chặn.
  const leaks = await page.run(async () => {
    const box = document.createElement('div');
    box.innerHTML = '<img src="data:image/png;base64,xx" onerror="window.pwned=1"><a id="evil" href="javascript:window.pwned=1">x</a>';
    document.body.append(box);
    document.getElementById('evil').click();
    const s = document.createElement('script'); s.textContent = 'window.pwned=1'; document.body.append(s);
    await fetch('http://127.0.0.1:1/x', { mode: 'no-cors' }).catch(() => {});
    await new Promise((ok) => setTimeout(ok, 200));
    box.remove(); s.remove();
    return window.pwned ?? null;
  });
  assert.equal(leaks, null);
  // DevTools mặc định cho phép eval, phải tắt đi mới thấy CSP.
  const evil2 = await page.call('Runtime.evaluate', { expression: 'try { Function("return 1")() } catch (e) { e.name }', allowUnsafeEvalBlockedByCSP: false, returnByValue: true });
  assert.equal(evil2.result.value, 'EvalError');
  page.errors.length = 0;
});
step('file sao lưu sai kiểu bị từ chối, sổ còn nguyên', async (page) => {
  await api(page, 'createTransaction', entry(await today(page), { note: 'giữ nguyên' }));
  const data = await api(page, 'backup');
  await go(page, 'du-lieu');
  const bad = [{ ...data, transactions: [null, 5, { date: {} }] }, { ...data, wallets: [{}] }, { ...data, recurring: {} }, { ...data, version: '2' }, { ...data, exported_at: { a: 1 }, transactions: [{ ...data.transactions[0], amount: '1e9' }] }, []];
  for (const [i, x] of bad.entries()) {
    await pickFile(page, 'input[type=file][accept*=json]', 'x.json', JSON.stringify(x));
    await page.wait(`phản ứng ${i}`, () => !!document.querySelector('dialog[open], #toasts .bad'));
    if (await page.run(() => !!document.querySelector('dialog[open]'))) {
      await page.run(() => { document.querySelector('dialog[open] .consent input').checked = true; [...document.querySelectorAll('dialog[open] .actions .btn')].at(-1).click(); });
      await page.wait(`báo lỗi ${i}`, () => !!document.querySelector('dialog[open] .form-error:not([hidden])'));
      await page.run(() => document.querySelector('dialog[open] .iconbtn').click());
      await quiet(page);
    }
    await page.run(() => document.getElementById('toasts').replaceChildren());
  }
  assert.equal((await api(page, 'transactions')).items[0].note, 'giữ nguyên');
});

/* ---------- Độ bền ---------- */
step('ghi hỏng giữa chừng: form giữ nguyên chữ, không báo là đã lưu, thử lại thì xong một khoản', async (page, url, mode) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'giao-dich');
  await page.run((server) => {
    if (server) { window.real = window.fetch; window.fetch = (u, o) => (o?.method && o.method !== 'GET' ? Promise.reject(new TypeError('mất mạng')) : real(u, o)); } else {
      window.real = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () { throw new DOMException('đầy', 'QuotaExceededError'); };
      window.realAdd = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = IDBObjectStore.prototype.put;
    }
  }, mode === 'máy chủ');
  await tap(page, '#add-tx');
  await page.wait('form', () => !!document.querySelector('dialog[open] input.money'));
  await fill(page, 'dialog[open] input.money', '77k');
  await page.run(() => { document.querySelector('dialog[open] .cat input').click(); document.querySelector('dialog[open] .save').click(); });
  await page.wait('lỗi trong form', () => !!document.querySelector('dialog[open] .form-error:not([hidden])'));
  assert.equal(await page.run(() => document.querySelector('dialog[open] input.money').value), '77.000');
  await page.run(() => document.querySelector('dialog[open] .iconbtn').click());
  await quiet(page);
  await fill(page, '#quick', 'bún 66k');
  await page.run(() => document.getElementById('quick').form.requestSubmit());
  await page.wait('lỗi ở ô nhanh', () => !document.getElementById('quick-err').hidden);
  assert.equal(await page.run(() => document.getElementById('quick').value), 'bún 66k');
  await page.run((server) => { if (server) window.fetch = real; else { IDBObjectStore.prototype.put = real; IDBObjectStore.prototype.add = realAdd; } }, mode === 'máy chủ');
  await page.run(() => document.getElementById('quick').form.requestSubmit());
  await until('ghi', async () => (await count(page)) === 2);
  page.errors.length = 0;
});
step('rời màn hình trong lúc đang lưu: danh sách vẫn hiện khoản vừa ghi', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'giao-dich');
  await page.run(async () => {
    const { api: live } = await import('./js/api.js');
    const make = live.createTransaction;
    live.createTransaction = async (b) => { await new Promise((ok) => setTimeout(ok, 900)); return make(b); };
  });
  await tap(page, '#add-tx');
  await page.wait('form', () => !!document.querySelector('dialog[open] input.money'));
  await fill(page, 'dialog[open] input.money', '88k');
  await page.run(() => { document.querySelector('dialog[open] .cat input').click(); document.querySelector('dialog[open] .save').click(); });
  await go(page, 'giao-dich?all=1');
  await page.wait('khoản hiện ra', () => document.getElementById('view').innerText.includes('88.000'));
});
step('rời màn hình trong lúc đang lưu hạn mức: vẫn báo đã lưu và Tổng quan thấy số mới', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'ngan-sach');
  await page.run(async () => { const { api: live } = await import('./js/api.js'); const real = live.setBudget; live.setBudget = async (...a) => { await new Promise((ok) => setTimeout(ok, 900)); return real(...a); }; });
  await page.run(() => document.querySelector('.free .chip').click());
  await page.wait('hộp', () => !!document.querySelector('dialog[open] input.money'));
  await fill(page, 'dialog[open] input.money', '777k');
  await page.run(() => document.querySelector('dialog[open] .save').click());
  await go(page, 'tong-quan');
  await page.wait('hạn mức hiện ra', () => !!document.querySelector('.mini-budgets') && document.getElementById('toasts').innerText.includes('Đã lưu hạn mức'));
});
step('nhập nhanh: số giống năm hay số điện thoại thì Enter chưa lưu mà hỏi lại', async (page) => {
  await api(page, 'createTransaction', entry(await today(page)));
  await go(page, 'giao-dich');
  for (const [text, buttons] of [['quỹ lớp 2025', 2], ['nạp 84912345678', 1]]) {
    const before = await count(page);
    await fill(page, '#quick', text);
    await page.run(() => document.getElementById('quick').form.requestSubmit());
    await sleep(400);
    assert.equal(await count(page), before, text);
    assert.equal(await page.run(() => document.querySelectorAll('.quick-ask button').length), buttons);
    await page.run(() => [...document.querySelectorAll('.quick-ask button')].at(-1).click());
    await until('lưu sau khi chọn', async () => (await count(page)) === before + 1);
    await page.wait('ô trống lại', () => !document.getElementById('quick').value);
  }
  assert.deepEqual((await api(page, 'transactions')).items.slice(0, 2).map((x) => x.amount), [84912345678, 2025]);
});
step('localStorage từ chối ghi: đóng lời nhắc thì nó không hiện lại', async (page) => {
  const got = await page.run(async () => {
    const { readSetting, writeSetting } = await import('./js/settings.js');
    writeSetting('thu', 'cũ');
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('đầy', 'QuotaExceededError'); };
    writeSetting('thu', 'mới');
    const a = readSetting('thu');
    Storage.prototype.setItem = real;
    writeSetting('thu', 'sau');
    return [a, readSetting('thu'), localStorage.getItem('sct-thu')];
  });
  assert.deepEqual(got, ['mới', 'sau', 'sau']);
}, { modes: ['trình duyệt'] });
step('chuyển màn hình 60 lần không tích bộ lắng nghe', async (page) => {
  const d = await today(page);
  for (let i = 0; i < 5; i++) await api(page, 'createTransaction', entry(d, { amount: 1000 * (i + 1) }));
  const all = ['tong-quan', 'giao-dich', 'ngan-sach', 'vi', 'dinh-ky', 'danh-muc', 'thung-rac', 'nhap-sao-ke', 'du-lieu', 'cai-dat'];
  const measure = async () => { await go(page, 'cai-dat'); await page.call('HeapProfiler.collectGarbage'); await page.call('HeapProfiler.collectGarbage'); return Object.fromEntries((await page.call('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])); };
  await page.call('Performance.enable');
  for (const r of all) await go(page, r);
  const a = await measure();
  for (let i = 0; i < 6; i++) for (const r of all) await go(page, r);
  const b = await measure();
  assert.ok(b.JSEventListeners - a.JSEventListeners < 60 && b.Nodes - a.Nodes < 1500, JSON.stringify([a.JSEventListeners, b.JSEventListeners, a.Nodes, b.Nodes]));
});

/* ---------- Số trên màn hình ---------- */
step('sổ chỉ có khoản chờ thì Tổng quan vẫn mời xác nhận', async (page) => {
  const d = await today(page);
  await api(page, 'createRecurring', { type: 'expense', amount: 7000, category_id: 1, note: 'tiền net', freq: 'monthly', interval: 1, start_date: d, mode: 'confirm' });
  await api(page, 'runRecurring', d);
  await page.run(() => location.reload());
  await sleep(300);
  await ready(page);
  assert.ok((await page.text()).includes('tới hạn'));
});
step('số trên Tổng quan, Ngân sách, Ví, Giao dịch khớp với API trên dữ liệu ngẫu nhiên', async (page) => {
  const d = await today(page);
  let seed = 7;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  await api(page, 'createWallet', { name: 'Ngân hàng', type: 'bank', icon: '🏦', color: '#0ea5e9', initial_balance: 5_000_000 });
  await api(page, 'createWallet', { name: 'Để riêng', type: 'other', icon: '🐷', color: '#0ea5e9', initial_balance: 900, include_in_total: false });
  const old = await api(page, 'createWallet', { name: 'Ví cũ', type: 'other', icon: '🧳', color: '#0ea5e9', initial_balance: 12345 });
  const cats = await api(page, 'categories');
  const months = await page.run(async () => { const f = await import('./js/format.js'); return [0, -1, -2, -3].map((n) => f.addMonths(f.thisMonth(), n)); });
  const items = Array.from({ length: 260 }, (_, i) => {
    const c = cats[rnd(cats.length)];
    const type = ['x', 'x', 'x', 'x', 'transfer', 'adjustment'][rnd(6)];
    const w = 1 + rnd(4);
    return { date: `${['2024-02', ...months][rnd(5)]}-${String(1 + rnd(28)).padStart(2, '0')}`, import_key: `r${i}`, wallet_id: w, amount: 1 + rnd(3_000_000), note: `n${i}`, ...(type === 'x' ? { type: c.type, category_id: c.id } : type === 'transfer' ? { type, to_wallet_id: (w % 4) + 1 } : { type, amount: rnd(2) ? 5000 : -7000 }) };
  });
  items.push({ date: '2024-02-29', type: 'expense', category_id: 1, amount: 29_000, wallet_id: 1, import_key: 'nhuan' });
  await api(page, 'importTransactions', items);
  await api(page, 'bulkTransactions', { ids: [3, 9, 27, 81], action: 'delete' });
  await api(page, 'updateWallet', old.id, { ...old, archived: true });
  await api(page, 'updateCategory', 2, { ...cats.find((c) => c.id === 2), hidden: true });
  await api(page, 'setBudget', 1, { monthly_limit: 2_000_000 });
  await api(page, 'setBudget', 2, { monthly_limit: 90_000_000 });
  await api(page, 'setBudgetTotal', { monthly_limit: 50_000_000 });
  for (const mode of ['confirm', 'auto']) await api(page, 'createRecurring', { type: 'expense', amount: 11_000, category_id: 1, note: mode, freq: 'daily', interval: 2, start_date: d, mode });
  await api(page, 'createRecurring', { type: 'transfer', amount: 99_000, wallet_id: 1, to_wallet_id: 2, note: 'ck', freq: 'daily', interval: 1, start_date: d, mode: 'auto' });
  await page.run(() => location.reload());
  await sleep(300);
  await ready(page);
  const digits = (s) => Number(s.replace(/−/g, '-').replace(/[^\d-]/g, '') || 0);
  const wallets = await api(page, 'wallets');
  const inTotal = wallets.filter((w) => !w.archived && w.include_in_total).reduce((a, w) => a + w.balance, 0);
  for (const currency of ['VND', 'USD']) {
    await page.run(async (c) => (await import('./js/prefs.js')).applySettings({ currency: c }), currency);
    await sleep(300);
    for (const m of [months[0], months[1], '2024-02', '2023-02', '2024-03']) for (const vi of [undefined, 2, 4]) {
      await go(page, `tong-quan?thang=${m}${vi ? `&vi=${vi}` : ''}`);
      const [sum, budgets] = [await api(page, 'summary', m, null, vi), await api(page, 'budgets', m)];
      const [y, mo] = m.split('-').map(Number);
      const range = { from: `${m}-01`, to: `${m}-${new Date(y, mo, 0).getDate()}`, ...(vi && { wallet_id: vi }) };
      const list = await api(page, 'transactions', { ...range, limit: 500 });
      const seen = await page.run(() => ({
        ledger: [...document.querySelectorAll('.ledger .figure')].map((x) => x.textContent), versus: [...document.querySelectorAll('.ledger .versus')].map((x) => x.textContent),
        days: [...document.querySelectorAll('.cal li')].length, cells: [...document.querySelectorAll('.cal a')].map((a) => a.title), rank: [...document.querySelectorAll('.ranking .amt')].map((x) => x.textContent), under: document.querySelector('.under-row b')?.textContent, say: document.querySelector('.say')?.textContent ?? '',
      }));
      const label = `${currency} ${m} ví ${vi}`;
      assert.deepEqual([sum.income, sum.expense], [list.sum_income, list.sum_expense], label);
      assert.deepEqual(seen.ledger.map(digits), [sum.income, sum.expense, sum.balance], label);
      assert.equal(seen.days, sum.by_day.length, label);
      if (m !== months[0]) assert.equal(seen.cells.reduce((a, x) => a + digits(/chi ([^,]*?)(?:,|$)/.exec(x.replace(/(\d),(\d)/g, '$1$2'))?.[1] ?? ''), 0), sum.expense, label);
      assert.equal(seen.rank.reduce((a, x) => a + digits(x), 0), sum.expense, label);
      assert.equal(digits(seen.under), vi ? wallets.find((w) => w.id === vi).balance : inTotal, label);
      await go(page, `giao-dich?from=${range.from}&to=${range.to}${vi ? `&wallet_id=${vi}` : ''}`);
      const sums = await page.run(() => [...document.querySelectorAll('.sums b')].map((x) => x.textContent));
      assert.deepEqual(sums.map(digits), [list.sum_income, list.sum_expense].filter((x) => x > 0), label);
      if (vi) continue;
      await go(page, `ngan-sach?thang=${m}`);
      const total = await api(page, 'budgetTotal', m);
      const b = await page.run(() => ({ ledger: [...document.querySelectorAll('.ledger .figure')].map((x) => x.textContent), left: [...document.querySelectorAll('.budget-list .left')].map((x) => x.textContent) }));
      assert.deepEqual(b.ledger.map(digits), [total.monthly_limit, total.spent, total.monthly_limit - total.spent], label);
      assert.deepEqual(b.left.map(digits).sort(), budgets.map((x) => Math.abs(x.monthly_limit - x.spent)).sort(), label);
    }
  }
  await page.run(async () => (await import('./js/prefs.js')).applySettings({ currency: 'VND' }));
  await go(page, 'tong-quan');
  const end = await page.run(async () => { const f = await import('./js/format.js'); return f.monthRange(f.thisMonth()).to; });
  const coming = (await api(page, 'upcoming', d, end)).filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
  if (coming) assert.equal(digits(await page.run(() => [...document.querySelectorAll('.under-row')].at(-1).querySelector('b').textContent)), coming);
  await go(page, 'vi');
  assert.equal(digits(await page.run(() => document.querySelector('.wallet-total .figure').textContent)), inTotal);
});

/* ---------- Service worker ---------- */
step('service worker: trang khác trong cùng địa chỉ không bị thay bằng sổ; cập nhật ở tab này không làm mất form ở tab kia', async () => {
  const root = join(work, `ban-${Date.now()}`);
  cpSync(NEW, root, { recursive: true });
  writeFileSync(join(root, 'trang-la.html'), '<!doctype html><title>Trang lạ</title><h1>Trang lạ</h1>');
  const host = await staticHost(root);
  const a = await open(host.url);
  await ready(a);
  await a.wait('service worker', () => !!navigator.serviceWorker.controller);
  await a.goto(`${host.url}trang-la.html`);
  assert.equal(await a.run(() => document.title), 'Trang lạ');
  assert.deepEqual(await a.run(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (r.url.includes('/api/') || r.url.includes('trang-la')) out.push(r.url); return out; }), []);
  await a.goto(host.url);
  await ready(a);
  await api(a, 'createTransaction', entry(await today(a)));
  const b = await open(`${host.url}#/giao-dich`);
  await ready(b);
  await b.run(() => document.getElementById('add-tx').click());
  await b.wait('form', () => !!document.querySelector('dialog[open] input.money'));
  await fill(b, 'dialog[open] input.money', '123k');
  writeFileSync(join(root, 'sw.js'), readFileSync(join(root, 'sw.js'), 'utf8').replace(/VERSION = '/, "VERSION = 'x"));
  await a.run(async () => { (await navigator.serviceWorker.getRegistration()).update(); });
  await a.click('#toasts button', 'Cập nhật');
  await sleep(1500);
  assert.equal(await b.run(() => document.querySelector('dialog[open] input.money')?.value), '123.000');
  // Form đang mở thì phần còn lại của trang bị khoá, nên lời mời nằm trong hộp thoại; đóng form thì nó ra ngoài chứ không mất.
  assert.ok(await b.run(() => document.querySelector('dialog[open] .toasts').innerText.includes('phiên bản mới')));
  await b.run(() => document.querySelector('dialog[open] .dialog-head .iconbtn').click());
  await quiet(b);
  await b.wait('lời mời cập nhật ra ngoài hộp thoại', () => document.getElementById('toasts').innerText.includes('phiên bản mới'));
  await ready(a);
  assert.deepEqual([a.errors, b.errors], [[], []]);
  await a.close();
  await b.close();
}, { modes: ['trình duyệt'] });

/* ---------- Chạy ---------- */
let failed = 0;
try {
  open = await startChrome();
  let n = 0;
  for (const [name, fn, mode] of steps.filter(([x]) => !process.env.ONLY || new RegExp(process.env.ONLY).test(x))) {
    const url = mode === 'máy chủ' ? await appServer(`ui-${++n}.db`) : (await staticHost(NEW)).url;
    const page = await open(url);
    try {
      await ready(page);
      await fn(page, url, mode);
      assert.deepEqual(page.errors, [], 'lỗi trong console');
      console.log(`✔ ${name}`);
    } catch (e) {
      failed++;
      console.log(`✖ ${name}\n    ${String(e.message).split('\n').slice(0, 14).join('\n    ')}${page.errors.length ? `\n    console: ${page.errors.join(' | ').slice(0, 400)}` : ''}`);
    }
    await page.close();
  }
} finally {
  await finish();
}
console.log(failed ? `${failed} bước hỏng` : 'mọi bước đều đạt');
if (failed) process.exitCode = 1;
