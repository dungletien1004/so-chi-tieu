// Hộp chọn danh mục (hoặc "chuyển khoản với ví khác của tôi") cho một dòng, một nhóm người nhận hoặc nhiều dòng một lúc.
import { h } from '../dom.js';
import { usualOrder } from '../guess.js';
import { t } from '../i18n.js';
import { pickable } from '../store.js';
import { emoji, openDialog } from '../ui.js';

/**
 * @param same số dòng khác cùng người nhận; có thì mời áp cho cả nhóm
 * @returns { choice: { cat } | { move }, whole } hoặc undefined khi đóng
 */
export function pickChoice({ title, type, current, same = 0, name = '', wallets = [] }) {
  const whole = same > 0 && h('input', { type: 'checkbox', checked: true, id: 'pick-whole' });
  const done = (choice) => ctl.close({ choice, whole: !!whole && whole.checked });
  const cats = usualOrder(pickable(type));
  const out = type === 'expense';
  const ctl = openDialog({
    title, cls: 'bank-pick', light: true,
    body: h('div', { class: 'dialog-body' },
      whole && h('label', { class: 'consent' }, whole, h('span', {}, t('Áp cho cả {n} dòng của “{name}”', { n: same + 1, name }), h('span', { class: 'hint block' }, t('Lần sau gặp lại sẽ tự chọn danh mục này.')))),
      cats.length ? h('div', { class: 'cat-grid' }, cats.map((c) => h('button', { type: 'button', class: 'btn cat-more', 'aria-pressed': String(current?.cat === c.id), onclick: () => done({ cat: c.id }) }, emoji(c), h('span', { class: 'cat-name' }, c.name))))
        : h('p', { class: 'hint' }, t('Chưa có danh mục loại này.')),
      !out && h('p', { class: 'hint' }, t('Tiền được hoàn lại? Sổ chưa trừ được vào khoản chi cũ nên sẽ ghi là khoản thu. Nếu được hoàn đủ, bạn có thể bỏ chọn cả khoản chi lẫn khoản hoàn.')),
      wallets.length > 0 && h('div', { class: 'bank-moves' }, h('h3', {}, out ? t('Hoặc: chuyển sang ví khác của tôi') : t('Hoặc: chuyển từ ví khác của tôi')),
        h('p', { class: 'hint' }, t('Không tính vào thu hay chi. Rút tiền mặt, nạp ví điện tử cũng thuộc loại này.')),
        h('div', { class: 'chips' }, wallets.map((w) => h('button', { type: 'button', class: 'btn chip', 'aria-pressed': String(current?.move === w.id), onclick: () => done({ move: w.id }) },
          h('span', { 'aria-hidden': 'true' }, w.icon), w.name))))),
  });
  (ctl.dialog.querySelector('.cat-grid [aria-pressed=true]') || ctl.dialog.querySelector('.cat-grid button') || whole)?.focus?.();
  return ctl.closed;
}
