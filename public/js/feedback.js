// Phản hồi sau khi ghi một khoản: vệt bút dạ trên dòng mới, ô hôm nay trên lịch đậm lên, và thông báo có nút hoàn tác.
import { api } from './api.js';
import { h } from './dom.js';
import { dayLabel, money, today } from './format.js';
import { t } from './i18n.js';
import { nextText } from './recurform.js';
import { category, changed, manyWallets, wallet, walletPath } from './store.js';
import { openTxForm } from './txform.js';
import { button, errorText, toast } from './ui.js';

const LIFE = 1920; // 320ms quét + 1,2 giây giữ + 400ms mờ
let fresh = null;
/** Khoản vừa ghi; vệt bút dạ chỉ bắt đầu khi dòng đó thật sự hiện ra. */
export const markFresh = (tx) => { fresh = { id: tx.id, date: tx.date, saved: Date.now(), start: 0, popped: false }; };

/** Vệt vàng cho dòng `id`, hoặc null. Dựng lại màn hình giữa chừng thì vệt chạy tiếp chứ không quét lại từ đầu. */
export function stroke(id) {
  const now = Date.now();
  // Dòng không hiện ra ngay sau khi lưu (ghi bù ngày cũ) thì thôi, không để vệt vàng xuất hiện lúc khác.
  if (fresh?.id !== id || (!fresh.start && now - fresh.saved > 10000)) return null;
  fresh.start ||= now;
  const age = now - fresh.start;
  if (age >= LIFE) return null;
  const el = h('span', { class: 'stroke', 'aria-hidden': 'true', style: { 'animation-delay': `${-age}ms` } });
  setTimeout(() => el.remove(), LIFE - age);
  return el;
}
/** Ngày vừa có khoản mới, để ô lịch của ngày đó đổi màu dần. Chỉ trả true một lần cho mỗi khoản. */
export function isFreshDay(date) {
  if (fresh?.date !== date || fresh.popped || Date.now() - fresh.saved > 10000) return false;
  fresh.popped = true;
  return true;
}

async function undo(tx, also, rule) {
  try {
    if (also.length) await api.bulkTransactions({ ids: [tx, ...also].map((x) => x.id), action: 'delete' }); else await api.deleteTransaction(tx.id);
    if (rule) await api.deleteRecurring(rule.id);
    toast(t('Đã bỏ khoản vừa ghi.'));
  } catch (e) { toast(errorText(e), 'bad'); }
  changed(); // hỏng giữa chừng thì có khi đã bỏ được một phần
}

/** "Đã ghi 35.000 ₫, Ăn uống. Hôm nay đã chi 120.000 ₫. [Sửa] [Hoàn tác]". `also`: khoản ghi kèm; `rule`: quy tắc vừa tạo; hoàn tác bỏ tất cả. */
export async function savedToast(tx, { also = [], rule = null } = {}) {
  const book = api;
  let more = '';
  if (tx.date !== today()) more = t('Ngày: {date}.', { date: dayLabel(tx.date) });
  else if (tx.type === 'expense') {
    const day = await book.transactions({ from: tx.date, to: tx.date, type: 'expense', limit: 1 }).catch(() => null);
    if (day?.total > 1) more = t('Hôm nay đã chi {amount}.', { amount: money(day.sum_expense) });
  }
  if (api !== book) return;
  if (also.length) more = `${more} ${t('Phí {amount} ghi thành khoản chi riêng.', { amount: money(also[0].amount) })}`;
  if (rule?.next_date) more = `${more} ${nextText(rule.next_date)}.`;
  const names = [tx.category_id && category(tx.category_id).name, manyWallets() && wallet(tx.wallet_id)?.name].filter(Boolean).join(', ');
  const text = tx.type === 'transfer' ? t('Đã chuyển {amount}, {path}.', { amount: money(tx.amount), path: walletPath(tx) })
    : t('Đã ghi {amount}, {category}.', { amount: (tx.type === 'income' ? '+' : '') + money(tx.amount), category: names });
  toast(`${text} ${more.trim()}`.trim(), 'saved', [button(t('Sửa'), () => openTxForm(tx)), button(t('Hoàn tác'), () => undo(tx, also, rule))], 6000);
}
