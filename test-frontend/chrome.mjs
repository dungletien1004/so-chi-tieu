// Điều khiển Chrome thật qua DevTools protocol và các máy chủ để test; dùng chung cho browser.mjs và perf.mjs.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '../server/static.js';

const CHROME = process.env.CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const NEW = join(ROOT, 'public');
export const work = mkdtempSync(join(process.argv[2] ? resolve(process.argv[2]) : tmpdir(), 'sct-browser-'));
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const cleanup = [];

export async function until(what, fn, ms = 240000) { // rộng tay: máy đang bận mà còn giảm tốc CPU thì nâng cấp 50.000 giao dịch mất hơn một phút
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Chờ quá lâu: ${what}`);
    await sleep(50);
  }
}

/* ---------- Máy chủ ---------- */
/** Host tĩnh không có /api; đổi `root` để giả lập việc đưa bản mới lên cùng địa chỉ. */
export async function staticHost(root) {
  const host = { root };
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path.startsWith('/api')) { res.writeHead(404).end(); return; }
    serveStatic(req, res, host.root, path).catch(() => { if (!res.headersSent) res.writeHead(404); res.end(); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  cleanup.push(() => { server.closeAllConnections(); server.close(); });
  host.url = `http://127.0.0.1:${server.address().port}/`;
  return host;
}
export async function appServer(name) {
  const port = 5200 + Math.floor(Math.random() * 700);
  const child = spawn(process.execPath, [join(ROOT, 'server/index.js')], { env: { ...process.env, PORT: String(port), DB_PATH: join(work, name) }, stdio: 'ignore' });
  cleanup.push(() => child.kill());
  const url = `http://127.0.0.1:${port}/`;
  await until('server', () => fetch(url + 'api/health').then((r) => r.ok, () => false));
  return url;
}

/* ---------- Chrome ---------- */
export async function startChrome() {
  const profile = join(work, 'profile');
  const child = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1200,900', 'about:blank'], { stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort');
  await until('Chrome', () => existsSync(portFile) && readFileSync(portFile, 'utf8').includes('/devtools'));
  const [port, path] = readFileSync(portFile, 'utf8').split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  const waiting = new Map();
  const listeners = new Map();
  let id = 0;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const { ok, bad } = waiting.get(m.id); waiting.delete(m.id); if (m.error) bad(new Error(m.error.message)); else ok(m.result); } else listeners.get(m.sessionId)?.(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { waiting.set(++id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  cleanup.push(async () => { await Promise.race([send('Browser.close').catch(() => {}), sleep(3000)]); if (child.exitCode === null) { child.kill(); await sleep(500); } });

  return async function openPage(url, { before, lang = 'vi-VN' } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const page = { errors: [], call };
    listeners.set(sessionId, (m) => {
      if (m.method === 'Runtime.exceptionThrown') page.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') page.errors.push(m.params.args.map((a) => a.description ?? a.value).join(' '));
    });
    for (const d of ['Runtime', 'Page', 'DOM']) await call(`${d}.enable`);
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'languages', { get: () => ['${lang}'] });` });
    if (before) page.sabotage = (await call('Page.addScriptToEvaluateOnNewDocument', { source: before })).identifier;
    /** Chạy hàm trong trang; tham số và kết quả đi qua JSON. */
    page.run = async (fn, ...args) => {
      const r = await call('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    page.wait = (what, fn, ...args) => until(what, () => page.run(fn, ...args).catch(() => false)).catch(async (e) => {
      const shown = await page.run(() => (document.getElementById('view') ?? document.body).innerText.slice(0, 300)).catch((x) => x.message);
      throw new Error(`${e.message}. Màn hình lúc đó: ${shown}`);
    });
    page.goto = async (to) => { await call('Page.navigate', { url: to }); await sleep(150); };
    page.click = async (selector, text) => {
      await page.wait(`nút ${selector} ${text ?? ''}`, (s, x) => [...document.querySelectorAll(s)].some((e) => !x || e.textContent.trim() === x), selector, text);
      await page.run((s, x) => [...document.querySelectorAll(s)].find((e) => !x || e.textContent.trim() === x).click(), selector, text);
    };
    page.text = () => page.run(() => document.body.innerText);
    page.close = () => send('Target.closeTarget', { targetId });
    await page.goto(url);
    return page;
  };
}

/** Màn hình đã dựng xong. Màn hình lỗi khi mở sổ cũng có h1 nên phải loại ra. */
export const ready = (page) => page.wait('ứng dụng', () => document.body.dataset.screen !== 'error' && !!document.querySelector('#view h1') && !document.querySelector('#view').hasAttribute('aria-busy'));

/** Thư mục public/ của một commit cũ. */
export function publicOf(commit) {
  const dir = join(work, commit);
  mkdirSync(dir);
  execFileSync('git', ['archive', '--format=tar', '-o', `${dir}.tar`, commit, 'public'], { cwd: ROOT });
  execFileSync('tar', ['-xf', `${commit}.tar`, '-C', commit], { cwd: work });
  return join(dir, 'public');
}

export async function finish() {
  for (const fn of cleanup.reverse()) await fn();
  await sleep(300);
  try { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { console.warn('Chưa xoá được thư mục tạm:', work, e.code); }
}
