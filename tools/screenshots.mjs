// Chụp lại toàn bộ ảnh của README, trang giới thiệu và manifest từ ứng dụng thật. Cần Chrome, không cần gói nào.
//   npm run shots                        chụp hết
//   npm run shots -- --only=vi,lich      chỉ chụp vài màn hình (ảnh bìa và ảnh chia sẻ được ghép lại nếu có tong-quan)
//   npm run shots -- --public=<thư mục> --out=<thư mục>   chụp một bản public/ khác ra chỗ khác, để xem thử
// Chrome ở chỗ khác mặc định: đặt biến môi trường CHROME.
// Ngày, múi giờ và dữ liệu đều cố định nên chụp lại mà giao diện không đổi thì ảnh cũng không đổi (trên cùng một máy).
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { xlsx } from '../test-frontend/statement-files.mjs';
import { vcb } from '../test-frontend/statement-fixtures.mjs';

const args = Object.fromEntries(process.argv.splice(2).map((a) => a.replace(/^--/, '').split('='))); // chrome.mjs tự đọc argv[2] nên phải lấy ra trước
const { finish, sleep, startChrome, staticHost, work } = await import('../test-frontend/chrome.mjs');

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SOURCE = resolve(args.public ?? join(ROOT, 'public'));
const OUT = resolve(args.out ?? join(ROOT, 'docs/screenshots'));
const SITE = args.public || args.out ? join(OUT, 'anh') : join(ROOT, 'public/anh'); // ảnh đi cùng trang web
const only = args.only?.split(',');

const NOW = '2026-10-23T12:00:00+07:00';
const MAX_BYTES = 80_000;
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };

/* ---------- Danh sách ảnh: thêm một màn hình là thêm một dòng ----------
   route  màn hình cần mở. Chưa có trong ứng dụng thì bỏ qua kèm cảnh báo.
   dark   chụp thêm bản tối          desktop  chụp thêm bản máy tính
   clip   chỉ lấy vùng bao các phần tử này (trọn bề ngang)
   act    việc cần làm trước khi chụp      site  chép thêm vào public/anh/ cho trang giới thiệu và manifest
   empty  chụp trên sổ trống */
const SHOTS = [
  { name: 'tong-quan', route: 'tong-quan', dark: true, desktop: true, site: true },
  { name: 'nhap-nhanh', route: 'tong-quan', dark: true, site: true, clip: ['#quick-slot'], act: (page, lang) => type(page, '#quick', lang === 'vi' ? 'hôm qua cà phê 35k' : 'yesterday coffee 35k') },
  { name: 'lich', route: 'tong-quan', dark: true, site: true, clip: ['.say', '.card:has(.cal)'] },
  { name: 'ngan-sach', route: 'ngan-sach', dark: true, site: true },
  { name: 'han-muc', route: 'ngan-sach', dark: true, site: true, clip: ['.budget-list'] },
  { name: 'giao-dich', route: 'giao-dich' },
  { name: 'chao', route: 'welcome', empty: true },
  { name: 'vi', route: 'vi', site: true },
  { name: 'cac-vi', route: 'vi', dark: true, site: true, clip: ['.wallets'] },
  { name: 'dinh-ky', route: 'dinh-ky' },
  { name: 'lich-lap', route: 'dinh-ky', dark: true, site: true, clip: ['.rule-list'] },
  { name: 'thung-rac', route: 'thung-rac' },
  { name: 'nhap-sao-ke', route: 'nhap-sao-ke' },
  { name: 'xem-truoc-sao-ke', route: 'nhap-sao-ke', act: readSample },
  { name: 'doi-chieu', route: 'nhap-sao-ke', dark: true, site: true, clip: ['.bank-summary'], act: readSample },
];

/* ---------- Thao tác trong trang ---------- */
const type = (page, selector, text) => page.run((s, v) => {
  const input = document.querySelector(s);
  input.value = v;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}, selector, text);
async function press(page, text) {
  const found = await page.run((re) => { const b = [...document.querySelectorAll('#view button')].find((x) => new RegExp(re, 'u').test(x.textContent)); b?.click(); return !!b; }, text.source);
  if (!found) throw new Error(`không thấy nút ${text}`);
  await sleep(1000);
}
async function readSample(page) {
  // Phiên nhập sống qua việc đổi màn hình, nên lần chụp thứ hai có thể đã ở bảng xem trước.
  await pickFile(page, '#bank-file', 'sao-ke-mau.xlsx', xlsx([{ name: 'Vietcombank_Account_Statement', rows: vcb() }]));
  await press(page, /^\W*(Ngân hàng|Bank)/); // chọn ví rồi mới tới bảng xem trước
}
async function pickFile(page, selector, name, bytes) {
  const file = join(work, name);
  writeFileSync(file, bytes);
  const { root } = await page.call('DOM.getDocument');
  const { nodeId } = await page.call('DOM.querySelector', { nodeId: root.nodeId, selector });
  if (!nodeId) throw new Error(`không thấy ${selector}`);
  await page.call('DOM.setFileInputFiles', { nodeId, files: [file] });
  await sleep(1500); // chờ đọc file
}
/** Chờ chữ, ảnh và hiệu ứng xong hẳn. */
const settle = async (page) => {
  await page.wait('màn hình', () => !document.querySelector('#view')?.hasAttribute('aria-busy') && [...document.images].every((i) => i.complete));
  await page.run(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  });
};

/** WebP vừa dưới MAX_BYTES; ảnh chia sẻ dùng JPEG vì nhiều ứng dụng nhắn tin không đọc WebP. */
async function capture(page, { clip, format = 'webp' } = {}) {
  for (let quality = 88; ; quality -= 8) {
    const { data } = await page.call('Page.captureScreenshot', { format, quality, ...(clip && { clip: { ...clip, scale: 1 }, captureBeyondViewport: true }) });
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length <= MAX_BYTES || quality <= 40) return bytes;
  }
}

/* ---------- Dựng sổ ---------- */
const FREEZE = `{
  const now = ${Date.parse(NOW)}, Real = Date;
  globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  delete Navigator.prototype.serviceWorker;
}`;
const STILL = `addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '* { caret-color: transparent !important }'; document.head.append(s); });`;

async function newPage(open, lang, dark, url) {
  const page = await open('about:blank', { lang: lang === 'vi' ? 'vi-VN' : 'en-US', before: `if (location.protocol !== 'about:') { ${FREEZE} ${STILL} }` });
  await page.call('Page.setBypassCSP', { enabled: true });
  await page.call('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Ho_Chi_Minh' });
  await page.call('Emulation.setScrollbarsHidden', { hidden: true });
  await page.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
  await size(page, PHONE);
  await page.goto(url);
  return page;
}
async function size(page, view) {
  await page.call('Emulation.setDeviceMetricsOverride', view);
  await page.call('Emulation.setTouchEmulationEnabled', { enabled: view.mobile });
}
/** Chép sổ mẫu vào sổ thật để không có dải "Đây là sổ mẫu". */
async function fill(page) {
  await page.run(async () => {
    const { sampleBook } = await import('./js/samplebook.js');
    const { api } = await import('./js/api.js');
    await api.restore(JSON.stringify(sampleBook()));
    localStorage.setItem('sct-last-backup', new Date().toISOString()); // không hiện lời nhắc sao lưu
  });
}

const taken = new Map();
const missing = new Set();
let count = 0;
function save(name, bytes, site) {
  writeFileSync(join(OUT, name), bytes);
  if (site) copyFileSync(join(OUT, name), join(SITE, name));
  taken.set(name, bytes);
  count++;
  console.log(`${name}  ${Math.round(bytes.length / 1024)} KB`);
}

async function shoot(page, url, shot, lang, dark, view) {
  await size(page, shot.clip ? { ...view, height: 1600 } : view); // màn hình cao để thanh dưới không đè lên vùng cần lấy
  await page.goto('about:blank');
  await page.goto(`${url}#/${shot.route === 'welcome' ? 'tong-quan' : shot.route}`);
  await page.wait('ứng dụng', () => !!document.querySelector('#view h1'));
  await settle(page);
  if (await page.run(() => document.body.dataset.screen) !== shot.route) { missing.add(shot.name); return; }
  await shot.act?.(page, lang);
  await settle(page);
  const clip = shot.clip && await page.run((list) => {
    const boxes = list.map((s) => document.querySelector(s)?.getBoundingClientRect()).filter(Boolean);
    if (boxes.length < list.length) return null;
    const top = Math.min(...boxes.map((b) => b.top)) + scrollY - 12;
    return { x: 0, y: top, width: innerWidth, height: Math.max(...boxes.map((b) => b.bottom)) + scrollY + 12 - top };
  }, shot.clip);
  if (shot.clip && !clip) throw new Error(`không thấy đủ ${shot.clip.join(', ')}`);
  save(`${shot.name}-${lang}-${dark ? 'toi' : 'sang'}${view === DESKTOP ? '-may-tinh' : ''}.webp`, await capture(page, { clip }), shot.site);
}

/* ---------- Ảnh ghép ---------- */
const WORDS = {
  vi: { title: 'Ghi một dòng, biết tiền đi đâu.', sub: 'Sổ thu chi miễn phí. Không tài khoản, không quảng cáo, sổ nằm trong máy bạn.', app: 'Sổ Chi Tiêu' },
  en: { title: 'Write one line. See where it goes.', sub: 'A free book for your spending. No account, no ads, and it stays on your device.', app: 'Sổ Chi Tiêu' },
};
const src = (name) => `data:image/webp;base64,${taken.get(name).toString('base64')}`;
/** Dựng một trang bằng CSS và font của ứng dụng rồi chụp. */
async function compose(page, view, css, body, options) {
  await size(page, { mobile: false, ...view });
  await page.call('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await page.run((c, b) => {
    const style = document.createElement('style');
    style.textContent = `html, body { background: none; scrollbar-gutter: auto; } ${c}`;
    document.head.append(style);
    document.body.innerHTML = b;
    scrollTo(0, 0);
  }, css, body);
  await settle(page);
  return capture(page, options);
}
async function covers(open, url, lang) {
  let page = await newPage(open, lang, false, `${url}#/cai-dat`);
  await page.wait('ứng dụng', () => !!document.querySelector('#view h1'));
  save(`bia-${lang}.webp`, await compose(page, { width: 1200, height: 700, deviceScaleFactor: 1.5 }, `
    img { position: absolute; display: block; }
    .wide { left: 0; top: 0; width: 1060px; border-radius: 12px; border: 1px solid var(--line); }
    .tall { right: 0; bottom: 0; width: 290px; border-radius: 26px; border: 7px solid #231650; }`,
  `<img class="wide" src="${src(`tong-quan-${lang}-sang-may-tinh.webp`)}"><img class="tall" src="${src(`tong-quan-${lang}-toi.webp`)}">`));
  await page.close();

  page = await newPage(open, lang, false, `${url}#/cai-dat`);
  await page.wait('ứng dụng', () => !!document.querySelector('#view h1'));
  const w = WORDS[lang];
  const name = `chia-se-${lang}.jpg`;
  const bytes = await compose(page, { width: 1200, height: 630, deviceScaleFactor: 1 }, `
    body { background: var(--desk); }
    .paper { position: absolute; inset: 0 400px 0 0; border-width: 0 1px 0 0; border-radius: 0; padding: 72px 40px 0 96px; }
    .brand { padding: 0; font-size: 30px; line-height: 48px; }
    h1 { font-size: 66px; line-height: 72px; margin: 45px 0 27px; text-wrap: balance; }
    p { font-size: 27px; line-height: 48px; }
    img.phone { position: absolute; right: 52px; top: 56px; width: 296px; border-radius: 26px; border: 7px solid #231650; }`,
  `<div class="paper"><div class="brand"><img src="./icons/icon.svg" width="44" height="44">${w.app}</div><h1>${w.title}</h1><p>${w.sub}</p></div><img class="phone" src="${src(`tong-quan-${lang}-sang.webp`)}">`,
  { format: 'jpeg' });
  writeFileSync(join(SITE, name), bytes); // chỉ trang giới thiệu dùng
  count++;
  console.log(`anh/${name}  ${Math.round(bytes.length / 1024)} KB`);
  await page.close();
}

/* ---------- Chạy ---------- */
let failed = 0;
try {
  if (!existsSync(join(SOURCE, 'index.html'))) throw new Error(`Không thấy ứng dụng ở ${SOURCE}`);
  for (const dir of [OUT, SITE]) mkdirSync(dir, { recursive: true });
  const shots = SHOTS.filter((s) => !only || only.includes(s.name));
  if (!shots.length) throw new Error(`--only không khớp ảnh nào. Có: ${SHOTS.map((s) => s.name).join(', ')}`);
  const open = await startChrome();
  for (const lang of ['vi', 'en']) {
    for (const empty of [false, true]) {
      const list = shots.filter((s) => !!s.empty === empty);
      if (!list.length) continue;
      const { url } = await staticHost(SOURCE); // mỗi địa chỉ là một sổ riêng
      for (const dark of [false, true]) {
        const page = await newPage(open, lang, dark, url);
        // Chờ lần mở đầu dựng xong kho dữ liệu rồi mới chuyển trang, nếu không lần mở sau có thể kẹt.
        if (!dark) await page.wait('sổ mới', () => document.body.dataset.screen === 'welcome');
        if (!empty && !dark) await fill(page);
        for (const shot of list.filter((s) => !dark || s.dark)) {
          for (const view of shot.desktop ? [PHONE, DESKTOP] : [PHONE]) {
            // Một màn hình hỏng không được làm mất ảnh của các màn hình khác, nhưng lệnh phải báo lỗi khi kết thúc.
            try { await shoot(page, url, shot, lang, dark, view); } catch (e) { failed++; console.error(`HỎNG ${shot.name} (${lang}): ${e.message}`); }
          }
        }
        await page.close();
      }
      if (!empty && [`tong-quan-${lang}-sang.webp`, `tong-quan-${lang}-toi.webp`, `tong-quan-${lang}-sang-may-tinh.webp`].every((n) => taken.has(n))) await covers(open, url, lang);
    }
  }
} catch (e) { failed++; console.error(e); } finally { await finish(); }
for (const name of missing) console.warn(`CẢNH BÁO: bỏ qua "${name}" vì ứng dụng chưa có màn hình này.`);
console.log(`${count} ảnh, ${missing.size} màn hình bỏ qua, ${failed} lỗi.`);
process.exitCode = failed ? 1 : 0;
