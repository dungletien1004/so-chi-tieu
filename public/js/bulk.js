// Việc làm trên nhiều giao dịch đã chọn: xoá, đổi danh mục, đổi ví. Việc nào cũng hoàn tác được.
import { api } from './api.js';
import { h, icon } from './dom.js';
import { num } from './format.js';
import { usualOrder } from './guess.js';
import { t } from './i18n.js';
import { activeWallets, category, changed, pickable, wallet } from './store.js';
import { button, emoji, errorText, openDialog, toast } from './ui.js';

export const MAX_PICK = 1000; // API nhận nhiều hơn, nhưng phải tải từng khoản về để hoàn tác được
const ids = (list) => list.map((x) => x.id);
const counted = (n) => t('{count} khoản', { count: num(n), n });

/** Chia theo giá trị cũ, để hoàn tác bằng đúng các lệnh hàng loạt. */
function groupBy(list, key) {
  const out = new Map();
  for (const x of list) out.set(x[key], [...(out.get(x[key]) || []), x]);
  return [...out];
}
const undoButton = (fn) => [button(t('Hoàn tác'), async () => {
  try { await fn(); toast(t('Đã hoàn tác.')); } catch (e) { toast(errorText(e), 'bad'); }
  changed();
})];
async function run(body, done, undo) {
  try { await api.bulkTransactions(body); } catch (e) {
    toast(`${t('Chưa đổi khoản nào.')} ${errorText({ message: '', fields: e.fields }) || e.message}`, 'bad');
    return false;
  }
  toast(done, 'ok', undoButton(undo), 8000);
  changed();
  return true;
}

export const bulkDelete = (list) => run({ ids: ids(list), action: 'delete' }, t('Đã chuyển {count} khoản vào thùng rác.', { count: num(list.length), n: list.length }), async () => {
  const { affected } = await api.bulkTransactions({ ids: ids(list), action: 'restore', skip_missing: true });
  const failed = list.length - affected;
  if (failed) throw new Error(t('Còn {n} khoản chưa khôi phục được, xem trong Thùng rác.', { n: failed }));
});

/** Chọn một mục trong danh sách; trả về mã hoặc undefined. */
function choose(title, lead, options) {
  const ctl = openDialog({
    title, cls: 'small', light: true,
    body: h('div', { class: 'dialog-body' }, lead, h('ul', { class: 'pick-list' }, options.map((o) => h('li', {}, h('button', { type: 'button', onclick: () => ctl.close(o.id) }, emoji(o), h('span', { class: 'grow name' }, o.name)))))),
  });
  ctl.dialog.querySelector('.pick-list button')?.focus();
  return ctl.closed;
}

/** Danh mục chỉ hợp với một loại. Đang chọn lẫn nhiều loại thì nói rõ và cho làm riêng từng loại, thay vì để API từ chối cả lô. */
export async function bulkCategory(picked) {
  const by = { expense: picked.filter((x) => x.type === 'expense'), income: picked.filter((x) => x.type === 'income') };
  const rest = picked.length - by.expense.length - by.income.length;
  if (!by.expense.length && !by.income.length) { toast(t('Chuyển khoản và điều chỉnh số dư không có danh mục.'), 'bad'); return false; }
  let type = by.expense.length ? 'expense' : 'income';
  if ((by.expense.length && by.income.length) || rest) {
    const names = { expense: t('khoản chi', { n: by.expense.length }), income: t('khoản thu', { n: by.income.length }) };
    const parts = [...['expense', 'income'].filter((k) => by[k].length).map((k) => `${num(by[k].length)} ${names[k]}`), rest > 0 && t('{n} khoản không có danh mục', { n: rest })].filter(Boolean);
    const ctl = openDialog({
      title: t('Đổi danh mục'), cls: 'small', light: true,
      body: h('div', { class: 'dialog-body' }, h('p', {}, t('Bạn đang chọn {list}. Mỗi danh mục chỉ dùng cho thu hoặc chi, nên hãy đổi từng loại.', { list: parts.join(', ') })),
        h('div', { class: 'actions start' }, ['expense', 'income'].filter((k) => by[k].length).map((k) => button(k === 'expense' ? t('Chỉ đổi {n} khoản chi', { n: by[k].length }) : t('Chỉ đổi {n} khoản thu', { n: by[k].length }), () => ctl.close(k))))),
    });
    type = await ctl.closed;
    if (!type) return false;
  }
  const list = by[type];
  const id = await choose(t('Đổi danh mục'), h('p', { class: 'hint' }, counted(list.length)), usualOrder(pickable(type)));
  if (!id) return false;
  const old = groupBy(list, 'category_id');
  return run({ ids: ids(list), action: 'set_category', category_id: id }, t('Đã đổi {count} khoản sang {name}.', { count: num(list.length), n: list.length, name: category(id).name }),
    async () => { for (const [category_id, group] of old) await api.bulkTransactions({ ids: ids(group), action: 'set_category', category_id }); });
}

export async function bulkWallet(list) {
  const moves = list.filter((x) => x.type === 'transfer');
  const id = await choose(t('Đổi ví'), h('p', { class: 'hint' }, counted(list.length), moves.length > 0 && `. ${t('Với chuyển khoản, chỉ ví đi được đổi.')}`), activeWallets());
  if (!id) return false;
  const clash = moves.filter((x) => x.to_wallet_id === id).length;
  if (clash) {
    toast(t('Chưa đổi khoản nào: {n} chuyển khoản đang đi vào {name}, nên không thể đi từ chính ví đó. Bỏ chọn chúng rồi thử lại.', { n: clash, name: wallet(id).name }), 'bad');
    return false;
  }
  const old = groupBy(list, 'wallet_id');
  return run({ ids: ids(list), action: 'set_wallet', wallet_id: id }, t('Đã đổi {count} khoản sang ví {name}.', { count: num(list.length), n: list.length, name: wallet(id).name }),
    async () => { for (const [wallet_id, group] of old) await api.bulkTransactions({ ids: ids(group), action: 'set_wallet', wallet_id }); });
}

/** Thanh thao tác khi đang chọn; trên điện thoại nằm đè lên thanh điều hướng, đúng vùng ngón cái. */
export function pickBar({ picked, onall, ondone, wallets }) {
  const count = h('strong', { role: 'status' });
  let running = false;
  const act = (name, label, fn, cls = '') => button([icon(name), h('span', {}, label)], async () => {
    if (running) return;
    running = true;
    try { if (await fn(picked())) ondone(); } finally { running = false; }
  }, `quiet ${cls}`);
  const tools = [act('trash', t('Xoá'), bulkDelete, 'danger-text'), act('tag', t('Danh mục', { n: 1 }), bulkCategory), wallets && act('wallet', t('Ví', { n: 1 }), bulkWallet)].filter(Boolean);
  const all = button('', onall, 'quiet slim');
  const el = h('div', { class: 'pickbar', role: 'toolbar', 'aria-label': t('Việc với các khoản đã chọn') },
    h('div', { class: 'pick-head' }, count, all, button(t('Xong'), ondone, 'quiet slim')), h('div', { class: 'pick-tools' }, tools));
  return {
    el,
    paint(allLabel) {
      const n = picked().length;
      count.textContent = n ? t('Đã chọn {n}', { n: num(n) }) : t('Chọn các khoản');
      all.textContent = allLabel || '';
      all.hidden = !allLabel;
      for (const b of tools) b.disabled = !n;
    },
  };
}
