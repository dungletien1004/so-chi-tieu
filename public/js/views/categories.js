import { api } from '../api.js';
import { isEmoji, MAX_NAME } from '../core.js';
import { h, icon } from '../dom.js';
import { num } from '../format.js';
import { usualOrder } from '../guess.js';
import { t } from '../i18n.js';
import { href } from '../nav.js';
import { categoriesOf, changed, loadCategories, recent } from '../store.js';
import { typeSwitch } from '../txform.js';
import { busy, button, confirmDialog, emoji, emptyState, errorBox, field, group, openDialog, showErrors, toast, uid } from '../ui.js';

const COLORS = [['#ef4444', 'Đỏ'], ['#f97316', 'Cam'], ['#eab308', 'Vàng'], ['#84cc16', 'Xanh nõn chuối'], ['#22c55e', 'Xanh lá'], ['#14b8a6', 'Xanh ngọc'],
  ['#0ea5e9', 'Xanh da trời'], ['#3b82f6', 'Xanh dương'], ['#8b5cf6', 'Tím'], ['#ec4899', 'Hồng'], ['#a16207', 'Nâu'], ['#64748b', 'Xám']];
const EMOJI = ['🍜', '☕', '🍺', '🛵', '⛽', '🚌', '✈️', '🏠', '🧾', '💡', '📱', '🛒', '👕', '💄', '🎬', '🎮', '⚽', '💊', '🦷', '📚', '👶', '🐶', '🌱', '🔧', '💝', '🙏', '💰', '💵', '🎁', '📈', '🏦', '📦'];

async function edit(cat, startType) {
  let type = cat?.type || startType;
  const name = h('input', { type: 'text', maxlength: MAX_NAME, autocomplete: 'off', value: cat?.name || '' });
  const start = cat?.color.toLowerCase() || COLORS[Math.floor(Math.random() * COLORS.length)][0];
  const custom = h('input', { type: 'color', value: start, 'aria-label': t('Màu khác') });
  const colorName = uid('color');
  const radios = COLORS.map(([hex, label]) => h('label', { class: 'dot', title: t(label) },
    h('input', { type: 'radio', name: colorName, value: hex, checked: hex === start, 'aria-label': t(label), onchange: () => { custom.value = hex; paint(); } }),
    h('span', { style: { background: hex } })));
  custom.addEventListener('input', () => { for (const r of radios) r.firstChild.checked = r.firstChild.value === custom.value; paint(); });

  const glyph = h('input', { type: 'text', class: 'glyph', autocomplete: 'off', value: cat?.icon || '📦', 'aria-label': t('Emoji khác'), maxlength: 32 });
  const picks = h('div', { class: 'emoji-grid' }, EMOJI.map((e) => button(e, () => { glyph.value = e; paint(); }, 'pick', { 'data-e': e })));
  const face = h('span', { class: 'emoji big', 'aria-hidden': 'true' });
  const paint = () => {
    face.textContent = glyph.value.trim();
    face.style.setProperty('--c', custom.value);
    for (const b of picks.children) b.setAttribute('aria-pressed', String(b.dataset.e === glyph.value.trim()));
  };
  glyph.addEventListener('focus', () => glyph.select());
  glyph.addEventListener('input', paint);
  paint();

  const fields = {
    name: field(t('Tên danh mục'), name),
    ...(cat ? {} : { type: group(t('Loại'), typeSwitch(type, (v) => { type = v; }), 'bare') }),
    icon: field(t('Biểu tượng'), glyph, { hint: t('Chọn bên dưới hoặc gõ một emoji khác.'), control: h('div', { class: 'glyph-row' }, face, glyph) }),
    color: group(t('Màu'), h('div', { class: 'dots' }, radios, custom)),
  };
  fields.icon.el.append(picks);
  const err = errorBox();
  const save = h('button', { type: 'submit', class: 'btn primary save' }, t('Lưu danh mục'));
  const ctl = openDialog({
    title: cat ? t('Sửa danh mục') : t('Thêm danh mục'),
    body: h('form', { class: 'dialog-body', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (save.getAttribute('aria-busy') === 'true') return;
      const body = { name: name.value.trim(), color: custom.value, icon: glyph.value.trim() };
      const errors = {};
      if (!body.name) errors.name = t('Nhập tên danh mục.');
      if (!isEmoji(body.icon)) errors.icon = t('Biểu tượng phải là đúng một emoji.');
      if (!showErrors(fields, err, errors)) return;
      ctl.lock(true);
      try {
        await busy(save, t('Đang lưu…'), () => (cat ? api.updateCategory(cat.id, body) : api.createCategory({ ...body, type })));
        ctl.lock(false);
        ctl.close(true);
      } catch (x) {
        ctl.lock(false);
        if (ctl.open) showErrors(fields, err, x.code === 'CONFLICT' ? { name: x.message } : x.fields, x.message); else toast(x.message, 'bad');
      }
    } }, Object.values(fields).map((f) => f.el), err,
    cat && h('div', { class: 'actions start' }, button([icon('trash'), t('Xoá danh mục')], async () => { if (await remove(cat)) ctl.close(); }, 'quiet danger-text')),
    h('div', { class: 'actions sticky' }, save)),
  });
  name.focus();
  if (await ctl.closed) { toast(t('Đã lưu danh mục {name}.', { name: name.value.trim() })); changed(); }
}

async function remove(c) {
  const done = await confirmDialog({
    title: t('Xoá danh mục {name}?', { name: c.name }),
    message: h('p', {}, c.type === 'expense' ? t('Hạn mức của danh mục này (nếu có) cũng bị xoá theo.') : t('Không thể hoàn tác.')),
    confirmLabel: t('Xoá danh mục'),
    action: () => api.deleteCategory(c.id),
    onError: (e) => e.code === 'CONFLICT' && [
      t('Chưa xoá được vì “{name}” vẫn còn giao dịch. Hãy chuyển các giao dịch đó sang danh mục khác hoặc xoá chúng trước.', { name: c.name }), ' ',
      h('a', { href: href('giao-dich', { all: 1, category_id: c.id }) }, t('Xem các giao dịch này'))],
  });
  if (done) { toast(t('Đã xoá danh mục.')); changed(); }
  return done;
}

/** Số khoản của từng danh mục. Sổ lớn hơn phần đã tải thì hỏi từng danh mục, sau khi danh sách đã hiện. */
async function counts(list) {
  const past = await recent();
  if (past.complete) return new Map(list.map((c) => [c.id, past.filter((x) => x.category_id === c.id).length]));
  return new Map(await Promise.all(list.map(async (c) => [c.id, (await api.transactions({ category_id: c.id, limit: 1 })).total])));
}

let tab = 'expense';
export async function categories(params, signal) {
  await loadCategories(signal);
  const body = h('div', { class: 'cat-panel' });
  function paint() {
    const list = usualOrder(categoriesOf(tab));
    const subs = new Map();
    body.replaceChildren(
      list.length ? h('ul', { class: 'card cat-list' }, list.map((c) => {
        subs.set(c.id, h('span', { class: 'hint' }));
        return h('li', {}, h('button', { type: 'button', id: `c-edit-${c.id}`, onclick: () => edit(c) }, emoji(c),
          h('span', { class: 'grow' }, h('span', { class: 'name' }, c.name), subs.get(c.id)), h('span', { class: 'sr' }, t('Sửa')), icon('right')));
      })) : h('div', { class: 'card' }, emptyState(t('Chưa có danh mục nào'), t('Thêm một danh mục để bắt đầu ghi.'))),
      h('div', { class: 'actions start' }, button([icon('plus'), tab === 'expense' ? t('Thêm danh mục chi') : t('Thêm danh mục thu')], () => edit(null, tab), '', { id: 'add-cat' })));
    counts(list).then((map) => { for (const [id, el] of subs) el.textContent = t('{count} khoản', { count: num(map.get(id)), n: map.get(id) }); }, () => {});
  }
  paint();
  return h('div', { class: 'narrow' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Danh mục', { n: 2 }))),
    typeSwitch(tab, (v) => { tab = v; paint(); }), body);
}
