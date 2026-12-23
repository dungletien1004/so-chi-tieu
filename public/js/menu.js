// Danh sách màn hình trong thanh điều hướng. Thêm một màn hình: thêm một dòng ở đây và một dòng trong VIEWS của main.js.
import { h, icon } from './dom.js';
import { t } from './i18n.js';

/**
 * place: 'tab'   thanh dưới (điện thoại) và thanh bên (máy tính)
 *        'more'  mục "Thêm" (điện thoại) và phần dưới đường kẻ của thanh bên
 *        'last'  như 'more' nhưng nằm ở đáy thanh bên
 *        'phone' chỉ có trên thanh dưới của điện thoại
 */
export const MENU = [
  { route: 'tong-quan', place: 'tab', icon: 'chart', label: () => t('Tổng quan') },
  { route: 'giao-dich', place: 'tab', icon: 'list', label: () => t('Giao dịch') },
  { route: 'ngan-sach', place: 'tab', icon: 'gauge', label: () => t('Ngân sách') },
  { route: 'them', place: 'phone', icon: 'more', label: () => t('Thêm') },
  { route: 'vi', place: 'more', icon: 'wallet', label: () => t('Ví', { n: 2 }) },
  { route: 'dinh-ky', place: 'more', icon: 'repeat', label: () => t('Định kỳ') },
  { route: 'danh-muc', place: 'more', icon: 'tag', label: () => t('Danh mục', { n: 2 }) },
  { route: 'thung-rac', place: 'more', icon: 'trash', label: () => t('Thùng rác') },
  { route: 'nhap-sao-ke', place: 'more', icon: 'bank', label: () => t('Nhập sao kê') },
  { route: 'du-lieu', place: 'more', icon: 'save', label: () => t('Sao lưu và dữ liệu') },
  { route: 'cai-dat', place: 'last', icon: 'sliders', label: () => t('Cài đặt') },
];
export const inMore = () => MENU.filter((m) => m.place === 'more' || m.place === 'last');
export const menuItem = (route) => MENU.find((m) => m.route === route);

export function paintNav() {
  document.getElementById('nav').replaceChildren(...MENU.map((m) =>
    h('a', { href: `#/${m.route}`, class: m.place, 'data-route': m.route }, icon(m.icon), h('span', {}, m.label()))));
}

export function markNav(route) {
  for (const a of document.querySelectorAll('#nav a')) {
    const on = a.dataset.route === route;
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    // Đang ở một màn hình con của "Thêm" thì tab Thêm cũng sáng.
    a.classList.toggle('on', on || (a.dataset.route === 'them' && inMore().some((m) => m.route === route)));
  }
}
