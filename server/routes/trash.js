import { purgeTrash } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { findAll, findById, updateById } from '../records.js';
import { withoutDeleted } from './transactions.js';

function requireTrashed(db, id) {
  const transaction = findById(db, 'transactions', id);
  if (!transaction || transaction.deleted_at === null) throw notFound('Không tìm thấy giao dịch trong thùng rác.');
  return transaction;
}

function list({ db }) {
  purgeTrash(db);
  const items = findAll(db, 'transactions', 'WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC');
  return { json: { items, total: items.length } };
}

function restore({ db, id }) {
  const { import_key: key } = requireTrashed(db, id);
  // Đã nhập lại khoản này bằng `force` rồi thì khôi phục bản cũ sẽ tính cùng một khoản hai lần.
  if (key !== null && db.prepare('SELECT 1 FROM transactions WHERE import_key = ? AND deleted_at IS NULL').get(key)) {
    throw conflict('Không khôi phục được vì sổ đang có một giao dịch khác từ cùng dòng sao kê. Xoá giao dịch đó trước nếu muốn dùng bản này.');
  }
  // Không có nhánh "danh mục/ví không còn": xoá chúng đã xoá luôn giao dịch trong thùng rác, và khoá ngoại bảo đảm điều đó.
  updateById(db, 'transactions', id, { deleted_at: null });
  return { json: withoutDeleted(findById(db, 'transactions', id)) };
}

function remove({ db, id }) {
  requireTrashed(db, id);
  db.prepare('DELETE FROM transactions WHERE id = ?').run(id);
  return { status: 204 };
}

function empty({ db }) {
  db.exec('DELETE FROM transactions WHERE deleted_at IS NOT NULL');
  return { status: 204 };
}

export const trashRoutes = [
  ['GET', '/api/trash', list],
  ['DELETE', '/api/trash', empty],
  ['POST', '/api/trash/:id/restore', restore],
  ['DELETE', '/api/trash/:id', remove],
];
