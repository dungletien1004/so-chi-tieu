import { api, inSample } from '../api.js';
import { holdBook } from '../booklock.js';
import { forgetBank } from '../bank/learn.js';
import { h } from '../dom.js';
import { backupButtons, describeBackup, lastBackupText, setLastBackup } from '../backup.js';
import { dateText, iso, num, today } from '../format.js';
import { t } from '../i18n.js';
import { iosSteps, iosWarning } from '../notices.js';
import { askToPersist, browserName, isIosTab, persisted, requestPersist } from '../persist.js';
import { closeSample } from '../samplebook.js';
import { changed, manyWallets, replaced, runDue, tryWallets } from '../store.js';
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

function where() {
  if (api.mode === 'server') return t('Sổ này nằm trong một file trên máy đang chạy Sổ Chi Tiêu.');
  const name = browserName();
  return name ? t('Sổ này nằm trong trình duyệt {name} trên máy này.', { name }) : t('Sổ này nằm trong trình duyệt này, trên máy này.');
}
function whereSection(state, total) {
  const local = api.mode === 'local';
  return h('section', { class: 'card where' }, h('h2', {}, t('Dữ liệu đang ở đâu')),
    h('p', {}, where(), ' ', t('{count} khoản', { count: num(total), n: total }), '. ', h('span', { class: 'backup-note' }, lastBackupText())),
    local && h('p', { class: 'warn-text' }, t('Xoá dữ liệu trình duyệt hoặc gỡ trình duyệt là mất sổ. Hãy sao lưu định kỳ.')),
    h('div', { class: 'actions start' }, backupButtons({ cls: 'primary' })),
    isIosTab() && h('div', { class: 'ios-help' }, h('h3', {}, t('Đưa sổ lên Màn hình chính để khỏi mất dữ liệu')), h('p', {}, iosWarning()), iosSteps(total > 0)),
    local && persistRow(state));
}

/* ---------- Khôi phục ---------- */
/** Nút chọn file: ô file thật nằm trong nhãn, vì chữ "Choose File" của trình duyệt theo ngôn ngữ của máy. */
function filePicker(label, accept, onpick, cls = '') {
  const input = h('input', { type: 'file', class: 'sr', accept });
  input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; if (f) onpick(f); });
  return h('label', { class: `btn file ${cls}` }, input, label);
}

async function restoreFrom(pick) {
  const text = await pick.text().catch(() => '');
  const info = describeBackup(text);
  if (!info) { toast(t('Đây không phải file sao lưu của Sổ Chi Tiêu.'), 'bad'); return; }
  const now = await api.transactions({ limit: 1 }).catch(() => null);
  // Sổ trống hẳn (cả thùng rác, ví, định kỳ) thì không có gì để mất, khỏi bắt đánh dấu.
  const fresh = now?.total === 0 && await Promise.all([api.trash(), api.recurring(), api.wallets()])
    .then(([trash, rules, wallets]) => !trash.total && !rules.length && wallets.length < 2, () => false);
  const line = (label, value) => [h('dt', {}, label), h('dd', {}, value)];
  let counts;
  const done = await confirmDialog({
    title: fresh ? t('Mở sổ từ file này?') : t('Thay toàn bộ dữ liệu hiện tại?'),
    message: [
      h('dl', { class: 'facts' }, line(t('File'), pick.name), info.made && line(t('Ngày sao lưu'), dateText(iso(info.made))),
        line(t('Giao dịch'), num(info.transactions)),
        info.from && line(t('Khoảng ngày'), info.from === info.to ? dateText(info.from) : t('{from} đến {to}', { from: dateText(info.from), to: dateText(info.to) })),
        line(t('Danh mục', { n: 2 }), num(info.categories)), line(t('Hạn mức'), num(info.budgets)),
        info.wallets > 1 && line(t('Ví', { n: 2 }), num(info.wallets)), info.recurring > 0 && line(t('Khoản định kỳ'), num(info.recurring)), info.trash > 0 && line(t('Trong thùng rác'), num(info.trash))),
      !info.transactions && h('p', { class: 'warn-text' }, t('File này không có giao dịch nào.')),
      fresh ? h('p', {}, t('Danh mục và hạn mức hiện có sẽ được thay bằng nội dung file này.')) : [h('p', {}, now && `${t('Sổ hiện tại có {n} giao dịch.', { n: now.total })} `,
        t('Mọi giao dịch, ví, danh mục, hạn mức và khoản định kỳ đang có sẽ bị xoá và thay bằng nội dung file này. Không hoàn tác được.')),
      h('p', {}, t('Nên giữ lại một bản của dữ liệu hiện tại trước.')), h('div', { class: 'actions start' }, backupButtons())]],
    consent: fresh ? undefined : t('Tôi hiểu dữ liệu hiện tại sẽ bị thay thế'),
    confirmLabel: fresh ? t('Khôi phục') : t('Thay bằng file này'), busyLabel: t('Đang khôi phục…'), safe: fresh,
    action: async () => { counts = await holdBook(() => api.restore(text)); },
  });
  if (!done) return;
  // Dữ liệu vừa khôi phục đang nằm trong chính file đó, nên lần sao lưu gần nhất là ngày của file.
  setLastBackup(info.made && info.made <= new Date() ? info.made.toISOString() : '');
  askToPersist();
  await runDue({ force: true }).catch(console.error); // file cũ có thể có khoản định kỳ đã đến hạn
  toast(t('Đã khôi phục {tx} giao dịch, {cat} danh mục, {bud} hạn mức.', { tx: num(info.transactions), cat: num(counts.categories), bud: num(counts.budgets) }));
  replaced();
}
export const restorePicker = (label, cls = '') => filePicker(label, '.json,.txt,application/json,text/plain', restoreFrom, cls);

const restoreSection = () => h('section', { class: 'card' }, h('h2', {}, t('Khôi phục từ file sao lưu')),
  h('p', {}, t('Dùng khi đổi máy, đổi trình duyệt, hoặc muốn quay lại một bản cũ.'), ' ', t('Bạn sẽ xem trước nội dung file rồi mới quyết định.')),
  h('div', { class: 'actions start' }, restorePicker(t('Chọn file…'))));

/* ---------- CSV ---------- */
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
    h('p', {}, t('Mở được bằng Excel hoặc Google Sheets. Để trống ngày nếu muốn xuất tất cả.'),
      manyWallets() && ` ${t('File có cột ví, nhưng không có số dư ban đầu; muốn chuyển cả sổ thì dùng file sao lưu.')}`),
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

const statementSection = () => h('section', { class: 'card' }, h('h2', {}, t('Nhập sao kê ngân hàng')),
  h('p', {}, t('Lấy giao dịch từ file sao kê tải về hoặc tin nhắn biến động số dư. File được đọc trong máy này, và bạn xem trước mọi khoản.')),
  h('div', { class: 'actions start' }, h('a', { class: 'btn', href: '#/nhap-sao-ke' }, t('Nhập sao kê…'))));

function importSection() {
  const err = errorBox();
  const pick = filePicker(t('Chọn file…'), '.csv,text/csv', async (file) => {
    if (pick.classList.contains('busy')) return; // CSV không chống trùng, nên không để hai lượt nhập chạy chồng nhau
    pick.classList.add('busy');
    err.hidden = true;
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); } catch {
      showErrors({}, err, {}, t('File không phải mã hoá UTF-8. Trong Excel, chọn lưu dạng “CSV UTF-8”.'));
      pick.classList.remove('busy');
      return;
    }
    try {
      const res = await holdBook(() => api.importCsv(text));
      if (res.imported) askToPersist();
      lastImport = { name: file.name, ...res };
      toast(t('Đã nhập {ok} dòng, bỏ qua {bad} dòng.', { ok: num(res.imported), bad: num(res.skipped) }), res.imported ? 'ok' : 'bad');
      changed();
    } catch (e) { showErrors({}, err, e.fields, e.message); } finally { pick.classList.remove('busy'); }
  });
  const many = manyWallets();
  return h('section', { class: 'card' }, h('h2', {}, t('Nhập CSV')),
    h('p', {}, t('Dòng đầu phải là tên cột, giống file xuất ra. Danh mục chưa có sẽ được tạo thêm. Nhập cùng một file hai lần sẽ bị trùng khoản.')),
    many && h('p', {}, t('Cột wallet là tên ví, để trống thì vào ví đầu tiên; ví chưa có sẽ được tạo thêm. Chuyển khoản ghi ví đến ở cột to_wallet và để trống danh mục.')),
    h('pre', { class: 'sample', tabindex: '0', 'aria-label': t('Ví dụ định dạng CSV') }, many
      ? `date,type,category,amount,note,wallet,to_wallet\n2026-01-15,expense,${t('Ăn uống')},45000,${t('Cơm trưa')},${t('Tiền mặt')},\n2026-01-16,transfer,,2000000,${t('Rút tiền ATM')},${t('Ngân hàng')},${t('Tiền mặt')}`
      : `date,type,category,amount,note\n2026-01-15,expense,${t('Ăn uống')},45000,${t('Cơm trưa')}\n2026-01-31,income,${t('Lương')},16000000,`),
    err, h('div', { class: 'actions start' }, pick), importResult());
}

/** Sổ được nâng cấp từ bản cũ còn giữ một file sao lưu của lúc trước nâng cấp. */
function upgradeSection(blob) {
  return blob && h('section', { class: 'card' }, h('h2', {}, t('Bản trước khi nâng cấp')),
    h('p', {}, t('Lúc lên phiên bản mới, sổ đã giữ lại nguyên dữ liệu cũ. Nếu thấy số liệu khác đi, tải về để đối chiếu hoặc khôi phục.')),
    h('div', { class: 'actions start' }, button(t('Tải bản trước nâng cấp'), () => download(blob, `sochitieu-truoc-nang-cap-${today()}.json`), '', { id: 'd-before' })));
}

function wipeSection() {
  if (!api.wipe) return null;
  return h('section', { class: 'card wipe' }, h('h2', {}, t('Xoá sạch dữ liệu')),
    h('p', {}, t('Xoá mọi giao dịch, ví, danh mục, hạn mức và khoản định kỳ trong trình duyệt này rồi bắt đầu lại với danh mục mặc định.')),
    h('div', { class: 'actions start' }, button(t('Xoá sạch…'), async () => {
      const done = await confirmDialog({
        title: t('Xoá sạch dữ liệu?'), message: h('p', {}, t('Không hoàn tác được. Nếu còn cần, hãy tải file sao lưu trước.')),
        consent: t('Tôi hiểu toàn bộ sổ sẽ bị xoá'), confirmLabel: t('Xoá sạch'), action: () => holdBook(api.wipe),
      });
      if (done) { lastImport = null; forgetBank(); setLastBackup(''); toast(t('Đã xoá sạch dữ liệu.')); replaced(); }
    }, 'danger-text')));
}

export async function data() {
  const head = h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Sao lưu và dữ liệu')));
  if (inSample()) {
    return h('div', { class: 'narrow' }, head, h('section', { class: 'card' },
      h('p', {}, t('Bạn đang ở sổ mẫu nên không có gì để sao lưu. Mở sổ của bạn để sao lưu, khôi phục hoặc xuất dữ liệu.')),
      h('div', { class: 'actions start' }, button(t('Mở sổ của tôi'), closeSample, 'primary'))));
  }
  const [state, any, , before] = await Promise.all([api.mode === 'local' ? persisted() : null, api.transactions({ limit: 1 }), tryWallets(), api.beforeUpgrade?.().catch(() => null)]);
  return h('div', { class: 'narrow stack' }, head, whereSection(state, any.total), restoreSection(), statementSection(), exportSection(), importSection(), upgradeSection(before), wipeSection());
}
