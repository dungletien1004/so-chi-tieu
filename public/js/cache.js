// Giữ cả sổ trong bộ nhớ, để chỉ lần mở đầu tiên phải đọc IndexedDB: đọc 50.000 giao dịch mất vài trăm mili giây,
// còn lọc và cộng chúng trong bộ nhớ chỉ mất vài mili giây.
//
// Bản trong bộ nhớ không bao giờ được lệch với kho, kể cả khi tab khác vừa ghi. Mỗi lần ghi đặt một mã ngẫu nhiên mới vào
// meta 'rev', trong cùng transaction với dữ liệu; mỗi thao tác, đọc hay ghi, đều đọc 'rev' trước rồi mới dùng bộ nhớ.
// Khác mã thì đọc lại toàn bộ. Vì thế tính đúng không phụ thuộc vào BroadcastChannel hay thứ tự sự kiện giữa các tab.
import { newUid } from './core.js';

const KEY = { wallets: 'id', categories: 'id', transactions: 'id', budgets: 'category_id', recurring: 'id', import_keys: 'key', meta: 'key' };
const TABLES = Object.keys(KEY);
const FEW = 64; // ít thay đổi thì sửa tại chỗ, nhiều thì dựng lại danh sách

/** Mới nhất trước. */
const newestFirst = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id);

/** Vị trí đầu tiên mà `after(phần tử)` đúng; danh sách phải xếp sao cho mọi phần tử sau đó cũng đúng. */
function firstWhere(list, after) {
  let [lo, hi] = [0, list.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (after(list[mid])) hi = mid; else lo = mid + 1;
  }
  return lo;
}

/** Bản ghi đã lưu của một bảng, xếp theo khoá. Không ai được sửa trực tiếp các bản ghi này. */
class Table {
  constructor(key, rows) {
    this.key = key;
    this.compare = (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);
    this.rows = rows;
    this.dated = null;
  }

  get(k) {
    const x = this.rows[firstWhere(this.rows, (r) => r[this.key] >= k)];
    return x?.[this.key] === k ? x : undefined;
  }

  /** Mọi bản ghi, mới nhất trước (chỉ dùng cho giao dịch). */
  newest() { return (this.dated ??= [...this.rows].sort(newestFirst)); }

  apply(cleared, changes) {
    if (!cleared && changes.size <= FEW) {
      for (const [k, x] of changes) {
        const old = this.get(k);
        replace(this.rows, this.compare, old, x);
        if (this.dated) replace(this.dated, newestFirst, old, x);
      }
      return;
    }
    this.rows = merge(cleared ? [] : this.rows, this.key, changes).sort(this.compare);
    this.dated = null;
  }
}

function replace(list, compare, old, next) {
  if (old) list.splice(firstWhere(list, (x) => compare(x, old) >= 0), 1);
  if (next) list.splice(firstWhere(list, (x) => compare(x, next) >= 0), 0, next);
}
function merge(rows, key, changes) {
  const map = new Map(rows.map((x) => [x[key], x]));
  for (const [k, x] of changes) if (x) map.set(k, x); else map.delete(k);
  return [...map.values()];
}

const matching = (list, index, key) => list.filter((x) => (key === undefined ? x[index] !== null && x[index] !== undefined : x[index] === key));

/** Các thao tác đọc trên bản trong bộ nhớ. Mảng trả về là của người gọi; từng bản ghi thì dùng chung, không được sửa. */
function reader(tables) {
  return {
    all: async (n) => tables[n].rows.slice(),
    get: async (n, k) => tables[n].get(k),
    /** Bản ghi có `index` bằng `key`; không truyền `key` thì mọi bản ghi có `index` khác null. */
    by: async (n, index, key) => matching(tables[n].rows, index, key),
    /** Giao dịch trong khoảng ngày, mới nhất trước; '' là không chặn. */
    between: async (from, to) => {
      const list = tables.transactions.newest();
      return list.slice(to ? firstWhere(list, (x) => x.date <= to) : 0, from ? firstWhere(list, (x) => x.date < from) : list.length);
    },
  };
}

/**
 * Thao tác trong một lần ghi: ghi thẳng xuống `db`, còn phía bộ nhớ thì để riêng tới khi transaction hoàn tất.
 * Các lệnh ghi không chờ từng cái một; `settle()` chờ tất cả.
 */
function writer(tables, db) {
  const edits = Object.fromEntries(TABLES.map((n) => [n, { cleared: false, changes: new Map() }]));
  const waiting = [];
  const nextId = {};
  const base = reader(tables);
  const touched = (n) => edits[n].cleared || edits[n].changes.size > 0;
  const track = (promise) => { promise.catch(() => {}); waiting.push(promise); };
  const all = async (n) => {
    if (!(n in KEY)) return db.all(n);
    if (!touched(n)) return base.all(n);
    const { cleared, changes } = edits[n];
    return merge(cleared ? [] : tables[n].rows, KEY[n], changes).sort(tables[n].compare);
  };
  return {
    ops: {
      all,
      get: async (n, k) => {
        const { cleared, changes } = edits[n];
        return changes.has(k) ? changes.get(k) : cleared ? undefined : tables[n].get(k);
      },
      by: async (n, index, key) => matching(await all(n), index, key),
      /** Chờ kho cấp mã đầu tiên; trong cùng transaction thì các mã sau tăng từng đơn vị nên không phải chờ nữa. */
      add: async (n, x) => {
        let k = nextId[n];
        if (k) track(db.add(n, x).then((got) => { if (got !== k) throw new Error('Mã tự cấp không khớp.'); }));
        else k = await db.add(n, x);
        if (KEY[n] === 'id') nextId[n] = k + 1;
        edits[n].changes.set(k, { ...x, [KEY[n]]: k });
        return k;
      },
      put: async (n, x) => {
        track(db.put(n, x));
        if (x[KEY[n]] >= nextId[n]) delete nextId[n]; // mã tự cấp sẽ nhảy qua mã này
        edits[n].changes.set(x[KEY[n]], { ...x });
      },
      del: async (n, k) => {
        track(db.del(n, k));
        edits[n].changes.set(k, undefined);
      },
      clear: async (n) => {
        track(db.clear(n));
        if (n in KEY) edits[n] = { cleared: true, changes: new Map() };
      },
    },
    changed: () => waiting.length > 0 || TABLES.some(touched),
    settle: () => Promise.all(waiting),
    commit() { for (const n of TABLES) if (touched(n)) tables[n].apply(edits[n].cleared, edits[n].changes); },
  };
}

/** `store` có tx(mode, fn) với các thao tác all, get, add, put, del, clear (idb.js, hoặc kho giả lập khi test). */
export function cachedStore(store) {
  let cache = null; // { rev, tables }
  let loading = null; // { rev, promise }: lần đọc toàn bộ đang chạy

  const revOf = async (db) => (await db.get('meta', 'rev'))?.rev ?? null;
  async function load(db, rev) {
    const lists = await Promise.all(TABLES.map((n) => db.all(n)));
    return { rev, tables: Object.fromEntries(TABLES.map((n, i) => [n, new Table(KEY[n], lists[i])])) };
  }
  // Mã null (sổ vừa nâng cấp) không nhận dạng được trạng thái nào, nên không bao giờ coi là khớp.
  const fresh = (rev) => rev !== null && cache?.rev === rev;

  return {
    raw: (fn) => store.tx('readonly', fn),

    async read(fn) {
      for (;;) {
        let join = null;
        const state = await store.tx('readonly', async (db) => {
          const rev = await revOf(db);
          if (fresh(rev)) return cache;
          // Nhiều lời gọi cùng lúc sau khi tab khác ghi: cùng mã nghĩa là cùng nội dung, nên chờ chung một lần đọc.
          if (rev !== null && loading?.rev === rev) { join = loading.promise; return null; }
          const mine = { rev, promise: load(db, rev) };
          mine.promise.catch(() => {});
          loading = mine;
          try { return (cache = await mine.promise); } finally { if (loading === mine) loading = null; }
        });
        const ready = state ?? await join.catch(() => null);
        if (ready) return fn(reader(ready.tables));
      }
    },

    async write(fn) {
      let state;
      let edit;
      let next = null;
      const out = await store.tx('readwrite', async (db) => {
        const rev = await revOf(db);
        state = fresh(rev) ? cache : await load(db, rev);
        edit = writer(state.tables, db);
        const result = await fn(edit.ops);
        if (edit.changed() || rev === null) {
          next = newUid();
          await edit.ops.put('meta', { key: 'rev', rev: next });
        }
        await edit.settle();
        return result;
      });
      // Chỉ tới được đây khi transaction đã ghi xong; bị huỷ thì bộ nhớ vẫn đúng như trước.
      if (next) {
        edit.commit();
        state.rev = next;
      }
      cache = state;
      return out;
    },
  };
}
