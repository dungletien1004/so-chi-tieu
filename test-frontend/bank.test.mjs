// Phần nhập sao kê: dựng dòng xem trước, học danh mục, ghi và gỡ cả lô, câu chữ cho mọi mã.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { createLocalApi } from '../public/js/api-local.js';
import { batchReader, checkKeys, commit, loadBook, undoBatch } from '../public/js/bank/commit.js';
import { createGuess, createMemory, forgetBank, partyKey } from '../public/js/bank/learn.js';
import { buildRows, edgeBalances, messageKeys, openGroups, titleOf, toImport, totals } from '../public/js/bank/rows.js';
import { CODES, errorInfo, lockOf, messageReason, reasonText, verdict, warningText } from '../public/js/bank/texts.js';
import { ApiError } from '../public/js/errors.js';
import { memStore } from '../public/js/memstore.js';
import { settings, writeSetting } from '../public/js/settings.js';
import { parseBankMessages, parseStatement } from '../public/js/statement/index.js';
import { csv, xlsx } from './statement-files.mjs';
import { mb, vcb } from './statement-fixtures.mjs';

afterEach(() => { settings.lang = 'vi'; forgetBank(); });
const none = () => null;
const nothing = { existing: new Set(), deleted: new Set(), book: [], guess: none, wallet: 1 };
const tx = (o) => ({ row: 1, date: '2026-10-05', time: null, amount: -50000, description: 'x', rawDescription: 'x', counterparty: '', code: '', balance: null, key: `k${JSON.stringify(o)}`, ...o });
const entry = (o) => ({ id: 1, type: 'expense', date: '2026-10-05', amount: 50000, wallet_id: 1, to_wallet_id: null, category_id: 1, note: '', import_key: null, ...o });
async function book() {
  const api = createLocalApi(memStore());
  await api.init();
  const bank = await api.createWallet({ name: 'VCB', type: 'bank', icon: '🏦', color: '#0ea5e9' });
  const cats = await api.categories();
  return { api, bank: bank.id, food: cats.find((c) => c.name === 'Ăn uống'), other: cats.find((c) => c.name === 'Khác'), income: cats.find((c) => c.name === 'Thu khác') };
}

test('mọi mã trong docs/STATEMENT.md có câu chữ, và câu tiếng Việt đúng như bảng', () => {
  const doc = readFileSync(new URL('../docs/STATEMENT.md', import.meta.url), 'utf8').split('## 7. Gợi ý câu chữ')[1].split('## 9.')[0];
  const rows = [...doc.matchAll(/^\| `([A-Z_0-9]+)`([^|]*)\| ([^|]+) \|/gm)].map((m) => ({ code: m[1], more: m[2], text: m[3] }));
  assert.ok(rows.length > 60);
  const params = { row: 7, expected: 1, actual: 2, closing: 3, count: 4, values: ['Chờ'], from: '2026-01-01', to: '2026-01-31', limit: 256, currency: 'USD', totals: {} };
  const known = [...CODES.errors, ...CODES.warnings, ...CODES.reasons, ...CODES.messages, 'NO_HTML_PARSER'];
  const shape = (s) => new RegExp(`^${s.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '.+')}$`);
  const sections = [doc.split('### Cảnh báo')[0], doc.split('### Cảnh báo')[1].split('### Lý do')[0], doc.split('### Lý do bỏ dòng')[1].split('## 8.')[0], doc.split('## 8.')[1]];
  for (const { code } of rows) assert.ok(known.includes(code), code);
  for (const { code, more, text } of rows) {
    if (code === 'NO_HTML_PARSER') continue; // tự chạy lại ở luồng chính, không bao giờ hiện
    const has = (i) => sections[i].includes(`| \`${code}\`${more}| ${text} |`);
    if (has(0)) assert.equal(errorInfo(code, { kind: /kind: '(\w+)'/.exec(more)?.[1] ?? 'unknown' }).text, text);
    else if (has(1)) assert.match(warningText({ code, ...params, reason: /'(\w+)'/.exec(more)?.[1] }), shape(text), code);
    else if (has(2)) assert.equal(reasonText(code), text);
    else assert.equal(messageReason(code), text);
  }
  assert.ok(errorInfo('LẠ').title, 'mã chưa biết vẫn có màn hình lỗi');
  assert.match(warningText({ code: 'MA_MOI' }), /MA_MOI/);
});

test('khoá nút nhập khi ngoại tệ hoặc số tiền quá nhỏ', async () => {
  const tiny = await parseStatement(csv([['Ngày', 'Tiền ra', 'Tiền vào', 'Số dư', 'Nội dung'], ['01/10/2026', 150, '', 850, 'a'], ['02/10/2026', '', 20, 870, 'b'], ['03/10/2026', 5, '', 865, 'c']]));
  assert.equal(lockOf(tiny.warnings).code, 'AMOUNTS_TINY');
  assert.equal(lockOf([{ code: 'NOT_VERIFIED' }, { code: 'FOREIGN_CURRENCY' }]).code, 'FOREIGN_CURRENCY');
  assert.equal(lockOf([{ code: 'FUTURE_DATES' }]), null);
});

test('câu đối chiếu chỉ nói đúng phần đã kiểm', async () => {
  assert.match(verdict((await parseStatement(xlsx(vcb()))).balance).text, /từng dòng trong file: khớp/);
  assert.match(verdict({ status: 'verified', method: 'totals' }).text, /dòng tổng/);
  assert.equal(verdict({ status: 'partial', reason: null, matched: 97, checked: 100 }).tone, 'check');
  assert.match(verdict({ status: 'unverified', reason: 'NO_BALANCE_COLUMN' }).text, /không có cột số dư/);
  assert.equal(verdict({ status: 'mismatch' }).tone, 'check');
});

test('ghi chú sẽ lưu: người nhận trước, không lặp, không quá dài, không cắt đôi emoji', () => {
  assert.equal(titleOf(tx({ description: 'Thanh toan QR', counterparty: 'PHO GA 12' })), 'PHO GA 12: Thanh toan QR');
  assert.equal(titleOf(tx({ description: 'Nguyen Van Bo chuyen tien', counterparty: 'NGUYEN VAN BO' })), 'Nguyen Van Bo chuyen tien');
  assert.equal(titleOf(tx({ description: '', rawDescription: '', counterparty: '' })), '');
  const long = titleOf(tx({ description: `${'a'.repeat(499)}🍜` }));
  assert.equal(long.length, 499);
});

test('nhóm theo người nhận và chiều tiền, bỏ qua số', () => {
  assert.equal(partyKey(tx({ counterparty: 'Phở Gà 12' })), partyKey(tx({ counterparty: 'PHO GA 345' })));
  assert.notEqual(partyKey(tx({ counterparty: 'PHO GA' })), partyKey(tx({ counterparty: 'PHO GA', amount: 5 })));
  assert.equal(partyKey(tx({ description: '123 456' })), '');
});

test('trạng thái dòng: mới, đã có, đã xoá, vừa hoàn tác', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((key, i) => tx({ key, amount: -1000 - i }));
  const rows = buildRows([a, b, c, d], { ...nothing, existing: new Set(['b', 'c', 'd']), deleted: new Set(['c', 'd']), undone: new Set(['d']) });
  assert.deepEqual(rows.map((r) => [r.state, r.on, r.force]), [['new', true, false], ['live', false, false], ['gone', false, true], ['new', true, true]]);
  assert.equal(toImport(rows, 1, { expense: 9 }).force, true);
  rows[3].on = false;
  assert.equal(toImport(rows, 1, { expense: 9 }).force, false);
});

test('trùng với khoản ghi tay: cùng ví thì bỏ chọn, ví khác thì chỉ nhắc; mỗi khoản cũ khớp một lần', () => {
  const two = [tx({ key: 'a' }), tx({ key: 'b' })];
  let rows = buildRows(two, { ...nothing, book: [entry({ id: 7 })] });
  assert.deepEqual(rows.map((r) => [r.on, r.twin?.id]), [[false, 7], [true, undefined]]);
  rows = buildRows(two, { ...nothing, book: [entry({ id: 7, wallet_id: 2 })] });
  assert.deepEqual(rows.map((r) => [r.on, r.twin?.id]), [[true, 7], [true, undefined]]);
  // Khoản nhập từ chính dòng này không phải là "khoản khác trùng ngày".
  rows = buildRows(two, { ...nothing, existing: new Set(['a']), book: [entry({ import_key: 'a' })] });
  assert.deepEqual(rows.map((r) => [r.state, r.twin]), [['live', null], ['new', null]]);
  assert.equal(buildRows(two, { ...nothing, book: [entry({ type: 'income' })] })[0].twin, null, 'khác chiều thì không trùng');
});

test('chuyển khoản giữa hai ví: gợi ý, gộp, và nhận ra khoản đã ghi là chuyển khoản', () => {
  const into = tx({ key: 'in', amount: 50000 });
  const [r] = buildRows([into], { ...nothing, wallet: 1, book: [entry({ id: 5, wallet_id: 2, note: 'sang VCB' })] });
  assert.deepEqual([r.pair.id, r.on, r.merge], [5, true, false], 'chỉ gợi ý, không tự làm');
  assert.equal(toImport([r], 1, { income: 8 }).items[0].type, 'income');
  r.merge = true;
  const { items, changes } = toImport([r], 1, {});
  assert.equal(items.length, 0);
  assert.deepEqual([changes[0].id, changes[0].body.type, changes[0].body.wallet_id, changes[0].body.to_wallet_id, changes[0].body.category_id, changes[0].body.note], [5, 'transfer', 2, 1, null, 'sang VCB']);
  assert.equal(changes[0].before.type, 'expense');

  const move = entry({ id: 6, type: 'transfer', wallet_id: 2, to_wallet_id: 1, category_id: null, date: '2026-10-04' });
  const [again] = buildRows([into], { ...nothing, wallet: 1, book: [move] });
  assert.deepEqual([again.recorded.id, again.on], [6, false], 'ngày hạch toán lệch một ngày vẫn nhận ra');
  assert.equal(buildRows([tx({ amount: -50000 })], { ...nothing, wallet: 1, book: [move] })[0].recorded, null, 'ngược chiều thì không phải');

  const own = buildRows([tx({ key: 'o' }), into], nothing);
  for (const x of own) x.choice = { move: 3 };
  assert.deepEqual(toImport(own, 1, {}).items.map((x) => [x.type, x.wallet_id, x.to_wallet_id, x.amount]), [['transfer', 1, 3, 50000], ['transfer', 3, 1, 50000]]);
});

test('đoán danh mục: theo người nhận, theo ghi chú cũ, không bao giờ theo từ khoá', () => {
  const categories = [{ id: 1, uid: 'u1', type: 'expense' }, { id: 2, uid: 'u2', type: 'income' }, { id: 9, uid: 'u9', type: 'expense' }];
  const t1 = tx({ counterparty: 'LE VAN AN', description: 'tien an' });
  const guess = createGuess({ learned: new Map([[partyKey(t1), 'u1'], ['in|le van an', 'u1']]), categories, unsure: [9],
    past: [{ type: 'expense', category_id: 1, note: 'Tiền điện' }, { type: 'expense', category_id: 9, note: 'lung tung' }, { type: 'transfer', category_id: null, note: 'nạp' }] });
  assert.deepEqual(guess(partyKey(t1), 'expense', 'x'), { cat: 1, how: 'learned' });
  assert.equal(guess('in|le van an', 'income', 'x'), null, 'danh mục đã nhớ mà khác loại thì bỏ');
  assert.deepEqual(guess('', 'expense', 'tien dien'), { cat: 1, how: 'history' });
  assert.equal(guess('', 'expense', 'lung tung'), null, 'nằm ở "Khác" nghĩa là chưa phân loại');
  assert.equal(guess('out|x', 'expense', 'an sang pho bo'), null);
});

test('bộ nhớ: bền giữa các lần, hỏng thì coi như trống, sổ mẫu không để lại gì', () => {
  const m = createMemory();
  m.learn([['out|a', 'u1']]);
  m.saveMap({ fingerprint: 'f', columns: { date: 0, amount: 1 }, amountSign: 'inverted', dateOrder: 'mdy' });
  m.saveMap({ fingerprint: 'g', columns: { date: 0, amount: 1 }, amountSign: 'out', dateOrder: 'dmy' });
  m.saveWallet({ bank: 'mb', account: '123' }, 'w1');
  const later = createMemory();
  assert.equal(later.learned().get('out|a'), 'u1');
  assert.deepEqual(later.maps(), { f: { columns: { date: 0, amount: 1 }, amountSign: 'inverted', dateOrder: 'mdy' } });
  assert.deepEqual([later.walletOf({ bank: 'mb', account: '123' }), later.walletOf({ bank: 'mb', account: '124' }), later.walletOf({})], ['w1', undefined, undefined]);
  const sample = createMemory({ persist: false });
  sample.learn([['out|b', 'u2']]);
  assert.equal(createMemory().learned().has('out|b'), false);
  for (const bad of ['{', '{"a":1}', '[1,null,["x"]]']) { writeSetting('bank-learned', bad); assert.ok(createMemory().learned() instanceof Map); }
  createMemory().learn(Array.from({ length: 3100 }, (_, i) => [`k${i}`, 'u']));
  assert.deepEqual([createMemory().learned().size, createMemory().learned().has('k0')], [3000, false]);
});

test('khoá của tin dán: dán lại thì nhận ra, hai tin giống hệt trong một lần là hai khoản', () => {
  const list = parseBankMessages('TK 1 -50,000VND 05/10/2026. SD: 1,000,000VND. ND: a\n\nTK 1 -50,000VND 05/10/2026. SD: 1,000,000VND. ND: a').map((m) => ({ ...m, date: m.date ?? '2026-10-05' }));
  assert.equal(list.length, 2);
  const [a, b] = messageKeys(list, 'w');
  assert.notEqual(a.key, b.key);
  assert.deepEqual(messageKeys(list, 'w').map((x) => x.key), [a.key, b.key]);
  assert.notEqual(messageKeys(list, 'v')[0].key, a.key);
  assert.ok(messageKeys([{ ...list[0], text: 'x'.repeat(4000) }], 'w'.repeat(36))[0].key.length <= 300);
});

test('số dư đầu và cuối chỉ đưa ra khi có bằng chứng', async () => {
  assert.deepEqual(edgeBalances(await parseStatement(xlsx(vcb()))), { opening: 1000000, closing: 2800000 });
  const rows = [['Ngày', 'Tiền ra', 'Tiền vào', 'Số dư', 'Nội dung'], ['01/10/2026', '50,000', '', '950,000', 'a'], ['02/10/2026', '', '20,000', '970,000', 'b'], ['03/10/2026', '10,000', '', '960,000', 'c']];
  assert.deepEqual(edgeBalances(await parseStatement(csv(rows))), { opening: 1000000, closing: 960000 });
  assert.deepEqual(edgeBalances(await parseStatement(csv([rows[0], ...rows.slice(1).reverse()]))), { opening: 1000000, closing: 960000 });
  assert.deepEqual(edgeBalances({ balance: { status: 'unverified', opening: 5, closing: 6 }, transactions: [{}] }), { opening: null, closing: null });
});

test('nhóm chưa phân loại và tổng', () => {
  const rows = buildRows([tx({ key: '1', counterparty: 'A B' }), tx({ key: '2', counterparty: 'A B', amount: -1 }), tx({ key: '3', counterparty: 'C D' }), tx({ key: '4', amount: 7, counterparty: 'A B' })], nothing);
  assert.deepEqual(openGroups(rows).map((g) => [g.name, g.count, g.total]), [['A B', 2, 50001]]);
  assert.deepEqual(totals(rows), { count: 4, in: 7, out: 100001 });
  rows[0].choice = { cat: 1 };
  assert.deepEqual(openGroups(rows), []);
});

/* ---------- Ghi thật vào một sổ ---------- */
const manyItems = (n, wallet_id, category_id) => Array.from({ length: n }, (_, i) => ({ date: `2026-0${1 + (i % 9)}-${String(1 + (i % 28)).padStart(2, '0')}`, type: 'expense', amount: i + 1, category_id, wallet_id, note: `n${i}`, import_key: `k${i}` }));

test('ghi một lô rồi hoàn tác: chỉ đụng đúng các khoản của lô', async () => {
  const { api, bank, food, other } = await book();
  const mine = await api.createTransaction({ date: '2026-10-05', type: 'expense', amount: 5, category_id: food.id, wallet_id: bank, note: 'ghi tay' });
  const result = await parseStatement(xlsx(mb()), { account: 'wallet:x' });
  const rows = buildRows(result.transactions, { ...nothing, ...await checkKeys(api, result.transactions.map((x) => x.key)), wallet: bank, book: await loadBook(api, '2026-08-31', '2026-09-04') });
  const incomeCat = (await api.categories()).find((c) => c.type === 'income').id;
  const done = await commit(api, bank, toImport(rows, bank, { expense: other.id, income: incomeCat }));
  assert.deepEqual([done.imported, done.skipped, done.ids.length], [4, 0, 4]);
  const next = batchReader(api, { ids: done.ids, wallet_id: bank, from: '2026-09-01', to: '2026-09-03' });
  assert.deepEqual([(await next(3)).items.length, await next(3).then((r) => [r.items.length, r.more])], [3, [1, false]]);
  await api.deleteTransaction(done.ids[1]); // người dùng đã tự xoá một khoản của lô
  await undoBatch(api, done);
  assert.deepEqual((await api.transactions({})).items.map((x) => x.id), [mine.id]);
  const after = await checkKeys(api, rows.map((r) => r.tx.key));
  assert.deepEqual([after.existing.size, after.deleted.size], [4, 4]);
});

test('lô lớn là một lượt ghi nguyên tử; mất câu trả lời thì tự tìm lại và gỡ hết', async () => {
  const { api, bank, other } = await book();
  const items = manyItems(6000, bank, other.id);
  const seen = [];
  const done = await commit(api, bank, { items, changes: [], force: false }, (n, all) => seen.push([n, all]));
  assert.deepEqual([done.imported, new Set(done.ids).size, seen[0], seen.at(-1)], [6000, 6000, [0, 6000], [6000, 6000]]);
  assert.ok(seen.length > 3 && seen.every(([n], i) => !i || n > seen[i - 1][0]), 'tiến độ tăng dần');
  const all = await loadBook(api, '2026-01-01', '2026-12-31');
  assert.deepEqual(new Set(all.map((x) => x.id)), new Set(done.ids));
  await undoBatch(api, done);
  assert.equal((await api.transactions({ limit: 1 })).total, 0);

  // Ghi xong rồi mới mất liên lạc: không được để lại gì.
  let calls = 0;
  const flaky = { ...api, importTransactions: async (...a) => { const r = await api.importTransactions(...a); if (++calls === 1) throw new ApiError('mất mạng'); return r; } };
  await assert.rejects(commit(flaky, bank, { items, changes: [], force: true }), (e) => e.message === 'mất mạng' && e.left === null);
  assert.equal((await api.transactions({ limit: 1 })).total, 0);

  // Gỡ cũng không được thì báo rõ phần còn lại để người dùng hoàn tác sau.
  calls = 0;
  const dead = { ...flaky, bulkTransactions: async () => { throw new ApiError('mất mạng'); } };
  const e = await commit(dead, bank, { items, changes: [], force: true }).catch((x) => x);
  assert.equal(e.left.ids.length, 6000);
  await undoBatch(api, e.left);
  assert.equal((await api.transactions({ limit: 1 })).total, 0);
});

test('một khoản sai thì không ghi gì và trả lại khoản đã đổi thành chuyển khoản', async () => {
  const { api, bank, food, other } = await book();
  const old = await api.createTransaction({ date: '2026-10-05', type: 'expense', amount: 5, category_id: food.id, wallet_id: 1, note: 'sang VCB' });
  const [r] = buildRows([tx({ key: 'p', amount: 5 })], { ...nothing, wallet: bank, book: await loadBook(api, '2026-10-04', '2026-10-06') });
  r.merge = true;
  const work = toImport([r], bank, {});
  const items = [...manyItems(2, bank, other.id), { date: 'sai', import_key: 'z' }];
  await assert.rejects(commit(api, bank, { ...work, items }), (e) => e.code === 'VALIDATION' && e.left === null);
  const [back] = (await api.transactions({})).items;
  assert.deepEqual([back.id, back.type, back.wallet_id, back.to_wallet_id, back.category_id, (await api.transactions({})).total], [old.id, 'expense', 1, null, food.id, 1]);

  const done = await commit(api, bank, work);
  assert.deepEqual([done.imported, done.merged], [0, 1]);
  const purses = await api.wallets();
  assert.deepEqual(purses.map((w) => w.balance), [-5, 5]);
  await undoBatch(api, done);
  assert.equal((await api.transactions({})).items[0].type, 'expense');
});

test('nhập lại bằng force: chỉ khoản đã xoá quay lại, khoản đang có không nhân đôi, hoàn tác không đụng khoản cũ', async () => {
  const { api, bank, other } = await book();
  const items = manyItems(3, bank, other.id);
  const first = await commit(api, bank, { items, changes: [], force: false });
  await api.deleteTransaction(first.ids[0]);
  await new Promise((ok) => setTimeout(ok, 20)); // `created_at` là cách phân biệt khoản cũ khi lô có dòng bị bỏ qua
  const again = await commit(api, bank, { items, changes: [], force: true });
  assert.deepEqual([again.imported, again.skipped, again.ids.length], [1, 2, 1]);
  await undoBatch(api, again);
  assert.deepEqual((await api.transactions({})).items.map((x) => x.id).sort(), first.ids.slice(1).sort());
});

test('sổ bị thay giữa hai lượt ghi: dừng ngay, không ghi, không gỡ, không trả lại gì ở sổ mới', async () => {
  const wrote = [];
  let replaced = false;
  const after = (n) => { if (wrote.length === n) replaced = true; };
  const note = (name) => async (...args) => { wrote.push([name, replaced, args[0]]); after(limit); return name === 'importTransactions' ? { imported: 1, skipped: 0, ids: [9] } : {}; };
  let limit = 1;
  const fake = { updateTransaction: note('updateTransaction'), importTransactions: note('importTransactions'), bulkTransactions: note('bulkTransactions'), transactions: async () => ({ items: [], total: 0 }) };
  const same = async () => !replaced;
  const work = { items: [{ import_key: 'a', date: '2026-01-01' }], changes: [{ id: 1, body: {}, before: {} }, { id: 2, body: {}, before: {} }], force: false };
  for (limit of [1, 2]) {
    wrote.length = 0; replaced = false;
    await assert.rejects(commit(fake, 1, work, () => {}, same), (e) => e.code === 'BOOK_CHANGED' && !e.left);
    assert.deepEqual([wrote.length, wrote.some((x) => x[1])], [limit, false]);
  }
  // Lượt ghi hỏng vì mạng, và sổ bị thay trước khi kịp gỡ.
  wrote.length = 0; replaced = false; limit = 99;
  await assert.rejects(commit({ ...fake, importTransactions: async () => { replaced = true; throw new Error('mất mạng'); } }, 1, work, () => {}, same), (e) => e.code === 'BOOK_CHANGED' && e.left === null);
  assert.equal(wrote.some((x) => x[1]), false);
  wrote.length = 0; replaced = false; limit = 1;
  await assert.rejects(undoBatch(fake, { ids: [1], changes: work.changes }, same), (e) => e.code === 'BOOK_CHANGED');
  assert.equal(wrote.length, 1);
});
