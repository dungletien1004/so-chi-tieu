// Lời nhắc ở đầu Tổng quan. Mỗi lúc chỉ hiện nhiều nhất một lời nhắc.
import { api } from './api.js';
import { backupButtons, lastBackup, lastBackupText } from './backup.js';
import { h } from './dom.js';
import { shiftDate, today } from './format.js';
import { backupDue, isReturning } from './history.js';
import { t } from './i18n.js';
import { isInsideApp, isIosTab } from './persist.js';
import { focusQuick } from './quick.js';
import { readSetting, writeSetting } from './settings.js';
import { button, iconButton } from './ui.js';

const strip = (cls, body, actions, onclose, closeLabel = t('Đóng')) => {
  const el = h('section', { class: `notice ${cls}` }, h('div', { class: 'grow' }, body),
    actions && h('div', { class: 'actions start' }, actions), onclose && iconButton('close', closeLabel, () => { onclose(); el.remove(); }));
  return el;
};

/** Các bước đưa sổ lên Màn hình chính. Sổ đã có dữ liệu thì phải mang dữ liệu theo, vì bản cài có bộ nhớ riêng. */
export function iosSteps(hasData) {
  return h('ol', { class: 'steps' },
    isInsideApp() && h('li', {}, t('Bạn đang mở sổ bên trong một ứng dụng khác. Mở trang này bằng Safari trước.')),
    hasData && h('li', {}, t('Sao lưu sổ này, vì bản mở từ Màn hình chính có thể là một sổ trống riêng.')),
    h('li', {}, t('Bấm nút Chia sẻ (ô vuông có mũi tên lên). Nếu không thấy, bấm nút ba chấm trước.')),
    h('li', {}, t('Chọn “Thêm vào Màn hình chính” (có máy ghi “Thêm vào MH chính”).')),
    h('li', {}, t('Từ đó luôn mở sổ bằng biểu tượng trên Màn hình chính.')),
    hasData && h('li', {}, t('Nếu sổ mới trống, vào Sao lưu và dữ liệu rồi chọn file vừa sao lưu để khôi phục.')));
}
export const iosWarning = () => t('Safari có thể xoá dữ liệu của trang này nếu bạn không mở sổ trong 7 ngày dùng Safari. Hãy thêm sổ vào Màn hình chính.');

let greeted = false;
export function notice(past) {
  if (isIosTab() && !readSetting('ios-tip-closed')) {
    return strip('warn', [h('h2', {}, t('Đưa sổ lên Màn hình chính để khỏi mất dữ liệu')), h('p', {}, iosWarning()),
      h('details', {}, h('summary', {}, t('Xem cách làm')), iosSteps(past.length > 0), past.length > 0 && h('div', { class: 'actions start' }, backupButtons()))],
    null, () => writeSetting('ios-tip-closed', today()));
  }
  if (!greeted && isReturning(past, Date.now())) {
    return strip('', h('p', {}, h('b', {}, t('Chào bạn quay lại.')), ' ', t('Cứ ghi tiếp từ hôm nay.')),
      [button(t('Ghi khoản hôm nay'), focusQuick), h('a', { class: 'btn quiet', href: '#/nhap-sao-ke' }, t('Nhập từ sao kê ngân hàng'))], () => { greeted = true; });
  }
  const later = readSetting('backup-later');
  if (api.mode === 'local' && !(later && later > today()) && backupDue(past, lastBackup(), Date.now())) {
    const hide = () => { writeSetting('backup-later', shiftDate(today(), 7)); el.remove(); };
    const el = strip('', h('p', {}, h('b', {}, t('Sổ đã có thêm nhiều khoản mới.')), ' ', lastBackupText()),
      [backupButtons({ ondone: () => el.remove() }), button(t('Để sau'), hide, 'quiet')]);
    return el;
  }
  return null;
}
