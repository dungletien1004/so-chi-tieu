// Kiểm trên Chrome thật: máy đã cài ứng dụng (service worker đang điều khiển) mở đúng trang giới thiệu, kể cả khi mất mạng.
// Không nằm trong `npm test` vì cần Chrome. Chạy: node test-frontend/intro-browser.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { serveStatic } from '../server/static.js';
import { finish, NEW, ready, startChrome } from './chrome.mjs';

/** Host tĩnh ở đường dẫn con; `strip` giả lập host chuyển /about.html sang /about. Đóng hẳn được, để mất mạng thật. */
async function host({ strip = false } = {}) {
  const requests = [];
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0].replace(/^\/so/, '');
    requests.push(path);
    if (strip && path.endsWith('.html')) { res.writeHead(308, { Location: `/so${path.slice(0, -5)}` }).end(); return; }
    serveStatic(req, res, NEW, strip && /^\/(about|gioi-thieu)$/.test(path) ? `${path}.html` : path);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const close = () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
  return { url: `http://127.0.0.1:${server.address().port}/so/`, requests, close };
}
const TITLES = { 'gioi-thieu.html': 'Ghi một dòng, biết tiền đi đâu.', 'about.html': 'Write one line. See where it goes.', about: 'Write one line. See where it goes.' };

let web;
try {
  const open = await startChrome();
  for (const strip of [false, true]) {
    web = await host({ strip });
    const page = await open(web.url);
    await ready(page);
    await page.wait('service worker', () => !!navigator.serviceWorker.controller);
    const visit = async (label) => {
      for (const [path, title] of Object.entries(TITLES)) {
        await page.goto(web.url + path);
        await page.wait(`${label}: ${path}`, (p) => location.pathname.endsWith(p) && document.readyState === 'complete' && !!document.querySelector('h1'), path);
        assert.equal(await page.run(() => document.querySelector('h1').textContent), title, `${label}: ${path}`);
        assert.ok(await page.run(() => getComputedStyle(document.querySelector('.cover-page')).backgroundImage.includes('gradient') && document.fonts.check("700 20px 'So Chi Tieu'")), 'có kiểu và font');
        assert.ok(await page.run(async () => { const i = document.querySelector('.phone'); await i.decode(); return i.naturalWidth > 0; }), `${label}: ảnh bìa`);
      }
    };
    await visit('có mạng');
    // Lời hứa trên trang: ghi một khoản thì không có yêu cầu nào mang nó đi.
    await page.goto(`${web.url}#/tong-quan`);
    await ready(page);
    web.requests.length = 0;
    await page.run(() => { const q = document.getElementById('first'); q.value = 'cà phê 35k'; q.dispatchEvent(new Event('input', { bubbles: true })); q.form.requestSubmit(); });
    await page.wait('khoản đã ghi', () => document.body.dataset.screen === 'tong-quan' && document.querySelector('.ledger')?.textContent.includes('35.000'));
    assert.deepEqual(web.requests, []);
    await web.close();
    await assert.rejects(fetch(web.url));
    await visit('mất mạng');
    await page.goto(web.url);
    await ready(page);
    assert.ok((await page.text()).includes('35.000'), 'mất mạng vẫn thấy khoản đã ghi');
    assert.deepEqual(page.errors, []);
    await page.close();
    console.log(`đạt: ${strip ? 'host bỏ đuôi .html' : 'host thường'}`);
  }
} catch (e) { console.error(e); process.exitCode = 1; await web?.close().catch(() => {}); } finally { await finish(); }
