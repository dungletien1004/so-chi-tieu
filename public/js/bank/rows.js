// Từ giao dịch đọc được tới các dòng trên màn hình xem trước, và từ các dòng đó tới thứ sẽ ghi vào sổ. Module thuần.
import { MAX_NOTE } from '../core.js';
import { shiftDate } from '../format.js';
import { hash } from '../statement/text.js';
import { fold } from '../text.js';
import { partyKey } from './learn.js';

export const typeOf = (tx) => (tx.amount < 0 ? 'expense' : 'income');
/** Chữ chính của dòng, cũng là ghi chú sẽ lưu: có người nhận mà mô tả chưa nhắc tới thì viết người nhận trước. */
export function titleOf(tx) {
  const what = tx.description || tx.rawDescription || '';
  const who = tx.counterparty || '';
  const text = !who || fold(what).includes(fold(who)) ? what : what ? `${who}: ${what}` : who;
  return text.trim().slice(0, MAX_NOTE).replace(/[\ud800-\udbff]$/, '');
}

/** Lấy mỗi khoản trong sổ ra ghép nhiều nhất một lần: hai ly cà phê cùng giá không cùng trỏ về một khoản cũ. */
function pool(list, keyOf) {
  const map = new Map();
  for (const x of list) { const k = keyOf(x); if (map.has(k)) map.get(k).push(x); else map.set(k, [x]); }
  return (key) => map.get(key)?.shift();
}

/**
 * @param txs     giao dịch chuẩn hoá, đã có `key`
 * @param wallet  mã ví nhận
 * @param existing, deleted, undone  Set khoá: đã từng nhập; trong đó đã bị xoá; và bị gỡ do vừa hoàn tác cả lô
 * @param book    giao dịch đang có trong khoảng ngày của sao kê (nới một ngày mỗi đầu), hoặc null khi không dò được
 * @param guess   (nhóm, loại, tiêu đề) -> { cat, how } | null
 */
export function buildRows(txs, { wallet, existing, deleted, undone = new Set(), book, guess }) {
  const mine = new Set(txs.map((x) => x.key));
  const others = (book ?? []).filter((x) => !x.import_key || !mine.has(x.import_key));
  const signed = (x) => (x.type === 'expense' ? -x.amount : x.amount);
  const entries = others.filter((x) => x.type === 'income' || x.type === 'expense');
  const moves = others.filter((x) => x.type === 'transfer' && (x.wallet_id === wallet || x.to_wallet_id === wallet));
  const at = (x) => `${x.date}|${signed(x)}`;
  const takeMove = pool(moves, (x) => `${x.date}|${x.wallet_id === wallet ? -x.amount : x.amount}`);
  const takeTwin = pool(entries.filter((x) => x.wallet_id === wallet), at);
  const takeNear = pool(entries.filter((x) => x.wallet_id !== wallet), at);

  const rows = txs.map((tx, i) => {
    const type = typeOf(tx);
    const title = titleOf(tx);
    const group = partyKey(tx);
    const state = !existing.has(tx.key) ? 'new' : !deleted.has(tx.key) ? 'live' : undone.has(tx.key) ? 'new' : 'gone';
    const row = { i, tx, type, title, group, state, force: deleted.has(tx.key), on: state === 'new', choice: null, how: null, recorded: null, twin: null, pair: null, merge: false };
    const g = guess(group, type, title);
    if (g) { row.choice = { cat: g.cat }; row.how = g.how; }
    return row;
  });
  // Dòng đã có thì khoản của nó đã bị loại khỏi `others`, nên chỉ xét các dòng còn lại. Mỗi loại khớp đi hết một lượt trước khi sang loại sau.
  const open = rows.filter((r) => r.state !== 'live');
  // Hàng chục nghìn dòng nhưng chỉ vài trăm ngày: tính ngày kề một lần cho mỗi ngày.
  const near = new Map();
  const beside = (date) => { if (!near.has(date)) near.set(date, [shiftDate(date, -1), shiftDate(date, 1)]); return near.get(date); };
  if (moves.length) {
    for (const datesOf of [(d) => [d], beside]) {
      for (const r of open) if (!r.recorded) for (const d of datesOf(r.tx.date)) r.recorded ??= takeMove(`${d}|${r.tx.amount}`) ?? null;
    }
  }
  for (const r of open) if (!r.recorded) r.twin = takeTwin(`${r.tx.date}|${r.tx.amount}`) ?? null;
  // Cùng ngày, cùng số tiền nhưng ngược chiều ở một ví khác: có thể là tiền của mình chuyển qua lại. Xét trước khoản trùng ở ví khác vì số khớp ngược chiều hiếm hơn.
  for (const r of open) if (!r.recorded && !r.twin) r.pair = takeNear(`${r.tx.date}|${-r.tx.amount}`) ?? null;
  for (const r of open) if (!r.recorded && !r.twin && !r.pair) r.twin = takeNear(`${r.tx.date}|${r.tx.amount}`) ?? null;
  // Cùng ví, cùng ngày, cùng số tiền, cùng chiều thì gần như chắc là một: mặc định không nhập, người dùng vẫn chọn lại được. Trùng với ví khác thì chỉ nhắc.
  for (const r of open) if (r.recorded || (r.twin && r.twin.wallet_id === wallet)) r.on = false;
  return rows;
}

/** Tin dán vào không có khoá của ngân hàng. Khoá này chỉ nhận ra khi dán lại đúng tin đó; trùng với sao kê thì phải dò theo ngày và số tiền. */
export function messageKeys(list, uid) {
  const seen = new Map();
  return list.map((m) => {
    const base = `msg1|wallet:${uid}|${m.date}|${m.time ?? ''}|${m.amount}|${m.balance ?? ''}|${hash(m.text.replace(/\s+/g, ' ').trim())}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...m, key: n > 1 ? `${base}#${n}` : base };
  });
}

/** Tiền trong bộ dòng: { count, in, out }. */
export function totals(rows) {
  const sum = { count: 0, in: 0, out: 0 };
  for (const r of rows) { sum.count++; if (r.tx.amount < 0) sum.out -= r.tx.amount; else sum.in += r.tx.amount; }
  return sum;
}

/** Nhóm người nhận chưa có danh mục, từ hai dòng trở lên, nhiều dòng nhất trước. */
export function openGroups(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!r.on || r.choice || r.merge || !r.group) continue;
    const g = map.get(r.group) ?? { key: r.group, type: r.type, name: r.tx.counterparty || r.title, count: 0, total: 0 };
    g.count++;
    g.total += Math.abs(r.tx.amount);
    map.set(r.group, g);
  }
  return [...map.values()].filter((g) => g.count > 1).sort((a, b) => b.count - a.count || b.total - a.total);
}

const bodyOf = (x) => ({ date: x.date, type: x.type, amount: x.amount, category_id: x.category_id, wallet_id: x.wallet_id, to_wallet_id: x.to_wallet_id, note: x.note });
/**
 * Thứ sẽ gửi đi. `items` cho importTransactions; `changes` là khoản đã có ở ví kia được đổi thành chuyển khoản thay vì ghi thêm một khoản mới.
 * @param fallback { expense: mã, income: mã } danh mục "Khác"
 */
export function toImport(rows, wallet, fallback) {
  const items = [];
  const changes = [];
  let force = false;
  for (const r of rows) {
    if (!r.on || r.state === 'live') continue;
    const out = r.tx.amount < 0;
    if (r.merge && r.pair) {
      const [wallet_id, to_wallet_id] = out ? [wallet, r.pair.wallet_id] : [r.pair.wallet_id, wallet];
      const before = bodyOf(r.pair);
      changes.push({ id: r.pair.id, before, body: { ...before, type: 'transfer', category_id: null, wallet_id, to_wallet_id } });
      continue;
    }
    if (r.force) force = true;
    const base = { date: r.tx.date, amount: Math.abs(r.tx.amount), note: r.title, import_key: r.tx.key };
    const other = r.choice?.move;
    items.push(other ? { ...base, type: 'transfer', category_id: null, wallet_id: out ? wallet : other, to_wallet_id: out ? other : wallet }
      : { ...base, type: r.type, category_id: r.choice?.cat ?? fallback[r.type], wallet_id: wallet });
  }
  return { items, changes, force };
}

/** Số dư ngay trước giao dịch đầu tiên và ngay sau giao dịch cuối cùng của file, chỉ khi có bằng chứng. */
export function edgeBalances({ balance: b, transactions: txs }) {
  if (!txs.length || !['verified', 'partial'].includes(b.status)) return { opening: null, closing: null };
  const ends = b.order === 'asc' ? [txs[0], txs.at(-1)] : b.order === 'desc' ? [txs.at(-1), txs[0]] : [];
  const [first, last] = b.method === 'chain' && b.status === 'verified' ? ends : [];
  return {
    opening: b.opening ?? (first && first.balance !== null ? first.balance - first.amount : null),
    closing: b.closing ?? last?.balance ?? null,
  };
}
