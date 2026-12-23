import { api } from '../api.js';
import { h } from '../dom.js';
import { backupButtons, describeBackup, lastBackupText, setLastBackup } from '../backup.js';
import { dateText, iso, num, symbol, today } from '../format.js';
import { t } from '../i18n.js';
import { iosSteps, iosWarning } from '../notices.js';
import { askToPersist, isIosTab, persisted, requestPersist } from '../persist.js';
import { applySettings, installPrompt } from '../prefs.js';
import { CURRENCIES, LANGS, settings } from '../settings.js';
import { changed, runDue } from '../store.js';
import { busy, button, confirmDialog, download, errorBox, field, showErrors, toast } from '../ui.js';

/** Trình duyệt có cam kết giữ dữ liệu hay không, kèm nút xin nếu chưa. */
function persistRow(state) {
  const text = h('p', { id: 'persist-state', role: 'status' });
  const say = (v) => {
    text.textContent = v === true ? t('Trình duyệt đã nhận giữ dữ liệu này và sẽ không tự dọn khi máy thiếu chỗ.')
      : v === false ? t('Trình duyệt chưa cam kết giữ dữ liệu này: khi máy thiếu chỗ, nó có thể bị dọn.')
        : t('Trình duyệt này không cho biết dữ liệu có được giữ lâu dài hay không.');
  };
  say(state);
  if (state !== false) return text;
  const ask = button(t('Xin trình duyệt giữ dữ liệu'), async () => {
    const ok = await busy(ask, t('Đang xin…'), requestPersist);
    if (ok === undefined) return;
    say(ok);
    if (ok) { text.tabIndex = -1; text.focus(); ask.remove(); } else toast(t('Trình duyệt chưa đồng ý. Cài ứng dụng hoặc dùng thêm vài ngày rồi thử lại.'), 'bad');
  }, '', { id: 'persist-ask' });
  return [text, h('div', { class: 'actions start' }, ask)];
}

function whereSection(state, hasData) {
  const local = api.mode === 'local';
  return h('section', { class: `card where ${local ? 'local' : ''}` }, h('h2', {}, t('Dữ liệu đang ở đâu')),
    h('p', {}, local
      ? t('Trong trình duyệt này, trên thiết bị này. Không có gì được gửi đi đâu.')
      : t('Trong file SQLite trên máy đang chạy Sổ Chi Tiêu (chế độ máy chủ cục bộ).')),
    local && h('p', { class: 'warn-text' }, t('Xoá dữ liệu trình duyệt hoặc gỡ trình duyệt là mất sổ. Hãy sao lưu định kỳ.')),
    h('p', { class: 'backup-note' }, lastBackupText()),
    h('div', { class: 'actions start' }, backupButtons({ cls: 'primary' }), installPrompt()),
    isIosTab() && h('div', { class: 'ios-help' }, h('h3', {}, t('Đưa sổ lên Màn hình chính để khỏi mất dữ liệu')), h('p', {}, iosWarning()), iosSteps(hasData)),
    local && persistRow(state));
}

function restoreSection() {
  const file = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain' });
  const f = field(t('File sao lưu (.json hoặc .txt)'), file);
  const err = errorBox();
  const go = button(t('Xem trước và khôi phục…'), async () => {
    const pick = file.files[0];
    if (!showErrors({ file: f }, err, pick ? {} : { file: t('Chọn file trước.') })) return;
    const text = await pick.text().catch(() => '');
    const info = describeBackup(text);
    if (!info) { f.setError(t('Đây không phải file sao lưu của Sổ Chi Tiêu.')); return; }
    const now = await api.transactions({ limit: 1 }).catch(() => null);
    const line = (label, value) => [h('dt', {}, label), h('dd', {}, value)];
    let counts;
    const done = await confirmDialog({
      title: t('Thay toàn bộ dữ liệu hiện tại?'),
      message: [
        h('dl', { class: 'facts' }, line(t('File'), pick.name), info.made && line(t('Ngày sao lưu'), dateText(iso(info.made))),
          line(t('Giao dịch'), num(info.transactions)),
          info.from && line(t('Khoảng ngày'), info.from === info.to ? dateText(info.from) : t('{from} đến {to}', { from: dateText(info.from), to: dateText(info.to) })),
          line(t('Danh mục'), num(info.categories)), line(t('Hạn mức'), num(info.budgets))),
        !info.transactions && h('p', { class: 'warn-text' }, t('File này không có giao dịch nào.')),
        h('p', {}, now && `${t('Sổ hiện tại có {n} giao dịch.', { n: now.total })} `,
          t('Mọi giao dịch, danh mục và hạn mức đang có sẽ bị xoá và thay bằng nội dung file này. Không hoàn tác được.')),
        h('p', {}, t('Nên giữ lại một bản của dữ liệu hiện tại trước.')), h('div', { class: 'actions start' }, backupButtons())],
      consent: t('Tôi hiểu dữ liệu hiện tại sẽ bị thay thế'),
      confirmLabel: t('Thay bằng file này'), busyLabel: t('Đang khôi phục…'),
      action: async () => { counts = await api.restore(text); },
    });
    if (done) {
      // Dữ liệu vừa khôi phục đang nằm trong chính file đó, nên lần sao lưu gần nhất là ngày của file.
      setLastBackup(info.made && info.made <= new Date() ? info.made.toISOString() : '');
      askToPersist();
      await runDue({ force: true }).catch(console.error); // file cũ có thể có khoản định kỳ đã đến hạn
      toast(t('Đã khôi phục {tx} giao dịch, {cat} danh mục, {bud} hạn mức.', { tx: num(info.transactions), cat: num(counts.categories), bud: num(counts.budgets) }));
      changed();
    }
  });
  file.addEventListener('change', () => f.setError(''));
  return h('section', { class: 'card' }, h('h2', {}, t('Khôi phục từ file sao lưu')),
    h('p', {}, t('Dùng khi đổi máy, đổi trình duyệt, hoặc muốn quay lại một bản cũ.')), f.el, err, h('div', { class: 'actions start' }, go));
}

function exportSection() {
  const from = h('input', { type: 'date' });
  const to = h('input', { type: 'date' });
  const fields = { from: field(t('Từ ngày'), from), to: field(t('Đến ngày'), to) };
  const err = errorBox();
  const b = button(t('Tải file CSV'), async () => {
    if (!showErrors(fields, err, from.value && to.value && from.value > to.value ? { to: t('Ngày kết thúc phải từ ngày bắt đầu trở đi.') } : {})) return;
    try {
      const blob = await busy(b, t('Đang chuẩn bị…'), () => api.exportCsv(from.value, to.value));
      if (!blob) return;
      download(blob, `sochitieu-${today()}.csv`);
      toast(t('Đã xuất file CSV.'));
    } catch (e) { showErrors(fields, err, e.fields, e.message); }
  });
  return h('section', { class: 'card' }, h('h2', {}, t('Xuất CSV')),
    h('p', {}, t('Mở được bằng Excel hoặc Google Sheets. Để trống ngày nếu muốn xuất tất cả.')),
    h('div', { class: 'dates' }, fields.from.el, fields.to.el), err, h('div', { class: 'actions start' }, b));
}

/** Kết quả nhập giữ lại qua lần dựng lại màn hình do dữ liệu đổi. */
let lastImport = null;
function importResult() {
  if (!lastImport) return null;
  const { name, imported, skipped, errors } = lastImport;
  return h('div', { class: 'import-result', role: 'status' }, h('p', {}, h('b', {}, name)),
    h('p', {}, t('Đã nhập {ok} dòng, bỏ qua {bad} dòng.', { ok: num(imported), bad: num(skipped) })),
    errors.length > 0 && h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': t('Các dòng bị bỏ qua') },
      h('table', { class: 'left' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('Dòng')), h('th', { scope: 'col' }, t('Lý do')))),
        h('tbody', {}, errors.slice(0, 200).map((e) => h('tr', {}, h('th', { scope: 'row' }, e.line), h('td', {}, e.message)))))),
    errors.length > 200 && h('p', { class: 'hint' }, t('Chỉ hiện 200 dòng đầu.')));
}

function importSection() {
  const file = h('input', { type: 'file', accept: '.csv,text/csv' });
  const f = field(t('File CSV'), file);
  const err = errorBox();
  const b = button(t('Nhập file'), async () => {
    const pick = file.files[0];
    if (!showErrors({ csv: f }, err, pick ? {} : { csv: t('Chọn file trước.') })) return;
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(await pick.arrayBuffer()); } catch {
      f.setError(t('File không phải mã hoá UTF-8. Trong Excel, chọn lưu dạng “CSV UTF-8”.'));
      return;
    }
    try {
      const res = await busy(b, t('Đang nhập…'), () => api.importCsv(text));
      if (!res) return;
      if (res.imported) askToPersist();
      lastImport = { name: pick.name, ...res };
      toast(t('Đã nhập {ok} dòng, bỏ qua {bad} dòng.', { ok: num(res.imported), bad: num(res.skipped) }), res.imported ? 'ok' : 'bad');
      changed();
    } catch (e) { showErrors({ csv: f }, err, e.fields, e.message); }
  });
  file.addEventListener('change', () => f.setError(''));
  return h('section', { class: 'card' }, h('h2', {}, t('Nhập CSV')),
    h('p', {}, t('Dòng đầu phải là tên cột, giống file xuất ra. Danh mục chưa có sẽ được tạo thêm. Nhập cùng một file hai lần sẽ bị trùng khoản.')),
    h('pre', { class: 'sample', tabindex: '0', 'aria-label': t('Ví dụ định dạng CSV') },
      `date,type,category,amount,note\n2026-01-15,expense,${t('Ăn uống')},45000,${t('Cơm trưa')}\n2026-01-31,income,${t('Lương')},16000000,`),
    f.el, err, h('div', { class: 'actions start' }, b), importResult());
}

function settingsSection() {
  const select = (id, options, value, onchange) => {
    const el = h('select', { id }, options.map(([v, l]) => h('option', { value: v }, l)));
    el.value = value;
    el.addEventListener('change', () => onchange(el.value));
    return el;
  };
  const names = new Intl.DisplayNames([settings.lang], { type: 'currency' });
  const often = h('input', { type: 'checkbox', id: 's-order', checked: settings.catOrder === 'often', onchange: () => applySettings({ catOrder: often.checked ? 'often' : 'fixed' }) });
  return h('section', { class: 'card' }, h('h2', {}, t('Cài đặt')), h('div', { class: 'settings' },
    field(t('Ngôn ngữ'), select('s-lang', Object.entries(LANGS), settings.lang, (v) => applySettings({ lang: v }))).el,
    field(t('Tiền tệ'), select('s-currency', CURRENCIES.map((c) => [c, `${c}, ${names.of(c)}`]), settings.currency, (v) => applySettings({ currency: v })),
      { hint: t('Chỉ đổi ký hiệu ({symbol}), không quy đổi số tiền đã ghi. Số tiền luôn là số nguyên.', { symbol: symbol() }) }).el,
    field(t('Màu giao diện'), select('s-theme', [['system', t('Theo hệ thống')], ['light', t('Sáng')], ['dark', t('Tối')]], window.sctTheme.get(), (v) => applySettings({ theme: v }))).el,
    h('label', { class: 'consent' }, often, h('span', {}, t('Xếp danh mục hay dùng lên trước khi chọn'), h('span', { class: 'hint block' }, t('Tắt đi để giữ thứ tự cố định.'))))));
}

function wipeSection() {
  if (!api.wipe) return null;
  return h('section', { class: 'card' }, h('h2', {}, t('Xoá sạch dữ liệu')),
    h('p', {}, t('Xoá mọi giao dịch, danh mục và hạn mức trong trình duyệt này rồi bắt đầu lại với danh mục mặc định.')),
    h('div', { class: 'actions start' }, button(t('Xoá sạch…'), async () => {
      const done = await confirmDialog({
        title: t('Xoá sạch dữ liệu?'), message: h('p', {}, t('Không hoàn tác được. Nếu còn cần, hãy tải file sao lưu trước.')),
        consent: t('Tôi hiểu toàn bộ sổ sẽ bị xoá'), confirmLabel: t('Xoá sạch'), action: api.wipe,
      });
      if (done) { lastImport = null; setLastBackup(''); toast(t('Đã xoá sạch dữ liệu.')); changed(); }
    }, 'danger-text')));
}

export async function data() {
  const local = api.mode === 'local';
  const [state, any] = await Promise.all([local ? persisted() : null, local ? api.transactions({ limit: 1 }) : null]);
  return h('div', {}, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Dữ liệu và cài đặt'))),
    h('div', { class: 'two' }, whereSection(state, any?.total > 0), settingsSection(), restoreSection(), exportSection(), importSection(), wipeSection()));
}
