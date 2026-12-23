// Câu chữ cho mọi mã của thư viện đọc sao kê (docs/STATEMENT.md mục 7). Thư viện chỉ trả mã.
import { dateText, money, num } from '../format.js';
import { t } from '../i18n.js';

const NAMES = { vietcombank: 'Vietcombank', techcombank: 'Techcombank', mb: 'MB', bidv: 'BIDV', vietinbank: 'VietinBank', agribank: 'Agribank', tpbank: 'TPBank', vpbank: 'VPBank', sacombank: 'Sacombank', momo: 'MoMo', acb: 'ACB', zalopay: 'ZaloPay' };
export const bankName = (code) => NAMES[code] ?? '';

/* ---------- Lỗi: tên, giải thích, các bước khắc phục ---------- */
const resave = () => [t('Mở file bằng Excel.'), t('Chọn Tệp, Lưu dưới dạng, rồi chọn kiểu “Sổ làm việc Excel (.xlsx)”.'), t('Quay lại đây và chọn bản vừa lưu.')];
const sheetsNote = () => t('Không có Excel thì dùng LibreOffice. Google Trang tính cũng làm được, nhưng khi đó file sẽ được tải lên Google.');
const again = () => [t('Vào ứng dụng hoặc trang web của ngân hàng và tải lại sao kê.'), t('Đợi tải xong hẳn rồi chọn file đó, không mở và lưu lại bằng ứng dụng khác.')];
const UNSUPPORTED = {
  zip: () => ({ title: t('Đây là file nén'), text: t('Đây là file nén. Hãy giải nén rồi chọn file sao kê bên trong.') }),
  text: () => ({ title: t('File này không phải bảng sao kê'), text: t('File này chỉ có chữ, không có bảng giao dịch. Hãy tải sao kê dạng Excel hoặc CSV từ ngân hàng.'), steps: again(),
    note: t('Nếu đây là tin nhắn biến động số dư, hãy chép nội dung rồi dán vào ô dán tin nhắn.') }),
  image: () => ({ title: t('Đây là ảnh'), text: t('Ứng dụng không đọc được chữ trong ảnh. Hãy tải sao kê dạng Excel hoặc CSV, hoặc dán tin nhắn biến động số dư.') }),
};
const ERRORS = {
  EMPTY_FILE: () => ({ title: t('File trống'), text: t('File không có dữ liệu. Hãy tải lại sao kê từ ngân hàng.'), steps: again() }),
  TOO_LARGE: () => ({ title: t('File quá lớn'), text: t('File quá lớn để đọc trên máy này. Hãy tải sao kê theo kỳ ngắn hơn.'), steps: [t('Tải sao kê từng quý hoặc từng tháng.'), t('Nhập lần lượt từng file. Các kỳ có chồng nhau cũng không bị ghi trùng.')] }),
  PASSWORD_PROTECTED: () => ({ title: t('File có mật khẩu'), text: t('File có mật khẩu. Hãy mở bằng Excel, lưu một bản không có mật khẩu rồi chọn lại.'),
    steps: [t('Mở file bằng Excel và nhập mật khẩu ngân hàng đã báo cho bạn.'), t('Chọn Tệp, Thông tin, Bảo vệ sổ làm việc, Mã hoá bằng mật khẩu.'), t('Xoá trống ô mật khẩu, bấm OK rồi lưu file.'), t('Quay lại đây và chọn bản vừa lưu.')],
    note: t('Ứng dụng này không hỏi mật khẩu của file.') }),
  LEGACY_XLS: () => ({ title: t('Định dạng Excel cũ (.xls)'), text: t('Đây là định dạng Excel cũ (.xls). Hãy mở bằng Excel hoặc Google Trang tính, lưu thành .xlsx rồi chọn lại.'), steps: resave(), note: sheetsNote() }),
  PDF: () => ({ title: t('Đây là file PDF'), text: t('Chưa đọc được PDF. Hãy tải bản Excel hoặc CSV nếu ngân hàng có.'),
    steps: [t('Mở lại mục Sao kê trong ứng dụng hoặc trang web của ngân hàng.'), t('Ở chỗ chọn kiểu file, chọn Excel hoặc CSV thay cho PDF. Ứng dụng không có lựa chọn này thì thử trên trang web của ngân hàng.')],
    note: t('Nếu ngân hàng chỉ cho tải PDF, bạn có thể dán tin nhắn biến động số dư.') }),
  UNSUPPORTED_FORMAT: ({ kind }) => UNSUPPORTED[kind]?.() ?? { title: t('Chưa đọc được loại file này'), text: t('Chưa đọc được loại file này. Hãy dùng file .xlsx hoặc .csv.'), steps: resave(), note: sheetsNote() },
  ZIP64: () => ({ title: t('Kiểu nén lạ'), text: t('Chưa đọc được kiểu nén của file này. Hãy mở bằng Excel, lưu lại thành .xlsx rồi chọn lại.'), steps: resave(), note: sheetsNote() }),
  NO_DEFLATE_RAW: () => ({ title: t('Trình duyệt quá cũ'), text: t('Trình duyệt này quá cũ để đọc file Excel. Hãy cập nhật trình duyệt, hoặc dùng file CSV.'), steps: [t('Cập nhật trình duyệt lên bản mới nhất rồi thử lại.'), t('Hoặc tải sao kê dạng CSV từ ngân hàng.')] }),
  CORRUPT_FILE: () => ({ title: t('File bị hỏng'), text: t('File bị hỏng hoặc tải chưa xong. Hãy tải lại từ ngân hàng.'), steps: again() }),
  INVALID_MAPPING: () => ({ title: t('Cách ghép cột chưa đủ'), text: t('Cách chọn cột chưa đủ. Cần một cột ngày và một cột số tiền, hoặc các cột tiền ra/tiền vào.') }),
  INTERNAL: () => ({ title: t('Có lỗi khi đọc file'), text: t('Có lỗi khi đọc file. Chưa có gì được nhập.'), steps: [t('Thử lại một lần nữa.'), t('Nếu vẫn lỗi, thử sao kê của kỳ ngắn hơn hoặc dạng CSV.')] }),
};
export const errorInfo = (code, detail = {}) => (ERRORS[code] ?? ERRORS.INTERNAL)(detail ?? {});

/* ---------- Cảnh báo ---------- */
const count = (w) => ({ count: num(w.count), n: w.count });
const list = (values) => (values ?? []).map((x) => String(x || t('(trống)')).slice(0, 40)).join(', ');
const unverified = (w) => {
  if (w.reason === 'MIXED_WALLETS') return t('Số dư trong file MoMo lẫn giữa ví và Túi Thần Tài nên không tự kiểm tra được. Hãy xem kỹ trước khi nhập.');
  if (w.reason === 'BALANCE_GAPS') return t('{count} giao dịch không có số dư đi kèm nên chưa kiểm tra được. Hãy xem kỹ dòng đầu và dòng cuối.', count(w));
  return t('File không có đủ số dư để tự kiểm tra. Hãy xem kỹ vài dòng trước khi nhập.');
};
const WARNINGS = {
  BALANCE_MISMATCH: (w) => t('Dòng {row}: số dư tính được là {expected}, trong file là {actual}. Có thể thiếu giao dịch hoặc sai số tiền.', { row: w.row, expected: money(w.expected), actual: money(w.actual) }),
  CLOSING_MISMATCH: (w) => t('Kết quả không khớp số dư cuối kỳ {closing}. File có thể thiếu giao dịch.', { closing: money(w.closing) }),
  TOTALS_MISMATCH: () => t('Tổng tiền ra/vào không khớp dòng tổng trong file.'),
  NOT_VERIFIED: unverified,
  BALANCE_UNREADABLE: (w) => t('{count} dòng có số dư không đọc được.', count(w)),
  NO_TABLE_FOUND: () => t('Chưa tự nhận ra bảng giao dịch. Hãy chỉ giúp cột ngày và cột tiền.'),
  COLUMNS_INFERRED: () => t('Tên cột lạ nên cột tiền được suy từ số dư. Hãy kiểm tra tiền vào/ra.'),
  DEBIT_CREDIT_SWAPPED: () => t('Theo số dư, hai cột nợ và có trong file bị đảo nhãn. Đã đổi lại; hãy kiểm tra.'),
  SIGN_INVERTED: () => t('Theo số dư, dấu của số tiền bị đảo. Đã đổi lại; hãy kiểm tra.'),
  DIRECTION_FROM_BALANCE: (w) => t('File không ghi tiền vào hay ra. {count} giao dịch được xác định theo số dư.', count(w)),
  OTHER_TABLES: () => t('File còn bảng giao dịch khác (sheet khác hoặc tài khoản khác). Lần này chỉ đọc một bảng.'),
  NEGATIVE_IN_COLUMN: () => t('Có số âm trong cột tiền ra/vào, được hiểu là khoản hoàn lại.'),
  FEE_COLUMNS_IGNORED: (w) => t('{count} giao dịch có phí hoặc thuế ở cột riêng, chưa được cộng vào.', count(w)),
  ROWS_UNREADABLE: () => t('Có dòng không đọc được nên chưa được nhập. Xem danh sách bên dưới.'),
  ROWS_AFTER_END: (w) => t('{count} dòng nằm sau số dư cuối kỳ không được nhập (thường là phụ lục).', count(w)),
  NO_TRANSACTIONS: () => t('Không có giao dịch nào trong file này.'),
  STATUS_SKIPPED: (w) => t('Đã bỏ qua {count} giao dịch không thành công.', count(w)),
  STATUS_UNKNOWN: (w) => t('Đã bỏ qua giao dịch có trạng thái lạ: {values}.', { values: list(w.values) }),
  POSSIBLE_INTERNAL_PAIR: (w) => t('Dòng {row} có thể là tiền chuyển qua lại với Túi Thần Tài, bị ghi hai lần.', { row: w.row }),
  DATE_ORDER_SUSPECT: () => t('File có thể ghi tháng trước ngày. Hãy chọn đúng thứ tự ngày/tháng.'),
  MIXED_DATE_TYPES: () => t('Cột ngày có hai kiểu dữ liệu. Excel có thể đã đảo ngày và tháng; nên dùng file gốc từ ngân hàng.'),
  EXCEL_DATES_SUSPECT: () => t('Có vẻ Excel đã đảo ngày và tháng trong file này. Hãy dùng file gốc tải từ ngân hàng.'),
  OUTSIDE_PERIOD: (w) => t('{count} giao dịch có ngày nằm ngoài kỳ sao kê ({from} – {to}). Hãy kiểm tra ngày.', { ...count(w), from: dateText(w.from), to: dateText(w.to) }),
  AMOUNTS_TINY: () => t('Mọi số tiền đều dưới 1.000 đồng. Có thể Excel đã làm mất ba số 0; hãy dùng file gốc tải từ ngân hàng.'),
  DATE_SERIAL_GUESSED: () => t('Ngày trong file là dạng số và đã được quy đổi. Hãy kiểm tra lại ngày.'),
  FUTURE_DATES: (w) => t('{count} giao dịch có ngày ở tương lai. Hãy kiểm tra thứ tự ngày/tháng.', count(w)),
  MIXED_SEPARATORS: () => t('File dùng cả dấu chấm và dấu phẩy để ngăn hàng nghìn. Hãy kiểm tra số tiền.'),
  FOREIGN_CURRENCY: (w) => (w.currency && w.currency !== 'OTHER' ? t('Sao kê này có vẻ không phải tiền đồng ({currency}). Sổ chỉ ghi được VND.', { currency: String(w.currency).slice(0, 8) }) : t('Sao kê này có vẻ không phải tiền đồng. Sổ chỉ ghi được VND.')),
  ENCODING_GUESSED: () => t('File dùng bảng mã cũ, chữ tiếng Việt có thể sai dấu.'),
  CSV_UNCLOSED_QUOTE: () => t('File CSV có thể bị cắt giữa chừng, có thể thiếu giao dịch.'),
  COLUMNS_TRUNCATED: (w) => t('File có quá nhiều cột; các cột sau cột {limit} không được đọc.', { limit: w.limit }),
};
export const warningText = (w) => WARNINGS[w.code]?.(w) ?? t('File có điểm lạ ({code}). Hãy xem kỹ trước khi nhập.', { code: w.code });

/** Hai trường hợp mà số tiền chắc chắn sai nếu nhập: khoá hẳn nút nhập. */
const LOCKS = ['FOREIGN_CURRENCY', 'AMOUNTS_TINY'];
export const lockOf = (warnings) => warnings.find((w) => LOCKS.includes(w.code)) ?? null;

/* ---------- Đối chiếu số dư ---------- */
/** { tone: 'ok' | 'check', text } nói đúng phần đã kiểm được, không hơn. */
export function verdict(b) {
  if (b.status === 'verified') {
    const text = { chain: t('Đã đối chiếu với số dư từng dòng trong file: khớp.'), totals: t('Đã đối chiếu với dòng tổng trong file: khớp.'), summary: t('Đã đối chiếu với số dư đầu kỳ và cuối kỳ trong file: khớp.') };
    return { tone: 'ok', text: text[b.method] ?? t('Đã đối chiếu, số liệu khớp.') };
  }
  if (b.status === 'partial') {
    return { tone: 'check', text: b.reason === 'BALANCE_GAPS' ? t('Đối chiếu được phần lớn với số dư trong file, còn vài dòng chưa kiểm được.')
      : t('{matched} trên {checked} dòng khớp với số dư trong file. Phần còn lại cần xem lại.', { matched: num(b.matched), checked: num(b.checked) }) };
  }
  if (b.status === 'mismatch') return { tone: 'check', text: t('Không khớp với số dư trong file. Hãy tìm chỗ sai trước khi nhập.') };
  const why = { NO_BALANCE_COLUMN: t('Không đối chiếu được vì file không có cột số dư.'), TOO_FEW_ROWS: t('Không đối chiếu được vì file có quá ít dòng.'), MIXED_WALLETS: t('Không đối chiếu được vì số dư trong file lẫn giữa ví và Túi Thần Tài.') };
  return { tone: 'check', text: why[b.reason] ?? t('Không đối chiếu được với số dư trong file.') };
}

/* ---------- Lý do bỏ dòng ---------- */
const plain = () => t('Không phải giao dịch');
const sums = () => t('Dòng số dư hoặc dòng tổng');
const REASONS = {
  BAD_AMOUNT: () => t('Không đọc được số tiền'), BAD_DATE: () => t('Ngày không hợp lệ'), NO_DATE: () => t('Thiếu ngày'), COLUMN_COUNT: () => t('Số ô không khớp tiêu đề'),
  BOTH_SIDES: () => t('Có cả tiền vào và tiền ra'), DIRECTION_UNKNOWN: () => t('Không rõ tiền vào hay ra'), FRACTIONAL_AMOUNT: () => t('Số tiền có phần lẻ dưới 1 đồng'), AMOUNT_TOO_LARGE: () => t('Số tiền quá lớn'),
  STATUS_NOT_SUCCESS: () => t('Giao dịch không thành công'), INTERNAL_MIRROR: () => t('Ghi lặp của lần nạp Túi Thần Tài'), AFTER_END: () => t('Nằm sau số dư cuối kỳ'), NO_AMOUNT: () => t('Không có số tiền'),
  OPENING: sums, CLOSING: sums, TOTAL: sums, HEADER_REPEAT: plain, NOT_A_TRANSACTION: plain,
};
const PROBLEMS = ['BAD_AMOUNT', 'BAD_DATE', 'NO_DATE', 'COLUMN_COUNT', 'BOTH_SIDES', 'DIRECTION_UNKNOWN', 'FRACTIONAL_AMOUNT', 'AMOUNT_TOO_LARGE'];
export const isProblem = (reason) => PROBLEMS.includes(reason);
export const reasonText = (reason) => (REASONS[reason] ?? plain)();

/* ---------- Tin nhắn không dùng được ---------- */
const MESSAGES = {
  EMPTY: () => t('Chưa có nội dung tin.'),
  OTP: () => t('Đây là tin chứa mã xác thực, không phải giao dịch. Đừng chia sẻ mã này.'),
  FAILED: () => t('Tin báo giao dịch không thành công.'),
  REQUEST: () => t('Tin này nhắc hoặc yêu cầu thanh toán, tiền chưa chuyển.'),
  FOREIGN_CURRENCY: () => t('Tin này không phải tiền đồng. Hãy đổi ra VND rồi nhập tay.'),
  PROMOTION: () => t('Tin này giống quảng cáo, không phải giao dịch.'),
  NO_AMOUNT: () => t('Không tìm thấy số tiền trong tin.'),
  NO_DIRECTION: () => t('Không rõ tiền vào hay tiền ra. Hãy nhập tay.'),
  BAD_AMOUNT: () => t('Không đọc chắc được số tiền. Hãy nhập tay.'),
};
export const messageReason = (reason) => (MESSAGES[reason] ?? MESSAGES.NO_AMOUNT)();
/** Mọi mã đã có câu chữ, để test đối chiếu với tài liệu. */
export const CODES = { errors: Object.keys(ERRORS), warnings: Object.keys(WARNINGS), reasons: Object.keys(REASONS), messages: Object.keys(MESSAGES) };
