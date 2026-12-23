// Màn hình ghép cột bằng tay: người dùng nhìn thẳng vào dòng thật của file rồi nói cột nào là gì, kết quả hiện ngay bên dưới.
import { h, icon } from '../dom.js';
import { dateText, money, num } from '../format.js';
import { t } from '../i18n.js';
import { button, field, uid } from '../ui.js';
import { titleOf } from './rows.js';
import { errorInfo, lockOf, reasonText, verdict, warningText } from './texts.js';

const ROLES = ['date', 'debit', 'credit', 'amount', 'balance', 'description', 'counterparty', 'code'];
const roleNames = () => ({
  date: t('Ngày'), debit: t('Tiền ra (ghi nợ)'), credit: t('Tiền vào (ghi có)'), amount: t('Số tiền (một cột)'), balance: t('Số dư'),
  description: t('Mô tả'), counterparty: t('Người nhận/gửi'), code: t('Mã giao dịch'),
});
export function columnName(c) {
  let s = '';
  for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
}

/**
 * @param result  kết quả gần nhất của thư viện, dùng để điền sẵn
 * @param read    (mapping) -> Promise<kết quả>; ném StatementError khi cách ghép không dùng được
 * @param onuse   (kết quả, mapping) khi người dùng chấp nhận
 */
export function mapper({ result, read, onuse, onback }) {
  const start = result.mapping;
  const own = { sheet: start.sheet ?? 0, headerRows: [...(start.headerRows ?? [])], columns: { ...start.columns }, amountSign: start.amountSign ?? 'auto', dateOrder: start.dateOrder ?? 'dmy' };
  const sheet = () => result.preview.find((s) => s.index === own.sheet) ?? result.preview[0];
  const grid = h('div', { class: 'table-scroll bank-grid', tabindex: '0', role: 'region', 'aria-label': t('Các dòng đầu của file') });
  const outcome = h('div', { class: 'bank-outcome', role: 'status' });
  let good = null;
  let turn = 0;
  let timer;

  const mapping = () => ({ sheet: own.sheet, headerRows: own.headerRows, columns: own.columns, amountSign: own.columns.amount === undefined ? 'auto' : own.amountSign, dateOrder: own.dateOrder });
  /** Thử ngay cách ghép hiện tại; kết quả cũ về muộn thì bỏ. */
  function test(wait = 250) {
    clearTimeout(timer);
    const mine = ++turn;
    good = null;
    timer = setTimeout(async () => {
      outcome.setAttribute('aria-busy', 'true');
      const m = mapping();
      let r = null;
      let bad = null;
      try { r = await read(m); } catch (e) { bad = e; }
      if (mine !== turn || bad?.name === 'AbortError') return;
      outcome.removeAttribute('aria-busy');
      show(r, bad, m);
    }, wait);
  }
  function show(r, bad, m) {
    const txs = r?.transactions ?? [];
    if (bad || !txs.length) {
      const lock = r && lockOf(r.warnings);
      const why = bad ? errorInfo(bad.code, bad.detail).text : lock ? warningText(lock) : t('Chưa thấy giao dịch nào với cách ghép này. Thử cột khác hoặc dòng tiêu đề khác.');
      const counts = Object.entries(r?.warnings.find((w) => w.code === 'ROWS_UNREADABLE')?.counts ?? {});
      outcome.replaceChildren(h('h3', {}, t('Chưa đọc được giao dịch nào')), h('p', { class: 'warn-text' }, why),
        h('ul', {}, counts.map(([reason, n]) => h('li', {}, `${reasonText(reason)}: ${t('{count} dòng', { count: num(n), n })}`))));
      return;
    }
    good = { r, m };
    let into = 0;
    let out = 0;
    for (const x of txs) if (x.amount > 0) into += x.amount; else out -= x.amount;
    const v = verdict(r.balance);
    outcome.replaceChildren(
      h('h3', {}, t('Với cách ghép này: {count} giao dịch', { count: num(txs.length), n: txs.length })),
      h('p', {}, `${dateText(r.period.from)} – ${dateText(r.period.to)}. ${t('Tiền vào {in}, tiền ra {out}.', { in: money(into), out: money(out) })}`),
      h('p', { class: `bank-verdict ${v.tone}` }, icon(v.tone === 'ok' ? 'ok' : 'warn'), h('span', {}, v.text)),
      h('ul', { class: 'bank-sample' }, txs.slice(0, 4).map((x) => h('li', {}, h('span', { class: 'muted' }, dateText(x.date)), h('span', { class: 'cut grow' }, titleOf(x) || t('(không có mô tả)')),
        h('b', { class: `tx-amount ${x.amount > 0 ? 'income' : ''}` }, (x.amount > 0 ? '+' : '') + money(x.amount))))));
  }

  /* ---------- Lưới ---------- */
  function assign(col, role) {
    for (const [r, c] of Object.entries(own.columns)) if (c === col) delete own.columns[r];
    if (role) {
      own.columns[role] = col;
      // Một file chỉ ghi số tiền theo một kiểu: một cột chung, hoặc hai cột ra/vào.
      if (role === 'amount') { delete own.columns.debit; delete own.columns.credit; }
      if (role === 'debit' || role === 'credit') delete own.columns.amount;
    }
    paint(`map-col-${col}`);
    test();
  }
  function toggleHeader(row) {
    const rows = own.headerRows;
    if (rows.includes(row)) own.headerRows = rows.filter((x) => x !== row);
    else own.headerRows = rows.length === 1 && Math.abs(rows[0] - row) === 1 ? [...rows, row].sort((a, b) => a - b) : [row];
    paint(`map-row-${row}`);
    test();
  }
  function paint(focusId) {
    const { rows, columnCount } = sheet();
    const names = roleNames();
    const used = Array.from({ length: columnCount }, (_, c) => c).filter((c) => rows.some((r) => r.cells[c]) || Object.values(own.columns).includes(c));
    const roleOf = (c) => Object.keys(own.columns).find((r) => own.columns[r] === c);
    const head = used.map((c) => {
      const role = roleOf(c);
      const el = h('select', { id: `map-col-${c}`, 'aria-label': t('Cột {name} là gì', { name: columnName(c) }), onchange: () => assign(c, el.value === 'keep' ? role : el.value) },
        h('option', { value: '' }, t('Không dùng')), role && !ROLES.includes(role) && h('option', { value: 'keep' }, t('Để ứng dụng tự dùng')), ROLES.map((r) => h('option', { value: r }, names[r])));
      el.value = ROLES.includes(role) ? role : role ? 'keep' : '';
      return h('th', { scope: 'col', class: ROLES.includes(role) ? 'used' : '' }, h('span', { 'aria-hidden': 'true' }, columnName(c)), el);
    });
    const at = [grid.scrollLeft, grid.scrollTop];
    grid.replaceChildren(h('table', { class: 'left' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('Dòng')), head)),
      h('tbody', {}, rows.map((r) => {
        const on = own.headerRows.includes(r.row);
        return h('tr', { class: on ? 'is-head' : '' }, h('th', { scope: 'row' }, h('button', { type: 'button', class: 'btn chip', id: `map-row-${r.row}`, 'aria-pressed': String(on), 'aria-label': t('Dòng {row} là dòng tiêu đề', { row: r.row }), onclick: () => toggleHeader(r.row) }, r.row)),
          used.map((c) => h('td', { class: ROLES.includes(roleOf(c)) ? 'used' : '' }, String(r.cells[c] ?? ''))));
      }))));
    [grid.scrollLeft, grid.scrollTop] = at;
    signField.hidden = own.columns.amount === undefined;
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  }

  /* ---------- Các lựa chọn khác ---------- */
  const select = (options, value, onchange) => {
    const el = h('select', { id: uid('map') }, options.map(([v, l]) => h('option', { value: v }, l)));
    el.value = String(value);
    el.addEventListener('change', () => { onchange(el.value); test(); });
    return el;
  };
  const signField = field(t('Chiều tiền của cột số tiền'), select([['auto', t('Để ứng dụng tự xác định')], ['signed', t('Số dương là tiền vào, số âm là tiền ra')], ['inverted', t('Số dương là tiền ra, số âm là tiền vào')],
    ['out', t('Mọi dòng đều là tiền ra')], ['in', t('Mọi dòng đều là tiền vào')]], own.amountSign, (v) => { own.amountSign = v; })).el;
  const dateField = field(t('Thứ tự ngày'), select([['dmy', t('Ngày trước, tháng sau (31/12)')], ['mdy', t('Tháng trước, ngày sau (12/31)')]], own.dateOrder, (v) => { own.dateOrder = v; })).el;
  const sheetField = result.preview.length > 1 && field(t('Sheet'), select(result.preview.map((s) => [s.index, `${s.name || s.index + 1} (${t('{count} dòng', { count: num(s.rowCount), n: s.rowCount })})`]), own.sheet, (v) => {
    own.sheet = Number(v);
    own.headerRows = [];
    own.columns = {};
    paint();
  })).el;
  const err = h('p', { class: 'field-error', role: 'alert', hidden: true });
  paint();
  test(0);
  return h('div', { class: 'stack' },
    h('section', { class: 'card' }, h('h2', { tabindex: '-1', id: 'bank-step' }, t('Chỉ giúp cột nào là gì')),
      h('ol', { class: 'steps' },
        h('li', {}, t('Bấm số của dòng chứa tên cột. Tên cột nằm trên hai dòng thì bấm cả hai.')),
        h('li', {}, t('Ở đầu mỗi cột cần dùng, chọn cột đó là gì. Cần cột ngày và cột tiền.')),
        h('li', {}, t('Xem kết quả bên dưới có đúng với file không.'))),
      sheetField, grid, h('div', { class: 'bank-map-options' }, dateField, signField), h('p', { class: 'hint' }, t('Bảng trên chỉ hiện 80 dòng đầu, không phải cả file.'))),
    h('section', { class: 'card' }, outcome),
    err, h('div', { class: 'actions bank-end' }, button(t('Quay lại'), onback, 'quiet'), button(t('Dùng cách ghép này'), () => {
      err.hidden = !!good;
      if (!good) { err.textContent = t('Chưa đọc được giao dịch nào với cách ghép hiện tại. Sửa các cột ở trên rồi thử lại.'); return; }
      onuse(good.r, good.m);
    }, 'primary', { id: 'map-use' })));
}
