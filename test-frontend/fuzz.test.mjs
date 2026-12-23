// Adapter trình duyệt (cùng bộ đệm) đối chiếu với mô hình độc lập trong test/fuzz-model.js.
// Chạy nhiều hơn: FUZZ_SEEDS=200 FUZZ_STEPS=300 node --test test-frontend/fuzz.test.mjs
import assert from 'node:assert/strict';
import { createLocalApi } from '../public/js/api-local.js';
import { fuzz } from '../test/fuzz-model.js';
import { memStore } from './memstore.mjs';

const ROUTES = [
  ['GET', '/wallets', (a) => a.wallets()], ['POST', '/wallets', (a, { body }) => a.createWallet(body), 201], ['PUT', '/wallets/order', (a, { body }) => a.orderWallets(body.ids)],
  ['PUT', '/wallets/:id', (a, { id, body }) => a.updateWallet(id, body)], ['DELETE', '/wallets/:id', (a, { id }) => a.deleteWallet(id)],
  ['POST', '/categories', (a, { body }) => a.createCategory(body), 201], ['DELETE', '/categories/:id', (a, { id }) => a.deleteCategory(id)],
  ['POST', '/categories/:id/merge', (a, { id, body }) => a.mergeCategory(id, body.into_id)],
  ['GET', '/transactions', (a, { q }) => a.transactions(q)], ['POST', '/transactions', (a, { body }) => a.createTransaction(body), 201], ['GET', '/transactions/pending', (a) => a.pendingTransactions()],
  ['POST', '/transactions/bulk', (a, { body }) => a.bulkTransactions(body)], ['POST', '/transactions/import', (a, { body }) => a.importTransactions(body.items, { force: body.force })],
  ['PUT', '/transactions/:id', (a, { id, body }) => a.updateTransaction(id, body)], ['DELETE', '/transactions/:id', (a, { id }) => a.deleteTransaction(id)],
  ['POST', '/transactions/:id/confirm', (a, { id, body }) => a.confirmTransaction(id, body)],
  ['GET', '/trash', (a) => a.trash()], ['DELETE', '/trash', (a) => a.emptyTrash()], ['DELETE', '/trash/:id', (a, { id }) => a.purgeTransaction(id)], ['POST', '/trash/:id/restore', (a, { id }) => a.restoreTransaction(id)],
  ['GET', '/budgets', (a, { q }) => a.budgets(q.month)], ['GET', '/budgets/total', (a, { q }) => a.budgetTotal(q.month)], ['PUT', '/budgets/total', (a, { body }) => a.setBudgetTotal(body)],
  ['PUT', '/budgets/:id', (a, { id, body }) => a.setBudget(id, body)],
  ['GET', '/reports/summary', (a, { q }) => a.summary(q.month, undefined, q.wallet_id)], ['GET', '/reports/trend', (a, { q }) => a.trend(q.months, q.end, undefined, q.wallet_id)],
  ['POST', '/recurring', (a, { body }) => a.createRecurring(body), 201], ['POST', '/recurring/run', (a, { body }) => a.runRecurring(body.today)], ['GET', '/recurring/upcoming', (a, { q }) => a.upcoming(q.from, q.to)],
  ['PUT', '/recurring/:id', (a, { id, body }) => a.updateRecurring(id, body)], ['DELETE', '/recurring/:id', (a, { id }) => a.deleteRecurring(id)],
  ['GET', '/export.csv', (a) => a.exportCsv()], ['GET', '/backup', (a) => a.backup()], ['POST', '/restore', (a, { body }) => a.restore(JSON.stringify(body))],
].map(([method, path, run, status = 200]) => ({ method, pattern: new RegExp(`^/api${path.replace('.', '\\.').replace(':id', '(\\d+)')}$`), run, status }));

fuzz(async () => {
  // Hai tab trên cùng một sổ, thao tác xen kẽ: bộ đệm của tab này không được lệch khi tab kia ghi.
  const store = memStore();
  const tabs = [createLocalApi(store), createLocalApi(store)];
  await tabs[0].init();
  let turn = 0;
  async function call(method, path, body) {
    const url = new URL(path, 'http://x');
    const route = ROUTES.find((r) => r.method === method && r.pattern.test(url.pathname));
    assert.ok(route, `${method} ${path}`);
    const id = Number(route.pattern.exec(url.pathname)[1]);
    try {
      let out = await route.run(tabs[(turn++ >> 1) % 2], { id, q: Object.fromEntries(url.searchParams), body });
      if (out instanceof Blob) out = await out.text();
      if (typeof out === 'string' && out.startsWith('{')) out = JSON.parse(out);
      return { status: out === null ? 204 : route.status, body: out };
    } catch (e) {
      if (!e.status) throw e;
      return { status: e.status, body: { error: { code: e.code, fields: e.fields } } };
    }
  }
  return {
    call,
    async ok(...args) {
      const res = await call(...args);
      assert.ok(res.status < 300, `${args[0]} ${args[1]}: ${JSON.stringify(res.body)}`);
      return res.body;
    },
    async stop() {},
  };
});
