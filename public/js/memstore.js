// Kho lưu trong bộ nhớ, cùng giao diện với idb.js, có huỷ nguyên tử (kể cả bộ đếm mã). Dùng cho sổ mẫu và cho test.
const KEY = {
  wallets: 'id', categories: 'id', transactions: 'id', budgets: 'category_id', recurring: 'id', import_keys: 'key', meta: 'key', old: 'version',
};
const clone = (x) => structuredClone(x);
const given = (v) => v !== null && v !== undefined;

/** `seed`: { tên kho: [bản ghi] } có sẵn, ví dụ một sổ bản 1. */
export function memStore(seed = {}) {
  let state = {
    data: Object.fromEntries(Object.entries(KEY).map(([n, key]) => [n, new Map((seed[n] ?? []).map((x) => [x[key], clone(x)]))])),
    next: Object.fromEntries(Object.keys(KEY).filter((n) => KEY[n] === 'id').map((n) => [n, Math.max(0, ...(seed[n] ?? []).map((x) => x.id)) + 1])),
  };
  return {
    async tx(mode, fn) {
      const before = clone(state);
      const { data, next } = state;
      const writable = () => { if (mode !== 'readwrite') throw new Error('ghi trong transaction chỉ đọc'); };
      const sorted = (n) => clone([...data[n].values()].sort((a, b) => (a[KEY[n]] < b[KEY[n]] ? -1 : 1)));
      const put = async (n, v) => {
        writable();
        const key = v[KEY[n]];
        if (!given(key)) throw new Error('thiếu khoá');
        data[n].set(key, clone(v));
        if (n in next) next[n] = Math.max(next[n], key + 1);
        return key;
      };
      try {
        return await fn({
          all: async (n) => sorted(n),
          get: async (n, k) => clone(data[n].get(k)),
          add: async (n, v) => {
            if (data[n].has(v[KEY[n]])) throw new Error('trùng khoá');
            return put(n, { ...v, [KEY[n]]: v[KEY[n]] ?? next[n] });
          },
          put,
          del: async (n, k) => { writable(); data[n].delete(k); },
          clear: async (n) => { writable(); data[n].clear(); },
          by: async (n, index, key) => sorted(n).filter((x) => given(x[index]) && (key === undefined || x[index] === key)),
          between: async (from, to) => sorted('transactions').filter((x) => (!from || x.date >= from) && (!to || x.date <= to)),
        });
      } catch (e) { state = before; throw e; }
    },
  };
}
