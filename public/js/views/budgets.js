import { api } from '../api.js';
import { h, icon } from '../dom.js';
import { about, addMonths, isMonth, money, monthName, percent, thisMonth, today } from '../format.js';
import { usualOrder } from '../guess.js';
import { t } from '../i18n.js';
import { go } from '../nav.js';
import { category, changed, loadCategories, pickable } from '../store.js';
import { budgetState, busy, button, confirmDialog, emoji, errorBox, field, moneyInput, monthPassed, monthPicker, openDialog, progress, showErrors, toast } from '../ui.js';
import { ledgerPage } from './parts.js';

/** Hạn mức của một danh mục; `c` null là hạn mức tổng của cả tháng. */
async function edit(c, current, suggest) {
  const limit = moneyInput(current ?? suggest);
  const fields = { monthly_limit: field(t('Hạn mức mỗi tháng'), limit.input, { control: limit.control }) };
  const err = errorBox();
  const save = h('button', { type: 'submit', class: 'btn primary save' }, t('Lưu hạn mức'));
  let saved = false;
  let running = null; // rời màn hình giữa chừng thì hộp thoại đóng trước khi lưu xong, như confirmDialog trong ui.js
  const ctl = openDialog({
    title: !c ? t('Hạn mức cả tháng') : current ? t('Sửa hạn mức') : t('Đặt hạn mức'), cls: 'small',
    body: h('form', { class: 'dialog-body', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (save.getAttribute('aria-busy') === 'true') return;
      const v = limit.read();
      if (!showErrors(fields, err, v.error ? { monthly_limit: v.error } : {})) return;
      ctl.lock(true);
      try {
        await (running = busy(save, t('Đang lưu…'), () => (c ? api.setBudget(c.id, { monthly_limit: v.value }) : api.setBudgetTotal({ monthly_limit: v.value }))));
        saved = true;
        ctl.lock(false);
        ctl.close(true);
      } catch (x) {
        ctl.lock(false);
        if (ctl.open) showErrors(fields, err, x.fields, x.message); else toast(x.message, 'bad');
      }
    } }, c && h('p', { class: 'subject' }, emoji(c), h('b', {}, c.name)), fields.monthly_limit.el,
    h('p', { class: 'hint' }, !c && `${t('Tính trên mọi khoản chi, kể cả danh mục chưa đặt hạn mức.')} `, t('Hạn mức này áp dụng cho mọi tháng.')), err,
    current && h('div', { class: 'actions start' }, button([icon('trash'), t('Xoá hạn mức')], async () => { if (await remove(c)) ctl.close(); }, 'quiet danger-text')),
    h('div', { class: 'actions sticky' }, save)),
  });
  limit.input.focus();
  limit.input.select();
  await ctl.closed;
  await running?.catch(() => {});
  if (saved) { toast(c ? t('Đã lưu hạn mức cho {name}.', { name: c.name }) : t('Đã lưu hạn mức cả tháng.')); changed(); }
}

async function remove(c) {
  const done = await confirmDialog({
    title: t('Xoá hạn mức?'), message: h('p', {}, c ? t('{name} sẽ không còn hạn mức. Giao dịch vẫn giữ nguyên.', { name: c.name }) : t('Cả tháng sẽ không còn hạn mức chung. Hạn mức từng danh mục vẫn giữ nguyên.')),
    confirmLabel: t('Xoá hạn mức'), action: () => (c ? api.deleteBudget(c.id) : api.deleteBudgetTotal()),
  });
  if (done) { toast(t('Đã xoá hạn mức.')); changed(); }
  return done;
}

/** Trung bình mỗi tháng của từng danh mục trong tối đa 3 tháng đã trọn; chỉ đếm tháng có ghi chép. */
async function averages(signal) {
  const months = await Promise.all([1, 2, 3].map((n) => api.summary(addMonths(thisMonth(), -n), signal).catch(() => null)));
  // Dừng ở tháng trống đầu tiên: "3 tháng qua" phải là 3 tháng liền có ghi.
  const end = months.findIndex((m) => !m?.expense);
  const used = end < 0 ? months : months.slice(0, end);
  const sums = new Map();
  for (const m of used) for (const x of m.by_category) if (x.type === 'expense') sums.set(x.category_id, (sums.get(x.category_id) || 0) + x.total);
  return { n: used.length, of: [...sums].map(([id, sum]) => [id, Math.round(sum / used.length)]).sort((a, b) => b[1] - a[1]) };
}
/** Hạn mức gợi ý: trung bình, làm tròn 2 chữ số có nghĩa. */
const rounded = (n) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return Math.round(n / step) * step; };

function suggestions({ n, of }, taken) {
  const list = of.filter(([id, avg]) => !taken.has(id) && !category(id).hidden && avg > 0).slice(0, 3);
  if (!n || !list.length) return null;
  for (const [id] of list) taken.add(id); // đã mời ở đây thì không lặp lại trong danh sách bên dưới
  return h('ul', { class: 'card budget-tips' }, list.map(([id, avg]) => {
    const c = category(id);
    const p = { amount: about(avg), n };
    return h('li', {}, emoji(c), h('div', { class: 'grow' }, h('b', {}, c.name),
      h('p', { class: 'hint' }, n === 1 ? t('Tháng trước khoảng {amount}', p) : t('{n} tháng qua khoảng {amount} mỗi tháng', p))),
    button(t('Đặt {amount}', { amount: about(rounded(avg)) }), () => edit(c, undefined, rounded(avg)), '', { 'aria-label': `${c.name}: ${t('Đặt {amount}', { amount: about(rounded(avg)) })}` }));
  }));
}

export async function budgets(params, signal) {
  const month = isMonth(params.thang) ? params.thang : thisMonth();
  const [, list, whole] = await Promise.all([loadCategories(signal), api.budgets(month, signal), api.budgetTotal(month, signal)]);
  const taken = new Set(list.map((b) => b.category_id));
  const parts = list.reduce((a, b) => ({ limit: a.limit + b.monthly_limit, spent: a.spent + b.spent }), { limit: 0, spent: 0 });
  // Đã đặt hạn mức cả tháng thì trang vở tính trên mọi khoản chi; chưa đặt thì cộng các hạn mức danh mục.
  const total = whole.monthly_limit ? { limit: whole.monthly_limit, spent: whole.spent } : parts;
  list.sort((a, b) => b.spent / b.monthly_limit - a.spent / a.monthly_limit);
  const passed = monthPassed(month, today());
  const [y, m] = month.split('-').map(Number);
  const daysLeft = passed === null ? 0 : new Date(y, m, 0).getDate() - Number(today().slice(8)) + 1;

  const line = (b) => {
    const c = category(b.category_id);
    const st = budgetState(b.spent, b.monthly_limit);
    const left = b.monthly_limit - b.spent;
    return h('li', {}, h('button', { type: 'button', class: 'budget', id: `b-edit-${c.id}`, onclick: () => edit(c, b.monthly_limit) }, emoji(c),
      h('span', { class: 'grow' },
        h('span', { class: 'split' }, h('span', { class: 'name' }, c.name), h('strong', { class: `left ${st.key}` }, left < 0 ? t('Vượt {amount}', { amount: money(-left) }) : t('Còn {amount}', { amount: money(left) }))),
        progress(c.name, b.spent, b.monthly_limit, passed),
        h('span', { class: 'split hint' }, h('span', {}, t('{spent} trên {limit}', { spent: money(b.spent), limit: money(b.monthly_limit) })),
          st.key !== 'ok' ? h('span', { class: `state ${st.key}` }, icon('warn'), `${st.label}, ${percent(Math.round((b.spent / b.monthly_limit) * 100) / 100)}`)
            : daysLeft > 0 && h('span', {}, t('Khoảng {amount} mỗi ngày tới hết tháng', { amount: about(Math.floor(left / daysLeft)) })))),
      h('span', { class: 'sr' }, t('Sửa hạn mức'))));
  };
  const tips = list.length < 3 ? suggestions(await averages(signal), taken) : null;
  const free = usualOrder(pickable('expense')).filter((c) => !taken.has(c.id));

  return h('div', { class: 'narrow' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1', class: 'tab-title' }, t('Ngân sách')),
    monthPicker(month, (to) => go('ngan-sach', { thang: to === thisMonth() ? '' : to }))),
  total.limit > 0 && [
    ledgerPage(t('Tổng hạn mức {month}', { month: monthName(month) }), [
      { sign: '', label: whole.monthly_limit ? t('Hạn mức cả tháng') : t('Cộng các hạn mức'), value: total.limit },
      { sign: '−', label: t('Đã chi'), value: total.spent },
      { sign: '=', label: t('Còn'), value: total.limit - total.spent, note: total.spent > total.limit ? t('Đã vượt tổng hạn mức')
        : daysLeft > 0 && t('Khoảng {amount} mỗi ngày tới hết tháng', { amount: about(Math.floor((total.limit - total.spent) / daysLeft)) }) },
    ]),
  ],
  h('div', { class: 'actions start total-actions' }, button(whole.monthly_limit ? t('Sửa hạn mức cả tháng') : t('Đặt hạn mức cho cả tháng'), () => edit(null, whole.monthly_limit ?? undefined, undefined), list.length || whole.monthly_limit ? 'quiet slim' : '', { id: 'b-total' }),
    whole.monthly_limit > 0 && parts.limit > whole.monthly_limit && h('p', { class: 'hint' }, t('Cộng các hạn mức danh mục là {amount}, nhiều hơn hạn mức cả tháng.', { amount: money(parts.limit) }))),
  list.length ? [
    passed !== null && h('p', { class: 'hint mark-note' }, h('i', { 'aria-hidden': 'true' }), t('Vạch đứng là hôm nay: thanh chạy quá vạch nghĩa là đang chi nhanh hơn ngày.')),
    h('ul', { class: 'card budget-list' }, list.map(line)),
  ] : h('div', { class: 'section-lead' }, h('h2', {}, t('Đặt hạn mức cho một danh mục')), h('p', { class: 'hint' }, t('Sổ báo khi bạn dùng tới 80%.'))),
  tips && [list.length > 0 && h('h2', { class: 'section-title' }, t('Gợi ý từ sổ của bạn')), tips],
  free.length > 0 && h('section', { class: 'free' }, h('h2', { class: 'section-title' }, list.length || tips ? t('Danh mục khác') : t('Chọn danh mục')),
    h('div', { class: 'chips' }, free.map((c) => h('button', { type: 'button', class: 'btn chip', id: `b-edit-${c.id}`, onclick: () => edit(c) },
      h('span', { 'aria-hidden': 'true' }, c.icon), h('span', {}, c.name), h('span', { class: 'sr' }, t('Đặt hạn mức')))))));
}
