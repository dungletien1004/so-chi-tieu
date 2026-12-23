// Đổi ngôn ngữ, tiền tệ, màu giao diện và nút cài ứng dụng.
import { t, translateStatic } from './i18n.js';
import { LANGS, setSetting, settings } from './settings.js';
import { button } from './ui.js';

const THEMES = ['system', 'light', 'dark'];

export function paintShell() {
  translateStatic();
  const mode = window.sctTheme.get();
  const theme = document.getElementById('theme');
  const names = { system: t('Theo hệ thống'), light: t('Sáng'), dark: t('Tối') };
  theme.textContent = `${{ system: '◐', light: '☀', dark: '☾' }[mode]} ${names[mode]}`;
  theme.setAttribute('aria-label', t('Màu giao diện: {name}. Nhấn để đổi.', { name: names[mode] }));
  const other = settings.lang === 'vi' ? 'en' : 'vi';
  const lang = document.getElementById('lang');
  lang.textContent = LANGS[other];
  lang.lang = other;
}

export function applySettings({ lang, currency, theme, catOrder }) {
  if (lang) setSetting('lang', lang);
  if (currency) setSetting('currency', currency);
  if (catOrder) setSetting('catOrder', catOrder);
  if (theme) window.sctTheme.set(theme);
  paintShell();
  window.dispatchEvent(new Event('data-changed'));
}

export function wireShell() {
  document.getElementById('theme').addEventListener('click', () => {
    applySettings({ theme: THEMES[(THEMES.indexOf(window.sctTheme.get()) + 1) % 3] });
  });
  document.getElementById('lang').addEventListener('click', () => applySettings({ lang: settings.lang === 'vi' ? 'en' : 'vi' }));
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
