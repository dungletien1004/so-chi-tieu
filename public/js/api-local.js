// Adapter cục bộ: thực hiện hợp đồng docs/API.md ngay trong trình duyệt.
// `store` là lớp lưu trữ có hàm tx(mode, fn) (IndexedDB khi chạy thật, bộ nhớ khi test).
import * as core from './core.js';
import { ApiError } from './errors.js';
import { isMonth, thisMonth, today, addMonths, monthRange } from './format.js';
import { t } from './i18n.js';
import { settings } from './settings.js';

const byTypeName = (a, b) => (a.type === b.type ? a.name.localeCompare(b.name, 'vi') : a.type < b.type ? -1 : 1);
const mapById = (list) => new Map(list.map((x) => [x.id, x]));

export function createLocalApi(store) {
  const read = (fn) => store.tx('readonly', fn);
  const write = (fn) => store.tx('readwrite', fn);

  async function mustGet(db, name, id) {
    const x = Number.isSafeInteger(id) ? await db.get(name, id) : undefined;
    if (!x) throw core.notFound();
    return x;
  }
  async function uniqueName(db, { name, type }, exceptId) {
    if ((await db.all('categories')).some((c) => c.name === name && c.type === type && c.id !== exceptId)) {
      throw core.conflict(t('Đã có danh mục “{name}”. Hãy đặt tên khác.', { name }));
    }
  }
  async function seed(db) {
    for (const c of core.defaultCategories()) await db.add('categories', c);
  }
  const clearAll = async (db) => { for (const n of ['categories', 'transactions', 'budgets', 'meta']) await db.clear(n); };
  /** Giao dịch người dùng đã sửa không còn là dữ liệu mẫu nữa. */
  async function keepFromSample(db, key, id) {
    const m = await db.get('meta', 'sample');
    if (m?.[key].includes(id)) await db.put('meta', { ...m, [key]: m[key].filter((x) => x !== id) });
  }

  return {
    mode: 'local',

    /** Gọi một lần khi mở ứng dụng: tạo danh mục mặc định nếu sổ còn trống. */
    init: () => write(async (db) => {
      if (await db.get('meta', 'seeded')) return;
      if (!(await db.all('categories')).length) await seed(db);
      await db.put('meta', { key: 'seeded' });
    }),

    categories: () => read(async (db) => (await db.all('categories')).sort(byTypeName)),
    createCategory: (body) => write(async (db) => {
      const c = core.checkCategory(body);
      await uniqueName(db, c);
      return { id: await db.add('categories', c), ...c };
    }),
    updateCategory: (id, body) => write(async (db) => {
      const old = await mustGet(db, 'categories', id);
      const c = { ...old, ...core.checkCategory(body, { withType: false }) };
      if (body.type !== undefined && body.type !== old.type) throw core.invalid({ type: t('Không đổi được loại thu/chi của danh mục.') });
      await uniqueName(db, c, id);
      await db.put('categories', c);
      return c;
    }),
    deleteCategory: (id) => write(async (db) => {
      await mustGet(db, 'categories', id);
      const n = await db.countOfCategory(id);
      if (n) throw core.conflict(t('Danh mục này còn {n} giao dịch nên chưa xoá được.', { n }));
      await db.del('budgets', id);
      await db.del('categories', id);
      return null;
    }),

    transactions: (filter) => {
      const f = core.checkFilter(filter);
      return read(async (db) => core.queryTransactions(await db.between(f.from, f.to), f));
    },
    createTransaction: (body) => write(async (db) => {
      const cats = mapById(await db.all('categories'));
      const x = { ...core.checkTransaction(body, (id) => cats.get(id)), created_at: new Date().toISOString() };
      return { id: await db.add('transactions', x), ...x };
    }),
    updateTransaction: (id, body) => write(async (db) => {
      const old = await mustGet(db, 'transactions', id);
      const cats = mapById(await db.all('categories'));
      const x = { ...old, ...core.checkTransaction(body, (c) => cats.get(c)) };
      await db.put('transactions', x);
      await keepFromSample(db, 'transactions', id);
      return x;
    }),
    deleteTransaction: (id) => write(async (db) => {
      await mustGet(db, 'transactions', id);
      await db.del('transactions', id);
      return null;
    }),

    budgets: (month = thisMonth()) => {
      const { from, to } = monthRange(core.checkMonth(month));
      return read(async (db) => core.budgetsWithSpent(await db.all('budgets'), await db.between(from, to), month));
    },
    setBudget: (id, body) => write(async (db) => {
      const c = await mustGet(db, 'categories', id);
      if (c.type !== 'expense') throw core.invalid({ category_id: t('Chỉ đặt hạn mức được cho danh mục chi.') });
      const b = { category_id: id, monthly_limit: core.checkLimit(body) };
      await db.put('budgets', b);
      await keepFromSample(db, 'budgets', id);
      return b;
    }),
    deleteBudget: (id) => write(async (db) => {
      await mustGet(db, 'budgets', id);
      await db.del('budgets', id);
      return null;
    }),

    summary: (month = thisMonth()) => {
      const { to } = monthRange(core.checkMonth(month));
      return read(async (db) => core.summary(await db.between(`${addMonths(month, -1)}-01`, to), month));
    },
    trend: (months = 12, end = thisMonth()) => {
      if (!Number.isInteger(months) || months < 1 || months > 36 || !isMonth(end)) throw core.invalid({ months: t('Tháng chưa đúng.') });
      return read(async (db) => core.trend(await db.between(`${addMonths(end, 1 - months)}-01`, monthRange(end).to), months, end));
    },

    exportCsv: (from, to) => {
      const f = core.checkFilter({ from, to });
      return read(async (db) => {
        const cats = mapById(await db.all('categories'));
        const list = (await db.between(f.from, f.to)).sort(core.newestFirst).reverse();
        return new Blob([core.toCsv(list, (id) => cats.get(id))], { type: 'text/csv;charset=utf-8' });
      });
    },
    importCsv: async (csv) => {
      const { valid, errors } = core.readImport(csv);
      return write(async (db) => {
        const ids = new Map((await db.all('categories')).map((c) => [`${c.type}/${c.name}`, c.id]));
        const created_at = new Date().toISOString();
        for (const { category, ...row } of valid) {
          const key = `${row.type}/${category}`;
          if (!ids.has(key)) ids.set(key, await db.add('categories', { name: category, type: row.type, color: '#64748b', icon: '🏷️' }));
          await db.add('transactions', { ...row, category_id: ids.get(key), created_at });
        }
        return { imported: valid.length, skipped: errors.length, errors };
      });
    },
    backup: () => read(async (db) => new Blob([JSON.stringify({
      version: 1, exported_at: new Date().toISOString(),
      categories: await db.all('categories'), transactions: await db.all('transactions'), budgets: await db.all('budgets'),
    }, null, 1)], { type: 'application/json' })),
    restore: async (jsonText) => {
      let data;
      try { data = JSON.parse(jsonText); } catch { throw new ApiError(t('Đây không phải file sao lưu của Sổ Chi Tiêu.'), { status: 400, code: 'VALIDATION', fields: {} }); }
      const clean = core.checkBackup(data);
      return write(async (db) => {
        await clearAll(db);
        const counts = {};
        for (const n of ['categories', 'transactions', 'budgets']) {
          for (const x of clean[n]) await db.put(n, x);
          counts[n] = clean[n].length;
        }
        await db.put('meta', { key: 'seeded' });
        return counts;
      });
    },

    /* ---------- Chỉ có ở chế độ trình duyệt ---------- */
    wipe: () => write(async (db) => {
      await clearAll(db);
      await seed(db);
      await db.put('meta', { key: 'seeded' });
    }),
    hasSample: () => read(async (db) => !!(await db.get('meta', 'sample'))),
    addSample: () => write(async (db) => {
      if ((await db.all('transactions')).length) throw core.conflict(t('Sổ đã có giao dịch nên không thêm dữ liệu mẫu.'));
      const data = core.sampleData(await db.all('categories'), today(), settings.currency);
      const had = new Set((await db.all('budgets')).map((b) => b.category_id));
      const mark = { key: 'sample', transactions: [], budgets: [] };
      const created_at = new Date().toISOString();
      for (const x of data.transactions) mark.transactions.push(await db.add('transactions', { ...x, created_at }));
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
