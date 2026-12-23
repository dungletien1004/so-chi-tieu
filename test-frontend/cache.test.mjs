// Bộ đệm (public/js/cache.js): không bao giờ lệch với kho, và không đọc lại cả sổ khi không cần.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalApi } from '../public/js/api-local.js';
import { memStore } from './memstore.mjs';

const tx = (x) => ({ date: '2026-03-05', type: 'expense', amount: 50000, category_id: 1, note: '', ...x });
const dump = async (api) => { const { exported_at: _, ...data } = JSON.parse(await (await api.backup()).text()); return data; };

/** Đếm số lần đọc cả bảng giao dịch; `sabotage(tên thao tác, tham số)` được ném lỗi thay cho kho. */
function watched(store) {
  const seen = { loads: 0, sabotage: null };
  seen.tx = (mode, fn) => store.tx(mode, (db) => fn(Object.fromEntries(Object.entries(db).map(([name, run]) => [name, async (...args) => {
    if (name === 'all' && args[0] === 'transactions') seen.loads++;
    seen.sabotage?.(name, args);
    return run(...args);
  }]))));
  return seen;
}
/** Những gì một lần vẽ Tổng quan cần. */
const dashboard = (api) => Promise.all([api.wallets(), api.categories(), api.summary('2026-03'), api.trend(12, '2026-03'), api.budgets('2026-03'), api.budgetTotal('2026-03'),
  api.transactions({ limit: 6 }), api.transactions({ limit: 500 }), api.pendingTransactions(), api.recurring(), api.upcoming('2026-03-01', '2026-03-31'), api.hasSample()]);

test('mở sổ chỉ đọc giao dịch một lần; ghi, lỗi nhập liệu và vẽ lại không đọc lại', async () => {
  const store = watched(memStore());
  const api = createLocalApi(store);
  await api.init();
  await api.runRecurring('2026-03-05');
  await dashboard(api);
  assert.equal(store.loads, 1);
  const { id } = await api.createTransaction(tx());
  await dashboard(api);
  await api.updateTransaction(id, tx({ amount: 7 }));
  await assert.rejects(api.createTransaction({}), { code: 'VALIDATION' });
  await api.bulkTransactions({ ids: [id], action: 'delete' });
  await api.restoreTransaction(id);
  await api.restore(JSON.stringify({ ...await dump(api) }));
  await api.importCsv('date,type,category,amount\n2026-01-01,expense,Trà sữa,30000');
  await dashboard(api);
  assert.equal(store.loads, 1);
});

test('tab khác ghi: tab này thấy ngay ở lần gọi kế tiếp, và chỉ đọc lại một lần', async () => {
  const shared = memStore();
  const [a, b] = [watched(shared), watched(shared)];
  const [tabA, tabB] = [createLocalApi(a), createLocalApi(b)];
  await tabA.init();
  await dashboard(tabB);
  await tabA.createTransaction(tx({ note: 'từ tab A' }));
  b.loads = 0;
  const [wallets] = await dashboard(tabB);
  assert.equal(wallets[0].balance, -50000);
  assert.equal(b.loads, 1);
  // Tab B ghi khi bộ nhớ đã cũ: phải kiểm tra trên dữ liệu mới, và tab A thấy lại.
  await tabA.createWallet({ name: 'VCB', type: 'bank', icon: '🏦', color: '#0ea5e9' });
  await assert.rejects(tabB.createWallet({ name: 'VCB', type: 'bank', icon: '🏦', color: '#0ea5e9' }), { code: 'CONFLICT' });
  await tabB.deleteTransaction(1);
  assert.equal((await tabA.wallets())[0].balance, 0);
  await tabA.wipe();
  assert.deepEqual([(await tabB.wallets()).length, (await tabB.trash()).total], [1, 0]);
});

test('hai tab ghi dồn dập cùng lúc: không mất khoản nào, hai bên thấy như nhau', async () => {
  const store = memStore();
  const tabs = [createLocalApi(store), createLocalApi(store)];
  await tabs[0].init();
  await Promise.all(Array.from({ length: 60 }, async (_, i) => {
    const { id } = await tabs[i % 2].createTransaction(tx({ amount: i + 1 }));
    if (i % 3 === 0) await tabs[(i + 1) % 2].updateTransaction(id, tx({ amount: 1000 }));
    await tabs[i % 2].wallets();
  }));
  const [x, y, z] = await Promise.all([...tabs, createLocalApi(store)].map(dump));
  assert.equal(x.transactions.length, 60);
  assert.deepEqual(x, z);
  assert.deepEqual(y, z);
  assert.equal((await tabs[1].wallets())[0].balance, -Array.from({ length: 60 }, (_, i) => (i % 3 ? i + 1 : 1000)).reduce((s, n) => s + n));
});

test('kho hỏng ở bất kỳ lệnh ghi nào: bộ nhớ vẫn đúng như kho', async () => {
  const big = Array.from({ length: 2500 }, (_, i) => tx({ import_key: `lô ${i}` }));
  const works = [(api) => api.createTransaction(tx({ import_key: 'mới' })), (api) => api.bulkTransactions({ ids: [1, 2, 5], action: 'delete' }), (api) => api.mergeCategory(1, 2), (api) => api.runRecurring('2026-03-31'), (api) => api.wipe(),
    (api) => api.importTransactions(big), (api, before) => api.restore(JSON.stringify({ ...before, transactions: before.transactions.slice(1) }))];
  for (const work of works) {
    for (let at = 1; ; at++) {
      const raw = memStore();
      const store = watched(raw);
      const api = createLocalApi(store);
      await api.init();
      for (let i = 0; i < 4; i++) await api.createTransaction(tx({ import_key: `k${i}` }));
      await api.createRecurring({ ...tx({ date: undefined }), freq: 'monthly', interval: 1, start_date: '2026-01-31', mode: 'confirm' });
      await api.runRecurring('2026-01-31');
      const before = await dump(api);
      let n = 0;
      store.sabotage = (name) => { if (['add', 'put', 'putMany', 'del', 'clear'].includes(name) && ++n === at) throw new Error('đĩa đầy'); };
      const failed = await work(api, before).then(() => false, (e) => { assert.match(e.message, /đĩa đầy/); return true; });
      store.sabotage = null;
      if (!failed) { assert.ok(at > 2, 'phải có ít nhất dữ liệu và mã phiên bản'); break; }
      assert.deepEqual(await dump(api), before);
      assert.deepEqual(await dump(createLocalApi(raw)), before);
    }
  }
});

test('sổ vừa nâng cấp chưa có mã phiên bản: không bị đọc lại mãi', async () => {
  const store = watched(memStore({ meta: [{ key: 'seeded' }] }));
  const api = createLocalApi(store);
  await api.init();
  await dashboard(api);
  assert.equal(store.loads, 1);
});

test('50.000 giao dịch: vẽ và ghi khi đã mở sổ không chậm lại (ngưỡng rộng; số đo thật ở perf.mjs)', async () => {
  const COUNT = 50000;
  const day = (i) => new Date(Date.UTC(2018, 0, 1) + Math.floor(i / 17) * 864e5).toISOString().slice(0, 10);
  const stamp = '2026-01-01T00:00:00.000Z';
  const rows = Array.from({ length: COUNT }, (_, i) => ({ id: i + 1, uid: `u${i}`, ...tx({ date: day(i), amount: 1 + i % 900, note: `Khoản ${i % 500}` }), wallet_id: 1, to_wallet_id: null, pending: false,
    recurring_id: null, occurrence_date: null, import_key: `k${i}`, created_at: stamp, updated_at: stamp, deleted_at: null }));
  const small = memStore();
  await createLocalApi(small).init();
  // Kho nhỏ thật, nhưng lần đọc giao dịch đầu tiên trả về 50.000 dòng: chỉ đo phần của bộ đệm và phép tính.
  let next = COUNT;
  const api = createLocalApi({ tx: (mode, fn) => small.tx(mode, (db) => fn({ ...db, all: async (n) => (n === 'transactions' ? [...rows] : db.all(n)), add: async (n, x) => (n === 'transactions' ? ++next : db.add(n, x)) })) });
  await dashboard(api);
  const started = performance.now();
  for (let i = 0; i < 20; i++) {
    const { id } = await api.createTransaction(tx({ date: day(i * 2000) }));
    await api.updateTransaction(id, tx({ date: day(i), amount: 5 }));
    await dashboard(api);
    await api.transactions({ q: 'khoản 12', limit: 50 });
  }
  const each = (performance.now() - started) / 20;
  assert.ok(each < 1000, `mỗi vòng ghi hai lần và vẽ lại mất ${Math.round(each)} ms`); // bình thường khoảng 30-60 ms
  assert.equal((await api.transactions({ limit: 1 })).total, COUNT + 20);
});
