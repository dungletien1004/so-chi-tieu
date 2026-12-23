// Bọc IndexedDB thành vài thao tác nhỏ. Mỗi tx là một transaction nguyên tử.
import { ApiError } from './errors.js';
import { t } from './i18n.js';

const STORES = ['categories', 'transactions', 'budgets', 'meta'];
const wrap = (req) => new Promise((ok, bad) => { req.onsuccess = () => ok(req.result); req.onerror = () => bad(req.error); });

function open(name) {
  return new Promise((ok, bad) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('categories', { keyPath: 'id', autoIncrement: true });
      const tx = db.createObjectStore('transactions', { keyPath: 'id', autoIncrement: true });
      tx.createIndex('date', 'date');
      tx.createIndex('category_id', 'category_id');
      db.createObjectStore('budgets', { keyPath: 'category_id' });
      db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      // Tab khác cần nâng cấp DB: nhường chỗ thay vì chặn nó.
      req.result.onversionchange = () => req.result.close();
      ok(req.result);
    };
    req.onerror = () => bad(req.error);
  });
}

function friendly(e) {
  if (e instanceof ApiError) return e;
  console.error(e);
  const full = e?.name === 'QuotaExceededError';
  return new ApiError(full
    ? t('Bộ nhớ trình duyệt đã đầy nên chưa lưu được. Giải phóng dung lượng máy rồi thử lại.')
    : t('Trình duyệt không cho lưu dữ liệu. Nếu đang ở cửa sổ ẩn danh, hãy mở bằng cửa sổ thường.'), { status: 500, code: 'INTERNAL' });
}

export function openStore(name = 'sochitieu') {
  let db = null;
  const conn = () => (db ||= open(name).catch((e) => { db = null; throw e; }));
  return {
    /** fn chỉ được await các thao tác của `ops`, nếu không IndexedDB sẽ tự đóng transaction. */
    async tx(mode, fn) {
      try {
        let tr;
        try {
          tr = (await conn()).transaction(STORES, mode);
        } catch (e) {
          if (e.name !== 'InvalidStateError') throw e;
          db = null; // kết nối đã bị đóng: mở lại một lần
          tr = (await conn()).transaction(STORES, mode);
        }
        const done = new Promise((ok, bad) => {
          tr.oncomplete = () => ok();
          tr.onabort = () => bad(tr.error || new DOMException('aborted', 'AbortError'));
        });
        done.catch(() => {});
        const st = (n) => tr.objectStore(n);
        const ops = {
          all: (n) => wrap(st(n).getAll()),
          get: (n, key) => wrap(st(n).get(key)),
          add: (n, value) => wrap(st(n).add(value)),
          put: (n, value) => wrap(st(n).put(value)),
          del: (n, key) => wrap(st(n).delete(key)),
          clear: (n) => wrap(st(n).clear()),
          between: (from, to) => {
            const range = from && to ? IDBKeyRange.bound(from, to) : from ? IDBKeyRange.lowerBound(from) : to ? IDBKeyRange.upperBound(to) : null;
            return wrap(st('transactions').index('date').getAll(range));
          },
          countOfCategory: (id) => wrap(st('transactions').index('category_id').count(id)),
        };
        let out;
        try {
          out = await fn(ops);
        } catch (e) {
          try { tr.abort(); } catch { /* đã tự huỷ */ }
          await done.catch(() => {});
          throw tr.error?.name === 'QuotaExceededError' ? tr.error : e;
        }
        await done;
        return out;
      } catch (e) {
        throw friendly(e);
      }
    },
  };
}
