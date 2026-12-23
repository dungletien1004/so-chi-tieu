import { api } from '../api.js';
import { h } from '../dom.js';
import { addMonths, isDate, money, monthRange, num, thisMonth } from '../format.js';
import { t } from '../i18n.js';
import { href } from '../nav.js';
import { sampleButton } from '../sample.js';
import { categoriesOf, loadCategories } from '../store.js';
import { openTxForm } from '../txform.js';
import { button, emptyState, errorState, field } from '../ui.js';
import { dayGroups } from './rows.js';

const PAGE = 50;
const KEYS = ['from', 'to', 'type', 'category_id', 'q'];

export async function transactions(params, signal) {
  await loadCategories(signal);
  const f = {
    from: isDate(params.from) ? params.from : '', to: isDate(params.to) ? params.to : '',
    type: ['income', 'expense'].includes(params.type) ? params.type : '',
    category_id: /^\d+$/.test(params.category_id || '') ? params.category_id : '', q: params.q || '',
    page: Math.max(1, Number.parseInt(params.page, 10) || 1),
  };

  const from = h('input', { type: 'date', id: 'f-from', value: f.from });
  const to = h('input', { type: 'date', id: 'f-to', value: f.to });
  const q = h('input', { type: 'search', id: 'f-q', value: f.q, placeholder: t('Tìm trong ghi chú'), autocomplete: 'off' });
  const type = h('select', { id: 'f-type' }, [['', t('Cả thu và chi')], ['expense', t('Chi')], ['income', t('Thu')]].map(([v, l]) => h('option', { value: v }, l)));
  type.value = f.type;
  const cat = h('select', { id: 'f-cat' });
  const fillCats = () => {
    const part = (key, label) => (!f.type || f.type === key) && categoriesOf(key).length > 0 &&
      h('optgroup', { label }, categoriesOf(key).map((c) => h('option', { value: String(c.id) }, `${c.icon} ${c.name}`)));
    cat.replaceChildren(h('option', { value: '' }, t('Mọi danh mục')), ...[part('expense', t('Chi')), part('income', t('Thu'))].filter(Boolean));
    cat.value = f.category_id;
    if (cat.selectedIndex < 0) { cat.value = ''; f.category_id = ''; }
  };
  fillCats();

  const now = thisMonth();
  const ranges = {
    all: { from: '', to: '' }, month: monthRange(now), last: monthRange(addMonths(now, -1)),
    three: { from: `${addMonths(now, -2)}-01`, to: monthRange(now).to }, year: { from: `${now.slice(0, 4)}-01-01`, to: `${now.slice(0, 4)}-12-31` },
  };
  const range = h('select', { id: 'f-range' }, [['all', t('Mọi lúc')], ['month', t('Tháng này')], ['last', t('Tháng trước')], ['three', t('3 tháng gần đây')], ['year', t('Năm nay')], ['custom', t('Tự chọn ngày')]]
    .map(([v, l]) => h('option', { value: v }, l)));
  const dates = h('div', { class: 'dates' });
  const syncRange = (custom) => {
    range.value = custom ? 'custom' : Object.keys(ranges).find((k) => ranges[k].from === f.from && ranges[k].to === f.to) || 'custom';
    dates.hidden = range.value !== 'custom';
  };

  const fTo = field(t('Đến ngày'), to);
  dates.append(field(t('Từ ngày'), from).el, fTo.el);
  syncRange(false);

  const clear = button(t('Bỏ lọc'), () => {
    Object.assign(f, { from: '', to: '', type: '', category_id: '', q: '' });
    from.value = to.value = q.value = type.value = '';
    fillCats();
    syncRange(false);
    update();
  }, 'quiet', { id: 'f-clear' });
  const sum = h('div', { class: 'sums', role: 'status' });
  const list = h('div', { class: 'card list' });
  let ctl = null;

  async function load(quietErrors = false) {
    ctl?.abort();
    const mine = (ctl = new AbortController());
    const stop = () => mine.abort();
    signal.addEventListener('abort', stop, { once: true });
    clear.hidden = !KEYS.some((k) => f[k]);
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

  function show(res, pages) {
    sum.replaceChildren(
      h('span', {}, t('{count} giao dịch', { count: num(res.total), n: res.total })),
      h('span', {}, `${t('Thu')} `, h('b', {}, money(res.sum_income))), h('span', {}, `${t('Chi')} `, h('b', {}, money(res.sum_expense))));
    if (!res.total) {
      list.replaceChildren(KEYS.some((k) => f[k])
        ? emptyState(t('Không có giao dịch nào khớp'), t('Thử nới khoảng ngày hoặc bỏ bớt điều kiện lọc.'))
        : emptyState(t('Chưa có giao dịch nào'), t('Nhấn N trên bàn phím để ghi nhanh ở bất kỳ màn hình nào.'), button(t('Ghi khoản đầu tiên'), () => openTxForm(), 'primary'), sampleButton()));
      return;
    }
    const step = (n, label, id) => button(label, async () => {
      f.page += n;
      remember();
      await load();
      window.scrollTo({ top: 0 });
      (document.getElementById(id) || list.querySelector('button'))?.focus({ preventScroll: true });
    }, '', { id, disabled: f.page + n < 1 || f.page + n > pages });
    list.replaceChildren(dayGroups(res.items, { deletable: true }),
      ...(pages > 1 ? [h('nav', { class: 'pager', 'aria-label': t('Phân trang') }, step(-1, t('Trang trước'), 'pg-prev'),
        h('span', {}, t('Trang {page} trên {pages}', { page: f.page, pages })), step(1, t('Trang sau'), 'pg-next'))] : []));
  }

  // Ghi bộ lọc vào địa chỉ mà không tạo thêm bước Back hay dựng lại màn hình.
  const remember = () => history.replaceState(null, '', href('giao-dich', { ...f, page: f.page > 1 ? f.page : '' }));
  function update() {
    f.page = 1;
    if (f.from && f.to && f.from > f.to) { fTo.setError(t('Ngày kết thúc phải từ ngày bắt đầu trở đi.')); return; }
    fTo.setError('');
    remember();
    load();
  }
  range.addEventListener('change', () => {
    if (range.value === 'custom') { syncRange(true); from.focus(); return; }
    Object.assign(f, ranges[range.value]);
    from.value = f.from;
    to.value = f.to;
    syncRange(false);
    update();
  });
  from.addEventListener('change', () => { f.from = from.value; update(); });
  to.addEventListener('change', () => { f.to = to.value; update(); });
  type.addEventListener('change', () => { f.type = type.value; fillCats(); update(); });
  cat.addEventListener('change', () => { f.category_id = cat.value; update(); });
  let timer;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { if (!signal.aborted) { f.q = q.value.trim(); update(); } }, 250); });

  await load(true);
  return h('div', {}, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Giao dịch'))),
    h('form', { class: 'filters', role: 'search', onsubmit: (e) => e.preventDefault() },
      h('div', { class: 'field wide' }, h('label', { for: 'f-q' }, t('Ghi chú')), q),
      field(t('Khoảng thời gian'), range).el, field(t('Loại'), type).el, field(t('Danh mục'), cat).el, dates, clear),
    sum, list);
}
