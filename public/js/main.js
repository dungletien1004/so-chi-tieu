import { api, connect } from './api.js';
import { h } from './dom.js';
import { t } from './i18n.js';
import { parseHash } from './nav.js';
import { paintShell, wireShell } from './prefs.js';
import { createQuickBar } from './quick.js';
import { today } from './format.js';
import { settings } from './settings.js';
import { changed, runDue } from './store.js';
import { openTxForm } from './txform.js';
import { button, closeAllDialogs, confirmDialog, download, errorState, errorText, toast } from './ui.js';
import { budgets } from './views/budgets.js';
import { categories } from './views/categories.js';
import { dashboard } from './views/dashboard.js';
import { data } from './views/data.js';
import { transactions } from './views/transactions.js';

const ROUTES = {
  'tong-quan': [dashboard, 'Tổng quan'],
  'giao-dich': [transactions, 'Giao dịch'],
  'ngan-sach': [budgets, 'Ngân sách'],
  'danh-muc': [categories, 'Danh mục'],
  'du-lieu': [data, 'Dữ liệu'],
};
const QUICK = ['tong-quan', 'giao-dich'];
const main = document.getElementById('main');
const view = document.getElementById('view');
const slot = document.getElementById('quick-slot');
let bar = null;
let barKey = '';
let current = null;
let ctl = null;

/** Thanh nhập nhanh sống qua các lần dựng lại màn hình; chỉ tạo mới khi đổi ngôn ngữ hoặc tiền tệ. */
function placeBar(route) {
  slot.hidden = !QUICK.includes(route);
  const key = `${settings.lang}/${settings.currency}`;
  if (bar && key === barKey) return;
  barKey = key;
  bar = createQuickBar();
  slot.replaceChildren(bar.el);
}

/** Vị trí của dòng giao dịch đang có tiêu điểm, để dòng đó bị xoá thì chuyển sang dòng kế. */
const rowIndex = (el) => [...view.querySelectorAll('.tx')].indexOf(el?.closest('.tx'));

async function show() {
  let { route, params } = parseHash();
  if (!ROUTES[route]) route = 'tong-quan';
  const [render, title] = ROUTES[route];
  const moved = route !== current;
  ctl?.abort();
  const { signal } = (ctl = new AbortController());

  for (const a of document.querySelectorAll('#nav a')) {
    if (a.getAttribute('href') === `#/${route}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = `${t(title)} | ${t('Sổ Chi Tiêu')}`;
  view.setAttribute('aria-busy', 'true');
  // Chỉ hiện "đang tải" khi thật sự chậm, để không nháy ở mỗi lần chuyển màn hình.
  const slow = moved && setTimeout(() => view.replaceChildren(h('p', { class: 'loading', role: 'status' }, t('Đang mở…'))), 180);
  const openNew = params.moi !== undefined;
  if (openNew) history.replaceState(null, '', `#/${route}`);

  let node;
  try {
    node = await render(params, signal);
  } catch (e) {
    if (signal.aborted) return;
    if (e.name !== 'ApiError') console.error(e);
    node = errorState(e.name === 'ApiError' ? e : new Error(t('Màn hình này gặp lỗi. Hãy thử lại.')), () => show());
  } finally {
    clearTimeout(slow);
  }
  if (signal.aborted) return;
  const active = document.activeElement;
  const inView = view.contains(active);
  const row = rowIndex(active);
  const scroll = window.scrollY;
  const first = current === null;
  view.replaceChildren(node);
  view.removeAttribute('aria-busy');
  current = route;
  placeBar(route);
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
  if (openNew) openTxForm(null, { type: { chi: 'expense', thu: 'income' }[params.moi] });
}

function wire() {
  addEventListener('hashchange', () => { closeAllDialogs(); show(); });
  // Để ứng dụng mở qua đêm rồi quay lại thì đã sang ngày mới.
  document.addEventListener('visibilitychange', async () => { if (!document.hidden && api && await catchUp()) changed(); });
  addEventListener('data-changed', () => { bar?.outdated(); if (api) show(); });
  document.getElementById('add-tx').addEventListener('click', () => openTxForm());
  document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target.closest?.('input,select,textarea,dialog')) return;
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
  const slow = setTimeout(() => view.replaceChildren(h('p', { class: 'loading', role: 'status' }, t('Đang mở…'))), 400);
  try {
    if (await connect(options)) {
      await catchUp();
      clearTimeout(slow);
      await show();
      if (api.mode === 'local') serviceWorker();
      return;
    }
    clearTimeout(slow);
    view.replaceChildren(errorState(
      new Error(t('Không kết nối được với máy chủ. Kiểm tra cửa sổ đang chạy Sổ Chi Tiêu còn mở không, rồi thử lại.')), () => start(),
      button(t('Dùng sổ riêng trong trình duyệt'), () => confirmDialog({
        title: t('Chuyển sang sổ trong trình duyệt?'),
        message: h('p', {}, t('Đây là một sổ khác, không có dữ liệu trên máy chủ. Dữ liệu trên máy chủ vẫn còn nguyên và sẽ hiện lại khi máy chủ chạy.')),
        confirmLabel: t('Chuyển'), busyLabel: t('Đang mở…'), action: () => connect({ forceLocal: true }),
      }).then(async (ok) => { if (ok) { await catchUp(); show(); } }))));
  } catch (e) {
    clearTimeout(slow);
    if (e.name !== 'ApiError') console.error(e);
    view.replaceChildren(errorState(e, () => start(options),
      // Không nâng cấp được sổ bản cũ: cho người dùng lấy dữ liệu ra ngay.
      e.rescue && button(t('Tải dữ liệu cũ về máy'), async () => {
        try { download(await e.rescue(), `sochitieu-${today()}.json`); } catch (x) { console.error(x); toast(errorText(e), 'bad'); }
      })));
  }
  view.removeAttribute('aria-busy');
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
