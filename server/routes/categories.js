import { conflict, notFound } from '../errors.js';
import { checkCategory, requireObject, throwIfInvalid } from '../validate.js';

export const getCategory = (db, id) =>
  db.prepare('SELECT id, name, type, color, icon FROM categories WHERE id = ?').get(id);

export function requireCategory(db, id) {
  const category = getCategory(db, id);
  if (!category) throw notFound('Không tìm thấy danh mục.');
  return category;
}

function assertUnique(db, name, type, exceptId = 0) {
  if (db.prepare('SELECT 1 FROM categories WHERE name = ? AND type = ? AND id <> ?').get(name, type, exceptId)) {
    throw conflict(`Danh mục "${name}" đã tồn tại.`);
  }
}

// SQLite so chuỗi theo byte, sẽ đẩy "Ăn uống", "Đi lại" xuống cuối; sắp theo bảng chữ cái tiếng Việt.
const collator = new Intl.Collator('vi');

function list({ db }) {
  const rows = db.prepare('SELECT id, name, type, color, icon FROM categories').all();
  rows.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : collator.compare(a.name, b.name)));
  return { json: rows };
}

function create({ db, body }) {
  const { value, fields } = checkCategory(requireObject(body));
  throwIfInvalid(fields);
  assertUnique(db, value.name, value.type);
  const { lastInsertRowid } = db
    .prepare('INSERT INTO categories (name, type, color, icon) VALUES (?, ?, ?, ?)')
    .run(value.name, value.type, value.color, value.icon);
  return { status: 201, json: getCategory(db, lastInsertRowid) };
}

function update({ db, id, body }) {
  const current = requireCategory(db, id);
  const { value, fields } = checkCategory(requireObject(body), { withType: false });
  if (body.type !== undefined && body.type !== current.type) {
    fields.type = 'Không thể đổi loại của danh mục.';
  }
  throwIfInvalid(fields);
  assertUnique(db, value.name, current.type, id);
  db.prepare('UPDATE categories SET name = ?, color = ?, icon = ? WHERE id = ?')
    .run(value.name, value.color, value.icon, id);
  return { json: getCategory(db, id) };
}

function remove({ db, id }) {
  requireCategory(db, id);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?').get(id);
  if (n > 0) throw conflict(`Không thể xoá: danh mục còn ${n} giao dịch.`);
  db.prepare('DELETE FROM categories WHERE id = ?').run(id); // budget bị xoá theo (ON DELETE CASCADE)
  return { status: 204 };
}

export const categoryRoutes = [
  ['GET', '/api/categories', list],
  ['POST', '/api/categories', create],
  ['PUT', '/api/categories/:id', update],
  ['DELETE', '/api/categories/:id', remove],
];
