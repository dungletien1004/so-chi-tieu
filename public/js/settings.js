// Cài đặt trên thiết bị này. Chạy được cả trong Node (không có localStorage) để test.
const mem = new Map(); // những gì localStorage không nhận
export function readSetting(key) {
  if (mem.has(key)) return mem.get(key);
  try { return localStorage.getItem('sct-' + key); } catch { return null; }
}
export function writeSetting(key, value) {
  try { localStorage.setItem('sct-' + key, value); mem.delete(key); } catch { mem.set(key, value); /* chỉ nhớ trong phiên này */ }
}

export const LANGS = { vi: 'Tiếng Việt', en: 'English' };
export const CURRENCIES = ['VND', 'USD', 'EUR', 'GBP', 'JPY', 'KRW', 'CNY', 'TWD', 'THB', 'SGD', 'AUD', 'CAD'];

/**
 * Chưa chọn ngôn ngữ thì theo trình duyệt: có tiếng Việt trong danh sách là dùng tiếng Việt, không thì tiếng Anh.
 * `known`: người đã dùng sổ từ bản trước, khi mặc định luôn là tiếng Việt; không đổi ngôn ngữ sau lưng họ.
 */
export const pickLang = (saved, languages, known = false) =>
  (Object.hasOwn(LANGS, saved ?? '') ? saved : known || !languages || languages.some((x) => /^vi\b/i.test(x)) ? 'vi' : 'en');

const savedLang = readSetting('lang');
const savedCurrency = readSetting('currency');
const savedOrder = readSetting('catOrder');
export const settings = {
  lang: pickLang(savedLang, globalThis.document && navigator.languages, !!readSetting('mode')),
  currency: CURRENCIES.includes(savedCurrency) ? savedCurrency : 'VND',
  /** Thứ tự danh mục khi chọn: 'often' (hay dùng trước) hoặc 'fixed'. */
  catOrder: savedOrder === 'fixed' ? 'fixed' : 'often',
  /** Phím tắt một chữ (N). Tắt được, vì người ra lệnh bằng giọng nói hay gõ nhầm phím có thể bấm phải (WCAG 2.1.4). */
  hotkey: readSetting('hotkey') === 'off' ? 'off' : 'on',
};
// Ghi lại ngay lựa chọn của lần đầu, để các lần sau không phải đoán lại.
if (globalThis.document && !savedLang) writeSetting('lang', settings.lang);
export function setSetting(key, value) {
  settings[key] = value;
  writeSetting(key, value);
}
