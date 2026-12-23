import { api } from '../api.js';
import { isEmoji, MAX_NAME } from '../core.js';
import { h, icon } from '../dom.js';
import { num } from '../format.js';
import { usualOrder } from '../guess.js';
import { t } from '../i18n.js';
import { COLORS, lookPicker } from '../look.js';
import { href } from '../nav.js';
import { reorderButton, reorderDialog } from '../reorder.js';
import { setSetting, settings } from '../settings.js';
import { categoriesOf, changed, loadCategories, recent } from '../store.js';
import { typeSwitch } from '../txform.js';
import { button, confirmDialog, emoji, emptyState, errorText, field, formDialog, group, selectBox, toast } from '../ui.js';
const EMOJI = ['🍜', '☕', '🍺', '🛵', '⛽', '🚌', '✈️', '🏠', '🧾', '💡', '📱', '🛒', '👕', '💄', '🎬', '🎮', '⚽', '💊', '🦷', '📚', '👶', '🐶', '🌱', '🔧', '💝', '🙏', '💰', '💵', '🎁', '📈', '🏦', '📦'];

async function edit(cat, startType) {
  let type = cat?.type || startType;
  const name = h('input', { type: 'text', maxlength: MAX_NAME, autocomplete: 'off', value: cat?.name || '' });
  const look = lookPicker({ icon: cat?.icon || '📦', color: cat?.color.toLowerCase() || COLORS[Math.floor(Math.random() * COLORS.length)][0], emojis: EMOJI });
  const hidden = h('input', { type: 'checkbox', checked: !!cat?.hidden });
  const fields = {
    name: field(t('Tên danh mục'), name),
    ...(cat ? {} : { type: group(t('Loại'), typeSwitch(type, (v) => { type = v; }), 'bare') }),
    ...look.fields,
  };
  const done = await formDialog({
    title: cat ? t('Sửa danh mục') : t('Thêm danh mục'), cls: '', fields, saveLabel: t('Lưu danh mục'), focus: name,
    body: [...Object.values(fields).map((f) => f.el), cat && h('label', { class: 'consent plain' }, hidden, h('span', {}, t('Ẩn khi chọn danh mục'), h('span', { class: 'hint block' }, t('Khoản cũ vẫn giữ danh mục này và vẫn có trong báo cáo.'))))],
    more: (dialog) => cat && h('div', { class: 'actions start' },
      categoriesOf(cat.type).length > 1 && button(t('Gộp vào danh mục khác'), async () => { if (await merge(cat)) dialog().close(); }, 'quiet'),
      button([icon('trash'), t('Xoá danh mục')], async () => { if (await remove(cat, dialog)) dialog().close(); }, 'quiet danger-text')),
    submit: async () => {
      const body = { name: name.value.trim(), ...look.read() };
      const errors = {};
      if (!body.name) errors.name = t('Nhập tên danh mục.');
      if (!isEmoji(body.icon)) errors.icon = t('Biểu tượng phải là đúng một emoji.');
      if (Object.keys(errors).length) return { errors };
      return cat ? api.updateCategory(cat.id, { ...body, hidden: hidden.checked }) : api.createCategory({ ...body, type });
    },
  });
  if (done) { toast(t('Đã lưu danh mục {name}.', { name: done.name })); changed(); }
}

/** Mọi nơi đang dùng danh mục, đếm đúng như lớp dữ liệu sẽ chuyển hoặc từ chối. */
async function usage(c) {
  const [live, pending, trash, rules] = await Promise.all([api.transactions({ category_id: c.id, limit: 1 }), api.pendingTransactions(), api.trash(), api.recurring()]);
  const mine = (list) => list.filter((x) => x.category_id === c.id).length;
  return { live: live.total, pending: mine(pending), trash: mine(trash.items), rules: mine(rules) };
}
const entries = (n) => t('{count} giao dịch', { count: num(n), n });

/** Gộp: chọn danh mục đích, nói rõ bao nhiêu giao dịch sẽ đổi rồi mới làm. */
async function merge(c) {
  let use;
  try { use = await usage(c); } catch (e) { toast(errorText(e), 'bad'); return false; }
  let into = null;
  const say = h('p', { role: 'status' });
  const all = use.live + use.pending + use.trash;
  const also = [use.pending && t('{n} khoản chờ xác nhận', { n: use.pending }), use.trash && t('{n} khoản trong thùng rác', { n: use.trash })].filter(Boolean).join(', ');
  const paint = () => {
    const to = categoriesOf(c.type).find((x) => x.id === into);
    say.textContent = !to ? '' : [t('{entries} của “{from}” sẽ chuyển sang “{to}”.', { entries: entries(all), from: c.name, to: to.name }), also && t('Trong đó có {list}.', { list: also }),
      use.rules && t('{n} khoản định kỳ cũng đổi theo.', { n: use.rules }), t('“{from}” sẽ bị xoá cùng hạn mức của nó. Không hoàn tác được.', { from: c.name })].filter(Boolean).join(' ');
  };
  const select = selectBox([['', t('Chọn danh mục')], ...usualOrder(categoriesOf(c.type)).filter((x) => x.id !== c.id).map((x) => [x.id, `${x.icon} ${x.name}`])], '',
    (v) => { into = Number(v) || null; fields.into_id.setError(''); paint(); });
  const fields = { into_id: field(t('Gộp vào'), select) };
  const done = await formDialog({
    title: t('Gộp “{name}”', { name: c.name }), fields, saveLabel: t('Gộp danh mục'), body: [fields.into_id.el, say],
    submit: async () => (into ? api.mergeCategory(c.id, into) : { errors: { into_id: t('Chọn một danh mục.') } }),
  });
  if (!done) return false;
  toast(t('Đã gộp: {entries} chuyển sang “{to}”.', { entries: entries(done.moved), to: categoriesOf(c.type).find((x) => x.id === into).name }));
  changed();
  return true;
}

async function remove(c, dialog) {
  let use = null;
  const done = await confirmDialog({
    title: t('Xoá danh mục {name}?', { name: c.name }),
    message: h('p', {}, c.type === 'expense' ? t('Hạn mức của danh mục này (nếu có) cũng bị xoá theo.') : t('Không thể hoàn tác.')),
    confirmLabel: t('Xoá danh mục'),
    action: async () => {
      try { await api.deleteCategory(c.id); } catch (e) {
        if (e.code === 'CONFLICT') use = await usage(c).catch(() => null);
        throw e;
      }
    },
    onError: (e) => {
      const n = use && use.live + use.pending;
      if (e.code !== 'CONFLICT' || !use || (!n && !use.rules)) return null;
      return [n ? t('Chưa xoá được vì “{name}” còn {entries}. Gộp vào danh mục khác thì các khoản đó được giữ lại.', { name: c.name, entries: entries(n) })
        : t('Chưa xoá được vì “{name}” đang được {n} khoản định kỳ dùng.', { name: c.name, n: use.rules }), ' ',
      n ? use.live > 0 && h('a', { href: href('giao-dich', { all: 1, category_id: c.id }) }, t('Xem các giao dịch này')) : h('a', { href: '#/dinh-ky' }, t('Xem khoản định kỳ')), ' ',
      categoriesOf(c.type).length > 1 && button(t('Gộp vào danh mục khác'), async (ev) => { ev.target.closest('dialog').close(); if (await merge(c)) dialog().close(); }, 'slim')].filter(Boolean);
    },
  });
  if (done) { toast(t('Đã xoá danh mục.')); changed(); }
  return done;
}

async function sort(type, list) {
  // Đang xếp "hay dùng lên trước" thì thứ tự tự sắp không thấy được trong form, nên hỏi luôn ở đây.
  const use = h('input', { type: 'checkbox', checked: true });
  const ok = await reorderDialog({
    title: type === 'expense' ? t('Sắp xếp danh mục chi') : t('Sắp xếp danh mục thu'), items: list,
    extra: settings.catOrder === 'often' && h('label', { class: 'consent plain' }, use, h('span', {}, t('Dùng đúng thứ tự này khi ghi khoản'), h('span', { class: 'hint block' }, t('Hiện sổ đang đưa danh mục hay dùng lên trước.')))),
    save: async (ids) => { await api.orderCategories(type, ids); if (settings.catOrder === 'often' && use.checked) setSetting('catOrder', 'fixed'); },
  });
  if (ok) { toast(t('Đã lưu thứ tự.')); changed(); }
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
        const sub = h('span', { class: 'hint' }, c.hidden && t('đang ẩn'));
        subs.set(c, sub);
        return h('li', { class: c.hidden ? 'off' : '' }, h('button', { type: 'button', id: `c-edit-${c.id}`, onclick: () => edit(c) }, emoji(c),
          h('span', { class: 'grow' }, h('span', { class: 'name' }, c.name), sub), h('span', { class: 'sr' }, t('Sửa')), icon('right')));
      })) : h('div', { class: 'card' }, emptyState(t('Chưa có danh mục nào'), t('Thêm một danh mục để bắt đầu ghi.'))),
      h('div', { class: 'actions start' }, button([icon('plus'), tab === 'expense' ? t('Thêm danh mục chi') : t('Thêm danh mục thu')], () => edit(null, tab), '', { id: 'add-cat' }), reorderButton(list, () => sort(tab, list), 'c-order')));
    counts(list).then((map) => { for (const [c, el] of subs) el.textContent = [t('{count} khoản', { count: num(map.get(c.id)), n: map.get(c.id) }), c.hidden && t('đang ẩn')].filter(Boolean).join(', '); }, () => {});
  }
  paint();
  const kinds = typeSwitch(tab, (v) => { tab = v; paint(); });
  kinds.setAttribute('role', 'radiogroup');
  kinds.setAttribute('aria-label', t('Loại'));
  return h('div', { class: 'narrow' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Danh mục', { n: 2 }))),
    kinds, body);
}
