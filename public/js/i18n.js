// Tiếng Việt là ngôn ngữ gốc và cũng là khoá tra. Thêm ngôn ngữ: thêm một file như en.js rồi khai báo ở đây và trong settings.js.
import { settings } from './settings.js';
import en from './en.js';

const DICTS = { en };

/** Có bản dịch cho ngôn ngữ đang chọn không (tiếng Việt thì luôn có). */
export const known = (key) => settings.lang === 'vi' || Object.hasOwn(DICTS[settings.lang], key);

/** t('Xoá {name}?', { name }). Bản dịch dạng "số ít|số nhiều" chọn theo params.n. */
export function t(key, params) {
  let out = DICTS[settings.lang]?.[key] ?? key;
  if (params && out.includes('|')) out = out.split('|')[params.n === 1 ? 0 : 1];
  return params ? out.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : out;
}

/** Dịch chữ tĩnh trong index.html (phần tử có data-t). */
export function translateStatic() {
  document.documentElement.lang = settings.lang;
  for (const el of document.querySelectorAll('[data-t]')) {
    el.dataset.t ||= el.textContent;
    el.textContent = t(el.dataset.t);
  }
  document.getElementById('nav').setAttribute('aria-label', t('Chính'));
  document.querySelector('meta[name=description]').content = t('Sổ thu chi cá nhân: ghi nhanh, chạy offline, dữ liệu nằm trên máy của bạn.');
}
