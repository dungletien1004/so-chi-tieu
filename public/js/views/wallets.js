import { api } from '../api.js';
import { MAX_NAME, isEmoji } from '../core.js';
import { h, icon } from '../dom.js';
import { money, num } from '../format.js';
import { t } from '../i18n.js';
import { lookPicker } from '../look.js';
import { href } from '../nav.js';
import { reorderButton, reorderDialog } from '../reorder.js';
import { activeWallets, changed, loadWallets, walletTotal } from '../store.js';
import { openTxForm } from '../txform.js';
import { balanceInput, button, confirmDialog, emoji, errorText, field, formDialog, iconButton, openDialog, selectBox, toast } from '../ui.js';
import { adjustWallet } from '../walletpick.js';

const EMOJI = ['💵', '🏦', '📱', '💳', '👛', '🐷', '💰', '🧧', '🪙', '🏠', '🧳', '👶', '🎓', '🚗', '📦', '🔒'];
const LOOKS = { cash: { icon: '💵', color: '#22c55e' }, bank: { icon: '🏦', color: '#0ea5e9' }, ewallet: { icon: '📱', color: '#ec4899' }, card: { icon: '💳', color: '#8b5cf6' }, other: { icon: '👛', color: '#64748b' } };
const typeNames = () => ({ cash: t('Tiền mặt'), bank: t('Tài khoản ngân hàng'), ewallet: t('Ví điện tử'), card: t('Thẻ'), other: t('Khác') });

const bodyOf = ({ name, type, icon: glyph, color, initial_balance, include_in_total, archived }) => ({ name, type, icon: glyph, color, initial_balance, include_in_total, archived });
const isLast = (w) => !activeWallets().some((x) => x.id !== w.id);

export async function editWallet(w = null) {
  let type = w?.type || (activeWallets().some((x) => x.type === 'bank') ? 'ewallet' : 'bank');
  let touched = !!w;
  const name = h('input', { type: 'text', maxlength: MAX_NAME, autocomplete: 'off', value: w?.name || '', placeholder: t('Ví dụ: Vietcombank, MoMo') });
  const look = lookPicker({ icon: w?.icon || LOOKS[type].icon, color: w?.color.toLowerCase() || LOOKS[type].color, emojis: EMOJI, ontouch: () => { touched = true; } });
  const kind = selectBox(Object.keys(LOOKS).map((k) => [k, typeNames()[k]]), type, (v) => { type = v; if (!touched) look.set(LOOKS[v]); });
  const balance = balanceInput(w ? w.initial_balance : null, { empty: 0 });
  const total = h('input', { type: 'checkbox', checked: w ? w.include_in_total : true });
  const fields = {
    name: field(t('Tên ví'), name), type: field(t('Loại ví'), kind),
    initial_balance: field(t('Số dư ban đầu'), balance.input, { control: balance.control, hint: t('Số tiền có sẵn trong ví trước khoản đầu tiên bạn ghi.') }),
    ...look.fields,
  };
  const done = await formDialog({
    title: w ? t('Sửa ví') : t('Thêm ví'), cls: '', fields, saveLabel: t('Lưu ví'), focus: name,
    body: [fields.name.el, fields.type.el, fields.initial_balance.el,
      h('label', { class: 'consent plain' }, total, h('span', {}, t('Tính vào tổng “Trong các ví”'), h('span', { class: 'hint block' }, t('Bỏ đánh dấu với tiền để riêng, ví dụ sổ tiết kiệm.')))), fields.icon.el, fields.color.el],
    more: (dialog) => w && (w.archived || !isLast(w)) && h('div', { class: 'actions start' },
      button(w.archived ? t('Dùng lại ví này') : t('Lưu trữ ví'), async () => { if (await setArchived(w, !w.archived)) dialog().close(); }, 'quiet'),
      button([icon('trash'), t('Xoá ví')], async () => { if (await removeWallet(w)) dialog().close(); }, 'quiet danger-text')),
    submit: async () => {
      const body = { name: name.value.trim(), type, ...look.read(), include_in_total: total.checked };
      const b = balance.read();
      const errors = {};
      if (!body.name) errors.name = t('Nhập tên ví.');
      if (b.error) errors.initial_balance = b.error;
      if (!isEmoji(body.icon)) errors.icon = t('Biểu tượng phải là đúng một emoji.');
      if (Object.keys(errors).length) return { errors };
      body.initial_balance = b.value;
      return w ? api.updateWallet(w.id, { ...bodyOf(w), ...body }) : api.createWallet(body);
    },
  });
  if (!done) return;
  toast(t('Đã lưu ví {name}.', { name: done.name }));
  changed();
}

async function setArchived(w, archived) {
  if (archived) {
    const ok = await confirmDialog({
      title: t('Lưu trữ ví {name}?', { name: w.name }), safe: true, busyLabel: t('Đang lưu…'), confirmLabel: t('Lưu trữ ví'),
      message: [h('p', {}, t('Ví sẽ không còn trong danh sách chọn. Giao dịch của ví vẫn giữ nguyên, và bạn dùng lại ví lúc nào cũng được.')),
        w.balance !== 0 && h('p', { class: 'warn-text' }, t('Ví còn {amount}; số này sẽ không nằm trong tổng nữa.', { amount: money(w.balance) }))],
      action: () => api.updateWallet(w.id, { ...bodyOf(w), archived: true }),
    });
    if (!ok) return false;
    toast(t('Đã lưu trữ ví {name}.', { name: w.name }));
  } else {
    try { await api.updateWallet(w.id, { ...bodyOf(w), archived: false }); } catch (e) { toast(errorText(e), 'bad'); return false; }
    toast(t('Ví {name} đã dùng lại được.', { name: w.name }));
  }
  changed();
  return true;
}

/** Vì sao chưa xoá được: đếm lại cho đúng, vì máy chủ chỉ trả một câu tiếng Việt. */
async function whyKept(w) {
  const [tx, pending, rules] = await Promise.all([api.transactions({ wallet_id: w.id, limit: 1 }), api.pendingTransactions(), api.recurring()]);
  const uses = (x) => x.wallet_id === w.id || x.to_wallet_id === w.id;
  return { live: tx.total, pending: pending.filter(uses).length, rules: rules.filter(uses).length };
}
async function removeWallet(w) {
  let why = null;
  const done = await confirmDialog({
    title: t('Xoá ví {name}?', { name: w.name }), confirmLabel: t('Xoá ví'),
    message: h('p', {}, t('Chỉ xoá được ví không có giao dịch nào. Các khoản của ví này trong thùng rác sẽ bị xoá hẳn. Không hoàn tác được.')),
    action: async () => {
      try { await api.deleteWallet(w.id); } catch (e) {
        if (e.code === 'CONFLICT') why = await whyKept(w).catch(() => null);
        throw e;
      }
    },
    onError: (e) => {
      if (e.code !== 'CONFLICT' || !why) return null;
      const { live, pending, rules } = why;
      const n = live + pending;
      if (!n && !rules) return null;
      return [n ? t('Chưa xoá được vì “{name}” còn {count} giao dịch. Bạn có thể lưu trữ ví: ví ẩn đi, số liệu cũ vẫn đúng.', { name: w.name, count: num(n), n })
        : t('Chưa xoá được vì “{name}” đang được {n} khoản định kỳ dùng. Đổi ví hoặc xoá khoản định kỳ đó trước.', { name: w.name, n: rules }), ' ',
      h('a', { href: n ? (live ? href('giao-dich', { all: 1, wallet_id: w.id }) : '#/dinh-ky') : '#/dinh-ky' }, n && live ? t('Xem các giao dịch này') : t('Xem khoản định kỳ'))];
    },
  });
  if (done) { toast(t('Đã xoá ví.')); changed(); }
  return done;
}

/** Bảng việc của một ví; bấm vào dòng thì đã là xem giao dịch. */
function walletMenu(w) {
  const go = (fn) => async () => { ctl.close(); await ctl.closed; fn(); };
  const item = (name, label, fn) => h('li', {}, h('button', { type: 'button', onclick: go(fn) }, icon(name), h('span', { class: 'grow' }, label)));
  const ctl = openDialog({
    title: w.name, cls: 'small', light: true,
    body: h('div', { class: 'dialog-body' }, h('ul', { class: 'pick-list' },
      !w.archived && item('gauge', t('Điều chỉnh số dư', { n: 2 }), () => adjustWallet(w.id)),
      !w.archived && activeWallets().length > 1 && item('swap', t('Chuyển khoản từ ví này'), () => openTxForm(null, { type: 'transfer', wallet_id: w.id })),
      item('sliders', t('Sửa ví'), () => editWallet(w)))),
  });
  ctl.dialog.querySelector('.pick-list button').focus();
}

const row = (w) => h('li', { class: 'wallet-row' },
  h('a', { href: href('giao-dich', { all: 1, wallet_id: w.id }), id: `w-${w.id}` }, h('span', { class: 'face', 'aria-hidden': 'true' }, w.icon),
    h('span', { class: 'who' }, h('span', { class: 'name' }, w.name), !w.include_in_total && !w.archived && h('span', { class: 'hint' }, t('không tính vào tổng'))),
    h('span', { class: `figure ${w.balance < 0 ? 'over' : ''}` }, money(w.balance)), h('span', { class: 'sr' }, t('Xem giao dịch'))),
  iconButton('more', t('Việc với ví {name}', { name: w.name }), () => walletMenu(w), { id: `w-more-${w.id}` }));

export async function wallets() {
  const list = await loadWallets();
  const live = activeWallets();
  const old = list.filter((w) => w.archived);
  const total = walletTotal();
  // Ghi chi tiêu mà chưa khai tiền có sẵn thì số dư âm: nói rõ vì sao và đưa đúng nút để sửa.
  const unset = live.find((w) => w.balance < 0 && !w.initial_balance && w.type !== 'card');
  const order = () => reorderDialog({ title: t('Sắp xếp ví'), items: live, extra: h('p', { class: 'hint' }, t('Khoản ghi mới dùng ví bạn vừa dùng gần nhất, không phụ thuộc thứ tự này.')),
    save: (ids) => api.orderWallets([...ids, ...old.map((w) => w.id)]) }).then((ok) => { if (ok) { toast(t('Đã lưu thứ tự.')); changed(); } });
  return h('div', { class: 'narrow' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Ví', { n: 2 })), reorderButton(live, order, 'w-order')),
    h('section', { class: 'paper wallets', 'aria-label': t('Số dư các ví') }, h('ul', {}, live.map(row)),
      live.length > 1 && h('p', { class: 'wallet-total' }, h('span', { class: 'sign', 'aria-hidden': 'true' }, '='), h('span', {}, t('Trong các ví')), h('span', { class: `figure ${total < 0 ? 'over' : ''}` }, total < 0 ? money(total) : h('span', { class: 'mark' }, money(total))))),
    h('div', { class: 'actions start after' }, button([icon('plus'), t('Thêm ví')], () => editWallet(), '', { id: 'w-add' }),
      live.length > 1 && button([icon('swap'), t('Chuyển khoản')], () => openTxForm(null, { type: 'transfer' }), 'quiet')),
    unset && h('section', { class: 'notice after' }, h('p', { class: 'grow' }, t('{name} đang âm vì sổ chưa biết bạn có sẵn bao nhiêu tiền.', { name: unset.name })), button(t('Nhập số tiền đang có'), () => adjustWallet(unset.id), 'slim')),
    live.length === 1 && h('p', { class: 'hint after' }, t('Có thêm tài khoản ngân hàng hay ví điện tử? Thêm ví để biết mỗi nơi còn bao nhiêu và ghi được chuyển khoản. Chỉ dùng một ví thì không cần làm gì.')),
    h('p', { class: 'hint after' }, t('Số dư tính từ số dư ban đầu và mọi khoản đã ghi, kể cả khoản ghi cho ngày sắp tới. Lệch với tiền thật thì dùng Điều chỉnh số dư.')),
    old.length > 0 && h('section', { class: 'after' }, h('h2', { class: 'section-title' }, t('Đã lưu trữ')), h('ul', { class: 'card wallet-old' }, old.map(row))));
}
