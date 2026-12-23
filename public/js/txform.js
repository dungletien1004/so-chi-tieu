import { api } from './api.js';
import { MAX_NOTE } from './core.js';
import { h } from './dom.js';
import { dateText, dayOffset, isDate, money, today } from './format.js';
import { t } from './i18n.js';
import { categoriesOf, category, changed, ensureCategories } from './store.js';
import { busy, button, confirmDialog, emoji, errorBox, field, group, moneyInput, openDialog, showErrors, toast, uid } from './ui.js';

const typeName = (type) => (type === 'income' ? t('Thu') : t('Chi'));

/** Hai nút Chi / Thu dạng radio. */
export function typeSwitch(value, onchange) {
  const name = uid('type');
  return h('div', { class: 'segmented' }, ['expense', 'income'].map((v) =>
    h('label', { class: v }, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }),
      h('span', {}, typeName(v)))));
}

export async function removeTransaction(tx) {
  const c = category(tx.category_id);
  const done = await confirmDialog({
    title: t('Xoá giao dịch này?'),
    message: h('p', {}, `${c.icon} ${c.name}, ${money(tx.amount)}, ${dateText(tx.date)}`, tx.note && h('br'), tx.note),
    confirmLabel: t('Xoá giao dịch'),
    action: () => api.deleteTransaction(tx.id),
  });
  if (done) { toast(t('Đã xoá giao dịch.')); changed(); }
  return done;
}

let opening = false;
/** Mở form thêm (không truyền gì) hoặc sửa (`tx`). */
export async function openTxForm(tx = null) {
  if (opening || !api || document.querySelector('dialog[open]')) return;
  opening = true;
  try { await ensureCategories(); } catch (e) { toast(e.message, 'bad'); return; } finally { opening = false; }

  let type = tx?.type || 'expense';
  const chosen = { expense: null, income: null };
  if (tx) chosen[tx.type] = tx.category_id;
  let saved = false;

  const amount = moneyInput(tx?.amount);
  const note = h('input', { type: 'text', maxlength: MAX_NOTE, autocomplete: 'off', value: tx?.note || '', placeholder: t('Ví dụ: ăn trưa với đồng nghiệp') });
  const date = h('input', { type: 'date', value: tx?.date || today(), min: '1900-01-01', max: '2100-12-31' });
  const quick = [[t('Hôm nay'), 0], [t('Hôm qua'), -1]].map(([label, n]) =>
    button(label, () => { date.value = dayOffset(n); mark(); }, 'chip', { 'data-n': n }));
  const mark = () => quick.forEach((b) => b.setAttribute('aria-pressed', String(date.value === dayOffset(Number(b.dataset.n)))));
  date.addEventListener('input', mark);
  mark();

  const grid = h('div', { class: 'cat-grid' });
  const radio = uid('cat');
  const fillGrid = () => {
    const list = categoriesOf(type);
    grid.replaceChildren(...(list.length
      ? list.map((c) => h('label', { class: 'cat' },
        h('input', { type: 'radio', name: radio, value: String(c.id), checked: chosen[type] === c.id,
          onchange: () => { chosen[type] = c.id; fields.category_id.setError(''); } }),
        h('span', { class: 'cat-face' }, emoji(c), h('span', { class: 'cat-name' }, c.name))))
      : [h('p', { class: 'hint' }, t('Chưa có danh mục loại này.'), ' ', h('a', { href: '#/danh-muc' }, t('Thêm danh mục')))]));
  };
  const fields = {
    type: group(t('Loại'), typeSwitch(type, (v) => { type = v; fields.category_id.setError(''); fillGrid(); }), 'bare'),
    amount: field(t('Số tiền'), amount.input, { control: amount.control }),
    category_id: group(t('Danh mục'), grid),
    date: field(t('Ngày'), date, { control: h('div', { class: 'date-row' }, date, quick) }),
    note: field(t('Ghi chú (không bắt buộc)'), note),
  };
  fillGrid();

  const err = errorBox();
  const status = h('p', { class: 'saved-note', role: 'status' });
  const save = h('button', { type: 'submit', class: 'btn primary' }, tx ? t('Lưu thay đổi') : t('Lưu'));
  const more = !tx && button(t('Lưu và ghi tiếp'), () => submit(true));
  let sending = false;

  async function submit(again) {
    if (sending) return;
    status.textContent = '';
    const a = amount.read();
    const errors = {};
    if (a.error) errors.amount = a.error;
    if (!chosen[type]) errors.category_id = t('Chọn danh mục.');
    if (!isDate(date.value)) errors.date = t('Chọn ngày hợp lệ.');
    if (!showErrors(fields, err, errors)) return;
    const body = { date: date.value, type, amount: a.value, category_id: chosen[type], note: note.value.trim() };
    sending = true;
    ctl.lock(true);
    try {
      await busy(again ? more : save, t('Đang lưu…'), () => (tx ? api.updateTransaction(tx.id, body) : api.createTransaction(body)));
      saved = true;
      ctl.lock(false);
      const said = t('Đã lưu {type} {amount}, {category}.', { type: typeName(type).toLowerCase(), amount: money(a.value), category: category(body.category_id).name });
      if (again && ctl.open) {
        status.textContent = said;
        amount.set(null);
        note.value = '';
        chosen[type] = null;
        fillGrid();
        amount.input.focus();
        return;
      }
      toast(said);
      ctl.close();
    } catch (e) {
      ctl.lock(false);
      if (ctl.open) showErrors(fields, err, e.fields, e.message); else toast(e.message, 'bad');
    } finally {
      sending = false;
    }
  }

  const form = h('form', { class: 'dialog-body', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(false); } },
    Object.values(fields).map((f) => f.el), err, status,
    h('div', { class: 'actions sticky' },
      tx && button(t('Xoá'), async () => { if (await removeTransaction(tx)) ctl.close(); }, 'danger-text push'), more, save));
  const ctl = openDialog({ title: tx ? t('Sửa giao dịch') : t('Ghi khoản mới'), body: form });
  amount.input.focus();
  if (tx) amount.input.select();
  await ctl.closed;
  if (saved) changed();
}
