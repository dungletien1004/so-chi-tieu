// Câu chữ cho `reason` của lỗi (docs/API.md, "Lý do lỗi"). Cả hai chế độ dùng chung, nên lỗi của máy chủ cũng nói được tiếng Anh.
import { t } from './i18n.js';

const forWallet = (d) => d.entity === 'wallet';
const several = (d) => ({ n: d.count });
/** Lý do gắn với đúng một ô: câu này thay cho câu của ô đó. */
const FIELD = {
  TRANSACTIONS_MISSING: () => t('Có giao dịch không còn nữa. Tải lại trang rồi chọn lại.'),
  CATEGORY_TYPE_MISMATCH: () => t('Có giao dịch không cùng loại thu/chi với danh mục.'),
  SAME_WALLET: () => t('Có khoản chuyển tiền sẽ có ví đi trùng ví đến.'),
  INTO_NOT_FOUND: () => t('Chọn một danh mục khác cùng loại thu/chi.'),
  INTO_SAME: () => t('Chọn một danh mục khác cùng loại thu/chi.'),
  INTO_TYPE_MISMATCH: () => t('Chọn một danh mục khác cùng loại thu/chi.'),
  EXPENSE_ONLY: () => t('Chỉ đặt hạn mức được cho danh mục chi.'),
  CSV_EMPTY: () => t('File trống.'),
  CSV_BAD_HEADER: () => t('Dòng đầu của file phải có các cột: date,type,category,amount,note.'),
  BACKUP_VERSION: () => t('File này thuộc phiên bản chưa được hỗ trợ.'),
};
/** Lý do của cả yêu cầu: câu này là câu báo lỗi chính. */
const WHOLE = {
  NAME_TAKEN: (d) => (forWallet(d) ? t('Đã có ví “{name}”. Hãy đặt tên khác.', d) : t('Đã có danh mục “{name}”. Hãy đặt tên khác.', d)),
  HAS_TRANSACTIONS: (d) => (forWallet(d) ? t('Ví này còn {n} giao dịch nên chưa xoá được. Bạn có thể lưu trữ ví thay vì xoá.', several(d)) : t('Danh mục này còn {n} giao dịch nên chưa xoá được.', several(d))),
  HAS_RECURRING: (d) => (forWallet(d) ? t('Ví này đang được {n} khoản định kỳ dùng nên chưa xoá được.', several(d)) : t('Danh mục này đang được {n} khoản định kỳ dùng nên chưa xoá được.', several(d))),
  LAST_ACTIVE_WALLET: (d) => (d.action === 'archive' ? t('Không thể lưu trữ ví cuối cùng còn dùng.') : t('Chưa xoá được: phải còn ít nhất một ví đang dùng.')),
  NOT_PENDING: () => t('Khoản này không ở trạng thái chờ xác nhận.'),
  IMPORT_KEY_ALIVE: (d) => (d.count > 1 ? t('Không khôi phục được vì {n} khoản đang có bản khác trong sổ từ cùng dòng sao kê. Xoá các bản đó trước nếu muốn dùng bản này.', several(d))
    : t('Không khôi phục được vì sổ đang có một giao dịch khác từ cùng dòng sao kê. Xoá giao dịch đó trước nếu muốn dùng bản này.')),
  ITEMS_INVALID: (d) => t('Có {n} lỗi; chưa nhập giao dịch nào.', several(d)),
  BACKUP_INVALID: (d) => t('Bản sao lưu có {n} lỗi; dữ liệu hiện tại được giữ nguyên.', several(d)),
};

export const fieldText = (reason) => FIELD[reason]?.();
/** undefined khi chưa biết lý do này (máy chủ mới hơn giao diện). */
export const reasonText = (reason, detail) => WHOLE[reason]?.(detail ?? {});
