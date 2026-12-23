// Điền địa chỉ thật của dự án vào mọi chỗ cần: hai README, trang ứng dụng, hai trang giới thiệu. Chạy lại được khi đổi địa chỉ.
//   npm run dat-link -- https://ten.github.io/so-chi-tieu/                          mã nguồn suy ra: https://github.com/ten/so-chi-tieu
//   npm run dat-link -- https://so.example.vn/ https://github.com/ten/so-chi-tieu   trang ở nơi khác thì ghi rõ địa chỉ mã nguồn
// Chỉ thay nội dung nằm giữa <!-- dat-link:… --> và <!-- /dat-link -->.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function links(app, repo) {
  const url = new URL(app);
  if (url.protocol !== 'https:' || url.search || url.hash) throw new Error('Địa chỉ phải bắt đầu bằng https:// và không có ? hay #.');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  const [owner, host] = [url.hostname.split('.')[0], url.hostname.split('.').slice(1).join('.')];
  repo ??= host === 'github.io' && url.pathname !== '/' ? `https://github.com/${owner}${url.pathname}` : null;
  if (!repo) throw new Error('Không suy ra được địa chỉ mã nguồn. Hãy ghi thêm nó làm tham số thứ hai.');
  const code = new URL(repo);
  if (code.protocol !== 'https:') throw new Error('Địa chỉ mã nguồn phải bắt đầu bằng https://');
  return { app: url.href, repo: code.href.replace(/\/$/, '') };
}
const safe = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const tags = (page, image) => ({ app }) => `<link rel="canonical" href="${safe(app)}${page}">\n<meta property="og:url" content="${safe(app)}${page}">\n<meta property="og:image" content="${safe(app)}anh/${image}">`;
/** Mỗi file có những ô nào, và nội dung của từng ô. */
export const SLOTS = {
  'README.md': { thu: ({ app }) => `**[Mở sổ ngay](${app})** · [Trang giới thiệu](${app}gioi-thieu.html)` },
  'README.en.md': { thu: ({ app }) => `**[Open your book](${app})** · [About page](${app}about.html)` },
  'public/index.html': { the: tags('', 'chia-se-vi.jpg') },
  'public/gioi-thieu.html': { the: tags('gioi-thieu.html', 'chia-se-vi.jpg'), nguon: ({ repo }) => `<a href="${safe(repo)}">Xem mã nguồn</a>` },
  'public/about.html': { the: tags('about.html', 'chia-se-en.jpg'), nguon: ({ repo }) => `<a href="${safe(repo)}">Source code</a>` },
};
export function fillSlots(text, slots, values) {
  for (const [name, make] of Object.entries(slots)) {
    const slot = new RegExp(`(([ \\t]*)<!-- dat-link:${name} -->\\n)[\\s\\S]*?([ \\t]*<!-- /dat-link -->)`);
    if (!slot.test(text)) throw new Error(`thiếu ô <!-- dat-link:${name} -->`);
    text = text.replace(slot, (_, open, pad, close) => `${open}${make(values).split('\n').map((l) => pad + l).join('\n')}\n${close}`);
  }
  return text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (!process.argv[2]) throw new Error('Cách dùng: npm run dat-link -- https://ten.github.io/so-chi-tieu/ [địa chỉ mã nguồn]');
    const values = links(process.argv[2], process.argv[3]);
    const root = new URL('../', import.meta.url);
    // Điền xong hết trong bộ nhớ rồi mới ghi, để một file thiếu ô không làm các file khác đổi dở dang.
    const done = Object.entries(SLOTS).map(([file, slots]) => {
      try { return [new URL(file, root), fillSlots(readFileSync(new URL(file, root), 'utf8').replaceAll('\r\n', '\n'), slots, values)]; } catch (e) { throw new Error(`${file}: ${e.message}`); }
    });
    for (const [url, text] of done) writeFileSync(url, text);
    execFileSync(process.execPath, [fileURLToPath(new URL('test-frontend/stamp-sw.mjs', root))], { stdio: 'inherit' });
    console.log(`Đã điền ${values.app} và ${values.repo}. Xem lại bằng "git diff" rồi commit.`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
