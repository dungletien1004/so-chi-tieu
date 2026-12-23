// Dữ liệu mẫu: chỉ có ở chế độ trình duyệt (api.addSample).
import { api } from './api.js';
import { h } from './dom.js';
import { t } from './i18n.js';
import { changed } from './store.js';
import { busy, button, confirmDialog, toast } from './ui.js';

export const sampleButton = () => {
  if (!api.addSample) return null;
  const b = button(t('Tạo dữ liệu mẫu'), async () => {
    try {
      await busy(b, t('Đang tạo…'), api.addSample);
      toast(t('Đã tạo dữ liệu mẫu.'));
      changed();
    } catch (e) { toast(e.message, 'bad'); }
  });
  return b;
};

export async function sampleBanner() {
  if (!(await api.hasSample?.())) return null;
  return h('div', { class: 'banner' }, h('p', {}, t('Bạn đang xem dữ liệu mẫu.')),
    button(t('Xoá dữ liệu mẫu'), async () => {
      const done = await confirmDialog({
        title: t('Xoá dữ liệu mẫu?'),
        message: h('p', {}, t('Các khoản và hạn mức mẫu sẽ bị xoá. Những gì bạn tự ghi hoặc đã sửa được giữ lại.')),
        confirmLabel: t('Xoá dữ liệu mẫu'),
        action: api.removeSample,
      });
      if (done) { toast(t('Đã xoá dữ liệu mẫu.')); changed(); }
    }));
}
