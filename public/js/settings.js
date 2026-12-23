// Cài đặt trên thiết bị này. Chạy được cả trong Node (không có localStorage) để test.
const mem = new Map();
export function readSetting(key) {
  try { return localStorage.getItem('sct-' + key); } catch { return mem.get(key) ?? null; }
}
export function writeSetting(key, value) {
  mem.set(key, value);
  try { localStorage.setItem('sct-' + key, value); } catch { /* chỉ nhớ trong phiên này */ }
}

export const LANGS = { vi: 'Tiếng Việt', en: 'English' };
export const CURRENCIES = ['VND', 'USD', 'EUR', 'GBP', 'JPY', 'KRW', 'CNY', 'TWD', 'THB', 'SGD', 'AUD', 'CAD'];

const savedLang = readSetting('lang');
const savedCurrency = readSetting('currency');
const savedOrder = readSetting('catOrder');
export const settings = {
  lang: Object.hasOwn(LANGS, savedLang ?? '') ? savedLang : 'vi',
  currency: CURRENCIES.includes(savedCurrency) ? savedCurrency : 'VND',
  /** Thứ tự danh mục khi chọn: 'often' (hay dùng trước) hoặc 'fixed'. */
  catOrder: savedOrder === 'fixed' ? 'fixed' : 'often',
};
export function setSetting(key, value) {
  settings[key] = value;
  writeSetting(key, value);
}
