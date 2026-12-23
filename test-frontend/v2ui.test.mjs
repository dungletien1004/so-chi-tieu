// Phần thuần của giao diện phiên bản 2: tên ví trong ô nhập nhanh, ví mặc định, mô tả lịch định kỳ.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { lastTransfer, lastWallet } from '../public/js/history.js';
import { parseQuick } from '../public/js/quickparse.js';
import { settings } from '../public/js/settings.js';
import { findWallet, readWallet } from '../public/js/walletname.js';

afterEach(() => { settings.lang = 'vi'; });
const W = [{ id: 1, name: 'Tiền mặt' }, { id: 2, name: 'MoMo' }, { id: 3, name: 'Ngân hàng' }, { id: 4, name: 'Thẻ Techcombank' }];
const read = (text, opts) => readWallet(parseQuick(text, { today: '2026-12-23' }).note, { wallets: W, ...opts });

test('nhập nhanh có tên ví: ở cuối, ở đầu, không dấu, có chữ nối, bỏ chữ chỉ loại', () => {
  const cases = {
    'cà phê 35k momo': ['cà phê', 2], 'cà phê momo 35k': ['cà phê', 2], 'momo cà phê 35k': ['cà phê', 2], 'hôm qua grab 52k MOMO': ['grab', 2], 'ca phe 35k tien mat': ['ca phe', 1],
    'áo mới 200k bằng techcombank': ['áo mới', 4], 'áo mới 200k thẻ techcombank': ['áo mới', 4], 'sách 90k từ ngân hàng': ['sách', 3], 'cà phê 35k @momo': ['cà phê', 2], 'momo 50k': ['momo', 2],
  };
  for (const [text, [note, wallet_id]] of Object.entries(cases)) assert.deepEqual(read(text), { note, wallet_id }, text);
});

test('nhập nhanh có tên ví: không nhận nhầm', () => {
  for (const text of ['cà phê 35k', 'mua momota 35k', 'nạp momo cho mẹ 50k', 'tiền mặt trận 5k', 'ngân 5k', '']) assert.equal(read(text).wallet_id, undefined, text);
  // Một ví, hoặc chưa có ví nào: đúng như trước, kể cả khi ghi chú trùng tên ví.
  for (const wallets of [[], W.slice(1, 2)]) assert.deepEqual(readWallet('cà phê momo', { wallets }), { note: 'cà phê momo', wallet_id: undefined });
  // Câu từng ghi nguyên như vậy thì giữ nguyên câu.
  assert.deepEqual(readWallet('nạp momo', { wallets: W, past: [{ note: 'Nạp MoMo' }] }), { note: 'nạp momo', wallet_id: 2 });
  // "phí ngân hàng": chọn ví Ngân hàng nhưng không làm mất chữ khi phần còn lại không đủ nghĩa.
  assert.deepEqual(readWallet('phí ngân hàng', { wallets: W, sure: () => false }), { note: 'phí ngân hàng', wallet_id: 3 });
  assert.deepEqual(readWallet('cơm trưa ngân hàng', { wallets: W, sure: () => true }), { note: 'cơm trưa', wallet_id: 3 });
});

test('tên ví dài hơn thắng, tên có ký tự lạ không gây lỗi', () => {
  const wallets = [{ id: 1, name: 'Momo' }, { id: 2, name: 'Momo vợ' }, { id: 3, name: '💰' }, { id: 4, name: 'A+B (chung)' }];
  assert.equal(findWallet('ăn trưa momo vợ', wallets).wallet.id, 2);
  assert.equal(findWallet('ăn trưa momo', wallets).wallet.id, 1);
  assert.equal(findWallet('ăn trưa a+b (chung)', wallets).wallet.id, 4);
  assert.equal(findWallet('💰', wallets), null);
});

const tx = (id, x) => ({ id, type: 'expense', wallet_id: 1, to_wallet_id: null, recurring_id: null, import_key: null, ...x });
test('ví mặc định là ví của khoản ghi tay gần nhất, không tính khoản định kỳ, sao kê, chuyển khoản, ví đã cất', () => {
  assert.equal(lastWallet([], W), 1);
  assert.equal(lastWallet([tx(5, { wallet_id: 2 }), tx(9, { wallet_id: 3 }), tx(10, { recurring_id: 1 }), tx(11, { import_key: 'k' }), tx(12, { type: 'transfer', to_wallet_id: 2 }), tx(13, { wallet_id: 99 })], W), 3);
});
test('chuyển khoản: nhớ cặp ví lần trước, chưa có thì lấy ví còn lại', () => {
  assert.deepEqual(lastTransfer([], W, 2), [2, 1]);
  assert.deepEqual(lastTransfer([tx(1, { type: 'transfer', wallet_id: 3, to_wallet_id: 1 }), tx(2, { type: 'transfer', wallet_id: 3, to_wallet_id: 99 })], W, 2), [3, 1]);
  assert.deepEqual(lastTransfer([], W.slice(0, 1), 1), [1, undefined]);
});

test('mô tả lịch và "kỳ 3/12"', async () => {
  const { endText, scheduleText, turnText } = await import('../public/js/recurform.js');
  const r = (freq, interval, start_date, more) => ({ freq, interval, start_date, end_date: null, max_count: null, last_generated: null, generated_count: 0, ...more });
  assert.equal(scheduleText(r('daily', 1, '2026-01-31')), 'Mỗi ngày');
  assert.equal(scheduleText(r('weekly', 2, '2026-12-22')), '2 tuần một lần, thứ Ba');
  assert.equal(scheduleText(r('monthly', 1, '2026-01-31')), 'Mỗi tháng, ngày 31');
  const loan = r('monthly', 1, '2026-01-31', { max_count: 12, last_generated: '2026-03-31', generated_count: 3 });
  assert.deepEqual([turnText(loan, '2026-03-31'), turnText(loan, '2026-02-28'), endText(loan)], ['kỳ 3/12', 'kỳ 2/12', 'đã ghi 3/12 kỳ']);
  assert.equal(turnText({ ...loan, generated_count: 2 }, '2026-02-28'), null); // có kỳ bị bỏ qua thì không đoán
  assert.equal(turnText(r('daily', 1, '2026-01-01'), '2026-01-01'), null);
  settings.lang = 'en';
  assert.equal(scheduleText(r('monthly', 3, '2026-01-31')), 'Every 3 months on day 31');
});

