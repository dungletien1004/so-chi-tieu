// Đổi ngôn ngữ, tiền tệ, màu giao diện và nút cài ứng dụng.
import { api } from './api.js';
import { defaultCategories, defaultWallet } from './core.js';
import { t, translateStatic } from './i18n.js';
import { paintNav } from './menu.js';
import { LANGS, setSetting, settings } from './settings.js';
import { loadCategories } from './store.js';
import { button } from './ui.js';

const otherLang = () => (settings.lang === 'vi' ? 'en' : 'vi');

export function paintShell() {
  translateStatic();
  paintNav();
  const lang = document.getElementById('lang');
  lang.textContent = LANGS[otherLang()];
  lang.lang = otherLang();
  const add = document.getElementById('add-tx');
  if (settings.hotkey === 'on') add.setAttribute('aria-keyshortcuts', 'N'); else add.removeAttribute('aria-keyshortcuts');
  add.querySelector('kbd').hidden = settings.hotkey !== 'on';
}

/** Danh mục và ví mặc định viết bằng ngôn ngữ `lang`. */
function namesIn(lang) {
  const keep = settings.lang;
  settings.lang = lang;
  try { return { list: defaultCategories(), purse: defaultWallet().name }; } finally { settings.lang = keep; }
}
/**
 * Sổ chưa ghi gì mà danh mục mặc định còn mang tên ở ngôn ngữ kia thì đổi tên theo ngôn ngữ đang dùng, cả ví mặc định.
 * Mục người dùng tự đặt không khớp tên mặc định nên không bị đụng tới.
 */
export async function localizeDefaults() {
  const [from, to] = [namesIn(otherLang()), namesIn(settings.lang)];
  const list = await loadCategories();
  let renamed = false;
  for (const c of list) {
    const i = from.list.findIndex((d) => d.name === c.name && d.type === c.type && d.icon === c.icon);
    if (i < 0 || to.list[i].name === c.name || list.some((x) => x.type === c.type && x.name === to.list[i].name)) continue;
    await api.updateCategory(c.id, { name: to.list[i].name, color: c.color, icon: c.icon });
    renamed = true;
  }
  if (renamed) await loadCategories();
  const purses = await api.wallets();
  if (purses.length === 1 && purses[0].name === from.purse && from.purse !== to.purse) await api.updateWallet(purses[0].id, { ...purses[0], name: to.purse });
}

export function applySettings({ lang, currency, theme, catOrder, hotkey }) {
  if (lang) setSetting('lang', lang);
  if (currency) setSetting('currency', currency);
  if (catOrder) setSetting('catOrder', catOrder);
  if (hotkey) setSetting('hotkey', hotkey);
  if (theme) window.sctTheme.set(theme);
  paintShell();
  window.dispatchEvent(new Event('data-changed'));
}

export function wireShell() {
  document.getElementById('lang').addEventListener('click', () => applySettings({ lang: otherLang() }));
}

/* ---------- Cài lên màn hình chính ---------- */
let deferred = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
addEventListener('appinstalled', () => { deferred = null; });
export function installPrompt() {
  if (!deferred) return null;
  const b = button(t('Cài ứng dụng lên thiết bị'), async () => {
    const e = deferred;
    deferred = null;
    b.remove();
    await e.prompt();
  });
  return b;
}
