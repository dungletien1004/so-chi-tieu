// Câu nhận xét rút từ dữ liệu. Module thuần: chỉ nêu điều tính được, không khen, không trách.
// Hai kỳ đem so luôn cùng số ngày.
import { defaultCategoryIds } from './core.js';
import { about, monthRange, shiftDate, shortDate, weekday } from './format.js';
import { t } from './i18n.js';
import { href } from './nav.js';

const total = (list) => list.reduce((a, x) => a + x.amount, 0);
const byCategory = (list) => {
  const out = new Map();
  for (const x of list) out.set(x.category_id, (out.get(x.category_id) || 0) + x.amount);
  return out;
};
const largest = (map) => [...map].reduce((a, b) => (b[1] > a[1] ? b : a), [null, 0]);

/**
 * Trả về [{ id, text, strong, href }] theo thứ tự ưu tiên; màn hình chỉ hiện câu đầu. `strong`: các đoạn in đậm trong `text`.
 * @param cur, prev kết quả api.summary của tháng này và tháng trước
 * @param tx14 khoản chi 14 ngày gần nhất; null nếu quá nhiều nên không tải đủ (bỏ câu theo tuần)
 * @param txCur, txPrev khoản chi từ ngày 1 tới cùng ngày của tháng này và tháng trước; null nếu không tải đủ
 */
export function insights({ today, cur, prev, tx14 = null, txCur = null, txPrev = null, budgets = [], categories = [] }) {
  const out = [];
  if (cur.month !== today.slice(0, 7)) return out;
  const D = Number(today.slice(8));
  const { from, to } = monthRange(cur.month);
  const N = Number(to.slice(8));
  const nameOf = (id) => categories.find((c) => c.id === id)?.name;
  const add = (id, text, strong, link) => out.push({ id, text, strong, href: link });
  const inMonth = (extra) => href('giao-dich', { from, to, type: 'expense', ...extra });

  // 1. Đã vượt hạn mức
  const over = budgets.filter((b) => b.spent > b.monthly_limit && nameOf(b.category_id))
    .sort((a, b) => (b.spent - b.monthly_limit) - (a.spent - a.monthly_limit))[0];
  if (over) {
    const p = { name: nameOf(over.category_id), amount: about(over.spent - over.monthly_limit) };
    add('over', t('{name} đã vượt hạn mức {amount}.', p), [p.name, p.amount], href('ngan-sach'));
  }

  // 2. Với đà này sẽ chạm hạn mức trong tháng. Khoản trả một lần (tiền nhà, hoá đơn) không có "đà" nên bị loại.
  if (D >= 7 && txCur) {
    const hits = budgets.map((b) => {
      const list = txCur.filter((x) => x.category_id === b.category_id);
      const spent = total(list);
      const day = spent ? Math.ceil(b.monthly_limit / (spent / D)) : Infinity;
      const steady = list.length >= 5 && Math.max(...list.map((x) => x.amount)) <= spent / 2;
      return { name: nameOf(b.category_id), day, ok: steady && b.spent <= b.monthly_limit && day > D && day <= N };
    }).filter((x) => x.ok && x.name).sort((a, b) => a.day - b.day);
    if (hits[0]) add('pace', t('Với đà này, {name} sẽ chạm hạn mức khoảng ngày {day}.', hits[0]), [hits[0].name], href('ngan-sach'));
  }

  // 3. 7 ngày qua so với 7 ngày trước đó
  if (tx14) {
    const start = shiftDate(today, -6);
    const recent = tx14.filter((x) => x.date >= start && x.date <= today);
    const older = tx14.filter((x) => x.date < start && x.date >= shiftDate(today, -13));
    const days = (list) => new Set(list.map((x) => x.date)).size;
    const [a, b] = [total(recent), total(older)];
    if (days(recent) >= 3 && days(older) >= 3 && Math.abs(a - b) >= b * 0.1) {
      const p = { amount: about(Math.abs(a - b)), name: nameOf(largest(byCategory(recent))[0]) ?? '' };
      if (p.name) {
        add('week', a < b ? t('7 ngày qua bạn chi ít hơn 7 ngày trước đó {amount}. Nhiều nhất là {name}.', p)
          : t('7 ngày qua bạn chi nhiều hơn 7 ngày trước đó {amount}. Nhiều nhất là {name}.', p),
        [p.amount, p.name], href('giao-dich', { from: start, to: today, type: 'expense' }));
      }
    }
  }

  // 4. Danh mục tăng nhiều nhất so với cùng kỳ tháng trước
  if (D >= 7 && txCur?.length && txPrev?.length) {
    const before = byCategory(txPrev);
    const [id, more] = largest(new Map([...byCategory(txCur)].map(([k, v]) => [k, v - (before.get(k) || 0)])));
    if (more > 0 && nameOf(id) && more >= (before.get(id) || 0) * 0.2 && more >= total(txCur) * 0.02) {
      const p = { name: nameOf(id), amount: about(more) };
      add('rise', t('{name} tăng nhiều nhất so với cùng kỳ: thêm {amount}.', p), [p.name, p.amount], inMonth({ category_id: id }));
    }
  }

  // 5. Ngày chi nhiều nhất, bỏ ngày mà tiền nhà chiếm gần hết
  const passed = cur.by_day.filter((d) => d.date <= today);
  const home = defaultCategoryIds(categories).home;
  const spentDays = passed.filter((d) => d.expense > 0);
  const listOf = (d) => (txCur || []).filter((x) => x.date === d.date);
  const top = spentDays.filter((d) => !listOf(d).some((x) => x.category_id === home && x.amount > d.expense * 0.8))
    .reduce((a, d) => (!a || d.expense > a.expense ? d : a), null);
  if (top && spentDays.length >= 3) {
    const [id, most] = largest(byCategory(listOf(top)));
    const p = { date: shortDate(top.date), amount: about(top.expense), name: nameOf(id) };
    const link = href('giao-dich', { from: top.date, to: top.date });
    if (p.name && most >= top.expense * 0.5) add('peak', t('Ngày chi nhiều nhất là {date}: {amount}, phần lớn cho {name}.', p), [p.amount, p.name], link);
    else add('peak', t('Ngày chi nhiều nhất là {date}: {amount}.', p), [p.amount], link);
  }

  // 6. Cuối tuần so với ngày thường, chia cho mọi ngày đã qua chứ không chỉ ngày có ghi
  if (D >= 14) {
    const mean = (list) => (list.length ? Math.round(list.reduce((a, d) => a + d.expense, 0) / list.length) : 0);
    const isWeekend = (d) => [0, 6].includes(weekday(d.date));
    const [end, week] = [mean(passed.filter(isWeekend)), mean(passed.filter((d) => !isWeekend(d)))];
    if (end && week && Math.abs(end - week) >= week * 0.25) {
      const p = { end: about(end), week: about(week) };
      add('weekend', t('Cuối tuần bạn chi trung bình {end} mỗi ngày, ngày thường {week}.', p), [p.end, p.week], inMonth());
    }
  }
  return out;
}
