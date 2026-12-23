import { h, icon } from './dom.js';
import { MAX_AMOUNT, addMonths, calcMoney, canon, dayOffset, isDate, isMonth, isSum, money, monthName, monthOption, monthTitle, num, parseMoney, spell, symbol, thisMonth, today, weekdayDate } from './format.js';
import { t } from './i18n.js';

let seq = 0;
export const uid = (p = 'f') => `${p}-${++seq}`;

export const button = (label, onclick, cls = '', props = {}) =>
  h('button', { type: 'button', class: `btn ${cls}`, onclick, ...props }, label);
export const iconButton = (name, label, onclick, props = {}) =>
  h('button', { type: 'button', class: 'iconbtn', 'aria-label': label, title: label, onclick, ...props }, icon(name));
export const emoji = (c, cls = '') =>
  h('span', { class: `emoji ${cls}`, 'aria-hidden': 'true', style: { '--c': c.color } }, c.icon);

/* ---------- Thông báo ngắn ---------- */
/** Hộp thoại mở thì phần còn lại của trang bị khoá, nên thông báo phải nằm trong hộp thoại mới đọc và bấm được. */
const toastBox = () => [...document.querySelectorAll('dialog[open]:not(.closing) > .toasts')].at(-1) || document.getElementById('toasts');
const MAC = /Mac|iP/.test(globalThis.navigator?.platform ?? '');
/**
 * `actions`: các nút trong thông báo; bấm nút nào thì thông báo cũng đóng. `ms`: thời gian hiện, bỏ trống khi có nút thì ở lại tới khi đóng.
 * Đang trỏ chuột hoặc đặt tiêu điểm vào thì không tự tắt, để kịp đọc và kịp bấm.
 * Có nút hoặc báo lỗi thì hết `ms` vẫn chưa tắt, chỉ nhường chỗ ở lần chạm kế tiếp vào chỗ khác, khi sang màn hình khác hoặc bấm Esc:
 * người dùng bàn phím và trình đọc màn hình không phải chạy đua với đồng hồ.
 */
export function toast(message, kind = 'ok', actions = null, ms = actions ? 0 : kind === 'bad' ? 9000 : Math.max(4000, message.length * 70)) {
  const box = toastBox();
  const el = h('div', { class: `toast ${kind}` }, icon(kind === 'bad' ? 'warn' : 'ok'), h('span', {}, message),
    actions && h('div', { class: 'toast-actions', onclick: () => dropToast(el) }, actions),
    !(actions && ms) && iconButton('close', t('Đóng thông báo'), () => dropToast(el)));
  // Chỉ hoàn tác được việc gần nhất, nên lời mời hoàn tác cũ biến mất khi có lời mời mới.
  if (actions && ms) { box.querySelector('.undoable')?.remove(); el.classList.add('undoable'); actions.at(-1).setAttribute('aria-keyshortcuts', 'Control+Z'); actions.at(-1).dataset.keys = MAC ? '⌘Z' : 'Ctrl+Z'; }
  box.append(el);
  while (box.children.length > 3) box.firstChild.remove();
  el.addEventListener('focusin', (e) => { if (!el.contains(e.relatedTarget)) el.from = e.relatedTarget; });
  if (!ms) return;
  let timer;
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => { if (actions || kind === 'bad') el.classList.add('stale'); else dropToast(el); }, ms); };
  const hold = () => clearTimeout(timer);
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold(); });
  el.addEventListener('pointerleave', wait);
  el.addEventListener('focusin', hold);
  el.addEventListener('focusout', wait);
  wait();
}
/** Đóng thông báo; tiêu điểm đang ở trong đó thì trả về chỗ cũ. */
function dropToast(el) {
  const had = el.contains(document.activeElement);
  el.remove();
  if (had) (el.from?.isConnected ? el.from : el.from?.id && document.getElementById(el.from.id) || document.querySelector('#view h1'))?.focus({ preventScroll: true });
}
/** Bỏ mọi lời mời hoàn tác, kể cả cái đang nằm trong hộp thoại. */
export const dropUndo = () => document.querySelectorAll('.toast.undoable').forEach(dropToast);
/** Phím và cú chạm cho thông báo: Ctrl+Z hoàn tác việc vừa làm (ô đang có chữ thì vẫn là hoàn tác gõ chữ), Esc đóng. */
export function wireToasts() {
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { const el = e.target.closest?.('.toast') || (!document.querySelector('dialog[open]') && document.querySelector('#toasts .toast:last-child')); if (el) dropToast(el); return; }
    if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || (e.target.matches?.('input:not([type=checkbox],[type=radio]),textarea') && e.target.value)) return;
    const undo = toastBox().querySelector('.undoable [data-keys]');
    if (undo) { e.preventDefault(); undo.click(); }
  });
  const clear = (keep) => { for (const el of document.querySelectorAll('.toast.stale')) if (!el.contains(keep)) dropToast(el); };
  addEventListener('pointerdown', (e) => clear(e.target), true);
  addEventListener('hashchange', () => clear(null));
}

/* ---------- Trạng thái ---------- */
export const emptyState = (title, text, ...actions) =>
  h('div', { class: 'empty' }, title && h('p', { class: 'empty-title' }, title), text && h('p', {}, text),
    actions.some(Boolean) && h('div', { class: 'actions center' }, actions));

export const errorState = (err, retry, ...more) =>
  h('div', { class: 'empty', role: 'alert' }, h('p', { class: 'empty-title' }, t('Chưa tải được dữ liệu')),
    h('p', {}, err.message), h('div', { class: 'actions center' }, button(t('Thử lại'), retry, 'primary'), more));

/** Lỗi của riêng một thẻ: chỉ thay nội dung thẻ đó. */
export const cardError = (retry) => h('div', { class: 'card-error', role: 'alert' }, h('span', {}, t('Không đọc được phần này.')), button(t('Thử lại'), retry));

/** Khoá nút và đổi nhãn trong lúc chờ; bấm lần nữa khi đang chạy thì bỏ qua. */
export async function busy(btn, label, fn) {
  if (btn.getAttribute('aria-busy') === 'true') return undefined;
  const old = [...btn.childNodes];
  btn.setAttribute('aria-busy', 'true');
  btn.replaceChildren(label);
  try { return await fn(); } finally {
    btn.removeAttribute('aria-busy');
    btn.replaceChildren(...old);
  }
}

/* ---------- Dialog ---------- */
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])';

/** Các điểm dừng Tab trong dialog; mỗi nhóm radio chỉ tính một điểm. */
function tabStops(root) {
  const all = [...root.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length);
  return all.filter((x) => {
    if (x.type !== 'radio') return true;
    const mates = all.filter((r) => r.type === 'radio' && r.name === x.name);
    return x === (mates.find((r) => r.checked) || mates[0]);
  });
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `light`: hộp chọn nhanh, bấm ra ngoài là đóng. */
export function openDialog({ title, body, cls = '', role, light = false }) {
  const id = uid('dlg');
  const opener = document.activeElement;
  let locked = false;
  let value;
  const dialog = h('dialog', { class: `dialog ${cls}`, 'aria-labelledby': id, role },
    h('div', { class: 'dialog-head' }, h('h2', { id }, title), iconButton('close', t('Đóng'), () => ctl.close())), body, h('div', { class: 'toasts', role: 'status', 'aria-atomic': 'false' }));
  const ctl = {
    dialog,
    get open() { return dialog.open && !dialog.classList.contains('closing'); },
    /** Giữ dialog mở trong lúc đang gửi dữ liệu. */
    lock(v) { locked = v; },
    close(v) {
      if (locked || !dialog.open || dialog.classList.contains('closing')) return;
      value = v;
      if (still()) { dialog.close(); return; }
      dialog.classList.add('closing');
      setTimeout(() => dialog.close(), 180);
    },
  };
  // Bấm đúp nút Lưu: cú thứ hai rơi vào lúc hộp thoại đang mờ dần thì bỏ, không gửi thêm lần nữa.
  for (const name of ['click', 'submit']) dialog.addEventListener(name, (e) => { if (dialog.classList.contains('closing')) { e.preventDefault(); e.stopPropagation(); } }, true);
  ctl.closed = new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      toastBox().append(...dialog.querySelectorAll(':scope > .toasts > .toast'));
      // Nút đã mở hộp thoại có thể vừa được dựng lại: tìm theo id.
      (opener?.isConnected ? opener : document.getElementById(opener?.id || ' '))?.focus({ preventScroll: true });
      resolve(value);
    });
  });
  dialog.addEventListener('cancel', (e) => {
    if (e.target !== dialog) return;
    e.preventDefault();
    ctl.close();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const stops = tabStops(dialog);
    const at = document.activeElement;
    const same = (stop) => stop === at || (at.type === 'radio' && stop.type === 'radio' && at.name === stop.name);
    if (e.shiftKey && (same(stops[0]) || at === dialog)) { e.preventDefault(); stops.at(-1).focus(); }
    else if (!e.shiftKey && same(stops.at(-1))) { e.preventDefault(); stops[0].focus(); }
  });
  if (light) dialog.addEventListener('click', (e) => { if (e.target === dialog) ctl.close(); });
  document.body.append(dialog);
  dialog.showModal();
  return ctl;
}

export function closeAllDialogs() {
  for (const d of [...document.querySelectorAll('dialog[open]')].reverse()) d.close();
}

/** Câu báo lỗi kèm chi tiết theo field, dùng khi không có ô nào để gắn lỗi vào. */
export const errorText = (e) => [e.message, ...Object.entries(e.fields || {}).slice(0, 3)
  .map(([k, v]) => (k.includes('[') ? `${k}: ${v}` : v))].filter(Boolean).join(' ');

/**
 * Hỏi xác nhận rồi chạy `action`; lỗi hiện ngay trong hộp thoại. Trả về true nếu đã làm xong.
 * `onError(err)` có thể trả về nội dung thay cho câu báo lỗi. `consent`: câu phải đánh dấu trước. `safe`: việc này không làm mất gì.
 */
export function confirmDialog({ title, message, confirmLabel, busyLabel = t('Đang xoá…'), action, onError, consent, safe = false }) {
  const err = errorBox();
  const check = consent ? h('input', { type: 'checkbox' }) : null;
  const cancel = button(t('Huỷ'), () => ctl.close(false));
  let done = false;
  let running = null; // hộp thoại bị đóng ngang (đổi địa chỉ) thì vẫn chờ việc đang chạy, để nơi gọi biết dữ liệu đã đổi
  const ok = button(confirmLabel, async () => {
    if (check && !check.checked) {
      err.hidden = false;
      err.textContent = t('Đánh dấu ô xác nhận trước khi tiếp tục.');
      check.focus();
      return;
    }
    err.hidden = true;
    ctl.lock(true);
    try {
      await (running = busy(ok, busyLabel, action));
      done = true;
      ctl.lock(false);
      ctl.close(true);
    } catch (e) {
      ctl.lock(false);
      if (!ctl.open) { toast(e.message, 'bad'); return; }
      const custom = onError?.(e);
      err.replaceChildren(...(custom || [errorText(e)]));
      err.hidden = false;
      if (custom) ok.hidden = true;
      cancel.focus();
    }
  }, safe ? 'primary' : 'danger');
  const about = uid('about');
  const ctl = openDialog({
    title, role: 'alertdialog', cls: 'small',
    body: h('div', { class: 'dialog-body' }, h('div', { class: 'stack', id: about }, message), check && h('label', { class: 'consent' }, check, h('span', {}, consent)),
      err, h('div', { class: 'actions' }, cancel, ok)),
  });
  ctl.dialog.setAttribute('aria-describedby', about); // không có thì trình đọc màn hình chỉ đọc tên hộp rồi tới nút
  (check || cancel).focus();
  return ctl.closed.then(async (v) => { await running?.catch(() => {}); return v || done; });
}

/* ---------- Form ---------- */
export const errorBox = () => h('div', { class: 'form-error', role: 'alert', hidden: true });

export function field(label, input, { hint, control = input } = {}) {
  input.id ||= uid();
  const err = h('p', { class: 'field-error', id: `${input.id}-err`, hidden: true });
  const hintEl = hint && h('p', { class: 'hint', id: `${input.id}-hint` }, hint);
  const note = control !== input && control.querySelector('.money-read'); // số tiền viết bằng chữ, hoặc cách gõ tắt
  if (note) note.id = `${input.id}-read`;
  const describe = (bad) => {
    const ids = [bad && err.id, hintEl && hintEl.id, note && note.id].filter(Boolean).join(' ');
    if (ids) input.setAttribute('aria-describedby', ids); else input.removeAttribute('aria-describedby');
  };
  describe(false);
  // Người dùng bắt đầu sửa thì bỏ báo lỗi cũ; lần lưu sau sẽ kiểm lại.
  input.addEventListener('input', () => { if (!err.hidden) f.setError(''); });
  const f = {
    el: h('div', { class: 'field' }, h('label', { for: input.id }, label), control, hintEl, err),
    focus: () => input.focus(),
    setError(msg) {
      err.textContent = msg || '';
      err.hidden = !msg;
      if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
      describe(!!msg);
    },
  };
  return f;
}

/** Nhóm lựa chọn: legend + nội dung + lỗi. */
export function group(legend, content, cls = '') {
  const id = uid('err');
  const err = h('p', { class: 'field-error', id, hidden: true });
  const el = h('fieldset', { class: `field ${cls}`, 'aria-describedby': id }, h('legend', {}, legend), content, err);
  return {
    el,
    focus: () => (el.querySelector('input:checked') || el.querySelector('input'))?.focus(),
    setError(msg) { err.textContent = msg || ''; err.hidden = !msg; el.classList.toggle('invalid', !!msg); },
  };
}

/** Gắn lỗi vào đúng ô, phần không có ô thì vào `box`. Trả về true nếu không có lỗi nào. */
export function showErrors(fields, box, errors = {}, message = '') {
  let first = null;
  for (const [k, f] of Object.entries(fields)) {
    f.setError(errors?.[k]);
    if (errors?.[k]) first ||= f;
  }
  const rest = Object.entries(errors || {}).filter(([k]) => !fields[k]).map(([, v]) => v);
  const text = rest.length ? rest.join(' ') : first ? '' : message;
  box.textContent = text;
  box.hidden = !text;
  first?.focus();
  return !first && !text;
}

/* ---------- Ô số tiền ---------- */
/** `zero`: cho phép 0 (số dư ví), khi đó ô trống được hiểu theo `empty` nếu có. */
export function moneyInput(value, { zero = false, empty = null, ...props } = {}) {
  const read = h('p', { class: 'money-read' });
  const input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', class: 'money', ...props });
  const sync = () => {
    const n = calcMoney(input.value);
    read.textContent = zero && n === 0 ? '' : !n ? t('Gõ tắt được: 50k, 1,5tr, 35k+20k') : isSum(input.value) ? `= ${money(n)}` : spell(n);
  };
  const set = (n) => { input.value = n === null || n === undefined ? '' : num(n); sync(); };

  input.addEventListener('input', (e) => {
    if (isSum(input.value)) { sync(); return; } // đang gõ phép tính: để nguyên, rời ô mới tính
    // Mọi suy luận làm trên dạng chuẩn (chấm = ngàn, phẩy = thập phân), xem canon() trong format.js.
    let raw = canon(input.value);
    const caret = input.selectionStart;
    const keep = () => { input.value = canon(raw); input.setSelectionRange(caret, caret); sync(); };
    // Dấu ngàn người dùng tự gõ ở cuối được hiểu là dấu thập phân ("1.5tr"); đủ 3 số sau nó thì vẫn thành ngàn.
    if (e.data && canon(e.data) === '.' && caret === raw.length) raw = raw.slice(0, -1) + ',';
    if (e.inputType === 'insertFromPaste') raw = raw.trim().replace(/\.(\d{1,2})$/, ',$1');
    if (/^[\d.]*\d(,\d{0,2})?\s*t?$/i.test(raw) && /[,t]/i.test(raw)) { keep(); return; }
    const parsed = parseMoney(canon(raw));
    // "1tr" còn có thể thành "1tr2" nên để nguyên tới khi rời ô. Dán chữ không hiểu được cũng để nguyên và báo lỗi lúc lưu, đừng nhặt lấy vài chữ số trong đó.
    if (/\d\s*(tr|tỷ|tỉ|ty)/i.test(raw) || (parsed === null && (raw.includes(',') || e.inputType === 'insertFromPaste'))) { keep(); return; }
    const digits = raw.replace(/\D/g, '');
    const n = parsed ?? (digits ? Number(digits) : null);
    if (n !== null && !Number.isSafeInteger(n)) { keep(); return; }
    let right = raw.slice(caret).replace(/\D/g, '').length;
    set(n);
    let pos = input.value.length;
    while (pos > 0 && right > 0) if (/\d/.test(input.value[--pos])) right--;
    input.setSelectionRange(pos, pos);
  });
  input.addEventListener('blur', () => { const n = calcMoney(input.value); if (n !== null) set(n); });
  const zeros = button('000', () => {
    const n = calcMoney(input.value);
    if (n && n * 1000 <= MAX_AMOUNT) set(n * 1000);
    input.focus();
  }, 'zeros', { 'aria-label': `000, ${t('Thêm ba số 0')}` });
  // Bàn phím số của điện thoại thường không có dấu cộng.
  const plus = button('+', () => {
    if (/\d\s*$/.test(input.value) || calcMoney(input.value)) input.value = `${input.value.trim()}+`;
    sync();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, 'plus', { 'aria-label': t('Cộng thêm một số') });
  set(value);
  return {
    input, set,
    control: h('div', {}, h('div', { class: 'money-row' },
      h('div', { class: 'money-box' }, input, h('span', { class: 'unit', 'aria-hidden': 'true' }, symbol())), plus, zeros), read),
    /** Trả { value } hoặc { error }. */
    read() {
      if (!input.value.trim()) return empty !== null ? { value: empty } : { error: t('Nhập số tiền, ví dụ 35k.') };
      const n = calcMoney(input.value);
      if (n === null) return { error: t('Số tiền chưa đúng. Ví dụ: 50.000, 50k hoặc 1,5tr.') };
      if (n < 0 || (!zero && !n)) return { error: t('Số tiền phải là số nguyên lớn hơn 0.') };
      if (n > MAX_AMOUNT) return { error: t('Số tiền tối đa là {max}.', { max: num(MAX_AMOUNT) }) };
      return { value: n };
    },
  };
}

/** Số dư có thể âm (thẻ tín dụng, tài khoản đang nợ): ô số tiền kèm ô đánh dấu "đang âm". */
export function balanceInput(value, { onchange, ...props } = {}) {
  const amount = moneyInput(value === null || value === undefined ? null : Math.abs(value), { zero: true, ...props });
  const minus = h('input', { type: 'checkbox', checked: value < 0 });
  const label = h('label', { class: 'consent plain' }, minus, h('span', {}, t('Số dư đang âm (đang nợ)')));
  const read = () => { const v = amount.read(); return v.error ? v : { value: minus.checked && v.value ? -v.value : v.value }; };
  const control = h('div', {}, amount.control, label);
  if (onchange) for (const e of ['input', 'click', 'focusout']) control.addEventListener(e, () => onchange());
  return { input: amount.input, control, read };
}

/** Ô ngày: chữ của app nằm trên, ô ngày của trình duyệt nằm trong suốt bên dưới vì nó viết ngày theo ngôn ngữ của máy. */
export function dateField(value, onchange = () => {}, { quick = true, disabled = false, min = '1900-01-01' } = {}) {
  const input = h('input', { type: 'date', value, min, max: '2100-12-31', required: true, disabled });
  const text = h('span', { 'aria-hidden': 'true' });
  const other = quick && button('', () => set(dayOffset(input.value === today() ? -1 : 0), true), 'chip');
  function set(v, byUser) { input.value = v; paint(); if (byUser) onchange(); }
  function paint() {
    const v = input.value;
    text.textContent = !isDate(v) ? t('Chọn ngày') : v === today() ? `${t('Hôm nay')}, ${weekdayDate(v)}` : v === dayOffset(-1) ? `${t('Hôm qua')}, ${weekdayDate(v)}` : weekdayDate(v);
    if (other) other.textContent = v === today() ? t('Hôm qua') : t('Hôm nay');
  }
  input.addEventListener('input', () => { paint(); onchange(); });
  input.addEventListener('click', () => { try { input.showPicker(); } catch { /* trình duyệt cũ: gõ ngày bằng bàn phím */ } });
  paint();
  return { input, set, control: h('div', { class: quick ? 'date-row' : '' }, h('div', { class: 'date-face' }, text, icon('down'), input), other) };
}

/** Ô chọn từ danh sách [giá trị, nhãn] hoặc các phần tử dựng sẵn (optgroup). */
export function selectBox(options, value, onchange, props = {}) {
  const el = h('select', props, options.filter(Boolean).map((o) => (Array.isArray(o) ? h('option', { value: String(o[0]) }, o[1]) : o)));
  el.value = String(value ?? '');
  if (onchange) el.addEventListener('change', () => onchange(el.value));
  return el;
}

/**
 * Hộp thoại có form: kiểm ô, khoá lúc gửi, gắn lỗi về đúng ô. `submit()` trả { errors } khi có ô sai, còn lại là đã xong.
 * Trả về kết quả của `submit` hoặc undefined nếu người dùng đóng.
 */
export function formDialog({ title, cls = 'small', fields, body = Object.values(fields).map((f) => f.el), more, saveLabel, submit, focus }) {
  const err = errorBox();
  const save = h('button', { type: 'submit', class: 'btn primary save' }, saveLabel);
  let result;
  let running = null; // như trong confirmDialog
  const ctl = openDialog({
    title, cls,
    body: h('form', { class: 'dialog-body', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (save.getAttribute('aria-busy') === 'true') return;
      ctl.lock(true);
      try {
        const done = await (running = busy(save, t('Đang lưu…'), submit));
        ctl.lock(false);
        if (done?.errors) { showErrors(fields, err, done.errors); return; }
        ctl.close(result = done ?? true);
      } catch (x) {
        ctl.lock(false);
        if (x.name !== 'ApiError') console.error(x);
        if (ctl.open) showErrors(fields, err, x.reason === 'NAME_TAKEN' && fields.name ? { name: x.message } : x.fields, x.message); else toast(errorText(x), 'bad');
      }
    } }, body, err, more?.(() => ctl), h('div', { class: 'actions sticky' }, save)),
  });
  (focus || Object.values(fields)[0])?.focus();
  focus?.select?.();
  return ctl.closed.then(async (v) => { await running?.catch(() => {}); return v ?? result; });
}

/* ---------- Chọn tháng ---------- */
/** Bảng 12 tháng của một năm. Trả về tháng được chọn hoặc undefined. */
function pickMonth(month) {
  let year = Number(month.slice(0, 4));
  const now = thisMonth();
  const title = h('strong', { class: 'figure', role: 'status' });
  const grid = h('div', { class: 'month-grid' });
  const step = (n, name, label) => iconButton(name, label, () => { year += n; paint(); });
  const prev = step(-1, 'left', t('Năm trước'));
  const next = step(1, 'right', t('Năm sau'));
  function paint() {
    title.textContent = year;
    prev.disabled = !isMonth(`${year - 1}-12`);
    next.disabled = !isMonth(`${year + 1}-01`);
    grid.replaceChildren(...Array.from({ length: 12 }, (_, i) => {
      const m = `${year}-${String(i + 1).padStart(2, '0')}`;
      return button(monthOption(i + 1), () => ctl.close(m), m === now ? 'now' : '',
        { 'aria-pressed': String(m === month), 'aria-label': `${monthName(m)}${m === now ? `, ${t('Tháng này')}` : ''}` });
    }));
  }
  const ctl = openDialog({
    title: t('Chọn tháng'), cls: 'small', light: true,
    body: h('div', { class: 'dialog-body' }, h('div', { class: 'year-row' }, prev, title, next), grid),
  });
  paint();
  grid.querySelector('[aria-pressed=true]')?.focus();
  return ctl.closed;
}

export function monthPicker(month, go) {
  const step = (n, name, id) => {
    const to = addMonths(month, n);
    return iconButton(name, t('Xem {month}', { month: monthName(to) }), () => go(to), { id, disabled: !isMonth(to) });
  };
  const open = h('button', { type: 'button', class: 'btn quiet month', id: 'pick-month', 'aria-haspopup': 'dialog',
    onclick: async () => { const to = await pickMonth(month); if (to && to !== month) go(to); } },
  h('span', { class: 'sr' }, `${t('Chọn tháng')}: `), monthTitle(month), icon('down'));
  return h('div', { class: 'months', role: 'group', 'aria-label': t('Chọn tháng') },
    step(-1, 'left', 'month-prev'), open, step(1, 'right', 'month-next'));
}

/* ---------- Tiến độ ngân sách ---------- */
export function budgetState(spent, limit) {
  const r = spent / limit;
  if (r > 1) return { key: 'over', label: t('Đã vượt') };
  if (r === 1) return { key: 'near', label: t('Đã chạm hạn mức') };
  if (r >= 0.8) return { key: 'near', label: t('Sắp chạm hạn mức') };
  return { key: 'ok', label: t('Trong hạn mức') };
}
/** `mark`: phần tháng đã qua (0..1), vẽ thành vạch để biết đang tiêu nhanh hay chậm hơn ngày. */
export function progress(name, spent, limit, mark = null) {
  const st = budgetState(spent, limit);
  const p = Math.round((spent / limit) * 100);
  return h('div', {
    class: `bar ${st.key}`, role: 'progressbar', 'aria-label': t('Ngân sách {name}', { name }),
    'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.min(p, 100)), 'aria-valuetext': `${p}%, ${st.label}`,
  }, h('span', { style: { width: `${Math.min(100, (spent / limit) * 100)}%` } }),
  mark !== null && h('i', { style: { left: `${mark * 100}%` } }));
}

/** Phần tháng đã qua tính tới hết hôm nay; null nếu không phải tháng này. */
export function monthPassed(month, today) {
  if (month !== today.slice(0, 7)) return null;
  const [y, m] = month.split('-').map(Number);
  return Number(today.slice(8)) / new Date(y, m, 0).getDate();
}

/** Tải blob về máy. */
export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
