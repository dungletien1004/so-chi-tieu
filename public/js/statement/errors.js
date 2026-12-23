/**
 * Lỗi có mã ổn định. Thư viện không chứa câu chữ giao diện: nơi gọi dịch theo `code` và `detail`.
 *
 * EMPTY_FILE            file 0 byte hoặc không có ô nào
 * TOO_LARGE             detail.what: file | unzipped | entries | rows | cells | sheets; detail.limit
 * PASSWORD_PROTECTED    XLSX đã mã hoá, hoặc ZIP đặt mật khẩu
 * LEGACY_XLS            .xls nhị phân (Excel 97-2003)
 * PDF                   file PDF
 * UNSUPPORTED_FORMAT    detail.kind: xlsb | ods | docx | zip | spreadsheetml | mhtml | image | text | unknown (text: chữ nhưng không thành bảng)
 * ZIP64                 ZIP64
 * NO_DEFLATE_RAW        trình duyệt không có DecompressionStream('deflate-raw')
 * NO_HTML_PARSER        môi trường không có DOMParser (ví dụ Web Worker)
 * CORRUPT_FILE          detail.why: mã ngắn để gỡ lỗi, không để hiện cho người dùng
 * INVALID_MAPPING       ánh xạ người dùng chọn không dùng được; detail.field
 * INTERNAL              lỗi lập trình, lỗi gốc nằm ở `cause`
 */
export class StatementError extends Error {
  constructor(code, detail = {}, cause) {
    super(code, cause ? { cause } : undefined);
    this.name = 'StatementError';
    this.code = code;
    this.detail = detail;
  }
}

export const LIMITS = Object.freeze({
  file: 30 * 1024 * 1024,
  unzipped: 160 * 1024 * 1024,
  entries: 1000,
  sheets: 50,
  rows: 400_000,
  cells: 12_000_000,
  amount: 1_000_000_000_000, // bằng MAX_AMOUNT của ứng dụng; chép lại để thư viện không kéo theo cài đặt giao diện
  columns: 256, // ô nằm xa hơn bị bỏ, kèm cảnh báo COLUMNS_TRUNCATED
});

export const corrupt = (why, cause) => new StatementError('CORRUPT_FILE', { why }, cause);
export const tooLarge = (what) => new StatementError('TOO_LARGE', { what, limit: LIMITS[what] });
