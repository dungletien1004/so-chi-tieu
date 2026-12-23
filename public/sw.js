// Service worker: phục vụ app shell từ cache để chạy offline.
// VERSION là mã băm nội dung các file trong SHELL. Sửa file xong thì chạy: node test-frontend/stamp-sw.mjs
const VERSION = '45aad0271d7a';
const SHELL = [
  './',
  './about.html',
  './css/app.css',
  './css/bank.css',
  './css/gioi-thieu.css',
  './fonts/baloo700.woff2',
  './gioi-thieu.html',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './icons/maskable-512.png',
  './icons/maskable.svg',
  './js/api-http.js',
  './js/api-local.js',
  './js/api.js',
  './js/backup.js',
  './js/bank/commit.js',
  './js/bank/learn.js',
  './js/bank/mapper.js',
  './js/bank/picker.js',
  './js/bank/reader.js',
  './js/bank/review.js',
  './js/bank/rows.js',
  './js/bank/texts.js',
  './js/bank/worker.js',
  './js/booklock.js',
  './js/bulk.js',
  './js/cache.js',
  './js/charts-scale.js',
  './js/charts.js',
  './js/compare.js',
  './js/core.js',
  './js/dom.js',
  './js/early.js',
  './js/en-bank.js',
  './js/en.js',
  './js/errors.js',
  './js/feedback.js',
  './js/format.js',
  './js/guess.js',
  './js/history.js',
  './js/i18n.js',
  './js/idb.js',
  './js/insights.js',
  './js/look.js',
  './js/main.js',
  './js/memstore.js',
  './js/menu.js',
  './js/migrate.js',
  './js/nav.js',
  './js/notices.js',
  './js/persist.js',
  './js/prefs.js',
  './js/quick.js',
  './js/quickparse.js',
  './js/reasons.js',
  './js/recurform.js',
  './js/reorder.js',
  './js/sample.js',
  './js/samplebook.js',
  './js/schedule.js',
  './js/settings.js',
  './js/statement/csv.js',
  './js/statement/describe.js',
  './js/statement/detect.js',
  './js/statement/errors.js',
  './js/statement/header.js',
  './js/statement/html.js',
  './js/statement/index.js',
  './js/statement/message.js',
  './js/statement/progress.js',
  './js/statement/reconcile.js',
  './js/statement/table.js',
  './js/statement/text.js',
  './js/statement/values.js',
  './js/statement/xlsx.js',
  './js/statement/xml.js',
  './js/statement/zip.js',
  './js/store.js',
  './js/text.js',
  './js/txform.js',
  './js/ui.js',
  './js/views/budgets.js',
  './js/views/categories.js',
  './js/views/dashboard.js',
  './js/views/data.js',
  './js/views/more.js',
  './js/views/parts.js',
  './js/views/recurring.js',
  './js/views/rows.js',
  './js/views/settings.js',
  './js/views/statement.js',
  './js/views/transactions.js',
  './js/views/trash.js',
  './js/views/wallets.js',
  './js/views/welcome.js',
  './js/walletname.js',
  './js/walletpick.js',
  './manifest.webmanifest',
];
const CACHE = `sochitieu-${VERSION}`;
// Các trang tĩnh đứng riêng. Mọi lượt điều hướng khác đều mở ứng dụng.
const PAGES = ['gioi-thieu', 'about'];

self.addEventListener('install', (e) => {
  // cache: 'reload' để không lấy nhầm bản cũ từ HTTP cache.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('sochitieu-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skip-waiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  if (path === 'api' || path.startsWith('api/')) return; // dữ liệu không bao giờ qua cache
  // Ảnh của trang giới thiệu không nằm trong SHELL: tải từ mạng, giữ lại một bản cho lần mở sau khi mất mạng.
  if (path.startsWith('anh/')) { e.respondWith(picture(e.request)); return; }
  const page = path.replace(/\.html$/, ''); // có host bỏ đuôi .html
  const opening = e.request.mode === 'navigate';
  // Sổ chỉ nằm ở './' (mọi màn hình dùng hash). Trang lạ cùng địa chỉ thì lấy đúng trang đó từ mạng; mất mạng mới mở sổ thay.
  const key = !opening ? e.request : PAGES.includes(page) ? `./${page}.html` : page === '' || page === 'index' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return plain(hit);
    try { return await fetch(e.request); } catch (err) {
      const book = opening && await c.match('./');
      if (book) return plain(book);
      throw err;
    }
  }));
});

/** Host chuyển /about.html sang /about thì bản trong cache mang dấu "redirected", và trình duyệt từ chối dùng nó cho lượt điều hướng. */
const plain = (res) => (res.redirected ? new Response(res.body, { status: res.status, headers: res.headers }) : res);

async function picture(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}
