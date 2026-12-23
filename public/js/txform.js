import { api } from './api.js';
import { MAX_NOTE } from './core.js';
import { h } from './dom.js';
import { dateText, dayOffset, isDate, money, today } from './format.js';
import { byFrequency, matchNotes, repeats } from './history.js';
import { t } from './i18n.js';
import { amountProblem, guessFor, quickLine } from './quick.js';
import { settings } from './settings.js';
import { addEntry, category, changed, ensureCategories, face, isEntry, pickable, recent } from './store.js';
import { busy, button, confirmDialog, emoji, errorBox, field, group, moneyInput, openDialog, showErrors, toast, uid } from './ui.js';

const typeName = (type) => (type === 'income' ? t('Thu') : t('Chi'));

/** Hai nút Chi / Thu dạng radio. */
export function typeSwitch(value, onchange) {
  const name = uid('type');
  return h('div', { class: 'segmented' }, ['expense', 'income'].map((v) =>
    h('label', { class: v }, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }),
      h('span', {}, typeName(v)))));
}

export async function removeTransaction(tx) {
  const c = face(tx);
  const done = await confirmDialog({
    title: t('Xoá giao dịch này?'),
    message: h('p', {}, `${c.icon} ${c.name}, ${money(tx.amount)}, ${dateText(tx.date)}`, tx.note && h('br'), tx.note),
    confirmLabel: t('Xoá giao dịch'),
    action: () => api.deleteTransaction(tx.id),
  });
  if (done) { toast(t('Đã xoá giao dịch.')); changed(); }
  return done;
}

/** Mở form ghi khoản mới giống `tx` nhưng ghi cho hôm nay. */
export const duplicateTransaction = (tx) => openTxForm(null, { like: tx });

let opening = false;
/** Mở form sửa (`tx`) hoặc ghi khoản mới. `type`: chọn sẵn thu/chi. `like`: điền sẵn theo một khoản cũ. */
export async function openTxForm(tx = null, { type: startType, like = null } = {}) {
  if (opening || !api || document.querySelector('dialog[open]')) return;
  // Khoản chuyển tiền, điều chỉnh số dư (từ file khôi phục hay CSV) không có thu/chi hay danh mục để sửa ở form này.
  if ([tx, like].some((x) => x && !isEntry(x))) { toast(t('Chưa sửa được khoản này ở đây.'), 'bad'); return; }
  opening = true;
  let past;
  try {
    [past] = await Promise.all([recent(), ensureCategories()]);
  } catch (e) { toast(e.message, 'bad'); return; } finally { opening = false; }

  const from = tx || like;
  let type = from?.type || startType || 'expense';
  const chosen = { expense: null, income: null };
  if (from) chosen[from.type] = from.category_id;
  // Phần người dùng đã tự chỉnh thì dòng nhập nhanh và phần đoán danh mục không đè lên nữa.
  let touched = { type: !!startType, category: !!from };
  let baseDate = tx?.date || today();
  let saved = false;

  const amount = moneyInput(from?.amount);
  const note = h('input', { type: 'text', maxlength: MAX_NOTE, autocomplete: 'off', value: from?.note || '', placeholder: t('Ví dụ: ăn trưa với đồng nghiệp') });
  const date = h('input', { type: 'date', value: baseDate, min: '1900-01-01', max: '2100-12-31' });
  const quick = [[t('Hôm nay'), 0], [t('Hôm qua'), -1]].map(([label, n]) =>
    button(label, () => { date.value = dayOffset(n); touched.date = true; mark(); }, 'chip', { 'data-n': n }));
  const mark = () => quick.forEach((b) => b.setAttribute('aria-pressed', String(date.value === dayOffset(Number(b.dataset.n)))));
  date.addEventListener('input', () => { touched.date = true; mark(); });
  mark();
  amount.control.addEventListener('input', () => { touched.amount = true; });
  amount.control.addEventListener('click', (e) => { if (e.target.closest('button')) touched.amount = true; });

  /* ---------- Danh mục ---------- */
  const grid = h('div', { class: 'cat-grid' });
  const radio = uid('cat');
  const ordered = { expense: pickable('expense'), income: pickable('income') };
  if (settings.catOrder === 'often') for (const k of Object.keys(ordered)) ordered[k] = byFrequency(ordered[k], past, today());
  const fillGrid = () => {
    const id = chosen[type];
    // Khoản cũ có thể thuộc danh mục đã ẩn: vẫn hiện để biết đang chọn gì.
    const list = !id || ordered[type].some((c) => c.id === id) ? ordered[type] : [...ordered[type], category(id)];
    grid.replaceChildren(...(list.length
      ? list.map((c) => h('label', { class: 'cat' },
        h('input', { type: 'radio', name: radio, value: String(c.id), checked: chosen[type] === c.id,
          onchange: () => { chosen[type] = c.id; touched.category = true; fields.category_id.setError(''); } }),
        h('span', { class: 'cat-face' }, emoji(c), h('span', { class: 'cat-name' }, c.name))))
      : [h('p', { class: 'hint' }, t('Chưa có danh mục loại này.'), ' ', h('a', { href: '#/danh-muc' }, t('Thêm danh mục')))]));
  };
  const types = typeSwitch(type, (v) => { type = v; touched.type = true; fields.category_id.setError(''); fillGrid(); });
  function choose(next, id) {
    type = next;
    chosen[next] = id;
    types.querySelector(`input[value='${next}']`).checked = true;
    fields.category_id.setError('');
    fillGrid();
  }
  /** Chọn sẵn danh mục theo ghi chú; chưa đoán được chắc thì `loose` quyết định có lấy "Khác" không. */
  function guess(sign, loose) {
    if (touched.category) return;
    const g = guessFor(note.value, past, touched.type ? type : sign);
    if (g.category && (g.sure || loose)) choose(g.category.type, g.category.id);
    else choose(touched.type ? type : sign || type, null);
  }

  /* ---------- Gợi ý ghi chú cũ ---------- */
  const suggest = h('div', { class: 'suggest', role: 'group', 'aria-label': t('Ghi chú đã dùng'), hidden: true });
  const describe = (x) => [h('span', { 'aria-hidden': 'true' }, category(x.category_id).icon), h('span', { class: 'cut' }, x.note || category(x.category_id).name),
    h('span', { class: 'share' }, money(x.amount))];
  /** `keepAmount`: đã gõ số tiền rồi thì giữ. */
  function use(x, keepAmount) {
    note.value = x.note;
    choose(x.type, x.category_id);
    touched.category = true;
    if (!keepAmount) amount.set(x.amount);
    suggest.hidden = true;
  }
  let filled = false; // số tiền hiện tại là do gợi ý điền
  note.addEventListener('input', () => {
    touched.note = true;
    const list = matchNotes(past, note.value).filter((x) => !(x.note === note.value && chosen[type] === x.category_id && amount.input.value));
    suggest.replaceChildren(...list.map((x) => button(describe(x), () => {
      const keep = !!amount.input.value.trim() && !filled;
      use(x, keep);
      filled = !keep;
      note.focus();
    }, 'chip')));
    suggest.hidden = !list.length;
    guess('', false);
    suggest.scrollIntoView({ block: 'nearest' });
  });

  const fields = {
    type: group(t('Loại'), types, 'bare'),
    amount: field(t('Số tiền'), amount.input, { control: amount.control }),
    category_id: group(t('Danh mục'), grid),
    date: field(t('Ngày'), date, { control: h('div', { class: 'date-row' }, date, quick) }),
    note: field(t('Ghi chú (không bắt buộc)'), note, { control: h('div', {}, note, suggest) }),
  };
  fillGrid();

  /* ---------- Nhập nhanh và ghi lại: chỉ khi ghi khoản mới ---------- */
  const line = !from && quickLine({ onchange: readLine, onsubmit: () => submit(waitingAgain) });
  let waitingAgain = false;
  function readLine() {
    const p = line.read();
    const empty = !line.input.value.trim();
    if (!touched.amount) amount.set(p.amount);
    if (!touched.date) { date.value = p.date || baseDate; mark(); }
    if (!touched.note) { note.value = p.note; suggest.hidden = true; }
    guess(p.type, !empty);
    if (!empty && p.amount) fields.amount.setError('');
  }
  const often = !from && repeats(past, today());
  const again = often?.length > 0 && group(t('Ghi lại'), h('div', { class: 'suggest row' }, often.map((x) =>
    button(describe(x), () => { line.clear(); use(x, false); touched.amount = touched.note = true; save.focus(); }, 'chip'))));
  const top = line && [h('div', { class: 'field' }, h('label', { for: line.input.id }, t('Nhập nhanh')), line.input, line.ask,
    h('p', { class: 'hint' }, t('Gõ một dòng rồi nhấn Enter là lưu. Các ô bên dưới tự điền theo.'))), again?.el];

  /* ---------- Lưu ---------- */
  const err = errorBox();
  const status = h('p', { class: 'saved-note', role: 'status' });
  const save = h('button', { type: 'submit', class: 'btn primary' }, tx ? t('Lưu thay đổi') : t('Lưu'));
  const more = !tx && button(t('Lưu và thêm tiếp'), () => submit(true));
  let sending = false;

  async function submit(next) {
    if (sending) return;
    status.textContent = '';
    const p = line && line.input.value.trim() && !touched.amount ? line.read() : null;
    if (p?.unsure) { waitingAgain = next; line.hold(); return; }
    const a = amount.read();
    const errors = {};
    if (a.error) errors.amount = p?.problem ? amountProblem(p) : a.error;
    if (!isDate(date.value)) errors.date = t('Chọn ngày hợp lệ.');
    if (!showErrors(fields, err, errors)) return;
    const id = chosen[type] || guessFor(note.value, past, type).category?.id || null;
    const body = { date: date.value, type, amount: a.value, category_id: id, note: note.value.trim() };
    sending = true;
    ctl.lock(true);
    try {
      const done = await busy(next ? more : save, t('Đang lưu…'), () => (tx ? api.updateTransaction(tx.id, body) : addEntry(body)));
      saved = true;
      ctl.lock(false);
      const said = t('Đã lưu {type} {amount}, {category}.', { type: typeName(type).toLowerCase(), amount: money(a.value), category: category(done.category_id).name });
      if (next && ctl.open) {
        status.textContent = said;
        past = [done, ...past];
        baseDate = body.date;
        touched = { type: touched.type };
        filled = false;
        amount.set(null);
        note.value = '';
        suggest.hidden = true;
        chosen.expense = chosen.income = null;
        fillGrid();
        line?.clear();
        (line ? line.input : amount.input).focus();
        return;
      }
      toast(said);
      ctl.close();
    } catch (e) {
      ctl.lock(false);
      if (ctl.open) showErrors(fields, err, e.fields, e.message); else toast(e.message, 'bad');
    } finally {
      sending = false;
    }
  }

  const form = h('form', { class: 'dialog-body', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(false); } },
    top, Object.values(fields).map((f) => f.el), err, status,
    h('div', { class: 'actions sticky' },
      tx && button(t('Xoá'), async () => { if (await removeTransaction(tx)) ctl.close(); }, 'danger-text push'),
      tx && button(t('Nhân bản'), async () => { ctl.close(); await ctl.closed; duplicateTransaction(tx); }), more, save));
  const ctl = openDialog({ title: tx ? t('Sửa giao dịch') : t('Ghi khoản mới'), body: form });
  if (line) line.input.focus();
  else { amount.input.focus(); amount.input.select(); }
  await ctl.closed;
  if (saved) changed();
}
