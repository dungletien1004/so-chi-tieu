import { api } from '../api.js';
import { h, icon } from '../dom.js';
import { isMonth, money, percent, thisMonth } from '../format.js';
import { t } from '../i18n.js';
import { go } from '../nav.js';
import { categoriesOf, category, changed, loadCategories } from '../store.js';
import { budgetState, busy, button, confirmDialog, emoji, emptyState, errorBox, field, iconButton, moneyInput, monthPicker, openDialog, progress, showErrors, toast } from '../ui.js';

async function edit(c, current) {
  const limit = moneyInput(current);
  const fields = { monthly_limit: field(t('Hạn mức mỗi tháng'), limit.input, { control: limit.control }) };
  const err = errorBox();
  const save = h('button', { type: 'submit', class: 'btn primary' }, t('Lưu hạn mức'));
  const ctl = openDialog({
    title: current ? t('Sửa hạn mức') : t('Đặt hạn mức'), cls: 'small',
    body: h('form', { class: 'dialog-body', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (save.getAttribute('aria-busy') === 'true') return;
      const v = limit.read();
      if (!showErrors(fields, err, v.error ? { monthly_limit: v.error } : {})) return;
      ctl.lock(true);
      try {
        await busy(save, t('Đang lưu…'), () => api.setBudget(c.id, { monthly_limit: v.value }));
        ctl.lock(false);
        ctl.close(true);
      } catch (x) {
        ctl.lock(false);
        if (ctl.open) showErrors(fields, err, x.fields, x.message); else toast(x.message, 'bad');
      }
    } }, h('p', { class: 'subject' }, emoji(c), h('b', {}, c.name)), fields.monthly_limit.el,
    h('p', { class: 'hint' }, t('Hạn mức này áp dụng cho mọi tháng.')), err,
    h('div', { class: 'actions' }, button(t('Huỷ'), () => ctl.close()), save)),
  });
  limit.input.focus();
  limit.input.select();
  if (await ctl.closed) { toast(t('Đã lưu hạn mức cho {name}.', { name: c.name })); changed(); }
}

async function remove(c) {
  const done = await confirmDialog({
    title: t('Xoá hạn mức?'), message: h('p', {}, t('{name} sẽ không còn hạn mức. Giao dịch vẫn giữ nguyên.', { name: c.name })),
    confirmLabel: t('Xoá hạn mức'), action: () => api.deleteBudget(c.id),
  });
  if (done) { toast(t('Đã xoá hạn mức.')); changed(); }
}

export async function budgets(params, signal) {
  const month = isMonth(params.thang) ? params.thang : thisMonth();
  const [, list] = await Promise.all([loadCategories(signal), api.budgets(month, signal)]);
  const set = new Set(list.map((b) => b.category_id));
  const free = categoriesOf('expense').filter((c) => !set.has(c.id));
  const total = list.reduce((a, b) => ({ limit: a.limit + b.monthly_limit, spent: a.spent + b.spent }), { limit: 0, spent: 0 });
  list.sort((a, b) => b.spent / b.monthly_limit - a.spent / a.monthly_limit);

  return h('div', {}, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Ngân sách')),
    monthPicker(month, (m) => go('ngan-sach', { thang: m === thisMonth() ? '' : m }))),
  list.length ? [
    h('p', { class: 'lead' }, t('Đã chi {spent} trên tổng hạn mức {limit}.', { spent: money(total.spent), limit: money(total.limit) })),
    h('ul', { class: 'card budget-list' }, list.map((b) => {
      const c = category(b.category_id);
      const st = budgetState(b.spent, b.monthly_limit);
      const left = b.monthly_limit - b.spent;
      return h('li', {}, emoji(c),
        h('div', { class: 'grow' }, h('div', { class: 'split' }, h('h2', {}, c.name), h('span', { class: `state ${st.key}` }, st.key !== 'ok' && icon('warn'), st.label)),
          progress(c.name, b.spent, b.monthly_limit),
          h('div', { class: 'split hint' }, h('span', {}, t('{spent} trên {limit}', { spent: money(b.spent), limit: money(b.monthly_limit) }), ` (${percent(b.spent / b.monthly_limit)})`),
            h('b', {}, left < 0 ? t('Vượt {amount}', { amount: money(-left) }) : t('Còn {amount}', { amount: money(left) })))),
        h('div', { class: 'row-tools' }, iconButton('edit', t('Sửa hạn mức {name}', { name: c.name }), () => edit(c, b.monthly_limit), { id: `b-edit-${c.id}` }),
          iconButton('trash', t('Xoá hạn mức {name}', { name: c.name }), () => remove(c))));
    })),
  ] : h('div', { class: 'card' }, emptyState(t('Chưa đặt hạn mức nào'), t('Chọn một danh mục bên dưới để bắt đầu. Thanh tiến độ sẽ cảnh báo khi bạn dùng tới 80%.'))),
  free.length > 0 && h('section', { class: 'free' }, h('h2', {}, t('Chưa có hạn mức')),
    h('div', { class: 'chips' }, free.map((c) => h('button', { type: 'button', class: 'btn', id: `b-edit-${c.id}`, onclick: () => edit(c) },
      h('span', { 'aria-hidden': 'true' }, c.icon), h('span', {}, c.name), h('span', { class: 'sr' }, t('Đặt hạn mức')))))));
}
