// Tách tin biến động số dư mà người dùng dán vào.
import { describe } from './describe.js';
import { foldAligned } from './text.js';
import { foreignCurrency, parseAmount, parseDate, parseTime } from './values.js';

const NUM = '\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{2}(?!\\d))?|\\d+';
const END = '(?!\\d|[.,]\\d)';
const SIGNED = new RegExp(`(?:^|[^0-9a-z])([+\\-\\u2212\\u2013])\\s*(?:vnd\\s*)?(${NUM})${END}(\\s*(?:vnd|dong|d(?![a-z])|₫))?`, 'g');
const PLAIN = new RegExp(`(?:^|[^0-9a-z.,+\\-])(${NUM})${END}\\s*(?:vnd|dong|d(?![a-z])|₫)`, 'g');
const BALANCE = new RegExp(`(?:^|[^a-z]|vnd)(?:so du(?: cuoi| hien tai| kha dung| sau giao dich)?|sdc?(?: kha dung)?|(?:ending |available )?balance)\\s*:?\\s*(?:vnd\\s*)?([+\\-]?(?:${NUM}))${END}`, 'g');
const DATE = /(?:^|\D)(\d{1,2}[/-]\d{1,2}[/-](?:\d{4}|\d{2}))(?!\d)/g;
const NOTE = /(?:^|[^a-z]|vnd)(noi dung giao dich|noi dung|transaction note|nd)\s*:\s*/;
const REF = /(?:^|[^a-z])ref\s+(?=\S)/;
/** Nhãn đứng sau nội dung trong vài mẫu tin. */
const NOTE_END = /[\s.;|]*(?:\bso du(?: cuoi| hien tai| kha dung)?\s*:|\bso gd\s*:|\btransaction code\s*:|\bending balance\s*:)/;
const ACCOUNT = /(?:^|[^a-z])(?:tk(?: the)?|tai khoan|accounts?|the(?: vcb)?(?: visa| mastercard)?)\s*:?\s*(?:vcb\s*)?([0-9][0-9x*.\u2026]{2,}[0-9x]|[x*]{2,}[0-9]{3,})/;
const CODE = /(?:^|[^a-z])(?:so gd|transaction code|ma tham chieu|ma gd|ma giao dich)\s*:?\s*([0-9a-z][\w.\\-]{3,40})/;
const OTP = /\botp\b|ma xac thuc|ma xac nhan|ma bao mat|ma kich hoat|(?:verification|authentication|security) code|one[- ]time pass/;
const PROMO = /\b(giam|uu dai|khuyen mai|voucher|hoan tien len|tang ngay|co hoi|nhan ngay)\b|\bhoan (?:tien|lai)?[^.\n]{0,60}\bkhi\b/;
const FAILED = /(?:khong|chua) thanh cong|that bai|tu choi|(?:bi|da) huy|khong du so du|khong the thuc hien|unsuccessful|declined|\bfailed\b/;
const REFUND = /\bhoan\b|refund|revers/;
/** Nhắc nợ, yêu cầu thanh toán, giao dịch sắp diễn ra: có số tiền nhưng tiền chưa chuyển. */
const REQUEST = /\bsap (?:den|toi|thanh toan|chuyen|tru|bi)|yeu cau|den han|qua han|nhac no|vui long (?:thanh toan|nop|chuyen)|dang (?:cho|xu ly)/;
const BALANCE_WORD = /\b(?:so du|sdc?|balance|han muc)\b/;
const SPEND = /su dung tai|\bthe\b[^;]{4,40}[,;]\s*so tien|thanh toan thanh cong|(?:da )?thanh toan(?: so tien)?\s*\d|ban da (?:thanh toan|chuyen|rut)|chuyen (?:tien|khoan) thanh cong|da chuyen/;
const RECEIVE = /ban da nhan|ban vua nhan|da nhan duoc|nhan tien thanh cong|duoc cong|nap tien thanh cong/;
const BANKS = [['vietcombank', /\bvcb\b|vietcombank/], ['vietinbank', /vietinbank/], ['tpbank', /tpbank/], ['agribank', /agribank/], ['sacombank', /sacombank/], ['bidv', /\bbidv\b/],
  ['acb', /^\W*acb\b/], ['vpbank', /vpbank/], ['techcombank', /techcombank|^\W*tcb\b/], ['mb', /^\W*mb(?:bank)?\b/], ['momo', /^\W*momo\b/], ['zalopay', /zalopay/]];

const no = (text, reason) => ({ ok: false, reason, text });

/**
 * Tách một tin. Thành công: `{ ok: true, amount, date, time, balance, account, bank, code, description,
 * rawDescription, counterparty, direction: 'sign' | 'verb', confidence: 'high' | 'low', text }`.
 * Không phải giao dịch: `{ ok: false, reason, text }`, reason là EMPTY | OTP | FAILED | REQUEST | PROMOTION | NO_AMOUNT | NO_DIRECTION | BAD_AMOUNT | FOREIGN_CURRENCY.
 */
export function parseBankMessage(input) {
  const text = String(input ?? '').slice(0, 4000).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u00a0\u202f]/g, ' ').trim();
  if (!text) return no(text, 'EMPTY');
  const s = foldAligned(text);
  const bank = BANKS.find(([, re]) => re.test(s))?.[0] ?? null;

  // Phần nội dung do người chuyển tự gõ, có thể chứa số tiền và ngày khác. ACB dùng nhãn "GD:".
  const noteAt = (bank === 'acb' ? /(?:^|[^a-z])(gd)\s*:\s*/ : NOTE).exec(s) ?? REF.exec(s);
  const cut = noteAt ? noteAt.index + noteAt[0].length : s.length;
  const head = s.slice(0, noteAt ? noteAt.index : s.length);
  const within = (re, prefer = head) => { re.lastIndex = 0; return re.exec(prefer); };

  let end = 0;
  const reach = (m) => { if (m) end = Math.max(end, m.index + m[0].length); };
  const balances = [];
  BALANCE.lastIndex = 0;
  for (let m; (m = BALANCE.exec(head)); ) balances.push([m.index, m.index + m[0].length]);
  let signed = null, bare = null;
  SIGNED.lastIndex = 0;
  for (let m; (m = SIGNED.exec(head)); ) {
    const at = m.index + m[0].lastIndexOf(m[2]);
    if (balances.some(([a, b]) => at >= a && at < b)) continue; // "SD: +1,000,000VND" là số dư
    if (m[3] || /[.,]/.test(m[2])) { signed = m; break; }
    // Số trần có thể là mảnh của số tài khoản hay số điện thoại ("1234 - 5678"): chỉ dùng khi không còn số nào rõ hơn.
    if (!bare && m[2].length >= 4 && !/[\dx*]\s*$/.test(s.slice(0, m.index + 1))) bare = m;
  }
  signed ??= bare;
  const lastOf = (re) => { let last = null; re.lastIndex = 0; for (let m; (m = re.exec(s)); ) last = m; return last; };
  const bal = within(BALANCE) ?? (signed ? lastOf(BALANCE) : null);
  const balance = bal ? parseAmount(bal[1]) : null;
  // Chữ "OTP" chỉ được bỏ qua khi nó nằm trong nội dung chuyển khoản của một tin đủ số tiền và số dư.
  if (OTP.test(head) || (OTP.test(s) && !(signed && bal))) return no(text, 'OTP');

  let amount, direction = 'sign', plain = null;
  if (signed) {
    const from = signed.index + signed[0].lastIndexOf(signed[2]);
    if (foreignCurrency(s.slice(Math.max(0, from - 6), from)) || foreignCurrency(s.slice(from + signed[2].length).slice(0, 5))) return no(text, 'FOREIGN_CURRENCY');
    if (FAILED.test(head) && !(signed[1] === '+' && REFUND.test(head))) return no(text, 'FAILED');
    if (!bal && PROMO.test(head)) return no(text, 'PROMOTION');
    if (!bal && REQUEST.test(head)) return no(text, 'REQUEST');
    const a = parseAmount(signed[2]);
    if (a.error || !a.cents || a.cents % 100) return no(text, 'BAD_AMOUNT');
    amount = (signed[1] === '+' ? 1 : -1) * a.cents / 100;
  } else {
    if (FAILED.test(s)) return no(text, 'FAILED');
    const out = SPEND.test(s), into = RECEIVE.test(s);
    PLAIN.lastIndex = 0;
    for (let m; !plain && (m = PLAIN.exec(s)); ) {
      // "So du TK 0123 la 1,000,000 VND. Thanh toan 45.000d": con số đầu là số dư.
      if (!BALANCE_WORD.test(s.slice(Math.max(0, m.index - 60), m.index + 1).split(/[.;|\n]\s/).pop())) plain = m;
    }
    if (!plain) return no(text, 'NO_AMOUNT');
    if (PROMO.test(s)) return no(text, 'PROMOTION');
    if (REQUEST.test(s)) return no(text, 'REQUEST');
    if (out === into) return no(text, 'NO_DIRECTION');
    const a = parseAmount(plain[1]);
    if (a.error || !a.cents || a.cents % 100) return no(text, 'BAD_AMOUNT');
    amount = (into ? 1 : -1) * a.cents / 100;
    direction = 'verb';
  }
  const acc = ACCOUNT.exec(s);

  const dated = within(DATE) ?? within(DATE, s);
  const day = dated ? parseDate(dated[1]) : null;
  let time = null;
  if (day?.date) {
    const around = s.slice(Math.max(0, dated.index - 12), dated.index + dated[0].length + 12);
    time = parseTime(around);
  }

  let raw = '';
  const card = /su dung tai (.+?) so tien/.exec(s);
  const semi = /so tien [^;]+;([^;]+);/.exec(s);
  const verb = direction === 'verb' && !card && !semi ? /\b(?:tu|tai|cho|den|toi)\s+(\S.*)$/.exec(s.slice(plain.index)) : null;
  if (noteAt) {
    raw = text.slice(cut);
    const stop = NOTE_END.exec(s.slice(cut));
    if (stop) raw = raw.slice(0, stop.index);
  } else if (card) raw = text.slice(card.index + 12, card.index + 12 + card[1].length);
  else if (semi) raw = text.slice(semi.index + semi[0].length - 1 - semi[1].length, semi.index + semi[0].length - 1);
  else if (verb) raw = text.slice(text.length - verb[1].length);
  else {
    reach(signed); reach(bal);
    if (dated && dated.index <= end + 12) reach(dated);
    raw = text.slice(end).replace(/^\s*(?:vnd|đ|₫)/i, '');
  }
  raw = raw.replace(/^[\s.,;:|/]+|[\s;|/]+$/g, '');
  const code = noteAt && REF.exec(s) && /^\s*ref/.test(noteAt[0].trimStart()) ? /^\w+(?:\.\d+)*/.exec(raw)?.[0] ?? '' : '';
  const labelled = CODE.exec(s);
  const { description, counterparty } = describe(raw, { incoming: amount > 0, counterparty: verb ? raw.replace(/[.!].*$/s, '') : '' });
  return {
    ok: true, amount, date: day?.date ?? null, time, balance: balance && !balance.error ? balance.cents / 100 : null,
    account: acc ? acc[1].replace(/\u2026|\.+$/g, '') : null, bank,
    code: code || (labelled ? text.slice(labelled.index + labelled[0].length - labelled[1].length, labelled.index + labelled[0].length).replace(/[.\s]+$/, '') : ''),
    description, rawDescription: raw, counterparty,
    direction, confidence: direction === 'sign' && bal ? 'high' : 'low', text,
  };
}

/** Một dòng tự nó đã là một tin: có số tiền kèm số dư, hoặc kèm ngày và tên ngân hàng/tài khoản. */
function standsAlone(line) {
  const r = parseBankMessage(line);
  return r.ok && (r.balance !== null || (r.date !== null && (r.bank || r.account)));
}

/** Nhiều tin nhiều dòng dán liền nhau: cắt ở mỗi dòng mở đầu giống dòng thứ nhất, nếu mọi mảnh đều là tin đọc được. */
function splitRepeated(lines) {
  const opener = (line) => foldAligned(line.normalize('NFC')).trim().split(/[\s:;]/)[0];
  const first = opener(lines[0]), parts = [];
  for (const line of lines) if (!parts.length || (first && opener(line) === first)) parts.push([line]); else parts.at(-1).push(line);
  const parsed = parts.map((x) => parseBankMessage(x.join('\n')));
  return parts.length > 1 && parsed.every((r) => r.ok) ? parsed : [parseBankMessage(lines.join('\n'))];
}

/** Tách nhiều tin dán cùng lúc: mỗi tin một đoạn, hoặc mỗi tin một dòng. */
export function parseBankMessages(input) {
  const text = String(input ?? '').slice(0, 500_000).replace(/\r\n?/g, '\n');
  const out = [];
  for (const block of text.split(/\n[ \t]*\n+/)) {
    if (!block.trim()) continue;
    const lines = block.split('\n').filter((x) => x.trim());
    const starts = lines.map(standsAlone);
    if (starts.filter(Boolean).length < 2) { out.push(...splitRepeated(lines)); continue; }
    let current = [];
    lines.forEach((line, i) => {
      if (starts[i] && current.length) { out.push(parseBankMessage(current.join('\n'))); current = []; }
      current.push(line);
    });
    if (current.length) out.push(parseBankMessage(current.join('\n')));
  }
  return out;
}
