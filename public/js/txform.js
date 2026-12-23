import { api } from './api.js';
import { MAX_NOTE } from './core.js';
import { h, icon } from './dom.js';
import { savedToast } from './feedback.js';
import { calcMoney, dateText, dayOffset, isDate, money, today, weekdayDate } from './format.js';
import { usualOrder } from './guess.js';
import { byFrequency, matchNotes, repeats } from './history.js';
import { t } from './i18n.js';
import { guessFor } from './quick.js';
import { settings } from './settings.js';
import { addEntry, category, changed, ensureCategories, ensureWallets, face, isEntry, pickable, recent, walletPath } from './store.js';
import { busy, button, emoji, errorBox, errorText, field, group, moneyInput, openDialog, showErrors, toast, uid } from './ui.js';

const typeName = (type) => (type === 'income' ? t('Thu') : t('Chi'));
const SHOWN = 8; // số ô trong lưới danh mục, kể cả ô "Xem hết"

/** Hai nút Chi / Thu dạng radio. */
export function typeSwitch(value, onchange) {
  const name = uid('type');
  return h('div', { class: 'segmented' }, ['expense', 'income'].map((v) =>
    h('label', { class: v }, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }),
      h('span', {}, typeName(v)))));
}

/** Xoá vào thùng rác rồi mời hoàn tác, nên không hỏi lại trước. Hoàn tác là khôi phục đúng bản ghi cũ, giữ nguyên mã. */
export async function removeTransaction(tx) {
  try { await api.deleteTransaction(tx.id); } catch (e) { toast(errorText(e), 'bad'); return false; }
  toast(t('Đã xoá giao dịch.'), 'ok', [button(t('Hoàn tác'), async () => {
    try { await api.restoreTransaction(tx.id); changed(); } catch (e) { toast(errorText(e), 'bad'); }
  })], 8000);
  changed();
  return true;
}

/** Mở form ghi khoản mới giống `tx` nhưng ghi cho hôm nay. */
export const duplicateTransaction = (tx) => openTxForm(null, { like: tx });

/** Chuyển khoản và điều chỉnh số dư chưa có form riêng: cho xem đủ thông tin và xoá được. */
async function showPlain(tx) {
  await ensureWallets().catch(() => null);
  const line = (label, value) => value && [h('dt', {}, label), h('dd', {}, value)];
  const ctl = openDialog({
    title: face(tx).name, cls: 'small', light: true,
    body: h('div', { class: 'dialog-body' },
      h('dl', { class: 'facts' }, line(t('Số tiền'), money(tx.amount)), line(t('Ví', { n: tx.to_wallet_id ? 2 : 1 }), walletPath(tx)), line(t('Ngày'), dateText(tx.date)), line(t('Ghi chú'), tx.note)),
      h('p', { class: 'hint' }, t('Chưa sửa được khoản này ở đây.')),
      h('div', { class: 'actions start' }, button([icon('trash'), t('Xoá')], async () => { if (await removeTransaction(tx)) ctl.close(); }, 'quiet danger-text'))),
  });
}

/** Ô ngày: chữ của app nằm trên, ô ngày của trình duyệt nằm trong suốt bên dưới vì nó viết ngày theo ngôn ngữ của máy. */
function dateField(value, onchange) {
  const input = h('input', { type: 'date', value, min: '1900-01-01', max: '2100-12-31', required: true });
  const text = h('span', { 'aria-hidden': 'true' });
  const other = button('', () => set(dayOffset(input.value === today() ? -1 : 0), true), 'chip');
  function set(v, byUser) { input.value = v; paint(); if (byUser) onchange(); }
  function paint() {
    const v = input.value;
    text.textContent = !isDate(v) ? t('Chọn ngày') : v === today() ? `${t('Hôm nay')}, ${weekdayDate(v)}` : v === dayOffset(-1) ? `${t('Hôm qua')}, ${weekdayDate(v)}` : weekdayDate(v);
    other.textContent = v === today() ? t('Hôm qua') : t('Hôm nay');
  }
  input.addEventListener('input', () => { paint(); onchange(); });
  input.addEventListener('click', () => { try { input.showPicker(); } catch { /* trình duyệt cũ: gõ ngày bằng bàn phím */ } });
  paint();
  return { input, set, control: h('div', { class: 'date-row' }, h('div', { class: 'date-face' }, text, icon('down'), input), other) };
}

let opening = false;
/** Mở form sửa (`tx`) hoặc ghi khoản mới. `type`: chọn sẵn thu/chi. `like`: điền sẵn theo một khoản cũ. */
export async function openTxForm(tx = null, { type: startType, like = null } = {}) {
  if (opening || !api || document.querySelector('dialog[open]')) return;
  const other = [tx, like].find((x) => x && !isEntry(x));
  if (other) { showPlain(other); return; }
  opening = true;
  let past;
  let wallet_id; // khoản nhân bản vẫn thuộc ví cũ, trừ khi ví đó đã lưu trữ; bỏ trống thì vào ví mặc định
  try {
    [past] = await Promise.all([recent(), ensureCategories()]);
    if (like?.wallet_id) wallet_id = (await ensureWallets()).find((w) => w.id === like.wallet_id && !w.archived)?.id;
  } catch (e) { toast(e.message, 'bad'); return; } finally { opening = false; }

  const from = tx || like;
  let type = from?.type || startType || 'expense';
  const chosen = { expense: null, income: null };
  if (from) chosen[from.type] = from.category_id;
  // Người dùng đã tự chọn danh mục hoặc loại thì phần đoán theo ghi chú không đè lên nữa.
  let touched = { type: !!startType, category: !!from };
  let last = null; // khoản vừa lưu bằng "Lưu và ghi tiếp"

  const amount = moneyInput(from?.amount);
  const note = h('input', { type: 'text', maxlength: MAX_NOTE, autocomplete: 'off', value: from?.note || '', placeholder: t('Ví dụ: ăn trưa với đồng nghiệp') });
  const date = dateField(tx?.date || today(), () => fields.date.setError(''));

  /* ---------- Danh mục ---------- */
  const grid = h('div', { class: 'cat-grid' });
  const why = h('span', { class: 'hint', role: 'status' });
  const radio = uid('cat');
  let all = false;
  const ordered = { expense: usualOrder(pickable('expense')), income: usualOrder(pickable('income')) };
  if (settings.catOrder === 'often') for (const k of Object.keys(ordered)) ordered[k] = byFrequency(ordered[k], past, today());
  function fillGrid() {
    const mine = chosen[type] && category(chosen[type]);
    // Khoản cũ có thể thuộc danh mục đã ẩn: vẫn hiện để biết đang chọn gì.
    const list = !mine || ordered[type].includes(mine) ? ordered[type] : [...ordered[type], mine];
    if (!list.length) {
      grid.replaceChildren(h('p', { class: 'hint' }, t('Chưa có danh mục loại này.'), ' ', h('a', { href: '#/danh-muc' }, t('Thêm danh mục'))));
      return;
    }
    const shown = all || list.length <= SHOWN ? list : list.slice(0, SHOWN - 1);
    if (mine && !shown.includes(mine)) shown[shown.length - 1] = mine;
    grid.replaceChildren(...shown.map((c) => h('label', { class: 'cat' },
      h('input', { type: 'radio', name: radio, value: String(c.id), checked: chosen[type] === c.id,
        onchange: () => { chosen[type] = c.id; touched.category = true; why.textContent = ''; fields.category_id.setError(''); } }),
      h('span', { class: 'cat-face' }, emoji(c), h('span', { class: 'cat-name' }, c.name), h('span', { class: 'tick' }, icon('ok'))))),
    ...(shown.length < list.length ? [button([h('span', { class: 'emoji', 'aria-hidden': 'true' }, '⋯'), t('Xem hết')], () => {
      all = true;
      fillGrid();
      grid.querySelectorAll('input')[SHOWN - 1]?.focus();
    }, 'cat-more', { 'aria-label': t('Xem hết danh mục') })] : []));
  }
  const types = typeSwitch(type, (v) => { type = v; touched.type = true; why.textContent = ''; fields.category_id.setError(''); fillGrid(); });
  function choose(next, id) {
    type = next;
    chosen[next] = id;
    types.querySelector(`input[value='${next}']`).checked = true;
    fields.category_id.setError('');
    fillGrid();
  }
  /** Chọn sẵn danh mục khi ghi chú cho biết chắc; không chắc thì để trống cho người dùng chọn. */
  function guess() {
    if (touched.category) return;
    const g = guessFor(note.value, past, touched.type ? type : '');
    if (g.sure) choose(g.category.type, g.category.id); else choose(type, null);
    why.textContent = g.past ? t('Theo lần trước') : '';
  }

  /* ---------- Gợi ý từ các khoản cũ ---------- */
  const suggest = h('div', { class: 'suggest', role: 'group', 'aria-label': t('Ghi chú đã dùng'), hidden: true });
  const describe = (x) => [h('span', { 'aria-hidden': 'true' }, category(x.category_id).icon), h('span', { class: 'cut' }, x.note || category(x.category_id).name),
    h('span', { class: 'share' }, money(x.amount))];
  /** `keepAmount`: đã gõ số tiền rồi thì giữ. */
  function use(x, keepAmount) {
    note.value = x.note;
    choose(x.type, x.category_id);
    touched.category = true;
    why.textContent = '';
    if (!keepAmount) amount.set(x.amount);
    suggest.hidden = true;
    paintSave();
  }
  let filled = false; // số tiền hiện tại là do gợi ý điền
  note.addEventListener('input', () => {
    const list = matchNotes(past, note.value).filter((x) => !(x.note === note.value && chosen[type] === x.category_id && amount.input.value));
    suggest.replaceChildren(...list.map((x) => button(describe(x), () => {
      const keep = !!amount.input.value.trim() && !filled;
      use(x, keep);
      filled = !keep;
      note.focus();
    }, 'chip')));
    suggest.hidden = !list.length;
    guess();
    suggest.scrollIntoView({ block: 'nearest' });
  });
  const often = from ? [] : repeats(past, today());
  const again = often.length > 0 && h('div', { class: 'suggest row', role: 'group', 'aria-label': t('Ghi lại') }, often.map((x) =>
    button(describe(x), () => { use(x, false); fields.amount.setError(''); save.focus(); }, 'chip')));

  const fields = {
    amount: field(t('Số tiền'), amount.input, { control: amount.control }),
    type: group(t('Loại'), types, 'bare'),
    category_id: group([t('Danh mục', { n: 1 }), why], grid),
    note: field(t('Ghi chú (không bắt buộc)'), note, { control: h('div', {}, note, suggest) }),
    date: field(t('Ngày'), date.input, { control: date.control }),
  };
  fields.date.el.classList.add('bare-label');
  fillGrid();

  /* ---------- Lưu ---------- */
  const err = errorBox();
  const status = h('p', { class: 'saved-note', role: 'status' });
  const save = h('button', { type: 'submit', class: 'btn primary save' });
  const more = !tx && button(t('Lưu và ghi tiếp'), () => submit(true), 'quiet');
  const paintSave = () => {
    if (save.getAttribute('aria-busy') === 'true') return;
    const n = calcMoney(amount.input.value);
    save.textContent = n ? t('Lưu {amount}', { amount: money(n) }) : t('Lưu');
  };
  for (const e of ['input', 'click', 'focusout']) amount.control.addEventListener(e, () => { if (e === 'input') filled = false; paintSave(); });
  paintSave();
  let sending = false;

  async function submit(next) {
    if (sending) return;
    status.textContent = '';
    const a = amount.read();
    const g = guessFor(note.value, past, type);
    const id = chosen[type] || (g.sure ? g.category.id : null);
    const errors = {};
    if (a.error) errors.amount = a.error;
    if (!id && ordered[type].length) errors.category_id = t('Chọn một danh mục.');
    if (!isDate(date.input.value)) errors.date = t('Chọn ngày hợp lệ.');
    if (!showErrors(fields, err, errors)) return;
    const body = { date: date.input.value, type, amount: a.value, category_id: id, note: note.value.trim(), wallet_id };
    sending = true;
    ctl.lock(true);
    try {
      const done = await busy(next ? more : save, t('Đang lưu…'), () => (tx ? api.updateTransaction(tx.id, body) : addEntry(body)));
      ctl.lock(false);
      last = done;
      if (next && ctl.open) {
        status.textContent = t('Đã ghi {amount}, {category}.', { amount: money(done.amount), category: category(done.category_id).name });
        past = [done, ...past];
        touched = { type: touched.type };
        filled = false;
        amount.set(null);
        note.value = why.textContent = '';
        suggest.hidden = true;
        chosen.expense = chosen.income = null;
        fillGrid();
        amount.input.focus();
        return;
      }
      ctl.close(true);
    } catch (e) {
      ctl.lock(false);
      if (ctl.open) showErrors(fields, err, e.fields, e.message); else toast(e.message, 'bad');
    } finally {
      sending = false;
      paintSave();
    }
  }

  const form = h('form', { class: 'dialog-body', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(false); } },
    again, Object.values(fields).map((f) => f.el),
    tx && h('div', { class: 'actions start' },
      button([icon('copy'), t('Nhân bản')], async () => { ctl.close(); await ctl.closed; duplicateTransaction(tx); }, 'quiet'),
      button([icon('trash'), t('Xoá')], async () => { if (await removeTransaction(tx)) ctl.close(); }, 'quiet danger-text')),
    err, status, h('div', { class: 'actions sticky' }, more, save));
  const ctl = openDialog({ title: tx ? t('Sửa giao dịch') : t('Ghi khoản mới'), body: form, cls: 'entry' });
  amount.input.focus();
  amount.input.select();
  const finished = await ctl.closed;
  if (!last) return;
  changed();
  if (tx) toast(t('Đã lưu thay đổi.')); else if (finished) savedToast(last);
}
