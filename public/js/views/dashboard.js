import { api } from '../api.js';
import { columnChart, dataTable } from '../charts.js';
import { sinceFirst } from '../compare.js';
import { h } from '../dom.js';
import { addMonths, isMonth, money, monthName, monthRange, monthTick, shiftDate, thisMonth, today } from '../format.js';
import { t } from '../i18n.js';
import { insights } from '../insights.js';
import { go, href } from '../nav.js';
import { notice } from '../notices.js';
import { sampleBanner } from '../sample.js';
import { allCategories, category, loadCategories, recent as recentEntries, walletsFor } from '../store.js';
import { openTxForm } from '../txform.js';
import { budgetState, button, cardError, emptyState, monthPassed, monthPicker, progress } from '../ui.js';
import { calendar, card, insightLine, monthLedger, ranking } from './parts.js';
import { dayGroups, spentIn } from './rows.js';
import { welcome } from './welcome.js';

const RECENT = 5;
const ENOUGH = 10; // số khoản chi để bắt đầu mời đặt hạn mức

function year(rows) {
  const now = thisMonth();
  const label = t('Thu chi {n} tháng gần nhất', { n: rows.length });
  const lines = (d) => [['income', t('Thu'), money(d.income)], ['expense', t('Chi'), money(d.expense)], [null, t('Còn lại'), money(d.income - d.expense)]];
  return [
    h('ul', { class: 'keys', 'aria-hidden': 'true' }, h('li', {}, h('span', { class: 'key income' }), t('Thu')), h('li', {}, h('span', { class: 'key expense' }), t('Chi'))),
    columnChart({
      label, data: rows, panels: [{ height: 168, series: ['income', 'expense'] }],
      // Tháng đang ghi chưa trọn nên cột Chi vẽ nhạt, để không bị đọc thành "tháng này tiêu ít".
      faded: (d, key) => key === 'expense' && d.month === now,
      tick: (i, band) => {
        const m = rows[i].month;
        if (m === now) return [monthTick(m), t('đang ghi')];
        if (band < 26 && (rows.length - 1 - i) % 2) return null;
        return [monthTick(m), i < rows.length - 2 && (i === 0 || (band < 26 && i === 1 && !(rows.length % 2)) || m.endsWith('-01')) ? m.slice(0, 4) : null];
      },
      tipTitle: (d) => monthName(d.month) + (d.month === now ? `, ${t('đang ghi')}` : ''), tipLines: lines,
    }),
    dataTable(label, [t('Tháng'), t('Thu'), t('Chi'), t('Còn lại')], rows.map((r) => [monthName(r.month), money(r.income), money(r.expense), money(r.income - r.expense)])),
  ];
}

function budgets(list, month) {
  const link = href('ngan-sach', { thang: month === thisMonth() ? '' : month });
  if (!list.length) {
    return emptyState(null, t('Đặt hạn mức cho một danh mục để biết trước khi sắp vượt.'),
      h('a', { class: 'btn', href: link }, t('Đặt hạn mức')));
  }
  const top = [...list].sort((a, b) => b.spent / b.monthly_limit - a.spent / a.monthly_limit).slice(0, 3);
  const mark = monthPassed(month, today());
  return h('ul', { class: 'mini-budgets' }, top.map((b) => {
    const c = category(b.category_id);
    const st = budgetState(b.spent, b.monthly_limit);
    const left = b.monthly_limit - b.spent;
    return h('li', {}, h('div', { class: 'split' }, h('span', {}, `${c.icon} ${c.name}`),
      h('span', { class: `state ${st.key}` }, left < 0 ? t('Vượt {amount}', { amount: money(-left) }) : t('Còn {amount}', { amount: money(left) }))),
    progress(c.name, b.spent, b.monthly_limit, mark));
  }));
}

/** Khoản chi của một khoảng ngày cho câu nhận xét; null nếu lỗi hoặc nhiều hơn một lần tải. */
async function spending(from, to, signal) {
  const r = await api.transactions({ from, to, type: 'expense', limit: 500 }, signal).catch(() => null);
  return r && r.total <= r.items.length ? r.items : null;
}

export async function dashboard(params, signal) {
  const month = isMonth(params.thang) ? params.thang : thisMonth();
  const range = monthRange(month);
  const now = today();
  const current = month === thisMonth();
  const before = addMonths(month, -1);
  const sameDay = [`${before}-${now.slice(8)}`, monthRange(before).to].sort()[0];
  const past = await recentEntries();
  if (!past.length && !(await api.transactions({ limit: 1 }, signal)).total) return welcome(signal);

  /** Phần phụ hỏng thì chỉ thẻ đó báo lỗi. */
  const part = (promise) => promise.then((v) => [v], () => []);
  const [, sum, prev, [rows], [limits], [latest], [banner], tx14, txCur, txPrev] = await Promise.all([
    loadCategories(signal), api.summary(month, signal), api.summary(before, signal).catch(() => null), part(api.trend(12, month, signal)),
    part(api.budgets(month, signal)), part(api.transactions({ ...range, limit: RECENT }, signal)), part(sampleBanner()),
    ...(current ? [spending(shiftDate(now, -13), now, signal), spending(range.from, now, signal), spending(`${before}-01`, sameDay, signal)] : []),
  ]);
  await walletsFor(latest?.items ?? []);
  const retry = () => window.dispatchEvent(new Event('data-changed'));
  const orError = (value, render) => (value ? render(value) : cardError(retry));

  const say = current && prev && insights({ today: now, cur: sum, prev, tx14, txCur, txPrev, budgets: limits || [], categories: allCategories() })[0];
  const { list, more } = ranking(sum, category);
  const months = rows && sinceFirst(rows);
  const byDay = new Map(sum.by_day.map((d) => [d.date, d.expense]));
  const all = (to) => h('a', { class: 'link', href: to }, t('Xem tất cả'));

  return h('div', { class: 'dash' },
    h('div', { class: 'page-head' }, h('h1', { tabindex: '-1', class: 'tab-title' }, t('Tổng quan')),
      monthPicker(month, (m) => go('tong-quan', { thang: m === thisMonth() ? '' : m }))),
    h('div', { class: 'dash-notes' }, notice(past), banner),
    h('div', { class: 'col-a' },
      monthLedger(sum, prev),
      say && insightLine(say)),
    h('div', { class: 'col-b' },
      card('c-days', t('Mỗi ô một ngày'), null, calendar(sum)),
      list.children.length > 0 && card('c-cats', t('Chi vào đâu'), more, list),
      (!months || months.filter((r) => r.income || r.expense).length > 1) && card('c-year', months ? t('{n} tháng gần nhất', { n: months.length }) : t('Từng tháng'), null, orError(months, year))),
    h('div', { class: 'col-c' },
      (!limits || limits.length > 0 || past.filter((x) => x.type === 'expense').length >= ENOUGH) &&
        card('c-budget', t('Ngân sách'), limits?.length > 0 && all(href('ngan-sach', { thang: current ? '' : month })), orError(limits, (v) => budgets(v, month))),
      card('c-recent', t('Gần đây'), latest?.total > RECENT && all(href('giao-dich', range)), orError(latest, (v) => (v.items.length
        ? dayGroups(v.items, { level: 'h3', totalOf: (d, items) => byDay.get(d) ?? spentIn(items) })
        : emptyState(null, t('Chưa có khoản nào trong {month}', { month: monthName(month) }), button(t('Ghi khoản mới'), () => openTxForm())))))));
}
