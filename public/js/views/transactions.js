import { api } from '../api.js';
import { h, icon } from '../dom.js';
import { addMonths, isDate, money, monthOption, monthRange, num, shortDate, thisMonth } from '../format.js';
import { t } from '../i18n.js';
import { href } from '../nav.js';
import { settings } from '../settings.js';
import { MAX_PICK, pickBar } from '../bulk.js';
import { categoriesOf, category, loadCategories, manyWallets, tryWallets, wallet } from '../store.js';
import { openTxForm } from '../txform.js';
import { button, emoji, emptyState, errorState, errorText, field, openDialog, toast } from '../ui.js';
import { adjustWallet, walletSelect } from '../walletpick.js';
import { editWallet } from './wallets.js';
import { dayGroups, spentIn } from './rows.js';

const PAGE = 50;

/** Các khoảng thời gian đặt sẵn. Không có gì trong địa chỉ thì là tháng này; "mọi lúc" phải ghi rõ bằng all=1. */
function presets() {
  const now = thisMonth();
  return {
    month: monthRange(now), last: monthRange(addMonths(now, -1)), three: { from: `${addMonths(now, -2)}-01`, to: monthRange(now).to },
    year: { from: `${now.slice(0, 4)}-01-01`, to: `${now.slice(0, 4)}-12-31` }, all: { from: '', to: '' },
  };
}
const presetNames = () => ({ month: t('Tháng này'), last: t('Tháng trước'), three: t('3 tháng gần đây'), year: t('Năm nay'), all: t('Mọi lúc'), custom: t('Tự chọn ngày') });
const presetOf = (f) => Object.entries(presets()).find(([, r]) => r.from === f.from && r.to === f.to)?.[0] || 'custom';
function rangeText(f) {
  const key = presetOf(f);
  if (key !== 'custom') return presetNames()[key];
  if (f.from === f.to) return shortDate(f.from);
  const month = f.from && f.to && monthRange(f.from.slice(0, 7));
  if (month && month.from === f.from && month.to === f.to) return f.from.slice(0, 4) === thisMonth().slice(0, 4) ? monthOption(Number(f.from.slice(5, 7))) : `${f.from.slice(5, 7)}/${f.from.slice(0, 4)}`;
  if (!f.to) return t('Từ {date}', { date: shortDate(f.from) });
  if (!f.from) return t('Đến {date}', { date: shortDate(f.to) });
  return t('{from} đến {to}', { from: shortDate(f.from), to: shortDate(f.to) });
}

function readFilter(params) {
  const from = isDate(params.from) ? params.from : '';
  const to = isDate(params.to) ? params.to : '';
  const type = ['income', 'expense', 'transfer', 'adjustment'].includes(params.type) ? params.type : '';
  return {
    ...(from || to || params.all ? { from, to } : presets().month), type, q: params.q || '',
    category_id: /^\d+$/.test(params.category_id || '') && category(Number(params.category_id)).icon !== '❔' ? params.category_id : '',
    wallet_id: wallet(Number(params.wallet_id)) ? params.wallet_id : '',
    page: Math.max(1, Number.parseInt(params.page, 10) || 1),
  };
}
const PLAIN = { type: '', category_id: '', wallet_id: '', q: '' };
const typeNames = () => ({ expense: t('Chi'), income: t('Thu'), transfer: t('Chuyển khoản'), adjustment: t('Điều chỉnh số dư', { n: 1 }) });

/* ---------- Bảng lọc ---------- */
const select = (id, options, value) => {
  const el = h('select', { id }, options.map((o) => (Array.isArray(o) ? h('option', { value: o[0] }, o[1]) : o)).filter(Boolean));
  el.value = value;
  return el;
};
/** Trả về bộ lọc mới hoặc undefined. Nút dưới cùng luôn cho biết sẽ thấy bao nhiêu khoản. */
function pickFilter(current) {
  const d = { ...current };
  const range = select('f-range', Object.entries(presetNames()), presetOf(d));
  const from = h('input', { type: 'date', value: d.from });
  const to = h('input', { type: 'date', value: d.to });
  const fTo = field(t('Đến ngày'), to);
  const dates = h('div', { class: 'dates' }, field(t('Từ ngày'), from).el, fTo.el);
  const many = manyWallets() || d.wallet_id;
  const type = select('f-type', [['', many ? t('Mọi loại') : t('Cả thu và chi')], ...Object.entries(typeNames()).slice(0, many || d.type === 'transfer' || d.type === 'adjustment' ? 4 : 2)], d.type);
  const purse = many && walletSelect(Number(d.wallet_id) || '', (v) => { d.wallet_id = v ? String(v) : ''; count(); }, { none: t('Mọi ví'), id: 'f-wallet' });
  const cat = h('div', {});
  const catField = field(t('Danh mục', { n: 1 }), h('select', { id: 'f-cat' }), { control: cat });
  const fillCats = () => {
    const part = (key, label) => (!d.type || d.type === key) && categoriesOf(key).length > 0 &&
      h('optgroup', { label }, categoriesOf(key).map((c) => h('option', { value: String(c.id) }, `${c.icon} ${c.name}`)));
    const el = select('f-cat', [['', t('Mọi danh mục')], part('expense', t('Chi')), part('income', t('Thu'))], d.category_id);
    if (el.selectedIndex < 0) el.value = d.category_id = '';
    catField.el.hidden = d.type === 'transfer' || d.type === 'adjustment';
    el.addEventListener('change', () => { d.category_id = el.value; count(); });
    cat.replaceChildren(el);
  };
  const done = h('button', { type: 'submit', class: 'btn primary save' });
  const say = h('p', { class: 'sr', role: 'status' }); // nút đổi chữ thì không tự được đọc lên
  let turn = 0;
  const wrong = () => !!(d.from && d.to && d.from > d.to);
  async function count() {
    const mine = ++turn;
    dates.hidden = range.value !== 'custom';
    fTo.setError(wrong() ? t('Ngày kết thúc phải từ ngày bắt đầu trở đi.') : '');
    done.textContent = t('Xem');
    if (wrong()) return;
    const { page, ...filter } = d;
    const r = await api.transactions({ ...filter, limit: 1 }).catch(() => null);
    if (mine !== turn || !r) return;
    done.textContent = t('Xem {count} khoản', { count: num(r.total), n: r.total });
    if (mine > 1) say.textContent = t('{count} khoản', { count: num(r.total), n: r.total });
  }
  range.addEventListener('change', () => {
    if (range.value !== 'custom') { Object.assign(d, presets()[range.value]); from.value = d.from; to.value = d.to; }
    count();
  });
  from.addEventListener('change', () => { d.from = from.value; count(); });
  to.addEventListener('change', () => { d.to = to.value; count(); });
  type.addEventListener('change', () => { d.type = type.value; fillCats(); count(); });
  fillCats();
  count();
  const ctl = openDialog({
    title: t('Lọc'), cls: 'small', light: true,
    body: h('form', { class: 'dialog-body', onsubmit: (e) => { e.preventDefault(); if (!wrong()) ctl.close(d); } },
      field(t('Khoảng thời gian'), range).el, dates, field(t('Loại'), type).el, catField.el, purse && field(t('Ví', { n: 1 }), purse).el, say,
      h('div', { class: 'actions sticky' }, button(t('Bỏ lọc'), () => ctl.close({ ...presets().month, ...PLAIN }), 'quiet'), done)),
  });
  range.focus();
  return ctl.closed;
}

/** Đầu danh sách khi đang xem một ví: số dư hiện tại và hai việc hay làm với nó. */
function walletHead(id) {
  const w = wallet(Number(id));
  return w && h('section', { class: 'card wallet-head' }, emoji(w), h('div', { class: 'grow' }, h('h2', {}, w.name), h('p', { class: `figure ${w.balance < 0 ? 'over' : ''}` }, h('span', { class: 'sr' }, `${t('Số dư')}: `), money(w.balance))),
    h('div', { class: 'actions start' }, button(t('Điều chỉnh số dư', { n: 2 }), () => adjustWallet(w.id), 'slim'), button(t('Sửa ví'), () => editWallet(w), 'quiet slim')));
}

/* ---------- Màn hình ---------- */
export async function transactions(params, signal) {
  await Promise.all([loadCategories(signal), tryWallets()]);
  const f = readFilter(params);
  const q = h('input', { type: 'search', id: 'f-q', value: f.q, placeholder: t('Tìm ghi chú'), 'aria-label': t('Tìm ghi chú'), autocomplete: 'off' });
  const chips = h('div', { class: 'filter-chips', role: 'group', 'aria-label': t('Đang lọc') });
  const open = button([icon('filter'), t('Lọc')], async () => {
    const next = await pickFilter(f);
    if (!next) return;
    Object.assign(f, next);
    q.value = f.q;
    update();
  }, '', { id: 'f-open', 'aria-haspopup': 'dialog' });
  const set = (change) => () => { Object.assign(f, change()); q.value = f.q; update(); };
  const isPlain = () => presetOf(f) === 'month' && !f.type && !f.category_id && !f.q && !f.wallet_id;
  const reset = set(() => ({ ...presets().month, ...PLAIN }));

  /* ---------- Chọn nhiều ---------- */
  let picks = null; // Map mã -> giao dịch khi đang chọn; null khi xem bình thường
  let shown = null; // kết quả đang hiện: { res, pages }
  const picking = { has: (id) => picks.has(id), toggle(tx, on) { if (on) picks.set(tx.id, tx); else picks.delete(tx.id); paintBar(); } };
  const bar = pickBar({ picked: () => [...picks.values()], wallets: manyWallets(), ondone: () => stopPicking(), onall: pickAll });
  const start = button(t('Chọn'), () => startPicking(), 'quiet slim', { id: 'pick-start', 'aria-label': t('Chọn nhiều giao dịch') });
  const allPicked = () => picks.size >= Math.min(shown.res.total, MAX_PICK);
  function paintBar() {
    const n = Math.min(shown.res.total, MAX_PICK);
    bar.paint(allPicked() ? t('Bỏ chọn hết') : t('Chọn cả {n}', { n: num(n) }));
  }
  function startPicking(tx) {
    if (!shown?.res.total) return;
    picks = new Map(tx ? [[tx.id, tx]] : []);
    node.append(bar.el);
    node.classList.add('picking');
    show(shown.res, shown.pages);
    paintBar();
    (document.getElementById(tx ? `tx-${tx.id}` : 'none') || list.querySelector('input[type=checkbox]'))?.focus({ preventScroll: true });
  }
  function stopPicking(refocus = true) {
    if (!picks) return;
    picks = null;
    bar.el.remove();
    node.classList.remove('picking');
    show(shown.res, shown.pages);
    if (refocus) start.focus({ preventScroll: true });
  }
  async function pickAll() {
    if (allPicked()) { picks.clear(); show(shown.res, shown.pages); paintBar(); return; }
    try {
      const { page, ...filter } = f;
      const all = [];
      for (;;) {
        const { items, total } = await api.transactions({ ...filter, limit: 500, offset: all.length }, signal);
        all.push(...items);
        if (!items.length || all.length >= Math.min(total, MAX_PICK)) break;
      }
      if (!picks) return;
      for (const x of all.slice(0, MAX_PICK)) picks.set(x.id, x);
      show(shown.res, shown.pages);
      paintBar();
    } catch (e) { if (!signal.aborted) toast(errorText(e), 'bad'); }
  }
  /** Giữ lâu 450ms một dòng là bắt đầu chọn từ dòng đó. */
  function longPress(el) {
    let timer;
    let held = false;
    let at;
    const stop = () => clearTimeout(timer);
    el.addEventListener('pointerdown', (e) => {
      stop();
      held = false;
      const id = !picks && e.button === 0 && Number(e.target.closest('.tx-main')?.dataset.id);
      if (!id) return;
      at = [e.clientX, e.clientY];
      timer = setTimeout(() => { held = true; navigator.vibrate?.(10); startPicking(shown.res.items.find((x) => x.id === id)); }, 450);
    });
    el.addEventListener('pointermove', (e) => { if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10) stop(); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, stop);
    // Nhả tay sau khi giữ lâu vẫn sinh ra một cú bấm: bỏ đi để không mở form hay bỏ chọn dòng vừa chọn.
    el.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } }, true);
    el.addEventListener('contextmenu', (e) => { if (matchMedia('(pointer: coarse)').matches && e.target.closest('.tx-main')) e.preventDefault(); });
  }

  function paintChips() {
    const focused = document.activeElement?.closest?.('.filter-chips') && document.activeElement.id;
    const month = presetOf(f) === 'month';
    const chip = (id, label, on, change, removable, glyph) => button([glyph && h('span', { 'aria-hidden': 'true' }, glyph), label, removable && icon('close')], set(change), 'chip',
      { id, ...(removable ? { 'aria-label': `${t('Bỏ lọc')}: ${label}` } : { 'aria-pressed': String(on) }) });
    const c = f.category_id && category(Number(f.category_id));
    const w = f.wallet_id && wallet(Number(f.wallet_id));
    head.replaceChildren(...[walletHead(f.wallet_id)].filter(Boolean));
    chips.replaceChildren(...[
      month ? chip('c-range', t('Tháng này'), true, () => presets().all) : chip('c-range', rangeText(f), true, () => presets().month, true),
      w && chip('c-wallet', w.name, true, () => ({ wallet_id: '' }), true, w.icon),
      (f.type === 'transfer' || f.type === 'adjustment') && chip('c-type', typeNames()[f.type], true, () => ({ type: '' }), true),
      chip('c-out', t('Chi'), f.type === 'expense', () => ({ type: f.type === 'expense' ? '' : 'expense', category_id: '' })),
      chip('c-in', t('Thu'), f.type === 'income', () => ({ type: f.type === 'income' ? '' : 'income', category_id: '' })),
      c && chip('c-cat', c.name, true, () => ({ category_id: '' }), true, c.icon),
    ].filter(Boolean));
    if (focused) (document.getElementById(focused) || chips.firstChild).focus();
  }

  const head = h('div', {});
  const sum = h('p', { class: 'sums', role: 'status' });
  const list = h('div', { class: 'card list' });
  longPress(list);
  let ctl = null;
  async function load(quietErrors = false) {
    ctl?.abort();
    const mine = (ctl = new AbortController());
    const stop = () => mine.abort();
    signal.addEventListener('abort', stop, { once: true });
    list.setAttribute('aria-busy', 'true');
    try {
      const { page, ...filter } = f;
      const res = await api.transactions({ ...filter, limit: PAGE, offset: (page - 1) * PAGE }, mine.signal);
      if (mine.signal.aborted) return;
      const pages = Math.max(1, Math.ceil(res.total / PAGE));
      if (page > pages) { f.page = pages; remember(); await load(quietErrors); return; }
      show(res, pages);
    } catch (e) {
      if (mine.signal.aborted) return;
      if (quietErrors) throw e;
      sum.replaceChildren();
      list.replaceChildren(errorState(e, () => load()));
    } finally {
      signal.removeEventListener('abort', stop);
      if (ctl === mine) list.removeAttribute('aria-busy');
    }
  }

  function empty() {
    if (isPlain()) {
      return h('div', {}, emptyState(t('Chưa ghi khoản nào trong {month}.', { month: monthOption(Number(f.from.slice(5, 7))).replace(/^Tháng /, 'tháng\u00a0') }), null,
        button(t('Ghi khoản mới'), () => openTxForm(), 'primary'), button(t('Xem mọi lúc'), set(() => presets().all))),
      settings.hotkey === 'on' && h('p', { class: 'hint keys-only' }, t('Nhấn N trên bàn phím để ghi nhanh.')));
    }
    return emptyState(t('Không có khoản nào khớp.'), f.q && presetOf(f) !== 'all' ? t('Đang tìm trong: {range}.', { range: rangeText(f) }) : null,
      f.q && presetOf(f) !== 'all' && button(t('Tìm trong mọi lúc'), set(() => presets().all), 'primary'), button(t('Bỏ lọc'), reset));
  }
  function show(res, pages) {
    shown = { res, pages };
    start.hidden = !res.total || !!picks;
    sum.replaceChildren(...(res.total ? [h('span', {}, t('{count} khoản', { count: num(res.total), n: res.total })),
      res.sum_income > 0 && h('span', {}, `${t('Thu')} `, h('b', {}, money(res.sum_income))),
      res.sum_expense > 0 && h('span', {}, `${t('Chi')} `, h('b', {}, money(res.sum_expense)))].filter(Boolean) : []));
    if (!res.total) { list.replaceChildren(empty()); return; }
    const step = (n, label, id) => button(label, async () => {
      f.page = Math.max(1, f.page + n); // bấm nhanh hai lần trước khi trang mới hiện
      remember();
      await load();
      window.scrollTo({ top: 0 });
      (document.getElementById(id) || list.querySelector('button'))?.focus({ preventScroll: true });
    }, '', { id, disabled: f.page + n < 1 || f.page + n > pages });
    // Ngày bị cắt đôi giữa hai trang thì không biết tổng, nên không ghi số sai.
    const [first, last] = [res.items[0].date, res.items.at(-1).date];
    const cut = (d) => (d === first && f.page > 1) || (d === last && f.page < pages);
    list.replaceChildren(dayGroups(res.items, { tools: true, picking: picks && picking, totalOf: (d, items) => (cut(d) ? null : spentIn(items)) }),
      ...(pages > 1 ? [h('nav', { class: 'pager', 'aria-label': t('Phân trang') }, step(-1, t('Trang trước'), 'pg-prev'),
        h('span', {}, t('Trang {page} trên {pages}', { page: f.page, pages })), step(1, t('Trang sau'), 'pg-next'))] : []));
  }

  // Ghi bộ lọc vào địa chỉ mà không tạo thêm bước Back hay dựng lại màn hình.
  function remember() {
    const range = { month: {}, all: { all: 1 } }[presetOf(f)] || { from: f.from, to: f.to };
    history.replaceState(null, '', href('giao-dich', { ...range, type: f.type, category_id: f.category_id, wallet_id: f.wallet_id, q: f.q, page: f.page > 1 ? f.page : '' }));
  }
  function update() {
    stopPicking(false); // đổi bộ lọc thì các khoản đã chọn có thể không còn thấy trên màn hình
    f.page = 1;
    remember();
    paintChips();
    load();
  }
  let timer;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { if (!signal.aborted) { f.q = q.value.trim(); update(); } }, 250); });

  const node = h('div', { class: 'tx-page', onkeydown: (e) => { if (e.key === 'Escape' && picks && !document.querySelector('dialog[open]')) stopPicking(); } });
  paintChips();
  await load(true);
  node.append(h('div', { class: 'page-head' }, h('h1', { tabindex: '-1', class: 'tab-title' }, t('Giao dịch'))),
    h('form', { class: 'finder', role: 'search', onsubmit: (e) => e.preventDefault() }, q, open), chips, head, h('div', { class: 'list-head' }, sum, start), list);
  return node;
}
