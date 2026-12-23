// Ghi một lô sao kê vào sổ và gỡ nó ra. Mỗi việc là một lượt gọi nguyên tử: "đủ cả lô" hoặc "không có gì".
// Chỉ file trên `BATCH` dòng mới phải chia lượt; khi đó hỏng giữa chừng thì tự gỡ phần đã ghi.
const BATCH = 100_000; // giới hạn của import, import/check và bulk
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

/**
 * Mã các khoản vừa tạo từ `items` khi không nhận được câu trả lời của lần ghi. Lần ghi đó là nguyên tử nên hoặc có đủ, hoặc không có gì.
 * `since` để không nhận nhầm khoản cũ mang cùng khoá.
 */
async function findMade(api, wallet_id, items, since) {
  const keys = new Set(items.map((x) => x.import_key));
  const dates = items.reduce((r, x) => ({ from: x.date < r.from ? x.date : r.from, to: x.date > r.to ? x.date : r.to }), { from: '9999', to: '0000' });
  const ids = [];
  for await (const r of pages(api, { ...dates, wallet_id })) {
    for (const x of r.items) if (keys.has(x.import_key) && x.created_at >= since) ids.push(x.id);
  }
  return ids;
}

/** Sổ có thể bị thay giữa hai lượt ghi, khi đó mã ví, mã khoản đang giữ trỏ sang thứ khác: hỏi lại trước mỗi lượt. */
async function mustBeSame(same) {
  if (!await same()) throw Object.assign(new Error('Sổ đã được thay.'), { code: 'BOOK_CHANGED' });
}
/** Xoá vào thùng rác; khoản đã bị xoá từ trước thì bỏ qua. */
async function remove(api, ids, same) {
  for (const part of chunks(ids, BATCH)) {
    await mustBeSame(same);
    await api.bulkTransactions({ ids: part, action: 'delete', skip_missing: true });
  }
}
async function revert(api, changes, same) {
  for (const { id, before } of [...changes].reverse()) {
    await mustBeSame(same);
    await api.updateTransaction(id, before).catch((e) => { if (e.code !== 'NOT_FOUND') throw e; });
  }
}

/**
 * @param onstep (số đã ghi, tổng); máy chủ không báo giữa chừng nên khi đó chỉ được gọi giữa hai lượt
 * @param same () -> Promise<boolean>: vẫn là sổ lúc bắt đầu. Sổ bị thay thì ném lỗi mã BOOK_CHANGED và không đụng gì tới sổ mới.
 * @returns { imported, skipped, merged, ids, changes }
 * Lỗi được ném lại kèm `left`: null khi sổ đã trở về như cũ, hoặc { ids, changes } là phần chưa gỡ được.
 */
export async function commit(api, wallet_id, { items, changes, force }, onstep = () => {}, same = async () => true) {
  const since = new Date().toISOString(); // máy chủ chạy trên cùng máy nên cùng đồng hồ
  const changed = [];
  const ids = [];
  const counts = { imported: 0, skipped: 0 };
  let trying = null;
  try {
    for (const c of changes) { await mustBeSame(same); await api.updateTransaction(c.id, c.body); changed.push(c); }
    for (const part of chunks(items, BATCH)) {
      const before = counts.imported + counts.skipped;
      onstep(before, items.length);
      await mustBeSame(same);
      trying = part;
      const r = await api.importTransactions(part, { force, onprogress: (n) => onstep(before + n, items.length) });
      trying = null;
      counts.imported += r.imported;
      counts.skipped += r.skipped;
      for (const id of r.ids) ids.push(id);
    }
    return { ...counts, merged: changed.length, ids, changes: changed };
  } catch (e) {
    e.left = null;
    if (e.code === 'BOOK_CHANGED') throw e;
    try {
      // Mất liên lạc giữa chừng thì không biết lượt cuối đã ghi chưa: tìm lại theo khoá và thời điểm.
      if (trying && e.code !== 'VALIDATION') for (const id of await findMade(api, wallet_id, trying, since)) ids.push(id);
      await remove(api, ids, same);
      await revert(api, changed, same);
    } catch (x) {
      if (x.code === 'BOOK_CHANGED') throw Object.assign(x, { left: null });
      e.left = { ids, changes: changed };
    }
    throw e;
  }
}

export async function undoBatch(api, { ids, changes }, same = async () => true) {
  await remove(api, ids, same);
  await revert(api, changes, same);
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
