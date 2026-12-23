// Chạy cùng một kịch bản trên adapter cục bộ và adapter HTTP + server thật, rồi so từng kết quả.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createLocalApi } from '../public/js/api-local.js';
import { httpApi, serverAlive } from '../public/js/api-http.js';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { memStore } from './memstore.mjs';

const realFetch = globalThis.fetch;
let server;
let db;
let local;
before(async () => {
  db = openDb(':memory:');
  server = createApp({ db });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}/`;
  globalThis.fetch = (url, opts) => realFetch(new URL(url, base), opts);
  local = createLocalApi(memStore());
  await local.init();
});
after(async () => {
  globalThis.fetch = realFetch;
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
  db.close();
});

/** Kết quả hoặc lỗi, bỏ câu chữ (hai bên diễn đạt khác nhau) và thời điểm tạo. */
async function outcome(fn) {
  try {
    let v = await fn();
    if (v instanceof Blob) {
      const buf = await v.arrayBuffer();
      v = new TextDecoder('utf-8', { ignoreBOM: true }).decode(buf);
      if (v.startsWith('{')) v = JSON.parse(v);
    }
    return JSON.parse(JSON.stringify(v ?? null, (k, x) => (k === 'created_at' || k === 'exported_at' || k === 'message' ? '*' : x)));
  } catch (e) {
    if (!e.code || typeof e.status !== 'number') throw e;
    return { status: e.status, code: e.code, fields: e.fields && Object.keys(e.fields).sort() };
  }
}
async function same(label, fn) {
  const [a, b] = [await outcome(() => fn(local)), await outcome(() => fn(httpApi))];
  assert.deepEqual(a, b, label);
  return a;
}
const tx = (x) => ({ date: '2026-03-05', type: 'expense', amount: 50000, category_id: 1, note: '', ...x });

test('health nhận ra server', async () => assert.equal(await serverAlive(), true));

test('hai adapter trả kết quả giống nhau', async (t) => {
  let cats;
  await t.test('danh mục', async () => {
    cats = await same('mặc định', (a) => a.categories());
    assert.equal(cats.length, 13);
    await same('tạo', (a) => a.createCategory({ name: '  Thú cưng ', type: 'expense', color: '#ABCDEF', icon: '🐶' }));
    await same('trùng tên', (a) => a.createCategory({ name: 'Thú cưng', type: 'expense', color: '#abcdef', icon: '🐶' }));
    await same('cùng tên khác loại', (a) => a.createCategory({ name: 'Thú cưng', type: 'income', color: '#abcdef', icon: '👨‍👩‍👧' }));
    for (const bad of [{}, { name: ' ', type: 'x', color: 'red', icon: 'ab' }, { name: 'a'.repeat(51), type: 'income', color: '#123456', icon: '🎁🎁' }]) {
      await same('không hợp lệ', (a) => a.createCategory(bad));
    }
    await same('sửa', (a) => a.updateCategory(14, { name: 'Mèo', color: '#000000', icon: '🐱' }));
    await same('sửa thiếu', (a) => a.updateCategory(14, { name: 'Mèo' }));
    await same('đổi loại', (a) => a.updateCategory(14, { name: 'Mèo', color: '#000000', icon: '🐱', type: 'income' }));
    await same('sửa không có', (a) => a.updateCategory(999, { name: 'x', color: '#000000', icon: '🐱' }));
  });

  await t.test('giao dịch', async () => {
    const income = cats.find((c) => c.type === 'income').id;
    const rows = [
      tx({ note: ' Phở Bò ' }), tx({ amount: 1e12 }), tx({ date: '2026-02-28', note: '=1+1' }), tx({ date: '2024-02-29' }),
      tx({ type: 'income', category_id: income, amount: 16000000, date: '2026-03-01' }), tx({ category_id: 14, note: 'a, "b"\nc' }),
      tx({ note: "'=x" }), tx({ note: "''-y" }), tx({ note: null }), tx({ date: '2026-03-31' }),
    ];
    for (const r of rows) await same('tạo', (a) => a.createTransaction(r));
    const bad = [
      {}, { date: '2026-02-30' }, { date: '1899-12-31' }, { date: '2101-01-01' }, { amount: 0 }, { amount: -5 }, { amount: 1.5 }, { amount: '50' },
      { amount: 1e12 + 1 }, { category_id: 999 }, { category_id: '1' }, { type: 'income' }, { type: 'x' }, { note: 5 }, { note: 'a'.repeat(501) },
    ];
    for (const b of bad) await same(`lỗi ${JSON.stringify(b).slice(0, 40)}`, (a) => a.createTransaction(Object.keys(b).length ? tx(b) : {}));
    await same('sửa', (a) => a.updateTransaction(1, tx({ amount: 60000, note: 'phở bò tái' })));
    await same('sửa không có', (a) => a.updateTransaction(999, tx()));
    await same('xoá', (a) => a.deleteTransaction(2));
    await same('xoá lần nữa', (a) => a.deleteTransaction(2));
  });

  await t.test('lọc và phân trang', async () => {
    const filters = [
      {}, { limit: 2 }, { limit: 2, offset: 2 }, { limit: 9999 }, { limit: 0 }, { limit: 'x' }, { offset: -1 }, { offset: 100 }, { from: '2026-03-01' }, { to: '2026-02-28' },
      { from: '2026-03-05', to: '2026-03-05' }, { from: '2026-03-05', to: '2026-03-01' }, { from: 'x' }, { type: 'income' }, { type: 'x' }, { category_id: 14 },
      { category_id: '14' }, { category_id: 'x' }, { q: 'PHỞ' }, { q: 'pho' }, { q: '%' }, { q: ' ' }, { type: 'expense', category_id: 1, q: 'x' },
    ];
    for (const f of filters) await same(JSON.stringify(f), (a) => a.transactions(f));
  });

  await t.test('ngân sách', async () => {
    await same('đặt', (a) => a.setBudget(1, { monthly_limit: 100000 }));
    await same('đặt lại', (a) => a.setBudget(1, { monthly_limit: 200000 }));
    await same('danh mục thu', (a) => a.setBudget(15, { monthly_limit: 1 }));
    for (const v of [0, -1, '5', 1e13, undefined]) await same(`hạn mức ${v}`, (a) => a.setBudget(1, { monthly_limit: v }));
    await same('không có danh mục', (a) => a.setBudget(999, { monthly_limit: 1 }));
    await same('xem', (a) => a.budgets('2026-03'));
    await same('tháng này', (a) => a.budgets());
    await same('tháng sai', (a) => a.budgets('2026-13'));
    await same('xoá không có', (a) => a.deleteBudget(2));
  });

  await t.test('báo cáo', async () => {
    for (const m of ['2026-03', '2026-02', '2024-02', '2026-01', '2025-12', 'x']) await same(m, (a) => a.summary(m));
    await same('xu hướng', (a) => a.trend(12, '2026-03'));
    await same('xu hướng qua năm', (a) => a.trend(3, '2026-01'));
    for (const n of [0, 37]) await same(`months ${n}`, async (a) => { try { return await a.trend(n, '2026-03'); } catch (e) { return e.code; } });
  });

  await t.test('CSV', async () => {
    const csv = await same('xuất', (a) => a.exportCsv());
    await same('xuất theo ngày', (a) => a.exportCsv('2026-03-01', '2026-03-04'));
    await same('khoảng ngược', (a) => a.exportCsv('2026-03-04', '2026-03-01'));
    await same('nhập lại', (a) => a.importCsv(csv));
    const odd = [
      '', '   ', 'a,b\n1,2', 'date,type,category,amount\n2026-01-01,expense,Trà sữa,30000',
      '\ufeffNOTE,Amount,category,TYPE,date\r\nx,5,Khác,expense,2026-01-02\r\n\r\ny,0,Khác,expense,2026-01-02\r\n',
      'date,type,category,amount,note\n2026-01-01,expense,,5,\n2026-01-01,expense,Khác,1.5,\nx,y,Khác,5,\n2026-01-01,expense,Khác,5,a,b\n2026-01-01,expense,Khác,5,"a\nb"\n2026-01-01,expense,Khác,bad,\n',
      'date,type,category,amount,note\n2026-01-01,expense,Khác,5,"hở\n2026-01-01,expense,Khác,6,ok\n2026-01-01,expense,Khác,7,"a"b\n',
      "date,type,category,amount,note\n2026-01-01,expense,'=Tên lạ,5,'+84\n2026-01-01,expense,Khác,5,'thường\n",
    ];
    for (const c of odd) await same(JSON.stringify(c).slice(0, 50), (a) => a.importCsv(c));
    await same('danh mục sau khi nhập', (a) => a.categories());
    await same('giao dịch sau khi nhập', (a) => a.transactions({ limit: 500 }));
  });

  await t.test('sao lưu và khôi phục, kể cả chéo giữa hai chế độ', async () => {
    await same('sao lưu', (a) => a.backup());
    const fromLocal = await (await local.backup()).text();
    const fromServer = await (await httpApi.backup()).text();
    await same('khôi phục từ bản cục bộ', (a) => a.restore(fromLocal));
    await same('khôi phục từ bản server', (a) => a.restore(fromServer));
    await same('sau khôi phục', (a) => a.backup());
    const good = JSON.parse(fromLocal);
    const broken = [
      '{', '[]', '{"version":2}', { ...good, version: 2 }, { ...good, budgets: null },
      { ...good, transactions: [{ ...good.transactions[0], amount: 'x', created_at: 'hôm qua' }] },
      { ...good, transactions: [good.transactions[0], good.transactions[0]] },
      { ...good, categories: [...good.categories, { ...good.categories[0], id: 500 }] },
      { ...good, budgets: [{ category_id: 15, monthly_limit: 5 }] }, { ...good, categories: [] },
    ].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
    for (const b of broken) {
      const [a, h] = [await outcome(() => local.restore(b)), await outcome(() => httpApi.restore(b))];
      assert.equal(a.code, 'VALIDATION');
      assert.equal(h.code, 'VALIDATION', b.slice(0, 60));
      if (b.startsWith('{"version":1') && !b.includes('"budgets":null')) assert.deepEqual(a, h);
    }
    await same('dữ liệu giữ nguyên sau khi khôi phục hỏng', (a) => a.backup());
    await same('id mới sau khôi phục', (a) => a.createTransaction(tx()));
    await same('khôi phục rỗng', (a) => a.restore('{"version":1,"categories":[],"transactions":[],"budgets":[]}'));
    await same('không tự tạo lại danh mục', (a) => a.categories());
  });
});

test('xoá danh mục: chặn khi còn giao dịch, xoá kèm hạn mức', async () => {
  for (const a of [local, httpApi]) {
    const c = await a.createCategory({ name: 'Tạm', type: 'expense', color: '#123456', icon: '📦' });
    const x = await a.createTransaction(tx({ category_id: c.id }));
    await a.setBudget(c.id, { monthly_limit: 5 });
    await assert.rejects(a.deleteCategory(c.id), { status: 409, code: 'CONFLICT' });
    await a.deleteTransaction(x.id);
    await a.deleteCategory(c.id);
    assert.deepEqual(await a.budgets(), []);
    await assert.rejects(a.deleteCategory(c.id), { status: 404 });
  }
});
