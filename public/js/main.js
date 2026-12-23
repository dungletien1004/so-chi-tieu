import { api, connect, inSample } from './api.js';
import { h } from './dom.js';
import { percent, today } from './format.js';
import { t } from './i18n.js';
import { markNav, menuItem } from './menu.js';
import { parseHash } from './nav.js';
import { paintShell, wireShell } from './prefs.js';
import { createQuickBar } from './quick.js';
import { closeSample } from './samplebook.js';
import { settings } from './settings.js';
import { changed, forget, runDue } from './store.js';
import { openTxForm } from './txform.js';
import { button, closeAllDialogs, confirmDialog, download, dropUndo, errorState, errorText, toast, wireToasts } from './ui.js';
import { budgets } from './views/budgets.js';
import { categories } from './views/categories.js';
import { dashboard } from './views/dashboard.js';
import { data } from './views/data.js';
import { more } from './views/more.js';
import { recurring } from './views/recurring.js';
import { settingsView } from './views/settings.js';
import { transactions } from './views/transactions.js';
import { trash } from './views/trash.js';
import { wallets } from './views/wallets.js';

// Tên, biểu tượng và vị trí trong thanh điều hướng nằm ở menu.js.
const VIEWS = {
  // Chỉ nạp khi cần: màn hình này kéo theo cả thư viện đọc file.
  'nhap-sao-ke': async (...args) => (await import('./views/statement.js')).statement(...args),
  'tong-quan': dashboard,
  'giao-dich': transactions,
  'ngan-sach': budgets,
  them: more,
  vi: wallets,
  'dinh-ky': recurring,
  'thung-rac': trash,
  'danh-muc': categories,
  'du-lieu': data,
  'cai-dat': settingsView,
};
const QUICK = ['tong-quan', 'giao-dich'];
const main = document.getElementById('main');
const view = document.getElementById('view');
const slot = document.getElementById('quick-slot');
let bar = null;
let barKey = '';
let current = null;
let ctl = null;
let shownDay = ''; // màn hình đang hiện được dựng vào ngày nào

/** Thanh nhập nhanh sống qua các lần dựng lại màn hình; chỉ tạo mới khi đổi ngôn ngữ, tiền tệ hoặc đổi sổ. */
function placeBar(screen) {
  slot.hidden = !QUICK.includes(screen);
  const key = `${settings.lang}/${settings.currency}/${inSample()}`;
  if (bar && key === barKey) return;
  barKey = key;
  bar = createQuickBar();
  slot.replaceChildren(bar.el);
}

/** Vị trí của dòng giao dịch đang có tiêu điểm, để dòng đó bị xoá thì chuyển sang dòng kế. */
const rowIndex = (el) => [...view.querySelectorAll('.tx')].indexOf(el?.closest('.tx'));

/** Trang giấy trống giữ sẵn chỗ cho nội dung trong lúc chờ. */
const showBlank = () => { view.replaceChildren(h('div', { class: 'paper blank' })); say.textContent = t('Đang mở…'); };
/** Câu báo đang tải cho trình đọc màn hình; nằm ngoài #view vì vùng đang bận (aria-busy) không được đọc. */
const say = h('p', { class: 'sr', role: 'status' });
main.prepend(say);

/** Lỗi thay cho cả màn hình: câu báo lỗi là tiêu đề của trang, để có chỗ đặt tiêu điểm. */
function screenError(...args) {
  const el = errorState(...args);
  const p = el.querySelector('.empty-title');
  el.removeAttribute('role'); // tiêu điểm chuyển tới tiêu đề nên không cần vùng báo động đọc thêm lần nữa
  p.replaceWith(h('h1', { class: p.className, tabindex: '-1' }, p.textContent));
  return el;
}

async function show() {
  let { route, params } = parseHash();
  if (!Object.hasOwn(VIEWS, route)) route = 'tong-quan';
  ctl?.abort();
  const { signal } = (ctl = new AbortController());
  shownDay = today();

  markNav(route);
  document.title = `${menuItem(route).label()} | ${t('Sổ Chi Tiêu')}`;
  view.setAttribute('aria-busy', 'true');
  // Chỉ hiện "đang tải" khi thật sự chậm, để không nháy ở mỗi lần chuyển màn hình.
  const slow = current !== route && current !== 'welcome' && setTimeout(showBlank, 180);
  const openNew = params.moi !== undefined;
  if (openNew) history.replaceState(null, '', `#/${route}`);

  let node;
  try {
    node = await VIEWS[route](params, signal);
  } catch (e) {
    if (signal.aborted) return;
    if (e.name !== 'ApiError') console.error(e);
    node = screenError(e.name === 'ApiError' ? e : new Error(t('Màn hình này gặp lỗi. Hãy thử lại.')), () => show());
  } finally {
    clearTimeout(slow);
  }
  if (signal.aborted) return;
  // Màn hình chào thay cho Tổng quan khi sổ còn trống, và không có thanh điều hướng.
  const screen = node.dataset.screen || route;
  const moved = screen !== current;
  const active = document.activeElement;
  const inView = view.contains(active);
  const row = rowIndex(active);
  const scroll = window.scrollY;
  const first = current === null;
  document.body.dataset.screen = screen;
  view.replaceChildren(node);
  view.removeAttribute('aria-busy');
  say.textContent = '';
  current = screen;
  placeBar(screen);
  bar.refresh();
  if (moved) {
    window.scrollTo(0, 0);
    if (!first || node.matches('.empty')) view.querySelector('h1')?.focus({ preventScroll: true });
  } else {
    // Dựng lại cùng màn hình: giữ vị trí cuộn, trả tiêu điểm về chỗ cũ, rồi tới dòng kế, cuối cùng mới về tiêu đề.
    window.scrollTo(0, scroll);
    if (inView || document.activeElement === document.body) {
      const rows = view.querySelectorAll('.tx-main');
      (active.id && document.getElementById(active.id) || (row >= 0 && rows[Math.min(row, rows.length - 1)]) || view.querySelector('h1'))
        ?.focus({ preventScroll: true });
    }
  }
  node.onshow?.();
  if (openNew) openTxForm(null, { type: { __proto__: null, chi: 'expense', thu: 'income', chuyen: 'transfer' }[params.moi] });
}

/** Vừa mở sổ mẫu hoặc quay về sổ của mình: bắt đầu lại từ Tổng quan với dữ liệu của sổ đó. */
async function bookChanged() {
  closeAllDialogs();
  forget();
  document.getElementById('sample-strip').hidden = !inSample();
  document.documentElement.classList.toggle('sampling', inSample());
  document.getElementById('toasts').replaceChildren();
  current = 'book'; // khác null để tiêu điểm chuyển về tiêu đề, khác mọi màn hình để cuộn về đầu
  history.replaceState(null, '', '#/tong-quan');
  await catchUp();
  show();
}

/** Sang ngày mới thì "Hôm nay", số liệu cùng kỳ và form đang mở đều phải đổi theo, dù không có khoản định kỳ nào đến hạn. */
async function newDay() {
  if (document.hidden || !api || !shownDay || today() === shownDay) return;
  shownDay = today();
  window.dispatchEvent(new Event('day-changed'));
  if (await catchUp()) changed(); else show();
}

let tapped = { at: 0 };
/**
 * Bấm đúp mà cú thứ hai rơi vào một nút khác vừa hiện ra đúng chỗ đó (nút xoá của dòng kế, nút trong hộp thoại vừa mở) thì bỏ cú đó.
 * Nút cùng id vừa được dựng lại (tháng trước, trang sau) thì vẫn nhận, để bấm nhanh nhiều bước.
 */
function dropStrayTap(e) {
  if (!e.detail) return; // bàn phím
  const el = e.target.closest?.('button,a,label,summary') ?? null;
  const again = e.timeStamp - tapped.at < 500 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 8;
  if (again && el && el !== tapped.el && !(el.id && el.id === tapped.el?.id)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  tapped = { at: e.timeStamp, x: e.clientX, y: e.clientY, el };
}

function wire() {
  wireToasts();
  // Đang dùng bàn phím thì ô ngày hiện nguyên phần ngày, tháng, năm của trình duyệt để thấy đang sửa phần nào.
  addEventListener('keydown', () => { document.documentElement.dataset.keys = ''; }, true);
  addEventListener('pointerdown', () => { delete document.documentElement.dataset.keys; }, true);
  addEventListener('click', dropStrayTap, true);
  setInterval(newDay, 30000);
  addEventListener('hashchange', () => { closeAllDialogs(); if (api) show(); });
  // Để ứng dụng mở qua đêm rồi quay lại thì đã sang ngày mới.
  document.addEventListener('visibilitychange', async () => { if (!document.hidden && api && today() === shownDay && await catchUp()) changed(); });
  document.addEventListener('visibilitychange', newDay);
  addEventListener('data-changed', () => { if (api) show(); });
  addEventListener('book-changed', bookChanged);
  addEventListener('book-replaced', () => {
    const open = document.querySelector('dialog[open]');
    closeAllDialogs();
    dropUndo(); // mã khoản trong lời mời hoàn tác là của sổ cũ
    bar = null; // phần đã sửa trong thanh nhập nhanh nhớ mã danh mục, mã ví của sổ cũ
    if (open) toast(t('Sổ vừa được thay bằng dữ liệu khác ở một tab khác, nên hộp thoại đang mở đã đóng lại.'), 'bad');
  });
  document.getElementById('sample-close').addEventListener('click', closeSample);
  document.getElementById('add-tx').addEventListener('click', () => openTxForm());
  document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (settings.hotkey !== 'on' || e.target.closest?.('input,select,textarea,dialog')) return;
    e.preventDefault();
    openTxForm();
  });
}

/** Sinh khoản định kỳ đến hạn. Lỗi ở đây không được chặn người dùng mở sổ. */
async function catchUp() {
  try { return await runDue(); } catch (e) { console.error(e); toast(errorText(e), 'bad'); return 0; }
}

/* ---------- Khởi động ---------- */
async function start(options) {
  view.setAttribute('aria-busy', 'true');
  // Nâng cấp một sổ lớn có thể mất vài giây: đừng để trang trắng.
  const slow = setTimeout(showBlank, 400);
  try {
    const onprogress = (done, total) => {
      clearTimeout(slow);
      const text = (part) => t('Đang nâng cấp sổ lên bản mới: {percent}. Đừng đóng trang này.', { percent: percent(part) });
      view.replaceChildren(h('p', { class: 'loading' }, text(done / total)));
      // Phần trăm đổi liên tục nên chỉ đọc lên ở mỗi mốc 25%.
      const spoken = text(Math.floor((done / total) * 4) / 4);
      if (say.textContent !== spoken) say.textContent = spoken;
    };
    if (await connect({ ...options, onprogress })) {
      await catchUp();
      clearTimeout(slow);
      await show();
      if (api.mode === 'local') serviceWorker();
      return;
    }
    clearTimeout(slow);
    view.replaceChildren(screenError(
      new Error(t('Không kết nối được với máy chủ. Kiểm tra cửa sổ đang chạy Sổ Chi Tiêu còn mở không, rồi thử lại.')), () => start(),
      button(t('Dùng sổ riêng trong trình duyệt'), () => confirmDialog({
        title: t('Chuyển sang sổ trong trình duyệt?'),
        message: h('p', {}, t('Đây là một sổ khác, không có dữ liệu trên máy chủ. Dữ liệu trên máy chủ vẫn còn nguyên và sẽ hiện lại khi máy chủ chạy.')),
        confirmLabel: t('Chuyển'), busyLabel: t('Đang mở…'), action: () => connect({ forceLocal: true }),
      }).then(async (ok) => { if (ok) { await catchUp(); show(); } }))));
  } catch (e) {
    clearTimeout(slow);
    if (e.name !== 'ApiError') console.error(e);
    view.replaceChildren(screenError(e, () => start(options),
      // Không nâng cấp được sổ bản cũ: cho người dùng lấy dữ liệu ra ngay.
      e.rescue && button(t('Tải dữ liệu cũ về máy'), async () => {
        try { download(await e.rescue(), `sochitieu-${today()}.json`); } catch (x) { console.error(x); toast(errorText(e), 'bad'); }
      })));
  }
  say.textContent = '';
  view.removeAttribute('aria-busy');
  document.body.dataset.screen = 'error';
  view.querySelector('h1').focus({ preventScroll: true });
}

/** Chỉ dùng ở chế độ trình duyệt; máy chủ cục bộ luôn sẵn file mới nên không cần cache. */
async function serviceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    let controlled = !!navigator.serviceWorker.controller;
    const reg = await navigator.serviceWorker.register('./sw.js');
    let asked = false; // chính tab này bấm Cập nhật
    let offered = false;
    const offer = (worker) => {
      if (!worker || !navigator.serviceWorker.controller) return;
      offered = true;
      toast(t('Có phiên bản mới của Sổ Chi Tiêu.'), 'ok', button(t('Cập nhật'), () => {
        asked = true;
        if (worker.state === 'installed') worker.postMessage('skip-waiting'); else location.reload(); // tab khác đã cập nhật rồi
      }));
    };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => { if (worker.state === 'installed') offer(worker); });
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!controlled) { controlled = true; return; } // lần đầu cài, trang này đã là bản mới
      if (reloading) return;
      // Tab khác bấm Cập nhật: đừng tải lại khi ở đây đang ghi dở, chỉ mời.
      const writing = document.querySelector('dialog[open]') || document.getElementById('quick')?.value || document.body.dataset.screen === 'nhap-sao-ke';
      if (!asked && writing) { if (!offered) offer(navigator.serviceWorker.controller); return; }
      reloading = true;
      location.reload();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  } catch (e) {
    console.warn('Không đăng ký được service worker:', e);
  }
}

paintShell();
wireShell();
wire();
start();
