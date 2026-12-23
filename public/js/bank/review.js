// Màn hình xem trước: ứng dụng hiểu file thế nào, chỗ nào cần xem lại, và từng dòng sẽ ghi gì. Chưa có gì vào sổ cho tới khi bấm Nhập.
import { h, icon } from '../dom.js';
import { dateText, dayLabel, isDate, money, num } from '../format.js';
import { fold } from '../text.js';
import { t } from '../i18n.js';
import { category, wallet } from '../store.js';
import { typeSwitch } from '../txform.js';
import { button, iconButton } from '../ui.js';
import { ledgerPage } from '../views/parts.js';
import { pickChoice } from './picker.js';
import { openGroups, totals } from './rows.js';
import { bankName, isProblem, lockOf, messageReason, reasonText, verdict, warningText } from './texts.js';

const PAGE = 100; // phân trang thay vì ảo hoá: mọi dòng của trang đều có thật trong DOM, nên Tab, tìm trong trang và trình đọc màn hình chạy bình thường
const GROUPS = 5;
const SKIPS = 50;

/** Dòng đã bị bỏ, gom ở cuối; dòng có vấn đề mở sẵn vì đó là giao dịch có thể bị thiếu. */
function skippedList(result) {
  const problems = result.skipped.filter((x) => isProblem(x.reason));
  const rest = result.skipped.filter((x) => !isProblem(x.reason));
  const block = (list, title, open) => {
    if (!list.length) return null;
    let shown = 0;
    const body = h('tbody', {});
    const more = button('', () => { grow(); }, 'quiet');
    const grow = () => {
      body.append(...list.slice(shown, shown + SKIPS).map((x) => h('tr', {}, h('th', { scope: 'row' }, x.row), h('td', {}, reasonText(x.reason)), h('td', { class: 'raw' }, x.cells.filter(Boolean).join(' | ').slice(0, 300)))));
      shown = Math.min(list.length, shown + SKIPS);
      more.hidden = shown >= list.length;
      more.textContent = t('Xem thêm {n} dòng', { n: num(Math.min(SKIPS, list.length - shown)) });
    };
    grow();
    return h('details', { class: 'bank-skipped', open }, h('summary', {}, title),
      h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': title }, h('table', { class: 'left' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('Dòng')), h('th', { scope: 'col' }, t('Lý do')), h('th', { scope: 'col' }, t('Nội dung trong file')))), body)), more);
  };
  const hidden = result.skippedCount - result.skipped.length;
  return [block(problems, t('{count} dòng giống giao dịch nhưng không đọc được', { count: num(problems.length), n: problems.length }), true),
    block(rest, t('{count} dòng khác đã bỏ qua', { count: num(rest.length), n: rest.length }), false),
    hidden > 0 && h('p', { class: 'hint' }, t('Còn {count} dòng bỏ qua nữa không liệt kê ở đây.', { count: num(hidden) }))];
}

/**
 * @param s  phiên nhập: { source, file, result, messages, rejected, rows, walletId, ui, consent, problem, bookKnown }
 * @param on { save, remap, readSheet, flipDates, changeWallet, editMessage, cancel }
 */
export function review(s, on) {
  const { result, rows, ui } = s;
  const isText = s.source === 'text';
  const lock = result && lockOf(result.warnings);
  // Tiền nước ngoài thì chỉ hiện con số, không gắn ký hiệu ₫ vào.
  const foreign = lock?.code === 'FOREIGN_CURRENCY';
  const cash = (n) => (foreign ? `${n < 0 ? '−' : ''}${num(Math.abs(n))}` : money(n));
  const mustConfirm = isText || result.status === 'review';
  const others = s.wallets.filter((w) => w.id !== s.walletId && !w.archived);
  const importable = () => rows.filter((r) => r.on && r.state !== 'live');
  const search = (r) => (r.search ??= fold(`${r.title} ${r.tx.rawDescription ?? ''} ${r.tx.code ?? ''} ${Math.abs(r.tx.amount)}`));

  /* ---------- Ứng dụng đọc được gì ---------- */
  const all = totals(rows);
  const dates = rows.map((r) => r.tx.date).sort();
  const line = (label, value) => value && [h('dt', {}, label), h('dd', {}, value)];
  const v = result && verdict(result.balance);
  const edgeless = result && (result.balance.opening === null || result.balance.closing === null);
  const summary = h('section', { class: 'bank-summary', 'aria-label': t('Ứng dụng đọc được') },
    !foreign && ledgerPage(t('Tổng tiền trong file'), [
      { cls: 'income', sign: '+', label: t('Tiền vào'), value: all.in },
      { cls: 'expense', sign: '−', label: t('Tiền ra'), value: all.out },
      { sign: '=', label: t('Chênh lệch'), value: all.in - all.out, calm: true },
    ]),
    h('div', { class: 'card stack' },
      v && h('p', { class: `bank-verdict ${v.tone}` }, icon(v.tone === 'ok' ? 'ok' : 'warn'), h('span', {}, v.text)),
      h('dl', { class: 'facts' },
        !isText && line(t('File'), s.file.name),
        !isText && line(t('Ngân hàng'), bankName(result.bank) || t('Không nhận ra, vẫn đọc được')),
        !isText && line(t('Tài khoản'), s.first.account),
        line(t('Khoảng ngày'), dates.length ? `${dateText(dates[0])} – ${dateText(dates.at(-1))}` : ''),
        line(t('Giao dịch'), num(rows.length)),
        line(t('Ghi vào ví'), [h('span', { 'aria-hidden': 'true' }, `${wallet(s.walletId)?.icon ?? ''} `), `${wallet(s.walletId)?.name ?? ''} `, button(t('Đổi ví'), on.changeWallet, 'quiet mini', { id: 'bank-wallet' })])),
      edgeless && h('p', { class: 'hint' }, t('Nếu file thiếu giao dịch ở đầu hoặc cuối, ứng dụng không tự biết được. Hãy so khoảng ngày và số giao dịch với ứng dụng ngân hàng.')),
      result?.mapping.source === 'saved' && h('p', { class: 'hint' }, t('Đang dùng cách ghép cột bạn đã chọn lần trước.')),
      !isText && h('div', { class: 'actions start' }, button(t('Sửa cách ghép cột'), on.remap, 'quiet', { id: 'bank-remap' }))));

  /* ---------- Cần xem lại ---------- */
  const checks = result?.warnings.filter((w) => w.level === 'check') ?? [];
  const infos = result?.warnings.filter((w) => w.level !== 'check') ?? [];
  const action = (w) => {
    if (w.code === 'DATE_ORDER_SUSPECT') return button(result.mapping.dateOrder === 'mdy' ? t('Đọc lại: ngày trước tháng') : t('Đọc lại: tháng trước ngày'), on.flipDates, '', { id: 'bank-flip' });
    if (w.code === 'OTHER_TABLES') {
      return w.sheets.filter((i) => i !== result.mapping.sheet && result.preview[i]).slice(0, 4).map((i) => button(t('Đọc sheet “{name}”', { name: result.preview[i].name || i + 1 }), () => on.readSheet(i)));
    }
    if (w.code === 'POSSIBLE_INTERNAL_PAIR') {
      const a = rows.find((r) => r.tx.row === w.row);
      const b = a && rows.find((r) => r !== a && r.tx.date === a.tx.date && r.tx.time === a.tx.time && r.tx.amount === -a.tx.amount);
      return b && (a.on || b.on) && button(t('Bỏ chọn cả hai dòng'), () => { a.on = b.on = false; paint(); paintChecks(); }, '', { id: 'bank-pair' });
    }
    if (['COLUMNS_INFERRED', 'DEBIT_CREDIT_SWAPPED', 'SIGN_INVERTED', 'DIRECTION_FROM_BALANCE'].includes(w.code)) return button(t('Sửa cách ghép cột'), on.remap);
    return null;
  };
  const consentBox = h('input', { type: 'checkbox', id: 'bank-consent', checked: s.consent, onchange: () => { s.consent = consentBox.checked; consentError.hidden = true; } });
  const consentError = h('p', { class: 'field-error', role: 'alert', id: 'bank-consent-err', hidden: true }, t('Xem các điểm ở trên rồi đánh dấu ô này trước khi nhập.'));
  consentBox.setAttribute('aria-describedby', 'bank-consent-err');
  const consent = mustConfirm && !lock && h('div', {}, h('label', { class: 'consent' }, consentBox, h('span', {}, isText ? t('Tôi đã kiểm tra số tiền, chiều tiền và ngày của các khoản') : t('Tôi đã xem các điểm trên và vẫn muốn nhập'))), consentError);
  const accounts = isText ? new Set(s.messages.map((m) => m.account).filter(Boolean)) : new Set();
  const checksEl = h('div', {});
  function paintChecks() {
    const focused = document.activeElement?.id;
    const points = [
      ...checks.map((w) => h('li', { class: lock === w ? 'locked' : '' }, icon('warn'), h('div', { class: 'grow' }, h('p', {}, warningText(w)), action(w) && h('div', { class: 'actions start' }, action(w))))),
      ...infos.map((w) => h('li', { class: 'info' }, icon('ok'), h('p', { class: 'grow' }, warningText(w)))),
      isText && h('li', {}, icon('warn'), h('p', { class: 'grow' }, t('Tin nhắn không có mã chung với sao kê. Nếu sau này nhập cả file sao kê của những ngày này, hãy xem các dòng “Có thể trùng”.'))),
      accounts.size > 1 && h('li', {}, icon('warn'), h('p', { class: 'grow' }, t('Các tin thuộc {n} tài khoản khác nhau nhưng sẽ ghi chung vào một ví.', { n: accounts.size }))),
      !s.bookKnown && h('li', {}, icon('warn'), h('p', { class: 'grow' }, t('Sổ có quá nhiều khoản trong khoảng ngày này nên chưa dò được các khoản ghi tay có thể trùng.'))),
    ].filter(Boolean);
    checksEl.replaceChildren(...(points.length || result?.skippedCount || s.rejected?.length ? [h('section', { class: 'card stack bank-checks' },
      h('h2', {}, lock ? t('Không nhập được file này') : checks.length || isText ? t('Cần bạn xem lại') : t('Chi tiết khi đọc')), points.length > 0 && h('ul', { class: 'bank-points' }, points),
      result && skippedList(result), s.rejected?.length > 0 && rejected(), consent)] : []));
    if (focused && !document.activeElement?.id) document.getElementById(focused)?.focus({ preventScroll: true });
  }
  const rejected = () => h('details', { class: 'bank-skipped', open: true }, h('summary', {}, t('{count} tin không dùng được', { count: num(s.rejected.length), n: s.rejected.length })),
    h('ul', { class: 'bank-rejected' }, s.rejected.slice(0, 100).map((m) => h('li', {}, h('p', {}, messageReason(m.reason)), m.reason !== 'OTP' && h('p', { class: 'raw' }, m.text.slice(0, 200))))));

  /* ---------- Quyết định theo nhóm ---------- */
  const decide = h('div', {});
  const setOn = (list, value) => () => { for (const r of list) r.on = value; paint(); };
  function paintDecide() {
    const focused = document.activeElement?.id;
    const live = rows.filter((r) => r.state === 'live');
    const gone = rows.filter((r) => r.state === 'gone');
    const twins = rows.filter((r) => r.twin || r.recorded);
    const pairs = rows.filter((r) => r.pair && !r.merge && r.on);
    const show = (key) => button(t('Xem'), () => { setFilter(key); listTitle.scrollIntoView({ block: 'start' }); listTitle.focus({ preventScroll: true }); }, 'quiet', { id: `bank-see-${key}` });
    const item = (text, ...actions) => h('li', {}, h('p', { class: 'grow' }, text), h('div', { class: 'actions start' }, actions));
    const items = [
      live.length > 0 && item(t('{count} khoản đã có trong sổ, sẽ không nhập lại.', { count: num(live.length), n: live.length }), show('live')),
      gone.length > 0 && item(t('{count} khoản bạn đã xoá trước đây.', { count: num(gone.length), n: gone.length }), show('gone'),
        gone.every((r) => r.on) ? button(t('Thôi, đừng nhập lại'), setOn(gone, false), '', { id: 'bank-gone' }) : button(gone.length === 1 ? t('Nhập lại khoản này') : t('Nhập lại cả {n} khoản', { n: num(gone.length) }), setOn(gone, true), '', { id: 'bank-gone' })),
      twins.length > 0 && item(t('{count} khoản có thể đã được ghi: cùng ngày và cùng số tiền với khoản trong sổ.', { count: num(twins.length), n: twins.length }), show('twin'),
        twins.some((r) => r.on) ? button(t('Bỏ chọn tất cả'), setOn(twins, false), '', { id: 'bank-twin' }) : button(twins.length === 1 ? t('Vẫn nhập khoản này') : t('Vẫn nhập cả {n} khoản', { n: num(twins.length) }), setOn(twins, true), '', { id: 'bank-twin' })),
      pairs.length > 0 && item(t('{count} khoản giống tiền chuyển giữa hai ví của bạn: ví kia có khoản ngược chiều cùng ngày, cùng số tiền.', { count: num(pairs.length), n: pairs.length }), show('move'),
        button(t('Đánh dấu là chuyển khoản'), () => { for (const r of pairs) r.merge = true; paint(); }, '', { id: 'bank-merge' })),
    ].filter(Boolean);
    decide.replaceChildren(...(items.length ? [h('section', { class: 'card stack' }, h('h2', {}, t('So với sổ của bạn')), h('ul', { class: 'bank-decide' }, items))] : []));
    if (focused?.startsWith('bank-')) document.getElementById(focused)?.focus({ preventScroll: true });
  }

  /* ---------- Gán danh mục theo người nhận ---------- */
  const groupsEl = h('div', {});
  let moreGroups = false;
  /** Đặt lựa chọn cho một dòng, và cho các dòng cùng người nhận khi `whole`. */
  function apply(row, { choice, whole }) {
    for (const r of whole && row.group ? rows.filter((x) => x.group === row.group && x.state !== 'live') : [row]) { r.choice = choice; r.how = whole ? 'group' : 'user'; r.merge = false; }
  }
  async function choose(row, returnId) {
    const same = row.group ? rows.filter((x) => x !== row && x.group === row.group && x.state !== 'live').length : 0;
    const picked = await pickChoice({ title: t('Danh mục cho “{name}”', { name: (row.title || t('(không có mô tả)')).slice(0, 60) }), type: row.type, current: row.choice, same, name: (row.tx.counterparty || row.title).slice(0, 60), wallets: others });
    if (!picked) return;
    apply(row, picked);
    paint();
    document.getElementById(returnId)?.focus({ preventScroll: true });
  }
  function paintGroups() {
    const groups = lock ? [] : openGroups(rows);
    const shown = moreGroups ? groups.slice(0, 50) : groups.slice(0, GROUPS);
    groupsEl.replaceChildren(...(groups.length ? [h('section', { class: 'card stack' }, h('h2', { tabindex: '-1', id: 'bank-groups' }, t('Đặt danh mục theo người nhận')),
      h('p', { class: 'hint' }, t('Đặt một lần cho cả nhóm. Sổ sẽ nhớ cho các lần nhập sau.')),
      h('ul', { class: 'bank-groups' }, shown.map((g, i) => h('li', {}, h('div', { class: 'grow' }, h('p', { class: 'name' }, g.name), h('p', { class: 'hint' }, `${t('{count} khoản', { count: num(g.count), n: g.count })}, `, h('span', { class: 'whole' }, `${g.type === 'income' ? '+' : '−'}${money(g.total)}`))),
        button(t('Chọn danh mục'), async () => {
          const row = rows.find((r) => r.group === g.key && r.state !== 'live');
          const picked = await pickChoice({ title: t('Danh mục cho “{name}”', { name: g.name.slice(0, 60) }), type: g.type, wallets: others });
          if (!picked) return;
          apply(row, { ...picked, whole: true });
          paint();
          (document.getElementById(`bank-group-${i}`) || document.getElementById('bank-groups') || listTitle).focus({ preventScroll: true });
        }, '', { id: `bank-group-${i}`, 'aria-label': t('Chọn danh mục cho {name}', { name: g.name }) })))),
      groups.length > shown.length && !moreGroups && button(t('Xem thêm nhóm ({n})', { n: num(groups.length - shown.length) }), () => { moreGroups = true; paintGroups(); document.getElementById(`bank-group-${GROUPS}`)?.focus(); }, 'quiet'))] : []));
  }

  /* ---------- Danh sách ---------- */
  const FILTERS = {
    all: () => true, none: (r) => r.on && !r.choice && !r.merge, twin: (r) => r.twin || r.recorded, live: (r) => r.state === 'live', gone: (r) => r.state === 'gone', move: (r) => r.pair || r.choice?.move,
  };
  const names = () => ({ all: t('Tất cả'), none: t('Chưa phân loại'), twin: t('Có thể trùng'), live: t('Đã có trong sổ'), gone: t('Bạn đã xoá'), move: t('Chuyển khoản') });
  const listTitle = h('h2', { tabindex: '-1', id: 'bank-list' }, t('Từng giao dịch'));
  const q = h('input', { type: 'search', id: 'bank-q', value: ui.q, placeholder: t('Tìm tên, nội dung, số tiền'), 'aria-label': t('Tìm tên, nội dung, số tiền'), autocomplete: 'off' });
  let timer;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { ui.q = q.value.trim(); ui.page = 1; paintList(); }, 200); });
  const chips = h('div', { class: 'filter-chips', role: 'group', 'aria-label': t('Lọc dòng') });
  const bulk = h('div', { class: 'bank-bulk' });
  const list = h('div', { class: 'bank-rows' });
  const pager = h('nav', { class: 'pager', 'aria-label': t('Phân trang') });
  const note = h('p', { class: 'hint', role: 'status' });

  const visible = () => {
    const text = fold(ui.q);
    return rows.filter((r) => FILTERS[ui.filter](r) && (!text || search(r).includes(text)));
  };
  function setFilter(key) { ui.filter = key; ui.page = 1; paintList(); }

  function badges(r) {
    const near = r.recorded ?? r.twin;
    const where = (x) => wallet(x.wallet_id)?.name ?? '';
    return [
      r.state === 'live' && h('span', { class: 'badge' }, t('Đã có trong sổ')),
      r.state === 'gone' && h('span', { class: 'badge warn' }, t('Bạn đã xoá trước đây')),
      near && h('span', { class: 'badge warn' }, r.recorded ? t('Đã ghi là chuyển khoản ngày {date}', { date: dateText(near.date) }) : t('Có thể trùng: {name}, ví {wallet}', { name: (near.note || category(near.category_id).name).slice(0, 60), wallet: where(near) })),
      r.pair && !r.merge && h('span', { class: 'badge warn' }, t('Ví {wallet} có khoản ngược chiều', { wallet: where(r.pair) })),
      r.merge && h('span', { class: 'badge' }, t('Gộp với khoản ở ví {wallet}', { wallet: where(r.pair) })),
      isText && r.tx.confidence === 'low' && h('span', { class: 'badge warn' }, t('Kiểm lại chiều tiền')),
      isText && r.tx.guessedDate && h('span', { class: 'badge warn' }, t('Tin không ghi ngày')),
    ];
  }
  function face(r) {
    if (r.merge) return ['🔁', t('Chuyển khoản')];
    if (r.choice?.move) { const w = wallet(r.choice.move)?.name ?? ''; return ['🔁', r.type === 'expense' ? t('Sang {wallet}', { wallet: w }) : t('Từ {wallet}', { wallet: w })]; }
    if (r.choice) { const c = category(r.choice.cat); return [c.icon, c.name]; }
    return [r.type === 'income' ? '💵' : '📦', t('Chưa phân loại')];
  }
  function details(r) {
    const x = r.tx;
    const way = isText && typeSwitch(r.type, (type) => on.editMessage(r.i, { amount: Math.abs(x.amount) * (type === 'expense' ? -1 : 1), confidence: 'high' }));
    if (way) for (const i of way.querySelectorAll('input')) i.id = `bank-way-${r.i}-${i.value}`; // đổi xong màn hình vẽ lại, có id mới trả được tiêu điểm
    return h('div', { class: 'bank-more', id: `bank-more-${r.i}` },
      isText && h('div', { class: 'bank-edit' },
        h('label', {}, h('span', {}, t('Ngày')), h('input', { type: 'date', id: `bank-date-${r.i}`, value: x.date, onchange: (e) => { if (isDate(e.target.value)) on.editMessage(r.i, { date: e.target.value, guessedDate: false }); } })),
        h('div', { role: 'group', 'aria-label': t('Chiều tiền') }, way)),
      h('dl', { class: 'facts' }, line(t('Nguyên văn'), h('span', { class: 'raw' }, isText ? x.text : x.rawDescription || t('(không có mô tả)'))), line(t('Người nhận/gửi'), x.counterparty), line(t('Mã giao dịch'), x.code),
        line(t('Giờ'), x.time), x.balance !== null && line(t('Số dư sau đó'), cash(x.balance)), x.row && line(t('Dòng trong file'), String(x.row))),
      r.pair && h('div', { class: 'actions start' }, button(r.merge ? t('Thôi, đây không phải chuyển khoản') : t('Đây là chuyển khoản giữa hai ví'), () => { r.merge = !r.merge; paint(); }, '', { id: `bank-merge-${r.i}` })));
  }
  function row(r) {
    const live = r.state === 'live';
    const title = r.title || t('(không có mô tả)');
    const amount = `${r.tx.amount > 0 ? '+' : ''}${cash(r.tx.amount)}`;
    const open = ui.open.has(r.i);
    const [glyph, name] = face(r);
    const marks = badges(r).filter(Boolean);
    return h('li', { class: `bank-row ${r.on ? '' : 'off'}` },
      h('label', { class: 'bank-tick' }, h('input', { type: 'checkbox', id: `bank-on-${r.i}`, checked: r.on, disabled: live, 'aria-label': t('Nhập {name}, {amount}, {date}', { name: title, amount, date: dateText(r.tx.date) }),
        onchange: (e) => { r.on = e.target.checked; paint(); } })),
      h('button', { type: 'button', class: 'bank-title', id: `bank-open-${r.i}`, 'aria-expanded': String(open), onclick: () => { if (open) ui.open.delete(r.i); else ui.open.add(r.i); paintList(); } }, h('span', {}, title), icon('down')),
      h('span', { class: `tx-amount ${r.merge || r.choice?.move ? 'plain' : r.type}` }, amount),
      h('div', { class: 'bank-sub' }, !live && h('button', { type: 'button', class: `btn chip ${r.choice || r.merge ? '' : 'unset'}`, id: `bank-cat-${r.i}`, disabled: r.merge, onclick: () => choose(r, `bank-cat-${r.i}`), 'aria-label': t('Danh mục của {name}: {category}', { name: title, category: name }) }, h('span', { 'aria-hidden': 'true' }, glyph), h('span', { class: 'cut' }, name), icon('down')), marks),
      open && details(r));
  }

  function paintList() {
    const focused = document.activeElement?.id;
    const shown = visible();
    const pages = Math.max(1, Math.ceil(shown.length / PAGE));
    ui.page = Math.min(ui.page, pages);
    const label = names();
    chips.replaceChildren(...Object.keys(FILTERS).map((key) => [key, rows.filter(FILTERS[key]).length]).filter(([key, n]) => n || key === 'all' || key === ui.filter)
      .map(([key, n]) => button(`${label[key]} ${num(n)}`, () => setFilter(key), 'chip', { id: `bank-f-${key}`, 'aria-pressed': String(ui.filter === key) })));

    const free = shown.filter((r) => r.state !== 'live');
    const ticked = free.filter((r) => r.on).length;
    const narrowed = ui.q || ui.filter !== 'all';
    const every = h('input', { type: 'checkbox', id: 'bank-every', checked: free.length > 0 && ticked === free.length, disabled: !free.length, onchange: () => { for (const r of free) r.on = every.checked; paint(); } });
    every.indeterminate = ticked > 0 && ticked < free.length;
    bulk.replaceChildren(h('label', { class: 'consent' }, every, h('span', {}, narrowed ? t('Chọn cả {count} dòng đang lọc', { count: num(free.length), n: free.length }) : t('Chọn tất cả {count} dòng', { count: num(free.length), n: free.length }))),
      ...(narrowed ? ['expense', 'income'].map((type) => {
        const mine = free.filter((r) => r.type === type && !r.merge);
        return mine.length > 0 && button(type === 'expense' ? t('Đặt danh mục cho {count} khoản chi', { count: num(mine.length), n: mine.length }) : t('Đặt danh mục cho {count} khoản thu', { count: num(mine.length), n: mine.length }), async () => {
          const picked = await pickChoice({ title: t('Danh mục cho {count} dòng', { count: num(mine.length), n: mine.length }), type, wallets: others });
          if (!picked) return;
          for (const r of mine) { r.choice = picked.choice; r.how = 'group'; }
          paint();
          listTitle.focus({ preventScroll: true });
        }, '', { id: `bank-bulk-${type}` });
      }).filter(Boolean) : []));

    const part = shown.slice((ui.page - 1) * PAGE, ui.page * PAGE);
    const days = [];
    for (const r of part) if (days.at(-1)?.date === r.tx.date) days.at(-1).list.push(r); else days.push({ date: r.tx.date, list: [r] });
    list.replaceChildren(...(part.length ? days.map((d) => h('section', {}, h('div', { class: 'day' }, h('h3', {}, dayLabel(d.date))), h('ul', {}, d.list.map(row)))) : [h('p', { class: 'empty' }, t('Không có dòng nào khớp.'))]));
    note.textContent = pages > 1 ? t('Dòng {from}–{to} trên {total}', { from: num((ui.page - 1) * PAGE + 1), to: num(Math.min(shown.length, ui.page * PAGE)), total: num(shown.length) }) : '';
    const step = (to, name, title, id) => iconButton(name, title, () => { ui.page = to; paintList(); listTitle.scrollIntoView({ block: 'start' }); document.getElementById(id)?.focus({ preventScroll: true }); }, { id, disabled: to < 1 || to > pages || to === ui.page });
    pager.hidden = pages < 2;
    pager.replaceChildren(step(ui.page - 1, 'left', t('Trang trước'), 'bank-prev'),
      h('label', {}, h('span', {}, t('Trang')), (() => {
        const el = h('input', { type: 'number', inputmode: 'numeric', min: '1', max: String(pages), id: 'bank-page', value: String(ui.page), onchange: () => { ui.page = Math.min(pages, Math.max(1, Math.round(Number(el.value)) || 1)); paintList(); listTitle.scrollIntoView({ block: 'start' }); } });
        return el;
      })(), h('span', {}, t('trên {pages}', { pages: num(pages) }))),
      step(ui.page + 1, 'right', t('Trang sau'), 'bank-next'));
    if (focused?.startsWith('bank-') && !document.activeElement?.id) (document.getElementById(focused) || listTitle).focus({ preventScroll: true });
  }

  /* ---------- Nút nhập ---------- */
  const say = h('p', { class: 'grow', role: 'status' });
  const go = button('', () => {
    if (mustConfirm && !consentBox.checked) { consentError.hidden = false; consentBox.focus(); consentBox.scrollIntoView({ block: 'center' }); return; }
    on.save();
  }, 'primary', { id: 'bank-go' });
  function paintBar() {
    const sum = totals(importable());
    go.disabled = !!lock || !sum.count;
    go.textContent = sum.count ? t('Nhập {count} khoản', { count: num(sum.count), n: sum.count }) : t('Nhập');
    say.replaceChildren(lock ? t('Đã khoá nút nhập vì số tiền sẽ sai.') : !sum.count ? (rows.every((r) => r.state === 'live') ? t('Mọi khoản trong file đã có trong sổ.') : t('Chưa chọn khoản nào.'))
      : t('Đang chọn: vào {in}, ra {out}', { in: money(sum.in), out: money(sum.out) }));
  }

  function paint() { paintDecide(); paintGroups(); paintList(); paintBar(); }
  const node = h('div', { class: 'bank-review' },
    h('div', { class: 'bank-side' }, h('h2', { tabindex: '-1', id: 'bank-step' }, isText ? t('Xem lại trước khi ghi vào sổ') : t('Ứng dụng hiểu file thế này')),
      s.problem && h('div', { class: 'form-error', role: 'alert' }, s.problem), lock ? [checksEl, summary] : [summary, checksEl], decide, groupsEl),
    h('section', { class: 'card bank-list', 'aria-labelledby': 'bank-list' }, listTitle, h('div', { class: 'bank-find' }, q), chips, bulk, note, list, pager),
    h('div', { class: 'bank-bar' }, say, button(t('Bỏ, không nhập'), on.cancel, 'quiet'), go));
  paintChecks();
  paint();
  return node;
}
