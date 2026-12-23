// Màn hình chào: hiện khi sổ chưa có khoản nào. Ô nhập ở đây dùng được ngay, cùng bộ phân tích với ô nhập nhanh.
import { api } from '../api.js';
import { h, icon } from '../dom.js';
import { savedToast } from '../feedback.js';
import { MAX_AMOUNT, addMonths, dayName, dayLabel, money, thisMonth, today } from '../format.js';
import { t } from '../i18n.js';
import { insights } from '../insights.js';
import { applySettings, localizeDefaults } from '../prefs.js';
import { amountProblem, examples, guessFor, quickLine } from '../quick.js';
import { createSample, openSample } from '../samplebook.js';
import { CURRENCIES, settings } from '../settings.js';
import { addEntry, changed } from '../store.js';
import { busy, button, errorText, toast } from '../ui.js';
import { restorePicker } from './data.js';
import { calendar, card, insightLine, monthLedger } from './parts.js';

/* ---------- Ô ghi khoản đầu tiên ---------- */
function firstEntry() {
  const { hint, list } = examples();
  const err = h('p', { class: 'field-error', id: 'first-err', role: 'alert', hidden: true });
  const row = h('p', { class: 'first-preview', role: 'status' });
  const line = quickLine({ id: 'first', placeholder: hint, onchange: () => { err.hidden = true; line.input.removeAttribute('aria-invalid'); paint(); }, onsubmit: () => submit() });
  line.input.setAttribute('aria-describedby', 'first-err');
  let sending = false;

  function read() {
    const p = line.read();
    const c = guessFor(p.note, [], p.type).category;
    return { p, c, body: { date: p.date || today(), type: c?.type || p.type || 'expense', amount: p.amount, category_id: c?.id ?? null, note: p.note } };
  }
  function paint() {
    const { p, c, body } = read();
    if (!line.input.value.trim()) { row.replaceChildren(h('span', { class: 'muted' }, t('Hoặc bấm thử một mẫu:'))); return; }
    const day = body.date === today() ? dayName(body.date).toLowerCase() : dayLabel(body.date);
    row.replaceChildren(h('span', { 'aria-hidden': 'true' }, c?.icon ?? '📦'), h('span', { class: 'grow' }, `${c?.name ?? t('Khác')}, ${day}`),
      h('b', { class: `figure ${body.type}` }, p.amount && !p.unsure ? (body.type === 'income' ? '+' : '') + money(p.amount) : ''));
  }
  async function submit() {
    if (sending) return;
    const { p, body } = read();
    if (p.unsure) { line.hold(); return; }
    if (p.problem || body.amount > MAX_AMOUNT) {
      err.textContent = amountProblem(p.problem ? p : { problem: 'max' });
      err.hidden = false;
      line.input.setAttribute('aria-invalid', 'true');
      line.input.focus();
      return;
    }
    sending = true;
    try {
      const tx = await busy(save, t('Đang lưu…'), () => addEntry(body));
      changed();
      savedToast(tx);
      // Xong thì giữ `sending`: màn hình này sắp được thay, Enter lần nữa trong lúc đó không được ghi thêm khoản.
    } catch (e) {
      sending = false;
      if (e.name !== 'ApiError') console.error(e);
      err.textContent = errorText(e);
      err.hidden = false;
    }
  }
  const save = h('button', { type: 'submit', class: 'btn primary' }, t('Ghi'));
  const chips = h('div', { class: 'chips' }, list.map((text) => button(text, () => {
    line.input.value = text;
    line.input.dispatchEvent(new Event('input'));
    // Trên điện thoại không gọi bàn phím lên: nút Ghi phải còn thấy được để bấm tiếp.
    save.focus({ preventScroll: true });
  }, 'chip')));
  paint();
  return { input: line.input, el: h('form', { class: 'first-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('div', { class: 'quick-row' }, h('label', { for: 'first', class: 'sr' }, t('Khoản đầu tiên')), line.input, save),
    line.ask, err, row, chips, settings.lang === 'en' && currencyRow()) };
}

/** Bản tiếng Anh vẫn mặc định VND, nên phải cho đổi ngay ở đây. */
function currencyRow() {
  const names = new Intl.DisplayNames([settings.lang], { type: 'currency' });
  const el = h('select', { id: 'first-currency', class: 'inline' }, CURRENCIES.map((c) => h('option', { value: c }, `${c}, ${names.of(c)}`)));
  el.value = settings.currency;
  el.addEventListener('change', () => applySettings({ currency: el.value }));
  return h('p', { class: 'currency-row' }, h('label', { for: 'first-currency' }, t('Tiền tệ:')), el);
}

/* ---------- Ba lời hứa: chỉ nói điều người dùng tự kiểm chứng được ---------- */
function promises(signal) {
  const place = h('span', {});
  const say = () => {
    place.textContent = navigator.serviceWorker?.controller ? t('Tắt mạng rồi thử, sổ vẫn chạy.') : t('Không gửi đi đâu cả.');
  };
  say();
  // Chỉ mời "tắt mạng rồi thử" khi bản offline đã sẵn sàng.
  navigator.serviceWorker?.addEventListener('controllerchange', say, { signal });
  const server = api.mode === 'server';
  const item = (name, title, text) => h('li', {}, icon(name), h('p', {}, h('b', {}, title), ' ', text));
  return h('ul', { class: 'promises' },
    item('ok', t('Miễn phí, không quảng cáo.'), h('span', {}, t('Mã nguồn mở, ai cũng xem được.'))),
    item('user', t('Không cần tài khoản.'), h('span', {}, t('Không hỏi email, không nối ngân hàng.'))),
    item('phone', server ? t('Sổ nằm trong file trên máy chạy Sổ Chi Tiêu.') : t('Sổ nằm trong máy bạn.'), !server && place));
}

/* ---------- Bản Tổng quan thu nhỏ (máy tính) ---------- */
/** Dựng bằng đúng các khối của Tổng quan từ sổ mẫu. Đầu tháng thì lấy tháng trước cho đủ nét. */
async function preview() {
  const book = await createSample();
  const now = today();
  const month = Number(now.slice(8)) < 8 ? addMonths(thisMonth(), -1) : thisMonth();
  const [cats, sum, prev, budgets] = await Promise.all([book.categories(), book.summary(month), book.summary(addMonths(month, -1)), book.budgets(month)]);
  const say = insights({ today: now, cur: sum, prev, budgets, categories: cats })[0];
  return h('div', { class: 'peek', inert: true, 'aria-hidden': 'true' }, monthLedger(sum, prev), say && insightLine(say), card('c-days', t('Mỗi ô một ngày'), null, calendar(sum)));
}

export async function welcome(signal) {
  await localizeDefaults();
  const first = firstEntry();
  const look = button(t('Xem thử một sổ đã ghi 4 tháng'), () => busy(look, t('Đang mở…'), openSample).catch((e) => toast(e.message, 'bad')), 'wide');
  const side = h('div', { class: 'peek-slot' });
  const wide = matchMedia('(min-width: 64rem)');
  const fill = () => { if (wide.matches && !side.firstChild) preview().then((el) => { if (!signal.aborted) side.replaceChildren(el); }, console.error); };
  fill();
  wide.addEventListener('change', fill, { signal });
  const node = h('div', { class: 'welcome', 'data-screen': 'welcome' },
    h('div', { class: 'welcome-main' },
      h('section', { class: 'paper hello' },
        h('h1', { tabindex: '-1' }, t('Ghi một dòng, biết tiền đi đâu.')),
        h('p', { class: 'sub' }, t('Gõ như nhắn tin. Sổ tự hiểu số tiền và danh mục.')), first.el),
      h('div', { class: 'welcome-more' }, look, promises(signal),
        h('div', { class: 'actions center' }, restorePicker(t('Tôi có file sao lưu'), 'quiet'), h('a', { class: 'btn quiet', href: '#/nhap-sao-ke' }, t('Tôi có sao kê ngân hàng')), h('a', { class: 'btn quiet', href: '#/cai-dat' }, t('Cài đặt'))))),
    side);
  // Điện thoại: không gọi bàn phím lên vì nó che hết lời chào.
  node.onshow = () => { if (matchMedia('(hover: hover) and (pointer: fine)').matches) first.input.focus({ preventScroll: true }); };
  return node;
}
