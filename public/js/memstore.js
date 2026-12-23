// Kho lưu trong bộ nhớ, cùng giao diện với idb.js, có huỷ nguyên tử. Dùng cho sổ mẫu và cho test.
const KEY = { budgets: 'category_id', meta: 'key' }; // các bảng khác dùng khoá "id" tự tăng
const clone = (x) => structuredClone(x);

export function memStore() {
  let data = {};
  const next = {};
  const table = (n) => (data[n] ||= new Map());
  return {
    async tx(mode, fn) {
      const before = mode === 'readwrite' ? clone(data) : data;
      const writable = () => { if (mode !== 'readwrite') throw new Error('ghi trong transaction chỉ đọc'); };
      const list = (n) => clone([...table(n).values()]);
      const put = async (n, v) => {
        writable();
        const key = v[KEY[n] || 'id'];
        if (key === undefined) throw new Error('thiếu khoá');
        table(n).set(key, clone(v));
        if (!KEY[n]) next[n] = Math.max(next[n] || 1, key + 1);
        return key;
      };
      try {
        return await fn({
          all: async (n) => list(n),
          get: async (n, k) => clone(table(n).get(k)),
          add: async (n, v) => put(n, KEY[n] ? v : { ...v, id: v.id ?? next[n] ?? 1 }),
          put,
          del: async (n, k) => { writable(); table(n).delete(k); },
          clear: async (n) => { writable(); table(n).clear(); },
          between: async (from, to) => list('transactions').filter((x) => (!from || x.date >= from) && (!to || x.date <= to)),
          countOfCategory: async (id) => list('transactions').filter((x) => x.category_id === id).length,
        });
      } catch (e) { data = before; throw e; }
    },
  };
}
