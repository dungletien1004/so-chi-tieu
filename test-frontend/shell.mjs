// Danh sách file của app shell và mã băm nội dung, dùng chung cho stamp-sw.mjs và test.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));

export function shell() {
  const files = readdirSync(PUBLIC, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.(html|css|js|svg|png|woff2|webmanifest)$/.test(f.name))
    .map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replace(/\/{2,}/g, '/').slice(PUBLIC.length))
    .filter((f) => f !== 'sw.js').sort();
  const hash = createHash('sha256');
  for (const f of files) {
    const body = readFileSync(PUBLIC + f);
    // Bỏ khác biệt CRLF/LF do git để mã băm giống nhau trên mọi máy.
    hash.update(f + '\0').update(/\.(png|woff2)$/.test(f) ? body : body.toString('utf8').replaceAll('\r\n', '\n'));
  }
  return { list: ['./', ...files.filter((f) => f !== 'index.html').map((f) => './' + f)], version: hash.digest('hex').slice(0, 12) };
}

export function stamp(source) {
  const { list, version } = shell();
  return source
    .replace(/const VERSION = '.*';/, `const VERSION = '${version}';`)
    .replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = [\n${list.map((f) => `  '${f}',`).join('\n')}\n];`);
}
