// Nhập nhanh một dòng: ô gõ dùng chung, và thanh nhập nhanh ở đầu Tổng quan, Giao dịch.
import { MAX_NOTE } from './core.js';
import { h, icon } from './dom.js';
import { MAX_AMOUNT, calcMoney, dateText, dayName, isDate, money, num, today } from './format.js';
import { guessCategory } from './guess.js';
import { t } from './i18n.js';
import { parseQuick } from './quickparse.js';
import { settings } from './settings.js';
import { addEntry, allCategories, categoriesOf, category, changed, ensureCategories, recent } from './store.js';
import { openTxForm } from './txform.js';
import { busy, button, errorText, uid } from './ui.js';

export const guessFor = (note, past, type) => guessCategory(note, { categories: allCategories(), past, type, lang: settings.lang });
const SIGNS = { '+': 'income', '-': 'expense', '': '' };

/** Ô gõ một dòng. `onsubmit` được gọi khi người dùng chọn số tiền sau lần bấm Lưu bị giữ lại. */
export function quickLine({ id = uid('quick'), onchange, onsubmit }) {
  let choice = null; // { amount, times }: người dùng đã chọn có nhân 1.000 hay không
  let waiting = false;
  const input = h('input', { type: 'text', id, class: 'quick-input', autocomplete: 'off', enterkeyhint: 'done', maxlength: 300, placeholder: t('Ví dụ: cà phê 35k') });
  const ask = h('div', { class: 'quick-ask', role: 'group', 'aria-label': t('Chọn số tiền'), hidden: true });

  const line = {
    input, ask,
    read() {
      const p = parseQuick(input.value, { today: today(), lang: settings.lang, currency: settings.currency });
      const chosen = p.small && choice?.amount === p.amount;
      return { ...p, type: SIGNS[p.sign], amount: chosen ? p.amount * choice.times : p.amount, unsure: p.small && !chosen };
    },
    /** Đưa người dùng tới câu hỏi ×1.000; chọn xong thì lưu luôn. */
    hold() { waiting = true; ask.querySelector('button')?.focus(); },
    clear() { input.value = ''; choice = null; waiting = false; paint(); },
  };
  function paint() {
    const p = line.read();
    ask.hidden = !p.unsure;
    if (!p.unsure) { ask.replaceChildren(); return; }
    ask.replaceChildren(h('span', {}, t('Ý bạn là:')), ...[1000, 1].map((times) => button(money(p.amount * times), () => {
      choice = { amount: p.amount, times };
      const send = waiting;
      waiting = false;
      paint();
      onchange();
      input.focus();
      if (send) onsubmit();
    }, times > 1 ? 'chip strong' : 'chip')));
  }
  input.addEventListener('input', () => { waiting = false; paint(); onchange(); });
  return line;
}

export function amountProblem(p) {
  if (p.problem === 'max') return t('Số tiền tối đa là {max}.', { max: num(MAX_AMOUNT) });
  if (p.problem === 'decimal') return t('Sổ chỉ ghi số nguyên. Hãy bỏ phần lẻ.');
  return t('Chưa thấy số tiền. Gõ ví dụ: cà phê 35k');
}

/* ---------- Thanh nhập nhanh ---------- */
export function focusQuick() {
  const input = document.getElementById('quick');
  if (!input?.getClientRects().length) { openTxForm(); return; }
  input.focus();
  input.scrollIntoView({ block: 'center' });
}

/** Thanh này nằm ngoài phần được dựng lại khi dữ liệu đổi, nên gõ liền nhiều khoản không bị mất chữ hay tiêu điểm. */
export function createQuickBar() {
  let past = [];
  let set = {}; // những phần người dùng đã sửa trong thẻ xem trước; gõ tiếp ở ô trên không đè lên
  let sending = false;
  let own = false; // đang tự báo dữ liệu đổi

  const line = quickLine({ id: 'quick', onchange: () => { err.hidden = true; line.input.removeAttribute('aria-invalid'); saved.hidden = true; paint(); }, onsubmit: () => submit() });
  const err = h('p', { class: 'field-error', id: 'quick-err', role: 'alert', hidden: true });
  const hint = h('p', { class: 'hint', id: 'quick-hint' }, t('Gõ rồi nhấn Enter. Có thể kèm ngày: “hôm qua grab 52k”, “t7 siêu thị 450k”.'));
  const saved = h('div', { class: 'quick-saved', hidden: true });
  const status = h('p', { class: 'sr', role: 'status' });
  line.input.setAttribute('aria-describedby', 'quick-hint quick-err');

  const part = (key, control) => {
    control.id = `quick-${key}`;
    const label = h('label', { for: control.id });
    return { control, label, el: h('div', { class: `part ${key}` }, label, control) };
  };
  const amount = part('amount', h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0' }));
  const date = part('date', h('input', { type: 'date', min: '1900-01-01', max: '2100-12-31' }));
  const cat = part('cat', h('select'));
  const note = part('note', h('input', { type: 'text', maxlength: MAX_NOTE, autocomplete: 'off' }));
  const more = h('p', { class: 'hint', hidden: true }, t('Có nhiều số tiền trong dòng này, chỉ số đầu tiên được ghi.'));
  const preview = h('div', { class: 'quick-preview', role: 'group', 'aria-label': t('Xem trước, bấm vào từng phần để sửa'), hidden: true }, amount.el, date.el, cat.el, note.el);

  function current() {
    const p = line.read();
    const text = set.note ?? p.note;
    const c = set.category_id ? category(set.category_id) : guessFor(text, past, p.type).category;
    const own = 'amount' in set;
    return {
      p, unsure: p.unsure && !own, problem: own ? (set.amount ? '' : 'none') : p.problem,
      body: { date: set.date || p.date || today(), type: c?.type || p.type || 'expense', amount: own ? set.amount : p.amount, category_id: c?.id ?? null, note: text },
    };
  }
  /** Không ghi đè ô mà người dùng đang gõ dở. */
  const put = (control, value) => { if (document.activeElement !== control) control.value = value; };
  function paint() {
    const empty = !line.input.value.trim();
    if (empty) set = {};
    preview.hidden = empty;
    hint.hidden = !empty || !saved.hidden;
    more.hidden = true;
    if (empty) return;
    const { p, body } = current();
    const income = body.type === 'income';
    more.hidden = !p.more || 'amount' in set;
    line.ask.classList.toggle('done', 'amount' in set);
    amount.label.textContent = income ? t('Số tiền thu') : t('Số tiền chi');
    amount.el.classList.toggle('income', income);
    put(amount.control, body.amount ? num(body.amount) : '');
    date.label.textContent = dayName(body.date);
    put(date.control, body.date);
    cat.label.textContent = t('Danh mục');
    const none = !body.category_id && h('option', { value: '' }, income ? t('Thu khác') : t('Khác'));
    cat.control.replaceChildren(...[none, ...[['expense', t('Chi')], ['income', t('Thu')]].map(([type, label]) => categoriesOf(type).length > 0 &&
      h('optgroup', { label }, categoriesOf(type).map((c) => h('option', { value: String(c.id) }, `${c.icon} ${c.name}`))))].filter(Boolean));
    cat.control.value = String(body.category_id ?? '');
    note.label.textContent = t('Ghi chú');
    put(note.control, body.note);
  }
  const edit = (control, event, apply) => {
    control.addEventListener(event, () => { apply(); err.hidden = true; paint(); });
    control.addEventListener('blur', () => setTimeout(paint)); // chờ tiêu điểm chuyển xong
  };
  edit(amount.control, 'input', () => { if (amount.control.value.trim()) set.amount = calcMoney(amount.control.value); else delete set.amount; });
  edit(date.control, 'input', () => { set.date = isDate(date.control.value) ? date.control.value : undefined; });
  edit(cat.control, 'change', () => { set.category_id = Number(cat.control.value) || undefined; });
  edit(note.control, 'input', () => { set.note = note.control.value; });

  function fail(message) {
    err.textContent = message;
    err.hidden = false;
    line.input.setAttribute('aria-invalid', 'true');
  }
  async function submit() {
    if (sending) return;
    sending = true;
    const text = line.input.value;
    try {
      await ensureCategories();
      past = await recent();
      const { body, unsure, problem, p } = current();
      if (unsure) { line.hold(); return; }
      if (problem || body.amount > MAX_AMOUNT) {
        fail(amountProblem(body.amount > MAX_AMOUNT ? { problem: 'max' } : { ...p, problem }));
        line.input.focus();
        return;
      }
      const tx = await busy(save, t('Đang lưu…'), () => addEntry({ ...body, note: body.note.trim() }));
      if (preview.contains(document.activeElement)) line.input.focus();
      const typed = line.input.value;
      set = {};
      line.clear();
      // Gõ tiếp trong lúc đang lưu thì giữ phần mới.
      if (typed !== text && typed.startsWith(text)) line.input.value = typed.slice(text.length);
      told(tx);
      paint();
      own = true;
      changed();
      own = false;
    } catch (e) {
      if (e.name !== 'ApiError') console.error(e);
      fail(e.name === 'ApiError' ? errorText(e) : t('Màn hình này gặp lỗi. Hãy thử lại.'));
    } finally {
      sending = false;
    }
  }
  function told(tx) {
    const c = category(tx.category_id);
    const text = `${t('Đã lưu {type} {amount}, {category}.', { type: (tx.type === 'income' ? t('Thu') : t('Chi')).toLowerCase(), amount: money(tx.amount), category: c.name })} ${dayName(tx.date)}, ${dateText(tx.date)}`;
    status.textContent = text;
    saved.replaceChildren(icon('ok'), h('span', { class: 'grow', 'aria-hidden': 'true' }, text), button(t('Sửa'), () => openTxForm(tx), 'quiet'));
    saved.hidden = false;
  }

  const save = h('button', { type: 'submit', class: 'btn primary' }, t('Lưu'));
  const el = h('form', { class: 'quick', novalidate: true, 'aria-label': t('Nhập nhanh'), onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('div', { class: 'quick-row' }, h('label', { for: 'quick', class: 'sr' }, t('Nhập nhanh một khoản')), line.input, save),
    line.ask, err, preview, more, saved, hint, status);
  return {
    el,
    /** Danh mục hoặc lịch sử vừa đổi. */
    async refresh() { past = await recent(); paint(); },
    /** Dữ liệu vừa đổi ở nơi khác: khoản vừa lưu có thể đã bị sửa hoặc xoá nên thôi mời sửa. */
    outdated() { if (!own) { saved.hidden = true; status.textContent = ''; paint(); } },
  };
}
