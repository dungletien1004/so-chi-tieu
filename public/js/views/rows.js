import { h } from '../dom.js';
import { dateText, dayLabel, money } from '../format.js';
import { t } from '../i18n.js';
import { category } from '../store.js';
import { duplicateTransaction, openTxForm, removeTransaction } from '../txform.js';
import { emoji, iconButton } from '../ui.js';

function row(tx, deletable) {
  const c = category(tx.category_id);
  const sign = tx.type === 'income' ? '+' : '−';
  const what = { name: c.name, amount: money(tx.amount), date: dateText(tx.date) };
  return h('li', { class: 'tx' },
    h('button', { type: 'button', class: 'tx-main', id: `tx-${tx.id}`, onclick: () => openTxForm(tx) },
      emoji(c),
      h('span', { class: 'tx-text' }, h('span', { class: 'tx-cat' }, c.name), tx.note && h('span', { class: 'tx-note' }, tx.note)),
      h('span', { class: `tx-amount ${tx.type}` }, sign + money(tx.amount)),
      h('span', { class: 'sr' }, t('Sửa'))),
    iconButton('copy', t('Nhân bản {name}, {amount}, {date}', what), () => duplicateTransaction(tx), { id: `copy-${tx.id}` }),
    deletable && iconButton('trash', t('Xoá {name}, {amount}, {date}', what), () => removeTransaction(tx), { id: `del-${tx.id}` }));
}

/** Danh sách giao dịch nhóm theo ngày. */
export function dayGroups(items, { deletable = false, level = 'h2' } = {}) {
  const days = new Map();
  for (const x of items) days.set(x.date, [...(days.get(x.date) || []), x]);
  return h('div', { class: 'days' }, [...days].map(([date, list]) =>
    h('section', {}, h(level, { class: 'day' }, dayLabel(date)), h('ul', { class: 'txs' }, list.map((x) => row(x, deletable))))));
}
