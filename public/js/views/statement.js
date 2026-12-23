// Nhập sao kê ngân hàng: chọn file hoặc dán tin -> chọn ví -> (ghép cột tay) -> xem trước -> ghi cả lô -> hoàn tác được.
// Trạng thái nằm ngoài DOM, theo từng sổ: đổi ngôn ngữ, sang màn hình khác rồi quay lại, hay tab khác vừa ghi gì đó đều không làm mất việc đang làm.
import { api, inSample } from '../api.js';
import { holdBook } from '../booklock.js';
import { batchReader, checkKeys, commit, loadBook, undoBatch } from '../bank/commit.js';
import { createGuess, createMemory, forgetBank } from '../bank/learn.js';
import { mapper } from '../bank/mapper.js';
import { readStatement } from '../bank/reader.js';
import { review } from '../bank/review.js';
import { buildRows, edgeBalances, messageKeys, toImport } from '../bank/rows.js';
import { bankName, errorInfo, messageReason } from '../bank/texts.js';
import { defaultCategoryIds } from '../core.js';
import { h, icon } from '../dom.js';
import { dateText, money, num, shiftDate, today } from '../format.js';
import { t } from '../i18n.js';
import { href } from '../nav.js';
import { askToPersist } from '../persist.js';
import { settings } from '../settings.js';
import { LIMITS, parseBankMessages } from '../statement/index.js';
import { allCategories, changed, ensureWallets, loadCategories, recent, wallet } from '../store.js';
import { busy, button, errorBox, errorText, field, showErrors, toast } from '../ui.js';
import { dayGroups, spentIn } from './rows.js';

const PAGE = 50;
const sessions = new WeakMap(); // mỗi sổ (sổ thật, sổ mẫu) một phiên riêng
const fresh = () => ({ step: 'start', source: 'file', ui: { filter: 'all', q: '', page: 1, open: new Set() }, consent: false, job: null });
/** Phiên của sổ đang mở. `batches`, `undone`, `memory` sống tới khi đóng trang; phần còn lại bị thay khi bắt đầu file mới. */
function session() {
  if (!sessions.has(api)) sessions.set(api, { ...fresh(), book: api, batches: [], undone: new Set(), memory: createMemory({ persist: !inSample() }) });
  return sessions.get(api);
}
let s = null;
let root = null;

const heading = () => root?.querySelector('#bank-step') ?? document.querySelector('#view h1');
/** Vẽ lại bước hiện tại. Đổi bước thì cuộn lên đầu và đưa tiêu điểm tới tên bước, để trình đọc màn hình biết đã sang bước khác. */
function paint({ move = true } = {}) {
  if (!root || s.book !== api) return;
  const focused = document.activeElement?.id;
  root.replaceChildren(STEPS[s.step]());
  if (!root.isConnected) return;
  if (move) { window.scrollTo(0, 0); heading()?.focus({ preventScroll: true }); } else if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}
const goto = (step, more = {}) => { Object.assign(s, more, { step }); paint(); };
function reset() {
  s.job?.cancel();
  // Quên sạch nội dung file; chỉ giữ lịch sử và những gì đã học.
  for (const key of ['file', 'first', 'result', 'messages', 'rejected', 'rows', 'walletId', 'options', 'chosen', 'error', 'problem', 'wallets', 'text', 'last', 'progress', 'back', 'sheet', 'run', 'walletUid']) delete s[key];
  Object.assign(s, fresh());
}
const restart = () => { reset(); paint(); };

/* ---------- Đọc file ---------- */
/** Sửa thẳng thanh đang hiện, không vẽ lại cả bước. */
function showProgress(part) {
  const bar = document.getElementById('bank-progress');
  if (bar) bar.value = part;
}
/** Chạy một việc đọc; huỷ hoặc bị việc mới hơn thay thì trả null. */
async function read(options, { quiet = false } = {}) {
  s.job?.cancel();
  const job = (s.job = readStatement(s.file.bytes, { ...options, today: today() }, showProgress));
  const mine = s;
  if (!quiet) goto('reading');
  try {
    const result = await job.done;
    return mine.job === job ? result : null;
  } catch (e) {
    if (e.name === 'AbortError' || mine.job !== job) { if (quiet) throw new DOMException('cancelled', 'AbortError'); return null; }
    // Cách ghép đã nhớ không còn dùng được: bỏ nó và dò lại.
    if (e.code === 'INVALID_MAPPING' && options.savedMappings && !options.mapping) {
      s.memory.dropMaps();
      mine.job = null;
      return await read({ ...options, savedMappings: undefined }, { quiet });
    }
    if (quiet) throw e;
    if (e.code === 'INTERNAL') console.error(e, e.cause);
    fail(e.code, e.detail);
    return null;
  } finally { if (mine.job === job) mine.job = null; }
}
const fail = (code, detail) => goto('error', { error: { code, detail } });

async function openFile(file) {
  if (!file) return;
  reset();
  const mine = (s.file = { name: file.name, bytes: null }); // bấm Huỷ hoặc chọn file khác thì `s.file` đổi, việc dở của file này phải dừng
  if (!file.size) { fail('EMPTY_FILE'); return; }
  if (file.size > LIMITS.file) { fail('TOO_LARGE', { what: 'file' }); return; }
  goto('reading');
  const bytes = await file.arrayBuffer().catch(() => null);
  if (s.file !== mine) return;
  if (!bytes) { fail('CORRUPT_FILE'); return; }
  mine.bytes = new Uint8Array(bytes);
  const first = await read({ fileName: file.name, savedMappings: s.memory.maps() });
  if (!first) return;
  s.first = first;
  if (first.status === 'empty') { goto('empty'); return; }
  // Chưa hiểu file thì ghép cột trước đã: đừng bắt chọn ví cho một file có khi không dùng được.
  if (first.status === 'mapping') { goto('map', { result: first, back: 'start' }); return; }
  goto('wallet');
}
function openText(text) {
  const list = parseBankMessages(text);
  const good = list.filter((m) => m.ok);
  if (!good.length) return list;
  reset();
  Object.assign(s, { source: 'text', text, rejected: list.filter((m) => !m.ok), messages: good.map((m) => ({ ...m, date: m.date ?? today(), guessedDate: !m.date })) });
  s.first = { bank: good.find((m) => m.bank)?.bank ?? null, account: good.find((m) => m.account)?.account ?? null };
  goto('wallet');
  return null;
}

/* ---------- Sau khi biết ví ---------- */
/** Đọc lại với `account` cố định theo ví để khoá chống trùng ổn định giữa các kỳ và các kiểu file. */
async function withWallet(id) {
  await ensureWallets();
  s.walletId = id;
  s.walletUid = wallet(id).uid;
  s.consent = false;
  if (s.source === 'text') { await compare(); return; }
  s.options = { fileName: s.file.name, account: `wallet:${wallet(id).uid}`, savedMappings: s.memory.maps(), sheet: s.sheet };
  await accept(await read(s.chosen ? { ...s.options, mapping: s.chosen } : s.options));
}
async function accept(result) {
  if (!result) return;
  s.result = result;
  if (result.status === 'mapping') { goto('map', { back: 'wallet' }); return; }
  if (!result.transactions.length) { goto('empty'); return; }
  await compare();
}
const breath = () => new Promise((ok) => setTimeout(ok));
/** So với sổ rồi dựng các dòng xem trước. */
async function compare({ keep = false, move = true } = {}) {
  const run = (s.run = {});
  if (!keep) goto('reading');
  try {
    await ensureWallets();
    const txs = s.source === 'text' ? messageKeys(s.messages, wallet(s.walletId).uid) : s.result.transactions;
    const dates = txs.reduce((r, x) => [x.date < r[0] ? x.date : r[0], x.date > r[1] ? x.date : r[1]], ['9999', '0000']);
    const [{ existing, deleted }, book, past, wallets] = await Promise.all([
      checkKeys(api, txs.map((x) => x.key)), loadBook(api, shiftDate(dates[0], -1), shiftDate(dates[1], 1)), recent(), ensureWallets(), loadCategories(),
    ]);
    if (s.run !== run) return;
    const categories = allCategories();
    const unsure = ['expense', 'income'].map((type) => otherCategory(type)?.id).filter(Boolean);
    const guess = createGuess({ learned: s.memory.learned(), categories, past, unsure });
    await breath(); // dựng dòng rồi vẽ: hai việc nặng, đừng dồn vào một nhịp
    if (s.run !== run) return;
    const rows = buildRows(txs, { wallet: s.walletId, existing, deleted, undone: s.undone, book, guess });
    // Dán tin: đổi ngày hoặc chiều tiền thì so lại, nhưng giữ những gì người dùng đã chọn cho các dòng khác.
    if (keep) for (const [i, old] of s.rows.entries()) if (old.type === rows[i].type && ['user', 'group'].includes(old.how)) Object.assign(rows[i], { choice: old.choice, how: old.how });
    await breath();
    if (s.run !== run) return;
    Object.assign(s, { rows, wallets, bookKnown: book !== null, step: 'review', problem: '' });
    paint({ move });
  } catch (e) {
    if (s.run !== run) return;
    if (e.name !== 'ApiError') console.error(e);
    goto('trouble', { error: { message: e.message } });
  }
}
/** Danh mục "Khác" thật sự; người dùng đã xoá nó thì trả null chứ không lấy đại danh mục cuối. */
function otherCategory(type) {
  const list = allCategories().filter((c) => c.type === type);
  const id = defaultCategoryIds(allCategories())[type === 'income' ? 'income' : 'other'];
  return list.find((c) => c.id === id) ?? list.find((c) => c.name === (type === 'income' ? t('Thu khác') : t('Khác'))) ?? null;
}
async function ensureOther(type) {
  const found = otherCategory(type);
  if (found) return found.id;
  const income = type === 'income';
  const made = await api.createCategory({ type, name: income ? t('Thu khác') : t('Khác'), color: '#64748b', icon: income ? '💵' : '📦' });
  await loadCategories();
  return made.id;
}

/* ---------- Ghi vào sổ ---------- */
/** Khôi phục file sao lưu hoặc xoá sạch (kể cả từ tab khác) làm mã ví, mã khoản đang nhớ trỏ sang thứ khác. `uid` của ví thì không bao giờ trùng. */
const sameBook = (book, id, uid) => async () => (await book.wallets()).some((w) => w.id === id && w.uid === uid);
const sayReplaced = () => toast(t('Sổ đã được thay bằng dữ liệu khác nên không làm tiếp được với lô này.'), 'bad');
async function save() {
  const mine = s;
  const book = api;
  const same = sameBook(book, s.walletId, s.walletUid);
  const chosen = s.rows.filter((r) => r.on && r.state !== 'live');
  const need = new Set(chosen.filter((r) => !r.choice && !r.merge).map((r) => r.type));
  goto('saving', { progress: null, problem: '' });
  let done;
  try {
    done = await holdBook(async () => {
      const fallback = {};
      for (const type of need) {
        if (!await same()) throw Object.assign(new Error('Sổ đã được thay.'), { code: 'BOOK_CHANGED' });
        fallback[type] = await ensureOther(type);
      }
      mine.fallback = fallback;
      return commit(book, mine.walletId, toImport(mine.rows, mine.walletId, fallback), (n, all) => { mine.progress = { n, all }; if (mine === s && s.step === 'saving') tellSaving(); }, same);
    });
  } catch (e) {
    if (e.code === 'BOOK_CHANGED') { sayReplaced(); if (mine === s) restart(); else mine.step = 'start'; changed(); return; }
    if (e.name !== 'ApiError') console.error(e);
    if (e.left) addBatch(mine, { ids: e.left.ids, changes: e.left.changes, imported: e.left.ids.length, partial: true });
    mine.problem = `${e.left ? t('Ghi dở dang rồi gặp lỗi. Phần đã ghi nằm trong mục “Đã nhập trong phiên này”; hãy bấm Hoàn tác ở đó rồi nhập lại.') : t('Chưa nhập được. Sổ vẫn như trước khi bấm Nhập.')} ${errorText(e)}`;
    // Khoá của phần đã ghi rồi gỡ vẫn được sổ ghi nhớ, nên lần bấm lại phải nói rõ là nhập lại; khoá đang có giao dịch thì vẫn được bỏ qua.
    if (e.code !== 'BUSY') for (const r of chosen) { r.force = true; if (!e.left) mine.undone.add(r.tx.key); }
    mine.step = 'review';
    if (mine === s) paint();
    changed();
    return;
  }
  remember(chosen);
  const live = mine.rows.filter((r) => r.state === 'live').length;
  const loose = {};
  for (const type of need) loose[type] = { id: mine.fallback[type], n: chosen.filter((r) => r.type === type && !r.choice && !r.merge).length };
  const batch = addBatch(mine, { ...done, already: done.skipped + live, left: mine.rows.length - chosen.length - live, loose });
  for (const r of chosen) mine.undone.delete(r.tx.key);
  const { closing } = mine.source === 'file' ? edgeBalances(mine.result) : { closing: null };
  mine.last = { id: batch.id, closing, to: batch.to };
  // Không giữ nội dung sao kê trong bộ nhớ khi đã xong việc.
  for (const key of ['file', 'result', 'messages', 'rejected', 'rows', 'text', 'first']) delete mine[key];
  askToPersist();
  mine.step = 'done';
  if (mine === s) paint();
  changed();
}
let serial = 0;
function addBatch(mine, info) {
  const dates = mine.rows.filter((r) => r.on && r.state !== 'live').map((r) => r.tx.date).sort();
  const batch = { id: ++serial, name: mine.file?.name ?? t('Tin nhắn đã dán'), wallet_id: mine.walletId, uid: mine.walletUid, from: dates[0], to: dates.at(-1), keys: mine.rows.filter((r) => r.on).map((r) => r.tx.key), at: new Date(), undone: false, ...info };
  mine.batches.unshift(batch);
  return batch;
}
/** Chỉ học sau khi đã nhập thật, từ những gì chính người dùng chọn. */
function remember(chosen) {
  const uid = new Map(allCategories().map((c) => [c.id, c.uid]));
  const learned = new Map();
  for (const r of chosen) if (r.group && ['group', 'learned'].includes(r.how) && r.choice?.cat && uid.get(r.choice.cat)) learned.set(r.group, uid.get(r.choice.cat));
  if (learned.size) s.memory.learn([...learned]);
  // Nhóm chỉ có một dòng thì chọn cho dòng đó cũng là chọn cho người nhận đó.
  const lone = chosen.filter((r) => r.how === 'user' && r.group && r.choice?.cat && s.rows.filter((x) => x.group === r.group).length === 1);
  if (lone.length) s.memory.learn(lone.map((r) => [r.group, uid.get(r.choice.cat)]));
  if (s.source === 'file' && s.result.mapping.source === 'user') s.memory.saveMap(s.result.mapping);
  s.memory.saveWallet(s.first, wallet(s.walletId)?.uid);
}

async function undo(batch, btn) {
  const err = await busy(btn, t('Đang hoàn tác…'), async () => {
    try {
      await holdBook(() => undoBatch(api, batch, sameBook(api, batch.wallet_id, batch.uid)));
      return null;
    } catch (e) {
      if (e.code === 'BOOK_CHANGED') { sayReplaced(); s.batches = s.batches.filter((b) => b !== batch); return 'gone'; }
      if (e.name !== 'ApiError') console.error(e);
      return e;
    }
  });
  if (err === undefined) return; // đang chạy rồi
  if (err === 'gone') { changed(); return; }
  if (err) { toast(`${t('Chưa hoàn tác xong. Bấm lại để tiếp tục.')} ${errorText(err)}`, 'bad'); changed(); return; }
  batch.undone = true;
  for (const key of batch.keys) s.undone.add(key);
  toast(t('Đã hoàn tác. Các khoản vừa nhập nằm trong thùng rác.'));
  changed();
}

/* ---------- Các bước ---------- */
const title = (text) => h('h2', { tabindex: '-1', id: 'bank-step' }, text);
const crumbs = (...actions) => h('div', { class: 'actions start' }, actions);

function dropZone() {
  const input = h('input', { type: 'file', class: 'sr', id: 'bank-file' }); // không lọc đuôi file: chọn nhầm PDF hay .xls thì có trang chỉ cách khắc phục
  input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; openFile(f); });
  const zone = h('div', { class: 'bank-drop' }, h('p', { class: 'keys-only' }, t('Kéo file sao kê vào đây, hoặc')), h('label', { class: 'btn file primary' }, input, t('Chọn file sao kê…')), h('p', { class: 'hint' }, t('File Excel (.xlsx) hoặc CSV tải từ ngân hàng hay ví điện tử.')));
  return zone;
}
/** Thả file ở đâu trên màn hình cũng nhận; nếu không chặn, trình duyệt sẽ rời ứng dụng để mở file đó. */
function acceptDrops(node) {
  const has = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  let depth = 0;
  const mark = (on) => node.classList.toggle('dropping', on);
  node.addEventListener('dragenter', (e) => { if (has(e)) { e.preventDefault(); depth++; mark(s.step === 'start'); } });
  node.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) mark(false); });
  node.addEventListener('dragover', (e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = ['start', 'error', 'empty', 'done'].includes(s.step) ? 'copy' : 'none'; } });
  node.addEventListener('drop', (e) => {
    if (!has(e)) return;
    e.preventDefault();
    depth = 0;
    mark(false);
    if (settings.currency !== 'VND' || !['start', 'error', 'empty', 'done'].includes(s.step)) return;
    if (e.dataTransfer.files.length > 1) toast(t('Mỗi lần nhập một file. Đang đọc file đầu tiên.'));
    openFile(e.dataTransfer.files[0]);
  });
}

function pasteBox() {
  const area = h('textarea', { rows: '5', id: 'bank-text', autocomplete: 'off', spellcheck: 'false' }, s.text ?? '');
  area.addEventListener('input', () => { s.text = area.value; });
  const f = field(t('Tin nhắn biến động số dư'), area, { hint: t('Dán một hoặc nhiều tin, mỗi tin cách nhau một dòng trống.') });
  const form = h('form', { class: 'stack', novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const bad = openText(area.value);
    if (!bad) return;
    f.setError(bad.length ? [...new Set(bad.map((m) => messageReason(m.reason)))].slice(0, 3).join(' ') : t('Dán nội dung tin nhắn vào ô này trước.'));
    f.focus();
  } }, f.el, h('div', { class: 'actions start' }, h('button', { type: 'submit', class: 'btn' }, t('Đọc tin nhắn'))));
  return h('section', { class: 'card' }, h('h2', {}, t('Hoặc dán tin nhắn ngân hàng')), form);
}

function helpSection() {
  const forget = s.memory.size() > 0 && !inSample() && button(t('Quên những gì đã nhớ'), () => { forgetBank(); toast(t('Đã quên danh mục theo người nhận, cách ghép cột và ví theo tài khoản.')); paint({ move: false }); }, 'quiet', { id: 'bank-forget' });
  return h('details', { class: 'card bank-help', open: matchMedia('(min-width: 72rem)').matches }, h('summary', {}, h('h2', {}, t('Ngân hàng của bạn chưa đọc được?'))),
    h('p', {}, h('b', {}, t('Nói thật:')), ' ', t('phần đọc sao kê mới chỉ được thử với file mô phỏng, chưa thử với file thật của ngân hàng nào. Vì vậy sổ luôn cho bạn xem trước và hoàn tác.')),
    h('ul', { class: 'bank-list-plain' },
      h('li', {}, h('b', {}, t('Đã biết bố cục file:')), ' Vietcombank, MB, BIDV, Techcombank, MoMo.'),
      h('li', {}, h('b', {}, t('Chưa biết bố cục, ứng dụng tự dò cột:')), ' VietinBank, Agribank, ACB, TPBank, VPBank, Sacombank…'),
      h('li', {}, h('b', {}, t('Dò không ra:')), ' ', t('bạn tự chỉ cột ngày và cột tiền một lần, sổ nhớ cho lần sau.'))),
    h('h3', {}, t('Muốn giúp ngân hàng của bạn được đọc tốt hơn?')),
    h('ol', { class: 'steps' },
      h('li', {}, t('Chép file sao kê ra một bản khác, xoá bớt chỉ để lại vài dòng.')),
      h('li', {}, t('Thay tên, số tài khoản, nội dung và số tiền bằng chữ và số bịa. Giữ nguyên tên cột và cách viết ngày, số.')),
      h('li', {}, t('Gửi bản đã che đó cho người làm dự án qua trang mã nguồn của Sổ Chi Tiêu.'))),
    h('p', { class: 'hint' }, t('Ứng dụng không tự gửi gì cả. Đừng gửi file gốc.')),
    forget && h('div', { class: 'actions start' }, forget));
}

const sizeOf = (b) => b.imported + (b.merged ?? 0);
function historySection(except) {
  const list = s.batches.filter((b) => b !== except);
  if (!list.length) return null;
  return h('section', { class: 'card stack' }, h('h2', {}, t('Đã nhập trong phiên này')), h('ul', { class: 'bank-history' }, list.map((b) => {
    const back = button(t('Hoàn tác cả lô'), () => undo(b, back), '', { id: `bank-undo-${b.id}`, 'aria-label': t('Hoàn tác cả lô {name}', { name: b.name }) });
    return h('li', {}, h('div', { class: 'grow' }, h('p', {}, h('b', {}, b.name)),
      h('p', { class: 'hint' }, `${t('{count} khoản', { count: num(sizeOf(b)), n: sizeOf(b) })}, ${wallet(b.wallet_id)?.name ?? ''}, ${dateText(b.from)} – ${dateText(b.to)}`)),
    b.undone ? h('p', { class: 'hint' }, t('Đã hoàn tác')) : h('div', { class: 'actions start' }, sizeOf(b) > 0 && h('a', { class: 'btn quiet', href: href('nhap-sao-ke', { lo: b.id }) }, t('Xem')), back));
  })), h('p', { class: 'hint' }, t('Danh sách này mất khi bạn đóng hoặc tải lại trang.')));
}

const start = () => {
  if (settings.currency !== 'VND') {
    return h('div', { class: 'stack' }, h('section', { class: 'card stack' }, title(t('Sao kê chỉ nhập được vào sổ tiền đồng')),
      h('p', {}, t('Sổ đang dùng {currency}, còn sao kê ngân hàng Việt Nam ghi bằng đồng. Nhập vào thì 50.000 đồng sẽ thành 50.000 {currency}.', { currency: settings.currency })),
      crumbs(h('a', { class: 'btn', href: '#/cai-dat' }, t('Mở Cài đặt')))), historySection());
  }
  return h('div', { class: 'bank-start' }, h('div', { class: 'stack' },
    h('section', { class: 'card stack' }, title(t('Chọn file sao kê')),
      h('p', { class: 'bank-private' }, icon('phone'), h('span', {}, h('b', {}, t('File được đọc ngay trong máy này, không gửi đi đâu.')), ' ', t('Bạn xem trước mọi khoản rồi mới quyết định nhập.'),
        api.mode === 'server' && ` ${t('Các khoản bạn chọn được ghi vào sổ trên máy chạy Sổ Chi Tiêu.')}`)),
      dropZone(), h('p', { class: 'hint' }, t('Phần này mới được thử với file mô phỏng, chưa với file thật của ngân hàng. Hãy xem kỹ bản xem trước.'))), pasteBox()),
  h('div', { class: 'stack' }, historySection(), helpSection()));
};

const reading = () => {
  const wait = h('p', { class: 'hint' }, t('Đang đọc…'));
  setTimeout(() => { if (wait.isConnected) wait.textContent = t('File lớn nên cần thêm vài giây. Bạn vẫn dùng được các màn hình khác.'); }, 2500);
  return h('section', { class: 'card stack bank-wait' }, title(s.source === 'text' ? t('Đang so với sổ của bạn') : t('Đang đọc {name}', { name: s.file?.name ?? '' })),
    h('progress', { id: 'bank-progress', 'aria-label': t('Đang đọc…') }), h('div', { role: 'status' }, wait), crumbs(button(t('Huỷ'), restart, '', { id: 'bank-cancel' })));
};

const errorStep = () => {
  const info = errorInfo(s.error.code, s.error.detail);
  return h('div', { class: 'stack' }, h('section', { class: 'card stack bank-error' }, h('p', { class: 'hint' }, s.file?.name), title(info.title), h('p', {}, info.text),
    info.steps && h('ol', { class: 'steps' }, info.steps.map((x) => h('li', {}, x))), info.note && h('p', { class: 'hint' }, info.note),
    h('p', { class: 'hint' }, t('Chưa có gì được ghi vào sổ.')),
    h('div', { class: 'actions start' }, dropZoneButton(t('Chọn file khác…')), button(t('Quay lại'), restart, 'quiet'))));
};
/** Lỗi của sổ (mất máy chủ, hết bộ nhớ…) chứ không phải của file: file vẫn còn đó để thử lại. */
const trouble = () => h('section', { class: 'card stack', role: 'alert' }, title(t('Chưa so được với sổ')), h('p', {}, s.error.message),
  crumbs(button(t('Thử lại'), () => compare(), 'primary'), button(t('Quay lại'), restart, 'quiet')));
function dropZoneButton(label) {
  const input = h('input', { type: 'file', class: 'sr' });
  input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; openFile(f); });
  return h('label', { class: 'btn file primary' }, input, label);
}
const empty = () => h('section', { class: 'card stack' }, title(t('Kỳ này không có giao dịch')),
  h('p', {}, t('Ứng dụng đọc được bảng trong {name} nhưng không thấy giao dịch nào.', { name: s.file?.name ?? '' })), h('p', { class: 'hint' }, t('Nếu bạn biết chắc là có, hãy tự chỉ cột ngày và cột tiền.')),
  h('div', { class: 'actions start' }, dropZoneButton(t('Chọn file khác…')), button(t('Tự ghép cột'), () => goto('map', { result: s.result ?? s.first, back: 'start' })), button(t('Quay lại'), restart, 'quiet')));

/* ---------- Chọn ví ---------- */
const TYPES = () => [['bank', t('Ngân hàng'), '🏦', '#0ea5e9'], ['ewallet', t('Ví điện tử'), '📱', '#ec4899'], ['card', t('Thẻ'), '💳', '#8b5cf6'], ['other', t('Khác'), '👛', '#64748b']];
function walletStep() {
  const box = h('div', {}, h('p', { class: 'hint', role: 'status' }, t('Đang mở…')));
  ensureWallets().then((all) => {
    const info = s.first;
    const usable = all.filter((w) => !w.archived);
    const label = bankName(info.bank);
    const last = usable.find((w) => w.uid === s.memory.walletOf(info));
    const like = last ?? usable.find((w) => label && w.name.toLowerCase().includes(label.toLowerCase()));
    const list = like ? [like, ...usable.filter((w) => w !== like)] : usable;
    const err = errorBox();
    const name = h('input', { type: 'text', maxlength: '50', autocomplete: 'off', value: usable.some((w) => w.name === label) ? '' : label });
    const type = h('select', {}, TYPES().map(([v, l]) => h('option', { value: v }, l)));
    type.value = ['momo', 'zalopay'].includes(info.bank) ? 'ewallet' : 'bank';
    const { opening } = s.source === 'file' && info.transactions ? edgeBalances(info) : { opening: null };
    const seed = opening !== null && Math.abs(opening) <= 1e12 && h('input', { type: 'checkbox', checked: true });
    const fields = { name: field(t('Tên ví'), name), type: field(t('Loại'), type) };
    const make = h('button', { type: 'submit', class: 'btn primary' }, t('Tạo ví và tiếp tục'));
    const form = h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!showErrors(fields, err, name.value.trim() ? {} : { name: t('Đặt tên cho ví, ví dụ Vietcombank.') })) return;
      const [, , glyph, color] = TYPES().find(([v]) => v === type.value);
      try {
        const made = await busy(make, t('Đang lưu…'), () => api.createWallet({ name: name.value.trim(), type: type.value, icon: glyph, color, initial_balance: seed && seed.checked ? opening : 0 }));
        if (!made) return;
        s.step = 'reading';
        changed(); // để danh sách ví ở mọi nơi tải lại
        await withWallet(made.id);
      } catch (x) { showErrors(fields, err, x.fields, x.message); }
    } }, h('div', { class: 'bank-map-options' }, fields.name.el, fields.type.el),
    seed && h('label', { class: 'consent' }, seed, h('span', {}, t('Đặt số dư ban đầu là {amount}', { amount: money(opening) }), h('span', { class: 'hint block' }, t('Đây là số dư ngay trước giao dịch đầu tiên trong file. Nếu sẽ nhập cả các kỳ cũ hơn, hãy nhập kỳ cũ nhất trước.')))),
    err, h('div', { class: 'actions start' }, make));
    box.replaceChildren(h('ul', { class: 'bank-wallets' }, list.map((w) => h('li', {}, h('button', { type: 'button', class: 'btn', id: `bank-w-${w.id}`, onclick: () => withWallet(w.id) },
      h('span', { 'aria-hidden': 'true' }, w.icon), h('span', { class: 'grow cut' }, w.name), w === last ? h('span', { class: 'hint' }, t('Như lần trước')) : h('span', { class: 'hint' }, money(w.balance)), icon('right'))))),
    h('details', { class: 'bank-new', open: !like }, h('summary', {}, t('Tạo ví mới cho sao kê này')), form));
  }, (e) => box.replaceChildren(h('div', { class: 'form-error', role: 'alert' }, e.message)));
  const n = s.source === 'text' ? s.messages.length : s.first.transactions.length;
  const known = [bankName(s.first.bank), s.first.account && t('tài khoản {account}', { account: s.first.account }), n > 0 && t('{count} giao dịch', { count: num(n), n })].filter(Boolean).join(', ');
  return h('section', { class: 'card stack' }, title(s.source === 'text' ? t('Các tin này là của ví nào?') : t('Sao kê này là của ví nào?')),
    h('p', {}, known && `${t('Đọc được: {what}.', { what: known })} `, t('Mỗi ví nên ứng với một tài khoản, để số dư đúng và nhập kỳ sau không bị trùng.')), box, crumbs(button(t('Quay lại'), () => (s.rows ? goto('review') : restart()), 'quiet')));
}

const map = () => mapper({
  result: s.result,
  read: (mapping) => read({ ...s.options, fileName: s.file.name, savedMappings: undefined, sheet: undefined, mapping }, { quiet: true }),
  onback: () => (s.rows ? goto('review') : s.back === 'wallet' ? goto('wallet') : restart()),
  onuse: async (result, mapping) => {
    s.chosen = mapping;
    s.consent = false;
    if (!s.walletId) { s.first = result; goto('wallet'); return; }
    s.result = result;
    await compare();
  },
});

const reviewStep = () => review(s, {
  save,
  remap: () => goto('map', { back: 'review' }),
  changeWallet: () => goto('wallet'),
  cancel: restart,
  flipDates: () => reread({ ...s.result.mapping, dateOrder: s.result.mapping.dateOrder === 'mdy' ? 'dmy' : 'mdy' }),
  readSheet: async (sheet) => {
    s.chosen = null;
    s.sheet = sheet;
    s.consent = false;
    s.options = { ...s.options, sheet };
    await accept(await read(s.options));
  },
  editMessage: async (i, change) => {
    Object.assign(s.messages[i], change);
    await compare({ keep: true, move: false });
  },
});
async function reread(mapping) {
  s.chosen = mapping;
  s.consent = false;
  await accept(await read({ ...s.options, savedMappings: undefined, mapping }));
}

const savingBody = () => {
  const p = s.progress;
  return [h('progress', p?.n ? { max: String(p.all), value: p.n, 'aria-label': t('Đang ghi vào sổ') } : { 'aria-label': t('Đang ghi vào sổ') }),
    h('p', { class: 'hint', role: 'status' }, p?.all > 5000 ? t('{n} trên {all} khoản. Đừng đóng trang này.', { n: num(p.n), all: num(p.all) }) : t('Chờ một chút…'))];
};
const saving = () => h('section', { class: 'card stack bank-wait' }, title(t('Đang ghi vào sổ')), savingBody());
/** Chỉ thay thanh và câu tiến độ: dựng lại cả bước thì tên bước bị đọc lại ở mỗi nhịp. */
function tellSaving() {
  const [bar, text] = savingBody();
  root?.querySelector('.bank-wait progress')?.replaceWith(bar);
  const say = root?.querySelector('.bank-wait [role=status]');
  if (say && say.textContent !== text.textContent) say.textContent = text.textContent;
}

function done() {
  const b = s.batches.find((x) => x.id === s.last?.id);
  if (!b) { reset(); return start(); }
  const back = button(t('Hoàn tác cả lô'), () => undo(b, back), '', { id: 'bank-undo-last' });
  const w = wallet(b.wallet_id);
  const { closing, to } = s.last;
  const loose = Object.entries(b.loose ?? {}).filter(([, x]) => x.n);
  const check = h('p', { class: 'hint' });
  // Chỉ so số dư khi lô này là phần mới nhất của ví; có khoản sau đó thì hai con số vốn khác nhau.
  if (closing !== null && !b.undone) {
    ensureWallets().then(async (all) => {
      const now = all.find((x) => x.id === b.wallet_id);
      const later = await api.transactions({ wallet_id: b.wallet_id, from: shiftDate(to, 1), limit: 1 });
      if (!now || later.total) return;
      check.textContent = now.balance === closing ? t('Số dư ví {wallet} giờ là {amount}, khớp số dư cuối trong file.', { wallet: now.name, amount: money(closing) })
        : t('Số dư ví {wallet} giờ là {amount}, còn trong file là {closing}. Thường là do số dư ban đầu của ví chưa đúng hoặc còn thiếu một kỳ sao kê.', { wallet: now.name, amount: money(now.balance), closing: money(closing) });
    }).catch(() => {});
  }
  return h('div', { class: 'stack' }, h('section', { class: 'card stack' },
    b.undone ? title(t('Đã hoàn tác {name}', { name: b.name })) : [h('h2', { tabindex: '-1', id: 'bank-step', class: 'bank-done' }, h('span', { class: 'mark' }, t('Đã nhập {count} khoản', { count: num(sizeOf(b)), n: sizeOf(b) }))),
      h('p', {}, [t('Vào ví {wallet}.', { wallet: w?.name ?? '' }), b.already > 0 && t('Bỏ qua {count} khoản đã có trong sổ.', { count: num(b.already), n: b.already }), b.left > 0 && t('{count} khoản bạn không chọn.', { count: num(b.left), n: b.left }),
        b.merged > 0 && t('{count} khoản được gộp thành chuyển khoản với ví khác.', { count: num(b.merged), n: b.merged })].filter(Boolean).join(' ')), check,
      h('div', { class: 'actions start' }, sizeOf(b) > 0 && h('a', { class: 'btn primary', href: href('nhap-sao-ke', { lo: b.id }) }, t('Xem các khoản vừa nhập')), back)],
    crumbs(button(t('Nhập file khác'), restart, b.undone ? 'primary' : 'quiet', { id: 'bank-again' }))),
  !b.undone && loose.length > 0 && h('section', { class: 'card stack' }, h('h2', {}, t('Còn khoản chưa phân loại')),
    h('p', {}, t('Dọn lúc nào cũng được: mở danh sách, chọn khoản rồi đổi danh mục. Lần nhập sau sổ sẽ theo lựa chọn của bạn.')),
    h('div', { class: 'actions start' }, loose.map(([type, x]) => h('a', { class: 'btn', href: href('giao-dich', { from: b.from, to: b.to, type, category_id: x.id }) }, type === 'income' ? t('{count} khoản thu', { count: num(x.n), n: x.n }) : t('{count} khoản chi', { count: num(x.n), n: x.n }))))),
  historySection(b));
}
const STEPS = { start: () => start(), reading, error: errorStep, trouble, empty, wallet: walletStep, map, review: reviewStep, saving, done };

/* ---------- Các khoản của một lô ---------- */
async function batchView(b) {
  const next = batchReader(api, { ...b, ids: [...b.ids, ...b.changes.map((c) => c.id)] });
  const items = [];
  const list = h('div', { class: 'card list' });
  const more = button(t('Xem thêm'), () => busy(more, t('Đang mở…'), grow), 'wide');
  async function grow() {
    const got = await next(PAGE);
    items.push(...got.items);
    more.hidden = !got.more;
    // Ngày cuối có thể còn khoản chưa tải nên không ghi tổng của ngày đó.
    list.replaceChildren(items.length ? dayGroups(items, { totalOf: (d, x) => (got.more && d === items.at(-1).date ? null : spentIn(x)) }) : h('p', { class: 'empty' }, t('Không còn khoản nào của lô này trong sổ.')));
  }
  await grow();
  const back = button(t('Hoàn tác cả lô'), () => undo(b, back), '', { id: `bank-undo-${b.id}` });
  return h('div', { class: 'stack' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Các khoản vừa nhập'))),
    h('p', {}, `${b.name}. ${t('{count} khoản', { count: num(sizeOf(b)), n: sizeOf(b) })}, ${dateText(b.from)} – ${dateText(b.to)}.`),
    h('div', { class: 'actions start' }, h('a', { class: 'btn', href: href('nhap-sao-ke') }, t('Quay lại')), !b.undone && back), list, more);
}

export async function statement(params) {
  s = session();
  await Promise.all([loadCategories(), ensureWallets()]);
  const batch = params.lo && s.batches.find((b) => b.id === Number(params.lo));
  if (batch) { root = null; return h('div', { class: 'narrow' }, await batchView(batch)); }
  root = h('div', {});
  const node = h('div', { class: 'bank' }, h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, t('Nhập sao kê'))), root);
  acceptDrops(node);
  paint({ move: false });
  return node;
}
