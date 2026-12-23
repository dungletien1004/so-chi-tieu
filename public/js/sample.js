// Người từng bấm "Tạo dữ liệu mẫu" ở bản cũ có khoản mẫu nằm trong sổ thật; dải này để họ xoá đi.
// Sổ mẫu mới (samplebook.js) là một sổ riêng, không cần dải này.
import { api } from './api.js';
import { h } from './dom.js';
import { t } from './i18n.js';
import { changed } from './store.js';
import { button, confirmDialog, toast } from './ui.js';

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
