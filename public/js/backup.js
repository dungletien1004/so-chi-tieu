// Sao lưu: tạo file, chia sẻ hoặc tải xuống, nhớ lần gần nhất, đọc trước nội dung file khôi phục.
import { api } from './api.js';
import { looksLikeBackup } from './core.js';
import { iso, isDate, today } from './format.js';
import { t } from './i18n.js';
import { readSetting, writeSetting } from './settings.js';
import { busy, button, download, errorText, toast } from './ui.js';

const STALE_DAYS = 30;
// Hai chế độ là hai sổ khác nhau, sao lưu sổ này không có nghĩa là sổ kia đã được sao lưu.
const lastKey = () => (api.mode === 'local' ? 'last-backup' : 'last-backup-server');
export const lastBackup = () => readSetting(lastKey()) || null;
export const setLastBackup = (stamp) => writeSetting(lastKey(), stamp || '');

export function lastBackupText() {
  const last = lastBackup();
  if (!last) return t('Bạn chưa sao lưu lần nào trên thiết bị này.');
  const day = isDate(last) ? last : iso(new Date(last)); // bản cũ chỉ lưu ngày
  const n = Math.max(0, Math.round((Date.parse(today()) - Date.parse(day)) / 864e5));
  const text = n ? t('Sao lưu gần nhất: {n} ngày trước.', { n }) : t('Sao lưu gần nhất: hôm nay.');
  return n > STALE_DAYS ? `${text} ${t('Đã hơn một tháng, nên sao lưu lại.')}` : text;
}

/* ---------- Tạo file ---------- */
/** Chromium từ chối chia sẻ file .json, chỉ nhận một số đuôi như .txt; nội dung vẫn là JSON và khôi phục được như thường. */
function shareFile(parts) {
  const chromium = 'userAgentData' in navigator || /Android/.test(navigator.userAgent);
  return new File(parts, `sochitieu-${today()}.${chromium ? 'txt' : 'json'}`, { type: chromium ? 'text/plain' : 'application/json' });
}
const canShare = () => {
  try { return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [shareFile(['{}'])] }); } catch { return false; }
};

/** Trả về true nếu file đã được giao cho người dùng. */
async function backup(btn, share, ondone) {
  try {
    const blob = await busy(btn, t('Đang chuẩn bị…'), api.backup);
    if (!blob) return;
    let shared = false;
    if (share) {
      try {
        await navigator.share({ files: [shareFile([blob])] });
        shared = true;
      } catch (e) {
        if (e.name === 'AbortError') return; // người dùng đóng bảng chia sẻ: chưa có bản sao lưu nào
        console.warn('Không chia sẻ được file, chuyển sang tải xuống:', e);
      }
    }
    if (!shared) download(blob, `sochitieu-${today()}.json`);
    setLastBackup(new Date().toISOString());
    toast(shared ? t('Đã sao lưu.') : t('Đã tạo file sao lưu. Cất ở nơi khác ngoài máy này, ví dụ Google Drive.'));
    for (const el of document.querySelectorAll('.backup-note')) el.textContent = lastBackupText();
    ondone?.();
  } catch (e) { toast(errorText(e), 'bad'); }
}

/** Nút sao lưu; máy chia sẻ được file thì có thêm nút tải xuống bên cạnh. */
export function backupButtons({ cls = '', ondone } = {}) {
  const share = canShare();
  const main = button(share ? t('Sao lưu') : t('Tải file sao lưu'), () => backup(main, share, ondone), cls);
  if (!share) return [main];
  const save = button(t('Tải về máy'), () => backup(save, false, ondone), 'quiet');
  return [main, save];
}

/* ---------- Đọc trước file khôi phục ---------- */
/** Đọc được bản 1 và 2. null nếu không phải file sao lưu; `made`, `from`, `to` có thể là null. `transactions` không tính thùng rác và khoản chờ. */
export function describeBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!looksLikeBackup(data)) return null;
  const live = data.transactions.filter((x) => !x?.deleted_at && !x?.pending);
  const dates = live.map((x) => x?.date).filter(isDate).sort();
  const made = new Date(data.exported_at);
  return {
    made: Number.isNaN(made.getTime()) ? null : made,
    transactions: live.length, categories: data.categories.length, budgets: data.budgets.length,
    wallets: data.wallets?.length ?? 1, recurring: data.recurring?.length ?? 0,
    trash: data.transactions.filter((x) => x?.deleted_at).length,
    from: dates[0] ?? null, to: dates.at(-1) ?? null,
  };
}
