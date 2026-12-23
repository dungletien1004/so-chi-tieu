// Mục "Thêm" trên điện thoại: mọi màn hình không có chỗ ở thanh dưới.
import { h, icon } from '../dom.js';
import { t } from '../i18n.js';
import { inMore } from '../menu.js';

export async function more() {
  return h('div', { class: 'narrow' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Thêm'))),
    h('ul', { class: 'card menu-list' }, inMore().map((m) => h('li', {}, h('a', { href: `#/${m.route}` }, icon(m.icon), h('span', { class: 'grow' }, m.label()), icon('right'))))));
}
