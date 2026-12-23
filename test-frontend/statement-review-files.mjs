// Bộ tạo file riêng của người rà soát, dựng thẳng từ docs/research/sao-ke-ngan-hang.md (không dùng statement-files/fixtures).
import zlib from 'node:zlib';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const col = (n) => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

export function zip(files) {
  const parts = [], central = [];
  let at = 0;
  for (const [name, body] of Object.entries(files)) {
    const raw = Buffer.from(body), data = zlib.deflateRawSync(raw), n = Buffer.from(name);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(zlib.crc32(raw), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); h.copy(c, 10, 8, 30); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); central.push(c, n); at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central), e = Buffer.alloc(22), count = Object.keys(files).length;
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(count, 8); e.writeUInt16LE(count, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, e]));
}

/** Ô ngày thật của Excel: serial kèm style. `d(2026, 10, 1)` hoặc thêm phần lẻ của ngày. */
export const d = (y, m, day, frac = 0) => ({ serial: Date.UTC(y, m - 1, day) / 86400000 + 25569 + frac });

/** `sheets`: { tên: [[ô...], ...] }. Chuỗi -> inlineStr, số -> ô số, d() -> ô ngày. `raw` thay cả XML của sheet. */
export function xlsx(sheets, { date1904 = false, merges = [], extra = {}, numFmt = 'dd/mm/yyyy' } = {}) {
  const names = Object.keys(sheets), out = {};
  const ct = (n, t) => `<Relationship Id="r${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${t[0]}" Target="${t[1]}"/>`;
  out['_rels/.rels'] = `<Relationships>${ct(1, ['officeDocument', 'xl/workbook.xml'])}</Relationships>`;
  out['xl/workbook.xml'] = `<?xml version="1.0"?><workbook><workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`;
  out['xl/_rels/workbook.xml.rels'] = `<Relationships>${names.map((_, i) => ct(i + 1, ['worksheet', `worksheets/sheet${i + 1}.xml`])).join('')}${ct(99, ['styles', 'styles.xml'])}</Relationships>`;
  out['xl/styles.xml'] = `<styleSheet><numFmts><numFmt numFmtId="170" formatCode="${esc(numFmt)}"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/></cellXfs></styleSheet>`;
  names.forEach((n, i) => {
    const body = typeof sheets[n] === 'string' ? sheets[n] : `<worksheet><sheetData>${sheets[n].map((row, r) => `<row r="${r + 1}">${row.map((v, c) => {
      if (v === null || v === undefined || v === '') return '';
      const ref = `r="${col(c)}${r + 1}"`;
      if (typeof v === 'number') return `<c ${ref}><v>${v}</v></c>`;
      if (typeof v === 'object') return `<c ${ref} s="1"><v>${v.serial - (date1904 ? 1462 : 0)}</v></c>`;
      return `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }).join('')}</row>`).join('')}</sheetData>${merges.length ? `<mergeCells>${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}</worksheet>`;
    out[`xl/worksheets/sheet${i + 1}.xml`] = body;
  });
  return zip({ ...out, ...extra });
}

export const csv = (rows, sep = ',', eol = '\r\n') => new TextEncoder().encode(rows.map((r) => r.map((v) => (new RegExp(`["\\n${sep}]`).test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : v ?? '')).join(sep)).join(eol) + eol);

/* ---------- Bố cục mức [A], chép từ mục 1.2 và 10.1 của tài liệu nghiên cứu ---------- */
export const vcb = () => [
  [], ['', 'SAO KÊ TÀI KHOẢN'], ['', 'STATEMENT OF ACCOUNT'], ['', 'Số tài khoản/ Account number: 1010101010'], ['', 'Loại tiền/ Currency: VND'],
  ['', 'Từ/ From: 01/10/2026 Đến/ To: 31/10/2026'], ['', 'Số dư đầu kỳ/ Opening balance:', '', '', '1,000,000 VND'], [],
  ['', 'STT\nNo.', 'Ngày/\nTNX Date/ Số CT/ Doc No', 'Số tiền ghi nợ/\nDebit', 'Số tiền ghi có/\nCredit', 'Số dư/\nBalance', 'Nội dung chi tiết/\nTransactions in detail'],
  ['', '1', '01/10/2026\n5091 - 10001', '150,000', '', '850,000', 'MBVCB.111.222.tien an.CT tu 1010101010 TRAN THI BINH toi 0909090909 LE VAN AN tai MB'],
  ['', '2', '03/10/2026\n5091 - 10002', '', '2,000,000', '2,850,000', 'MBVCB.555.CT tu 2020202020 PHAM VAN CUONG toi 1010101010 TRAN THI BINH'],
  ['', '3', '05/10/2026\n5092 - 10003', '50,000', '', '2,800,000', 'MBVCB.333.444.Thanh toan QR.CT tu 1010101010 TRAN THI BINH toi VQRQABC1234 PHO GA 12 tai BIDV'],
  ['', 'Tổng số/ Total:', '', '200,000 VND', '2,000,000 VND'], ['', 'Số dư cuối kỳ/ Closing balance:', '', '', '', '2,800,000 VND'], ['', 'Cảm ơn Quý khách đã sử dụng dịch vụ'],
];
export const mb = () => [
  ['NGÂN HÀNG TMCP QUÂN ĐỘI'], ['SỔ PHỤ CHI TIẾT KIÊM BÁO NỢ/BÁO CÓ'], ['Số tài khoản/ Account No: 0801234567'], ['Loại tiền/ Currency: VND'], ['Từ ngày 01/09/2026 đến ngày 30/09/2026'], ['Số dư đầu kỳ/ Opening Balance: 1,000,000 VND'],
  ['Ngày giao dịch', 'Ngày hạch toán', 'Số bút toán', 'Phát sinh nợ', 'Phát sinh có', 'Số dư lũy kế', 'Nội dung', 'Đơn vị thụ hưởng/ Đơn vị chuyển', 'Tài khoản', 'Ngân hàng đối tác'],
  ['Transaction date', 'Accounting Date', 'Transaction No', 'Debit', 'Credit', 'Accumulated balance', 'Details', 'Beneficiary/Applicant', 'Account', 'Remitter Bank'],
  ['01/09/2026 08:00:00', '01/09/2026', 'FT001', '50,000', '', '950,000', 'CUSTOMER P1 QR STARBU CKS. DEN: CONG TY A', 'CONG TY A', '111122223333', 'BIDV'],
  ['02/09/2026 09:30:00', '02/09/2026', 'FT002', '', '2,000,000', '2,950,000', 'NGUYEN VAN BO chuyen tien', 'NGUYEN VAN BO', '444455556666', 'VCB'],
  ['03/09/2026 04:00:00', '03/09/2026', 'SMS.202609', '2,500', '', '2,947,500', 'DICH VU SMS GOI CO BAN'],
  ['03/09/2026 04:00:00', '03/09/2026', 'SMS.202609', '25,000', '', '2,922,500', 'DICH VU SMS GOI CO BAN'],
  ['Tổng phát sinh trong kỳ / Total', '', '', '77,500', '2,000,000'], ['Số dư cuối kỳ / Closing Balance: 2,922,500 VND'], ['Chứng từ này được xuất tự động từ hệ thống'],
];
export const bidv = () => [
  ['', 'NGÂN HÀNG TMCP ĐẦU TƯ VÀ PHÁT TRIỂN VIỆT NAM'], ['', 'SAO KÊ TÀI KHOẢN'], ['', 'Mẫu CT001/KH'], ['', 'Số tài khoản: 21510001234567'], ['', 'Loại tiền: VND'],
  ['', 'STT', 'Ngày giao dịch', 'Ngày hiệu lực', 'Mã giao dịch', 'Phát sinh nợ', 'Phát sinh có', 'Số dư', 'Số chứng từ', 'Mã GDV', 'Mã CN', 'Diễn giải', 'Tài khoản đổi ứng', 'Tên đối ứng', 'Ngân hàng đối ứng', 'Số tham chiếu'],
  ['', '(No)', '(Trans.Date)', '(EFD.Date)', '(Trans.Code)', '(Debit amount)', '(Credit amount)', '(Balance)', 'SEQ No.'],
  ['', 'Số dư đầu kỳ', '', '', '', '', '', 200000], ['', '(Opening balance)'],
  ['', 1, '27/07/2026 01:26:09', '27/07/2026', 'IIPD', 0, 19, 200019, 101, 'SYS', '215', 'Thanh toan lai thang 07/2026'],
  ['', 2, '31/07/2026 09:00:21', '31/07/2026', 'DD', 0, 350000, 550019, 102, 'A1', '215', 'LE THI BINH chuyen tien', '123123', 'LE THI BINH'],
  ['', 3, '31/07/2026 11:58:13', '31/07/2026', 'DW', 350000, 0, 200019, 103, 'A1', '215', 'MB-TKThe ZLP000_CONG TY VI', '99', 'VI DIEN TU'],
  ['', 'Cộng phát sinh', '', '', '', 350000, 350019], ['', 'Số dư cuối kỳ', '', '', '', '', '', 200019], ['', 'Giao dịch viên', '', '', '', '', 'Kiểm soát'],
];
const wide = (o) => { const r = []; for (const [c, v] of Object.entries(o)) r[+c] = v; return Array.from(r, (v) => v ?? ''); };
export const tcb = () => [
  wide({ 1: 'SAO KÊ TÀI KHOẢN/ ACCOUNT STATEMENT' }), wide({ 1: 'Số tài khoản/ Account no.', 11: '19012345678901' }), wide({ 1: 'Loại tiền/ Currency', 11: 'VND' }), wide({ 1: 'Từ ngày/ From', 11: '24/09/2026', 17: 'Đến ngày/ To', 21: '30/09/2026' }), [],
  wide({ 1: 'Ngày giao dịch (1)\nTransaction Date', 6: 'Đối tác\nRemitter', 11: 'NH Đối tác\nRemitter Bank', 17: 'Diễn giải\nDetails', 21: 'Số bút toán\nTransaction No', 31: 'Nợ TKTT\nDebit', 37: 'Có TKTT\nCredit', 42: 'Số dư (2)\nBalance' }),
  wide({ 1: 'Số dư đầu kỳ/ Opening balance', 42: '500,000' }),
  wide({ 1: '24/09/2026', 17: 'LE THI BINH Chuyen tien', 21: 'FT0001\\BNK', 37: '10,000', 42: '510,000' }), [],
  wide({ 1: '25/09/2026', 6: 'NGUYEN MINH AN', 17: 'Nguyen Minh An chuyen', 21: 'FT0002', 31: '500,000', 42: '10,000' }),
  wide({ 2: '17/10/2026 23:16:47', 10: 'Phiếu này được in từ dịch vụ ngân hàng điện tử', 46: '1', 47: '/2' }),
  wide({ 1: '26/09/2026', 17: 'Tra lai so du tren tai khoan - thang 09/2026', 37: '11', 42: '10,011' }),
  wide({ 1: 'Cộng doanh số/Total volume', 31: '500,000', 37: '10,011' }), wide({ 1: 'Số dư cuối kỳ/ Ending balance', 31: '10,011' }), [],
  wide({ 1: 'Sinh lời tự động' }), wide({ 1: '25/09/2026', 17: 'Dau tu', 31: '9,000,000' }), wide({ 1: '26/09/2026', 17: 'Rut', 37: '9,000,123' }),
];
export const momo = () => [
  ['STT', 'Thời gian', 'Mã giao dịch', 'Loại giao dịch', 'Tài khoản chuyển', 'Tên định danh\nTài khoản chuyển', 'Tài khoản nhận', 'Tên định danh\nTài khoản nhận', 'Số Tiền', 'Số Dư Sau giao dịch', 'Trạng Thái GD'],
  [1, '06/10/2026 08:00:00', 'M6', 'Tiền lời Túi Thần Tài', 'momo_root', '', '', '', 120, 500120, 'Thành công'],
  [2, '05/10/2026 20:00:00', 'M5', 'Nạp tiền vào Túi Thần Tài', 'momo_root', '', '', '', 500000, 500000, 'Thành công'],
  [3, '05/10/2026 20:00:00', 'M4', 'Nạp tiền vào Túi Thần Tài', '0912345678', '', '', '', -500000, 10000, 'Thành công'],
  [4, '03/10/2026 12:10:00', 'M3', 'Nhận từ NGUYEN VAN A', '0812345678', '', '', '', 200000, 510000, 'Thành công'],
  [5, '02/10/2026 12:05:00', 'M2', 'Thanh toán cho Cửa hàng B', '0912345678', '', '', '', -100000, 310000, 'Thất bại'],
  [6, '01/10/2026 07:30:00', 'M1', 'Thanh toán cho Quán cà phê C', '0912345678', '', '', '', -45000, 310000, 'Thành công'],
];
