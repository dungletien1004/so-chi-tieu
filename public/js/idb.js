// Bọc IndexedDB thành vài thao tác nhỏ. Mỗi tx là một transaction nguyên tử.
import { ApiError } from './errors.js';
import { t } from './i18n.js';
import { readBackup, upgradeFromV1, upgradeToV3 } from './migrate.js';

const VERSION = 3;
const STORES = ['wallets', 'categories', 'transactions', 'budgets', 'recurring', 'import_keys', 'meta', 'old'];
const BLOCKED_MS = 4000;
const wrap = (req) => new Promise((ok, bad) => { req.onsuccess = () => ok(req.result); req.onerror = () => bad(req.error); });
const failure = (message) => new ApiError(message, { status: 500, code: 'INTERNAL' });

/** Các thao tác trên một transaction đang mở; test-frontend/memstore.mjs có cùng giao diện. */
function operations(tr) {
  const st = (n) => tr.objectStore(n);
  return {
    all: (n) => wrap(st(n).getAll()),
    get: (n, key) => wrap(st(n).get(key)),
    add: (n, value) => wrap(st(n).add(value)),
    put: (n, value) => wrap(st(n).put(value)),
    del: (n, key) => wrap(st(n).delete(key)),
    clear: (n) => wrap(st(n).clear()),
    /** Bản ghi có `index` bằng `key`; không truyền `key` thì mọi bản ghi có `index` khác null. */
    by: (n, index, key) => wrap(st(n).index(index).getAll(key)),
    between: (from, to) => {
      const range = from && to ? IDBKeyRange.bound(from, to) : from ? IDBKeyRange.lowerBound(from) : to ? IDBKeyRange.upperBound(to) : null;
      return wrap(st('transactions').index('date').getAll(range));
    },
  };
}

function createStores(db, tr, from) {
  const auto = { keyPath: 'id', autoIncrement: true };
  if (from < 1) {
    db.createObjectStore('categories', auto);
    const tx = db.createObjectStore('transactions', auto);
    tx.createIndex('date', 'date');
    tx.createIndex('category_id', 'category_id');
    db.createObjectStore('budgets', { keyPath: 'category_id' });
    db.createObjectStore('meta', { keyPath: 'key' }); // seeded, sample, budget_total
  }
  if (from < 2) {
    db.createObjectStore('wallets', auto);
    db.createObjectStore('recurring', auto);
    db.createObjectStore('old', { keyPath: 'version' }); // bản sao trước khi nâng cấp
    // null không được đánh chỉ mục, nên chỉ mục deleted_at chỉ chứa thùng rác.
    for (const name of ['wallet_id', 'to_wallet_id', 'recurring_id', 'deleted_at']) tr.objectStore('transactions').createIndex(name, name);
  }
  if (from < 3) {
    db.createObjectStore('import_keys', { keyPath: 'key' });
    tr.objectStore('transactions').createIndex('import_key', 'import_key');
  }
}

function open(name) {
  return new Promise((ok, bad) => {
    const req = indexedDB.open(name, VERSION);
    let upgrading = false;
    let cause = null;
    let blocked = null;
    req.onupgradeneeded = (e) => {
      clearTimeout(blocked);
      const tr = req.transaction;
      upgrading = e.oldVersion > 0;
      createStores(req.result, tr, e.oldVersion);
      if (!upgrading) return;
      // Lỗi ở bất kỳ đâu thì huỷ cả transaction: trình duyệt trả DB về đúng bản cũ.
      (e.oldVersion === 1 ? upgradeFromV1 : upgradeToV3)(operations(tr)).catch((err) => {
        cause = err;
        try { tr.abort(); } catch { /* đã tự huỷ */ }
      });
    };
    req.onsuccess = () => {
      clearTimeout(blocked);
      // Tab khác cần nâng cấp DB: nhường chỗ thay vì chặn nó.
      req.result.onversionchange = () => req.result.close();
      ok(req.result);
    };
    req.onerror = () => {
      clearTimeout(blocked);
      bad(upgrading ? upgradeFailure(name, cause || req.error) : req.error);
    };
    // Tab chạy bản cũ tự nhường chỗ khi rảnh; chỉ báo khi nó giữ quá lâu.
    req.onblocked = () => {
      blocked = setTimeout(() => bad(failure(t('Sổ đang mở ở một tab khác nên chưa nâng cấp được. Đóng các tab Sổ Chi Tiêu khác rồi thử lại.'))), BLOCKED_MS);
    };
  });
}

/** Lỗi kèm `rescue()`: đọc sổ bản cũ thành file sao lưu, để người dùng có đường lấy dữ liệu ra. */
function upgradeFailure(name, cause) {
  console.error('Không nâng cấp được sổ:', cause);
  const kept = t('Chưa nâng cấp được sổ lên bản mới. Dữ liệu cũ vẫn còn nguyên trong trình duyệt này.');
  const err = failure(cause?.name === 'QuotaExceededError' ? `${kept} ${t('Bộ nhớ trình duyệt đã đầy. Giải phóng dung lượng máy rồi thử lại.')}` : kept);
  err.rescue = async () => {
    const db = await wrap(indexedDB.open(name)); // không nêu phiên bản: mở đúng bản đang có
    try {
      const data = await readBackup(operations(db.transaction([...db.objectStoreNames])), { schema: db.version });
      return new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    } finally { db.close(); }
  };
  return err;
}

function friendly(e) {
  if (e instanceof ApiError) return e;
  console.error(e);
  if (e?.name === 'QuotaExceededError') return failure(t('Bộ nhớ trình duyệt đã đầy nên chưa lưu được. Giải phóng dung lượng máy rồi thử lại.'));
  if (e?.name === 'VersionError') return failure(t('Sổ này đã được mở bằng phiên bản mới hơn. Tải lại trang để dùng bản mới.'));
  return failure(t('Trình duyệt không cho lưu dữ liệu. Nếu đang ở cửa sổ ẩn danh, hãy mở bằng cửa sổ thường.'));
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
        let out;
        try {
          out = await fn(operations(tr));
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
