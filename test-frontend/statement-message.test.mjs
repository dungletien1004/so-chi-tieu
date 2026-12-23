import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBankMessage, parseBankMessages } from '../public/js/statement/index.js';
import { assertScales } from './scaling.mjs';

// Mẫu ở mục 3 của docs/research/sao-ke-ngan-hang.md, điền tên và số bịa. `evidence`: A có gốc thật, C chỉ thấy trong test/README.
const SAMPLES = [
  { evidence: 'A', text: 'Số dư TK VCB 10xxxxxx29 -65,000 VND lúc 22-02-2024 11:31:18. Số dư 1,886,900 VND. Ref MBVCB.5353444593.TRAN THI BINH transfer.CT tu 1010101010 TRAN THI BINH toi2020202020 LE VAN AN',
    amount: -65000, balance: 1886900, date: '2024-02-22', time: '11:31:18', bank: 'vietcombank', account: '10xxxxxx29', counterparty: 'LE VAN AN', description: 'TRAN THI BINH transfer', code: 'MBVCB.5353444593' },
  { evidence: 'A', text: 'SD TK 1234567890 -303,000VND luc 05-03-2024 20:24:35. SD 301,211,180VND. Ref MBVCB.777.tien dien.CT', amount: -303000, balance: 301211180, date: '2024-03-05', description: 'tien dien' },
  { evidence: 'A', text: 'The VCB Visa 428310...814 su dung tai CUA HANG ABC so tien 180,000 VND luc 05-04-2020 10:15:12', amount: -180000, balance: null, date: '2020-04-05', description: 'CUA HANG ABC', direction: 'verb' },
  { evidence: 'A', text: 'TK 880xxx3447 tai BIDV -325,440VND vao 14:11 18/04/2026. So du:102,526VND. ND: Retail-0001-Lazada VN', amount: -325440, balance: 102526, date: '2026-04-18', time: '14:11:00', bank: 'bidv', description: 'Retail-0001-Lazada VN' },
  { evidence: 'A', text: 'Transaction time: 18:41 22/04/2026 Accounts: 8801234567 Transaction amount: -500,000 VND Ending balance: 567,380 VND Transaction note: tien hoc Transaction code: 099ABC', amount: -500000, balance: 567380, date: '2026-04-22', time: '18:41:00', description: 'tien hoc', code: '099ABC' },
  { evidence: 'A', text: 'Thẻ 5119xx5218, số tiền 14,000 VND; Grab* A-1; 20/11/2026 19:52:07', amount: -14000, balance: null, date: '2026-11-20', time: '19:52:07', description: 'Grab* A-1' },
  { evidence: 'A', text: '(TPBank):16/06/21;16:34 TK: xxxx9314401 PS: -65.000VND SD: 2.366.571VND SD KHA DUNG: 2.366.571VND ND: ca phe', amount: -65000, balance: 2366571, date: '2021-06-16', time: '16:34:00', bank: 'tpbank', account: 'xxxx9314401', description: 'ca phe' },
  { evidence: 'A', text: '(TPBank): 08/12/2026;09:10\nTK: xxxx9314401\nPS: +65.000VND\nSD: 2.366.571VND\nND: tra tien an\nSO GD: 123ABC', amount: 65000, balance: 2366571, description: 'tra tien an', code: '123ABC' },
  { evidence: 'A', text: '(TPBank): 26/11/26;21:00TK: xxxx4567890PS:+20.000VNDSD: 83.049VNDSD KHA DUNG: 83.049VNDND: tra no', amount: 20000, balance: 83049, date: '2026-11-26', time: '21:00:00', description: 'tra no' },
  { evidence: 'A', text: 'Account 1234567890 Amount: - 175,000 Balance: 47,796,020 GD THE QUA POS SO THE 1234 NGAY 06/03/2023 TAI SIEU THI X APPCODE 1', amount: -175000, balance: 47796020, date: '2023-03-06' },
  { evidence: 'A', text: '+ VND 10,000\nAccount: 1234567890\nBalance: VND 1,500,954\nLE VAN AN chuyen tien. Ma tham chieu 123456', amount: 10000, balance: 1500954, date: null, description: 'LE VAN AN chuyen tien', code: '123456' },
  { evidence: 'A', text: 'VietinBank: 16/10/2026 07:38\nTK: 101xxx789\nGD: -50,000 VND\nSDC: 1,250,000 VND\nND: mua rau', amount: -50000, balance: 1250000, date: '2026-10-16', time: '07:38:00', bank: 'vietinbank', description: 'mua rau' },
  { evidence: 'C', text: 'TK 03xxx45|GD: +50,000VND 13/02/25 15:41 |SD: 1,234,567VND|TU: LE VAN AN|ND: gop tien', amount: 50000, balance: 1234567, date: '2025-02-13', time: '15:41:00', description: 'gop tien' },
  { evidence: 'C', text: 'ACB: TK 10203040(VND) + 250,000 luc 09:15 03/12/2026. So du 15,250,000. GD: CHUYEN +999,000 VND', amount: 250000, balance: 15250000, date: '2026-12-03', time: '09:15:00', bank: 'acb', description: 'CHUYEN +999,000 VND' },
  { evidence: 'C', text: 'Agribank: 21:00 26/11/2026 Tài khoản 19xxx11: -20,000VND. Nội dung giao dịch: mua sách. Số dư cuối: 56,056VND', amount: -20000, balance: 56056, date: '2026-11-26', time: '21:00:00', bank: 'agribank', description: 'mua sách' },
  { evidence: 'C', text: 'Sacombank 27/10/2026 12:30 TK:0601xxxx PS:-99,000VND So du kha dung:1,901,000VND ND:tien net', amount: -99000, balance: 1901000, bank: 'sacombank', description: 'tien net' },
  { evidence: 'C', text: 'Thời gian: 16/10/2026 07:38\nTài khoản: 101xxx789\nGiao dịch: -75,000VND\nSố dư hiện tại: 925,000VND\nNội dung: đổ xăng', amount: -75000, balance: 925000, date: '2026-10-16', description: 'đổ xăng' },
  { evidence: 'C', text: 'Bạn đã nhận 500.000đ từ LE VAN AN', amount: 500000, balance: null, counterparty: 'LE VAN AN', direction: 'verb', confidence: 'low' },
  { evidence: 'C', text: 'Thanh toán thành công 45.000đ tại Quán Phở X', amount: -45000, counterparty: 'Quán Phở X' },
];
const REJECTED = {
  'Your OTP is 273415, valid in 1 minutes. Transaction details: Topup, amount 500,000 VND': 'OTP',
  'Ma xac thuc 1234 cho giao dich -500,000 VND': 'OTP',
  'Siêu ưu đãi: giảm 50.000đ cho đơn từ 200.000đ': 'PROMOTION',
  'Thanh toán không thành công 45.000đ tại Quán X': 'FAILED',
  'Chúc mừng năm mới': 'NO_AMOUNT', 'Hoá đơn 300.000đ đến hạn': 'REQUEST', 'Hoá đơn 300.000đ': 'NO_DIRECTION', '': 'EMPTY', '   ': 'EMPTY',
};
const fields = (r, want) => { for (const [k, v] of Object.entries(want)) if (k !== 'text' && k !== 'evidence') assert.deepEqual(r[k], v, `${want.text}\n  ${k}: ${JSON.stringify(r)}`); };

test('mọi mẫu tin, dạng NFC và NFD cho cùng kết quả', () => {
  for (const s of SAMPLES) {
    const r = parseBankMessage(s.text);
    assert.ok(r.ok, `${s.text}: ${r.reason}`);
    fields(r, s);
    assert.deepEqual({ ...parseBankMessage(s.text.normalize('NFD')), text: 0 }, { ...r, text: 0 });
  }
});

test('tin không phải giao dịch', () => {
  for (const [text, reason] of Object.entries(REJECTED)) assert.deepEqual([parseBankMessage(text).ok, parseBankMessage(text).reason], [false, reason], text);
  assert.equal(parseBankMessage(null).reason, 'EMPTY');
});

test('nội dung người gửi tự gõ không làm sai số tiền, số dư, ngày', () => {
  const r = parseBankMessage('TK 880xxx3447 tai BIDV +1,000VND vao 14:11 18/04/2026. So du:102,526VND. ND: -9,000,000VND So du 5,000,000VND 01/01/2020 OTP');
  assert.deepEqual([r.amount, r.balance, r.date], [1000, 102526, '2026-04-18']);
  const small = parseBankMessage('TK 880xxx3447 tai BIDV +19VND vao 14:11 18/04/2026. So du:102,526VND. ND: lai');
  assert.equal(small.amount, 19);
  assert.equal(parseBankMessage('TK 12xxx3447 -65,000.00 VND. So du: 1,000,000.00 VND').amount, -65000);
});

test('dán nhiều tin: mỗi tin một dòng, một đoạn, hoặc nhiều dòng liền nhau', () => {
  const one = SAMPLES.filter((s) => !s.text.includes('\n') && s.balance);
  assert.deepEqual(parseBankMessages(one.map((s) => s.text).join('\n')).map((r) => r.amount), one.map((s) => s.amount));
  assert.deepEqual(parseBankMessages(SAMPLES.map((s) => s.text).join('\n\n')).map((r) => r.amount), SAMPLES.map((s) => s.amount));
  const vtb = SAMPLES.find((s) => s.bank === 'vietinbank').text;
  assert.deepEqual(parseBankMessages(`${vtb}\n${vtb.replace('-50,000', '+70,000')}`).map((r) => r.amount), [-50000, 70000]);
  assert.deepEqual(parseBankMessages(SAMPLES[7].text).length, 1);
  assert.deepEqual(parseBankMessages(''), []);
});

test('đầu vào lạ không treo và không ném lỗi', async () => {
  const pieces = ['TK', ' -', '+', '1,000', '.', 'VND', 'So du', ':', '\n', '\n\n', 'ND:', 'OTP', '01/10/2026', 'xxxx', 'Ref ', 'CT tu', ' toi ', '\u0302', '한', '😀', '9'.repeat(50), 'the ', 'so tien ', ';'];
  let seed = 7;
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 5000; i++) {
    const s = Array.from({ length: next(30) }, () => pieces[next(pieces.length)]).join('');
    for (const r of parseBankMessages(s)) if (r.ok) assert.ok(Number.isSafeInteger(r.amount) && r.amount !== 0, s);
  }
  for (const p of pieces) await assertScales(JSON.stringify(p), () => parseBankMessages(p.repeat(50_000)), () => parseBankMessages(p.repeat(200_000)));
});
