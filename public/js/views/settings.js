import { h } from '../dom.js';
import { symbol } from '../format.js';
import { t } from '../i18n.js';
import { applySettings, installPrompt } from '../prefs.js';
import { CURRENCIES, LANGS, settings } from '../settings.js';
import { field } from '../ui.js';

export async function settingsView() {
  const select = (id, options, value, onchange) => {
    const el = h('select', { id }, options.map(([v, l]) => h('option', { value: v, lang: id === 's-lang' && v }, l)));
    el.value = value;
    el.addEventListener('change', () => onchange(el.value));
    return el;
  };
  const names = new Intl.DisplayNames([settings.lang], { type: 'currency' });
  const often = h('input', { type: 'checkbox', id: 's-order', checked: settings.catOrder === 'often', onchange: () => applySettings({ catOrder: often.checked ? 'often' : 'fixed' }) });
  const hotkey = h('input', { type: 'checkbox', id: 's-hotkey', checked: settings.hotkey === 'on', onchange: () => applySettings({ hotkey: hotkey.checked ? 'on' : 'off' }) });
  const install = installPrompt();
  return h('div', { class: 'narrow' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Cài đặt'))),
    h('section', { class: 'card settings' },
      field(t('Ngôn ngữ'), select('s-lang', Object.entries(LANGS), settings.lang, (v) => applySettings({ lang: v }))).el,
      field(t('Tiền tệ'), select('s-currency', CURRENCIES.map((c) => [c, `${c}, ${names.of(c)}`]), settings.currency, (v) => applySettings({ currency: v })),
        { hint: t('Chỉ đổi ký hiệu ({symbol}), không quy đổi số tiền đã ghi. Số tiền luôn là số nguyên.', { symbol: symbol() }) }).el,
      field(t('Màu giao diện'), select('s-theme', [['system', t('Theo hệ thống')], ['light', t('Sáng')], ['dark', t('Tối')]], window.sctTheme.get(), (v) => applySettings({ theme: v }))).el,
      h('label', { class: 'consent' }, often, h('span', {}, t('Xếp danh mục hay dùng lên trước khi chọn'), h('span', { class: 'hint block' }, t('Tắt đi để giữ thứ tự cố định.')))),
      h('div', { class: 'keys-only' }, h('label', { class: 'consent' }, hotkey, h('span', {}, t('Phím tắt N để ghi khoản mới'), h('span', { class: 'hint block' }, t('Tắt đi nếu bạn hay bấm nhầm hoặc điều khiển máy bằng giọng nói.')))))),
    install && h('section', { class: 'card settings' }, h('h2', {}, t('Mở sổ như một ứng dụng')),
      h('p', {}, t('Cài lên thiết bị để mở nhanh từ màn hình chính. Dữ liệu vẫn nằm ở chỗ cũ.')), h('div', { class: 'actions start' }, install)));
}
