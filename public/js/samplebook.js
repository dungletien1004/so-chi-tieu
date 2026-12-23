// Sổ mẫu: một sổ thật sự khác, chạy trong bộ nhớ, không bao giờ chạm vào sổ của người dùng.
import { inSample, lend, takeBack } from './api.js';
import { createLocalApi } from './api-local.js';
import { defaultCategories, defaultCategoryIds } from './core.js';
import { addMonths, monthRange, today, weekday } from './format.js';
import { t } from './i18n.js';
import { memStore } from './memstore.js';
import { settings } from './settings.js';

// Mức quy đổi xấp xỉ để số tiền trông tự nhiên ở từng tiền tệ; không phải tỷ giá.
const SCALE = { VND: 1, KRW: 1 / 18, JPY: 1 / 160, TWD: 1 / 800, THB: 1 / 700, CNY: 1 / 3500 };

/** Khoảng 4 tháng ghi chép tới hết `now`, ở dạng file sao lưu bản 1. */
export function sampleBook(now = today()) {
  const scale = SCALE[settings.currency] ?? 1 / 20000;
  const categories = defaultCategories().map((c, i) => ({ id: i + 1, ...c }));
  const ids = defaultCategoryIds(categories);
  let seed = 20260101;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const cost = (vnd) => Math.max(1, scale === 1 ? Math.round(vnd / 1000) * 1000 : Math.round(vnd * scale));
  const between = (a, b) => a + rnd() * (b - a);
  const rows = [];
  const add = (date, key, vnd, note) => {
    if (date > now) return;
    const c = categories.find((x) => x.id === ids[key]);
    rows.push({ date, type: c.type, amount: cost(vnd), category_id: c.id, note });
  };

  const month = now.slice(0, 7);
  for (let back = 3; back >= 0; back--) {
    const m = addMonths(month, -back);
    const last = Number(monthRange(m).to.slice(8));
    for (let d = 1; d <= last; d++) {
      const date = `${m}-${String(d).padStart(2, '0')}`;
      const day = weekday(date);
      if (d === 1) add(date, 'salary', 16e6, t('Lương tháng'));
      if (d === 2) add(date, 'home', 4e6, t('Tiền thuê nhà'));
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
  const created_at = new Date().toISOString();
  const limit = (key, vnd) => ({ category_id: ids[key], monthly_limit: cost(vnd) });
  return {
    version: 1, exported_at: created_at, categories,
    transactions: rows.map((x, i) => ({ id: i + 1, ...x, created_at })),
    budgets: [limit('food', 42e5), limit('move', 7e5), limit('shop', 6e5), limit('fun', 8e5)],
  };
}

/** Một sổ mẫu mới. Không có sao lưu, khôi phục hay xoá sạch: những việc đó chỉ có nghĩa với sổ thật. */
export async function createSample() {
  const { backup, restore, wipe, addSample, removeSample, hasSample, ...book } = createLocalApi(memStore());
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
