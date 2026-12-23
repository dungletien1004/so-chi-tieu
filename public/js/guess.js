// Đoán danh mục từ ghi chú: lịch sử của chính người dùng -> tên danh mục -> từ khoá mặc định -> "Khác". Module thuần.
import { defaultCategoryIds } from './core.js';
import { fold, toneKey, words } from './text.js';

// Khoá nhóm trùng DEFAULTS trong core.js. Dấu "=" ở đầu: chỉ khớp khi gõ đủ dấu, vì bỏ dấu thì trùng từ khác.
const VI = {
  food: 'ăn, ăn sáng, ăn trưa, ăn tối, ăn vặt, ăn uống, đồ ăn, cơm, phở, bún, bánh mì, bánh, =mì, mì gói, cháo, xôi, lẩu, nướng, đồ nướng, trà sữa, =trà, trà đá, cà phê, cafe, cf, nước mía, nước ngọt, nước suối, =nước, sinh tố, bia, rượu, nhậu, =chợ, đi chợ, thịt, =cá, rau, trái cây, hoa quả, gạo, =sữa, trứng, =kem, =chè, =gà, gà rán, hủ tiếu, highlands, phúc long, starbucks, kfc, lotteria, jollibee, pizza, shopeefood, grabfood, quán, nhà hàng, bách hoá xanh',
  move: 'grab, gojek, xanh sm, taxi, xe ôm, xăng, đổ xăng, gửi xe, giữ xe, đậu xe, đỗ xe, rửa xe, sửa xe, vé xe, xe buýt, xe bus, xe khách, metro, tàu, vé tàu, máy bay, vé máy bay, thay nhớt, bảo dưỡng xe, cầu đường, phí đường, đi lại',
  home: 'tiền nhà, thuê nhà, nhà trọ, tiền trọ, phòng trọ, =trọ, chung cư, phí quản lý, sửa nhà, dọn nhà, nội thất, gas, bình gas',
  bill: 'điện, tiền điện, tiền nước, điện nước, internet, wifi, tiền mạng, 4g, 5g, nạp thẻ, nạp điện thoại, điện thoại, cước, truyền hình, tiền rác, hoá đơn, bảo hiểm, trả góp, icloud',
  shop: 'quần, áo, quần áo, giày, =dép, =túi, túi xách, =váy, mỹ phẩm, =son, shopee, lazada, tiki, tiktok shop, siêu thị, winmart, coopmart, mua sắm, mua điện thoại, dầu gội, sữa tắm, sữa rửa mặt, kem đánh răng, kem chống nắng, bột giặt, nước giặt, nước rửa chén, nước hoa, đồ gia dụng, =bỉm, =tã, đồ chơi, =quà, quà sinh nhật',
  fun: 'phim, xem phim, netflix, spotify, youtube, game, karaoke, du lịch, khách sạn, ca nhạc, concert, bida',
  health: 'thuốc, mua thuốc, khám, khám bệnh, bệnh viện, bác sĩ, viện phí, xét nghiệm, nha khoa, =răng, khám răng, nhổ răng, gym, yoga, vitamin, bảo hiểm y tế, cầu lông, đá bóng, bơi',
  learn: 'học, học phí, tiền học, sách, mua sách, =vở, khoá học, tiếng anh, học thêm, gia sư, ielts, toeic, văn phòng phẩm, udemy',
  salary: 'lương, tiền lương, nhận lương, lương tháng',
  bonus: 'thưởng, tiền thưởng, thưởng tết, =lì xì, hoa hồng',
  invest: 'cổ tức, =lãi, tiền lãi, lãi ngân hàng, lãi tiết kiệm',
  income: 'hoàn tiền, =bán, bán đồ, =thu nợ, được cho, được tặng, mẹ cho, bố cho, ba cho, làm thêm, freelance',
};
const EN = {
  food: 'food, breakfast, lunch, dinner, brunch, snack, snacks, coffee, tea, bubble tea, milk, bread, beer, wine, drinks, groceries, grocery, restaurant, takeaway, takeout, pizza, burger, sushi, noodles, rice, starbucks, kfc, mcdonalds',
  move: 'uber, lyft, grab, taxi, cab, bus, train, metro, subway, fuel, petrol, gas, gasoline, parking, toll, flight, flights, bike, car wash',
  home: 'rent, mortgage, furniture, home repair, housing',
  bill: 'bill, bills, electricity, electric, water bill, internet, wifi, phone, phone bill, mobile, utilities, insurance, icloud',
  shop: 'clothes, shoes, shirt, dress, bag, amazon, shopping, supermarket, gift, toys, shampoo, cosmetics, new phone',
  fun: 'movie, movies, cinema, netflix, spotify, youtube, game, games, concert, karaoke, hotel, trip, travel, holiday',
  health: 'medicine, pharmacy, doctor, dentist, hospital, gym, yoga, vitamins, health insurance',
  learn: 'book, books, course, tuition, school, class, lesson, lessons',
  salary: 'salary, pay day, payday, paycheck, wage, wages',
  bonus: 'bonus',
  invest: 'dividend, dividends, interest',
  income: 'refund, cashback, sold, freelance, reimbursement',
};
const INCOME = new Set(['salary', 'bonus', 'invest', 'income']);

const compile = (dict) => Object.entries(dict).flatMap(([key, list]) => list.split(', ').map((phrase) => {
  const strict = phrase.startsWith('=');
  const ws = words(strict ? phrase.slice(1) : phrase);
  return { key, type: INCOME.has(key) ? 'income' : 'expense', words: ws.map((w) => ({ key: toneKey(w), plain: strict && fold(w) !== w ? null : fold(w) })) };
}));
const DICTS = { vi: compile(VI), en: compile(EN) };

/** Vị trí cụm từ trong ghi chú, hoặc -1. Mỗi từ khớp khi đúng dấu, hoặc khi người dùng gõ không dấu. */
function indexOf(note, phrase) {
  for (let i = 0; i + phrase.length <= note.length; i++) {
    if (phrase.every((p, j) => note[i + j].key === p.key || note[i + j].raw === p.plain)) return i;
  }
  return -1;
}
/** Cụm dài hơn thắng ("kem đánh răng" hơn "kem"); bằng nhau thì cụm đứng trước. */
function longest(note, entries) {
  let best = null;
  for (const e of entries) {
    if (best && e.words.length < best.words.length) continue;
    const at = indexOf(note, e.words);
    if (at >= 0 && (!best || e.words.length > best.words.length || at < best.at)) best = { ...e, at };
  }
  return best;
}

const isEntry = (x) => x.type === 'income' || x.type === 'expense';

/**
 * Trả về { category, sure, past? }: `past` true khi lấy theo đúng ghi chú đã từng dùng; `category` null khi chưa có danh mục nào thuộc loại đó; `sure` false khi chỉ là "Khác".
 * @param past giao dịch cũ, mới nhất trước.  @param type 'income' | 'expense' | '' (để tự đoán)
 */
export function guessCategory(note, { categories, past = [], type = '', lang = 'vi' }) {
  const usable = categories.filter((c) => !type || c.type === type);
  const byId = new Map(usable.map((c) => [c.id, c]));
  const same = fold(note).trim();
  if (same) {
    const hit = past.find((x) => isEntry(x) && byId.has(x.category_id) && fold(x.note).trim() === same);
    if (hit) return { category: byId.get(hit.category_id), sure: true, past: true };

    const ws = words(note.normalize('NFC')).map((raw) => ({ raw, key: toneKey(raw) }));
    const named = longest(ws, usable.map((c) => ({ c, words: words(c.name).map((w) => ({ key: toneKey(w), plain: fold(w) })) })).filter((e) => e.words.length));
    if (named) return { category: named.c, sure: true };

    const ids = defaultCategoryIds(categories);
    for (const dict of lang === 'en' ? [DICTS.en, DICTS.vi] : [DICTS.vi, DICTS.en]) {
      const hit = longest(ws, dict.filter((e) => byId.has(ids[e.key])));
      if (hit) return { category: byId.get(ids[hit.key]), sure: true };
    }
  }
  return { category: fallbackCategory(categories, type || 'expense'), sure: false };
}

/** Thứ tự người dùng tự sắp (`sort_order`) thì giữ; chưa sắp gì thì theo thứ tự danh mục mặc định, để "Khác" không chen giữa vì chữ cái. */
export function usualOrder(categories) {
  if (new Set(categories.map((c) => c.sort_order ?? 0)).size > 1) return categories;
  const ids = Object.values(defaultCategoryIds(categories));
  const last = ids.length;
  const at = (c) => { const i = ids.indexOf(c.id); return c.id === fallbackCategory(categories, c.type)?.id ? last + 1 : i < 0 ? last : i; };
  return [...categories].sort((a, b) => at(a) - at(b));
}

/** Danh mục "Khác" của một loại; người dùng đã xoá nó thì lấy danh mục cuối cùng của loại đó. */
export function fallbackCategory(categories, type) {
  const list = categories.filter((c) => c.type === type);
  const id = defaultCategoryIds(categories)[type === 'income' ? 'income' : 'other'];
  return list.find((c) => c.id === id) || list.at(-1) || null;
}
