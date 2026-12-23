// Sổ mẫu: một sổ thật sự khác, chạy trong bộ nhớ, không bao giờ chạm vào sổ của người dùng.
import { inSample, lend, takeBack } from './api.js';
import { createLocalApi } from './api-local.js';
import { defaultCategories, defaultCategoryIds, defaultWallet, makeRecord } from './core.js';
import { addMonths, monthRange, shiftDate, today, weekday } from './format.js';
import { t } from './i18n.js';
import { memStore } from './memstore.js';
import { settings } from './settings.js';

// Mức quy đổi xấp xỉ để số tiền trông tự nhiên ở từng tiền tệ; không phải tỷ giá.
const SCALE = { VND: 1, KRW: 1 / 18, JPY: 1 / 160, TWD: 1 / 800, THB: 1 / 700, CNY: 1 / 3500 };

const CASH = 1;
const BANK = 2;
const EWALLET = 3;
/** Các danh mục không có ở đây được trả bằng tiền mặt. */
const PAID_FROM = { salary: BANK, bonus: BANK, home: BANK, bill: BANK, learn: BANK, shop: EWALLET, fun: EWALLET, move: EWALLET };

/** Khoảng 4 tháng ghi chép tới hết `now`, ở dạng file sao lưu bản 2: ba ví, chuyển khoản, khoản định kỳ, một khoản chờ xác nhận và một khoản trong thùng rác. */
export function sampleBook(now = today()) {
  const scale = SCALE[settings.currency] ?? 1 / 20000;
  const categories = defaultCategories().map((c, i) => ({ id: i + 1, ...c }));
  const ids = defaultCategoryIds(categories);
  let seed = 20260101;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const cost = (vnd) => Math.max(1, scale === 1 ? Math.round(vnd / 1000) * 1000 : Math.round(vnd * scale));
  const between = (a, b) => a + rnd() * (b - a);
  const rows = [];
  const add = (date, key, vnd, note, more) => {
    if (date > now) return;
    const c = categories.find((x) => x.id === ids[key]);
    rows.push({ date, type: c.type, amount: cost(vnd), category_id: c.id, wallet_id: PAID_FROM[key] || CASH, note, ...more });
  };
  const move = (date, to, vnd, note, more) => {
    if (date <= now) rows.push({ date, type: 'transfer', amount: cost(vnd), wallet_id: BANK, to_wallet_id: to, note, ...more });
  };

  /* Khoản định kỳ: các kỳ tới hôm nay đã được sinh, nên mở sổ mẫu không sinh thêm gì. */
  const first = addMonths(now.slice(0, 7), -3);
  const RENT = 1;
  const TOPUP = 2;
  const CLEAN = 3;
  const kept = (id, date) => ({ recurring_id: id, occurrence_date: date });

  const month = now.slice(0, 7);
  for (let back = 3; back >= 0; back--) {
    const m = addMonths(month, -back);
    const last = Number(monthRange(m).to.slice(8));
    for (let d = 1; d <= last; d++) {
      const date = `${m}-${String(d).padStart(2, '0')}`;
      const day = weekday(date);
      if (d === 1) add(date, 'salary', 16e6, t('Lương tháng'));
      if (d === 2) add(date, 'home', 4e6, t('Tiền thuê nhà'), kept(RENT, date));
      if (d === 1) move(date, CASH, 52e5, t('Rút tiền ATM'));
      if (d === 3) move(date, EWALLET, 15e5, t('Nạp ví điện tử'), kept(TOPUP, date));
      if (d === 5) add(date, 'bill', between(42e4, 68e4), t('Điện, nước'));
      if (d === 8) add(date, 'bill', 22e4, t('Internet'));
      if (d === 10) add(date, 'shop', between(28e4, 52e4), t('Quần áo'));
      if (d === 17) add(date, 'learn', between(12e4, 26e4), t('Mua sách'));
      if (d === 20 && back === 2) add(date, 'bonus', 3e6, t('Thưởng dự án'));
      // Các khoản mới nhất nằm ngay đầu danh sách, nên hôm nay mỗi khoản một danh mục khác.
      if (date === now) {
        add(date, 'food', 5e4, t('Cơm trưa'));
        add(date, 'health', 65e3, t('Thuốc cảm'));
        add(date, 'move', 32e3, t('Grab'));
        add(date, 'food', 35e3, t('Cà phê'));
        break;
      }
      if (day === 1) add(date, 'move', between(6e4, 9e4), t('Đổ xăng'));
      if (day === 4 && rnd() < 0.7) add(date, 'move', between(3e4, 7e4), t('Grab'));
      if (rnd() < 0.55) add(date, 'food', between(3e4, 5e4), t('Phở sáng'));
      if (day >= 1 && day <= 5) add(date, 'food', between(4e4, 6e4), t('Cơm trưa'));
      if (rnd() < 0.4) add(date, 'food', between(25e3, 45e3), t('Cà phê'));
      if (day === 3 || day === 0) add(date, 'food', between(14e4, 28e4), t('Đi chợ'));
      if (day === 6 && rnd() < 0.7) add(date, 'food', between(22e4, 38e4), t('Ăn tối với bạn'));
      if (day === 6 && rnd() < 0.6) add(date, 'fun', between(12e4, 21e4), t('Xem phim'));
      if (day === 2 && rnd() < 0.5) add(date, 'shop', between(9e4, 26e4), t('Dầu gội, kem đánh răng'));
      if (day === 5 && rnd() < 0.3) add(date, 'health', between(6e4, 18e4), t('Thuốc cảm'));
    }
  }
  // Dọn nhà mỗi tuần, đúng thứ của hôm nay: kỳ hôm nay đang chờ xác nhận.
  const cleaned = [21, 14, 7, 0].map((n) => shiftDate(now, -n));
  for (const date of cleaned) add(date, 'home', 18e4, t('Dọn nhà theo giờ'), { ...kept(CLEAN, date), wallet_id: CASH, pending: date === now });
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const created_at = new Date().toISOString();
  const rule = (id, value) => {
    const dates = rows.filter((x) => x.recurring_id === id).map((x) => x.date);
    return makeRecord('recurring', { id, interval: 1, active: true, updated_at: created_at, last_generated: dates.at(-1) ?? null, generated_count: dates.length, ...value });
  };
  const wallet = (id, name, icon, color, type, vnd) => makeRecord('wallets', {
    ...defaultWallet(), id, sort_order: id - 1, updated_at: created_at, initial_balance: cost(vnd), ...(name && { name, icon, color, type }),
  });
  rows.push({ date: shiftDate(now, -2), type: 'expense', amount: cost(35e3), category_id: ids.food, wallet_id: CASH, note: t('Cà phê'), deleted_at: created_at });
  const limit = (key, vnd) => ({ category_id: ids[key], monthly_limit: cost(vnd) });
  return {
    version: 2, exported_at: created_at, budget_total: null,
    wallets: [wallet(CASH, null, null, null, null, 12e5), wallet(BANK, t('Ngân hàng'), '🏦', '#0ea5e9', 'bank', 12e6), wallet(EWALLET, t('Ví điện tử'), '📱', '#ec4899', 'ewallet', 8e5)],
    categories: categories.map((c) => makeRecord('categories', { ...c, updated_at: created_at })),
    recurring: [
      rule(RENT, { type: 'expense', amount: cost(4e6), category_id: ids.home, wallet_id: BANK, note: t('Tiền thuê nhà'), freq: 'monthly', start_date: `${first}-02`, mode: 'auto' }),
      rule(TOPUP, { type: 'transfer', amount: cost(15e5), wallet_id: BANK, to_wallet_id: EWALLET, note: t('Nạp ví điện tử'), freq: 'monthly', start_date: `${first}-03`, mode: 'auto' }),
      rule(CLEAN, { type: 'expense', amount: cost(18e4), category_id: ids.home, wallet_id: CASH, note: t('Dọn nhà theo giờ'), freq: 'weekly', start_date: cleaned[0], mode: 'confirm' }),
    ],
    transactions: rows.map((x, i) => makeRecord('transactions', { id: i + 1, pending: false, created_at, updated_at: created_at, ...x })),
    budgets: [limit('food', 42e5), limit('move', 7e5), limit('shop', 6e5), limit('fun', 8e5)],
  };
}

/** Một sổ mẫu mới. Không có sao lưu, khôi phục hay xoá sạch: những việc đó chỉ có nghĩa với sổ thật. */
export async function createSample() {
  const { backup, restore, wipe, beforeUpgrade, addSample, removeSample, hasSample, ...book } = createLocalApi(memStore());
  await restore(JSON.stringify(sampleBook()));
  return { ...book, mode: 'sample' };
}

const told = () => window.dispatchEvent(new Event('book-changed'));
export async function openSample() {
  if (inSample()) return;
  lend(await createSample());
  told();
}
export function closeSample() {
  takeBack();
  told();
}
