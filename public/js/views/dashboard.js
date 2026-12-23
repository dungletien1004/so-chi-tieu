import { api } from '../api.js';
import { columnChart, dataTable, donut } from '../charts.js';
import { h } from '../dom.js';
import { dateText, dayLabel, isMonth, money, monthName, monthRange, monthTick, percent, thisMonth } from '../format.js';
import { t } from '../i18n.js';
import { go, href } from '../nav.js';
import { notice } from '../notices.js';
import { focusQuick } from '../quick.js';
import { sampleBanner, sampleButton } from '../sample.js';
import { category, loadCategories, recent as recentEntries } from '../store.js';
import { openTxForm } from '../txform.js';
import { budgetState, button, emoji, emptyState, monthPicker, progress } from '../ui.js';
import { dayGroups } from './rows.js';

const SLICES = 7;

function versus(now, before) {
  if (!before) return t('Tháng trước không có khoản nào');
  if (now === before) return t('Bằng tháng trước');
  const p = { amount: money(Math.abs(now - before)), percent: percent(Math.abs(now - before) / before) };
  return now > before ? t('Nhiều hơn tháng trước {amount} ({percent})', p) : t('Ít hơn tháng trước {amount} ({percent})', p);
}

/** Phép tính cuối tháng, viết như trong vở: thu, trừ chi, gạch ngang, còn lại. */
function ledger(sum) {
  const line = (cls, label, sign, value, note) => h('div', { class: `ledger-row ${cls}` },
    h('dt', {}, label), h('dd', { class: 'figure' }, h('span', { class: 'sign', 'aria-hidden': 'true' }, sign), money(value)), h('dd', { class: 'versus' }, note));
  const prev = sum.prev.income - sum.prev.expense;
  return h('section', { class: 'ledger', 'aria-label': t('Thu, chi và số dư {month}', { month: monthName(sum.month) }) }, h('dl', {},
    line('income', t('Thu'), '', sum.income, versus(sum.income, sum.prev.income)),
    line('expense', t('Chi'), '−', sum.expense, versus(sum.expense, sum.prev.expense)),
    line('balance', t('Còn lại'), '', sum.balance, sum.prev.income || sum.prev.expense
      ? t('Tháng trước còn lại {amount}', { amount: money(prev) }) : t('Tháng trước không có khoản nào'))));
}

const pairLines = (d) => [['income', t('Thu'), money(d.income)], ['expense', t('Chi'), money(d.expense)]];
const keyLegend = () => h('ul', { class: 'keys', 'aria-hidden': 'true' },
  h('li', {}, h('span', { class: 'key income' }), t('Thu')), h('li', {}, h('span', { class: 'key expense' }), t('Chi')));

function daily(sum) {
  const label = t('Thu chi theo ngày, {month}', { month: monthName(sum.month) });
  if (!sum.income && !sum.expense) return emptyState(t('Chưa có khoản nào trong {month}', { month: monthName(sum.month) }), t('Khoản bạn ghi sẽ hiện ở đây theo từng ngày.'));
  const days = sum.by_day;
  // Lương thường lớn gấp trăm lần khoản chi trong ngày, nên thu và chi mỗi bên một khung với thang riêng.
  const panels = [
    sum.expense && { title: t('Chi mỗi ngày'), height: 140, series: ['expense'] },
    sum.income && { title: t('Thu mỗi ngày'), height: 64, series: ['income'] },
  ].filter(Boolean);
  return [
    columnChart({
      label, data: days, panels, tipTitle: (d) => dayLabel(d.date), tipLines: pairLines,
      tick: (i) => (i === 0 || (i + 1) % 5 === 0 ? [String(i + 1)] : null),
    }),
    dataTable(label, [t('Ngày'), t('Thu'), t('Chi')], days.filter((d) => d.income || d.expense).map((d) => [dateText(d.date), money(d.income), money(d.expense)])),
  ];
}

function byCategory(sum) {
  const range = monthRange(sum.month);
  const all = sum.by_category.filter((x) => x.type === 'expense').map((x) => {
    const c = category(x.category_id);
    return { ...c, total: x.total, count: x.count, href: href('giao-dich', { ...range, category_id: c.id }) };
  });
  if (!all.length) return emptyState(t('Chưa có khoản chi nào'), t('Khi có, bạn sẽ thấy tiền đi vào danh mục nào nhiều nhất.'));
  const items = all.length > SLICES + 1 ? all.slice(0, SLICES) : all;
  if (items !== all) {
    const rest = all.slice(SLICES);
    items.push({ name: t('{n} danh mục khác', { n: rest.length }), color: '#8d89a3', total: rest.reduce((a, x) => a + x.total, 0), href: href('giao-dich', { ...range, type: 'expense' }) });
  }
  const label = t('Chi theo danh mục, {month}', { month: monthName(sum.month) });
  return [
    donut({ label: `${label}: ${items.map((x) => `${x.name} ${percent(x.total / sum.expense)}`).join(', ')}`, items, total: sum.expense, center: t('Tổng chi') }),
    dataTable(label, [t('Danh mục'), t('Số khoản'), t('Tổng')], all.map((x) => [x.name, x.count, money(x.total)])),
  ];
}

function year(rows) {
  const label = t('Thu chi 12 tháng gần nhất');
  if (!rows.some((r) => r.income || r.expense)) return emptyState(t('Chưa đủ dữ liệu'), t('Ghi đều vài tháng để thấy xu hướng.'));
  return [
    keyLegend(),
    columnChart({
      label, data: rows, panels: [{ height: 190, series: ['income', 'expense'] }],
      tick: (i, band) => (band < 26 && (rows.length - 1 - i) % 2 ? null
        : [monthTick(rows[i].month), i === 0 || i === (rows.length - 1) % 2 && band < 26 || rows[i].month.endsWith('-01') ? rows[i].month.slice(0, 4) : null]),
      tipTitle: (d) => monthName(d.month),
      tipLines: (d) => [...pairLines(d), [null, t('Còn lại'), money(d.income - d.expense)]],
    }),
    dataTable(label, [t('Tháng'), t('Thu'), t('Chi'), t('Còn lại')], rows.map((r) => [monthName(r.month), money(r.income), money(r.expense), money(r.income - r.expense)])),
  ];
}

function budgets(list, month) {
  if (!list.length) {
    return emptyState(t('Chưa đặt hạn mức nào'), t('Đặt hạn mức cho danh mục hay tiêu quá tay để được nhắc trước khi vượt.'),
      h('a', { class: 'btn', href: href('ngan-sach', { thang: month }) }, t('Đặt hạn mức')));
  }
  const top = [...list].sort((a, b) => b.spent / b.monthly_limit - a.spent / a.monthly_limit).slice(0, 5);
  return h('ul', { class: 'mini-budgets' }, top.map((b) => {
    const c = category(b.category_id);
    const st = budgetState(b.spent, b.monthly_limit);
    return h('li', {}, h('div', { class: 'split' }, h('span', {}, `${c.icon} ${c.name}`),
      h('span', { class: `state ${st.key}` }, st.key === 'ok' ? percent(b.spent / b.monthly_limit) : `${st.label} (${percent(b.spent / b.monthly_limit)})`)),
    progress(c.name, b.spent, b.monthly_limit),
    h('p', { class: 'hint' }, t('{spent} trên {limit}', { spent: money(b.spent), limit: money(b.monthly_limit) })));
  }));
}

const card = (cls, title, link, ...content) => h('section', { class: `card ${cls}` },
  h('div', { class: 'card-head' }, h('h2', {}, title), link), content);

export async function dashboard(params, signal) {
  const month = isMonth(params.thang) ? params.thang : thisMonth();
  const range = monthRange(month);
  const [, sum, rows, limits, recent, banner, past] = await Promise.all([
    loadCategories(signal), api.summary(month, signal), api.trend(12, month, signal), api.budgets(month, signal),
    api.transactions({ ...range, limit: 6 }, signal), sampleBanner(), recentEntries(),
  ]);
  const head = h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Tổng quan')),
    monthPicker(month, (m) => go('tong-quan', { thang: m === thisMonth() ? '' : m })));

  if (!recent.total && !(await api.transactions({ limit: 1 }, signal)).total) {
    return h('div', {}, notice(past), head, h('section', { class: 'ledger welcome' },
      emptyState(t('Trang đầu tiên còn trắng'), t('Gõ một dòng ở ô phía trên, ví dụ “cà phê 35k”, rồi nhấn Enter. Biểu đồ và so sánh theo tháng sẽ tự hiện ra từ đó.'),
        button(t('Ghi khoản đầu tiên'), focusQuick, 'primary'), sampleButton(),
        h('a', { class: 'btn quiet', href: '#/du-lieu' }, t('Khôi phục từ bản sao lưu')))));
  }
  return h('div', {}, notice(past), head, banner, h('div', { class: 'dash' },
    ledger(sum),
    card('c-cats', t('Chi vào đâu'), null, byCategory(sum)),
    card('c-days', t('Từng ngày trong tháng'), null, daily(sum)),
    card('c-year', t('12 tháng gần nhất'), null, year(rows)),
    card('c-budget', t('Ngân sách'), limits.length > 0 && h('a', { href: href('ngan-sach', { thang: month }) }, t('Xem tất cả')), budgets(limits, month)),
    card('c-recent', t('Giao dịch gần nhất'), recent.total > 0 && h('a', { href: href('giao-dich', range) }, t('Xem tất cả')),
      recent.items.length ? dayGroups(recent.items, { level: 'h3' })
        : emptyState(t('Chưa có khoản nào trong {month}', { month: monthName(month) }), null, button(t('Ghi khoản mới'), () => openTxForm())))));
}
