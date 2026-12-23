// Nâng sổ trong trình duyệt từ bản 1 lên bản 2. Chạy trên `db` (các thao tác của idb.js) bên trong transaction
// versionchange: ném lỗi ở đây là toàn bộ nâng cấp bị huỷ và dữ liệu bản 1 còn nguyên.
import { defaultWallet, makeRecord } from './core.js';

export async function upgradeToV2(db, now = new Date().toISOString()) {
  const before = {
    categories: await db.all('categories'), transactions: await db.all('transactions'), budgets: await db.all('budgets'),
  };
  // Giữ nguyên bản cũ ở dạng file sao lưu bản 1: người dùng không có bản nào khác.
  if (before.transactions.length) await db.put('old', { version: 1, exported_at: now, ...before });

  const wallet_id = await db.add('wallets', makeRecord('wallets', { ...defaultWallet(), updated_at: now }));
  // sort_order bằng nhau thì sắp theo tên, tức là giữ đúng thứ tự người dùng đang thấy.
  await Promise.all(before.categories.map((c) =>
    db.put('categories', makeRecord('categories', { ...c, sort_order: 0, hidden: false, updated_at: now }))));
  await Promise.all(before.transactions.map((x) =>
    db.put('transactions', makeRecord('transactions', { ...x, wallet_id, pending: false, updated_at: x.created_at ?? now }))));

  for (const name of ['categories', 'transactions', 'budgets']) assertUnchanged(name, before[name], await db.all(name));
}

function assertUnchanged(name, before, after) {
  const same = before.length === after.length
    && before.every((old, i) => Object.keys(old).every((key) => Object.is(old[key], after[i][key])));
  if (!same) throw new Error(`Dữ liệu sau nâng cấp không khớp: ${name}`);
}
