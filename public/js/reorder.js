// Hộp sắp xếp thứ tự: hai nút lên/xuống cho bàn phím và trình đọc màn hình, tay nắm để kéo bằng chuột hoặc ngón tay.
import { h, icon } from './dom.js';
import { t } from './i18n.js';
import { button, emoji, errorText, formDialog, iconButton, toast } from './ui.js';

/** `items`: [{ id, name, icon, color }]. `save(ids)` gửi thứ tự mới. Trả về true nếu đã lưu. */
export async function reorderDialog({ title, items, extra, save }) {
  let list = [...items];
  const say = h('p', { class: 'sr', role: 'status' });
  const ol = h('ol', { class: 'order-list' });
  const rows = new Map(list.map((x) => {
    const up = iconButton('up', t('Đưa {name} lên', { name: x.name }), () => move(x, -1));
    const down = iconButton('down', t('Đưa {name} xuống', { name: x.name }), () => move(x, 1));
    const grip = h('span', { class: 'grip', 'aria-hidden': 'true' }, icon('grip'));
    const el = h('li', {}, grip, emoji(x), h('span', { class: 'grow name' }, x.name), up, down);
    drag(grip, x, el);
    return [x.id, { el, up, down }];
  }));

  function paint() {
    list.forEach((x, i) => {
      const { el, up, down } = rows.get(x.id);
      if (ol.children[i] !== el) ol.insertBefore(el, ol.children[i] || null);
      up.disabled = i === 0;
      down.disabled = i === list.length - 1;
    });
  }
  function place(x, to) {
    list = list.filter((y) => y !== x);
    list.splice(to, 0, x);
    paint();
  }
  function move(x, by) {
    const to = list.indexOf(x) + by;
    if (to < 0 || to >= list.length) return;
    place(x, to);
    const { up, down } = rows.get(x.id);
    const [mine, other] = by < 0 ? [up, down] : [down, up];
    (mine.disabled ? other : mine).focus();
    say.textContent = t('{name}: vị trí {at} trên {n}', { name: x.name, at: to + 1, n: list.length });
  }
  function drag(grip, x, el) {
    grip.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      el.classList.add('dragging');
      // Nghe trên window: dòng đang kéo bị dời trong DOM nên không giữ được con trỏ ở chính nó.
      const ctl = new AbortController();
      const on = (name, fn) => addEventListener(name, fn, { signal: ctl.signal });
      on('pointermove', (m) => {
        if (m.pointerId !== e.pointerId) return;
        const over = [...ol.children].findIndex((li) => { const r = li.getBoundingClientRect(); return m.clientY >= r.top && m.clientY < r.bottom; });
        if (over >= 0 && over !== list.indexOf(x)) place(x, over);
      });
      for (const end of ['pointerup', 'pointercancel']) on(end, (m) => { if (m.pointerId === e.pointerId) { ctl.abort(); el.classList.remove('dragging'); } });
    });
  }
  paint();
  const done = await formDialog({
    title, fields: {}, body: [h('p', { class: 'hint' }, t('Kéo tay nắm, hoặc dùng hai nút lên và xuống.')), ol, say, extra],
    saveLabel: t('Lưu thứ tự'), focus: rows.get(list[0].id).down,
    submit: async () => { await save(list.map((x) => x.id)); },
  });
  return !!done;
}

/** Nút mở hộp sắp xếp; ít hơn hai mục thì không cần. */
export const reorderButton = (items, open, id) => items.length > 1 && button([icon('sort'), t('Sắp xếp')], () => open().catch((e) => toast(errorText(e), 'bad')), 'quiet', { id });
