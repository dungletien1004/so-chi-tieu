// Sao kê giả lập theo mục 10 của docs/research/sao-ke-ngan-hang.md. Mọi tên và số tài khoản đều bịa.
import { colName } from './statement-files.mjs';

const at = (width, cells) => { const r = Array(width).fill(null); for (const [c, v] of Object.entries(cells)) r[c] = v; return r; };

/* ---------- Vietcombank ---------- */
export const VCB_ROWS = [
  ['1', '01/10/2026\n5091 - 10001', '150,000', '', '850,000', 'MBVCB.111.222.tien an.CT tu 1010101010 TRAN THI BINH toi 0909090909 LE VAN AN tai MB'],
  ['2', '03/10/2026\n5091 - 10002', '', '2,000,000', '2,850,000', 'MBVCB.555.CT tu 2020202020 PHAM VAN CUONG toi 1010101010 TRAN THI BINH'],
  ['3', '05/10/2026\n5092 - 10003', '50,000', '', '2,800,000', 'MBVCB.333.444.Thanh toan QR.CT tu 1010101010 TRAN THI BINH toi VQRQABC1234 PHO GA 12 tai BIDV'],
];
export const VCB_HEADER = ['STT\nNo.', 'Ngày/\nTNX Date/ Số CT/ Doc No', 'Số tiền ghi nợ/\nDebit', 'Số tiền ghi có/\nCredit', 'Số dư/\nBalance', 'Nội dung chi tiết/\nTransactions in detail'];
export const vcb = (rows = VCB_ROWS, header = VCB_HEADER) => [
  [null, 'NGÂN HÀNG TMCP NGOẠI THƯƠNG VIỆT NAM'],
  [null, 'SAO KÊ TÀI KHOẢN/ STATEMENT OF ACCOUNT'],
  [null, 'Số tài khoản/ Account number:', null, '1010101010'],
  [null, 'Tên chủ tài khoản/ Account name:', null, 'TRAN THI BINH'],
  [null, 'Loại tiền/ Currency:', null, 'VND'],
  [null, 'Từ/ From: 01/10/2026', null, 'Đến/ To: 31/10/2026'],
  [null, 'Số dư đầu kỳ/ Opening balance:', null, '1,000,000 VND'],
  null,
  [null, ...header],
  ...rows.map((r) => [null, ...r]),
  [null, 'Tổng số/ Total:', null, '200,000 VND', '2,000,000 VND'],
  [null, 'Số dư cuối kỳ/ Closing balance:', null, null, null, '2,800,000 VND'],
  [null, 'Cảm ơn Quý khách đã sử dụng dịch vụ!'],
];
export const VCB_EXPECTED = [
  { date: '2026-10-01', time: null, amount: -150000, code: '5091 - 10001', counterparty: 'LE VAN AN', description: 'tien an', balance: 850000 },
  { date: '2026-10-03', time: null, amount: 2000000, code: '5091 - 10002', counterparty: 'PHAM VAN CUONG', description: 'PHAM VAN CUONG', balance: 2850000 },
  { date: '2026-10-05', time: null, amount: -50000, code: '5092 - 10003', counterparty: 'PHO GA 12', description: 'Thanh toan QR', balance: 2800000 },
];

/* ---------- MB ---------- */
const MB_VI = ['Ngày giao dịch', 'Ngày hạch toán', 'Số bút toán', 'Phát sinh nợ', 'Phát sinh có', 'Số dư lũy kế', 'Nội dung', 'Đơn vị thụ hưởng/ Đơn vị chuyển', 'Tài khoản', 'Ngân hàng đối tác'];
const MB_EN = ['Transaction date', 'Accounting Date', 'Transaction No', 'Debit', 'Credit', 'Accumulated balance', 'Details', 'Beneficiary/Applicant', 'Account', 'Remitter Bank'];
export const MB_ROWS = [
  ['01/09/2026 08:00:00', '02/09/2026', 'FT001', '50,000', null, '950,000', 'CUSTOMER P1 QR STARBU CKS. DEN: CONG TY A', 'CONG TY A'],
  ['02/09/2026 09:30:00', '02/09/2026', 'FT002', null, '2,000,000', '2,950,000', 'NGUYEN VAN BO chuyen tien', 'NGUYEN VAN BO'],
  ['03/09/2026 04:00:00', '03/09/2026', 'SMS.202609', '2,500', null, '2,947,500', 'DICH VU SMS GOI CO BAN', null],
  ['03/09/2026 04:00:00', '03/09/2026', 'SMS.202609', '25,000', null, '2,922,500', 'DICH VU SMS GOI CO BAN', null],
];
export const mb = (rows = MB_ROWS, { opening = '1,000,000', closing = '2,922,500', totals = ['77,500', '2,000,000'] } = {}) => [
  ['NGÂN HÀNG TMCP QUÂN ĐỘI'],
  ['SỔ PHỤ CHI TIẾT KIÊM BÁO NỢ/BÁO CÓ'],
  ['Số tài khoản/ Account No: 3030303030'],
  ['Tên tài khoản/ Account name: TRAN THI BINH'],
  ['Từ ngày 01/09/2026 đến ngày 30/09/2026'],
  [`Số dư đầu kỳ/ Opening Balance: ${opening} VND`],
  MB_VI, MB_EN,
  ...rows,
  ['Tổng phát sinh trong kỳ / Total', null, null, ...totals],
  [`Số dư cuối kỳ / Closing Balance: ${closing} VND`],
  ['Chứng từ này được xuất tự động từ hệ thống'],
];
export const MB_EXPECTED = [
  { date: '2026-09-01', time: '08:00:00', amount: -50000, code: 'FT001', counterparty: 'CONG TY A', description: 'P1 QR STARBU CKS', balance: 950000 },
  { date: '2026-09-02', time: '09:30:00', amount: 2000000, code: 'FT002', counterparty: 'NGUYEN VAN BO', description: 'NGUYEN VAN BO chuyen tien', balance: 2950000 },
  { date: '2026-09-03', time: '04:00:00', amount: -2500, code: 'SMS.202609', counterparty: '', description: 'DICH VU SMS GOI CO BAN', balance: 2947500 },
  { date: '2026-09-03', time: '04:00:00', amount: -25000, code: 'SMS.202609', counterparty: '', description: 'DICH VU SMS GOI CO BAN', balance: 2922500 },
];

/* ---------- BIDV ---------- */
const BIDV_VI = ['STT', 'Ngày giao dịch', 'Ngày hiệu lực', 'Mã giao dịch', 'Phát sinh nợ', 'Phát sinh có', 'Số dư', 'Số chứng từ', 'Mã GDV', 'Mã CN', 'Diễn giải', 'Tài khoản đổi ứng', 'Tên đối ứng', 'Ngân hàng đối ứng', 'Số tham chiếu'];
const BIDV_EN = ['(No)', '(Trans.Date)', '(EFD.Date)', '(Trans.Code)', '(Debit amount)', '(Credit amount)', '(Balance)', 'SEQ No.'];
export const BIDV_ROWS = [
  [1, '27/07/2026 01:26:09', '27/07/2026', 'IIPD', 0, 19, 200019, 101, 'GDV1', '120', 'Thanh toan lai thang 07/2026'],
  [2, '31/07/2026 09:00:21', '31/07/2026', 'DD', 0, 350000, 550019, 102, 'GDV1', '120', 'LE THI BINH chuyen tien', '4040404040', 'LE THI BINH'],
  [3, '31/07/2026 11:58:13', '31/07/2026', 'DW', 350000, 0, 200019, 103, 'GDV1', '120', 'MB-TKThe ZLP000_CONG TY VI', '5050505050', 'VI DIEN TU'],
];
export const bidv = (rows = BIDV_ROWS) => [
  [null, 'NGÂN HÀNG TMCP ĐẦU TƯ VÀ PHÁT TRIỂN VIỆT NAM', null, null, null, null, null, 'Mẫu CT001/KH'],
  [null, 'SỔ PHỤ TÀI KHOẢN'],
  [null, 'Số tài khoản:', null, '6060606060'],
  [null, 'Chủ tài khoản:', null, 'TRAN THI BINH'],
  [null, 'Loại tiền:', null, 'VND'],
  [null, ...BIDV_VI], [null, ...BIDV_EN],
  at(16, { 1: 'Số dư đầu kỳ', 7: 200000 }), at(16, { 1: '(Opening balance)' }),
  ...rows.map((r) => [null, ...r]),
  at(16, { 1: 'Cộng phát sinh', 5: 350000, 6: 350019 }),
  at(16, { 1: 'Số dư cuối kỳ', 7: 200019 }),
  at(16, { 2: 'Người lập biểu', 9: 'Kiểm soát viên' }),
];
export const BIDV_EXPECTED = [
  { date: '2026-07-27', time: '01:26:09', amount: 19, code: '101', counterparty: '', description: 'Thanh toan lai thang 07/2026', balance: 200019 },
  { date: '2026-07-31', time: '09:00:21', amount: 350000, code: '102', counterparty: 'LE THI BINH', balance: 550019 },
  { date: '2026-07-31', time: '11:58:13', amount: -350000, code: '103', counterparty: 'VI DIEN TU', balance: 200019 },
];

/* ---------- Techcombank ---------- */
const tcbRow = (date, party, desc, code, debit, credit, balance) => at(50, { 1: date, 6: party, 17: desc, 21: code, 31: debit, 37: credit, 42: balance });
export const tcb = ({ debitLabel = 'Nợ TKTT\nDebit', creditLabel = 'Có TKTT\nCredit' } = {}) => [
  at(50, { 1: 'NGÂN HÀNG TMCP KỸ THƯƠNG VIỆT NAM' }), at(50, { 1: 'SAO KÊ TÀI KHOẢN' }), null,
  at(50, { 1: 'Số tài khoản/ Account No', 9: '7070707070' }), null,
  at(50, { 1: 'Ngày giao dịch (1)\nTransaction Date', 6: 'Đối tác\nRemitter', 11: 'NH Đối tác\nRemitter Bank', 17: 'Diễn giải\nDetails', 21: 'Số bút toán\nTransaction No', 31: debitLabel, 37: creditLabel, 42: 'Số dư (2)\nBalance' }),
  tcbRow('Số dư đầu kỳ/ Opening balance', null, null, null, null, null, '500,000'),
  tcbRow('24/09/2026', null, 'LE THI BINH Chuyen tien', 'FT0001\\BNK', null, '10,000', '510,000'),
  null,
  tcbRow('25/09/2026', 'NGUYEN MINH AN', 'Nguyen Minh An chuyen', 'FT0002', '500,000', null, '10,000'),
  at(50, { 2: '17/10/2026 23:16:47', 10: 'Phiếu này được in từ dịch vụ ngân hàng điện tử', 46: '1', 47: '/2' }),
  tcbRow('26/09/2026', null, 'Tra lai so du tren tai khoan - thang 09/2026', null, null, '11', '10,011'),
  tcbRow('Cộng doanh số/Total volume', null, null, null, '500,000', '10,011', null),
  tcbRow('Số dư cuối kỳ/ Ending balance', null, null, null, '10,011', null, null),
  null,
  at(50, { 1: 'Sinh lời tự động' }),
  tcbRow('24/09/2026', null, 'Sinh loi tu dong', 'AE01', null, '300,000', '300,000'),
  tcbRow('25/09/2026', null, 'Rut sinh loi tu dong', 'AE02', '100,000', null, '200,000'),
];
export const tcbSheet = (o) => ({ name: 'Statement', rows: tcb(o), dimension: 'A1:A1', merges: [`${colName(1)}6:${colName(5)}6`, `${colName(31)}6:${colName(36)}6`, `${colName(37)}6:${colName(41)}6`] });
export const TCB_EXPECTED = [
  { date: '2026-09-24', time: null, amount: 10000, code: 'FT0001\\BNK', balance: 510000 },
  { date: '2026-09-25', time: null, amount: -500000, code: 'FT0002', counterparty: 'NGUYEN MINH AN', balance: 10000 },
  { date: '2026-09-26', time: null, amount: 11, code: '', balance: 10011 },
];
export const tcb2 = () => [
  ['Có thắc mắc xin gọi tổng đài', null, 'Nợ'],
  ['Số dư đầu kỳ', null, null, null, null, '500,000'],
  ['Ngày', 'Diễn giải', 'Chi tiết', 'Nợ', 'Có', 'Số dư'],
  ['24/09/2026', 'LE THI BINH', 'Chuyen tien', null, '10,000', '510,000'],
  ['25/09/2026', 'NGUYEN MINH AN', 'An chuyen', '500,000', null, '10,000'],
  ['26/09/2026', 'Tra lai', 'so du thang 09/2026', null, '11', '10,011'],
];

/* ---------- MoMo ---------- */
export const MOMO_HEADER = ['STT', 'Thời gian', 'Mã giao dịch', 'Loại giao dịch', 'Tài khoản chuyển', 'Tên định danh\nTài khoản chuyển', 'Tài khoản nhận', 'Tên định danh\nTài khoản nhận', 'Số Tiền', 'Số Dư Sau giao dịch', 'Trạng Thái GD'];
export const momo = () => [
  MOMO_HEADER,
  [1, '06/10/2026 08:00:00', 'M6', 'Tiền lời Túi Thần Tài', 'momo_root', 'MoMo', '0900000001', 'TRAN THI BINH', 120, 500120, 'Thành công'],
  [2, '05/10/2026 20:00:00', 'M5', 'Nạp tiền vào Túi Thần Tài', 'momo_root', 'MoMo', '0900000001', 'TRAN THI BINH', 500000, 500000, 'Thành công'],
  [3, '05/10/2026 20:00:00', 'M4', 'Nạp tiền vào Túi Thần Tài', '0900000001', 'TRAN THI BINH', 'momo_root', 'MoMo', -500000, 155000, 'Thành công'],
  [4, '03/10/2026 12:10:00', 'M3', 'Nhận từ NGUYEN VAN A', '0800000002', 'NGUYEN VAN A', '0900000001', 'TRAN THI BINH', 200000, 655000, 'Thành công'],
  [5, '02/10/2026 12:05:00', 'M2', 'Thanh toán cho Cửa hàng B', '0900000001', 'TRAN THI BINH', 'shopb', 'Cửa hàng B', -100000, 455000, 'Thất bại'],
  [6, '01/10/2026 07:30:00', 'M1', 'Thanh toán cho Quán cà phê C', '0900000001', 'TRAN THI BINH', 'shopc', 'Quán cà phê C', -45000, 455000, 'Thành công'],
];

export function html(rows) {
  const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');
  const body = rows.map((r) => {
    if (!r) return '<tr></tr>';
    const cells = [];
    for (let c = 0; c < r.length;) {
      let end = c + 1;
      const head = r[c] && r.length < 6 && c === 1; // dòng thông tin: nhãn trải hai cột
      if (head) while (end < r.length && !r[end]) end++;
      cells.push(`<td${end - c > 1 ? ` colspan="${end - c}"` : ''}>${r[c] ? e(r[c]) : '&nbsp;'}</td>`);
      c = end;
    }
    return `<tr>${cells.join('')}</tr>`;
  }).join('\n');
  return new TextEncoder().encode(`<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>td{mso-number-format:"\\@"}</style></head><body><table border="1">${body}</table></body></html>`);
}
