// Những gì ứng dụng nhớ giữa các lần nhập sao kê: danh mục theo người nhận, cách ghép cột theo dấu vân tay, ví theo tài khoản.
// Chỉ nằm trong localStorage của máy này. Sổ mẫu dùng bộ nhớ riêng nên không để lại gì.
import { readSetting, writeSetting } from '../settings.js';
import { hash } from '../statement/text.js';
import { fold } from '../text.js';

const KEYS = { learned: 'bank-learned', maps: 'bank-maps', wallets: 'bank-wallets' };
const MOST = { learned: 3000, maps: 40, wallets: 60 };

/** Khoá nhóm: người nhận (không có thì mô tả) và chiều tiền. Bỏ số vì số hoá đơn, số tháng đổi mỗi lần. Rỗng khi không có chữ nào để nhận ra. */
export function partyKey(tx) {
  const name = fold(tx.counterparty || tx.description || '').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\p{N}+/gu, '').replace(/ +/g, ' ').trim().slice(0, 80);
  return name.length < 2 ? '' : `${tx.amount < 0 ? 'out' : 'in'}|${name}`;
}

function parse(text) {
  try {
    const list = JSON.parse(text || '[]');
    return new Map(Array.isArray(list) ? list.filter((x) => Array.isArray(x) && typeof x[0] === 'string') : []);
  } catch { return new Map(); }
}

/** @param persist false: chỉ nhớ trong phiên (sổ mẫu) */
export function createMemory({ persist = true } = {}) {
  const own = {};
  const read = (kind) => (persist ? parse(readSetting(KEYS[kind])) : (own[kind] ??= new Map()));
  /** Mục mới nằm cuối; đầy thì bỏ mục lâu không dùng nhất. */
  function write(kind, entries) {
    const map = read(kind);
    for (const [k, v] of entries) { map.delete(k); map.set(k, v); }
    while (map.size > MOST[kind]) map.delete(map.keys().next().value);
    if (persist) writeSetting(KEYS[kind], JSON.stringify([...map]));
  }
  const walletKey = ({ bank, account }) => (bank || account ? hash(`${bank ?? ''}|${account ?? ''}`) : null);
  return {
    /** Map khoá nhóm -> uid danh mục. */
    learned: () => read('learned'),
    learn: (entries) => write('learned', entries),
    maps: () => Object.fromEntries(read('maps')),
    /** Không nhớ `in`/`out`: kỳ sau có thể có cả hai chiều. */
    saveMap({ fingerprint, columns, amountSign, dateOrder }) {
      if (fingerprint && !['in', 'out'].includes(amountSign)) write('maps', [[fingerprint, { columns, amountSign, dateOrder }]]);
    },
    dropMaps() { if (persist) writeSetting(KEYS.maps, ''); else own.maps = new Map(); },
    walletOf: (info) => read('wallets').get(walletKey(info) ?? ''),
    saveWallet(info, uid) { const key = walletKey(info); if (key) write('wallets', [[key, uid]]); },
    size: () => read('learned').size + read('maps').size + read('wallets').size,
  };
}
export function forgetBank() { for (const key of Object.values(KEYS)) writeSetting(key, ''); }

/**
 * Hàm đoán danh mục cho một dòng sao kê: điều người dùng đã chọn cho người nhận này, rồi tới khoản cũ trong sổ có đúng ghi chú này.
 * Cố ý không đoán theo từ khoá: sao kê viết không dấu nên "LE VAN AN" sẽ thành "ăn"; đo thật chỉ đúng khoảng 7%.
 * @param past giao dịch cũ, mới nhất trước  @param unsure mã các danh mục "Khác": nằm ở đó nghĩa là chưa phân loại
 */
export function createGuess({ learned, categories, past = [], unsure = [] }) {
  const byUid = new Map(categories.map((c) => [c.uid, c]));
  const byId = new Map(categories.map((c) => [c.id, c]));
  const notes = new Map();
  for (const x of past) {
    const c = byId.get(x.category_id);
    const key = `${x.type}|${fold(x.note || '').trim()}`;
    if (c && c.type === x.type && x.note && !unsure.includes(c.id) && !notes.has(key)) notes.set(key, c.id);
  }
  return (group, type, title) => {
    const known = group && byUid.get(learned.get(group));
    if (known?.type === type) return { cat: known.id, how: 'learned' };
    const id = notes.get(`${type}|${fold(title).trim()}`);
    return id ? { cat: id, how: 'history' } : null;
  };
}
