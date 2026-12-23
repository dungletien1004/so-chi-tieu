// Chuỗi thao tác ngẫu nhiên, đối chiếu với một mô hình viết lại độc lập từ docs/API.md: không import gì của server/.
// Sau mỗi thao tác: dữ liệu thô phải đúng bằng mô hình, và mọi con số ở mọi endpoint phải khớp với cách cộng tay từ mô hình.
// Dùng cho cả server (test/fuzz.test.js) lẫn adapter trình duyệt (test-frontend/fuzz.test.mjs): `startApi` trả { call, ok, stop }.
import assert from 'node:assert/strict';
import { it } from 'node:test';

const SEEDS = Number(process.env.FUZZ_SEEDS || 6);
const STEPS = Number(process.env.FUZZ_STEPS || 120);
const FIRST_SEED = Number(process.env.FUZZ_FIRST || 1);

const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const plusDays = (date, n) => iso(Date.parse(date) + n * DAY);
const live = (t) => !t.deleted && !t.pending;
const sum = (list) => list.reduce((s, t) => s + t.amount, 0);

/** Mọi kỳ từ start_date đến `until`: đi từng ngày, không dùng công thức của server/schedule.js. */
function occurrences(r, until) {
  const [y0, m0, d0] = r.start_date.split('-').map(Number);
  const out = [];
  let step = 0;
  for (let ms = Date.parse(r.start_date); iso(ms) <= until; ms += DAY, step++) {
    const now = new Date(ms);
    const [y, m, d] = [now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate()];
    const isLastDay = new Date(ms + DAY).getUTCDate() === 1;
    const months = (y - y0) * 12 + m - m0;
    const hit = r.freq === 'daily' ? step % r.interval === 0
      : r.freq === 'weekly' ? step % (7 * r.interval) === 0
        : months % (r.interval * (r.freq === 'yearly' ? 12 : 1)) === 0 && (d === d0 || (isLastDay && d < d0));
    if (hit) out.push(iso(ms));
  }
  return out;
}

/** Các kỳ chưa sinh đến `until`, theo end_date và max_count. */
function due(r, until) {
  const left = r.max_count === null ? Infinity : Math.max(0, r.max_count - r.generated_count);
  return occurrences(r, until).filter((d) => r.last_generated === null || d > r.last_generated)
    .slice(0, left).filter((d) => r.end_date === null || d <= r.end_date);
}

async function play(seed, startApi) {
  let s = seed * 7919;
  const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return (s >> 8) % n; };
  const pick = (list) => list[rnd(list.length)];
  const api = await startApi();
  const { call, ok } = api;
  const log = [];
  const m = { wallets: new Map(), categories: new Map(), txs: new Map(), rules: new Map(), budgets: new Map(), total: null, keys: new Set() };
  const all = (map) => [...map.values()];

  const byOrder = () => all(m.wallets).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const defaultWallet = () => byOrder().find((w) => !w.archived).id;
  const anyTx = () => pick(all(m.txs)) ?? { id: 9999 };
  const someDate = () => iso(Date.parse('2023-11-01') + rnd(500) * DAY);
  const cat = (type) => pick(all(m.categories).filter((c) => c.type === type))?.id ?? 9999;
  const label = { color: '#112233', icon: '🎁' };

  const entry = () => {
    const type = pick(['income', 'expense', 'expense', 'transfer', 'adjustment']);
    const body = { date: someDate(), type, amount: 1 + rnd(9999), note: pick(['', 'a,"b"', '=x']) };
    if (type === 'adjustment' && rnd(2)) body.amount *= -1;
    if (type === 'income' || type === 'expense') body.category_id = rnd(12) ? cat(type) : cat(type === 'income' ? 'expense' : 'income');
    if (rnd(3)) body.wallet_id = pick(all(m.wallets)).id;
    if (type === 'transfer') body.to_wallet_id = pick(all(m.wallets)).id;
    if (!rnd(4)) body.import_key = `k${rnd(30)}`;
    return body;
  };
  const entryOk = (b, wallet) => (b.type === 'transfer' ? b.to_wallet_id !== wallet
    : b.type === 'adjustment' || m.categories.get(b.category_id)?.type === b.type);
  const toTx = (b, wallet, extra) => ({
    date: b.date, type: b.type, amount: b.amount, note: b.note, category_id: b.category_id ?? null, wallet_id: wallet,
    to_wallet_id: b.to_wallet_id ?? null, import_key: b.import_key ?? null, pending: false, deleted: false, recurring_id: null, occurrence_date: null, ...extra,
  });
  const discard = (t) => { if (t.pending) m.txs.delete(t.id); else t.deleted = true; };

  /** Gửi yêu cầu; status phải đúng như mô hình dự đoán. */
  const send = async (expected, method, path, body) => {
    log.push([method, path, JSON.stringify(body)?.slice(0, 300), expected].join(' '));
    const res = await call(method, path, body);
    assert.equal(res.status, expected, JSON.stringify(res.body));
    return res.body;
  };

  const ops = {
    async addTx() {
      const body = entry();
      const wallet = body.wallet_id ?? defaultWallet();
      const good = entryOk(body, wallet);
      const res = await send(good ? 201 : 400, 'POST', '/api/transactions', body);
      if (!good) return;
      m.txs.set(res.id, toTx(body, wallet, { id: res.id }));
      if (body.import_key) m.keys.add(body.import_key);
    },
    async editTx() {
      const t = anyTx();
      const body = entry();
      const wallet = body.wallet_id ?? t.wallet_id;
      const status = !m.txs.has(t.id) || t.deleted ? 404 : entryOk(body, wallet) ? 200 : 400;
      await send(status, 'PUT', `/api/transactions/${t.id}`, body);
      if (status !== 200) return;
      const { id, pending, recurring_id, occurrence_date } = t;
      m.txs.set(id, toTx(body, wallet, { id, pending, recurring_id, occurrence_date, import_key: body.import_key ?? t.import_key }));
      if (body.import_key) m.keys.add(body.import_key);
    },
    async deleteTx() {
      const t = anyTx();
      const good = m.txs.has(t.id) && !t.deleted;
      await send(good ? 204 : 404, 'DELETE', `/api/transactions/${t.id}`);
      if (good) discard(t);
    },
    async bulk() {
      let list = Array.from({ length: 1 + rnd(6) }, anyTx).filter((t) => rnd(8) || !t.deleted);
      if (!list.length) return;
      const body = { ids: list.map((t) => t.id), action: pick(['delete', 'set_category', 'set_wallet']), ...(rnd(3) || { skip_missing: true }) };
      const here = (t) => m.txs.has(t.id) && !t.deleted;
      let good = list.every(here);
      if (body.skip_missing) { list = list.filter(here); good = true; }
      if (body.action === 'set_category') {
        body.category_id = cat(pick(['income', 'expense']));
        good &&= list.every((t) => m.categories.get(body.category_id)?.type === t.type);
      }
      if (body.action === 'set_wallet') {
        body.wallet_id = pick(all(m.wallets)).id;
        good &&= list.every((t) => t.to_wallet_id !== body.wallet_id);
      }
      const res = await send(good ? 200 : 400, 'POST', '/api/transactions/bulk', body);
      if (!good) return;
      assert.equal(res.affected, new Set(list).size);
      for (const t of new Set(list)) {
        if (body.action === 'delete') discard(t);
        else if (body.action === 'set_category') t.category_id = body.category_id;
        else t.wallet_id = body.wallet_id;
      }
    },
    async bulkRestore() {
      let list = Array.from({ length: 1 + rnd(5) }, anyTx).filter((t) => rnd(6) || t.deleted);
      if (!list.length) return;
      const body = { ids: list.map((t) => t.id), action: 'restore', ...(rnd(2) && { skip_missing: true }) };
      const here = (t) => m.txs.has(t.id) && t.deleted;
      const good = body.skip_missing || list.every(here);
      list = [...new Set(list.filter(here))];
      const keys = [...all(m.txs).filter((t) => !t.deleted), ...list].map((t) => t.import_key).filter(Boolean);
      const alive = list.some((t) => t.import_key && keys.filter((k) => k === t.import_key).length > 1);
      const res = await send(!good ? 400 : alive ? 409 : 200, 'POST', '/api/transactions/bulk', body);
      if (!good || alive) return;
      assert.equal(res.affected, list.length);
      for (const t of list) t.deleted = false;
    },
    async confirm() {
      const t = pick(all(m.txs).filter((x) => x.pending && !x.deleted)) ?? anyTx();
      const status = !m.txs.has(t.id) || t.deleted ? 404 : t.pending ? 200 : 409;
      const body = rnd(2) ? { amount: 1 + rnd(99), date: someDate() } : undefined;
      await send(status, 'POST', `/api/transactions/${t.id}/confirm`, body);
      if (status === 200) Object.assign(t, body, { pending: false });
    },
    async trash() {
      const t = pick(all(m.txs).filter((x) => x.deleted)) ?? anyTx();
      const good = m.txs.has(t.id) && t.deleted;
      if (rnd(4)) {
        const clash = good && t.import_key && all(m.txs).some((x) => !x.deleted && x.import_key === t.import_key);
        await send(clash ? 409 : good ? 200 : 404, 'POST', `/api/trash/${t.id}/restore`);
        if (good && !clash) t.deleted = false;
      } else if (rnd(4)) {
        await send(good ? 204 : 404, 'DELETE', `/api/trash/${t.id}`);
        if (good) m.txs.delete(t.id);
      } else {
        await send(204, 'DELETE', '/api/trash');
        for (const x of all(m.txs)) if (x.deleted) m.txs.delete(x.id);
      }
    },
    async addWallet() {
      const body = { name: `Ví ${rnd(12)}`, type: 'bank', ...label, initial_balance: rnd(2000) - 1000 };
      const good = !all(m.wallets).some((w) => w.name === body.name);
      const res = await send(good ? 201 : 409, 'POST', '/api/wallets', body);
      if (good) m.wallets.set(res.id, { id: res.id, name: body.name, initial_balance: body.initial_balance, archived: false, sort_order: Math.max(...all(m.wallets).map((w) => w.sort_order)) + 1 });
    },
    async editWallet() {
      const w = pick(all(m.wallets));
      const body = { name: w.name, type: 'cash', ...label, archived: rnd(2) === 1, ...(rnd(2) && { initial_balance: rnd(500) }) };
      const good = !body.archived || w.archived || all(m.wallets).some((x) => x !== w && !x.archived);
      await send(good ? 200 : 409, 'PUT', `/api/wallets/${w.id}`, body);
      if (good) Object.assign(w, { archived: body.archived, initial_balance: body.initial_balance ?? w.initial_balance });
    },
    async orderWallets() {
      const ids = all(m.wallets).map((w) => [rnd(1000), w.id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      await send(200, 'PUT', '/api/wallets/order', { ids });
      ids.forEach((id, i) => { m.wallets.get(id).sort_order = i; });
    },
    async deleteWallet() {
      const w = pick(all(m.wallets));
      const uses = (x) => x.wallet_id === w.id || x.to_wallet_id === w.id;
      const good = all(m.wallets).some((x) => x !== w && !x.archived)
        && !all(m.txs).some((t) => uses(t) && !t.deleted) && !all(m.rules).some(uses);
      await send(good ? 204 : 409, 'DELETE', `/api/wallets/${w.id}`);
      if (!good) return;
      m.wallets.delete(w.id);
      for (const t of all(m.txs)) if (uses(t)) m.txs.delete(t.id);
    },
    async addCategory() {
      const body = { name: `Mục ${rnd(20)}`, type: pick(['income', 'expense']), ...label };
      const same = all(m.categories).filter((c) => c.type === body.type);
      const good = !same.some((c) => c.name === body.name);
      const res = await send(good ? 201 : 409, 'POST', '/api/categories', body);
      if (good) m.categories.set(res.id, { id: res.id, name: body.name, type: body.type });
    },
    async mergeCategory() {
      const from = pick(all(m.categories));
      const into = pick(all(m.categories));
      const good = from !== into && from.type === into.type;
      const res = await send(good ? 200 : 400, 'POST', `/api/categories/${from.id}/merge`, { into_id: into.id });
      if (!good) return;
      const moved = all(m.txs).filter((t) => t.category_id === from.id);
      assert.equal(res.moved, moved.length);
      for (const x of [...moved, ...all(m.rules).filter((r) => r.category_id === from.id)]) x.category_id = into.id;
      m.categories.delete(from.id);
      m.budgets.delete(from.id);
    },
    async deleteCategory() {
      const c = pick(all(m.categories));
      const uses = (x) => x.category_id === c.id;
      const good = !all(m.txs).some((t) => uses(t) && !t.deleted) && !all(m.rules).some(uses);
      await send(good ? 204 : 409, 'DELETE', `/api/categories/${c.id}`);
      if (!good) return;
      m.categories.delete(c.id);
      m.budgets.delete(c.id);
      for (const t of all(m.txs)) if (uses(t)) m.txs.delete(t.id);
    },
    async budget() {
      const monthly_limit = 1 + rnd(9000);
      if (!rnd(3)) {
        await send(200, 'PUT', '/api/budgets/total', { monthly_limit });
        m.total = monthly_limit;
        return;
      }
      const c = pick(all(m.categories));
      const good = c.type === 'expense';
      await send(good ? 200 : 400, 'PUT', `/api/budgets/${c.id}`, { monthly_limit });
      if (good) m.budgets.set(c.id, monthly_limit);
    },
    async addRule() {
      if (m.rules.size >= 5) return;
      const { body, wallet, good } = ruleBody();
      if (!rnd(3)) body.resume_from = someDate();
      const rule = { ...toRule(body, wallet), active: true, last_generated: null, generated_count: 0 };
      if (body.resume_from) rule.last_generated = occurrences(rule, plusDays(body.resume_from, -1)).at(-1) ?? null;
      const res = await send(good ? 201 : 400, 'POST', '/api/recurring', body);
      if (good) m.rules.set(res.id, { ...rule, id: res.id });
    },
    async editRule() {
      const r = pick(all(m.rules));
      if (!r) return;
      const { body, wallet, good } = ruleBody(r);
      body.active = rnd(2) === 1;
      const next = { ...r, ...toRule(body, wallet), active: body.active };
      if (next.start_date !== r.start_date) next.last_generated = null;
      if (body.active && rnd(2)) {
        body.resume_from = someDate();
        const skipped = occurrences(next, plusDays(body.resume_from, -1)).at(-1);
        if (skipped && (next.last_generated === null || skipped > next.last_generated)) next.last_generated = skipped;
      }
      await send(good ? 200 : 400, 'PUT', `/api/recurring/${r.id}`, body);
      if (good) m.rules.set(r.id, next);
    },
    async deleteRule() {
      const r = pick(all(m.rules));
      if (!r) return;
      await send(204, 'DELETE', `/api/recurring/${r.id}`);
      m.rules.delete(r.id);
      for (const t of all(m.txs).filter((x) => x.recurring_id === r.id)) {
        if (t.pending) m.txs.delete(t.id);
        else t.recurring_id = null;
      }
    },
    async run() {
      const today = someDate();
      const before = new Set(m.txs.keys());
      const res = await send(200, 'POST', '/api/recurring/run', { today });
      const expected = [];
      for (const r of all(m.rules).sort((a, b) => a.id - b.id)) {
        const dates = r.active ? due(r, today) : [];
        for (const date of dates) {
          expected.push(toTx({ ...r, date }, r.wallet_id, { pending: r.mode === 'confirm', recurring_id: r.id, occurrence_date: date }));
        }
        if (dates.length) Object.assign(r, { last_generated: dates.at(-1), generated_count: r.generated_count + dates.length });
      }
      assert.equal(res.created, expected.length);
      const added = (await ok('GET', '/api/backup')).transactions.map((t) => t.id).filter((id) => !before.has(id));
      assert.equal(added.length, expected.length);
      expected.forEach((t, i) => m.txs.set(added[i], { ...t, id: added[i] }));
      assert.deepEqual(await ok('POST', '/api/recurring/run', { today }), { created: 0, pending: res.pending });
    },
    async importBatch() {
      const items = Array.from({ length: 1 + rnd(5) }, () => ({ ...entry(), import_key: `k${rnd(40)}` }));
      const force = rnd(2) === 1;
      const fallback = defaultWallet();
      const good = items.every((b) => entryOk(b, b.wallet_id ?? fallback));
      const before = new Set(m.txs.keys());
      const res = await send(good ? 200 : 400, 'POST', '/api/transactions/import', { items, force });
      if (!good) return;
      const taken = force ? new Set(all(m.txs).filter((t) => !t.deleted && t.import_key).map((t) => t.import_key)) : new Set(m.keys);
      const fresh = items.filter((b) => !taken.has(b.import_key) && taken.add(b.import_key));
      assert.deepEqual([res.imported, res.skipped], [fresh.length, items.length - fresh.length]);
      const added = (await ok('GET', '/api/backup')).transactions.map((t) => t.id).filter((id) => !before.has(id));
      assert.deepEqual(res.ids, added);
      fresh.forEach((b, i) => { m.txs.set(added[i], toTx(b, b.wallet_id ?? fallback, { id: added[i] })); m.keys.add(b.import_key); });
    },
    async restoreBackup() {
      const { exported_at, ...backup } = await ok('GET', '/api/backup');
      await send(200, 'POST', '/api/restore', backup);
      const { exported_at: _, ...after } = await ok('GET', '/api/backup');
      assert.deepEqual(after, backup);
    },
  };

  function ruleBody(current) {
    const e = entry();
    if (e.type === 'adjustment') Object.assign(e, { type: 'expense', category_id: cat('expense'), amount: Math.abs(e.amount) });
    const start = current?.generated_count > 0 ? current.start_date : pick(['2023-12-31', '2024-01-30', '2024-02-29', '2023-10-29', someDate()]);
    const body = {
      ...e, date: undefined, import_key: undefined, freq: pick(['daily', 'weekly', 'monthly', 'monthly', 'yearly']), interval: 1 + rnd(3), start_date: start,
      end_date: rnd(3) ? null : plusDays(start, rnd(300)), max_count: rnd(3) ? null : 1 + rnd(8), mode: pick(['auto', 'confirm']),
    };
    const wallet = body.wallet_id ?? current?.wallet_id ?? defaultWallet();
    return { body, wallet, good: entryOk(body, wallet) };
  }
  function toRule(b, wallet) {
    return {
      type: b.type, amount: b.amount, note: b.note, category_id: b.category_id ?? null, wallet_id: wallet, to_wallet_id: b.to_wallet_id ?? null,
      freq: b.freq, interval: b.interval, start_date: b.start_date, end_date: b.end_date, max_count: b.max_count, mode: b.mode,
    };
  }

  async function verify() {
    const raw = await ok('GET', '/api/backup');
    const same = (actual, expected, what) => {
      const sorted = [...expected].sort((a, b) => a.id - b.id);
      assert.deepEqual(actual.map((row, i) => Object.fromEntries(Object.keys(sorted[i] ?? row).map((k) => [k, k === 'deleted' ? row.deleted_at !== null : row[k]]))), sorted, what);
    };
    same(raw.wallets, all(m.wallets), 'wallets');
    same(raw.categories, all(m.categories), 'categories');
    same(raw.transactions, all(m.txs), 'transactions');
    same(raw.recurring, all(m.rules), 'recurring');
    assert.deepEqual(new Map(raw.budgets.map((b) => [b.category_id, b.monthly_limit])), new Map([...m.budgets].sort((a, b) => a[0] - b[0])));
    assert.equal(raw.budget_total, m.total);
    assert.deepEqual(new Set(raw.import_keys.map((k) => k.key)), m.keys);

    const txs = all(m.txs).filter(live);
    const of = (type, list = txs) => list.filter((t) => t.type === type);
    const wallets = await ok('GET', '/api/wallets');
    assert.deepEqual(wallets.map((w) => w.id), byOrder().map((w) => w.id));
    for (const w of wallets) {
      const mine = txs.filter((t) => t.wallet_id === w.id);
      const expected = m.wallets.get(w.id).initial_balance + sum(of('income', mine)) + sum(of('adjustment', mine))
        - sum(of('expense', mine)) - sum(of('transfer', mine)) + sum(txs.filter((t) => t.to_wallet_id === w.id));
      assert.equal(w.balance, expected, `số dư ví ${w.id}`);
    }
    // Chuyển khoản không tạo ra và không làm mất tiền.
    assert.equal(wallets.reduce((n, w) => n + w.balance, 0),
      all(m.wallets).reduce((n, w) => n + w.initial_balance, 0) + sum(of('income')) - sum(of('expense')) + sum(of('adjustment')));

    const month = someDate().slice(0, 7);
    const wallet = rnd(2) ? pick(wallets).id : null;
    const query = wallet ? `&wallet_id=${wallet}` : '';
    const inMonth = (list, mo = month) => list.filter((t) => t.date.startsWith(mo) && (!wallet || t.wallet_id === wallet));
    const report = await ok('GET', `/api/reports/summary?month=${month}${query}`);
    assert.deepEqual([report.income, report.expense], [sum(inMonth(of('income'))), sum(inMonth(of('expense')))]);
    assert.equal(report.balance, report.income - report.expense);
    const groups = Map.groupBy(inMonth([...of('income'), ...of('expense')]), (t) => t.category_id);
    assert.deepEqual(new Map(report.by_category.map((c) => [c.category_id, [c.total, c.count]])),
      new Map([...groups].map(([id, list]) => [id, [sum(list), list.length]])));
    for (const d of report.by_day) {
      assert.deepEqual([d.income, d.expense], ['income', 'expense'].map((type) => sum(inMonth(of(type)).filter((t) => t.date === d.date))));
    }
    const trend = await ok('GET', `/api/reports/trend?months=6&end=${month}${query}`);
    assert.equal(trend.length, 6);
    for (const x of trend) assert.deepEqual([x.income, x.expense], [sum(inMonth(of('income'), x.month)), sum(inMonth(of('expense'), x.month))]);
    assert.deepEqual([trend[4].income, trend[4].expense], [report.prev.income, report.prev.expense]);

    const spent = of('expense').filter((t) => t.date.startsWith(month));
    for (const b of await ok('GET', `/api/budgets?month=${month}`)) assert.equal(b.spent, sum(spent.filter((t) => t.category_id === b.category_id)));
    assert.equal((await ok('GET', `/api/budgets/total?month=${month}`)).spent, sum(spent));

    const list = await ok('GET', `/api/transactions?limit=500${query}`);
    const shown = txs.filter((t) => !wallet || t.wallet_id === wallet || t.to_wallet_id === wallet);
    assert.deepEqual([list.total, list.sum_income, list.sum_expense], [shown.length, sum(of('income', shown)), sum(of('expense', shown))]);
    assert.ok(list.items.every((t) => live(m.txs.get(t.id))));
    assert.equal((await ok('GET', '/api/export.csv')).split('\r\n').length - 2, txs.length);
    const hidden = all(m.txs).filter((t) => !live(t));
    const ids = (rows) => new Set(rows.map((t) => t.id));
    assert.deepEqual(ids(await ok('GET', '/api/transactions/pending')), ids(hidden.filter((t) => !t.deleted)));
    assert.deepEqual(ids((await ok('GET', '/api/trash')).items), ids(hidden.filter((t) => t.deleted)));

    const from = someDate();
    const to = plusDays(from, rnd(200));
    const upcoming = await ok('GET', `/api/recurring/upcoming?from=${from}&to=${to}`);
    const expected = all(m.rules).filter((r) => r.active).flatMap((r) => due(r, to).filter((d) => d >= from).map((d) => `${d} ${String(r.id).padStart(5)}`));
    assert.deepEqual(upcoming.map((u) => `${u.date} ${String(u.recurring_id).padStart(5)}`), expected.sort().slice(0, 500));
  }

  try {
    const start = await ok('GET', '/api/backup');
    for (const { id, name, initial_balance, archived, sort_order } of start.wallets) m.wallets.set(id, { id, name, initial_balance, archived, sort_order });
    for (const { id, name, type } of start.categories) m.categories.set(id, { id, name, type });
    const names = Object.keys(ops);
    const often = ['addTx', 'addTx', 'addTx', 'addTx', 'run', 'bulk', 'trash', 'deleteTx', 'editTx', 'editRule', 'addRule'];
    for (let i = 0; i < STEPS; i++) {
      await ops[pick([...names, ...often])]();
      await verify();
    }
  } catch (err) {
    err.message = `seed ${seed}, sau ${log.length} yêu cầu; 5 yêu cầu cuối:\n${log.slice(-5).join('\n')}\n${err.message}`;
    throw err;
  } finally {
    await api.stop();
  }
}

export function fuzz(startApi) {
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEEDS; seed++) {
    it(`chuỗi thao tác ngẫu nhiên khớp mô hình (seed ${seed})`, () => play(seed, startApi));
  }
}
