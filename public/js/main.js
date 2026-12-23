import { api, connect } from './api.js';
import { h } from './dom.js';
import { t } from './i18n.js';
import { parseHash } from './nav.js';
import { paintShell, wireShell } from './prefs.js';
import { openTxForm } from './txform.js';
import { button, closeAllDialogs, confirmDialog, errorState, toast } from './ui.js';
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
const main = document.getElementById('main');
let current = null;
let ctl = null;

async function show({ keepScroll = false } = {}) {
  let { route, params } = parseHash();
  if (!ROUTES[route]) route = 'tong-quan';
  const [view, title] = ROUTES[route];
  const moved = route !== current;
  ctl?.abort();
  const { signal } = (ctl = new AbortController());

  for (const a of document.querySelectorAll('#nav a')) {
    if (a.getAttribute('href') === `#/${route}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = `${t(title)} | ${t('Sổ Chi Tiêu')}`;
  main.setAttribute('aria-busy', 'true');
  // Chỉ hiện "đang tải" khi thật sự chậm, để không nháy ở mỗi lần chuyển màn hình.
  const slow = moved && setTimeout(() => main.replaceChildren(h('p', { class: 'loading', role: 'status' }, t('Đang mở…'))), 180);
  const openNew = params.moi !== undefined;
  if (openNew) history.replaceState(null, '', `#/${route}`);

  let node;
  try {
    node = await view(params, signal);
  } catch (e) {
    if (signal.aborted) return;
    if (e.name !== 'ApiError') console.error(e);
    node = errorState(e.name === 'ApiError' ? e : new Error(t('Màn hình này gặp lỗi. Hãy thử lại.')), () => show());
  } finally {
    clearTimeout(slow);
  }
  if (signal.aborted) return;
  const active = document.activeElement;
  const focusId = main.contains(active) ? active.id : '';
  const first = current === null;
  main.replaceChildren(node);
  main.removeAttribute('aria-busy');
  current = route;
  if (moved) {
    if (!keepScroll) window.scrollTo(0, 0);
    if (!first) main.querySelector('h1')?.focus({ preventScroll: true });
  } else if (focusId || document.activeElement === document.body) {
    // Dựng lại cùng màn hình: trả tiêu điểm về chỗ cũ, mất chỗ thì về tiêu đề.
    (focusId && document.getElementById(focusId) || main.querySelector('h1'))?.focus({ preventScroll: true });
  }
  if (openNew) openTxForm();
}

function wire() {
  addEventListener('hashchange', () => { closeAllDialogs(); show(); });
  addEventListener('data-changed', () => { if (api) show({ keepScroll: true }); });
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
  main.setAttribute('aria-busy', 'true');
  try {
    if (await connect(options)) {
      await show();
      if (api.mode === 'local') serviceWorker();
      return;
    }
    main.replaceChildren(errorState(
      new Error(t('Không kết nối được với máy chủ. Kiểm tra cửa sổ đang chạy Sổ Chi Tiêu còn mở không, rồi thử lại.')), () => start(),
      button(t('Dùng sổ riêng trong trình duyệt'), () => confirmDialog({
        title: t('Chuyển sang sổ trong trình duyệt?'),
        message: h('p', {}, t('Đây là một sổ khác, không có dữ liệu trên máy chủ. Dữ liệu trên máy chủ vẫn còn nguyên và sẽ hiện lại khi máy chủ chạy.')),
        confirmLabel: t('Chuyển'), busyLabel: t('Đang mở…'), action: () => connect({ forceLocal: true }),
      }).then((ok) => { if (ok) show(); }))));
  } catch (e) {
    if (e.name !== 'ApiError') console.error(e);
    main.replaceChildren(errorState(e, () => start(options)));
  }
  main.removeAttribute('aria-busy');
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
  // Xin trình duyệt đừng tự dọn dữ liệu khi máy thiếu dung lượng.
  navigator.storage?.persist?.().catch(() => {});
}

paintShell();
wireShell();
wire();
start();
