// Ghi một lô sao kê vào sổ và gỡ nó ra. Lô lớn phải chia nhiều lượt gọi, nên hỏng giữa chừng thì tự gỡ phần đã ghi: người dùng chỉ thấy "đủ cả lô" hoặc "không có gì".
const BATCH = 5000; // giới hạn của import và import/check
const BULK = 1000; // giới hạn của transactions/bulk
const PAGE = 500;
const MOST = 20000; // quá số này thì không dò trùng với các khoản đang có

const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

export async function checkKeys(api, keys) {
  const existing = new Set();
  const deleted = new Set();
  for (const part of chunks(keys, BATCH)) {
    const r = await api.checkImport(part);
    for (const k of r.existing) existing.add(k);
    for (const k of r.deleted) deleted.add(k);
  }
  return { existing, deleted };
}

async function* pages(api, filter) {
  for (let offset = 0; ; offset += PAGE) {
    const r = await api.transactions({ ...filter, limit: PAGE, offset });
    yield r;
    if (offset + PAGE >= r.total) return;
  }
}
/** Các khoản đang có trong khoảng ngày, hoặc null khi quá nhiều. */
export async function loadBook(api, from, to) {
  const out = [];
  for await (const r of pages(api, { from, to })) {
    if (r.total > MOST) return null;
    out.push(...r.items);
  }
  return out;
}

const range = (items) => items.reduce((r, x) => ({ from: x.date < r.from ? x.date : r.from, to: x.date > r.to ? x.date : r.to }), { from: '9999', to: '0000' });
/**
 * Mã các khoản vừa tạo từ `items`. API nhập không trả mã nên phải tìm theo khoá.
 * Lô lớn: khoản được tạo theo thứ tự và mã tăng dần; nếu mã đầu và mã cuối cách nhau đúng số khoản thì các mã ở giữa chắc chắn là của lô này.
 */
async function idsOf(api, wallet_id, items, { whole, since }) {
  const find = async (x) => {
    for await (const r of pages(api, { from: x.date, to: x.date, wallet_id, type: x.type })) {
      const hit = r.items.find((y) => y.import_key === x.import_key);
      if (hit) return hit.id;
    }
    return null;
  };
  if (whole && items.length > PAGE) {
    const [a, b] = [await find(items[0]), await find(items.at(-1))];
    if (a && b && b - a === items.length - 1) return items.map((_, i) => a + i);
  }
  const keys = new Set(items.map((x) => x.import_key));
  const ids = [];
  for await (const r of pages(api, { ...range(items), wallet_id })) {
    for (const x of r.items) if (keys.has(x.import_key) && (whole || x.created_at >= since)) ids.push(x.id);
  }
  return ids;
}

/** Xoá vào thùng rác; khoản đã bị xoá từ trước thì bỏ qua. */
async function remove(api, ids, onstep = () => {}) {
  let done = 0;
  for (const part of chunks(ids, BULK)) {
    try {
      await api.bulkTransactions({ ids: part, action: 'delete' });
    } catch (e) {
      if (e.code !== 'VALIDATION') throw e;
      for (const id of part) await api.deleteTransaction(id).catch((x) => { if (x.code !== 'NOT_FOUND') throw x; });
    }
    onstep(done += part.length);
  }
}
async function revert(api, changes) {
  for (const { id, before } of [...changes].reverse()) await api.updateTransaction(id, before).catch((e) => { if (e.code !== 'NOT_FOUND') throw e; });
}

/**
 * @returns { imported, skipped, merged, ids, changes }
 * Lỗi được ném lại kèm `left`: null khi sổ đã trở về như cũ, hoặc { ids, changes } là phần chưa gỡ được.
 */
export async function commit(api, wallet_id, { items, changes, force }, onstep = () => {}) {
  const since = new Date().toISOString(); // máy chủ chạy trên cùng máy nên cùng đồng hồ
  const changed = [];
  const ids = [];
  const counts = { imported: 0, skipped: 0 };
  let trying = null;
  try {
    for (const c of changes) { await api.updateTransaction(c.id, c.body); changed.push(c); }
    for (const part of chunks(items, BATCH)) {
      onstep(counts.imported + counts.skipped, items.length);
      trying = part;
      const r = await api.importTransactions(part, { force });
      counts.imported += r.imported;
      counts.skipped += r.skipped;
      const made = r.imported ? await idsOf(api, wallet_id, part, { whole: !r.skipped, since }) : [];
      trying = null;
      ids.push(...made);
    }
    return { ...counts, merged: changed.length, ids, changes: changed };
  } catch (e) {
    e.left = null;
    try {
      // Mất liên lạc giữa chừng thì không biết lượt cuối đã ghi chưa: tìm lại theo khoá và thời điểm.
      if (trying && e.code !== 'VALIDATION') ids.push(...await idsOf(api, wallet_id, trying, { whole: false, since }));
      await remove(api, ids);
      await revert(api, changed);
    } catch { e.left = { ids, changes: changed }; }
    throw e;
  }
}

export async function undoBatch(api, { ids, changes }, onstep) {
  await remove(api, ids, onstep);
  await revert(api, changes);
}

/** Lần lượt tìm các khoản của lô theo trang của sổ, dừng khi đủ `want` khoản. Trả về hàm lấy tiếp. */
export function batchReader(api, { ids, wallet_id, from, to }) {
  const mine = new Set(ids);
  const it = pages(api, { from, to, wallet_id });
  let spare = [];
  let ended = false;
  return async (want) => {
    while (spare.length < want && !ended) {
      const { value, done } = await it.next();
      if (done) ended = true; else spare.push(...value.items.filter((x) => mine.has(x.id)));
    }
    const items = spare.slice(0, want);
    spare = spare.slice(want);
    return { items, more: spare.length > 0 || !ended };
  };
}
