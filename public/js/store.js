import { api } from './api.js';
import { t } from './i18n.js';
import { askToPersist } from './persist.js';

let list = null;

export async function loadCategories(signal) {
  list = await api.categories(signal);
  return list;
}
export const ensureCategories = () => (list ? Promise.resolve(list) : loadCategories());
export const allCategories = () => list || [];
export const categoriesOf = (type) => (list || []).filter((c) => c.type === type);
export const category = (id) =>
  (list || []).find((c) => c.id === id) || { id, name: t('Danh mục không rõ'), type: 'expense', color: '#7a7594', icon: '❔' };

/* ---------- Giao dịch gần đây, dùng để gợi ý và nhắc ---------- */
const PAGE = 500;
const MAX_PAST = 1000;
let past = null;
/** Tối đa 1.000 giao dịch mới nhất, mới trước. Chỉ phục vụ gợi ý nên tải lỗi thì coi như chưa có. */
export function recent() {
  return (past ||= (async () => {
    const first = await api.transactions({ limit: PAGE });
    const items = [...first.items];
    while (items.length < Math.min(first.total, MAX_PAST)) {
      const { items: more } = await api.transactions({ limit: PAGE, offset: items.length });
      if (!more.length) break;
      items.push(...more);
    }
    return items;
  })().catch(() => { past = null; return []; }));
}

/** Tạo giao dịch. Không có danh mục nào để gán (người dùng đã xoá hết) thì tạo lại "Khác" thay vì chặn lưu. */
export async function addEntry(body) {
  let { category_id } = body;
  if (!category_id) {
    const income = body.type === 'income';
    const made = await api.createCategory({ type: body.type, name: income ? t('Thu khác') : t('Khác'), color: '#64748b', icon: income ? '💵' : '📦' });
    category_id = made.id;
    await loadCategories();
  }
  const tx = await api.createTransaction({ ...body, category_id });
  askToPersist();
  return tx;
}

/* Báo cho màn hình hiện tại, và các tab khác đang mở, tải lại sau khi dữ liệu đổi. */
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('sochitieu') : null;
export function changed() {
  past = null;
  window.dispatchEvent(new Event('data-changed'));
  channel?.postMessage('changed');
}
channel?.addEventListener('message', () => {
  past = null;
  if (!document.querySelector('dialog[open]')) window.dispatchEvent(new Event('data-changed'));
});
