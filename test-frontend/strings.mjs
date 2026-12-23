// Gom mọi chuỗi tiếng Việt cần dịch trong mã nguồn.
import { readdirSync, readFileSync } from 'node:fs';
import { PUBLIC } from './shell.mjs';
import * as core from '../public/js/core.js';

export function sourceStrings() {
  const found = new Set(['Tháng']);
  for (const f of readdirSync(PUBLIC + 'js', { recursive: true })) {
    if (!f.endsWith('.js') || f === 'en.js' || f === 'i18n.js') continue;
    const src = readFileSync(`${PUBLIC}js/${f}`, 'utf8');
    for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)+)'/g)) found.add(m[1]);
    // t(điều_kiện ? 'a' : 'b'), bảng câu dự phòng và nhãn truyền gián tiếp
    if (f === 'api-http.js') for (const m of src.matchAll(/'([^']*[À-ỹ][^']*)'/g)) found.add(m[1]);
    if (f === 'main.js') for (const m of src.matchAll(/\[\w+, '([^']+)'\]/g)) found.add(m[1]);
    if (f.endsWith('categories.js')) for (const m of src.matchAll(/\['#\w{6}', '([^']+)'\]/g)) found.add(m[1]);
    if (f === 'core.js') {
      for (const m of src.matchAll(/between\([^)]*\), '([^']+)'\)/g)) found.add(m[1]);
      for (const m of /const meals = \[(.*)\]/.exec(src)[1].matchAll(/'([^']+)'/g)) found.add(m[1]);
    }
  }
  for (const m of readFileSync(PUBLIC + 'index.html', 'utf8').matchAll(/data-t>([^<]+)</g)) found.add(m[1]);
  found.add('Chính');
  found.add('Sổ thu chi cá nhân: ghi nhanh, chạy offline, dữ liệu nằm trên máy của bạn.');
  for (const c of core.defaultCategories()) found.add(c.name);
  return [...found];
}
