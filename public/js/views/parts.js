// Các khối của Tổng quan. Nhận sẵn dữ liệu và hàm tra danh mục, nên màn hình chào dựng được bản thu nhỏ từ sổ mẫu.
import { dataTable } from '../charts.js';
import { dayLevels, samePeriod, versus } from '../compare.js';
import { h } from '../dom.js';
import { isFreshDay } from '../feedback.js';
import { about, dateText, money, monthName, monthRange, percent, tiny, today, weekHeads, weekday, weekdayDate } from '../format.js';
import { t } from '../i18n.js';
import { href } from '../nav.js';

/* ---------- Trang vở ---------- */
/** Phép tính viết như trong vở; dấu nằm ở cột lề. rows: [{ cls, sign, label, value, note }], dòng cuối là kết quả. */
export function ledgerPage(label, rows) {
  return h('section', { class: 'paper ledger', 'aria-label': label }, h('dl', {}, rows.map((r, i) => {
    const last = i === rows.length - 1;
    const bad = last && r.value < 0;
    const plain = bad && r.calm;
    const text = money(r.value);
    return h('div', { class: `ledger-row ${r.cls || ''} ${last ? 'total' : ''} ${bad && !plain ? 'negative' : ''} ${text.length > 15 ? 'huge' : text.length > 13 ? 'long' : ''}` },
      h('dt', {}, h('span', { class: 'sign', 'aria-hidden': 'true' }, r.sign), r.label),
      h('dd', { class: 'figure' }, last && !bad ? h('span', { class: 'mark' }, text) : text),
      r.note && h('dd', { class: 'versus' }, r.note));
  })));
}

function versusText(now, before, running) {
  const v = versus(now, before);
  if (!v) return null;
  const p = { amount: about(v.amount) };
  if (running) return v.dir === 'near' ? t('gần bằng cùng kỳ') : v.dir === 'less' ? t('ít hơn cùng kỳ {amount}', p) : t('nhiều hơn cùng kỳ {amount}', p);
  return v.dir === 'near' ? t('gần bằng tháng trước') : v.dir === 'less' ? t('ít hơn tháng trước {amount}', p) : t('nhiều hơn tháng trước {amount}', p);
}

/** @param prev kết quả api.summary của tháng liền trước, hoặc null nếu không tải được (khi đó không so sánh) */
export function monthLedger(sum, prev) {
  const c = prev && samePeriod(sum, prev, today());
  return ledgerPage(t('Thu, chi và số dư {month}', { month: monthName(sum.month) }), [
    { cls: 'income', sign: '+', label: t('Thu'), value: sum.income, note: c && versusText(c.now.income, c.before.income, c.running) },
    { cls: 'expense', sign: '−', label: t('Chi'), value: sum.expense, note: c && versusText(c.now.expense, c.before.expense, c.running) },
    // Chưa ghi khoản thu nào thì số âm chỉ là chưa ghi đủ, không phải tiêu quá, nên không tô đỏ.
    { sign: '=', label: t('Còn lại'), value: sum.balance, calm: !sum.income, note: sum.balance < 0 && (sum.income ? t('Chi nhiều hơn thu {amount}', { amount: about(-sum.balance) }) : t('Chưa ghi khoản thu nào')) },
  ]);
}

/* ---------- Câu nhận xét ---------- */
export function insightLine({ text, strong, href: to }) {
  const parts = [];
  let rest = text;
  for (const s of strong) {
    const at = rest.indexOf(s);
    if (at < 0) continue;
    parts.push(rest.slice(0, at), h('b', {}, s));
    rest = rest.slice(at + s.length);
  }
  return h('a', { class: 'say', href: to }, h('span', {}, parts, rest));
}

/* ---------- Mỗi ô một ngày ---------- */
/** `more`: tham số thêm vào link của từng ngày (đang xem riêng một ví). */
export function calendar(sum, more = {}) {
  const now = today();
  const levels = dayLevels(sum.by_day.map((d) => d.expense));
  const lead = (weekday(sum.by_day[0].date) + 6) % 7;
  const row = (i) => Math.floor((i + lead) / 7);
  // Hàng chỉ toàn ngày chưa tới thì thu thấp lại, khỏi để một khoảng trống ở đáy lịch.
  const live = Math.max(...sum.by_day.map((d, i) => (d.date <= now || d.expense || d.income ? row(i) : -1)));
  const days = sum.by_day.map((d, i) => {
    const what = [weekdayDate(d.date), d.expense ? t('chi {amount}', { amount: money(d.expense) }) : t('không chi'),
      d.income > 0 && t('thu {amount}', { amount: money(d.income) })].filter(Boolean).join(', ');
    const empty = !d.expense && !d.income;
    const future = d.date > now && empty;
    const inside = [h('span', { class: 'n' }, i + 1), d.income > 0 && h('span', { class: 'in' }), d.expense > 0 && h('b', {}, tiny(d.expense))];
    const cls = `day-cell l${levels[i]} ${future ? 'future' : ''} ${live >= 0 && row(i) > live ? 'low' : ''} ${isFreshDay(d.date) ? 'pop' : ''}`;
    const style = i ? undefined : { 'grid-column-start': String(lead + 1) };
    return h('li', { style }, future ? h('span', { class: cls }, inside)
      : h('a', { class: cls, href: href('giao-dich', { from: d.date, to: d.date, ...more }), 'aria-label': what, title: what, 'aria-current': d.date === now ? 'date' : undefined }, inside));
  });
  const used = sum.by_day.filter((d) => d.income || d.expense);
  const label = t('Thu chi theo ngày, {month}', { month: monthName(sum.month) });
  return [
    h('div', { class: 'cal-heads', 'aria-hidden': 'true' }, weekHeads().map((d) => h('span', {}, d))),
    h('ol', { class: 'cal' }, days),
    levels.filter(Boolean).length < 4 && h('p', { class: 'hint cal-hint' }, t('Ngày nào có ghi, ô đó đậm lên.')),
    used.length > 0 && dataTable(label, [t('Ngày'), t('Thu'), t('Chi')], used.map((d) => [dateText(d.date), money(d.income), money(d.expense)])),
  ];
}

/* ---------- Chi vào đâu ---------- */
const TOP = 5;
/** Thanh ngang xếp hạng, một màu mực nên không phụ thuộc màu danh mục người dùng tự chọn. Trả về { list, more }. */
export function ranking(sum, find, extra = {}) {
  const range = monthRange(sum.month);
  const all = sum.by_category.filter((x) => x.type === 'expense');
  const max = all[0]?.total || 1;
  const rows = all.map((x, i) => {
    const c = find(x.category_id);
    return h('li', { hidden: i >= TOP }, h('a', { href: href('giao-dich', { ...range, category_id: c.id, ...extra }) },
      h('span', { class: 'face', 'aria-hidden': 'true' }, c.icon),
      h('span', { class: 'who' }, h('span', { class: 'name' }, c.name), ' ', h('span', { class: 'share' }, percent(Math.round((x.total / sum.expense) * 100) / 100))),
      h('span', { class: 'amt' }, money(x.total)),
      h('span', { class: 'line', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.max(1, (x.total / max) * 100)}%` } }))));
  });
  const list = h('ol', { class: 'ranking' }, rows);
  const more = all.length > TOP && h('button', { type: 'button', class: 'link', 'aria-expanded': 'false', onclick: () => {
    const open = more.getAttribute('aria-expanded') !== 'true';
    more.setAttribute('aria-expanded', String(open));
    more.textContent = open ? t('Thu gọn') : t('Xem cả {n}', { n: all.length });
    rows.slice(TOP).forEach((r) => { r.hidden = !open; });
  } }, t('Xem cả {n}', { n: all.length }));
  return { list, more };
}

export const card = (cls, title, link, ...content) => h('section', { class: `card ${cls}` },
  h('div', { class: 'card-head' }, h('h2', {}, title), link), content);
