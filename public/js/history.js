// Thống kê nhỏ trên các giao dịch gần đây để đỡ phải gõ lại. Module thuần; mọi danh sách vào đều xếp mới nhất trước.
import { shiftDate } from './format.js';
import { fold } from './text.js';

const DAY = 864e5;
const isEntry = (x) => x.type === 'income' || x.type === 'expense';

/** Xếp danh mục theo số lần dùng trong 60 ngày gần nhất; bằng nhau thì giữ thứ tự cũ. */
export function byFrequency(categories, past, today) {
  const from = shiftDate(today, -60);
  const count = new Map();
  for (const x of past) if (x.date >= from && x.date <= today) count.set(x.category_id, (count.get(x.category_id) || 0) + 1);
  return [...categories].sort((a, b) => (count.get(b.id) || 0) - (count.get(a.id) || 0));
}

function groups(list, keyOf) {
  const out = new Map();
  for (const x of list) {
    const key = keyOf(x);
    if (out.has(key)) out.get(key).count++; else out.set(key, { tx: x, count: 1 });
  }
  return [...out.values()];
}

/** Các khoản lặp nhiều nhất trong 90 ngày; mỗi khoản là lần ghi gần nhất. */
export function repeats(past, today, max = 4) {
  const from = shiftDate(today, -90);
  // Không có ghi chú thì chỉ coi là cùng một khoản khi trùng cả số tiền.
  return groups(past.filter((x) => isEntry(x) && x.date >= from), (x) => [x.type, x.category_id, fold(x.note).trim() || x.amount].join('/'))
    .filter((g) => g.count > 1).sort((a, b) => b.count - a.count).slice(0, max).map((g) => g.tx);
}

/** Ghi chú cũ có chứa chữ đang gõ; bắt đầu bằng chữ đó thì xếp trước. */
export function matchNotes(past, text, max = 5) {
  const q = fold(text).trim();
  if (!q) return [];
  const rank = (x) => (fold(x.note).startsWith(q) ? 0 : 1);
  return groups(past.filter((x) => isEntry(x) && x.note && fold(x.note).includes(q)), (x) => fold(x.note).trim())
    .sort((a, b) => rank(a.tx) - rank(b.tx) || b.count - a.count).slice(0, max).map((g) => g.tx);
}

const newest = (list) => list.reduce((a, b) => (!a || b.id > a.id ? b : a), null);
// Khoản do quy tắc định kỳ sinh hoặc nhập từ sao kê không phải là ví người dùng tự chọn.
const byHand = (x) => !x.recurring_id && !x.import_key;
/** Ví của khoản thu chi ghi tay gần nhất; chưa có thì ví đầu tiên. `wallets`: các ví đang dùng. */
export function lastWallet(past, wallets) {
  const ids = new Set(wallets.map((w) => w.id));
  return newest(past.filter((x) => isEntry(x) && byHand(x) && ids.has(x.wallet_id)))?.wallet_id ?? wallets[0]?.id;
}
/** Cặp ví của lần chuyển khoản gần nhất; chưa có thì từ ví `from` sang ví còn lại đầu tiên. */
export function lastTransfer(past, wallets, from) {
  const ids = new Set(wallets.map((w) => w.id));
  const tx = newest(past.filter((x) => x.type === 'transfer' && byHand(x) && ids.has(x.wallet_id) && ids.has(x.to_wallet_id)));
  return tx ? [tx.wallet_id, tx.to_wallet_id] : [from, wallets.find((w) => w.id !== from)?.id];
}

// Khoản do quy tắc định kỳ tự sinh không phải là người dùng ghi.
const written = (past) => past.filter((x) => !x.recurring_id).map((x) => Date.parse(x.created_at)).filter(Number.isFinite);

/** Đã từng ghi, nhưng 7 ngày qua chưa ghi thêm khoản nào. */
export function isReturning(past, now) {
  const times = written(past);
  return times.length > 0 && now - Math.max(...times) >= 7 * DAY;
}

/** Nên nhắc sao lưu: từ 20 giao dịch mới trở lên và ít nhất 14 ngày kể từ lần sao lưu (hoặc khoản đầu tiên). */
export function backupDue(past, last, now) {
  const times = past.map((x) => Date.parse(x.created_at)).filter(Number.isFinite);
  const since = last ? Date.parse(last) : Math.min(...times);
  return now - since >= 14 * DAY && times.filter((x) => (last ? x > since : true)).length >= 20;
}
