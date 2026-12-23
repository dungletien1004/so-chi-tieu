// Trang giới thiệu, README, manifest và phần định tuyến của service worker. Không cần Chrome.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { fillSlots, links, SLOTS } from '../tools/dat-link.mjs';
import { PUBLIC } from './shell.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), 'utf8').replaceAll('\r\n', '\n');
const PAGES = ['public/gioi-thieu.html', 'public/about.html'];
const DOCS = ['README.md', 'README.en.md', 'CONTRIBUTING.md'];

/** Chạy sw.js thật với cache và mạng giả, ở địa chỉ có đường dẫn con như GitHub Pages. */
function worker({ offline = false, redirected = false } = {}) {
  const BASE = 'https://ten.example/so/';
  const at = (key) => new URL(typeof key === 'string' ? key : key.url, BASE).href.split('?')[0];
  const store = new Map();
  const log = [];
  let onfetch;
  const sw = { offline, log };
  const cache = {
    match: async (key) => store.get(at(key)),
    put: async (key, res) => { store.set(at(key), res); },
  };
  vm.runInNewContext(readFileSync(PUBLIC + 'sw.js', 'utf8'), {
    URL, Request, Response, console,
    self: { registration: { scope: BASE }, addEventListener: (type, fn) => { if (type === 'fetch') onfetch = fn; } },
    caches: { open: async () => cache },
    fetch: async (req) => { log.push(at(req)); if (sw.offline) throw new TypeError('mất mạng'); return new Response(`mạng ${at(req).slice(BASE.length)}`); },
  });
  for (const path of ['./', './gioi-thieu.html', './about.html', './css/app.css']) {
    const res = new Response(`cache ${path}`);
    if (redirected) Object.defineProperty(res, 'redirected', { value: true });
    store.set(at(path), res);
  }
  return Object.assign(sw, {
    async get(path, mode = 'navigate', method = 'GET') {
      let answer = null;
      onfetch({ request: { url: BASE + path, mode, method }, respondWith: (p) => { answer = p; } });
      const res = await answer;
      return res && { text: await res.clone().text(), redirected: res.redirected };
    },
  });
}

test('service worker: trang giới thiệu mở đúng trang, mọi địa chỉ khác mở ứng dụng', async () => {
  const sw = worker({ offline: true });
  const cases = {
    'gioi-thieu.html': './gioi-thieu.html', 'gioi-thieu': './gioi-thieu.html', 'about.html?utm=1': './about.html', about: './about.html',
    '': './', 'index.html': './', '?moi=chi': './', 'about/': './', 'gioi-thieu.html/x': './', 'about.htmlx': './',
  };
  for (const [path, want] of Object.entries(cases)) assert.equal((await sw.get(path)).text, `cache ${want}`, path);
  assert.equal((await sw.get('css/app.css', 'no-cors')).text, 'cache ./css/app.css');
  assert.equal(await sw.get('api/health', 'cors'), null);
  assert.equal(await sw.get('about.html', 'navigate', 'POST'), null);
  // Trang lạ được hỏi mạng trước; sổ và hai trang giới thiệu thì không cần mạng.
  assert.deepEqual(sw.log.map((x) => x.split('/so/')[1]), ['about/', 'gioi-thieu.html/x', 'about.htmlx']);
  sw.offline = false;
  assert.equal((await sw.get('trang-khac.html')).text, 'mạng trang-khac.html');
});

test('service worker: bản cache bị host chuyển hướng vẫn dùng được khi điều hướng', async () => {
  const sw = worker({ redirected: true });
  assert.deepEqual(await sw.get('about.html'), { text: 'cache ./about.html', redirected: false });
});

test('service worker: ảnh giới thiệu lấy từ mạng, mất mạng thì dùng bản đã giữ', async () => {
  const sw = worker();
  for (const offline of [false, true]) {
    sw.offline = offline;
    assert.equal((await sw.get('anh/a.webp', 'no-cors')).text, 'mạng anh/a.webp');
  }
  await assert.rejects(sw.get('anh/chua-tai.webp', 'no-cors'), /mất mạng/);
});

test('trang giới thiệu: chỉ dùng tài nguyên cùng nơi, URL tương đối, file có thật', () => {
  for (const file of PAGES) {
    const html = read(file).replace(/<!-- dat-link:[\s\S]*?<!-- \/dat-link -->/g, ''); // chỗ duy nhất được có địa chỉ đầy đủ
    assert.match(html, /http-equiv="Content-Security-Policy" content="default-src 'self';/);
    assert.doesNotMatch(html, /<style|\sstyle=|\son\w+=|<script(?! src=)/i, `${file}: CSP chặn mã và kiểu viết thẳng trong trang`);
    const urls = [...html.matchAll(/\s(?:href|src|srcset)="([^"]*)"/g)].map((m) => m[1]);
    assert.ok(urls.length > 15);
    for (const url of urls) {
      assert.match(url, /^\.\//, `${file}: ${url}`);
      assert.ok(existsSync(join(PUBLIC, url === './' ? 'index.html' : url)), `${file}: thiếu ${url}`);
    }
    assert.ok([...html.matchAll(/<img[^>]*>/g)].every(([tag]) => / alt="/.test(tag) && / width="\d+" height="\d+"/.test(tag)), `${file}: ảnh cần alt và kích thước`);
  }
  assert.equal(read(PAGES[0]).split('<section').length, read(PAGES[1]).split('<section').length, 'hai bản phải cùng số mục');
});

test('thẻ chia sẻ: trang ứng dụng và hai trang giới thiệu đều có tên, mô tả, ảnh thật và địa chỉ đầy đủ', () => {
  for (const file of ['public/index.html', ...PAGES]) {
    const html = read(file);
    const get = (name) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)">`).exec(html)?.[1];
    for (const name of ['og:title', 'og:description', 'og:type', 'og:url']) assert.ok(get(name), `${file}: thiếu ${name}`);
    assert.equal(get('twitter:card'), 'summary_large_image');
    const app = get('og:url').replace(/[^/]*$/, '');
    assert.match(app, /^https:\/\//);
    const jpg = readFileSync(join(PUBLIC, get('og:image').slice(app.length)));
    assert.ok(get('og:image').startsWith(app) && jpg.length < 300_000);
    // Kích thước ghi trong khung SOF của JPEG.
    let at = 2;
    while (![0xc0, 0xc1, 0xc2].includes(jpg[at + 1])) at += 2 + jpg.readUInt16BE(at + 2);
    assert.deepEqual([jpg.readUInt16BE(at + 7), jpg.readUInt16BE(at + 5)].map(String), [get('og:image:width'), get('og:image:height')], file);
  }
});

/** Mã neo GitHub sinh cho tiêu đề. */
const slug = (title) => title.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
test('README và CONTRIBUTING: mọi link tương đối và neo đều có thật', () => {
  const anchors = (file) => [...read(file).matchAll(/^#{1,6} (.+)$/gm)].map((m) => slug(m[1]));
  for (const file of DOCS) {
    const text = read(file).replace(/```[\s\S]*?```/g, '');
    const targets = [...text.matchAll(/\]\(([^)\s]+)\)/g), ...text.matchAll(/\s(?:src|href|srcset)="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(targets.length > 3, file);
    for (const target of targets) {
      if (/^(https?|mailto):/.test(target)) continue;
      const [path, anchor] = decodeURIComponent(target).split('#');
      const real = path ? join(dirname(file), path) : file;
      assert.ok(existsSync(join(ROOT, real)), `${file}: thiếu ${target}`);
      if (anchor) assert.ok(anchors(real).includes(anchor), `${file}: không có mục #${anchor}`);
    }
  }
});

/** Kích thước ảnh WebP nén mất dữ liệu (dạng Chrome xuất ra). */
function webpSize(path) {
  const b = readFileSync(path);
  const at = b.indexOf('VP8 ');
  assert.ok(b.toString('latin1', 8, 12) === 'WEBP' && at > 0, path);
  return `${b.readUInt16LE(at + 14) & 0x3fff}x${b.readUInt16LE(at + 16) & 0x3fff}`;
}
test('manifest: ảnh chụp có thật, đúng kích thước, gọn', () => {
  const { screenshots } = JSON.parse(readFileSync(PUBLIC + 'manifest.webmanifest', 'utf8'));
  assert.ok(['narrow', 'wide'].every((f) => screenshots.some((s) => s.form_factor === f)));
  for (const s of screenshots) {
    assert.equal(webpSize(PUBLIC + s.src), s.sizes, s.src);
    assert.ok(s.label && readFileSync(PUBLIC + s.src).length < 85_000, s.src);
  }
});

test('dat-link: điền được mọi chỗ, chạy lại thì chỉ đổi địa chỉ', () => {
  const a = links('https://ten.github.io/so-chi-tieu');
  assert.deepEqual(a, { app: 'https://ten.github.io/so-chi-tieu/', repo: 'https://github.com/ten/so-chi-tieu' });
  assert.deepEqual(links('https://so.example.vn', 'https://github.com/ten/so/'), { app: 'https://so.example.vn/', repo: 'https://github.com/ten/so' });
  for (const bad of ['http://ten.github.io/so/', 'https://so.example.vn/', 'https://ten.github.io/', 'https://ten.github.io/so/#/x', 'xyz']) assert.throws(() => links(bad), undefined, bad);
  const b = links('https://moi.github.io/so/');
  for (const [file, slots] of Object.entries(SLOTS)) {
    const once = fillSlots(read(file), slots, a);
    assert.ok(once.includes(a.app) || once.includes(a.repo), file);
    assert.equal(fillSlots(once, slots, b), fillSlots(read(file), slots, b), file);
    assert.ok(!fillSlots(once, slots, b).includes('ten.github.io'), file);
  }
});
