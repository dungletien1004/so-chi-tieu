import { h } from '../dom.js';
import { stroke } from '../feedback.js';
import { dateText, dayLabel, money } from '../format.js';
import { t } from '../i18n.js';
import { face, isEntry, manyWallets, walletPath } from '../store.js';
import { duplicateTransaction, openTxForm, removeTransaction } from '../txform.js';
import { emoji, iconButton } from '../ui.js';

/** Biểu tượng, tên, dòng phụ và số tiền của một khoản; dùng chung cho danh sách, thùng rác và khoản chờ xác nhận. */
export function txFace(tx, note = null) {
  const c = face(tx);
  const entry = isEntry(tx);
  // Chuyển khoản và điều chỉnh số dư không phải thu hay chi: chữ nhạt, kèm tên ví. Điều chỉnh tăng ghi dấu + để phân biệt với giảm.
  const sign = { income: '+', expense: '−' }[tx.type] ?? (tx.type === 'adjustment' && tx.amount > 0 ? '+' : '');
  const path = tx.type === 'transfer' || manyWallets() ? walletPath(tx) : '';
  // Ghi chú đã chiếm chỗ dòng chính thì dòng phụ của chuyển khoản dành cho "ví đi → ví đến"; điện thoại không đủ chỗ cho cả hai.
  const title = tx.note || (tx.type === 'transfer' && path) || c.name;
  const sub = [title !== c.name && !(tx.type === 'transfer' && tx.note && path) && c.name, title !== path && path, note].filter(Boolean).join(', ');
  return [emoji(c),
    h('span', { class: 'tx-text' }, h('span', { class: 'tx-title' }, title), sub && h('span', { class: 'tx-note' }, sub)),
    h('span', { class: `tx-amount ${entry ? tx.type : 'plain'}` }, sign + money(tx.amount))];
}

function row(tx, tools, picking) {
  const c = face(tx);
  const what = { name: tx.note || c.name, amount: money(tx.amount), date: dateText(tx.date) };
  if (picking) {
    return h('li', { class: 'tx' }, h('label', { class: 'tx-main pick-row' },
      h('input', { type: 'checkbox', id: `tx-${tx.id}`, checked: picking.has(tx.id), onchange: (e) => picking.toggle(tx, e.target.checked) }), txFace(tx)));
  }
  const mark = stroke(tx.id);
  return h('li', { class: mark ? 'tx fresh' : 'tx' }, mark,
    h('button', { type: 'button', class: 'tx-main', id: `tx-${tx.id}`, 'data-id': tx.id, onclick: () => openTxForm(tx) }, txFace(tx), h('span', { class: 'sr' }, t('Sửa'))),
    tools && h('div', { class: 'tx-tools' },
      tx.type !== 'adjustment' && iconButton('copy', t('Nhân bản {name}, {amount}, {date}', what), () => duplicateTransaction(tx), { id: `copy-${tx.id}` }),
      iconButton('trash', t('Xoá {name}, {amount}, {date}', what), () => removeTransaction(tx), { id: `del-${tx.id}` })));
}

/**
 * Danh sách giao dịch nhóm theo ngày.
 * @param totalOf(date, list) tổng chi của ngày, hoặc null khi danh sách không đủ để biết
 * @param tools hiện nút nhân bản và xoá ở từng dòng (chỉ thấy trên máy tính)
 * @param picking { has(id), toggle(tx, on) } khi đang chọn nhiều: mỗi dòng thành một ô đánh dấu
 */
export function dayGroups(items, { tools = false, level = 'h2', totalOf, picking = null }) {
  const days = new Map();
  for (const x of items) days.set(x.date, [...(days.get(x.date) || []), x]);
  return h('div', { class: 'days' }, [...days].map(([date, list]) => {
    const spent = totalOf(date, list);
    return h('section', {}, h('div', { class: 'day' }, h(level, {}, dayLabel(date)),
      spent > 0 && h('span', { class: 'day-sum' }, h('span', { class: 'sr' }, `${t('Chi')} `), `−${money(spent)}`)),
    h('ul', { class: 'txs' }, list.map((x) => row(x, tools, picking))));
  }));
}
export const spentIn = (list) => list.reduce((a, x) => a + (x.type === 'expense' ? x.amount : 0), 0);
