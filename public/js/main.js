import { api, connect, inSample } from './api.js';
import { h } from './dom.js';
import { t } from './i18n.js';
import { markNav, menuItem } from './menu.js';
import { parseHash } from './nav.js';
import { paintShell, wireShell } from './prefs.js';
import { createQuickBar } from './quick.js';
import { closeSample } from './samplebook.js';
import { settings } from './settings.js';
import { forget } from './store.js';
import { openTxForm } from './txform.js';
import { button, closeAllDialogs, confirmDialog, errorState, toast } from './ui.js';
import { budgets } from './views/budgets.js';
import { categories } from './views/categories.js';
import { dashboard } from './views/dashboard.js';
import { data } from './views/data.js';
import { more } from './views/more.js';
import { settingsView } from './views/settings.js';
import { transactions } from './views/transactions.js';

// Tên, biểu tượng và vị trí trong thanh điều hướng nằm ở menu.js.
const VIEWS = {
  'tong-quan': dashboard,
  'giao-dich': transactions,
  'ngan-sach': budgets,
  them: more,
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

async function show() {
  let { route, params } = parseHash();
  if (!VIEWS[route]) route = 'tong-quan';
  ctl?.abort();
  const { signal } = (ctl = new AbortController());

  markNav(route);
  document.title = `${menuItem(route).label()} | ${t('Sổ Chi Tiêu')}`;
  view.setAttribute('aria-busy', 'true');
  // Chỉ hiện "đang tải" khi thật sự chậm, để không nháy ở mỗi lần chuyển màn hình. Trang giấy trống giữ sẵn chỗ cho nội dung.
  const slow = current !== route && current !== 'welcome' && setTimeout(() => view.replaceChildren(h('div', { class: 'paper blank', role: 'status' }, h('span', { class: 'sr' }, t('Đang mở…')))), 180);
  const openNew = params.moi !== undefined;
  if (openNew) history.replaceState(null, '', `#/${route}`);

  let node;
  try {
    node = await VIEWS[route](params, signal);
  } catch (e) {
    if (signal.aborted) return;
    if (e.name !== 'ApiError') console.error(e);
    node = errorState(e.name === 'ApiError' ? e : new Error(t('Màn hình này gặp lỗi. Hãy thử lại.')), () => show());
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
  current = screen;
  placeBar(screen);
  bar.refresh();
  if (moved) {
    window.scrollTo(0, 0);
    if (!first) view.querySelector('h1')?.focus({ preventScroll: true });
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
  if (openNew) openTxForm(null, { type: { chi: 'expense', thu: 'income' }[params.moi] });
}

/** Vừa mở sổ mẫu hoặc quay về sổ của mình: bắt đầu lại từ Tổng quan với dữ liệu của sổ đó. */
function bookChanged() {
  closeAllDialogs();
  forget();
  document.getElementById('sample-strip').hidden = !inSample();
  document.documentElement.classList.toggle('sampling', inSample());
  document.getElementById('toasts').replaceChildren();
  current = 'book'; // khác null để tiêu điểm chuyển về tiêu đề, khác mọi màn hình để cuộn về đầu
  history.replaceState(null, '', '#/tong-quan');
  show();
}

function wire() {
  addEventListener('hashchange', () => { closeAllDialogs(); show(); });
  addEventListener('data-changed', () => { if (api) show(); });
  addEventListener('book-changed', bookChanged);
  document.getElementById('sample-close').addEventListener('click', closeSample);
  document.getElementById('add-tx').addEventListener('click', () => openTxForm());
  document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target.closest?.('input,select,textarea,dialog')) return;
    e.preventDefault();
    openTxForm();
  });
}

/* ---------- Khởi động ---------- */
async function start(options) {
  view.setAttribute('aria-busy', 'true');
  try {
    if (await connect(options)) {
      await show();
      if (api.mode === 'local') serviceWorker();
      return;
    }
    view.replaceChildren(errorState(
      new Error(t('Không kết nối được với máy chủ. Kiểm tra cửa sổ đang chạy Sổ Chi Tiêu còn mở không, rồi thử lại.')), () => start(),
      button(t('Dùng sổ riêng trong trình duyệt'), () => confirmDialog({
        title: t('Chuyển sang sổ trong trình duyệt?'),
        message: h('p', {}, t('Đây là một sổ khác, không có dữ liệu trên máy chủ. Dữ liệu trên máy chủ vẫn còn nguyên và sẽ hiện lại khi máy chủ chạy.')),
        confirmLabel: t('Chuyển'), busyLabel: t('Đang mở…'), action: () => connect({ forceLocal: true }),
      }).then((ok) => { if (ok) show(); }))));
  } catch (e) {
    if (e.name !== 'ApiError') console.error(e);
    view.replaceChildren(errorState(e, () => start(options)));
  }
  view.removeAttribute('aria-busy');
  document.body.dataset.screen = 'error';
}

/** Chỉ dùng ở chế độ trình duyệt; máy chủ cục bộ luôn sẵn file mới nên không cần cache. */
async function serviceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    let controlled = !!navigator.serviceWorker.controller;
    const reg = await navigator.serviceWorker.register('./sw.js');
    const offer = (worker) => {
      if (!worker || !navigator.serviceWorker.controller) return;
      toast(t('Có phiên bản mới của Sổ Chi Tiêu.'), 'ok', button(t('Cập nhật'), () => worker.postMessage('skip-waiting')));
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
