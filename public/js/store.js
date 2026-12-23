import { api } from './api.js';
import { t } from './i18n.js';

let list = null;

export async function loadCategories(signal) {
  list = await api.categories(signal);
  return list;
}
export const ensureCategories = () => (list ? Promise.resolve(list) : loadCategories());
export const categoriesOf = (type) => (list || []).filter((c) => c.type === type);
export const category = (id) =>
  (list || []).find((c) => c.id === id) || { id, name: t('Danh mục không rõ'), type: 'expense', color: '#7a7594', icon: '❔' };

/* Báo cho màn hình hiện tại, và các tab khác đang mở, tải lại sau khi dữ liệu đổi. */
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('sochitieu') : null;
export function changed() {
  window.dispatchEvent(new Event('data-changed'));
  channel?.postMessage('changed');
}
channel?.addEventListener('message', () => {
  if (!document.querySelector('dialog[open]')) window.dispatchEvent(new Event('data-changed'));
});
