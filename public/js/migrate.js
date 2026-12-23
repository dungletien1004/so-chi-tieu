// Đọc toàn bộ sổ thành file sao lưu, và nâng sổ trong trình duyệt lên bản mới. Mọi hàm chạy trên `db` (các thao tác của idb.js).
// Hàm upgrade* chạy bên trong transaction versionchange: ném lỗi là toàn bộ nâng cấp bị huỷ và dữ liệu cũ còn nguyên.
import { defaultWallet, makeRecord } from './core.js';

/** SQLite sắp chữ theo điểm mã, IndexedDB theo đơn vị UTF-16; hai cách chỉ khác nhau ở ký tự ngoài mặt phẳng cơ bản như emoji. */
function byCodePoint({ key: a }, { key: b }) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (i && /[\udc00-\udfff]/.test((a[i] ?? '') + (b[i] ?? '')) && /[\ud800-\udbff]/.test(a[i - 1])) i--; // lùi về đầu cặp
  return (a.codePointAt(i) ?? -1) - (b.codePointAt(i) ?? -1);
}

/** Nội dung file sao lưu. `schema`: phiên bản kho đang đọc, thấp hơn hiện tại khi cứu dữ liệu từ sổ chưa nâng cấp được. */
export async function readBackup(db, { schema = 5, now = new Date().toISOString() } = {}) {
  if (schema === 1) {
    return {
      version: 1, exported_at: now,
      categories: await db.all('categories'), transactions: await db.all('transactions'), budgets: await db.all('budgets'),
    };
  }
  const records = async (table) => (await db.all(table)).map((x) => makeRecord(table, x));
  return {
    version: 2, exported_at: now,
    wallets: await records('wallets'), categories: await records('categories'), transactions: await records('transactions'),
    budgets: await db.all('budgets'), budget_total: (await db.get('meta', 'budget_total'))?.monthly_limit ?? null,
    recurring: await records('recurring'),
    import_keys: schema < 3 ? [] : (await db.all('import_keys')).sort(byCodePoint),
  };
}

/** Từ bản 1 đi thẳng tới dạng bản ghi hiện tại (makeRecord điền import_key null), nên không cần chạy tiếp addImportKey. */
export async function upgradeFromV1(db, { now = new Date().toISOString(), onprogress } = {}) {
  const before = await readBackup(db, { schema: 1, now });
  // Giữ nguyên bản cũ ở dạng file sao lưu bản 1: người dùng không có bản nào khác.
  if (before.transactions.length) await db.put('old', before);

  const wallet_id = await db.add('wallets', makeRecord('wallets', { ...defaultWallet(), updated_at: now }));
  // sort_order bằng nhau thì sắp theo tên, tức là giữ đúng thứ tự người dùng đang thấy.
  await Promise.all(before.categories.map((c) =>
    db.put('categories', makeRecord('categories', { ...c, sort_order: 0, hidden: false, updated_at: now }))));
  await rewrite(db, before.transactions, (x) => ({ ...x, wallet_id, pending: false, updated_at: x.created_at ?? now }), onprogress);

  for (const name of ['categories', 'transactions', 'budgets']) assertUnchanged(name, before[name], await db.all(name));
}

/** Ghi lại mọi giao dịch theo từng nhóm nhỏ, để trình duyệt kịp vẽ tiến độ giữa hai nhóm. */
async function rewrite(db, list, change, onprogress) {
  const SIZE = 1000;
  for (let i = 0; i < list.length; i += SIZE) {
    onprogress?.(i, list.length);
    await db.putMany('transactions', list.slice(i, i + SIZE).map((x) => makeRecord('transactions', change(x))));
  }
  onprogress?.(list.length, list.length);
}

/** Từ bản 2: khoá chống trùng của giao dịch nhập từ sao kê, mọi giao dịch có thêm import_key null. */
export async function addImportKey(db, { onprogress } = {}) {
  const before = await db.all('transactions');
  await rewrite(db, before, (x) => x, onprogress);
  assertUnchanged('transactions', before, await db.all('transactions'));
}

/** Từ bản 3, 4: mỗi khoá sao kê một bản ghi, gom lại thành gói (xem cache.js). Nơi gọi xoá kho cũ sau khi hàm này xong. */
export async function packKeys(db) {
  const SIZE = 5000;
  const before = await db.all('import_keys');
  for (let i = 0; i < before.length; i += SIZE) await db.add('key_packs', { keys: before.slice(i, i + SIZE) });
  assertUnchanged('import_keys', before, (await db.all('key_packs')).flatMap((x) => x.keys));
}

function assertUnchanged(name, before, after) {
  const same = before.length === after.length
    && before.every((old, i) => Object.keys(old).every((key) => Object.is(old[key], after[i][key])));
  if (!same) throw new Error(`Dữ liệu sau nâng cấp không khớp: ${name}`);
}
