import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addMonths, currentMonth, monthDays, today as localToday } from './dates.js';
import { DEFAULT_CATEGORIES, DEFAULT_WALLET, defaultDbPath, inTransaction, openDb } from './db.js';
import { findAll, inserter, nextSortOrder, nowIso } from './records.js';

const BUDGETS = {
  'Ăn uống': 5_000_000,
  'Đi lại': 900_000,
  'Mua sắm': 2_000_000,
  'Giải trí': 1_000_000,
  'Hoá đơn': 1_300_000,
};

const CASH = DEFAULT_WALLET.name;
const BANK = 'Ngân hàng';
const EWALLET = 'Ví điện tử';
const WALLETS = [
  DEFAULT_WALLET,
  { name: BANK, type: 'bank', icon: '🏦', color: '#0ea5e9', initial_balance: 15_000_000, archived: false, include_in_total: true },
  { name: EWALLET, type: 'ewallet', icon: '📱', color: '#ec4899', initial_balance: 500_000, archived: false, include_in_total: true },
];

/** Các khoản không có ở đây được trả bằng tiền mặt. */
const WALLET_BY_CATEGORY = {
  'Lương': BANK, 'Thưởng': BANK, 'Đầu tư': BANK, 'Nhà ở': BANK, 'Hoá đơn': BANK, 'Giáo dục': BANK, 'Khác': BANK,
  'Mua sắm': EWALLET, 'Giải trí': EWALLET,
};

// Kỳ đầu tiên luôn sau hôm nay, vì các tháng trước đã có sẵn trong giao dịch mẫu.
const RECURRING = [
  { day: 1, type: 'expense', category: 'Nhà ở', wallet: BANK, amount: 4_500_000, note: 'Tiền thuê nhà', mode: 'confirm' },
  { day: 5, type: 'income', category: 'Lương', wallet: BANK, amount: 18_500_000, note: 'Lương', mode: 'confirm' },
  { day: 10, type: 'expense', category: 'Hoá đơn', wallet: BANK, amount: 220_000, note: 'Internet cáp quang', mode: 'auto' },
  { day: 1, type: 'transfer', wallet: BANK, toWallet: EWALLET, amount: 2_000_000, note: 'Nạp ví điện tử', mode: 'auto' },
];

/** Bộ sinh số giả ngẫu nhiên có hạt giống, để dữ liệu mẫu giống nhau giữa các lần chạy. */
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sinh giao dịch từ đầu tháng cách đây 6 tháng đến hết `today`. */
export function generateTransactions(today = localToday()) {
  const random = mulberry32(20240601);
  const chance = (p) => random() < p;
  const between = (min, max, step = 1000) => min + Math.floor(random() * ((max - min) / step + 1)) * step;
  const pick = (list) => list[Math.floor(random() * list.length)];

  const out = [];
  const add = (date, hour, type, category, amount, note) => {
    if (date > today) return;
    const minute = String(between(0, 59, 1)).padStart(2, '0');
    out.push({
      date, type, category, amount, note, wallet: WALLET_BY_CATEGORY[category] ?? CASH,
      created_at: new Date(`${date}T${String(hour).padStart(2, '0')}:${minute}:00`).toISOString(),
    });
  };
  const spend = (date, hour, category, [note, min, max]) =>
    add(date, hour, 'expense', category, between(min, max), note);

  const transfer = (date, toWallet, amount, note) => {
    if (date > today) return;
    out.push({
      date, type: 'transfer', amount, note, wallet: BANK, toWallet, created_at: new Date(`${date}T07:00:00`).toISOString(),
    });
  };

  const last = today.slice(0, 7);
  for (let i = 6; i >= 0; i--) {
    const month = addMonths(last, -i);
    const monthNo = Number(month.slice(5));
    const billed = Number(addMonths(month, -1).slice(5));
    const day = (d) => `${month}-${String(d).padStart(2, '0')}`;

    // Rút tiền mặt, nạp ví điện tử: chuyển khoản giữa các ví, không phải thu/chi
    transfer(day(1), CASH, 6_000_000, 'Rút tiền ATM');
    transfer(day(1), EWALLET, 2_000_000, 'Nạp ví điện tử');

    if (i === 1) add(day(28), 21, 'adjustment', undefined, -35_000, 'Khớp lại với tiền mặt thực tế');

    // Các khoản cố định hằng tháng
    add(day(1), 9, 'expense', 'Nhà ở', 4_500_000, `Tiền thuê nhà tháng ${monthNo}`);
    add(day(1), 9, 'expense', 'Nhà ở', 150_000, 'Phí gửi xe, vệ sinh');
    add(day(5), 10, 'income', 'Lương', 18_500_000, `Lương tháng ${billed}`);
    spend(day(8), 20, 'Hoá đơn', [`Tiền điện tháng ${billed}`, 480_000, monthNo >= 5 && monthNo <= 9 ? 980_000 : 650_000]);
    spend(day(8), 20, 'Hoá đơn', [`Tiền nước tháng ${billed}`, 80_000, 130_000]);
    add(day(10), 19, 'expense', 'Hoá đơn', 220_000, 'Internet cáp quang');
    add(day(12), 19, 'expense', 'Hoá đơn', 120_000, 'Gói cước điện thoại');
    add(day(15), 8, 'expense', 'Giáo dục', 850_000, 'Học phí tiếng Anh');
    add(day(16), 8, 'expense', 'Khác', 1_500_000, 'Gửi bố mẹ');
    add(day(20), 21, 'expense', 'Giải trí', 108_000, 'Gói xem phim trực tuyến');

    // Các khoản không đều
    if (chance(0.6)) spend(day(between(6, 26, 1)), 12, 'Khác', [pick(['Mừng cưới đồng nghiệp', 'Quà sinh nhật bạn', 'Đám giỗ ở quê']), 300_000, 800_000]);
    if (chance(0.5)) spend(day(between(3, 27, 1)), 17, 'Sức khoẻ', [pick(['Khám răng', 'Khám tổng quát', 'Xét nghiệm máu']), 300_000, 1_200_000]);
    spend(day(between(3, 27, 1)), 18, 'Sức khoẻ', [pick(['Thuốc cảm', 'Vitamin C', 'Nước muối, khẩu trang']), 45_000, 180_000]);
    if (chance(0.4)) spend(day(between(5, 25, 1)), 21, 'Giáo dục', [pick(['Sách chuyên ngành', 'Khoá học online']), 120_000, 450_000]);
    if (monthNo % 3 === 0) add(day(25), 16, 'income', 'Thưởng', between(2_000_000, 5_000_000, 500_000), 'Thưởng quý');
    if (monthNo === 9) add(day(1), 8, 'income', 'Thưởng', 1_000_000, 'Thưởng lễ Quốc khánh');
    if (chance(0.7)) add(day(18), 9, 'income', 'Đầu tư', between(180_000, 420_000), 'Lãi tiết kiệm');
    if (chance(0.5)) add(day(between(7, 27, 1)), 20, 'income', 'Thu khác', between(300_000, 2_000_000, 50_000), pick(['Bán đồ cũ', 'Làm thêm cuối tuần', 'Hoàn tiền mua hàng']));

    // Sinh hoạt hằng ngày
    for (const date of monthDays(month)) {
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      const weekend = weekday === 0 || weekday === 6;
      if (chance(0.8)) spend(date, 7, 'Ăn uống', pick([['Bánh mì', 15_000, 25_000], ['Phở bò', 40_000, 55_000], ['Xôi sáng', 15_000, 25_000], ['Bún bò', 35_000, 50_000]]));
      if (!weekend) spend(date, 12, 'Ăn uống', pick([['Cơm trưa văn phòng', 40_000, 60_000], ['Bún chả', 40_000, 55_000], ['Cơm tấm', 40_000, 60_000]]));
      if (chance(weekend ? 0.55 : 0.35)) spend(date, 15, 'Ăn uống', pick([['Cà phê sữa đá', 25_000, 45_000], ['Trà sữa', 35_000, 60_000]]));
      if (weekday === 0 || weekday === 3) spend(date, 18, 'Ăn uống', pick([['Đi chợ', 120_000, 260_000], ['Siêu thị: thịt, rau, trứng', 180_000, 380_000]]));
      if (weekday === 6 && chance(0.6)) spend(date, 19, 'Ăn uống', pick([['Lẩu với bạn bè', 200_000, 420_000], ['Ăn tối gia đình', 250_000, 500_000]]));
      if (weekday === 1) spend(date, 8, 'Đi lại', ['Đổ xăng', 60_000, 90_000]);
      if (chance(0.15)) spend(date, 22, 'Đi lại', pick([['Xe công nghệ', 25_000, 95_000], ['Taxi', 60_000, 150_000]]));
      if (chance(weekend ? 0.2 : 0.07)) spend(date, 20, 'Mua sắm', pick([['Quần áo', 180_000, 650_000], ['Đồ gia dụng', 90_000, 480_000], ['Giày thể thao', 450_000, 950_000], ['Mỹ phẩm', 120_000, 420_000]]));
      if (weekend && chance(0.3)) spend(date, 20, 'Giải trí', pick([['Xem phim rạp', 90_000, 220_000], ['Karaoke', 150_000, 350_000], ['Đá bóng, thuê sân', 60_000, 100_000]]));
    }
  }
  return out;
}

/** Ngày `day` gần nhất sau hôm nay. */
const nextMonthlyDay = (day, today) => {
  const date = (month) => `${month}-${String(day).padStart(2, '0')}`;
  const month = today.slice(0, 7);
  return date(month) > today ? date(month) : date(addMonths(month, 1));
};

/** Trả số lượng đã thêm; ném lỗi nếu DB đã có giao dịch mà không có force. */
export function seedDb(db, { force = false, today = localToday() } = {}) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM transactions').get();
  if (n > 0 && !force) {
    throw new Error(`Cơ sở dữ liệu đã có ${n} giao dịch nên không tạo dữ liệu mẫu. Dùng --force để vẫn THÊM dữ liệu mẫu (không xoá dữ liệu cũ).`);
  }
  const rows = generateTransactions(today);
  return inTransaction(db, () => {
    const now = nowIso();
    const add = { categories: inserter(db, 'categories'), wallets: inserter(db, 'wallets'), recurring: inserter(db, 'recurring'), transactions: inserter(db, 'transactions') };
    const findCategory = db.prepare('SELECT id FROM categories WHERE name = ? AND type = ?');
    const categories = new Map(DEFAULT_CATEGORIES.map(([name, type, color, icon]) => [
      `${type}:${name}`,
      findCategory.get(name, type)?.id ?? add.categories({
        name, type, color, icon, hidden: false, sort_order: nextSortOrder(db, 'categories', type), updated_at: now,
      }),
    ]));
    const findWallet = db.prepare('SELECT id FROM wallets WHERE name = ?');
    const wallets = new Map(WALLETS.map((wallet) => [
      wallet.name,
      findWallet.get(wallet.name)?.id ?? add.wallets({ ...wallet, sort_order: nextSortOrder(db, 'wallets'), updated_at: now }),
    ]));
    const links = (r) => ({
      category_id: r.category ? categories.get(`${r.type}:${r.category}`) : null,
      wallet_id: wallets.get(r.wallet),
      to_wallet_id: r.toWallet ? wallets.get(r.toWallet) : null,
    });

    rows.sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
    for (const r of rows) {
      add.transactions({
        date: r.date, type: r.type, amount: r.amount, note: r.note, ...links(r),
        pending: false, created_at: r.created_at, updated_at: r.created_at,
      });
    }

    let budgets = 0;
    const addBudget = db.prepare('INSERT INTO budgets (category_id, monthly_limit) VALUES (?, ?) ON CONFLICT DO NOTHING');
    for (const [name, limit] of Object.entries(BUDGETS)) {
      budgets += Number(addBudget.run(categories.get(`expense:${name}`), limit).changes);
    }

    // Thêm lần nữa (--force) thì không nhân đôi khoản định kỳ: chúng còn tiếp tục sinh giao dịch về sau.
    const rules = findAll(db, 'recurring').length > 0 ? [] : RECURRING;
    for (const r of rules) {
      add.recurring({
        type: r.type, amount: r.amount, note: r.note, ...links(r), freq: 'monthly', interval: 1,
        start_date: nextMonthlyDay(r.day, today), end_date: null, max_count: null, mode: r.mode, active: true,
        last_generated: null, generated_count: 0, updated_at: now,
      });
    }
    return { transactions: rows.length, budgets, wallets: wallets.size, recurring: rules.length };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = openDb();
  try {
    const result = seedDb(db, { force: process.argv.includes('--force') });
    console.log(`Đã thêm ${result.transactions} giao dịch mẫu (${addMonths(currentMonth(), -6)} đến nay), ${result.budgets} hạn mức và ${result.recurring} khoản định kỳ, trong ${result.wallets} ví, vào ${defaultDbPath()}`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}
