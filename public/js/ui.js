import { h, icon } from './dom.js';
import { MAX_AMOUNT, addMonths, calcMoney, canon, isMonth, isSum, money, monthName, monthOption, num, parseMoney, spell, symbol, thisMonth } from './format.js';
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
export function toast(message, kind = 'ok', action) {
  const box = document.getElementById('toasts');
  const el = h('div', { class: `toast ${kind}` }, icon(kind === 'ok' ? 'ok' : 'warn'), h('span', {}, message), action,
    iconButton('close', t('Đóng thông báo'), () => el.remove()));
  box.append(el);
  while (box.children.length > 3) box.firstChild.remove();
  if (!action) setTimeout(() => el.remove(), kind === 'ok' ? 4000 : 9000);
}

/* ---------- Trạng thái ---------- */
export const emptyState = (title, text, ...actions) =>
  h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, title), text && h('p', {}, text),
    actions.some(Boolean) && h('div', { class: 'actions center' }, actions));

export const errorState = (err, retry, ...more) =>
  h('div', { class: 'empty', role: 'alert' }, h('p', { class: 'empty-title' }, t('Chưa tải được dữ liệu')),
    h('p', {}, err.message), h('div', { class: 'actions center' }, button(t('Thử lại'), retry, 'primary'), more));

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

export function openDialog({ title, body, cls = '', role }) {
  const id = uid('dlg');
  const opener = document.activeElement;
  let locked = false;
  let value;
  const dialog = h('dialog', { class: `dialog ${cls}`, 'aria-labelledby': id, role },
    h('div', { class: 'dialog-head' }, h('h2', { id }, title), iconButton('close', t('Đóng'), () => ctl.close())), body);
  const ctl = {
    dialog,
    get open() { return dialog.open; },
    /** Giữ dialog mở trong lúc đang gửi dữ liệu. */
    lock(v) { locked = v; },
    close(v) { if (!locked && dialog.open) { value = v; dialog.close(); } },
  };
  ctl.closed = new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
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
 * `onError(err)` có thể trả về nội dung thay cho câu báo lỗi. `consent`: câu phải đánh dấu trước.
 */
export function confirmDialog({ title, message, confirmLabel, busyLabel = t('Đang xoá…'), action, onError, consent }) {
  const err = errorBox();
  const check = consent ? h('input', { type: 'checkbox' }) : null;
  const cancel = button(t('Huỷ'), () => ctl.close(false));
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
      await busy(ok, busyLabel, action);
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
  }, 'danger');
  const ctl = openDialog({
    title, role: 'alertdialog', cls: 'small',
    body: h('div', { class: 'dialog-body' }, message, check && h('label', { class: 'consent' }, check, h('span', {}, consent)),
      err, h('div', { class: 'actions' }, cancel, ok)),
  });
  (check || cancel).focus();
  return ctl.closed;
}

/* ---------- Form ---------- */
export const errorBox = () => h('div', { class: 'form-error', role: 'alert', hidden: true });

export function field(label, input, { hint, control = input } = {}) {
  input.id ||= uid();
  const err = h('p', { class: 'field-error', id: `${input.id}-err`, hidden: true });
  const hintEl = hint && h('p', { class: 'hint', id: `${input.id}-hint` }, hint);
  const describe = (bad) => {
    const ids = [bad && err.id, hintEl && hintEl.id].filter(Boolean).join(' ');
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
export function moneyInput(value, props = {}) {
  const read = h('p', { class: 'money-read' });
  const input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', class: 'money', ...props });
  const sync = () => {
    const n = calcMoney(input.value);
    read.textContent = !n ? t('Gõ tắt được: 50k, 1,5tr, 35k+20k') : isSum(input.value) ? `= ${money(n)}` : spell(n);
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
    if (parsed === null && raw.includes(',')) { keep(); return; }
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
  }, 'zeros', { 'aria-label': t('Thêm ba số 0') });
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
      if (!input.value.trim()) return { error: t('Nhập số tiền.') };
      const n = calcMoney(input.value);
      if (n === null) return { error: t('Số tiền chưa đúng. Ví dụ: 50.000, 50k hoặc 1,5tr.') };
      if (n <= 0) return { error: t('Số tiền phải là số nguyên lớn hơn 0.') };
      if (n > MAX_AMOUNT) return { error: t('Số tiền tối đa là {max}.', { max: num(MAX_AMOUNT) }) };
      return { value: n };
    },
  };
}

/* ---------- Chọn tháng ---------- */
export function monthPicker(month, go) {
  const now = thisMonth();
  const [y, m] = month.split('-').map(Number);
  const ny = Number(now.slice(0, 4));
  const years = [];
  for (let i = Math.min(y, ny - 9); i <= Math.max(y, ny + 1); i++) years.push(i);
  const mSel = h('select', { id: 'pick-month', 'aria-label': t('Tháng') },
    Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1) }, monthOption(i + 1))));
  const ySel = h('select', { id: 'pick-year', 'aria-label': t('Năm') }, years.map((i) => h('option', { value: String(i) }, i)));
  mSel.value = String(m);
  ySel.value = String(y);
  const pick = () => go(`${ySel.value}-${mSel.value.padStart(2, '0')}`);
  mSel.addEventListener('change', pick);
  ySel.addEventListener('change', pick);
  const step = (n, name, id) => {
    const to = addMonths(month, n);
    return iconButton(name, t('Xem {month}', { month: monthName(to) }), () => go(to), { id, disabled: !isMonth(to) });
  };
  return h('div', { class: 'months', role: 'group', 'aria-label': t('Chọn tháng') },
    step(-1, 'left', 'month-prev'), mSel, ySel, step(1, 'right', 'month-next'),
    month !== now && button(t('Tháng này'), () => go(now), 'quiet', { id: 'month-now' }));
}

/* ---------- Tiến độ ngân sách ---------- */
export function budgetState(spent, limit) {
  const r = spent / limit;
  if (r > 1) return { key: 'over', label: t('Đã vượt') };
  if (r === 1) return { key: 'near', label: t('Đã chạm hạn mức') };
  if (r >= 0.8) return { key: 'near', label: t('Sắp chạm hạn mức') };
  return { key: 'ok', label: t('Trong hạn mức') };
}
export function progress(name, spent, limit) {
  const st = budgetState(spent, limit);
  const p = Math.round((spent / limit) * 100);
  return h('div', {
    class: `bar ${st.key}`, role: 'progressbar', 'aria-label': t('Ngân sách {name}', { name }),
    'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.min(p, 100)), 'aria-valuetext': `${p}%, ${st.label}`,
  }, h('span', { style: { width: `${Math.min(100, (spent / limit) * 100)}%` } }));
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
