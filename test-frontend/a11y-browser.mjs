// Kiểm khả năng truy cập (WCAG 2.2 AA) trên Chrome thật: mọi màn hình và hộp thoại, hai ngôn ngữ, sáng/tối, cộng các luồng chỉ dùng bàn phím.
// Không nằm trong `npm test` vì cần Chrome. Chạy: node test-frontend/a11y-browser.mjs [thư mục tạm]
// Không thay được trình đọc màn hình thật. Lỗi được gom hết rồi mới báo, để một lần chạy thấy đủ.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { axTree, contrast, names, reflow, structure, targets } from './a11y.mjs';
import { finish, NEW, publicOf, ready, sleep, startChrome, staticHost, until, work } from './chrome.mjs';
import { csv, xlsx } from './statement-files.mjs';
import { vcb } from './statement-fixtures.mjs';

const problems = new Map(); // lỗi -> những nơi gặp
let checks = 0;
const report = (where, list) => { checks++; for (const x of list) problems.set(x, [...(problems.get(x) ?? []), where]); };
const expect = (where, ok, text) => report(where, ok ? [] : [text]);

/* ---------- Công cụ ---------- */
const CODES = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Backspace: 8 };
function tools(page, lang) {
  const ui = {
    lang,
    async size(width, height, { dark = false, zoom = 1, more = [] } = {}) {
      await page.call('Emulation.setDeviceMetricsOverride', { width: Math.round(width / zoom), height: Math.round(height / zoom), deviceScaleFactor: zoom, mobile: width < 800 && zoom === 1 });
      await page.call('Emulation.setTouchEmulationEnabled', { enabled: width < 800 && zoom === 1 });
      await page.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }, ...more] });
      await sleep(120);
    },
    async key(key, { shift = false, ctrl = false } = {}) {
      const text = key === 'Enter' ? '\r' : [...key].length === 1 && !ctrl ? key : undefined;
      const base = { key, code: key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : key === ' ' ? 'Space' : key, windowsVirtualKeyCode: CODES[key] ?? key.toUpperCase().charCodeAt(0), modifiers: (shift ? 8 : 0) + (ctrl ? 2 : 0) };
      await page.call('Input.dispatchKeyEvent', { ...base, type: text ? 'keyDown' : 'rawKeyDown', text });
      await page.call('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
      await sleep(15);
    },
    async type(text) { for (const c of text) await page.call('Input.insertText', { text: c }); await sleep(60); },
    /** Phần tử đang có tiêu điểm, viết gọn. */
    at: () => page.run(() => { const e = document.activeElement; return e === document.body ? 'BODY' : `${e.tagName}${e.id ? `#${e.id}` : ''}.${e.className} ${(e.ariaLabel ?? e.textContent).trim().slice(0, 40)}`; }),
    is: (selector) => page.run((s) => !!document.activeElement?.matches(s), selector),
    /** Bấm Tab tới khi gặp `selector`; trả về số lần bấm, hoặc -1. */
    async tabTo(selector, max = 80, opts) {
      for (let i = 0; i <= max; i++) { if (await ui.is(selector)) return i; await ui.key('Tab', opts); }
      return -1;
    },
    /** Đưa điểm bắt đầu của phím Tab về đầu trang, như lúc vừa mở. */
    top: () => page.run(() => { document.body.tabIndex = -1; document.body.focus(); document.body.removeAttribute('tabindex'); window.scrollTo(0, 0); }),
    async go(route) {
      await page.run((r) => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('#toasts').replaceChildren(); location.hash = `#/${r}`; }, route);
      await sleep(150);
      await ready(page);
    },
    async dialog(open) {
      if (typeof open === 'string') await page.click(open); else await open();
      await page.wait(`hộp thoại từ ${open}`, () => !!document.querySelector('dialog[open]:not(.closing)'));
      await sleep(60);
    },
    async close() {
      for (let i = 0; i < 4 && await page.run(() => !!document.querySelector('dialog[open]')); i++) { await ui.key('Escape'); await sleep(40); }
    },
    fill: (selector, value) => page.run((s, v) => { const el = document.querySelector(s); el.value = v; for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true })); }, selector, value),
    async file(selector, path) {
      const { root } = await page.call('DOM.getDocument');
      const { nodeId } = await page.call('DOM.querySelector', { nodeId: root.nodeId, selector });
      await page.call('DOM.setFileInputFiles', { nodeId, files: [path] });
    },
    /** Mọi phép kiểm tĩnh cho trạng thái đang hiện: tối và sáng, rê chuột vào từng điều khiển, rồi 320px và chữ phóng to. */
    async scan(where, { wide = 1280 } = {}) {
      const at = `${lang}/${where}`;
      report(at, await names(page, lang));
      report(at, await page.run(structure));
      for (const dark of [true, false]) {
        await ui.size(wide, 900, { dark });
        report(`${at}${dark ? '/tối' : ''}`, await page.run(contrast));
        if (lang === 'vi') report(`${at}/rê chuột${dark ? '/tối' : ''}`, (await ui.hover()).map((x) => `khi rê chuột: ${x}`));
      }
      await ui.size(390, 844);
      report(`${at}/390`, await page.run(targets));
      report(`${at}/390`, await page.run(contrast));
      await ui.size(320, 640);
      report(`${at}/320`, await page.run(reflow));
      // Chữ hệ thống lớn: cỡ chữ gốc 24px (mức "Rất lớn" của Chrome). Giãn chữ theo 1.4.12.
      await page.call('Page.setFontSizes', { fontSizes: { standard: 24, fixed: 20 } });
      await ui.size(390, 844);
      report(`${at}/chữ 150%`, await page.run(reflow));
      await page.call('Page.setFontSizes', { fontSizes: { standard: 16, fixed: 13 } });
      await page.run(() => { const s = new CSSStyleSheet(); s.replaceSync('* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important } p { margin-bottom: 2em !important }'); document.adoptedStyleSheets = [s]; });
      await sleep(80);
      report(`${at}/giãn chữ`, await page.run(reflow));
      await page.run(() => { document.adoptedStyleSheets = []; });
      await ui.size(wide, 900);
    },
    async hover() {
      await page.call('CSS.enable');
      const { root } = await page.call('DOM.getDocument', { depth: 0 });
      const { nodeIds } = await page.call('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'dialog[open] :is(a,button,label,summary), body:not(:has(dialog[open])) :is(a,button,label,summary)' });
      const some = nodeIds.slice(0, 140);
      for (const nodeId of some) await page.call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
      const list = await page.run(contrast);
      for (const nodeId of some) await page.call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
      return list;
    },
  };
  return ui;
}

/* ---------- Quét sổ mẫu ---------- */
async function sweepSample(page, ui) {
  const word = ui.lang === 'en' ? 'coffee' : 'cà phê';
  await ui.size(1280, 900);
  await ready(page);
  await ui.scan('chào');
  await ui.fill('#first', `${word} 35`);
  await ui.scan('chào, hỏi ×1.000');
  await ui.fill('#first', word);
  await page.click('.first-form [type=submit]');
  await page.wait('báo lỗi', () => !document.getElementById('first-err').hidden);
  await ui.scan('chào, báo lỗi');
  await page.click('.welcome-more .btn.wide');
  await page.wait('Tổng quan', () => document.body.dataset.screen === 'tong-quan' && !!document.querySelector('.ledger'));

  await page.run(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await ui.scan('Tổng quan');
  await ui.fill('#quick', `${word} 35k`);
  await ui.scan('Tổng quan, xem trước nhập nhanh');
  await ui.fill('#quick', word);
  await page.run(() => document.querySelector('.quick').requestSubmit());
  await page.wait('báo lỗi', () => !document.getElementById('quick-err').hidden);
  await ui.scan('Tổng quan, nhập nhanh báo lỗi');
  await ui.fill('#quick', `${word} 35k`);
  await page.run(() => document.querySelector('.quick').requestSubmit());
  await page.wait('thông báo', () => !!document.querySelector('.toast'));
  await sleep(300);
  await ui.scan('Tổng quan, vừa ghi');

  await ui.dialog('#pick-month');
  await ui.scan('chọn tháng');
  await ui.close();
  await ui.dialog('#add-tx');
  await ui.scan('form ghi khoản');
  await page.click('dialog[open] .save');
  await page.wait('báo lỗi', () => !!document.querySelector('dialog[open] [aria-invalid=true]'));
  await ui.scan('form ghi khoản, báo lỗi');
  await page.run((w) => { const i = document.querySelector('dialog[open] input:not([type=radio]):not(.money):not([type=date])'); i.value = w.slice(0, 3); i.dispatchEvent(new Event('input', { bubbles: true })); }, ui.lang === 'en' ? 'Cof' : 'Cà ');
  await ui.scan('form ghi khoản, gợi ý ghi chú');
  await page.click('dialog[open] .cat-more');
  await ui.scan('form ghi khoản, hết danh mục');
  await page.click('dialog[open] input[value=transfer]');
  await page.click('dialog[open] .fee > .btn');
  await ui.scan('form chuyển khoản');
  await ui.close();

  await ui.go('giao-dich');
  await ui.scan('Giao dịch');
  await ui.dialog('.tx-main');
  await ui.scan('sửa giao dịch');
  await ui.close();
  await ui.dialog('#f-open');
  await ui.fill('#f-range', 'custom');
  await ui.scan('bảng lọc');
  await ui.close();
  await page.click('#pick-start');
  await page.click('.pick-row input');
  await ui.scan('chọn nhiều');
  await ui.dialog('.pick-tools .btn:nth-child(2)');
  await ui.scan('đổi danh mục hàng loạt');
  await ui.close();
  await ui.key('Escape');
  await page.click('.tx-tools .iconbtn:last-child');
  await page.wait('thông báo hoàn tác', () => !!document.querySelector('.undoable'));
  await ui.go('giao-dich?q=zzzz&all=1');
  await ui.scan('Giao dịch, không khớp');
  await ui.go('giao-dich?wallet_id=2&type=transfer&all=1');
  await ui.scan('Giao dịch của một ví');
  await ui.dialog('.wallet-head .btn');
  await ui.fill('dialog[open] input.money', '5000');
  await ui.scan('điều chỉnh số dư');
  await page.click('dialog[open] .save');
  await page.wait('đã điều chỉnh', () => !document.querySelector('dialog[open]') && !!document.querySelector('.undoable'));
  await ui.go('giao-dich?type=adjustment&all=1');
  await ui.dialog('.tx-main');
  await ui.scan('sửa khoản điều chỉnh');
  await ui.close();

  await ui.go('ngan-sach');
  await ui.scan('Ngân sách');
  await ui.dialog('#b-total');
  await ui.scan('hạn mức cả tháng');
  await ui.close();
  await ui.dialog('.budget');
  await ui.scan('sửa hạn mức');
  await ui.dialog('dialog[open] .danger-text');
  await ui.scan('xoá hạn mức');
  await ui.close();

  await ui.go('danh-muc');
  await ui.scan('Danh mục');
  await ui.dialog('.cat-list button');
  await ui.scan('sửa danh mục');
  await ui.dialog('dialog[open] .actions.start .btn:first-child');
  await page.wait('hộp gộp', () => document.querySelectorAll('dialog[open]').length === 2);
  await page.run(() => { const s = [...document.querySelectorAll('dialog[open]')].at(-1).querySelector('select'); s.selectedIndex = 1; s.dispatchEvent(new Event('change')); });
  await ui.scan('gộp danh mục');
  await ui.close();
  await ui.dialog('.cat-list button');
  await page.click('dialog[open] .danger-text');
  await page.wait('hộp xoá', () => document.querySelectorAll('dialog[open]').length === 2);
  await page.click('dialog[open] .btn.danger');
  await page.wait('không xoá được', () => !!document.querySelector('dialog[open] .form-error:not([hidden])'));
  await ui.scan('xoá danh mục đang dùng');
  await ui.close();
  await ui.dialog('#c-order');
  await ui.scan('sắp xếp danh mục');
  await ui.close();

  await ui.go('vi');
  await ui.scan('Ví');
  await ui.dialog('#w-more-2');
  await ui.scan('việc với ví');
  await ui.close();
  await ui.dialog('#w-add');
  await page.click('dialog[open] .save');
  await page.wait('báo lỗi', () => !!document.querySelector('dialog[open] [aria-invalid=true]'));
  await ui.scan('thêm ví, báo lỗi');
  await ui.close();

  await ui.go('dinh-ky');
  await page.run(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await ui.scan('Định kỳ');
  await ui.dialog('.rule');
  await ui.scan('sửa khoản định kỳ');
  await ui.close();
  await ui.dialog('#r-add');
  await page.click('dialog[open] .save');
  await page.wait('báo lỗi', () => !!document.querySelector('dialog[open] [aria-invalid=true]'));
  await ui.scan('thêm khoản định kỳ, báo lỗi');
  await ui.close();
  await ui.dialog('.act-list .btn');
  await ui.scan('bỏ qua kỳ');
  await ui.close();
  await ui.dialog('.act-list .btn:nth-child(3)');
  await ui.scan('sửa rồi ghi');
  await ui.close();

  await ui.go('thung-rac');
  await ui.scan('Thùng rác');
  await ui.dialog('.act-list .danger-text');
  await ui.scan('xoá hẳn');
  await ui.close();
  await ui.go('them');
  await ui.scan('Thêm', { wide: 700 });
  await ui.go('cai-dat');
  await ui.scan('Cài đặt');
  await ui.go('du-lieu');
  await ui.scan('Dữ liệu ở sổ mẫu');
}

/* ---------- Quét sổ thật: dữ liệu, sao kê, màn hình rỗng và lỗi ---------- */
async function sweepReal(page, ui) {
  await ui.size(1280, 900);
  await ready(page);
  await ui.go('giao-dich');
  await ui.scan('Giao dịch, sổ trống');
  for (const r of ['ngan-sach', 'vi', 'dinh-ky', 'thung-rac']) { await ui.go(r); await ui.scan(`${r}, sổ trống`); }
  await ui.go('du-lieu');
  await ui.scan('Dữ liệu');
  const backup = join(work, `sao-luu-${ui.lang}.json`);
  writeFileSync(backup, await page.run(async () => { const { api } = await import('./js/api.js'); await api.createTransaction({ date: '2026-01-15', type: 'expense', amount: 45000, category_id: 1, note: '' }); return (await api.backup()).text(); }));
  await ui.file('input[type=file][accept*=json]', backup);
  await page.wait('hộp khôi phục', () => !!document.querySelector('dialog[open]'));
  await page.click('dialog[open] .btn.danger');
  await page.wait('chưa đồng ý', () => !!document.querySelector('dialog[open] .form-error:not([hidden])'));
  await ui.scan('khôi phục');
  await ui.close();
  const bad = join(work, 'sai.csv');
  writeFileSync(bad, 'date,type,category,amount,note\n2026-13-99,expense,A,45000,\n2026-01-15,expense,A,x,');
  await ui.file('input[type=file][accept*=csv]', bad);
  await page.wait('kết quả nhập', () => !!document.querySelector('.import-result table'));
  await ui.scan('Dữ liệu, CSV có dòng sai');

  await ui.go('nhap-sao-ke');
  await page.run(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await ui.scan('sao kê, chọn file');
  const files = { 'vcb.xlsx': xlsx(vcb()), 'la.csv': csv([['Bao cao'], ['Moc', 'Dien giai', 'Con so', 'X'], ['01/09/2026', 'Tien dien', '350,000', 'a'], ['02/09/2026', 'Tien nuoc', '90,000', 'b'], ['04/09/2026', 'Mua sach', '120,000', 'c']]), 'hong.pdf': new TextEncoder().encode('%PDF-1.7\n1 0 obj') };
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(work, name), bytes);
  const step = (id) => page.wait(id, (s) => !!document.querySelector(s), id);
  await ui.file('.bank input[type=file]', join(work, 'hong.pdf'));
  await step('.bank-error');
  await ui.scan('sao kê, file không đọc được');
  await ui.file('.bank input[type=file]', join(work, 'la.csv'));
  await step('.bank-grid select');
  await sleep(500);
  await ui.scan('sao kê, ghép cột');
  await ui.go('nhap-sao-ke');
  await page.click('.bank-end .btn.quiet');
  await step('.bank-drop');
  await ui.file('.bank input[type=file]', join(work, 'vcb.xlsx'));
  await step('.bank-new form');
  await page.run(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await ui.scan('sao kê, chọn ví');
  await page.click('.bank-new [type=submit]');
  await step('.bank-review');
  await page.click('.bank-title');
  await page.click('.bank-tick input');
  await page.run(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await ui.scan('sao kê, xem trước');
  await ui.dialog('.bank-sub .btn.chip');
  await ui.scan('sao kê, chọn danh mục');
  await ui.close();
  await page.click('#bank-go');
  await step('.bank-done');
  await ui.scan('sao kê, đã nhập');
  await page.click('#bank-again');
  await step('#bank-text');
  await ui.fill('#bank-text', 'TK 0011xxxx GD: +500,000VND 15/12/26 10:20 SD: 1,500,000VND ND: LUONG');
  await page.run(() => document.getElementById('bank-text').form.requestSubmit());
  await step('.bank-wallets button');
  await page.click('.bank-wallets button');
  await step('.bank-review');
  await page.click('.bank-title');
  await page.click('#bank-go');
  await ui.scan('tin nhắn, xem trước');
}

/* ---------- Chỉ dùng bàn phím ---------- */
/** Đi Tab từ đầu trang tới hết: mọi điểm dừng phải nhìn thấy, không bị thanh dính che, có viền tiêu điểm, và không bỏ sót điều khiển nào. */
async function walk(page, ui, where) {
  await ui.top();
  await page.run(() => { window.walked = new Set(); });
  const bad = [];
  let last;
  for (let i = 0; i < 260; i++) {
    await ui.key('Tab');
    const r = await page.run(() => {
      const el = document.activeElement;
      if (el === document.body || window.walked.has(el)) return null;
      window.walked.add(el);
      const box = (el.tagName === 'INPUT' && el.closest('.quick-row,.date-face,.part-face,.btn.file,.pick-row')) || (el.matches('.segmented input,.cat input,.dot input') ? el.nextElementSibling : el);
      const zone = el.tagName === 'INPUT' ? el.closest('label') ?? box : box;
      const b = zone.getBoundingClientRect();
      const name = `${el.tagName}#${el.id}.${el.className} “${(el.ariaLabel ?? el.textContent).trim().slice(0, 30)}”`;
      const cs = getComputedStyle(box);
      const out = [];
      if (cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) < 2) out.push(`không thấy viền tiêu điểm: ${name}`);
      const spots = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.15], [0.5, 0.85]].map(([x, y]) => [b.left + b.width * x, b.top + b.height * y]).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
      const seen = spots.filter(([x, y]) => { const hit = document.elementFromPoint(x, y); return hit && (zone.contains(hit) || hit.contains(zone)); }).length;
      if (!seen) out.push(`có tiêu điểm nhưng bị che hoặc ngoài màn hình: ${name}`);
      return out;
    });
    if (!r) break;
    last = i;
    bad.push(...r);
  }
  const missed = await page.run(() => [...document.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex="0"]')]
    .filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.disabled && e.tabIndex >= 0 && !e.closest('[inert]') && !window.walked.has(e) && !(e.type === 'radio' && [...window.walked].some((x) => x.name === e.name)))
    .map((e) => `Tab không tới được: ${e.tagName}#${e.id}.${e.className} “${e.textContent.trim().slice(0, 30)}”`));
  report(where, [...bad, ...(last < 259 ? missed : [])]);
}

/** Mở bằng phím, tiêu điểm vào trong, Tab và Shift+Tab không ra ngoài, Esc đóng và trả tiêu điểm về nút đã mở. */
async function trap(page, ui, where, opener) {
  await page.wait(`${where}: ${opener}`, (s) => !!document.querySelector(s), opener);
  await page.run((s) => document.querySelector(s).focus(), opener);
  const from = await ui.at();
  await ui.key('Enter');
  await page.wait(`hộp thoại ${where}`, () => !!document.querySelector('dialog[open]'));
  await sleep(80);
  const inside = () => page.run(() => [...document.querySelectorAll('dialog[open]')].at(-1)?.contains(document.activeElement));
  expect(where, await inside(), 'mở hộp thoại mà tiêu điểm ở ngoài');
  for (const shift of [false, true]) {
    const n = await page.run(() => document.querySelectorAll('dialog[open] :is(a,button,input,select)').length);
    for (let i = 0; i < Math.min(n + 2, 45); i++) { await ui.key('Tab', { shift }); if (!await inside()) { report(where, [`${shift ? 'Shift+Tab' : 'Tab'} ra khỏi hộp thoại sau ${i + 1} lần bấm`]); break; } }
  }
  await ui.key('Escape');
  await page.wait(`đóng ${where}`, () => !document.querySelector('dialog[open]'));
  await sleep(40);
  const to = await ui.at();
  expect(where, to === from, `đóng hộp thoại, tiêu điểm về “${to}” chứ không phải “${from}”`);
}

async function keyboard(page, ui) {
  const notLost = async (where) => expect(where, !(await ui.is('body')), 'mất tiêu điểm (về đầu trang) sau thao tác');
  const total = () => page.run(async () => (await (await import('./js/api.js')).api.transactions({ limit: 1 })).total);
  const toastGone = () => page.wait('thông báo đóng', () => !document.querySelector('.toast'));
  await ui.size(1280, 900);
  await ready(page);
  // Khoản đầu tiên, từ đầu trang, chỉ bằng phím.
  await ui.top();
  await ui.key('Tab');
  expect('link bỏ qua', await ui.is('.skip'), 'Tab đầu tiên không phải link tới nội dung chính');
  await ui.key('Enter');
  expect('link bỏ qua', await ui.is('#main'), 'link bỏ qua không đưa tiêu điểm vào nội dung');
  expect('ghi khoản đầu tiên', await ui.tabTo('#first') >= 0, 'không Tab tới được ô ghi khoản đầu tiên');
  await ui.type('cà phê 35k');
  await page.run(() => { window.heard = []; new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) window.heard.push(n.textContent); }).observe(document.getElementById('toasts'), { childList: true, subtree: true }); });
  await ui.key('Enter');
  await until('đã ghi', async () => (await total()) === 1);
  await page.wait('thông báo', () => !!document.querySelector('.undoable'));
  await notLost('sau khi ghi khoản đầu tiên');
  await sleep(400);
  const heard = await page.run(() => window.heard);
  expect('vùng thông báo', heard.length === 1 && /35\.000/.test(heard[0]), `một lần ghi phải đọc đúng một lần, đã thấy: ${JSON.stringify(heard)}`);
  const live = (await axTree(page)).find((n) => n.role === 'status' && n.props.live === 'polite' && n.props.atomic === false);
  expect('vùng thông báo', !!live, 'vùng thông báo phải là status, polite, không atomic (nếu không, mỗi thông báo mới làm đọc lại các thông báo cũ)');
  // Hết giờ mà chưa đụng chuột thì lời mời hoàn tác vẫn còn, Tab tới được và Ctrl+Z chạy.
  await sleep(6500);
  expect('thông báo có nút', await page.run(() => !!document.querySelector('.undoable')), 'thông báo Hoàn tác tự mất trước khi người dùng bàn phím kịp tới');
  expect('thông báo có nút', await ui.tabTo('.undoable .btn', 120) >= 0, 'không Tab tới được nút trong thông báo');
  await ui.key('z', { ctrl: true });
  await until('đã hoàn tác', async () => (await total()) === 0);
  await sleep(300);
  await notLost('sau Ctrl+Z');

  // Phím N, rồi đi hết form: số tiền, loại, danh mục, ghi chú, ngày, lưu.
  await page.run(() => document.querySelector('h1').focus());
  await ui.key('n');
  await page.wait('form', () => !!document.querySelector('dialog[open] .save'));
  await ui.type('120');
  expect('form ghi khoản', await ui.tabTo('.zeros', 5) >= 0, 'không tới được nút 000');
  await ui.key('Enter');
  expect('form ghi khoản', await ui.tabTo('input[value=expense]') >= 0, 'không tới được nút Chi/Thu');
  await ui.key('ArrowRight');
  await ui.key('ArrowLeft');
  expect('form ghi khoản', await ui.tabTo('.cat input') >= 0, 'không tới được lưới danh mục');
  await ui.key('ArrowRight');
  await ui.key('ArrowRight');
  const picked = await page.run(() => document.querySelector('.cat input:checked')?.value);
  expect('form ghi khoản', !!picked, 'phím mũi tên không chọn được danh mục');
  expect('form ghi khoản', await ui.tabTo('input[type=text]:not(.money)') >= 0, 'không tới được ô ghi chú');
  await ui.type('mua qua');
  expect('form ghi khoản', await ui.tabTo('input[type=date]') >= 0, 'không tới được ô ngày');
  expect('form ghi khoản', await page.run(() => getComputedStyle(document.activeElement).opacity === '1'), 'đang gõ ngày bằng phím mà không thấy phần nào của ngày đang được sửa');
  expect('form ghi khoản', await ui.tabTo('.save') >= 0, 'không tới được nút Lưu');
  await ui.key('Enter');
  await until('đã lưu', async () => (await total()) === 1);
  const made = await page.run(async () => (await (await import('./js/api.js')).api.transactions({ limit: 1 })).items[0]);
  expect('form ghi khoản', made.amount === 120000 && String(made.category_id) === picked && made.note === 'mua qua', `khoản ghi bằng phím sai: ${JSON.stringify(made)}`);
  await page.wait('đóng form', () => !document.querySelector('dialog[open]'));
  await sleep(300);
  await notLost('sau khi lưu form');

  // Tắt được phím tắt một chữ (2.1.4).
  await ui.go('cai-dat');
  expect('phím N', await ui.tabTo('#s-hotkey') >= 0, 'không có công tắc cho phím tắt N');
  await ui.key(' ');
  await sleep(200);
  await page.run(() => document.querySelector('h1').focus());
  await ui.key('n');
  await sleep(200);
  expect('phím N', await page.run(() => !document.querySelector('dialog[open]') && !document.getElementById('add-tx').hasAttribute('aria-keyshortcuts')), 'đã tắt mà phím N vẫn mở form');

  // Sổ mẫu: đi Tab hết từng màn hình ở máy tính và điện thoại.
  await page.run(async () => { await (await import('./js/samplebook.js')).openSample(); });
  await page.wait('sổ mẫu', () => !document.getElementById('sample-strip').hidden && !!document.querySelector('.ledger'));
  for (const r of ['tong-quan', 'giao-dich', 'ngan-sach', 'danh-muc', 'vi', 'dinh-ky', 'thung-rac', 'cai-dat', 'du-lieu', 'nhap-sao-ke']) {
    for (const [w, h] of [[1280, 700], [390, 700]]) { await ui.size(w, h); await ui.go(r); await walk(page, ui, `Tab qua ${r}/${w}`); }
  }
  await ui.size(1280, 900);
  for (const [route, ...openers] of [['tong-quan', '#pick-month', '#add-tx', '#view .tx-main'], ['giao-dich', '#f-open', '#view .tx-main', '#view li:nth-child(2) .tx-main'], ['ngan-sach', '#b-total', '.budget', '.free .btn'],
    ['danh-muc', '.cat-list button', '#add-cat', '#c-order'], ['vi', '#w-more-1', '#w-add', '#w-order'], ['dinh-ky', '.rule', '#r-add', '.act-list .btn', '.act-list .btn:nth-child(3)'], ['thung-rac', '.act-list .danger-text', '#t-empty']]) {
    await ui.go(route);
    for (const o of openers) await trap(page, ui, `${route} ${o}`, o);
  }

  // Biểu đồ cột: mũi tên đọc từng tháng qua aria-valuetext, Esc ẩn chú thích.
  await ui.go('tong-quan');
  await page.wait('biểu đồ', () => !!document.querySelector('.chart svg'));
  expect('biểu đồ', await ui.tabTo('.chart', 120) >= 0, 'không Tab tới được biểu đồ');
  // DevTools trả aria-valuetext rỗng, nên vai trò và tên lấy từ cây accessibility còn câu đọc lấy từ thuộc tính.
  const slider = async () => ({ ...(await axTree(page)).find((n) => n.role === 'slider'), text: await page.run(() => document.activeElement.getAttribute('aria-valuetext')) });
  const one = await slider();
  await ui.key('ArrowLeft');
  const two = await slider();
  expect('biểu đồ', two.name && /Thu .*Chi .*Còn lại/.test(two.text) && one.text !== two.text, `mũi tên không đổi nội dung đọc: ${JSON.stringify([one, two])}`);
  await ui.key('Escape');
  expect('biểu đồ', await page.run(() => document.querySelector('.tip').hidden), 'Esc không ẩn chú thích');

  // Chọn nhiều không cần giữ lâu; xoá, hoàn tác; xoá một dòng thì tiêu điểm sang dòng kế.
  await ui.go('giao-dich');
  const before = await total();
  await page.run(() => document.getElementById('pick-start').focus());
  await ui.key('Enter');
  expect('chọn nhiều', await ui.is('.pick-row input'), 'bấm Chọn xong tiêu điểm không vào danh sách');
  await ui.key(' ');
  await ui.key('Tab');
  await ui.key(' ');
  expect('chọn nhiều', await ui.tabTo('.pick-tools .btn', 120) >= 0, 'không tới được thanh việc');
  await ui.key('Enter');
  await until('đã xoá hai khoản', async () => (await total()) === before - 2);
  await sleep(300);
  await notLost('sau khi xoá nhiều khoản');
  await ui.key('z', { ctrl: true });
  await until('đã hoàn tác', async () => (await total()) === before);
  await sleep(300);
  await notLost('sau khi hoàn tác xoá nhiều');
  await page.run(() => document.querySelectorAll('.tx-tools .iconbtn:last-child')[2].focus());
  await ui.key('Enter');
  await until('đã xoá', async () => (await total()) === before - 1);
  await sleep(300);
  expect('xoá một khoản', await ui.is('.tx-main'), `tiêu điểm không sang dòng kế: ${await ui.at()}`);
  // Esc đóng thông báo; chạm chuột ra ngoài sau khi hết giờ cũng đóng.
  await ui.key('Escape');
  await toastGone();
  await page.run(async () => { const { button, toast } = await import('./js/ui.js'); toast('thử', 'ok', [button('A', () => {})], 60); });
  await sleep(200);
  expect('thông báo có nút', await page.run(() => !!document.querySelector('.toast')), 'thông báo có nút tự mất khi hết giờ');
  for (const type of ['mousePressed', 'mouseReleased']) await page.call('Input.dispatchMouseEvent', { type, x: 5, y: 5, button: 'left', clickCount: 1 });
  await toastGone();
  // Thông báo lúc hộp thoại đang mở phải nằm trong hộp thoại; ngoài đó bị khoá.
  await page.click('#add-tx');
  await page.wait('form', () => !!document.querySelector('dialog[open]'));
  await page.run(async () => { (await import('./js/ui.js')).toast('lỗi khi hộp thoại đang mở', 'bad'); });
  const said = (await axTree(page)).some((n) => n.role === 'StaticText' && n.name === 'lỗi khi hộp thoại đang mở');
  expect('thông báo trong hộp thoại', said, 'thông báo hiện lúc hộp thoại đang mở không có trong cây accessibility');
  await ui.close();

  // Lọc, phân trang, sắp xếp, ngân sách, thùng rác: sau mỗi việc tiêu điểm vẫn ở chỗ có nghĩa.
  await ui.go('giao-dich?all=1');
  await page.run(() => document.getElementById('c-out').focus());
  await ui.key('Enter');
  await sleep(200);
  expect('lọc', await ui.is('#c-out[aria-pressed=true]'), `bấm lọc xong tiêu điểm ở ${await ui.at()}`);
  await page.run(() => document.getElementById('pg-next').focus());
  await ui.key('Enter');
  await sleep(300);
  await notLost('sau khi sang trang');
  await ui.go('vi');
  await page.run(() => document.getElementById('w-order').focus());
  await ui.key('Enter');
  await page.wait('sắp xếp', () => !!document.querySelector('.order-list'));
  await ui.key('Enter');
  const moved = await page.run(() => [document.querySelector('dialog .sr[role=status]').textContent, document.activeElement.ariaLabel]);
  expect('sắp xếp ví', /vị trí 2 trên 3/.test(moved[0]) && /xuống|lên/.test(moved[1]), `đưa xuống bằng phím: ${JSON.stringify(moved)}`);
  expect('sắp xếp ví', await ui.tabTo('.save') >= 0, 'không tới được nút lưu thứ tự');
  await ui.key('Enter');
  await page.wait('đã đóng', () => !document.querySelector('dialog[open]'));
  await sleep(300);
  await notLost('sau khi sắp xếp ví');
  await ui.go('ngan-sach');
  await page.run(() => document.querySelector('.budget').focus());
  await ui.key('Enter');
  await page.wait('hạn mức', () => !!document.querySelector('dialog[open]'));
  await ui.key('Enter');
  await page.wait('đã đóng', () => !document.querySelector('dialog[open]'));
  await sleep(300);
  await notLost('sau khi sửa hạn mức');
  await ui.go('thung-rac');
  await page.run(() => document.querySelector('.act-list [id^=t-back]').focus());
  await ui.key('Enter');
  await sleep(500);
  await notLost('sau khi khôi phục từ thùng rác');
  await ui.go('dinh-ky');
  await page.run(() => document.querySelector('.act-list [id^=p-ok]').focus());
  await ui.key('Enter');
  await sleep(500);
  await notLost('sau khi xác nhận khoản định kỳ');
  // Đổi ngôn ngữ: thuộc tính lang đổi theo, tiêu điểm còn ở ô chọn.
  await ui.go('cai-dat');
  await page.run(() => document.getElementById('s-lang').focus());
  await ui.fill('#s-lang', 'en');
  await sleep(300);
  expect('đổi ngôn ngữ', await page.run(() => document.documentElement.lang === 'en' && document.title.startsWith('Settings') && document.activeElement.id === 's-lang'), 'lang, tiêu đề trang hoặc tiêu điểm không đúng sau khi đổi ngôn ngữ');
}

/* ---------- Chế độ hiển thị ---------- */
async function modes(page, ui) {
  await ready(page);
  await page.click('.welcome-more .btn.wide');
  await page.wait('sổ mẫu', () => !!document.querySelector('.ledger'));
  // Phóng to 200% trên màn hình 1280px.
  await ui.size(1280, 900, { zoom: 2 });
  for (const r of ['tong-quan', 'giao-dich', 'ngan-sach', 'danh-muc', 'vi', 'dinh-ky', 'thung-rac', 'cai-dat', 'nhap-sao-ke']) { await ui.go(r); report(`${r}/phóng 200%`, await page.run(reflow)); }
  // Giảm chuyển động: không còn hoạt ảnh nào chạy, kể cả lúc mở hộp thoại và vừa ghi.
  await ui.size(1280, 900);
  await ui.go('tong-quan');
  await ui.fill('#quick', 'trà 20k');
  await page.run(() => document.querySelector('.quick').requestSubmit());
  await page.wait('vệt bút dạ', () => !!document.querySelector('.stroke'));
  await page.click('#add-tx');
  await page.wait('form', () => !!document.querySelector('dialog[open]'));
  expect('giảm chuyển động', await page.run(() => document.getAnimations().length === 0), 'vẫn còn hoạt ảnh khi máy đặt giảm chuyển động');
  // Màu tương phản cao: thứ đang chọn vẫn phải khác thứ không chọn.
  await ui.size(1280, 900, { more: [{ name: 'forced-colors', value: 'active' }] });
  await page.click('dialog[open] .cat input');
  const differs = (sel, other) => page.run((a, b) => {
    const look = (s) => { const c = getComputedStyle(document.querySelector(s)); return [c.backgroundColor, c.borderTopColor, c.outlineStyle, c.textDecorationLine].join(); };
    return look(a) !== look(b);
  }, sel, other);
  expect('màu tương phản cao', await differs('.segmented input:checked + span', '.segmented input:not(:checked) + span'), 'không phân biệt được Chi/Thu đang chọn');
  expect('màu tương phản cao', await differs('.cat input:checked + .cat-face', '.cat input:not(:checked) + .cat-face'), 'không phân biệt được danh mục đang chọn');
  if (process.env.A11Y_SHOTS) await page.shot(join(process.env.A11Y_SHOTS, 'hc-form.png'));
  await ui.close();
  expect('màu tương phản cao', await differs('#nav a.on', '#nav a:not(.on)'), 'không phân biệt được mục đang mở');
  if (process.env.A11Y_SHOTS) await page.shot(join(process.env.A11Y_SHOTS, 'hc-dash.png'));
}

/** Màn hình cứu dữ liệu: sổ bản cũ nâng cấp hỏng (cùng cách làm hỏng với browser.mjs). */
async function rescue() {
  const host = await staticHost(publicOf('3dd1950'));
  let page = await openPage(host.url);
  await ready(page);
  await page.run(async () => {
    await (await import('./js/api.js')).api.createTransaction({ date: '2026-01-15', type: 'expense', amount: 45000, category_id: 1, note: '' });
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
  });
  await page.close();
  host.root = NEW;
  page = await openPage(host.url, { before: 'let n = 0; const real = crypto.randomUUID.bind(crypto); crypto.randomUUID = () => { if (++n > 9) throw new Error("hỏng có chủ ý"); return real(); };' });
  const ui = tools(page, 'vi');
  await page.wait('màn hình lỗi', () => document.body.dataset.screen === 'error');
  expect('nâng cấp hỏng', await ui.is('h1'), `tiêu điểm không ở câu báo lỗi: ${await ui.at()}`);
  await ui.scan('nâng cấp hỏng');
  await walk(page, ui, 'Tab qua màn hình nâng cấp hỏng');
  expect('nâng cấp hỏng', await page.run(() => /Tải dữ liệu cũ về máy/.test(document.getElementById('view').textContent)), 'không có nút lấy dữ liệu cũ');
  await page.close();
}

/* ---------- Chạy ---------- */
const only = process.env.A11Y_ONLY?.split(',');
const run = async (name, fn) => {
  if (only && !only.includes(name)) return;
  const t0 = Date.now();
  try { await fn(); console.log(`• ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); } catch (e) { report(name, [`kịch bản dừng giữa chừng: ${e.stack}`]); }
};
const openPage = await startChrome();
const fresh = async (lang, opts) => { const host = await staticHost(NEW); const page = await openPage(host.url, { lang: lang === 'en' ? 'en-US' : 'vi-VN', ...opts }); page.shot = async (f) => writeFileSync(f, Buffer.from((await page.call('Page.captureScreenshot', { format: 'png' })).data, 'base64')); return [page, tools(page, lang), host]; };
for (const lang of ['vi', 'en']) {
  await run(`mẫu-${lang}`, async () => { const [page, ui] = await fresh(lang); await sweepSample(page, ui); report(`mẫu-${lang}`, page.errors); await page.close(); });
  await run(`thật-${lang}`, async () => { const [page, ui] = await fresh(lang); await sweepReal(page, ui); report(`thật-${lang}`, page.errors); await page.close(); });
}
await run('phím', async () => { const [page, ui] = await fresh('vi'); await keyboard(page, ui); report('phím', page.errors); await page.close(); });
await run('chế-độ', async () => { const [page, ui] = await fresh('vi'); await modes(page, ui); report('chế-độ', page.errors); await page.close(); });
await run('cứu', rescue);
await finish();
for (const [text, where] of problems) console.log(`✖ ${text}\n    ở: ${[...new Set(where)].slice(0, 5).join('; ')}${where.length > 5 ? ` và ${where.length - 5} nơi nữa` : ''}`);
console.log(`${checks} phép kiểm, ${problems.size} lỗi`);
process.exit(problems.size ? 1 : 0);
