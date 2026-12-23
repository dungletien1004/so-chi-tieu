// Bọc IndexedDB thành vài thao tác nhỏ. Mỗi tx là một transaction nguyên tử.
import { ApiError } from './errors.js';
import { t } from './i18n.js';
import { addImportKey, packKeys, readBackup, upgradeFromV1 } from './migrate.js';

const VERSION = 5;
const STORES = ['wallets', 'categories', 'transactions', 'budgets', 'recurring', 'key_packs', 'meta', 'old'];
// Các hạn dưới đây đếm bằng nhịp một giây chứ không bằng đồng hồ: luồng chính bị nghẽn lâu thì chỉ mất một nhịp, và sự kiện đang chờ kịp tới trước.
const TICK_MS = 1000;
const BLOCKED_TICKS = 4;
const SILENT_TICKS = 8; // không có dấu hiệu gì trong ngần này nhịp thì báo lỗi thay vì chờ mãi
const NUDGE_MS = 150;
const wrap = (req) => new Promise((ok, bad) => { req.onsuccess = () => ok(req.result); req.onerror = () => bad(req.error); });
const failure = (message) => new ApiError(message, { status: 500, code: 'INTERNAL' });

/** Các thao tác trên một transaction đang mở; memstore.js có cùng giao diện. */
function operations(tr) {
  const st = (n) => tr.objectStore(n);
  return {
    all: (n) => wrap(st(n).getAll()),
    get: (n, key) => wrap(st(n).get(key)),
    add: (n, value) => wrap(st(n).add(value)),
    put: (n, value) => wrap(st(n).put(value)),
    /** Ghi nhiều bản ghi, chỉ chờ lệnh cuối. Lệnh nào hỏng thì trình duyệt tự huỷ transaction. */
    putMany: (n, rows) => {
      let last;
      for (const x of rows) last = st(n).put(x);
      return last ? wrap(last) : Promise.resolve();
    },
    del: (n, key) => wrap(st(n).delete(key)),
    clear: (n) => wrap(st(n).clear()),
  };
}

function createStores(db, tr, from) {
  const auto = { keyPath: 'id', autoIncrement: true };
  if (from < 1) {
    db.createObjectStore('categories', auto);
    db.createObjectStore('transactions', auto);
    db.createObjectStore('budgets', { keyPath: 'category_id' });
    db.createObjectStore('meta', { keyPath: 'key' }); // seeded, sample, budget_total, rev
  }
  if (from < 2) {
    db.createObjectStore('wallets', auto);
    db.createObjectStore('recurring', auto);
    db.createObjectStore('old', { keyPath: 'version' }); // bản sao trước khi nâng cấp
  }
  if (from < 5) db.createObjectStore('key_packs', auto);
  // Bản 4: mọi lần đọc đi qua cache.js nên chỉ mục chỉ còn làm chậm việc ghi. Đổi số phiên bản cũng để mã cũ, vốn không
  // cập nhật meta 'rev', không mở được sổ này nữa: nó ghi mà tab khác không biết thì bộ đệm sẽ lệch.
  const st = tr.objectStore('transactions');
  for (const name of [...st.indexNames]) st.deleteIndex(name);
}

/*
 * Một yêu cầu mở IndexedDB đã gửi thì không huỷ được, và các yêu cầu sau xếp hàng chờ nó mà không nhận sự kiện nào. Hai hệ quả:
 *
 * 1. Người dùng rời trang lúc sổ đang mở lần đầu: trình duyệt cất trang đó vào bộ nhớ quay lại (bfcache) và đóng băng nó, nên bước tạo sổ
 *    không bao giờ chạy xong và mọi lần mở sau chờ mãi, kể cả sau khi tải lại. Trang đang chờ phải tự gỡ: nudge() gửi một tin, và trình duyệt
 *    bỏ hẳn trang bị cất khi có tin tới cho nó. Trình duyệt nào không làm vậy thì còn SILENT_TICKS.
 * 2. Sổ bị tab khác giữ, ta báo lỗi, rồi tab kia đóng: chính yêu cầu cũ chạy việc nâng cấp, còn yêu cầu của nút "Thử lại" đứng sau nó. Vì vậy
 *    các yêu cầu của cùng một sổ dùng chung một `desk`: người đang chờ nhận kết nối từ yêu cầu nào xong trước, và khi có yêu cầu đang nâng cấp,
 *    ở tab này hay tab khác, thì không ai bị coi là chờ trong im lặng.
 */
const desks = new Map();
const deskOf = (name) => {
  if (!desks.has(name)) desks.set(name, { waiters: new Set(), requests: 0, blocked: false, upgrading: false });
  return desks.get(name);
};

let line = null;
function listen() {
  if (line || !('BroadcastChannel' in globalThis)) return;
  line = new BroadcastChannel('sochitieu-open');
  line.unref?.(); // trong Node (test), kênh đang mở không được giữ tiến trình sống
  // Phải có người nghe thì trang bị cất mới bị bỏ khi có tin.
  line.addEventListener('message', ({ data }) => { if (data?.upgrading) stir(desks.get(data.upgrading), data.part); });
}
const nudge = () => line?.postMessage('waiting');

/** Việc nâng cấp còn đang chạy: tính lại hạn cho người đang chờ, và cho họ biết tiến độ (nếu có). */
function stir(desk, part) {
  for (const w of desk?.waiters ?? []) {
    w.quiet = 0;
    if (part) w.onprogress?.(...part);
  }
}

/** Gửi một yêu cầu mở. Kết quả giao cho người chờ lâu nhất, không nhất thiết là người đã gửi. */
function request(name, desk) {
  const req = indexedDB.open(name, VERSION);
  let old = false; // đang nâng cấp một sổ đã có, chứ không phải tạo sổ mới
  let cause = null;
  let beat;
  desk.requests++;
  const over = () => {
    clearInterval(beat);
    desk.requests--;
    desk.blocked = desk.upgrading = false;
    stir(desk);
  };
  req.onupgradeneeded = (e) => {
    const tr = req.transaction;
    old = e.oldVersion > 0;
    desk.blocked = false;
    desk.upgrading = true;
    // Đọc, đối chiếu và ghi xuống đĩa không có phần trăm, nên còn báo đều đặn là "vẫn đang chạy". Trang bị đóng băng thì nhịp này dừng.
    const alive = (part) => { stir(desk, part); line?.postMessage({ upgrading: name, part }); };
    if (old) beat = setInterval(alive, TICK_MS);
    createStores(req.result, tr, e.oldVersion);
    if (!old) return;
    // Lỗi ở bất kỳ đâu thì huỷ cả transaction: trình duyệt trả DB về đúng bản cũ.
    const upgrade = { 1: upgradeFromV1, 2: addImportKey, 3: packKeys, 4: packKeys }[e.oldVersion];
    upgrade(operations(tr), { onprogress: (...part) => alive(part) }).then(() => {
      if (e.oldVersion >= 3) req.result.deleteObjectStore('import_keys'); // đã chuyển sang key_packs
    }).catch((err) => {
      cause = err;
      try { tr.abort(); } catch { /* đã tự huỷ */ }
    });
  };
  req.onsuccess = () => {
    over();
    // Tab khác cần nâng cấp DB: nhường chỗ thay vì chặn nó.
    req.result.onversionchange = () => req.result.close();
    const [next] = desk.waiters;
    if (next) next.ok(req.result); else req.result.close(); // không còn ai chờ
  };
  req.onerror = () => {
    over();
    // Còn yêu cầu khác trong hàng thì để nó quyết định.
    const [next] = desk.waiters;
    if (next && desk.requests < desk.waiters.size) next.bad(old ? upgradeFailure(name, cause || req.error) : req.error);
  };
  req.onblocked = () => { desk.blocked = true; stir(desk); };
}

const open = (name, onprogress) => new Promise((resolve, reject) => {
  listen();
  const desk = deskOf(name);
  const poke = setTimeout(nudge, NUDGE_MS);
  const done = (settle) => (value) => {
    clearTimeout(poke);
    clearInterval(timer);
    desk.waiters.delete(me);
    settle(value);
  };
  const me = { onprogress, quiet: 0, ok: done(resolve), bad: done(reject) };
  const timer = setInterval(() => {
    if (desk.upgrading) return;
    me.quiet++;
    if (me.quiet % 2 === 0) nudge(); // trang giữ sổ có thể vừa mới bị cất
    // Tab chạy bản cũ tự nhường chỗ khi rảnh; chỉ báo khi nó giữ quá lâu.
    if (desk.blocked && me.quiet >= BLOCKED_TICKS) me.bad(failure(t('Sổ đang mở ở một tab khác nên chưa nâng cấp được. Đóng các tab Sổ Chi Tiêu khác rồi thử lại.')));
    else if (me.quiet >= SILENT_TICKS) me.bad(failure(t('Trình duyệt chưa mở được sổ. Dữ liệu của bạn không bị ảnh hưởng. Hãy thử lại; nếu vẫn vậy, đóng các tab Sổ Chi Tiêu khác.')));
  }, TICK_MS);
  desk.waiters.add(me);
  try { request(name, desk); } catch (e) { me.bad(e); }
});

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

/** @param onprogress (done, total) được gọi nhiều lần trong lúc nâng cấp sổ cũ, có thể kéo dài nhiều giây. */
export function openStore(name = 'sochitieu', { onprogress } = {}) {
  let db = null;
  const conn = () => (db ||= open(name, onprogress).catch((e) => { db = null; throw e; }));
  // Trang bị cất đi hay đóng băng thì nhả kết nối, để tab khác nâng cấp hay xoá sổ được. Quay lại thì lần dùng kế tiếp tự mở.
  const release = () => { const old = db; db = null; old?.then((x) => x.close(), () => {}); };
  globalThis.addEventListener?.('pagehide', release);
  globalThis.document?.addEventListener('freeze', release);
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
        const slow = setTimeout(nudge, 1500); // có thể một trang bị cất đang giữ transaction dở
        const done = new Promise((ok, bad) => {
          tr.oncomplete = () => ok();
          tr.onabort = () => bad(tr.error || new DOMException('aborted', 'AbortError'));
        });
        done.catch(() => {}).finally(() => clearTimeout(slow));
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
