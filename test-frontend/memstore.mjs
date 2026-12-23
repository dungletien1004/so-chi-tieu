// Bản thay thế IndexedDB cho test: cùng giao diện với public/js/idb.js, có huỷ nguyên tử.
const KEY = { categories: 'id', transactions: 'id', budgets: 'category_id', meta: 'key' };
const clone = (x) => structuredClone(x);

export function memStore() {
  let data = { categories: new Map(), transactions: new Map(), budgets: new Map(), meta: new Map() };
  const next = { categories: 1, transactions: 1 };
  return {
    async tx(mode, fn) {
      const before = clone(data);
      const writable = () => { if (mode !== 'readwrite') throw new Error('ghi trong transaction chỉ đọc'); };
      const list = (n) => clone([...data[n].values()]);
      const put = async (n, v) => {
        writable();
        const key = v[KEY[n]];
        if (key === undefined) throw new Error('thiếu khoá');
        data[n].set(key, clone(v));
        if (n in next) next[n] = Math.max(next[n], key + 1);
        return key;
      };
      try {
        return await fn({
          all: async (n) => list(n),
          get: async (n, k) => clone(data[n].get(k)),
          add: async (n, v) => put(n, { ...v, [KEY[n]]: v[KEY[n]] ?? next[n] }),
          put,
          del: async (n, k) => { writable(); data[n].delete(k); },
          clear: async (n) => { writable(); data[n].clear(); },
          between: async (from, to) => list('transactions').filter((x) => (!from || x.date >= from) && (!to || x.date <= to)),
          countOfCategory: async (id) => list('transactions').filter((x) => x.category_id === id).length,
        });
      } catch (e) { data = before; throw e; }
    },
  };
}
