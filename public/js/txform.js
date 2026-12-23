import { api } from './api.js';
import { MAX_NOTE } from './core.js';
import { h, icon } from './dom.js';
import { savedToast } from './feedback.js';
import { calcMoney, isDate, money, monthName, today } from './format.js';
import { usualOrder } from './guess.js';
import { byFrequency, lastTransfer, lastWallet, matchNotes, repeats } from './history.js';
import { t } from './i18n.js';
import { guessFor } from './quick.js';
import { FREQS, openRecurring, repeatFrom, repeatToast } from './recurform.js';
import { settings } from './settings.js';
import { activeWallets, addEntry, category, changed, ensureCategories, ensureWallets, isEntry, manyWallets, pickable, recent } from './store.js';
import { busy, button, dateField, emoji, errorBox, errorText, field, group, iconButton, moneyInput, openDialog, selectBox, showErrors, toast, uid } from './ui.js';
import { editAdjustment, walletSelect } from './walletpick.js';

const typeName = (type) => ({ income: t('Thu'), transfer: t('Chuyển khoản') }[type] ?? t('Chi'));
const SHOWN = 8; // số ô trong lưới danh mục, kể cả ô "Xem hết"

/** Các nút Chi / Thu (và Chuyển khoản) dạng radio. */
export function typeSwitch(value, onchange, types = ['expense', 'income']) {
  const name = uid('type');
  return h('div', { class: types.length > 2 ? 'segmented three' : 'segmented' }, types.map((v) =>
    h('label', { class: v }, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }),
      h('span', {}, typeName(v)))));
}

const removing = new Set(); // bấm đúp nút xoá: cú thứ hai không được báo lỗi "không còn nữa"
/** Xoá vào thùng rác rồi mời hoàn tác, nên không hỏi lại trước. Hoàn tác là khôi phục đúng bản ghi cũ, giữ nguyên mã. */
export async function removeTransaction(tx) {
  if (removing.has(tx.id)) return false;
  removing.add(tx.id);
  setTimeout(() => removing.delete(tx.id), 1000);
  try { await api.deleteTransaction(tx.id); } catch (e) { toast(errorText(e), 'bad'); return false; }
  toast(t('Đã xoá giao dịch.'), 'ok', [button(t('Hoàn tác'), async () => {
    removing.delete(tx.id);
    try { await api.restoreTransaction(tx.id); changed(); } catch (e) { toast(errorText(e), 'bad'); }
  })], 8000);
  changed();
  return true;
}

/** Mở form ghi khoản mới giống `tx` nhưng ghi cho hôm nay. */
export const duplicateTransaction = (tx) => openTxForm(null, { like: tx });

/** "Còn 833.000 ₫ trong hạn mức tháng 12", cập nhật theo danh mục, ngày và số tiền đang gõ. `tx`: khoản đang sửa, đã nằm trong số đã chi. */
function budgetLeft(tx) {
  const el = h('p', { class: 'hint cat-left', role: 'status', hidden: true });
  const months = new Map();
  let turn = 0;
  async function paint(type, id, date, amount) {
    const mine = ++turn;
    if (type !== 'expense' || !id || !isDate(date)) { el.hidden = true; return; }
    const month = date.slice(0, 7);
    if (!months.has(month)) months.set(month, api.budgets(month).catch(() => []));
    const b = (await months.get(month)).find((x) => x.category_id === id);
    if (mine !== turn) return;
    el.hidden = !b;
    if (!b) return;
    const own = tx?.type === 'expense' && tx.category_id === id && tx.date.slice(0, 7) === month ? tx.amount : 0;
    const left = b.monthly_limit - b.spent + own;
    const p = { name: category(id).name, month: monthName(month) };
    const over = (amount || 0) > left;
    el.classList.toggle('over', over);
    el.textContent = left < 0 ? t('{name} đã vượt hạn mức {month} {amount}.', { ...p, amount: money(-left) })
      : over ? t('Khoản này vượt phần còn lại của {name} trong {month}: còn {amount}.', { ...p, amount: money(left) })
        : t('{name} còn {amount} trong hạn mức {month}.', { ...p, amount: money(left) });
  }
  return { el, paint, forget: () => months.clear() };
}

let opening = false;
/** Mở form sửa (`tx`) hoặc ghi khoản mới. `type`: chọn sẵn loại. `like`: điền sẵn theo một khoản cũ. `wallet_id`: chọn sẵn ví. */
export async function openTxForm(tx = null, { type: startType, like = null, wallet_id: startWallet } = {}) {
  if (opening || !api || document.querySelector('dialog[open]')) return;
  if (tx?.type === 'adjustment') { editAdjustment(tx); return; }
  opening = true;
  let past;
  try {
    [past] = await Promise.all([recent(), ensureCategories(), ensureWallets()]);
  } catch (e) { toast(errorText(e), 'bad'); return; } finally { opening = false; }

  const from = tx || like;
  // Một ví thì không có ô nào về ví. Chuyển khoản cũ vẫn phải sửa được sau khi các ví kia đã lưu trữ.
  const many = manyWallets() || from?.type === 'transfer';
  let type = from?.type || (startType === 'transfer' && !many ? '' : startType) || 'expense';
  // Khoản nhân bản vẫn thuộc ví cũ, trừ khi ví đó đã lưu trữ.
  const usable = (id) => (tx || activeWallets().some((w) => w.id === id) ? id : null);
  let wallet_id = usable(from?.wallet_id) || startWallet || lastWallet(past, activeWallets());
  let to_wallet_id = from ? usable(from.to_wallet_id) : null;
  const chosen = { expense: null, income: null };
  if (from && isEntry(from)) chosen[from.type] = from.category_id;
  // Người dùng đã tự chọn danh mục hoặc loại thì phần đoán theo ghi chú không đè lên nữa.
  let touched = { type: !!startType, category: !!from };
  let last = null; // khoản vừa lưu
  let also = []; // khoản ghi kèm (phí chuyển), hoàn tác cùng một lượt
  let rule = null; // quy tắc định kỳ vừa tạo từ khoản này

  const amount = moneyInput(from?.amount);
  const note = h('input', { type: 'text', maxlength: MAX_NOTE, autocomplete: 'off', value: from?.note || '', placeholder: t('Ví dụ: ăn trưa với đồng nghiệp') });
  const date = dateField(tx?.date || today(), () => { fields.date.setError(''); paintLeft(); });

  /* ---------- Ví ---------- */
  const pair = { from: h('div', {}), to: h('div', {}), one: h('div', {}) };
  function pickPair() {
    if (to_wallet_id) return;
    const [a, b] = lastTransfer(past, activeWallets(), wallet_id);
    if (!startWallet && !from) wallet_id = a;
    to_wallet_id = b !== wallet_id ? b : activeWallets().find((w) => w.id !== wallet_id)?.id ?? null;
  }
  function paintWallets() {
    if (!many) return;
    const put = (box, id, label, onpick, none) => {
      const had = box.contains(document.activeElement);
      const el = walletSelect(id, onpick, { none, id: box.firstChild?.id || uid('w') });
      box.replaceChildren(el);
      if (had) el.focus();
      if (label) label.htmlFor = el.id;
    };
    put(pair.one, wallet_id, walletLabels.one, (v) => { wallet_id = v; });
    put(pair.from, wallet_id, walletLabels.from, (v) => { if (v === to_wallet_id) to_wallet_id = wallet_id; wallet_id = v; paintWallets(); walletError(''); });
    put(pair.to, to_wallet_id, walletLabels.to, (v) => { if (v === wallet_id) wallet_id = to_wallet_id; to_wallet_id = v; paintWallets(); walletError(''); }, !to_wallet_id && t('Chọn ví đến'));
  }
  const walletLabels = { one: h('label', { class: 'sr' }, t('Ví', { n: 1 })), from: h('label', {}, t('Từ ví')), to: h('label', {}, t('Đến ví')) };
  const pairErr = h('p', { class: 'field-error', role: 'alert', hidden: true });
  const walletError = (msg) => { pairErr.textContent = msg || ''; pairErr.hidden = !msg; };
  const pairEl = h('div', { class: 'field' }, h('div', { class: 'wallet-pair' }, h('div', {}, walletLabels.from, pair.from),
    iconButton('swap', t('Đổi chiều hai ví'), () => { [wallet_id, to_wallet_id] = [to_wallet_id || wallet_id, wallet_id]; paintWallets(); }), h('div', {}, walletLabels.to, pair.to)), pairErr);

  /* ---------- Phí chuyển khoản: một khoản chi riêng, vì chuyển khoản không phải là chi ---------- */
  const fee = moneyInput(null, { empty: 0 });
  const feeField = field(t('Phí chuyển'), fee.input, { control: fee.control, hint: t('Phí được ghi thành một khoản chi riêng, trừ vào ví đi.') });
  const askFee = button(t('Có phí chuyển?'), () => { feeField.el.hidden = false; askFee.hidden = true; fee.input.focus(); }, 'quiet slim');
  feeField.el.hidden = true;
  const feeEl = !tx && h('div', { class: 'fee' }, askFee, feeField.el);

  /* ---------- Lặp lại ---------- */
  const repeat = !tx && selectBox([['', t('Không lặp lại')], ...FREQS.map((f) => [f, { daily: t('Lặp lại hằng ngày'), weekly: t('Lặp lại hằng tuần'), monthly: t('Lặp lại hằng tháng'), yearly: t('Lặp lại hằng năm') }[f]])], '');

  const left = budgetLeft(tx);
  const paintLeft = () => left.paint(type, chosen[type], date.input.value, calcMoney(amount.input.value));
  /** Chuyển khoản không có danh mục; thu và chi chỉ thuộc một ví. */
  function paintType() {
    const moving = type === 'transfer';
    if (moving) pickPair();
    fields.category_id.el.hidden = moving;
    pairEl.hidden = !moving;
    if (feeEl) feeEl.hidden = !moving;
    if (oneEl) oneEl.hidden = moving;
    if (moving) { suggest.hidden = true; paintWallets(); } else fillGrid();
    paintLeft();
  }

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
        onchange: () => { chosen[type] = c.id; touched.category = true; why.textContent = ''; fields.category_id.setError(''); paintLeft(); } }),
      h('span', { class: 'cat-face' }, emoji(c), h('span', { class: 'cat-name' }, c.name), h('span', { class: 'tick' }, icon('ok'))))),
    ...(shown.length < list.length ? [button([h('span', { class: 'emoji', 'aria-hidden': 'true' }, '⋯'), t('Xem hết')], () => {
      all = true;
      fillGrid();
      grid.querySelectorAll('input')[SHOWN - 1]?.focus();
    }, 'cat-more', { 'aria-label': t('Xem hết danh mục') })] : []));
  }
  const types = typeSwitch(type, (v) => { type = v; touched.type = true; why.textContent = ''; fields.category_id.setError(''); paintType(); },
    many ? ['expense', 'income', 'transfer'] : undefined);
  function choose(next, id) {
    type = next;
    chosen[next] = id;
    types.querySelector(`input[value='${next}']`).checked = true;
    fields.category_id.setError('');
    paintType();
  }
  /** Chọn sẵn danh mục khi ghi chú cho biết chắc; không chắc thì để trống cho người dùng chọn. */
  function guess() {
    if (touched.category || type === 'transfer') return;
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
    if (many && !tx && usable(x.wallet_id)) { wallet_id = x.wallet_id; paintWallets(); }
    suggest.hidden = true;
    paintSave();
  }
  let filled = false; // số tiền hiện tại là do gợi ý điền
  note.addEventListener('input', () => {
    if (type === 'transfer') return;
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
    category_id: group([t('Danh mục', { n: 1 }), why], [grid, left.el]),
    note: field(t('Ghi chú (không bắt buộc)'), note, { control: h('div', {}, note, suggest) }),
    date: field(t('Ngày'), date.input, { control: date.control }),
  };
  fields.date.el.classList.add('bare-label');
  const oneEl = many && h('div', { class: 'grow' }, walletLabels.one, pair.one);
  if (repeat) repeat.id = uid('repeat');
  const extras = (oneEl || repeat) && h('div', { class: 'extras' }, oneEl, repeat && h('div', { class: 'grow' }, h('label', { class: 'sr', for: repeat.id }, t('Lặp lại')), repeat));
  paintWallets();
  paintType();

  /* ---------- Lưu ---------- */
  const err = errorBox();
  const status = h('p', { class: 'saved-note', role: 'status' });
  const save = h('button', { type: 'submit', class: 'btn primary save' });
  const more = !tx && button(t('Lưu và ghi tiếp'), () => submit(true), 'quiet');
  const paintSave = () => {
    if (save.getAttribute('aria-busy') === 'true') return;
    const n = calcMoney(amount.input.value);
    save.textContent = n ? t('Lưu {amount}', { amount: money(n) }) : t('Lưu');
    paintLeft();
  };
  for (const e of ['input', 'click', 'focusout']) amount.control.addEventListener(e, () => { if (e === 'input') filled = false; paintSave(); });
  paintSave();
  let sending = false;
  let idle = null; // xong lượt lưu đang chạy

  async function submit(next) {
    if (sending) return;
    status.textContent = '';
    walletError('');
    const moving = type === 'transfer';
    const a = amount.read();
    const g = moving ? {} : guessFor(note.value, past, type);
    const id = moving ? null : chosen[type] || (g.sure ? g.category.id : null);
    const cost = moving && !tx ? fee.read() : { value: 0 };
    const errors = {};
    if (a.error) errors.amount = a.error;
    if (!moving && !id && ordered[type].length) errors.category_id = t('Chọn một danh mục.');
    if (!isDate(date.input.value)) errors.date = t('Chọn ngày hợp lệ.');
    feeField.setError(cost.error);
    const ok = showErrors(fields, err, errors);
    if (moving && !to_wallet_id) { walletError(t('Chọn ví đến.')); if (ok) pair.to.firstChild.focus(); return; }
    if (cost.error) { if (ok) fee.input.focus(); return; }
    if (!ok) return;
    // Một ví thì không gửi ví: sổ tự dùng ví mặc định, hoặc giữ ví của khoản đang sửa.
    const body = { date: date.input.value, type, amount: a.value, category_id: id, note: note.value.trim(), wallet_id: many ? wallet_id : undefined, to_wallet_id: moving ? to_wallet_id : undefined };
    const freq = repeat && repeat.value;
    sending = true;
    let free;
    idle = new Promise((ok) => { free = ok; });
    ctl.lock(true);
    try {
      const done = await busy(next ? more : save, t('Đang lưu…'), () => (tx ? api.updateTransaction(tx.id, body) : addEntry(body)));
      ctl.lock(false);
      last = done;
      also = [];
      rule = null;
      if (cost.value) await saveFee(done, cost.value);
      if (freq) try { rule = await repeatFrom(done, freq); } catch (e) { toast(`${t('Khoản đã ghi, nhưng chưa tạo được lịch lặp lại.')} ${errorText(e)}`, 'bad'); }
      if (next && ctl.open) {
        status.textContent = moving ? t('Đã chuyển {amount}.', { amount: money(done.amount) }) : t('Đã ghi {amount}, {category}.', { amount: money(done.amount), category: category(done.category_id).name });
        if (rule) repeatToast(rule);
        fee.set(null);
        if (repeat) repeat.value = '';
        left.forget();
        past = [done, ...past];
        touched = { type: touched.type };
        filled = false;
        amount.set(null);
        note.value = why.textContent = '';
        suggest.hidden = true;
        chosen.expense = chosen.income = null;
        paintType();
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
      free();
    }
  }

  /** Khoản chuyển đã lưu rồi, nên lỗi ở phí không được làm người dùng tưởng cả hai đều hỏng. */
  async function saveFee(done, value) {
    const text = t('Phí chuyển khoản');
    const g = guessFor(text, past, 'expense');
    try { also = [await addEntry({ date: done.date, type: 'expense', amount: value, category_id: g.category?.id, note: text, wallet_id: done.wallet_id })]; } catch (e) {
      toast(`${t('Đã ghi khoản chuyển, nhưng chưa ghi được phí.')} ${errorText(e)}`, 'bad');
    }
  }
  const leave = (fn) => async () => { ctl.close(); await ctl.closed; fn(); };
  const form = h('form', { class: 'dialog-body', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(false); } },
    again, fields.amount.el, fields.type.el, fields.category_id.el, many && pairEl, many && feeEl, fields.note.el, fields.date.el, extras,
    tx && h('div', { class: 'actions start' },
      button([icon('copy'), t('Nhân bản')], leave(() => duplicateTransaction(tx)), 'quiet'),
      tx.recurring_id ? h('a', { class: 'btn quiet', href: '#/dinh-ky' }, icon('repeat'), t('Khoản định kỳ'))
        : button([icon('repeat'), t('Lặp lại')], leave(() => openRecurring(null, { like: tx })), 'quiet'),
      button([icon('trash'), t('Xoá')], async () => { if (await removeTransaction(tx)) ctl.close(); }, 'quiet danger-text')),
    err, status, h('div', { class: 'actions sticky' }, more, save));
  const ctl = openDialog({ title: tx ? (type === 'transfer' ? t('Sửa chuyển khoản') : t('Sửa giao dịch')) : t('Ghi khoản mới'), body: form, cls: 'entry' });
  amount.input.focus();
  amount.input.select();
  // Form để qua đêm: ngày điền sẵn là "hôm nay" thì phải theo ngày mới.
  const opened = today();
  const newDay = () => date.set(!tx && date.input.value === opened ? today() : date.input.value);
  addEventListener('day-changed', newDay);
  const closed = await ctl.closed;
  removeEventListener('day-changed', newDay);
  // Rời màn hình trong lúc đang lưu thì form đóng trước khi lưu xong.
  const finished = closed || sending;
  await idle;
  if (!last) return;
  changed();
  if (tx) toast(t('Đã lưu thay đổi.')); else if (finished) savedToast(last, { also, rule });
}
