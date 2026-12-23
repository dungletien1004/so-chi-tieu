import { daysBetween, isDate } from '../dates.js';
import { inTransaction } from '../db.js';
import { notFound } from '../errors.js';
import { findAll, findById, inserter, nowIso, updateById } from '../records.js';
import { nextDate, skipBefore, ungeneratedDates } from '../schedule.js';
import { checkRecurring, queryDateRange, requireObject, throwIfInvalid } from '../validate.js';
import { linkRefs } from './wallets.js';

const MAX_PER_RUN = 1000;
const MAX_UPCOMING_DAYS = 366;
const MAX_UPCOMING = 500;

const present = (rule) => ({ ...rule, next_date: nextDate(rule) });

function requireRule(db, id) {
  const rule = findById(db, 'recurring', id);
  if (!rule) throw notFound('Không tìm thấy khoản định kỳ.');
  return rule;
}

/** resume_from chỉ có nghĩa khi sửa một quy tắc và sau yêu cầu này quy tắc đang hoạt động. */
function parseBody(body, refs, current) {
  const { value, fields } = checkRecurring(requireObject(body), refs, current);
  const { resume_from: resumeFrom } = body;
  if (resumeFrom !== undefined) {
    if (!isDate(resumeFrom)) fields.resume_from = 'Ngày tiếp tục không hợp lệ (cần dạng YYYY-MM-DD, năm 1900-2100).';
    else if (!fields.active && !(current && value.active)) {
      fields.resume_from = 'Chỉ dùng được khi sửa một khoản định kỳ đang chạy hoặc bật lại nó.';
    }
  }
  throwIfInvalid(fields);
  // Đổi ngày bắt đầu là một lịch khác (chỉ được khi chưa sinh kỳ nào), nên dấu bỏ qua của lịch cũ không còn nghĩa.
  if (current && value.start_date !== current.start_date) value.last_generated = null;
  if (resumeFrom !== undefined) value.last_generated = skipBefore({ ...current, ...value }, resumeFrom);
  return value;
}

const list = ({ db }) => ({ json: findAll(db, 'recurring', 'ORDER BY id').map(present) });

function create({ db, body }) {
  const id = inserter(db, 'recurring')({
    ...parseBody(body, linkRefs(db)), last_generated: null, generated_count: 0, updated_at: nowIso(),
  });
  return { status: 201, json: present(requireRule(db, id)) };
}

function update({ db, id, body }) {
  const current = requireRule(db, id);
  updateById(db, 'recurring', id, parseBody(body, linkRefs(db, current.wallet_id), current));
  return { json: present(requireRule(db, id)) };
}

function remove({ db, id }) {
  requireRule(db, id);
  inTransaction(db, () => {
    db.prepare('DELETE FROM transactions WHERE recurring_id = ? AND pending = 1').run(id);
    db.prepare('UPDATE transactions SET recurring_id = NULL, updated_at = ? WHERE recurring_id = ?').run(nowIso(), id);
    db.prepare('DELETE FROM recurring WHERE id = ?').run(id);
  });
  return { status: 204 };
}

/** Sinh mọi kỳ đến hạn. Gọi lại với cùng `today` không sinh thêm vì last_generated được lưu trong cùng transaction. */
function run({ db, body }) {
  const { today } = requireObject(body);
  throwIfInvalid(isDate(today) ? {} : { today: 'Ngày không hợp lệ (cần dạng YYYY-MM-DD, năm 1900-2100).' });
  const created = inTransaction(db, () => {
    const insert = inserter(db, 'transactions');
    const now = nowIso();
    let total = 0;
    for (const rule of findAll(db, 'recurring', 'WHERE active = 1 ORDER BY id')) {
      const dates = ungeneratedDates(rule, { to: today, limit: MAX_PER_RUN });
      if (dates.length === 0) continue;
      for (const date of dates) {
        insert({
          date, type: rule.type, amount: rule.amount, category_id: rule.category_id,
          wallet_id: rule.wallet_id, to_wallet_id: rule.to_wallet_id, note: rule.note,
          pending: rule.mode === 'confirm', recurring_id: rule.id, occurrence_date: date,
          created_at: now, updated_at: now,
        });
      }
      updateById(db, 'recurring', rule.id, {
        last_generated: dates.at(-1), generated_count: rule.generated_count + dates.length,
      });
      total += dates.length;
    }
    return total;
  });
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE deleted_at IS NULL AND pending = 1').get();
  return { json: { created, pending: n } };
}

function upcoming({ db, query }) {
  const fields = {};
  const { from, to } = queryDateRange(query, fields);
  if (!from) fields.from = 'Thiếu ngày bắt đầu.';
  if (!to) fields.to = 'Thiếu ngày kết thúc.';
  if (!fields.from && !fields.to && daysBetween(from, to) >= MAX_UPCOMING_DAYS) {
    fields.to = `Khoảng ngày tối đa ${MAX_UPCOMING_DAYS} ngày.`;
  }
  throwIfInvalid(fields);
  const items = findAll(db, 'recurring', 'WHERE active = 1').flatMap((rule) =>
    ungeneratedDates(rule, { from, to, limit: MAX_UPCOMING }).map((date) => ({
      recurring_id: rule.id, date, type: rule.type, amount: rule.amount, category_id: rule.category_id,
      wallet_id: rule.wallet_id, to_wallet_id: rule.to_wallet_id, note: rule.note,
    })));
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.recurring_id - b.recurring_id));
  return { json: items.slice(0, MAX_UPCOMING) };
}

export const recurringRoutes = [
  ['GET', '/api/recurring', list],
  ['POST', '/api/recurring', create],
  ['POST', '/api/recurring/run', run],
  ['GET', '/api/recurring/upcoming', upcoming],
  ['PUT', '/api/recurring/:id', update],
  ['DELETE', '/api/recurring/:id', remove],
];
