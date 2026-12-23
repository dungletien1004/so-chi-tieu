// Điểm vào duy nhất tới dữ liệu. `api` là live binding, được gán khi khởi động.
import { httpApi, serverAlive } from './api-http.js';
import { createLocalApi } from './api-local.js';
import { openStore } from './idb.js';
import { readSetting, writeSetting } from './settings.js';

export let api = null;

/**
 * `onprogress(done, total)`: tiến độ nâng cấp sổ bản cũ.
 * Trả về false khi máy này từng dùng máy chủ mà giờ không gọi được. Không tự chuyển sang
 * bộ nhớ trình duyệt trong trường hợp đó, vì người dùng sẽ thấy sổ trống và tưởng mất dữ liệu.
 */
export async function connect({ forceLocal = false, onprogress } = {}) {
  if (!forceLocal && (await serverAlive())) {
    api = httpApi;
    writeSetting('mode', 'server');
    return true;
  }
  if (!forceLocal && readSetting('mode') === 'server') return false;
  const local = createLocalApi(openStore(undefined, { onprogress }));
  await local.init();
  api = local;
  writeSetting('mode', 'local');
  return true;
}

/* ---------- Sổ mẫu ---------- */
let own = null;
export const inSample = () => own !== null;
/** Tạm dùng `book` (sổ mẫu) thay cho sổ thật, tới khi takeBack(). */
export function lend(book) {
  own ??= api;
  api = book;
}
export function takeBack() {
  if (own) api = own;
  own = null;
}
