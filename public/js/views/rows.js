import { h } from '../dom.js';
import { stroke } from '../feedback.js';
import { dateText, dayLabel, money } from '../format.js';
import { t } from '../i18n.js';
import { face, isEntry, walletPath } from '../store.js';
import { duplicateTransaction, openTxForm, removeTransaction } from '../txform.js';
import { emoji, iconButton } from '../ui.js';

function row(tx, tools) {
  const c = face(tx);
  const entry = isEntry(tx);
  // Chuyển khoản và điều chỉnh số dư không phải thu hay chi: chữ nhạt, không dấu, kèm tên ví.
  const sign = { income: '+', expense: '−' }[tx.type] ?? '';
  const path = entry ? '' : walletPath(tx);
  // Ghi chú đã chiếm chỗ dòng chính thì dòng phụ của chuyển khoản dành cho "ví đi → ví đến"; điện thoại không đủ chỗ cho cả hai.
  const sub = !tx.note ? path && c.name : tx.type === 'transfer' ? path || c.name : [c.name, path].filter(Boolean).join(', ');
  const what = { name: tx.note || c.name, amount: money(tx.amount), date: dateText(tx.date) };
  const mark = stroke(tx.id);
  return h('li', { class: mark ? 'tx fresh' : 'tx' }, mark,
    h('button', { type: 'button', class: 'tx-main', id: `tx-${tx.id}`, onclick: () => openTxForm(tx) },
      emoji(c),
      h('span', { class: 'tx-text' }, h('span', { class: 'tx-title' }, tx.note || path || c.name), sub && h('span', { class: 'tx-note' }, sub)),
      h('span', { class: `tx-amount ${entry ? tx.type : 'plain'}` }, sign + money(tx.amount)),
      h('span', { class: 'sr' }, entry ? t('Sửa') : t('Xem'))),
    tools && h('div', { class: 'tx-tools' },
      entry && iconButton('copy', t('Nhân bản {name}, {amount}, {date}', what), () => duplicateTransaction(tx), { id: `copy-${tx.id}` }),
      iconButton('trash', t('Xoá {name}, {amount}, {date}', what), () => removeTransaction(tx), { id: `del-${tx.id}` })));
}

/**
 * Danh sách giao dịch nhóm theo ngày.
 * @param totalOf(date, list) tổng chi của ngày, hoặc null khi danh sách không đủ để biết
 * @param tools hiện nút nhân bản và xoá ở từng dòng (chỉ thấy trên máy tính)
 */
export function dayGroups(items, { tools = false, level = 'h2', totalOf }) {
  const days = new Map();
  for (const x of items) days.set(x.date, [...(days.get(x.date) || []), x]);
  return h('div', { class: 'days' }, [...days].map(([date, list]) => {
    const spent = totalOf(date, list);
    return h('section', {}, h('div', { class: 'day' }, h(level, {}, dayLabel(date)),
      spent > 0 && h('span', { class: 'day-sum' }, h('span', { class: 'sr' }, `${t('Chi')} `), `−${money(spent)}`)),
    h('ul', { class: 'txs' }, list.map((x) => row(x, tools))));
  }));
}
export const spentIn = (list) => list.reduce((a, x) => a + (x.type === 'expense' ? x.amount : 0), 0);
