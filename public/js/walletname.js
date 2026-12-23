// Nhận ra tên ví trong một dòng gõ nhanh ("cà phê 35k momo"). Module thuần.
// Chỉ xét chữ ở đầu hoặc cuối ghi chú, và chỉ khi sổ có từ hai ví, để ghi chú thường không bị hiểu nhầm.
import { fold, toneKey, words } from './text.js';

// Tên chung, dễ trùng với một câu ghi chú bình thường ("phí ngân hàng").
const GENERIC = new Set(['tien mat', 'ngan hang', 'vi dien tu', 'tai khoan', 'the', 'the tin dung', 'tiet kiem', 'cash', 'bank', 'card', 'credit card', 'savings', 'e wallet', 'ewallet', 'account']);
// Chữ đứng trước tên riêng của ví mà người ta hay bỏ khi gõ: "Ví MoMo" -> "momo".
const KIND = [['vi'], ['the'], ['ngan', 'hang'], ['tai', 'khoan'], ['nh'], ['tk']];
const LINK = new Set(['bằng', 'bang', 'từ', 'tu', 'qua', 'vào', 'vao', 'by', 'from', 'with', 'via', 'using', 'to']);
const WORD = /[\p{L}\p{N}]+(?:\p{M}+[\p{L}\p{N}]*)*/gu;

/** Các cách gọi một ví: tên đầy đủ, và tên bỏ chữ chỉ loại. */
function aliases(name) {
  const full = words(name.normalize('NFC'));
  const plain = full.map(fold);
  const out = full.length ? [full] : [];
  for (const kind of KIND) if (plain.length > kind.length && kind.every((w, i) => plain[i] === w)) out.push(full.slice(kind.length));
  return out;
}
/** Khớp khi đúng dấu, hoặc khi người dùng gõ không dấu. */
const same = (typed, w) => toneKey(typed) === toneKey(w) || typed === fold(w);

/**
 * Trả về { wallet, note, generic } hoặc null. `note` là phần còn lại sau khi bỏ tên ví;
 * `generic` true khi tên ví là chữ thông thường và không có "bằng", "từ"… đứng trước, nên bỏ đi có thể làm mất nghĩa của ghi chú.
 */
export function findWallet(note, wallets) {
  const tokens = [...note.matchAll(WORD)].map((m) => ({ raw: m[0].toLowerCase(), from: m.index, end: m.index + m[0].length }));
  let best = null;
  for (const w of wallets) {
    for (const name of aliases(w.name)) {
      const n = name.length;
      if (n > tokens.length) continue;
      for (const at of new Set([tokens.length - n, 0])) {
        // Tên chung ở đầu dòng thường là một phần của câu ("tiền mặt trận"), nên chỉ nhận ở cuối.
        if (at < tokens.length - n && GENERIC.has(name.map(fold).join(' '))) continue;
        if (!name.every((x, i) => same(tokens[at + i].raw, x))) continue;
        // Tên dài hơn thắng; bằng nhau thì chữ ở cuối dòng thắng.
        if (best && (best.n > n || (best.n === n && best.at >= at))) continue;
        best = { wallet: w, n, at, name };
      }
    }
  }
  if (!best) return null;
  const { wallet, n, name } = best;
  let { at } = best;
  let from = tokens[at].from;
  const linked = at > 0 && LINK.has(tokens[at - 1].raw);
  if (linked) from = tokens[at - 1].from;
  if (at > 0 && /@\s*$/.test(note.slice(0, from))) from = note.slice(0, from).lastIndexOf('@');
  const rest = `${note.slice(0, from)} ${note.slice(tokens[at + n - 1].end)}`.replace(/\s+/g, ' ').replace(/^[\s,;:.\-–]+|[\s,;:\-–]+$/g, '');
  return { wallet, note: rest, generic: !linked && GENERIC.has(name.map(fold).join(' ')) };
}

/**
 * Ghi chú và ví cho một dòng gõ nhanh. `sure(text)`: ghi chú này đoán chắc được danh mục hay không.
 * Đã từng ghi đúng câu này (kể cả tên ví trong đó) thì vẫn chọn ví nhưng giữ nguyên câu, để khoản mới gộp được với khoản cũ khi tìm và đoán danh mục.
 */
export function readWallet(note, { wallets, past = [], sure = () => true }) {
  const plain = { note, wallet_id: undefined };
  if (wallets.length < 2 || !note) return plain;
  const hit = findWallet(note, wallets);
  if (!hit) return plain;
  const same = fold(note).trim();
  // Chỉ gõ tên ví thì cũng giữ chữ, để khoản có tên.
  if (!hit.note || past.some((x) => fold(x.note || '').trim() === same)) return { note, wallet_id: hit.wallet.id };
  return { note: hit.generic && !sure(hit.note) ? note : hit.note, wallet_id: hit.wallet.id };
}
