// Quy tắc định kỳ: câu chữ mô tả lịch, form thêm/sửa, tạm dừng và bật lại.
// Không việc nào ở đây được lặng lẽ sinh khoản lùi ngày: kỳ đã qua chỉ được ghi khi người dùng đánh dấu "ghi bù".
import { api } from './api.js';
import { MAX_NOTE } from './core.js';
import { h, icon } from './dom.js';
import { MAX_DATE, dateText, isDate, num, shiftDate, shortDate, today, weekdayName } from './format.js';
import { usualOrder } from './guess.js';
import { lastTransfer, lastWallet } from './history.js';
import { t } from './i18n.js';
import { skipBefore, ungeneratedDates } from './schedule.js';
import { activeWallets, categoriesOf, changed, ensureCategories, ensureWallets, manyWallets, pickable, recent, runDue } from './store.js';
import { typeSwitch } from './txform.js';
import { button, confirmDialog, dateField, errorText, field, formDialog, group, moneyInput, selectBox, toast, uid } from './ui.js';
import { walletSelect } from './walletpick.js';

export const FREQS = ['daily', 'weekly', 'monthly', 'yearly'];
const unitNames = () => ({ daily: t('ngày'), weekly: t('tuần'), monthly: t('tháng'), yearly: t('năm') });

/** "Mỗi tháng, ngày 2", "2 tuần một lần, thứ Ba". */
export function scheduleText({ freq, interval: n, start_date: d }) {
  const day = Number(d.slice(8));
  if (freq === 'daily') return n === 1 ? t('Mỗi ngày') : t('{n} ngày một lần', { n });
  if (freq === 'weekly') return n === 1 ? t('Mỗi tuần, {day}', { day: weekdayName(d) }) : t('{n} tuần một lần, {day}', { n, day: weekdayName(d) });
  if (freq === 'monthly') return n === 1 ? t('Mỗi tháng, ngày {day}', { day }) : t('{n} tháng một lần, ngày {day}', { n, day });
  const date = shortDate(`${today().slice(0, 4)}-${d.slice(5)}`);
  return n === 1 ? t('Mỗi năm, {date}', { date }) : t('{n} năm một lần, {date}', { n, date });
}
const near = (d) => (d === today() ? t('hôm nay') : shortDate(d));
export const nextText = (d) => t('Kỳ tới: {date}', { date: near(d) });

/* ---------- Gửi thay đổi ---------- */
const WRITABLE = ['type', 'amount', 'category_id', 'wallet_id', 'to_wallet_id', 'note', 'freq', 'interval', 'start_date', 'end_date', 'max_count', 'mode', 'active'];
const bodyOf = (rule) => Object.fromEntries(WRITABLE.map((k) => [k, rule[k]]));
const later = (a, b) => (a > b ? a : b);

/** POST không nhận resume_from, nên quy tắc mới cần bỏ qua kỳ cũ thì tạo ở trạng thái tạm dừng rồi bật. */
async function create(body, resume) {
  if (!resume) return api.createRecurring(body);
  const made = await api.createRecurring({ ...body, active: false });
  try { return await api.updateRecurring(made.id, { ...body, active: true, resume_from: resume }); } catch (e) {
    await api.deleteRecurring(made.id).catch(() => {});
    throw e;
  }
}
const update = (rule, body, resume) => api.updateRecurring(rule.id, resume ? { ...body, resume_from: resume } : body);
const SCHEDULE = ['freq', 'interval', 'start_date', 'end_date', 'max_count'];
/** Sinh ngay kỳ đến hạn hôm nay. Quy tắc đã lưu rồi nên lỗi ở đây chỉ báo, không coi là lưu hỏng. */
const generate = () => runDue({ force: true }).catch((e) => toast(errorText(e), 'bad'));

/** Lặp lại khoản vừa ghi: lịch tính từ ngày của khoản đó, chính nó không bị ghi thêm lần nữa. */
export async function repeatFrom(tx, freq) {
  const { type, amount, category_id, wallet_id, to_wallet_id, note } = tx;
  const rule = await create({ type, amount, category_id, wallet_id, to_wallet_id, note, freq, interval: 1, start_date: tx.date, mode: 'confirm' }, later(today(), shiftDate(tx.date, 1)));
  await generate();
  return rule;
}
export const repeatToast = (rule) => toast(`${scheduleText(rule)}. ${rule.next_date ? nextText(rule.next_date) : ''}`.trim());

/* ---------- Tạm dừng, bật lại, xoá ---------- */
const missedDates = (rule) => ungeneratedDates(rule, { to: shiftDate(today(), -1), limit: 1001 });
const missedText = (n) => (n > 1000 ? t('hơn 1.000') : num(n));

export async function pauseRule(rule) {
  try {
    await api.updateRecurring(rule.id, { ...bodyOf(rule), active: false });
    toast(t('Đã tạm dừng. Không khoản nào được ghi cho tới khi bật lại.'));
    changed();
    return true;
  } catch (e) { toast(errorText(e), 'bad'); return false; }
}
export async function resumeRule(rule) {
  const missed = missedDates(rule).length;
  let fill = false;
  const go = async () => update(rule, { ...bodyOf(rule), active: true }, fill ? undefined : today());
  let done;
  if (missed) {
    const name = uid('resume');
    const option = (v, label, hint) => h('label', { class: 'choice' }, h('input', { type: 'radio', name, checked: fill === v, onchange: () => { fill = v; } }), h('span', {}, label, h('span', { class: 'hint block' }, hint)));
    const fields = { resume_from: group(t('Trong lúc tạm dừng đã qua {count} kỳ.', { count: missedText(missed), n: missed }), h('div', { class: 'choices' },
      option(false, t('Tiếp tục từ hôm nay'), t('Bỏ qua các kỳ đã lỡ.')), option(true, t('Ghi bù các kỳ đã lỡ'), t('Mỗi kỳ được ghi đúng ngày của nó.')))) };
    done = await formDialog({ title: t('Bật lại khoản định kỳ'), fields, saveLabel: t('Bật lại'), submit: go });
  } else {
    try { done = await go(); } catch (e) { toast(errorText(e), 'bad'); }
  }
  if (!done) return;
  await generate();
  toast(done.next_date ? `${t('Đã bật lại.')} ${nextText(done.next_date)}` : t('Đã bật lại.'));
  changed();
}
export async function removeRule(rule, pending) {
  const done = await confirmDialog({
    title: t('Xoá khoản định kỳ?'),
    message: [h('p', {}, t('Các khoản đã ghi được giữ nguyên.')), pending > 0 && h('p', {}, t('{n} khoản đang chờ xác nhận của nó sẽ bị bỏ.', { n: pending }))],
    confirmLabel: t('Xoá'), action: () => api.deleteRecurring(rule.id),
  });
  if (done) { toast(t('Đã xoá khoản định kỳ.')); changed(); }
  return done;
}

/* ---------- Form ---------- */
/** `like`: tạo từ một giao dịch đã ghi. */
export async function openRecurring(rule = null, { like = null, pending = 0 } = {}) {
  if (!api || document.querySelector('dialog[open]')) return;
  let past;
  try { [past] = await Promise.all([recent(), ensureCategories(), ensureWallets()]); } catch (e) { toast(errorText(e), 'bad'); return; }
  if (document.querySelector('dialog[open]')) return; // bấm hai lần trong lúc chờ tải
  const from = rule || like;
  const many = manyWallets() || from?.type === 'transfer';
  const v = {
    type: from?.type || 'expense', category_id: from?.category_id ?? null, wallet_id: from?.wallet_id ?? lastWallet(past, activeWallets()), to_wallet_id: from?.to_wallet_id ?? null,
    freq: rule?.freq || 'monthly', end: rule?.end_date ? 'date' : rule?.max_count ? 'count' : 'never', mode: rule?.mode || 'confirm',
  };
  const locked = rule?.generated_count > 0;

  const amount = moneyInput(from?.amount);
  const note = h('input', { type: 'text', maxlength: MAX_NOTE, autocomplete: 'off', value: from?.note || '', placeholder: t('Ví dụ: tiền thuê nhà') });
  const cat = h('div', {});
  const purse = h('div', {});
  const purseTo = h('div', {});
  const every = h('input', { type: 'text', inputmode: 'numeric', maxlength: 3, class: 'short', value: String(rule?.interval ?? 1), autocomplete: 'off' });
  const unit = selectBox(FREQS.map((f) => [f, unitNames()[f]]), v.freq, (x) => { v.freq = x; paint(); }, { 'aria-label': t('Đơn vị chu kỳ') });
  const start = dateField(rule?.start_date || like?.date || today(), () => { fields.start_date.setError(''); paint(); }, { quick: false, disabled: locked });
  const ending = selectBox([['never', t('Không kết thúc')], ['date', t('Đến một ngày')], ['count', t('Sau một số kỳ')]], v.end, (x) => { v.end = x; paint(); });
  const until = dateField(rule?.end_date || shiftDate(today(), 365), () => { fields.end_date.setError(''); paint(); }, { quick: false });
  const count = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, class: 'short', value: String(rule?.max_count || 12), autocomplete: 'off' });
  for (const el of [every, count]) el.addEventListener('input', () => paint());
  const modeName = uid('mode');
  const mode = h('div', { class: 'choices' }, [['confirm', t('Hỏi trước khi ghi'), t('Tới hạn thì hiện trên Tổng quan để bạn xác nhận hoặc sửa số tiền.')], ['auto', t('Tự ghi'), t('Hợp với khoản cố định, không bao giờ đổi số tiền.')]]
    .map(([key, label, hint]) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: modeName, checked: v.mode === key, onchange: () => { v.mode = key; } }), h('span', {}, label, h('span', { class: 'hint block' }, hint)))));
  const fill = h('input', { type: 'checkbox', onchange: () => paint() });
  const fillText = h('span', {});
  const fillEl = h('label', { class: 'consent plain' }, fill, fillText);
  const plan = h('p', { class: 'plan', role: 'status' });

  const fields = {
    type: group(t('Loại'), typeSwitch(v.type, (x) => { v.type = x; v.category_id = null; paintLinks(); }, many ? ['expense', 'income', 'transfer'] : undefined), 'bare'),
    amount: field(t('Số tiền'), amount.input, { control: amount.control }),
    category_id: group(t('Danh mục', { n: 1 }), cat),
    wallet_id: group(t('Ví', { n: 1 }), purse),
    to_wallet_id: group(t('Đến ví'), purseTo),
    note: field(t('Ghi chú (không bắt buộc)'), note),
    interval: field(t('Lặp lại mỗi'), every, { control: h('div', { class: 'every' }, every, unit) }),
    start_date: field(t('Bắt đầu từ ngày'), start.input, { control: start.control, hint: locked ? t('Đã có kỳ được ghi nên không đổi được ngày bắt đầu.') : like ? t('Khoản ngày này đã ghi rồi, lịch tính tiếp từ đó.') : undefined }),
    end: field(t('Kết thúc'), ending),
    end_date: field(t('Ngày cuối'), until.input, { control: until.control }),
    max_count: field(t('Tổng số kỳ'), count, { hint: rule?.generated_count ? t('Đã ghi {n} kỳ.', { n: rule.generated_count }) : t('Trả góp 12 tháng thì nhập 12.') }),
    mode: group(t('Khi tới hạn'), mode),
  };
  function paintLinks() {
    const moving = v.type === 'transfer';
    fields.category_id.el.hidden = moving;
    fields.to_wallet_id.el.hidden = !moving;
    fields.wallet_id.el.hidden = !many;
    fields.wallet_id.el.querySelector('legend').textContent = moving ? t('Từ ví') : t('Ví', { n: 1 });
    if (many) {
      if (moving && !v.to_wallet_id) v.to_wallet_id = lastTransfer(past, activeWallets(), v.wallet_id).concat(activeWallets().map((w) => w.id)).find((id) => id && id !== v.wallet_id) ?? null;
      purse.replaceChildren(walletSelect(v.wallet_id, (x) => { v.wallet_id = x; }, { 'aria-label': moving ? t('Từ ví') : t('Ví', { n: 1 }) }));
      if (moving) purseTo.replaceChildren(walletSelect(v.to_wallet_id, (x) => { v.to_wallet_id = x; }, { 'aria-label': t('Đến ví'), none: !v.to_wallet_id && t('Chọn ví đến') }));
    }
    if (moving) return;
    const list = usualOrder(pickable(v.type));
    const mine = v.category_id && !list.some((c) => c.id === v.category_id) && categoriesOf(v.type).find((c) => c.id === v.category_id);
    if (mine) list.push(mine);
    cat.replaceChildren(selectBox([['', t('Chọn danh mục')], ...list.map((c) => [c.id, `${c.icon} ${c.name}`])], v.category_id ?? '',
      (x) => { v.category_id = Number(x) || null; fields.category_id.setError(''); }, { 'aria-label': t('Danh mục', { n: 1 }) }));
  }

  const int = (el) => (/^\d+$/.test(el.value.trim()) ? Number(el.value) : NaN);
  /** Quy tắc như form đang mô tả, đủ để tính lịch; null khi form chưa hợp lệ. */
  function draft() {
    const d = { start_date: start.input.value, freq: v.freq, interval: int(every), end_date: v.end === 'date' ? until.input.value : null, max_count: v.end === 'count' ? int(count) : null };
    if (!isDate(d.start_date) || !(d.interval >= 1 && d.interval <= 365) || (d.end_date !== null && !isDate(d.end_date)) || (d.max_count !== null && !(d.max_count >= 1 && d.max_count <= 1000))) return null;
    // Đổi ngày bắt đầu thì lớp dữ liệu quên các kỳ đã bỏ qua và tính lại từ đầu.
    const last = rule ? (d.start_date === rule.start_date ? rule.last_generated : null) : like && d.start_date === like.date ? like.date : null;
    return { ...d, last_generated: last, generated_count: rule?.generated_count ?? 0 };
  }
  const running = rule?.active ?? true;
  function paint() {
    fields.end_date.el.hidden = v.end !== 'date';
    fields.max_count.el.hidden = v.end !== 'count';
    const d = draft();
    const missed = d && running ? missedDates(d).length : 0;
    fillEl.hidden = !missed;
    fillText.textContent = t('Ghi bù cả {count} kỳ trước hôm nay', { count: missedText(missed), n: missed });
    if (!d) { plan.textContent = ''; return; }
    const seen = fill.checked && missed ? d : { ...d, last_generated: skipBefore(d, today()) };
    const dates = ungeneratedDates(seen, { to: MAX_DATE, limit: 4 });
    plan.textContent = !dates.length ? t('Lịch này không còn kỳ nào.')
      : `${scheduleText(d)}. ${t('Các kỳ tới: {dates}', { dates: dates.slice(0, 3).map(near).join(', ') + (dates.length > 3 ? '…' : '.') })}`;
  }
  paintLinks();
  paint();

  const saved = await formDialog({
    title: rule ? t('Sửa khoản định kỳ') : t('Thêm khoản định kỳ'), cls: 'entry', fields, saveLabel: t('Lưu'), focus: amount.input,
    body: [...Object.values(fields).map((f) => f.el), fillEl, plan],
    more: (dialog) => rule && h('div', { class: 'actions start' },
      rule.active ? rule.next_date && button(t('Tạm dừng'), async () => { if (await pauseRule(rule)) dialog().close(); }, 'quiet')
        : button(t('Bật lại'), async () => { dialog().close(); await dialog().closed; resumeRule(rule); }, 'quiet'),
      button([icon('trash'), t('Xoá')], async () => { if (await removeRule(rule, pending)) dialog().close(); }, 'quiet danger-text')),
    submit: async () => {
      const a = amount.read();
      const d = draft();
      const errors = {};
      if (a.error) errors.amount = a.error;
      if (v.type !== 'transfer' && !v.category_id) errors.category_id = t('Chọn một danh mục.');
      if (v.type === 'transfer' && !v.to_wallet_id) errors.to_wallet_id = t('Chọn ví đến.');
      if (!(int(every) >= 1 && int(every) <= 365)) errors.interval = t('Khoảng cách phải là số nguyên từ 1 đến 365.');
      if (v.end === 'count' && !(int(count) >= 1 && int(count) <= 1000)) errors.max_count = t('Số kỳ phải là số nguyên từ 1 đến 1000.');
      const missed = d && running ? missedDates(d).length : 0;
      const skip = missed > 0 && !fill.checked;
      if (d && !rule && !ungeneratedDates(skip ? { ...d, last_generated: skipBefore(d, today()) } : d, { to: MAX_DATE, limit: 1 }).length) errors[v.end === 'date' ? 'end_date' : 'max_count'] = t('Lịch này không còn kỳ nào.');
      if (Object.keys(errors).length) return { errors };
      const moving = v.type === 'transfer';
      const body = {
        type: v.type, amount: a.value, category_id: moving ? null : v.category_id, wallet_id: many ? v.wallet_id : undefined, to_wallet_id: moving ? v.to_wallet_id : null, note: note.value.trim(),
        freq: v.freq, interval: int(every), start_date: start.input.value, end_date: v.end === 'date' ? until.input.value : null, max_count: v.end === 'count' ? int(count) : null, mode: v.mode, active: running,
      };
      // Khoản mẫu (`like`) đã nằm trong sổ nên kỳ đầu tiên của lịch luôn được bỏ qua.
      const anchored = !rule && like && body.start_date === like.date;
      const resume = anchored ? (fill.checked ? shiftDate(like.date, 1) : later(today(), shiftDate(like.date, 1))) : skip ? today() : undefined;
      if (!rule) return create(body, resume);
      // Đổi lịch của quy tắc đang chạy luôn tính tiếp từ hôm nay, trừ khi người dùng chọn ghi bù.
      const moved = running && !(missed && fill.checked) && SCHEDULE.some((k) => body[k] !== rule[k]);
      return update(rule, body, moved ? today() : resume);
    },
  });
  if (!saved) return;
  await generate();
  toast(`${rule ? t('Đã lưu khoản định kỳ.') : t('Đã thêm khoản định kỳ.')} ${!saved.active ? t('Đang tạm dừng.') : saved.next_date ? nextText(saved.next_date) : ''}`.trim());
  changed();
}

/** "Kỳ 3/12" của một khoản do quy tắc sinh ra; null khi không biết chắc (có kỳ từng bị bỏ qua) hoặc quy tắc không giới hạn số kỳ. */
export function turnText(rule, date) {
  if (!rule?.max_count || !date) return null;
  if (date === rule.last_generated && rule.generated_count) return t('kỳ {at}/{n}', { at: rule.generated_count, n: rule.max_count });
  const upTo = (d) => ungeneratedDates({ ...rule, last_generated: null, generated_count: 0, max_count: null, end_date: null }, { to: d, limit: 1001 }).length;
  if (!rule.last_generated || upTo(rule.last_generated) !== rule.generated_count) return null;
  return t('kỳ {at}/{n}', { at: upTo(date), n: rule.max_count });
}
/** Lịch dừng khi nào, viết cho dòng phụ. */
export const endText = (rule) => (rule.max_count ? t('đã ghi {at}/{n} kỳ', { at: rule.generated_count, n: rule.max_count }) : rule.end_date ? t('đến {date}', { date: dateText(rule.end_date) }) : '');
