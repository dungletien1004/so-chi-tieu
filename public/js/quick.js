// Nhập nhanh một dòng: ô gõ dùng chung, và thanh nhập nhanh ở đầu Tổng quan, Giao dịch.
import { MAX_NOTE } from './core.js';
import { h, icon } from './dom.js';
import { savedToast } from './feedback.js';
import { MAX_AMOUNT, calcMoney, dayLabel, isDate, money, num, today } from './format.js';
import { guessCategory } from './guess.js';
import { t } from './i18n.js';
import { parseQuick } from './quickparse.js';
import { settings } from './settings.js';
import { api } from './api.js';
import { lastWallet } from './history.js';
import { activeWallets, addEntry, category, changed, ensureCategories, ensureWallets, manyWallets, pickable, recent, usableCategories } from './store.js';
import { openTxForm } from './txform.js';
import { busy, button, errorText, uid } from './ui.js';
import { readWallet } from './walletname.js';
import { walletSelect } from './walletpick.js';

export const guessFor = (note, past, type) => guessCategory(note, { categories: usableCategories(), past, type, lang: settings.lang });
const SIGNS = { '+': 'income', '-': 'expense', '': '' };

// Ba mức tiền (bữa ăn, xăng, lương) hợp với từng tiền tệ, để mẫu bấm vào là một khoản nghe được.
const TIMES = { KRW: 1000, JPY: 100, TWD: 30, THB: 30, CNY: 6 };
export function examples() {
  const names = [t('phở'), t('đổ xăng'), t('lương')];
  if (settings.currency === 'VND') {
    const amounts = ['45k', '80k', settings.lang === 'en' ? '12m' : '12tr'];
    return { hint: t('cà phê 35k'), list: names.map((x, i) => `${x} ${amounts[i]}`) };
  }
  const by = TIMES[settings.currency] || 1;
  return { hint: `${t('cà phê')} ${4 * by}`, list: names.map((x, i) => `${x} ${[12, 40, 3000][i] * by}`) };
}

/** Ô gõ một dòng. `onsubmit` được gọi khi người dùng chọn số tiền sau lần bấm Lưu bị giữ lại. */
export function quickLine({ id = uid('quick'), placeholder, onchange, onsubmit }) {
  let choice = null; // { amount, times }: người dùng đã chọn có nhân 1.000 hay không
  let waiting = false;
  const input = h('input', { type: 'text', id, class: 'quick-input', autocomplete: 'off', enterkeyhint: 'done', maxlength: 300, placeholder });
  const ask = h('div', { class: 'quick-ask', role: 'group', 'aria-label': t('Chọn số tiền'), hidden: true });

  const line = {
    input, ask,
    read() {
      const p = parseQuick(input.value, { today: today(), lang: settings.lang, currency: settings.currency });
      const chosen = p.ask.length > 0 && choice?.amount === p.amount;
      return { ...p, type: SIGNS[p.sign], amount: chosen ? p.amount * choice.times : p.amount, unsure: p.ask.length > 0 && !chosen };
    },
    /** Đưa người dùng tới câu hỏi ×1.000; chọn xong thì lưu luôn. */
    hold() { waiting = true; ask.querySelector('button')?.focus(); },
    clear() { input.value = ''; choice = null; waiting = false; paint(); },
  };
  function paint() {
    const p = line.read();
    ask.hidden = !p.unsure;
    if (!p.unsure) { ask.replaceChildren(); return; }
    ask.replaceChildren(h('span', {}, t('Ý bạn là:')), ...p.ask.map((times) => button(money(p.amount * times), () => {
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
  return t('Chưa thấy số tiền. Gõ ví dụ: {text}', { text: examples().hint });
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

  const line = quickLine({ id: 'quick', placeholder: t('Ví dụ: {text}', { text: examples().hint }), onchange: () => { err.hidden = true; line.input.removeAttribute('aria-invalid'); retyped(); paint(); }, onsubmit: () => submit() });
  const err = h('p', { class: 'field-error', id: 'quick-err', role: 'alert', hidden: true });
  const hint = h('p', { class: 'hint', id: 'quick-hint' }, settings.currency === 'VND'
    ? t('Gõ rồi nhấn Enter. Có thể kèm ngày: “hôm qua grab 52k”, “t7 siêu thị 450k”.')
    : t('Gõ rồi nhấn Enter. Có thể kèm ngày, như “{text}”.', { text: `${t('hôm qua')} ${examples().list[0]}` }));
  line.input.setAttribute('aria-describedby', 'quick-hint quick-err');

  const part = (key, control) => {
    control.id = `quick-${key}`;
    const label = h('label', { for: control.id });
    return { control, label, el: h('div', { class: `part ${key}` }, label, control) };
  };
  const amount = part('amount', h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0' }));
  // Ô ngày của trình duyệt viết ngày theo ngôn ngữ của máy, nên để nó trong suốt dưới chữ của app.
  const dayText = h('span', { 'aria-hidden': 'true' });
  const date = part('date', h('input', { type: 'date', min: '1900-01-01', max: '2100-12-31',
    onclick: () => { try { date.control.showPicker(); } catch { /* trình duyệt cũ: gõ ngày bằng bàn phím */ } } }));
  date.el.append(h('div', { class: 'part-face' }, dayText, icon('down'), date.control));
  const cat = part('cat', h('select'));
  const note = part('note', h('input', { type: 'text', maxlength: MAX_NOTE, autocomplete: 'off' }));
  const more = h('p', { class: 'hint', hidden: true }, t('Có nhiều số tiền trong dòng này, chỉ số đầu tiên được ghi.'));
  const purse = part('wallet', h('select')); // chỉ nằm trong trang khi sổ có từ 2 ví
  const preview = h('div', { class: 'quick-preview', role: 'group', 'aria-label': t('Xem trước, bấm vào từng phần để sửa'), hidden: true }, amount.el, date.el, cat.el, note.el);

  function current() {
    const p = line.read();
    const many = manyWallets();
    const read = readWallet(p.note, { wallets: activeWallets(), past, sure: (x) => guessFor(x, past, p.type).sure });
    const text = set.note ?? read.note;
    const c = set.category_id ? category(set.category_id) : guessFor(text, past, p.type).category;
    const own = 'amount' in set;
    return {
      p, unsure: p.unsure && !own, problem: own ? (set.amount ? '' : 'none') : p.problem,
      body: { date: set.date || p.date || today(), type: c?.type || p.type || 'expense', amount: own ? set.amount : p.amount, category_id: c?.id ?? null, note: text,
        ...(many && { wallet_id: set.wallet_id || read.wallet_id || lastWallet(past, activeWallets()) }) },
    };
  }
  let typed = '';
  /** Bôi đen cả dòng rồi gõ dòng khác thì số tiền, danh mục đã sửa cho dòng cũ không được bám theo. */
  function retyped() {
    const now = line.input.value;
    if (typed.length > 1 && (now.length < 2 || (now[0] !== typed[0] && now.at(-1) !== typed.at(-1)))) set = {};
    typed = now;
  }
  /** Không ghi đè ô mà người dùng đang gõ dở. */
  const put = (control, value) => { if (document.activeElement !== control) control.value = value; };
  function paint() {
    const empty = !line.input.value.trim();
    if (empty) set = {};
    preview.hidden = empty;
    hint.hidden = !empty;
    more.hidden = true;
    if (empty) return;
    const { p, body } = current();
    const income = body.type === 'income';
    more.hidden = !p.more || 'amount' in set;
    line.ask.classList.toggle('done', 'amount' in set);
    amount.label.textContent = income ? t('Số tiền thu') : t('Số tiền chi');
    amount.el.classList.toggle('income', income);
    put(amount.control, body.amount ? num(body.amount) : '');
    date.label.textContent = t('Ngày');
    dayText.textContent = dayLabel(body.date);
    put(date.control, body.date);
    cat.label.textContent = t('Danh mục', { n: 1 });
    const none = !body.category_id && h('option', { value: '' }, income ? t('Thu khác') : t('Khác'));
    cat.control.replaceChildren(...[none, ...[['expense', t('Chi')], ['income', t('Thu')]].map(([type, label]) => pickable(type).length > 0 &&
      h('optgroup', { label }, pickable(type).map((c) => h('option', { value: String(c.id) }, `${c.icon} ${c.name}`))))].filter(Boolean));
    cat.control.value = String(body.category_id ?? '');
    if (manyWallets()) {
      if (!purse.el.isConnected) note.el.before(purse.el);
      purse.label.textContent = t('Ví', { n: 1 });
      const next = walletSelect(body.wallet_id);
      purse.control.replaceChildren(...next.childNodes);
      purse.control.value = String(body.wallet_id);
    } else purse.el.remove();
    preview.classList.toggle('five', manyWallets());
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
  edit(purse.control, 'change', () => { set.wallet_id = Number(purse.control.value) || undefined; });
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
    const book = api;
    try {
      await Promise.all([ensureCategories(), ensureWallets()]);
      past = await recent();
      if (api !== book) return; // vừa đổi sang sổ khác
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
      paint();
      changed();
      savedToast(tx);
    } catch (e) {
      if (e.name !== 'ApiError') console.error(e);
      fail(e.name === 'ApiError' ? errorText(e) : t('Màn hình này gặp lỗi. Hãy thử lại.'));
    } finally {
      sending = false;
    }
  }

  const save = h('button', { type: 'submit', class: 'btn primary' }, t('Ghi'));
  const el = h('form', { class: 'quick', novalidate: true, 'aria-label': t('Nhập nhanh'), onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('div', { class: 'quick-row' }, h('label', { for: 'quick', class: 'sr' }, t('Nhập nhanh một khoản')), line.input, save),
    line.ask, err, preview, more, hint);
  return {
    el,
    /** Danh mục, ví hoặc lịch sử vừa đổi. */
    async refresh() { [past] = await Promise.all([recent(), ensureWallets().catch(() => null)]); paint(); },
  };
}
