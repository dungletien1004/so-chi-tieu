import { h } from '../dom.js';
import { stroke } from '../feedback.js';
import { dateText, dayLabel, money } from '../format.js';
import { t } from '../i18n.js';
import { category } from '../store.js';
import { duplicateTransaction, openTxForm, removeTransaction } from '../txform.js';
import { emoji, iconButton } from '../ui.js';

const isEntry = (tx) => tx.type === 'income' || tx.type === 'expense';

/** Chuyển khoản và điều chỉnh số dư không phải thu hay chi: chữ nhạt, không dấu, chưa có form sửa riêng. */
function plainRow(tx) {
  const move = tx.type === 'transfer';
  return h('li', { class: 'tx' }, h('div', { class: 'tx-main' },
    h('span', { class: 'emoji', 'aria-hidden': 'true' }, move ? '🔁' : '⚖️'),
    h('span', { class: 'tx-text' }, h('span', { class: 'tx-title' }, tx.note || (move ? t('Chuyển khoản') : t('Điều chỉnh số dư'))),
      tx.note && h('span', { class: 'tx-note' }, move ? t('Chuyển khoản') : t('Điều chỉnh số dư'))),
    h('span', { class: 'tx-amount plain' }, money(tx.amount))));
}

function row(tx, tools) {
  if (!isEntry(tx)) return plainRow(tx);
  const c = category(tx.category_id);
  const sign = tx.type === 'income' ? '+' : '−';
  const what = { name: tx.note || c.name, amount: money(tx.amount), date: dateText(tx.date) };
  const mark = stroke(tx.id);
  return h('li', { class: mark ? 'tx fresh' : 'tx' }, mark,
    h('button', { type: 'button', class: 'tx-main', id: `tx-${tx.id}`, onclick: () => openTxForm(tx) },
      emoji(c),
      h('span', { class: 'tx-text' }, h('span', { class: 'tx-title' }, tx.note || c.name), tx.note && h('span', { class: 'tx-note' }, c.name)),
      h('span', { class: `tx-amount ${tx.type}` }, sign + money(tx.amount)),
      h('span', { class: 'sr' }, t('Sửa'))),
    tools && h('div', { class: 'tx-tools' },
      iconButton('copy', t('Nhân bản {name}, {amount}, {date}', what), () => duplicateTransaction(tx), { id: `copy-${tx.id}` }),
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
