// Giữ dữ liệu khỏi bị trình duyệt tự dọn (chế độ trình duyệt).
import { api } from './api.js';
import { readSetting, writeSetting } from './settings.js';

const DAY = 864e5;

/** true: đã được giữ; false: chưa; null: trình duyệt không cho biết. */
export const persisted = async () => (await navigator.storage?.persisted?.().catch(() => null)) ?? null;

export async function requestPersist() {
  writeSetting('persist-asked', new Date().toISOString());
  return (await navigator.storage?.persist?.().catch(() => false)) ?? false;
}

/** Gọi sau khi ghi giao dịch: lúc đó mới có gì để giữ. Firefox hỏi người dùng, nên mỗi tuần xin tối đa một lần. */
export async function askToPersist() {
  if (api.mode !== 'local' || !navigator.storage?.persist) return;
  const asked = Date.parse(readSetting('persist-asked') || '');
  if (Date.now() - asked < 7 * DAY || (await persisted())) return;
  await requestPersist();
}

/* ---------- Trình duyệt nào ---------- */
const ua = globalThis.navigator?.userAgent || '';
// Trình duyệt dựng trên Chromium cũng tự khai là Chrome, nên xét chúng trước.
const BROWSERS = [[/coc_coc/i, 'Cốc Cốc'], [/Edg(A|iOS)?\//, 'Edge'], [/OPR\//, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']];
export const browserName = () => BROWSERS.find(([re]) => re.test(ua))?.[1] || '';

/* ---------- iPhone, iPad ---------- */
// iPadOS tự khai là Macintosh; Mac thật không có màn hình cảm ứng.
export const isIos = () => /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
/** Đang chạy trong một tab trên iOS, nơi Safari có thể xoá dữ liệu sau 7 ngày không mở trang. */
export const isIosTab = () => api.mode === 'local' && isIos() && !installed();
/** Trình duyệt nằm trong Facebook, Zalo…: không có mục "Thêm vào Màn hình chính". */
export const isInsideApp = () => /FBA[NV]|Instagram|Zalo|Messenger| Line\//i.test(ua);
