// Adapter cục bộ: thực hiện hợp đồng docs/API.md ngay trong trình duyệt, cùng kết quả và cùng thứ tự kiểm tra với server/routes.
// `store` là lớp lưu trữ có hàm tx(mode, fn) (IndexedDB khi chạy thật, bộ nhớ khi test); mọi thao tác đi qua bộ đệm cache.js.
// Bản ghi đọc được từ `db` là của bộ đệm: không sửa tại chỗ, và chép ra trước khi trả cho giao diện.
import { cachedStore } from './cache.js';
import * as core from './core.js';
import { ApiError } from './errors.js';
import { addMonths, monthRange, today } from './format.js';
import { t } from './i18n.js';
import { readBackup } from './migrate.js';
import { nextDate, skipBefore, ungeneratedDates } from './schedule.js';
import { settings } from './settings.js';

const TRASH_DAYS = 30;
const MAX_PER_RUN = 1000;
const MAX_UPCOMING = 500;
const DATA = ['wallets', 'categories', 'transactions', 'budgets', 'recurring', 'import_keys', 'meta'];

const mapById = (list) => new Map(list.map((x) => [x.id, x]));
const nowIso = () => new Date().toISOString();
const present = (rule) => ({ ...rule, next_date: nextDate(rule) });
/** Dữ liệu vào đi qua JSON như khi gửi tới máy chủ: NaN thành null, khoá undefined biến mất. */
const wire = (body) => (body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
const jsonBlob = (data) => new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });

export function createLocalApi(store) {
  const { read, write, raw } = cachedStore(store);

  async function mustGet(db, name, id) {
    const key = /^\d{1,15}$/.test(id) ? Number(id) : undefined;
    const x = key === undefined ? undefined : await db.get(name, key);
    if (!x) throw core.notFound();
    return x;
  }
  /** Giao dịch không nằm trong thùng rác, kể cả đang chờ xác nhận. */
  async function mustGetActive(db, id) {
    const x = await mustGet(db, 'transactions', id);
    if (x.deleted_at !== null) throw core.notFound();
    return x;
  }
  async function mustGetTrashed(db, id) {
    const x = await mustGet(db, 'transactions', id);
    if (x.deleted_at === null) throw core.notFound();
    return x;
  }
  async function insert(db, table, value) {
    const record = core.makeRecord(table, value);
    return { id: await db.add(table, record), ...record };
  }
  async function save(db, table, record, changes, now = nowIso()) {
    const next = { ...record, ...changes, updated_at: now };
    await db.put(table, next);
    return next;
  }
  /** Cách tra danh mục và ví cho core.js. `walletId`: ví dùng khi không gửi wallet_id. */
  async function linkRefs(db, walletId) {
    const categories = mapById(await db.all('categories'));
    const wallets = mapById(await db.all('wallets'));
    return {
      findCategory: (id) => categories.get(id),
      hasWallet: (id) => wallets.has(id),
      walletId: walletId ?? core.pickDefaultWallet([...wallets.values()])?.id,
    };
  }
  const defaultWalletId = async (db) => core.pickDefaultWallet(await db.all('wallets')).id;
  const withBalances = async (db, wallets) => core.withBalances(wallets, await db.all('transactions'));
  const allWallets = async (db) => withBalances(db, (await db.all('wallets')).sort(core.bySortOrder));
  const allCategories = async (db) => (await db.all('categories')).sort(core.byCategoryOrder);

  function uniqueName(list, name, exceptId, entity) {
    if (list.some((x) => x.name === name && x.id !== exceptId)) throw core.conflict('NAME_TAKEN', { entity, name });
  }
  const uniqueWallet = async (db, name, exceptId) =>
    uniqueName(await db.all('wallets'), name, exceptId, 'wallet');
  const uniqueCategory = async (db, name, type, exceptId) =>
    uniqueName((await db.all('categories')).filter((c) => c.type === type), name, exceptId, 'category');
  async function assertAnotherActive(db, id, action) {
    if (!(await db.all('wallets')).some((w) => !w.archived && w.id !== id)) throw core.conflict('LAST_ACTIVE_WALLET', { action });
  }
  /** `used`: giao dịch dùng ví hay danh mục sắp xoá; phần trong thùng rác thì được xoá theo. */
  function assertUnused(used, entity) {
    const kept = used.filter((x) => x.deleted_at === null);
    if (kept.length) throw core.conflict('HAS_TRANSACTIONS', { entity, count: kept.length, pending: kept.filter((x) => x.pending).length });
  }
  /** Gán sort_order = vị trí trong `ids`; chỉ ghi những mục thực sự đổi chỗ. */
  async function applyOrder(db, table, ids) {
    const now = nowIso();
    const byId = mapById(await db.all(table));
    for (const [i, id] of ids.entries()) if (byId.get(id).sort_order !== i) await save(db, table, byId.get(id), { sort_order: i }, now);
  }

  /** Khôi phục không được làm một dòng sao kê tính hai lần: khoá đang gắn với giao dịch còn sống, hoặc hai khoản cùng khoá trong một lượt. */
  async function assertKeysFree(db, list) {
    const taken = await liveKeys(db);
    let count = 0;
    for (const { import_key: key } of list) {
      if (key === null) continue;
      if (taken.has(key)) count++;
      taken.add(key);
    }
    if (count) throw core.conflict('IMPORT_KEY_ALIVE', { count });
  }

  /** Khoản chờ xác nhận bị xoá hẳn (bỏ qua kỳ này); còn lại vào thùng rác. */
  const discard = (db, x, now) =>
    (x.pending ? db.del('transactions', x.id) : save(db, 'transactions', x, { deleted_at: now }, now));
  async function purgeTrash(db) {
    const cutoff = new Date(Date.now() - TRASH_DAYS * 864e5).toISOString();
    for (const x of await db.by('transactions', 'deleted_at')) if (x.deleted_at < cutoff) await db.del('transactions', x.id);
  }
  /** Ghi nhớ khoá sao kê, tách khỏi giao dịch để khoản bị xoá hẳn rồi thì kỳ sao kê sau vẫn không nhập lại nó. */
  async function rememberKey(db, key, created_at) {
    if (!(await db.get('import_keys', key))) await db.putMany('import_keys', [{ key, created_at }]);
  }
  /** Khoá đang gắn với giao dịch chưa bị xoá, kể cả đang chờ xác nhận. */
  const liveKeys = async (db) =>
    new Set((await db.by('transactions', 'import_key')).filter((x) => x.deleted_at === null).map((x) => x.import_key));
  const countPending = async (db) => (await db.all('transactions')).filter((x) => x.deleted_at === null && x.pending).length;

  async function seed(db) {
    const updated_at = nowIso();
    if (!(await db.all('categories')).length) {
      for (const c of core.defaultCategories()) await insert(db, 'categories', { ...c, updated_at });
    }
    await db.put('meta', { key: 'seeded' });
  }
  async function ensureWallet(db) {
    if (!(await db.all('wallets')).length) await insert(db, 'wallets', { ...core.defaultWallet(), updated_at: nowIso() });
  }
  /** Giao dịch người dùng đã sửa không còn là dữ liệu mẫu nữa. */
  async function keepFromSample(db, key, ids) {
    const m = await db.get('meta', 'sample');
    if (m) await db.put('meta', { ...m, [key]: m[key].filter((x) => !ids.includes(x)) });
  }

  return {
    mode: 'local',

    /** Gọi một lần khi mở ứng dụng: tạo ví và danh mục mặc định cho sổ mới, dọn thùng rác quá hạn. */
    init: () => write(async (db) => {
      if (!(await db.get('meta', 'seeded'))) await seed(db);
      await ensureWallet(db);
      await purgeTrash(db);
    }),

    /* ---------- Ví ---------- */
    wallets: () => read(allWallets),
    createWallet: (body) => write(async (db) => {
      const { value, fields } = core.checkWallet(core.requireObject(wire(body)));
      core.throwIfInvalid(fields);
      await uniqueWallet(db, value.name);
      const sort_order = core.nextSortOrder(await db.all('wallets'));
      const wallet = await insert(db, 'wallets', { ...value, archived: false, sort_order, updated_at: nowIso() });
      return { ...wallet, balance: wallet.initial_balance };
    }),
    updateWallet: (id, body) => write(async (db) => {
      const old = await mustGet(db, 'wallets', id);
      const { value, fields } = core.checkWallet(core.requireObject(wire(body)), old);
      core.throwIfInvalid(fields);
      await uniqueWallet(db, value.name, old.id);
      if (value.archived && !old.archived) await assertAnotherActive(db, old.id, 'archive');
      return (await withBalances(db, [await save(db, 'wallets', old, value)]))[0];
    }),
    orderWallets: (ids) => write(async (db) => {
      const { ids: order } = wire({ ids });
      core.checkOrder(order, await db.all('wallets'));
      await applyOrder(db, 'wallets', order);
      return allWallets(db);
    }),
    deleteWallet: (id) => write(async (db) => {
      const wallet = await mustGet(db, 'wallets', id);
      await assertAnotherActive(db, wallet.id, 'delete');
      const used = [...await db.by('transactions', 'wallet_id', wallet.id), ...await db.by('transactions', 'to_wallet_id', wallet.id)];
      assertUnused(used, 'wallet');
      const rules = (await db.all('recurring')).filter((r) => r.wallet_id === wallet.id || r.to_wallet_id === wallet.id).length;
      if (rules) throw core.conflict('HAS_RECURRING', { entity: 'wallet', count: rules });
      for (const x of used) await db.del('transactions', x.id); // đến đây chỉ còn giao dịch trong thùng rác
      await db.del('wallets', wallet.id);
      return null;
    }),

    /* ---------- Danh mục ---------- */
    categories: () => read(async (db) => (await allCategories(db)).map((c) => ({ ...c }))),
    createCategory: (body) => write(async (db) => {
      const { value, fields } = core.checkCategory(core.requireObject(wire(body)));
      core.throwIfInvalid(fields);
      await uniqueCategory(db, value.name, value.type);
      const sort_order = core.nextSortOrder((await db.all('categories')).filter((c) => c.type === value.type));
      return insert(db, 'categories', { ...value, sort_order, updated_at: nowIso() });
    }),
    updateCategory: (id, body) => write(async (db) => {
      const old = await mustGet(db, 'categories', id);
      const input = core.requireObject(wire(body));
      const { value, fields } = core.checkCategory(input, { withType: false, current: old });
      if (input.type !== undefined && input.type !== old.type) fields.type = t('Không đổi được loại thu/chi của danh mục.');
      core.throwIfInvalid(fields);
      await uniqueCategory(db, value.name, old.type, old.id);
      return save(db, 'categories', old, value);
    }),
    orderCategories: (type, ids) => write(async (db) => {
      if (!core.isType(type)) throw core.invalid({ type: t('Chọn thu hoặc chi.') });
      const { ids: order } = wire({ ids });
      const ofType = async () => (await allCategories(db)).filter((c) => c.type === type);
      core.checkOrder(order, await ofType());
      await applyOrder(db, 'categories', order);
      return (await ofType()).map((c) => ({ ...c }));
    }),
    mergeCategory: (id, into_id) => write(async (db) => {
      const source = await mustGet(db, 'categories', id);
      const target = core.isId(into_id) ? await db.get('categories', into_id) : undefined;
      if (!target) throw core.invalidField('into_id', 'INTO_NOT_FOUND');
      if (target.id === source.id) throw core.invalidField('into_id', 'INTO_SAME');
      if (target.type !== source.type) throw core.invalidField('into_id', 'INTO_TYPE_MISMATCH');
      const now = nowIso();
      const moved = await db.by('transactions', 'category_id', source.id);
      for (const x of moved) await save(db, 'transactions', x, { category_id: target.id }, now);
      for (const r of await db.all('recurring')) if (r.category_id === source.id) await save(db, 'recurring', r, { category_id: target.id }, now);
      await db.del('budgets', source.id);
      await db.del('categories', source.id);
      return { moved: moved.length };
    }),
    deleteCategory: (id) => write(async (db) => {
      const category = await mustGet(db, 'categories', id);
      const used = await db.by('transactions', 'category_id', category.id);
      assertUnused(used, 'category');
      const rules = (await db.all('recurring')).filter((r) => r.category_id === category.id).length;
      if (rules) throw core.conflict('HAS_RECURRING', { entity: 'category', count: rules });
      for (const x of used) await db.del('transactions', x.id); // đến đây chỉ còn giao dịch trong thùng rác
      await db.del('budgets', category.id);
      await db.del('categories', category.id);
      return null;
    }),

    /* ---------- Giao dịch ---------- */
    transactions: (filter) => read(async (db) => {
      const f = core.checkFilter(filter);
      return core.queryTransactions(await db.between(f.from, f.to), f);
    }),
    createTransaction: (body) => write(async (db) => {
      const { value, fields } = core.checkTransaction(core.requireObject(wire(body)), await linkRefs(db));
      core.throwIfInvalid(fields);
      const now = nowIso();
      if (value.import_key !== null) await rememberKey(db, value.import_key, now);
      return core.withoutDeleted(await insert(db, 'transactions', { ...value, pending: false, created_at: now, updated_at: now }));
    }),
    updateTransaction: (id, body) => write(async (db) => {
      const old = await mustGetActive(db, id);
      // Không gửi wallet_id thì giữ ví cũ: chuyển sang ví mặc định sẽ âm thầm làm sai số dư hai ví.
      const { value, fields } = core.checkTransaction(core.requireObject(wire(body)), { ...await linkRefs(db, old.wallet_id), importKey: old.import_key });
      core.throwIfInvalid(fields);
      if (value.import_key !== null) await rememberKey(db, value.import_key, nowIso());
      await keepFromSample(db, 'transactions', [old.id]);
      return core.withoutDeleted(await save(db, 'transactions', old, value));
    }),
    deleteTransaction: (id) => write(async (db) => {
      await discard(db, await mustGetActive(db, id), nowIso());
      return null;
    }),
    bulkTransactions: (body) => write(async (db) => {
      const { ids, action, category, wallet_id, skipMissing } = core.checkBulk(wire(body), await linkRefs(db));
      const byId = mapById(await db.all('transactions'));
      const list = ids.map((id) => byId.get(id)).filter((x) => x && (x.deleted_at !== null) === (action === 'restore'));
      if (!skipMissing && list.length < ids.length) throw core.invalidField('ids', 'TRANSACTIONS_MISSING');
      if (action === 'restore') await assertKeysFree(db, list);
      if (action === 'set_category' && list.some((x) => x.type !== category.type)) {
        throw core.invalidField('category_id', 'CATEGORY_TYPE_MISMATCH');
      }
      if (action === 'set_wallet' && list.some((x) => x.to_wallet_id === wallet_id)) {
        throw core.invalidField('wallet_id', 'SAME_WALLET');
      }
      const now = nowIso();
      const change = { delete: { deleted_at: now }, restore: { deleted_at: null }, set_category: { category_id: category?.id }, set_wallet: { wallet_id } }[action];
      const dropped = action === 'delete' ? list.filter((x) => x.pending) : []; // bỏ qua kỳ này, như discard()
      for (const x of dropped) await db.del('transactions', x.id);
      await db.putMany('transactions', (dropped.length ? list.filter((x) => !x.pending) : list).map((x) => ({ ...x, ...change, updated_at: now })));
      if (action.startsWith('set_')) await keepFromSample(db, 'transactions', ids);
      return { affected: list.length };
    }),
    pendingTransactions: () => read(async (db) =>
      (await db.all('transactions')).filter((x) => x.deleted_at === null && x.pending).sort(core.oldestFirst).map(core.withoutDeleted)),
    confirmTransaction: (id, body) => write(async (db) => {
      const x = await mustGetActive(db, id);
      if (!x.pending) throw core.conflict('NOT_PENDING');
      return core.withoutDeleted(await save(db, 'transactions', x, { ...core.checkConfirm(wire(body) ?? {}, x), pending: false }));
    }),

    /* ---------- Nhập từ sao kê ---------- */
    checkImport: (keys) => read(async (db) => {
      const input = core.checkImportKeys(wire({ keys }));
      const known = new Set((await db.all('import_keys')).map((x) => x.key));
      const live = await liveKeys(db);
      const existing = input.filter((key) => known.has(core.parseImportKey(key)));
      return { existing, deleted: existing.filter((key) => !live.has(core.parseImportKey(key))) };
    }),
    /** Khoá đã từng nhập thì bỏ qua, kể cả khi giao dịch đã bị xoá; `force` chỉ bỏ qua khoá đang có giao dịch mang nó. */
    importTransactions: (items, { force, onprogress } = {}) => write(async (db) => {
      const { values, force: again } = await core.checkImportItems({ items, force: wire({ force }).force }, await linkRefs(db), { wire, pause: db.pause });
      const now = nowIso();
      const known = new Set((await db.all('import_keys')).map((x) => x.key));
      const taken = again ? await liveKeys(db) : new Set(known);
      const keys = [];
      const rows = [];
      for (const [i, value] of values.entries()) {
        if (i && i % 5000 === 0) await db.pause();
        const key = value.import_key;
        if (!known.has(key)) { known.add(key); keys.push({ key, created_at: now }); }
        if (taken.has(key)) continue;
        taken.add(key);
        rows.push(core.makeRecord('transactions', { ...value, pending: false, created_at: now, updated_at: now }));
      }
      await db.putMany('import_keys', keys);
      const ids = await db.addMany('transactions', rows, (done) => onprogress?.(done, rows.length));
      return { imported: ids.length, skipped: values.length - ids.length, ids };
    }),

    /* ---------- Thùng rác ---------- */
    trash: () => write(async (db) => {
      await purgeTrash(db);
      const items = (await db.by('transactions', 'deleted_at'))
        .sort((a, b) => (a.deleted_at < b.deleted_at ? 1 : a.deleted_at > b.deleted_at ? -1 : b.id - a.id));
      return { items: items.map((x) => ({ ...x })), total: items.length };
    }),
    restoreTransaction: (id) => write(async (db) => {
      const x = await mustGetTrashed(db, id);
      await assertKeysFree(db, [x]);
      return core.withoutDeleted(await save(db, 'transactions', x, { deleted_at: null }));
    }),
    purgeTransaction: (id) => write(async (db) => {
      await db.del('transactions', (await mustGetTrashed(db, id)).id);
      return null;
    }),
    emptyTrash: () => write(async (db) => {
      for (const x of await db.by('transactions', 'deleted_at')) await db.del('transactions', x.id);
      return null;
    }),

    /* ---------- Ngân sách ---------- */
    budgets: (month) => read(async (db) => {
      const { from, to } = monthRange(core.checkMonth(month));
      return core.budgetsWithSpent(await db.all('budgets'), core.reportable(await db.between(from, to)));
    }),
    setBudget: (id, body) => write(async (db) => {
      const c = await mustGet(db, 'categories', id);
      const input = core.requireObject(wire(body));
      if (c.type !== 'expense') throw core.invalidField('category_id', 'EXPENSE_ONLY');
      const b = { category_id: c.id, monthly_limit: core.checkLimit(input) };
      await db.put('budgets', b);
      await keepFromSample(db, 'budgets', [c.id]);
      return b;
    }),
    deleteBudget: (id) => write(async (db) => {
      await db.del('budgets', (await mustGet(db, 'budgets', id)).category_id);
      return null;
    }),
    budgetTotal: (month) => read(async (db) => {
      const { from, to } = monthRange(core.checkMonth(month));
      const limit = await db.get('meta', 'budget_total');
      return { monthly_limit: limit?.monthly_limit ?? null, spent: core.totalSpent(core.reportable(await db.between(from, to))) };
    }),
    setBudgetTotal: (body) => write(async (db) => {
      const monthly_limit = core.checkLimit(wire(body));
      await db.put('meta', { key: 'budget_total', monthly_limit });
      return { monthly_limit };
    }),
    deleteBudgetTotal: () => write(async (db) => {
      if (!(await db.get('meta', 'budget_total'))) throw core.notFound();
      await db.del('meta', 'budget_total');
      return null;
    }),

    /* ---------- Báo cáo ---------- */
    summary: (month, signal, wallet_id) => read(async (db) => {
      const q = core.checkSummary(month, wallet_id);
      const list = await db.between(`${addMonths(q.month, -1)}-01`, monthRange(q.month).to);
      return core.summary(core.reportable(list, q.wallet_id), q.month);
    }),
    trend: (months, end, signal, wallet_id) => read(async (db) => {
      const q = core.checkTrend(months, end, wallet_id);
      const list = await db.between(`${addMonths(q.end, 1 - q.months)}-01`, monthRange(q.end).to);
      return core.trend(core.reportable(list, q.wallet_id), q.months, q.end);
    }),

    /* ---------- Định kỳ ---------- */
    recurring: () => read(async (db) => (await db.all('recurring')).map(present)),
    createRecurring: (body) => write(async (db) => {
      const input = core.requireObject(wire(body));
      const result = core.checkRecurring(input, await linkRefs(db));
      core.checkResume(input.resume_from, result);
      core.throwIfInvalid(result.fields);
      const rule = { ...result.value, last_generated: null, generated_count: 0, updated_at: nowIso() };
      if (input.resume_from !== undefined) rule.last_generated = skipBefore(rule, input.resume_from);
      return present(await insert(db, 'recurring', rule));
    }),
    updateRecurring: (id, body) => write(async (db) => {
      const old = await mustGet(db, 'recurring', id);
      const input = core.requireObject(wire(body));
      const result = core.checkRecurring(input, await linkRefs(db, old.wallet_id), old);
      core.checkResume(input.resume_from, result);
      core.throwIfInvalid(result.fields);
      const next = { ...old, ...result.value };
      // Đổi ngày bắt đầu là một lịch khác, nên dấu bỏ qua của lịch cũ không còn nghĩa.
      if (next.start_date !== old.start_date) next.last_generated = null;
      if (input.resume_from !== undefined) next.last_generated = skipBefore(next, input.resume_from);
      return present(await save(db, 'recurring', next));
    }),
    deleteRecurring: (id) => write(async (db) => {
      const rule = await mustGet(db, 'recurring', id);
      const now = nowIso();
      for (const x of await db.by('transactions', 'recurring_id', rule.id)) {
        await (x.pending ? db.del('transactions', x.id) : save(db, 'transactions', x, { recurring_id: null }, now));
      }
      await db.del('recurring', rule.id);
      return null;
    }),
    /** Sinh mọi kỳ đến hạn. Gọi lại với cùng ngày không sinh thêm vì last_generated được lưu trong cùng transaction. */
    runRecurring: (day) => write(async (db) => {
      core.checkToday(day);
      const now = nowIso();
      let created = 0;
      for (const rule of await db.all('recurring')) {
        const dates = rule.active ? ungeneratedDates(rule, { to: day, limit: MAX_PER_RUN }) : [];
        if (!dates.length) continue;
        for (const date of dates) {
          await db.add('transactions', core.makeRecord('transactions', {
            date, type: rule.type, amount: rule.amount, category_id: rule.category_id,
            wallet_id: rule.wallet_id, to_wallet_id: rule.to_wallet_id, note: rule.note,
            pending: rule.mode === 'confirm', recurring_id: rule.id, occurrence_date: date, created_at: now, updated_at: now,
          }));
        }
        await save(db, 'recurring', rule, { last_generated: dates.at(-1), generated_count: rule.generated_count + dates.length }, now);
        created += dates.length;
      }
      return { created, pending: await countPending(db) };
    }),
    upcoming: (from, to) => read(async (db) => {
      const range = core.checkUpcoming(from, to);
      return (await db.all('recurring')).filter((r) => r.active)
        .flatMap((r) => ungeneratedDates(r, { ...range, limit: MAX_UPCOMING }).map((date) => ({
          recurring_id: r.id, date, type: r.type, amount: r.amount, category_id: r.category_id,
          wallet_id: r.wallet_id, to_wallet_id: r.to_wallet_id, note: r.note,
        })))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.recurring_id - b.recurring_id))
        .slice(0, MAX_UPCOMING);
    }),

    /* ---------- CSV và sao lưu ---------- */
    exportCsv: (from, to) => read(async (db) => {
      const range = core.checkRange(from, to);
      const list = (await db.between(range.from, range.to)).filter(core.isLive).reverse();
      const text = core.toCsv(list, mapById(await db.all('categories')), mapById(await db.all('wallets')));
      return new Blob([text], { type: 'text/csv;charset=utf-8' });
    }),
    importCsv: (csv) => write(async (db) => {
      const wallets = await db.all('wallets');
      const categories = await db.all('categories');
      const { valid, errors } = core.readImport(csv, core.pickDefaultWallet(wallets).name);
      const now = nowIso();
      /** Tra mã theo tên, chưa có thì tạo ở cuối danh sách. */
      const resolver = (table, list, defaults) => {
        const ids = new Map(list.map((x) => [x.name, x.id]));
        let sort_order = core.nextSortOrder(list);
        return async (name) => {
          if (!ids.has(name)) ids.set(name, (await insert(db, table, { ...defaults, name, sort_order: sort_order++, updated_at: now })).id);
          return ids.get(name);
        };
      };
      const walletId = resolver('wallets', wallets, core.CSV_WALLET);
      const categoryId = Object.fromEntries(['income', 'expense'].map((type) =>
        [type, resolver('categories', categories.filter((c) => c.type === type), { ...core.CSV_CATEGORY, type })]));
      for (const { value, wallet, toWallet, category } of valid) {
        const wallet_id = await walletId(wallet);
        const to_wallet_id = toWallet ? await walletId(toWallet) : null;
        const category_id = category ? await categoryId[value.type](category) : null;
        await db.add('transactions', core.makeRecord('transactions', {
          ...value, wallet_id, to_wallet_id, category_id, pending: false, created_at: now, updated_at: now,
        }));
      }
      return { imported: valid.length, skipped: errors.length, errors };
    }),
    backup: () => read(async (db) => jsonBlob(await readBackup(db))),
    restore: async (jsonText) => {
      let data;
      try { data = JSON.parse(jsonText); } catch { throw new ApiError(t('Đây không phải file sao lưu của Sổ Chi Tiêu.'), { status: 400, code: 'VALIDATION', fields: {} }); }
      const { budgets, budget_total, import_keys, ...tables } = core.checkBackup(data);
      return write(async (db) => {
        for (const n of DATA) await db.clear(n);
        const counts = { budgets: budgets.length };
        for (const [n, list] of Object.entries(tables)) {
          await db.putMany(n, list.map((x) => core.makeRecord(n, x)));
          counts[n] = list.length;
        }
        await Promise.all(budgets.map((b) => db.put('budgets', b)));
        await db.putMany('import_keys', import_keys);
        if (budget_total !== null) await db.put('meta', { key: 'budget_total', monthly_limit: budget_total });
        await db.put('meta', { key: 'seeded' });
        return counts;
      });
    },

    /* ---------- Chỉ có ở chế độ trình duyệt ---------- */
    /** File sao lưu bản 1 được giữ lại lúc nâng cấp sổ, hoặc null. `wipe` xoá luôn bản này. */
    beforeUpgrade: () => raw(async (db) => {
      const [old] = await db.all('old');
      return old ? jsonBlob(old) : null;
    }),
    wipe: () => write(async (db) => {
      for (const n of [...DATA, 'old']) await db.clear(n);
      await seed(db);
      await ensureWallet(db);
    }),
    hasSample: () => read(async (db) => !!(await db.get('meta', 'sample'))),
    addSample: () => write(async (db) => {
      if ((await db.all('transactions')).some((x) => x.deleted_at === null)) throw new ApiError(t('Sổ đã có giao dịch nên không thêm dữ liệu mẫu.'), { status: 409, code: 'CONFLICT' });
      const data = core.sampleData(await allCategories(db), today(), settings.currency);
      const had = new Set((await db.all('budgets')).map((b) => b.category_id));
      const mark = { key: 'sample', transactions: [], budgets: [] };
      const now = nowIso();
      const wallet_id = await defaultWalletId(db);
      for (const x of data.transactions) {
        mark.transactions.push((await insert(db, 'transactions', { ...x, wallet_id, pending: false, created_at: now, updated_at: now })).id);
      }
      for (const b of data.budgets) if (!had.has(b.category_id)) { await db.put('budgets', b); mark.budgets.push(b.category_id); }
      await db.put('meta', mark);
    }),
    /** Chỉ xoá những gì addSample đã tạo và người dùng chưa sửa. */
    removeSample: () => write(async (db) => {
      const m = await db.get('meta', 'sample');
      if (!m) return;
      for (const id of m.transactions) await db.del('transactions', id);
      for (const id of m.budgets) await db.del('budgets', id);
      await db.del('meta', 'sample');
    }),
  };
}
