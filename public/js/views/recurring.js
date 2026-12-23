import { api } from '../api.js';
import { h, icon } from '../dom.js';
import { money, monthRange, shiftDate, shortDate, thisMonth, today } from '../format.js';
import { t } from '../i18n.js';
import { endText, nextText, openRecurring, resumeRule, scheduleText, turnText } from '../recurform.js';
import { changed, face, loadCategories, tryWallets } from '../store.js';
import { busy, button, confirmDialog, dateField, emptyState, errorText, field, formDialog, moneyInput, toast } from '../ui.js';
import { txFace } from './rows.js';

const LIMIT = 500; // số kỳ tối đa mỗi lần API trả
/** Mọi kỳ chưa ghi trong khoảng, tính đủ mọi lần lặp: chạm giới hạn của API thì chia đôi khoảng ngày. */
async function allUpcoming(from, to, signal) {
  const list = await api.upcoming(from, to, signal);
  if (list.length < LIMIT || from === to) return list;
  const half = shiftDate(from, Math.floor((Date.parse(to) - Date.parse(from)) / 864e5 / 2));
  return [...await allUpcoming(from, half, signal), ...await allUpcoming(shiftDate(half, 1), to, signal)];
}
/** Các kỳ còn lại từ hôm nay tới cuối tháng, và tổng thu, chi của chúng (chuyển khoản không phải thu chi). */
export async function restOfMonth(signal) {
  const list = await allUpcoming(today(), monthRange(thisMonth()).to, signal);
  const sum = (type) => list.reduce((a, x) => a + (x.type === type ? x.amount : 0), 0);
  return { list, expense: sum('expense'), income: sum('income') };
}
export const nameOf = (x) => x.note || face(x).name;

/* ---------- Chờ xác nhận ---------- */
async function confirmOne(x, body, btn) {
  try {
    if (!await busy(btn, t('Đang lưu…'), () => api.confirmTransaction(x.id, body))) return; // đang ghi rồi
    btn.setAttribute('aria-busy', 'true'); // đã xong: khoá tới khi danh sách mới hiện ra
    toast(t('Đã ghi {amount}, {category}.', { amount: money(x.amount), category: nameOf(x) }));
    changed();
  } catch (e) { toast(errorText(e), 'bad'); changed(); }
}
async function editPending(x) {
  const amount = moneyInput(x.amount);
  const date = dateField(x.date);
  const fields = { amount: field(t('Số tiền'), amount.input, { control: amount.control }), date: field(t('Ngày'), date.input, { control: date.control }) };
  const done = await formDialog({
    title: nameOf(x), fields, saveLabel: t('Ghi khoản này'), focus: amount.input,
    body: [h('p', { class: 'hint' }, t('Chỉ sửa cho kỳ này; các kỳ sau giữ như cũ.')), fields.amount.el, fields.date.el],
    submit: async () => {
      const a = amount.read();
      if (a.error) return { errors: { amount: a.error } };
      return api.confirmTransaction(x.id, { amount: a.value, date: date.input.value });
    },
  });
  if (done) { toast(t('Đã ghi {amount}, {category}.', { amount: money(done.amount), category: nameOf(done) })); changed(); }
}
async function skip(x) {
  const ok = await confirmDialog({
    title: t('Bỏ qua kỳ {date}?', { date: shortDate(x.occurrence_date || x.date) }), message: h('p', {}, t('{name} kỳ này sẽ không được ghi. Kỳ sau vẫn tới như thường.', { name: nameOf(x) })),
    confirmLabel: t('Bỏ qua'), busyLabel: t('Đang lưu…'), action: () => api.deleteTransaction(x.id),
  });
  if (ok) { toast(t('Đã bỏ qua kỳ này.')); changed(); }
}
async function confirmAll(list, btn) {
  let left = 0;
  let last;
  if (!await busy(btn, t('Đang lưu…'), async () => { for (const x of list) try { await api.confirmTransaction(x.id); } catch (e) { left++; last = e; } return true; })) return; // đang ghi rồi
  btn.setAttribute('aria-busy', 'true');
  if (left) toast(t('Đã ghi {ok} khoản, còn {n} khoản chưa ghi được: {why}', { ok: list.length - left, n: left, why: errorText(last) }), 'bad');
  else toast(t('Đã ghi {n} khoản.', { n: list.length }));
  changed();
}
function pendingCard(list, rules) {
  const byId = new Map(rules.map((r) => [r.id, r]));
  const all = button(t('Ghi cả {n} khoản', { n: list.length }), () => confirmAll(list, all), 'primary', { id: 'p-all' });
  return h('section', { class: 'card pending', 'aria-labelledby': 'p-title' }, h('div', { class: 'card-head' }, h('h2', { id: 'p-title' }, t('Chờ xác nhận')), list.length > 1 && all),
    h('ul', { class: 'act-list' }, list.map((x) => {
      const turn = turnText(byId.get(x.recurring_id), x.occurrence_date);
      const ok = button(t('Ghi'), () => confirmOne(x, undefined, ok), list.length > 1 ? '' : 'primary', { id: `p-ok-${x.id}`, 'aria-describedby': `p-${x.id}` });
      return h('li', {}, h('div', { class: 'tx-main still', id: `p-${x.id}` }, txFace(x)),
        h('div', { class: 'row-foot' }, h('span', { class: 'hint' }, [shortDate(x.date), turn].filter(Boolean).join(', ')), button(t('Bỏ qua'), () => skip(x), 'quiet slim', { id: `p-skip-${x.id}`, 'aria-describedby': `p-${x.id}` }),
          button(t('Sửa rồi ghi'), () => editPending(x), 'quiet slim', { id: `p-edit-${x.id}`, 'aria-describedby': `p-${x.id}` }), ok));
    })));
}

/* ---------- Quy tắc ---------- */
function ruleRow(r, pending) {
  const done = !r.next_date;
  const state = done ? t('Đã hết kỳ') : r.active ? nextText(r.next_date) : t('Đang tạm dừng');
  const meta = [state, endText(r), r.active && !done && (r.mode === 'auto' ? t('tự ghi') : t('hỏi trước khi ghi'))].filter(Boolean).join(', ');
  return h('li', { class: r.active && !done ? '' : 'off' }, h('button', { type: 'button', class: 'rule', id: `r-${r.id}`, onclick: () => openRecurring(r, { pending }) },
    txFace(r).slice(0, 1), h('span', { class: 'tx-text' }, h('span', { class: 'tx-title' }, nameOf(r)), h('span', { class: 'hint' }, scheduleText(r)), h('span', { class: 'hint' }, meta)),
    txFace(r).slice(2), h('span', { class: 'sr' }, t('Sửa'))),
  !r.active && !done && button(t('Bật lại'), () => resumeRule(r), 'slim', { id: `r-on-${r.id}`, 'aria-label': t('Bật lại {name}', { name: nameOf(r) }) }));
}

function comingCard({ list, expense, income }) {
  const rows = h('ol', { class: 'coming' }, list.map((x) => h('li', {}, h('span', { class: 'when' }, x.date === today() ? t('Hôm nay') : shortDate(x.date)), h('span', { class: 'grow name' }, nameOf(x)), h('span', { class: `tx-amount ${x.type === 'income' ? 'income' : x.type === 'transfer' ? 'plain' : ''}` }, `${x.type === 'income' ? '+' : ''}${money(x.amount)}`))));
  return h('section', { class: 'card' }, h('p', {}, `${t('Sắp tới trong tháng: còn')} `, h('b', {}, money(expense)), income > 0 && h('span', { class: 'hint block' }, t('Và {amount} tiền thu.', { amount: money(income) }))),
    h('details', { class: 'as-table' }, h('summary', {}, t('Xem {count} kỳ', { count: list.length, n: list.length })), rows));
}

export async function recurring(params, signal) {
  const [rules, pending, coming] = await Promise.all([api.recurring(signal), api.pendingTransactions(signal), restOfMonth(signal), loadCategories(signal), tryWallets()]);
  const waiting = (r) => pending.filter((x) => x.recurring_id === r.id).length;
  const rank = (r) => (r.active && r.next_date ? 0 : r.next_date ? 1 : 2);
  rules.sort((a, b) => rank(a) - rank(b) || (a.next_date || '').localeCompare(b.next_date || '') || a.id - b.id);
  const add = (cls) => button([icon('plus'), t('Thêm khoản định kỳ')], () => openRecurring(), cls, { id: 'r-add' });
  return h('div', { class: 'narrow stack' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Khoản định kỳ'))),
    pending.length > 0 && pendingCard(pending, rules),
    coming.list.length > 0 && comingCard(coming),
    rules.length ? [h('ul', { class: 'card rule-list' }, rules.map((r) => ruleRow(r, waiting(r)))), h('div', { class: 'actions start' }, add(''))]
      : h('div', { class: 'card' }, emptyState(t('Chưa có khoản định kỳ nào'), t('Tiền nhà, internet, trả góp… khai một lần, tới hạn sổ tự ghi hoặc hỏi bạn.'), add('primary')),
        h('p', { class: 'hint center-text' }, t('Có thể mở một giao dịch đã ghi rồi bấm “Lặp lại”.'))));
}
