import { api } from '../api.js';
import { h, icon } from '../dom.js';
import { shortDate } from '../format.js';
import { t } from '../i18n.js';
import { href } from '../nav.js';
import { changed, loadCategories, tryWallets } from '../store.js';
import { busy, button, confirmDialog, emptyState, errorText, toast } from '../ui.js';
import { txFace } from './rows.js';

const KEEP_DAYS = 30; // cùng hạn với việc dọn tự động của lớp dữ liệu
const PAGE = 100;
const daysLeft = (x) => Math.max(0, Math.ceil(KEEP_DAYS - (Date.now() - Date.parse(x.deleted_at)) / 864e5));

function row(x) {
  const n = daysLeft(x);
  const err = h('div', { class: 'row-error', role: 'alert', hidden: true });
  const back = button(t('Khôi phục'), async () => {
    err.hidden = true;
    try {
      if (!await busy(back, t('Đang khôi phục…'), () => api.restoreTransaction(x.id))) return; // đang làm rồi
      back.setAttribute('aria-busy', 'true');
      toast(t('Đã khôi phục khoản này.'));
      changed();
    } catch (e) {
      // 409: khoản này đã được nhập lại từ sao kê, khôi phục thì một khoản bị tính hai lần.
      err.replaceChildren(h('p', {}, errorText(e)), ...(e.reason === 'IMPORT_KEY_ALIVE' ? [h('a', { href: href('giao-dich', { from: x.date, to: x.date }) }, t('Xem các khoản ngày {date}', { date: shortDate(x.date) }))] : []));
      err.hidden = false;
    }
  }, 'slim', { id: `t-back-${x.id}`, 'aria-describedby': `t-${x.id}` });
  const purge = button(t('Xoá hẳn'), async () => {
    const ok = await confirmDialog({ title: t('Xoá hẳn khoản này?'), message: [h('div', { class: 'tx-main still' }, txFace(x, shortDate(x.date))), h('p', {}, t('Không hoàn tác được.'))], confirmLabel: t('Xoá hẳn'), action: () => api.purgeTransaction(x.id) });
    if (ok) { toast(t('Đã xoá hẳn.')); changed(); }
  }, 'quiet slim danger-text', { id: `t-del-${x.id}`, 'aria-describedby': `t-${x.id}` });
  return h('li', {}, h('div', { class: 'tx-main still', id: `t-${x.id}` }, txFace(x)),
    h('div', { class: 'row-foot' }, h('span', { class: 'hint' }, `${shortDate(x.date)}. `, n ? t('Xoá hẳn sau {n} ngày', { n }) : t('Xoá hẳn trong hôm nay')), purge, back), err);
}

export async function trash(params, signal) {
  const [{ items, total }] = await Promise.all([api.trash(signal), loadCategories(signal), tryWallets()]);
  const list = h('ul', { class: 'card act-list' });
  let shown = 0;
  const more = button(t('Xem thêm'), () => fill(), 'wide');
  function fill() {
    const next = items.slice(shown, shown + PAGE).map(row);
    list.append(...next);
    shown += next.length;
    more.hidden = shown >= total;
  }
  fill();
  const empty = button([icon('trash'), t('Dọn sạch thùng rác')], async () => {
    const ok = await confirmDialog({ title: t('Dọn sạch thùng rác?'), message: h('p', {}, t('{n} khoản sẽ bị xoá hẳn. Không hoàn tác được.', { n: total })), confirmLabel: t('Dọn sạch'), action: () => api.emptyTrash() });
    if (ok) { toast(t('Thùng rác đã trống.')); changed(); }
  }, 'danger-text', { id: 't-empty' });
  return h('div', { class: 'narrow' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Thùng rác'))),
    total ? [h('p', { class: 'hint before' }, t('Khoản đã xoá nằm ở đây {n} ngày rồi mới mất hẳn. Trong lúc đó chúng không được tính vào đâu cả.', { n: KEEP_DAYS })), list, more, h('div', { class: 'actions start after' }, empty)]
      : h('div', { class: 'card' }, emptyState(t('Thùng rác trống'), t('Khoản bạn xoá sẽ nằm ở đây {n} ngày, đủ để đổi ý.', { n: KEEP_DAYS }))));
}
