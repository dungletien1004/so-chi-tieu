import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, it } from 'node:test';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';

let dir;
let db;
let server;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'sochitieu-'));
  const pub = join(dir, 'public');
  mkdirSync(join(pub, 'js'), { recursive: true });
  mkdirSync(join(dir, 'public-secret'));
  writeFileSync(join(dir, 'secret.txt'), 'SECRET');
  writeFileSync(join(dir, 'public-secret', 'a.txt'), 'SECRET');
  writeFileSync(join(pub, 'index.html'), '<h1>Chào</h1>');
  writeFileSync(join(pub, '.env'), 'SECRET');
  writeFileSync(join(pub, 'js', 'app.js'), 'let a;');
  writeFileSync(join(pub, 'js', 'có dấu.css'), 'a{}');
  writeFileSync(join(pub, 'manifest.webmanifest'), '{}');
  // junction không cần quyền quản trị trên Windows
  symlinkSync(join(dir, 'public-secret'), join(pub, 'link'), 'junction');
  db = openDb(':memory:');
  server = createApp({ db, publicDir: pub });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
});

after(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

// Dùng http.request vì fetch tự chuẩn hoá "../" trước khi gửi.
const raw = (path, { method = 'GET', headers } = {}) => new Promise((done, fail) => {
  const req = request({ host: '127.0.0.1', port: server.address().port, path, method, headers }, async (res) => {
    let body = '';
    for await (const chunk of res.setEncoding('utf8')) body += chunk;
    done({ status: res.statusCode, headers: res.headers, body });
  });
  req.on('error', fail).end();
});

it('phục vụ file với đúng Content-Type', async () => {
  for (const [path, type, body] of [
    ['/', 'text/html; charset=utf-8', '<h1>Chào</h1>'],
    ['/index.html?v=1', 'text/html; charset=utf-8', '<h1>Chào</h1>'],
    ['/js/app.js', 'text/javascript; charset=utf-8', 'let a;'],
    [`/js/${encodeURIComponent('có dấu.css')}`, 'text/css; charset=utf-8', 'a{}'],
    ['/manifest.webmanifest', 'application/manifest+json; charset=utf-8', '{}'],
  ]) {
    const res = await raw(path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers['content-type'], type);
    assert.equal(res.body, body);
  }
  const head = await raw('/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
});

it('không tìm thấy, thư mục, phương thức sai', async () => {
  assert.equal((await raw('/nope.js')).status, 404);
  assert.equal((await raw('/js')).status, 404);
  assert.equal((await raw('/%zz')).status, 404);
  assert.equal((await raw('/', { method: 'POST' })).status, 405);
});

it('chặn path traversal', async () => {
  for (const path of [
    '/../secret.txt', '/js/../../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/..%5csecret.txt',
    '/..\\secret.txt', '/js/..%2f..%2fsecret.txt', '/../public-secret/a.txt', '//../secret.txt', '/%252e%252e/secret.txt',
    '/link/a.txt', '/.env', '/index.html::$DATA', '/index.html%00.js', '/C:/Windows/win.ini', '/nul',
    `/${encodeURIComponent(join(dir, 'secret.txt'))}`, '/js/../.env',
  ]) {
    const res = await raw(path);
    assert.equal(res.status, 404, path);
    assert.doesNotMatch(res.body, /SECRET/, path);
  }
});

it('chặn Host lạ (DNS rebinding)', async () => {
  for (const path of ['/', '/api/backup']) {
    assert.equal((await raw(path, { headers: { Host: 'evil.example' } })).status, 403);
  }
  assert.equal((await raw('/api/health', { headers: { Host: 'localhost:5173' } })).status, 200);
});
