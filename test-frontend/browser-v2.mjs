// Kịch bản giao diện phiên bản 2 cho browser.mjs: ví, chuyển khoản, điều chỉnh, thùng rác, chọn nhiều, định kỳ, ngân sách, danh mục.
// Chạy y hệt ở chế độ trình duyệt và chế độ máy chủ, trên một sổ mới tinh, theo đúng thứ tự trong V2.
import assert from 'node:assert/strict';
import { until } from './chrome.mjs';

/** Công cụ thao tác như người dùng, dựng trên `page` của chrome.mjs. */
function tools(page, api) {
  const ui = {
    api: (name, ...args) => api(page, name, ...args),
    today: () => page.run(async () => (await import('./js/format.js')).today()),
    shift: (d, n) => page.run(async (x, k) => (await import('./js/format.js')).shiftDate(x, k), d, n),
    async go(route) {
      await page.run((r) => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); location.hash = `#/${r}`; }, route);
      await page.run(() => new Promise((ok) => setTimeout(ok, 120)));
      await page.wait(`màn hình ${route}`, () => !!document.querySelector('#view h1') && !document.querySelector('#view').hasAttribute('aria-busy'));
      assert.ok(!(await page.text()).includes('gặp lỗi'), route);
    },
    type: (selector, value) => page.run((s, v) => {
      const el = document.querySelector(s);
      if (!el) throw new Error(`không có ${s}`);
      el.focus();
      el.value = v;
      for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true }));
    }, selector, String(value)),
    /** Ô theo nhãn, trong hộp thoại đang mở. */
    label: (text, value) => page.run((x, v) => {
      const label = [...document.querySelectorAll('dialog[open] label')].findLast((l) => l.htmlFor && l.textContent.trim() === x && l.getClientRects().length);
      if (!label) throw new Error(`không có nhãn ${x}`);
      const el = document.getElementById(label.htmlFor);
      el.value = v;
      for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true }));
    }, text, String(value)),
    money: (v) => ui.type('dialog[open] input.money', v),
    freq: (v) => ui.type('dialog[open] .every select', v),
    async save() { await page.click('dialog[open] .save'); await page.wait('hộp thoại đóng', () => !document.querySelector('dialog[open]')); },
    dialog: () => page.wait('hộp thoại', () => !!document.querySelector('dialog[open]')),
    close: () => page.run(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())),
    undo: () => page.click('#toasts button', 'Hoàn tác'),
    seen: (text) => page.wait(text, (x) => document.body.innerText.includes(x), text),
    balance: async (name) => (await ui.api('wallets')).find((w) => w.name === name)?.balance,
    async month() { const s = await ui.api('summary', (await ui.today()).slice(0, 7)); return [s.income, s.expense]; },
  };
  return ui;
}

/** Mọi chữ người dùng đọc hoặc nghe được trong một vùng, bỏ "Ví dụ" và chữ "momo" tự gõ. */
const words = (page, root) => page.run((s) => [...document.querySelectorAll(s)].flatMap((r) => [r.innerText, ...[...r.querySelectorAll('*')].flatMap((e) => [e.getAttribute('aria-label'), e.placeholder, e.title, e.tagName === 'OPTION' && e.textContent])])
  .filter(Boolean).join('\n').replace(/ví dụ|momo/gi, ''), root);

/** Người chỉ có một ví: đi hết luồng ghi khoản, không được thấy trường hay chữ nào về ví. */
async function oneWallet(page, api) {
  const ui = tools(page, api);
  const clean = async (where, root = 'dialog') => assert.doesNotMatch(await words(page, root), /(?<!\p{L})(ví|wallet|chuyển khoản|transfer|tiền mặt|cash)(?!\p{L})/iu, where);
  await page.wait('màn hình chào', () => document.body.dataset.screen === 'welcome');
  await clean('màn hình chào', 'body');
  await ui.type('#first', 'phở 45k');
  await page.click('.first-form button[type=submit]');
  await page.wait('Tổng quan', () => document.body.dataset.screen === 'tong-quan' && !!document.querySelector('.ledger') && !!document.querySelector('#toasts .toast'));
  await ui.type('#quick', 'cà phê 35k momo');
  await clean('Tổng quan và ô nhập nhanh', '#view, #quick-slot, #toasts');
  assert.equal(await page.run(() => document.querySelectorAll('#quick-wallet, .under').length), 0);
  await page.run(() => document.getElementById('quick').form.requestSubmit());
  await until('đã ghi', async () => (await ui.api('transactions')).total === 2);
  assert.equal((await ui.api('transactions')).items[0].note, 'cà phê momo', 'một ví thì "momo" chỉ là chữ trong ghi chú');
  await page.wait('ô nhập trống lại', () => !document.getElementById('quick').value);
  await page.click('#add-tx');
  await ui.dialog();
  await clean('form ghi khoản');
  assert.equal(await page.run(() => document.querySelectorAll('dialog .segmented label').length), 2);
  await ui.money('12k');
  await page.click('dialog .cat input');
  await ui.save();
  await until('khoản thứ ba', async () => (await ui.api('transactions')).total === 3);
  const [last] = (await ui.api('transactions', { limit: 1 })).items;
  await ui.go('giao-dich');
  await clean('Giao dịch', '#view, #toasts');
  await page.click(`#tx-${last.id}`);
  await ui.dialog();
  await clean('form sửa');
  await ui.save();
  await page.click('#f-open');
  await ui.dialog();
  await clean('bảng lọc');
  await ui.close();
  await page.click('#pick-start');
  await page.wait('thanh chọn nhiều', () => !!document.querySelector('.pickbar'));
  await clean('chọn nhiều', '#view');
  await page.click('.pickbar button', 'Xong');
  await ui.go('dinh-ky');
  await page.click('#r-add');
  await ui.dialog();
  await clean('form định kỳ');
  await ui.close();
}

async function walletsAndTransfers(page, api) {
  const ui = tools(page, api);
  await ui.go('vi');
  for (const [name, start] of [['MoMo', '500k'], ['Vietcombank', '10tr']]) {
    await page.click('#w-add');
    await ui.dialog();
    await ui.label('Tên ví', name);
    await ui.money(start);
    await ui.save();
    await ui.seen(name);
  }
  await page.click('#w-add');
  await ui.dialog();
  await ui.label('Tên ví', 'MoMo');
  await page.click('dialog[open] .save');
  await page.wait('báo trùng tên ngay tại ô tên', () => document.querySelector('dialog[open] [aria-invalid=true]')?.value === 'MoMo');
  await ui.close();
  const [cash, momo, bank] = await ui.api('wallets');
  assert.deepEqual([momo.balance, bank.balance], [500000, 1e7]);

  // Sắp xếp bằng nút: tiêu điểm đi theo mục vừa dời.
  await page.click('#w-order');
  await ui.dialog();
  await page.click('.order-list li:last-child .iconbtn');
  assert.ok((await page.run(() => document.activeElement.getAttribute('aria-label'))).includes('Vietcombank'));
  await ui.save();
  await until('thứ tự mới', async () => (await ui.api('wallets')).map((w) => w.id).join() === [cash.id, bank.id, momo.id].join());

  // Ô nhập nhanh hiểu tên ví.
  const before = await ui.month();
  await ui.go('tong-quan');
  await page.wait('dòng trong các ví', () => !!document.querySelector('.under'));
  await ui.type('#quick', 'trà đá 35k momo');
  await page.wait('xem trước có ví', (id) => document.querySelector('#quick-wallet')?.value === String(id), momo.id);
  await page.run(() => document.getElementById('quick').form.requestSubmit());
  await until('trừ vào MoMo', async () => await ui.balance('MoMo') === 465000);
  assert.equal((await ui.api('transactions', { wallet_id: momo.id })).items[0].note, 'trà đá');
  assert.deepEqual(await ui.month(), [before[0], before[1] + 35000]);

  // Chuyển khoản kèm phí: phí là khoản chi riêng, tiền chuyển không vào thu chi; hoàn tác bỏ cả hai.
  const move = async () => {
    await page.wait('ô nhập trống lại', () => !document.getElementById('quick').value);
    await page.click('#add-tx');
    await ui.dialog();
    await page.click('dialog[open] .transfer input');
    await ui.money('200k');
    await ui.label('Từ ví', bank.id);
    await ui.label('Đến ví', momo.id);
    await page.click('dialog[open] button', 'Có phí chuyển?');
    await ui.label('Phí chuyển', '5k');
    await ui.save();
    await until('đã chuyển', async () => await ui.balance('Vietcombank') === 9795000 && await ui.balance('MoMo') === 665000);
    assert.deepEqual(await ui.month(), [before[0], before[1] + 40000]);
  };
  await move();
  await ui.seen('Vietcombank → MoMo');
  await ui.undo();
  await until('hoàn tác cả hai', async () => await ui.balance('Vietcombank') === 1e7 && await ui.balance('MoMo') === 465000);
  await move();

  // Sửa chuyển khoản đã có, đổi chiều.
  const [t] = (await ui.api('transactions', { type: 'transfer' })).items;
  await ui.go('giao-dich');
  await page.click(`#tx-${t.id}`);
  await ui.dialog();
  await ui.money('100k');
  await page.click('dialog[open] .wallet-pair .iconbtn');
  await ui.save();
  await until('đã sửa chuyển khoản', async () => await ui.balance('MoMo') === 365000);
  const now = (await ui.api('transactions', { type: 'transfer' })).items[0];
  assert.deepEqual([now.id, now.amount, now.wallet_id, now.to_wallet_id, now.category_id], [t.id, 100000, momo.id, bank.id, null]);

  // Điều chỉnh số dư: nhập số thật, thu chi không đổi; sửa lại được khoản điều chỉnh.
  const flat = await ui.month();
  await ui.go(`giao-dich?all=1&wallet_id=${momo.id}`);
  assert.equal(await page.run(() => document.querySelectorAll('.tx').length), 2);
  await page.click('.wallet-head button', 'Điều chỉnh số dư');
  await ui.dialog();
  await ui.money('300k');
  await ui.seen('−65.000');
  await ui.save();
  await until('khớp số thật', async () => await ui.balance('MoMo') === 300000);
  const [adj] = (await ui.api('transactions', { type: 'adjustment' })).items;
  assert.equal(adj.amount, -65000);
  await page.click(`#tx-${adj.id}`);
  await ui.dialog();
  await page.click('dialog[open] .segmented label:first-child input');
  await ui.save();
  await until('đã đổi chiều điều chỉnh', async () => await ui.balance('MoMo') === 430000);
  assert.deepEqual(await ui.month(), flat);

  // Báo cáo theo ví.
  await ui.go(`tong-quan?vi=${momo.id}`);
  assert.match(await page.run(() => document.querySelector('.ledger .expense dd').textContent), /^35\.000/);
  assert.equal(await page.run(() => !!document.querySelector('.c-budget')), false);

  // Xoá ví còn giao dịch: nói lý do; lưu trữ thì được.
  await ui.go('vi');
  await page.click(`#w-more-${momo.id}`);
  await page.click('.pick-list button', 'Sửa ví');
  await page.click('dialog[open] button', 'Xoá ví');
  await page.click('dialog[role=alertdialog] .danger');
  await page.wait('lý do', () => /còn 3 giao dịch/.test(document.querySelector('dialog[role=alertdialog] .form-error').innerText));
  await page.click('dialog[role=alertdialog] button', 'Huỷ');
  await page.wait('đóng hộp hỏi', () => !document.querySelector('dialog[role=alertdialog]'));
  await page.click('dialog[open] button', 'Lưu trữ ví');
  await page.click('dialog[role=alertdialog] .primary');
  await until('đã lưu trữ', async () => (await ui.api('wallets')).find((w) => w.id === momo.id).archived);
  await ui.seen('Đã lưu trữ');
}

async function trashAndBulk(page, api) {
  const ui = tools(page, api);
  const day = await ui.today();
  const [cash, bank] = await ui.api('wallets');
  const cats = await ui.api('categories');
  const spend = cats.filter((c) => c.type === 'expense');
  const earn = cats.find((c) => c.type === 'income');
  const add = (x) => ui.api('createTransaction', { date: day, type: 'expense', amount: 1000, category_id: spend[0].id, wallet_id: cash.id, note: 'lô', ...x });
  const list = [await add(), await add({ category_id: spend[1].id }), await add({ type: 'income', category_id: earn.id })];
  const same = async () => (await ui.api('transactions', { q: 'lô' })).items.sort((a, b) => a.id - b.id).map((x) => [x.id, x.category_id, x.wallet_id]);
  const old = JSON.stringify(await same());
  const restored = (what) => until(what, async () => JSON.stringify(await same()) === old);

  // Giữ lâu một dòng thì bắt đầu chọn, và cú nhả tay không mở form.
  await ui.go('giao-dich?q=lô');
  await page.run(async (id) => {
    const row = () => document.getElementById(`tx-${id}`);
    row().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, clientX: 5, clientY: 5 }));
    await new Promise((ok) => setTimeout(ok, 550));
    row().dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
    row().click();
  }, list[0].id);
  assert.deepEqual(await page.run((id) => [document.getElementById(`tx-${id}`).checked, !!document.querySelector('dialog[open]')], list[0].id), [true, false]);
  await page.click('.pickbar button', 'Chọn cả 3');
  await ui.seen('Đã chọn 3');

  // Lẫn thu và chi: nói rõ, cho đổi riêng khoản chi.
  await page.click('.pickbar button', 'Danh mục');
  await page.wait('giải thích', () => /2 khoản chi, 1 khoản thu/.test(document.querySelector('dialog[open]').innerText));
  await page.click('dialog[open] button', 'Chỉ đổi 2 khoản chi');
  await page.wait('danh sách danh mục', () => !!document.querySelector('.pick-list'));
  await page.run((name) => [...document.querySelectorAll('.pick-list button')].find((b) => b.textContent.includes(name)).click(), spend[2].name);
  await until('đã đổi danh mục', async () => (await same()).filter((x) => x[1] === spend[2].id).length === 2);
  await ui.undo();
  await restored('hoàn tác danh mục');

  const pickAll = async () => { await ui.go('tong-quan'); await ui.go('giao-dich?q=lô'); await page.click('#pick-start'); await page.click('.pickbar button', 'Chọn cả 3'); await ui.seen('Đã chọn 3'); };
  await pickAll();
  await page.click('.pickbar button', 'Ví');
  await page.wait('danh sách ví', () => !!document.querySelector('.pick-list'));
  await page.run((name) => [...document.querySelectorAll('.pick-list button')].find((b) => b.textContent.includes(name)).click(), bank.name);
  await until('đã đổi ví', async () => (await same()).every((x) => x[2] === bank.id));
  await ui.undo();
  await restored('hoàn tác ví');
  await pickAll();
  await page.click('.pickbar button', 'Xoá');
  await until('đã xoá', async () => !(await same()).length);
  await ui.undo();
  await restored('hoàn tác xoá');

  // Thùng rác: khôi phục, xoá hẳn, dọn sạch, và 409 khi khoản đã được nhập lại.
  await ui.api('bulkTransactions', { ids: list.map((x) => x.id), action: 'delete' });
  await ui.go('thung-rac');
  await ui.seen('Xoá hẳn sau 30 ngày');
  await page.click(`#t-back-${list[0].id}`);
  await until('đã khôi phục', async () => (await same()).length === 1);
  await page.wait('biến khỏi thùng rác', (id) => !document.getElementById(`t-back-${id}`), list[0].id);
  await page.click(`#t-del-${list[1].id}`);
  await page.click('dialog[open] .danger');
  await until('đã xoá hẳn', async () => !(await ui.api('trash')).items.some((x) => x.id === list[1].id));
  const twin = await add({ import_key: 'sao-ke-1' });
  await ui.api('deleteTransaction', twin.id);
  await ui.api('importTransactions', [{ date: day, type: 'expense', amount: 1000, category_id: spend[0].id, import_key: 'sao-ke-1' }], { force: true });
  await ui.go('tong-quan');
  await ui.go('thung-rac');
  await page.click(`#t-back-${twin.id}`);
  await page.wait('lý do không khôi phục', () => document.querySelector('.row-error:not([hidden])')?.innerText.includes('cùng dòng sao kê'));
  await page.click('#t-empty');
  await page.click('dialog[open] .danger');
  await ui.seen('Thùng rác trống');
  assert.equal((await ui.api('trash')).total, 0);
}

async function recurringRules(page, api) {
  const ui = tools(page, api);
  const day = await ui.today();
  const cat = (await ui.api('categories')).find((c) => c.name === 'Hoá đơn');
  const total = async (q) => (await ui.api('transactions', { q })).total;
  const rule = async (note) => (await ui.api('recurring')).find((r) => r.note === note);

  // Từ form ghi khoản: khoản hôm nay ghi một lần, kỳ sau mới tới lịch.
  await ui.go('tong-quan');
  await page.click('#add-tx');
  await ui.dialog();
  await ui.money('220k');
  await ui.label('Ghi chú (không bắt buộc)', 'mạng nhà');
  await ui.label('Lặp lại', 'daily');
  await page.run((id) => { if (!document.querySelector(`dialog .cat input[value='${id}']`)) document.querySelector('dialog .cat-more').click(); document.querySelector(`dialog .cat input[value='${id}']`).click(); }, cat.id);
  await ui.save();
  await until('quy tắc', async () => (await ui.api('recurring')).length === 1);
  const net = await rule('mạng nhà');
  assert.deepEqual([net.start_date, net.next_date, net.active, net.mode, await total('mạng nhà'), (await ui.api('pendingTransactions')).length], [day, await ui.shift(day, 1), true, 'confirm', 1, 0]);

  // Từ một giao dịch cũ: các kỳ đã qua không bị ghi lùi.
  const old = await ui.api('createTransaction', { date: await ui.shift(day, -20), type: 'expense', amount: 9000, category_id: cat.id, note: 'báo tuần' });
  await ui.go('giao-dich?all=1&q=báo tuần');
  await page.click(`#tx-${old.id}`);
  await page.click('dialog[open] button', 'Lặp lại');
  await page.wait('form định kỳ', () => document.querySelector('dialog[open] h2')?.textContent === 'Thêm khoản định kỳ');
  await ui.freq('weekly');
  await ui.seen('Ghi bù cả 2 kỳ trước hôm nay');
  await ui.save();
  await until('quy tắc thứ hai', async () => !!(await rule('báo tuần'))?.active);
  assert.deepEqual([(await rule('báo tuần')).next_date, await total('báo tuần')], [await ui.shift(day, 1), 1]);

  // Trả góp chờ xác nhận, bắt đầu từ trước, chọn ghi bù.
  await ui.go('dinh-ky');
  await page.click('#r-add');
  await ui.dialog();
  await ui.money('1tr');
  await ui.type('dialog[open] select[aria-label="Danh mục"]', cat.id);
  await ui.label('Ghi chú (không bắt buộc)', 'trả góp');
  await ui.freq('daily');
  await ui.label('Bắt đầu từ ngày', await ui.shift(day, -2));
  await ui.label('Kết thúc', 'count');
  await ui.label('Tổng số kỳ', '12');
  await page.click('dialog[open] label.consent input');
  await ui.save();
  await until('ba kỳ chờ', async () => (await ui.api('pendingTransactions')).length === 3);
  await ui.seen('kỳ 3/12');
  await ui.go('tong-quan');
  await page.click('a.due');
  await page.wait('danh sách chờ', () => !!document.querySelector('.pending'));
  const [first, second] = await ui.api('pendingTransactions');
  await page.click(`#p-edit-${first.id}`);
  await ui.dialog();
  await ui.money('950k');
  await ui.save();
  await until('ghi với số đã sửa', async () => (await ui.api('transactions', { q: 'trả góp' })).items[0]?.amount === 950000);
  await page.click(`#p-skip-${second.id}`);
  await page.click('dialog[open] .danger');
  await until('bỏ qua một kỳ', async () => (await ui.api('pendingTransactions')).length === 1);
  await page.wait('còn một khoản', () => document.querySelectorAll('.pending li').length === 1);
  await page.click('.pending .row-foot .btn.primary');
  await until('ghi nốt', async () => !(await ui.api('pendingTransactions')).length && await total('trả góp') === 2);

  // Tạm dừng lâu ngày rồi bật lại: hỏi, và mặc định không sinh bù.
  const auto = await ui.api('createRecurring', { type: 'expense', amount: 7, category_id: cat.id, note: 'dừng lâu', freq: 'daily', interval: 1, start_date: await ui.shift(day, -10), mode: 'auto', active: false });
  await ui.go('ngan-sach');
  await ui.go('dinh-ky');
  await page.click(`#r-on-${auto.id}`);
  await ui.seen('đã qua 10 kỳ');
  await ui.save();
  await until('chỉ ghi kỳ hôm nay', async () => await total('dừng lâu') === 1);
  assert.equal((await ui.api('transactions', { q: 'dừng lâu' })).items[0].date, day);

  // Đổi lịch của quy tắc đang chạy: không sinh khoản lùi ngày.
  const late = await ui.api('createRecurring', { type: 'expense', amount: 7, category_id: cat.id, note: 'đổi lịch', freq: 'yearly', interval: 1, start_date: await ui.shift(day, -30), mode: 'auto' });
  await ui.api('runRecurring', day);
  await ui.go('ngan-sach');
  await ui.go('dinh-ky');
  await page.click(`#r-${late.id}`);
  await ui.dialog();
  await ui.freq('daily');
  await ui.seen('Ghi bù cả 29 kỳ');
  await ui.save();
  await until('kỳ hôm nay theo lịch mới', async () => await total('đổi lịch') === 2);
  assert.equal((await rule('đổi lịch')).active, true);

  await page.click(`#r-${(await rule('trả góp')).id}`);
  await ui.dialog();
  await page.click('dialog[open] button', 'Tạm dừng');
  await until('đã tạm dừng', async () => !(await rule('trả góp')).active);
}

async function budgetsAndCategories(page, api) {
  const ui = tools(page, api);
  await ui.go('ngan-sach');
  await page.click('#b-total');
  await ui.dialog();
  await ui.money('8tr');
  await ui.save();
  await until('hạn mức tổng', async () => (await ui.api('budgetTotal')).monthly_limit === 8e6);
  await page.wait('trang vở theo hạn mức tổng', () => document.querySelector('.ledger-row dd').textContent.startsWith('8.000.000'));

  const cats = await ui.api('categories');
  const by = (name) => cats.find((c) => c.name === name);
  await ui.api('setBudget', by('Ăn uống').id, { monthly_limit: 1e6 });
  await ui.go('tong-quan');
  await page.click('#add-tx');
  await ui.dialog();
  await page.click(`dialog .cat input[value='${by('Ăn uống').id}']`);
  await page.wait('còn bao nhiêu trong hạn mức', () => /Ăn uống còn .* trong hạn mức/.test(document.querySelector('.cat-left').innerText));
  await ui.money('5tr');
  await page.wait('báo vượt', () => document.querySelector('.cat-left').classList.contains('over'));
  await ui.close();

  // Xoá danh mục chỉ còn quy tắc định kỳ dùng: nói đúng lý do đó. Còn giao dịch: mời gộp, nói rõ số lượng.
  const own = await ui.api('createCategory', { name: 'Chỉ định kỳ', type: 'expense', color: '#123456', icon: '🐶' });
  const rule = await ui.api('createRecurring', { type: 'expense', amount: 5, category_id: own.id, note: '', freq: 'yearly', interval: 1, start_date: '2099-01-01', mode: 'auto' });
  await ui.go('danh-muc');
  await page.click(`#c-edit-${own.id}`);
  await page.click('dialog[open] button', 'Xoá danh mục');
  await page.click('dialog[role=alertdialog] .danger');
  await page.wait('lý do', () => /1 khoản định kỳ dùng/.test(document.querySelector('dialog[role=alertdialog] .form-error').innerText));
  await ui.api('createTransaction', { date: '2026-01-01', type: 'expense', amount: 5, category_id: own.id });
  await ui.go('tong-quan');
  await ui.go('danh-muc');
  await page.click(`#c-edit-${own.id}`);
  await page.click('dialog[open] button', 'Gộp vào danh mục khác');
  await page.wait('hộp gộp', () => document.querySelectorAll('dialog[open]').length === 2);
  await ui.label('Gộp vào', by('Khác').id);
  const say = await page.run(() => [...document.querySelectorAll('dialog[open]')].at(-1).innerText);
  assert.ok(say.includes('1 giao dịch của “Chỉ định kỳ” sẽ chuyển sang “Khác”') && say.includes('1 khoản định kỳ cũng đổi theo'), say);
  await page.run(() => [...document.querySelectorAll('dialog[open]')].at(-1).querySelector('.save').click());
  await until('đã gộp', async () => !(await ui.api('categories')).some((c) => c.id === own.id));
  assert.equal((await ui.api('recurring')).find((r) => r.id === rule.id).category_id, by('Khác').id);

  await page.wait('đóng hết hộp', () => !document.querySelector('dialog[open]'));
  await page.click('#c-order');
  await ui.dialog();
  const first = await page.run(() => document.querySelector('.order-list .name').textContent);
  await page.click('.order-list li:first-child .iconbtn:last-child');
  await ui.save();
  await until('thứ tự mới', async () => (await ui.api('categories')).filter((c) => c.type === 'expense')[1].name === first);
  assert.equal(await page.run(async () => (await import('./js/settings.js')).settings.catOrder), 'fixed');
}

export const V2 = [
  ['người một ví ghi khoản mà không thấy gì về ví', oneWallet],
  ['ví, chuyển khoản, phí, điều chỉnh số dư, báo cáo theo ví', walletsAndTransfers],
  ['chọn nhiều có hoàn tác, thùng rác và khoản đã nhập lại', trashAndBulk],
  ['định kỳ từ form và từ giao dịch, xác nhận, bật lại, đổi lịch, không lùi ngày', recurringRules],
  ['hạn mức tổng, còn bao nhiêu trong form, gộp và sắp danh mục', budgetsAndCategories],
];
