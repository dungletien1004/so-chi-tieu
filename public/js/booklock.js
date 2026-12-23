// Khoá sổ cho các việc ghi dài hoặc thay cả sổ (nhập sao kê, hoàn tác lô, nhập CSV, khôi phục, xoá sạch), ở mọi tab cùng trình duyệt.
// Chạy chồng nhau thì lượt ghi sau của việc này rơi vào sổ mà việc kia vừa thay.
import { ApiError } from './errors.js';
import { t } from './i18n.js';

let held = false;
export async function holdBook(fn) {
  const run = async (lock) => {
    if (!lock || held) throw new ApiError(t('Sổ đang bận nhập, khôi phục hoặc xoá dữ liệu. Chờ việc đó xong rồi thử lại.'), { code: 'BUSY' });
    held = true;
    try { return await fn(); } finally { held = false; }
  };
  const locks = globalThis.navigator?.locks; // không có khi trang không nằm trên https: khi đó chỉ khoá trong tab này
  return locks ? locks.request('sochitieu-book', { ifAvailable: true }, run) : run(true);
}
