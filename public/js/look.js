// Ô chọn emoji và màu, dùng chung cho danh mục và ví.
import { h } from './dom.js';
import { t } from './i18n.js';
import { button, field, group, uid } from './ui.js';

export const COLORS = [['#ef4444', 'Đỏ'], ['#f97316', 'Cam'], ['#eab308', 'Vàng'], ['#84cc16', 'Xanh nõn chuối'], ['#22c55e', 'Xanh lá'], ['#14b8a6', 'Xanh ngọc'],
  ['#0ea5e9', 'Xanh da trời'], ['#3b82f6', 'Xanh dương'], ['#8b5cf6', 'Tím'], ['#ec4899', 'Hồng'], ['#a16207', 'Nâu'], ['#64748b', 'Xám']];

/** Trả về { fields: { icon, color }, read(), set({ icon, color }) }. `ontouch`: người dùng vừa tự chọn. */
export function lookPicker({ icon, color, emojis, ontouch = () => {} }) {
  const custom = h('input', { type: 'color', value: color, 'aria-label': t('Màu khác') });
  const name = uid('color');
  const radios = COLORS.map(([hex, label]) => h('label', { class: 'dot', title: t(label) },
    h('input', { type: 'radio', name, value: hex, checked: hex === color, 'aria-label': t(label), onchange: () => { custom.value = hex; ontouch(); paint(); } }),
    h('span', { style: { background: hex } })));
  const mark = () => { for (const r of radios) r.firstChild.checked = r.firstChild.value === custom.value; };
  custom.addEventListener('input', () => { ontouch(); mark(); paint(); });

  const glyph = h('input', { type: 'text', class: 'glyph', autocomplete: 'off', value: icon, 'aria-label': t('Emoji khác'), maxlength: 32 });
  const picks = h('div', { class: 'emoji-grid', role: 'group', 'aria-label': t('Biểu tượng') }, emojis.map((e) => button(e, () => { glyph.value = e; ontouch(); paint(); }, 'pick', { 'data-e': e })));
  const face = h('span', { class: 'emoji big', 'aria-hidden': 'true' });
  function paint() {
    face.textContent = glyph.value.trim();
    face.style.setProperty('--c', custom.value);
    for (const b of picks.children) b.setAttribute('aria-pressed', String(b.dataset.e === glyph.value.trim()));
  }
  glyph.addEventListener('focus', () => glyph.select());
  glyph.addEventListener('input', () => { ontouch(); paint(); });
  paint();

  const fields = {
    icon: field(t('Biểu tượng'), glyph, { hint: t('Chọn bên dưới hoặc gõ một emoji khác.'), control: h('div', { class: 'glyph-row' }, face, glyph) }),
    color: group(t('Màu'), h('div', { class: 'dots' }, radios, custom)),
  };
  fields.icon.el.append(picks);
  return {
    fields,
    read: () => ({ icon: glyph.value.trim(), color: custom.value }),
    set(next) { glyph.value = next.icon; custom.value = next.color; mark(); paint(); },
  };
}
