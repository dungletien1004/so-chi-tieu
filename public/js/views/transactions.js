import { api } from '../api.js';
import { h, icon } from '../dom.js';
import { addMonths, isDate, money, monthOption, monthRange, num, shortDate, thisMonth } from '../format.js';
import { t } from '../i18n.js';
import { href } from '../nav.js';
import { categoriesOf, category, loadCategories, walletsFor } from '../store.js';
import { openTxForm } from '../txform.js';
import { button, emptyState, errorState, field, openDialog } from '../ui.js';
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
  const type = ['income', 'expense'].includes(params.type) ? params.type : '';
  return {
    ...(from || to || params.all ? { from, to } : presets().month), type, q: params.q || '',
    category_id: /^\d+$/.test(params.category_id || '') && category(Number(params.category_id)).icon !== '❔' ? params.category_id : '',
    page: Math.max(1, Number.parseInt(params.page, 10) || 1),
  };
}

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
  const type = select('f-type', [['', t('Cả thu và chi')], ['expense', t('Chi')], ['income', t('Thu')]], d.type);
  const cat = h('div', {});
  const catField = field(t('Danh mục', { n: 1 }), h('select', { id: 'f-cat' }), { control: cat });
  const fillCats = () => {
    const part = (key, label) => (!d.type || d.type === key) && categoriesOf(key).length > 0 &&
      h('optgroup', { label }, categoriesOf(key).map((c) => h('option', { value: String(c.id) }, `${c.icon} ${c.name}`)));
    const el = select('f-cat', [['', t('Mọi danh mục')], part('expense', t('Chi')), part('income', t('Thu'))], d.category_id);
    if (el.selectedIndex < 0) el.value = d.category_id = '';
    el.addEventListener('change', () => { d.category_id = el.value; count(); });
    cat.replaceChildren(el);
  };
  const done = h('button', { type: 'submit', class: 'btn primary save' });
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
    if (mine === turn && r) done.textContent = t('Xem {count} khoản', { count: num(r.total), n: r.total });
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
      field(t('Khoảng thời gian'), range).el, dates, field(t('Loại'), type).el, catField.el,
      h('div', { class: 'actions sticky' }, button(t('Bỏ lọc'), () => ctl.close({ ...presets().month, type: '', category_id: '', q: '' }), 'quiet'), done)),
  });
  range.focus();
  return ctl.closed;
}

/* ---------- Màn hình ---------- */
export async function transactions(params, signal) {
  await loadCategories(signal);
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
  const isPlain = () => presetOf(f) === 'month' && !f.type && !f.category_id && !f.q;
  const reset = set(() => ({ ...presets().month, type: '', category_id: '', q: '' }));

  function paintChips() {
    const focused = document.activeElement?.closest?.('.filter-chips') && document.activeElement.id;
    const month = presetOf(f) === 'month';
    const chip = (id, label, on, change, removable) => button([label, removable && icon('close')], set(change), 'chip',
      { id, ...(removable ? { 'aria-label': `${t('Bỏ lọc')}: ${label}` } : { 'aria-pressed': String(on) }) });
    const c = f.category_id && category(Number(f.category_id));
    chips.replaceChildren(...[
      month ? chip('c-range', t('Tháng này'), true, () => presets().all) : chip('c-range', rangeText(f), true, () => presets().month, true),
      chip('c-out', t('Chi'), f.type === 'expense', () => ({ type: f.type === 'expense' ? '' : 'expense', category_id: '' })),
      chip('c-in', t('Thu'), f.type === 'income', () => ({ type: f.type === 'income' ? '' : 'income', category_id: '' })),
      c && chip('c-cat', `${c.icon} ${c.name}`, true, () => ({ category_id: '' }), true),
    ].filter(Boolean));
    if (focused) (document.getElementById(focused) || chips.firstChild).focus();
  }

  const sum = h('p', { class: 'sums', role: 'status' });
  const list = h('div', { class: 'card list' });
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
      await walletsFor(res.items);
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
      h('p', { class: 'hint keys-only' }, t('Nhấn N trên bàn phím để ghi nhanh.')));
    }
    return emptyState(t('Không có khoản nào khớp.'), f.q && presetOf(f) !== 'all' ? t('Đang tìm trong: {range}.', { range: rangeText(f) }) : null,
      f.q && presetOf(f) !== 'all' && button(t('Tìm trong mọi lúc'), set(() => presets().all), 'primary'), button(t('Bỏ lọc'), reset));
  }
  function show(res, pages) {
    sum.replaceChildren(...(res.total ? [h('span', {}, t('{count} khoản', { count: num(res.total), n: res.total })),
      res.sum_income > 0 && h('span', {}, `${t('Thu')} `, h('b', {}, money(res.sum_income))),
      res.sum_expense > 0 && h('span', {}, `${t('Chi')} `, h('b', {}, money(res.sum_expense)))].filter(Boolean) : []));
    if (!res.total) { list.replaceChildren(empty()); return; }
    const step = (n, label, id) => button(label, async () => {
      f.page += n;
      remember();
      await load();
      window.scrollTo({ top: 0 });
      (document.getElementById(id) || list.querySelector('button'))?.focus({ preventScroll: true });
    }, '', { id, disabled: f.page + n < 1 || f.page + n > pages });
    // Ngày bị cắt đôi giữa hai trang thì không biết tổng, nên không ghi số sai.
    const [first, last] = [res.items[0].date, res.items.at(-1).date];
    const cut = (d) => (d === first && f.page > 1) || (d === last && f.page < pages);
    list.replaceChildren(dayGroups(res.items, { tools: true, totalOf: (d, items) => (cut(d) ? null : spentIn(items)) }),
      ...(pages > 1 ? [h('nav', { class: 'pager', 'aria-label': t('Phân trang') }, step(-1, t('Trang trước'), 'pg-prev'),
        h('span', {}, t('Trang {page} trên {pages}', { page: f.page, pages })), step(1, t('Trang sau'), 'pg-next'))] : []));
  }

  // Ghi bộ lọc vào địa chỉ mà không tạo thêm bước Back hay dựng lại màn hình.
  function remember() {
    const range = { month: {}, all: { all: 1 } }[presetOf(f)] || { from: f.from, to: f.to };
    history.replaceState(null, '', href('giao-dich', { ...range, type: f.type, category_id: f.category_id, q: f.q, page: f.page > 1 ? f.page : '' }));
  }
  function update() {
    f.page = 1;
    remember();
    paintChips();
    load();
  }
  let timer;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { if (!signal.aborted) { f.q = q.value.trim(); update(); } }, 250); });

  paintChips();
  await load(true);
  return h('div', { class: 'tx-page' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1', class: 'tab-title' }, t('Giao dịch'))),
    h('form', { class: 'finder', role: 'search', onsubmit: (e) => e.preventDefault() }, q, open), chips, sum, list);
}
