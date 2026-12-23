// Ô chọn ví và hai hộp thoại quanh số dư: điều chỉnh theo số tiền thật, và sửa một khoản điều chỉnh đã ghi.
import { api } from './api.js';
import { MAX_NOTE } from './core.js';
import { h, icon } from './dom.js';
import { money, today } from './format.js';
import { t } from './i18n.js';
import { activeWallets, changed, ensureWallets, manyWallets, wallet } from './store.js';
import { removeTransaction } from './txform.js';
import { balanceInput, button, dateField, emoji, errorText, field, formDialog, group, moneyInput, selectBox, toast, uid } from './ui.js';

/** Các ví đang dùng; ví đã lưu trữ chỉ xuất hiện khi khoản đang sửa thuộc ví đó. */
export function walletSelect(value, onchange, { none, ...props } = {}) {
  const list = [...activeWallets()];
  const mine = value && !list.some((w) => w.id === value) && wallet(value);
  if (mine) list.push(mine);
  return selectBox([none && ['', none], ...list.map((w) => [w.id, `${w.icon} ${w.name}`])], value, (v) => onchange?.(Number(v) || null), props);
}

/** Người dùng nhập số tiền thật đang có; sổ ghi một khoản điều chỉnh đúng bằng phần chênh. */
export async function adjustWallet(id) {
  let w;
  try { w = (await ensureWallets()).find((x) => x.id === id); } catch (e) { toast(errorText(e), 'bad'); return; }
  if (!w || document.querySelector('dialog[open]')) return;
  const live = h('p', { class: 'adjust-note', role: 'status' });
  const real = balanceInput(null, { onchange: paint });
  function paint() {
    const v = real.read();
    const diff = v.error || !real.input.value.trim() ? null : v.value - w.balance;
    live.textContent = diff === null ? '' : !diff ? t('Đã khớp, không cần điều chỉnh.')
      : t('Sổ sẽ ghi một khoản điều chỉnh {amount} cho hôm nay.', { amount: (diff > 0 ? '+' : '') + money(diff) });
  }
  const fields = { amount: field(t('Số tiền thật đang có'), real.input, { control: real.control }) };
  const done = await formDialog({
    title: t('Điều chỉnh số dư', { n: 2 }), fields, saveLabel: t('Điều chỉnh'), focus: real.input,
    body: [h('p', { class: 'subject' }, emoji(w), h('span', {}, h('b', {}, w.name), h('span', { class: 'hint block' }, t('Sổ đang tính: {amount}', { amount: money(w.balance) })))),
      fields.amount.el, live, h('p', { class: 'hint' }, t('Khoản điều chỉnh chỉ sửa số dư, không tính vào thu hay chi.'))],
    submit: async () => {
      const v = real.read();
      if (v.error) return { errors: { amount: v.error } };
      // Số dư có thể vừa đổi ở tab khác: tính lại chênh lệch trên số mới nhất.
      const now = (await api.wallets()).find((x) => x.id === id);
      const diff = v.value - now.balance;
      if (!diff) return { same: true };
      return { tx: await api.createTransaction({ type: 'adjustment', amount: diff, wallet_id: id, date: today(), note: '' }), real: v.value };
    },
  });
  if (!done) return;
  if (done.same) { toast(t('Đã khớp, không cần điều chỉnh.')); return; }
  toast(t('{name} giờ có {amount}.', { name: w.name, amount: money(done.real) }), 'ok', [button(t('Hoàn tác'), async () => {
    try { await api.deleteTransaction(done.tx.id); changed(); } catch (e) { toast(errorText(e), 'bad'); }
  })], 8000);
  changed();
}

/** Sửa một khoản điều chỉnh đã ghi: chiều, số tiền, ví, ngày, ghi chú. */
export async function editAdjustment(tx) {
  try { await ensureWallets(); } catch (e) { toast(errorText(e), 'bad'); return; }
  if (document.querySelector('dialog[open]')) return;
  let up = tx.amount > 0;
  let wallet_id = tx.wallet_id;
  const name = uid('sign');
  const signs = h('div', { class: 'segmented' }, [[true, t('Tăng số dư')], [false, t('Giảm số dư')]].map(([v, label]) =>
    h('label', { class: 'plain' }, h('input', { type: 'radio', name, checked: up === v, onchange: () => { up = v; } }), h('span', {}, label))));
  const amount = moneyInput(Math.abs(tx.amount));
  const date = dateField(tx.date);
  const note = h('input', { type: 'text', maxlength: MAX_NOTE, autocomplete: 'off', value: tx.note });
  const fields = {
    amount: field(t('Số tiền'), amount.input, { control: amount.control }),
    sign: group(t('Chiều điều chỉnh'), signs, 'bare'),
    ...(manyWallets() || !wallet(tx.wallet_id) || wallet(tx.wallet_id).archived ? { wallet_id: field(t('Ví', { n: 1 }), walletSelect(wallet_id, (v) => { wallet_id = v; })) } : {}),
    date: field(t('Ngày'), date.input, { control: date.control }),
    note: field(t('Ghi chú (không bắt buộc)'), note),
  };
  const done = await formDialog({
    title: t('Sửa khoản điều chỉnh'), fields, saveLabel: t('Lưu'), focus: amount.input,
    body: [h('p', { class: 'hint' }, t('Khoản điều chỉnh chỉ sửa số dư, không tính vào thu hay chi.')), ...Object.values(fields).map((f) => f.el)],
    more: (dialog) => h('div', { class: 'actions start' }, button([icon('trash'), t('Xoá')], async () => { if (await removeTransaction(tx)) dialog().close(); }, 'quiet danger-text')),
    submit: async () => {
      const v = amount.read();
      if (v.error) return { errors: { amount: v.error } };
      return api.updateTransaction(tx.id, { type: 'adjustment', amount: up ? v.value : -v.value, wallet_id, date: date.input.value, note: note.value.trim() });
    },
  });
  if (done) { toast(t('Đã lưu thay đổi.')); changed(); }
}
