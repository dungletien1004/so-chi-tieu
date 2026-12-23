import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const INDEX = fileURLToPath(new URL('../server/index.js', import.meta.url));
let dir;
before(() => { dir = mkdtempSync(join(tmpdir(), 'sochitieu-')); });
after(() => rmSync(dir, { recursive: true, force: true }));

/** Chạy server/index.js đến khi thoát. `inject`: mã chạy trong tiến trình đó, trước index.js. */
const run = (dbPath, { port = 0, inject } = {}) => new Promise((done) => {
  const args = ['--disable-warning=ExperimentalWarning'];
  if (inject) args.push('--import', `data:text/javascript,${encodeURIComponent(inject)}`);
  const child = spawn(process.execPath, [...args, INDEX], { env: { ...process.env, DB_PATH: dbPath, PORT: String(port) } });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  const timer = setTimeout(() => child.kill(), 30_000);
  child.on('exit', (code) => { clearTimeout(timer); done({ code, stdout, stderr }); });
});

it('file DB hỏng, bị khoá hoặc không mở được: báo dễ hiểu, không in stack trace, không đụng vào file', async () => {
  const bad = join(dir, 'hong.db');
  const content = 'không phải sqlite '.repeat(100);
  writeFileSync(bad, content);
  mkdirSync(join(dir, 'thumuc.db'));

  const lockedPath = join(dir, 'khoa.db');
  const holder = new DatabaseSync(lockedPath);
  holder.exec('CREATE TABLE x (a); BEGIN EXCLUSIVE');
  try {
    for (const [path, pattern] of [
      [bad, /đã hỏng/], [join(dir, 'thumuc.db'), /Không mở được/], [join(bad, 'con', 'a.db'), /Không mở được/], [lockedPath, /chương trình khác/],
    ]) {
      const { code, stderr } = await run(path);
      assert.equal(code, 1, path);
      assert.match(stderr, pattern);
      assert.ok(stderr.includes(path), stderr);
      assert.doesNotMatch(stderr, /\n\s+at /);
    }
  } finally {
    holder.close();
  }
  assert.equal(readFileSync(bad, 'utf8'), content);
});

it('cổng đang bận thì thoát với lời nhắn; thư mục dữ liệu được tạo khi chưa có', async () => {
  const other = createServer();
  await new Promise((done) => other.listen(0, '127.0.0.1', done));
  try {
    const { port } = other.address();
    const { code, stderr } = await run(join(dir, 'moi', 'nua', 'a.db'), { port });
    assert.equal(code, 1);
    assert.match(stderr, new RegExp(`Cổng ${port}`));
  } finally {
    other.close();
  }
});

it('tắt sạch khi nhận Ctrl+C, SIGTERM hoặc khi đóng cửa sổ dòng lệnh', async () => {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    // child.kill() trên Windows luôn giết cứng, nên phát tín hiệu từ bên trong tiến trình.
    const path = join(dir, `${signal}.db`);
    const { code, stdout } = await run(path, {
      inject: `const log = console.log;
        console.log = (s) => { log(s); if (s.startsWith('Dữ liệu')) { if (!process.emit('${signal}')) process.exit(9); } };`,
    });
    assert.equal(code, 0, signal);
    assert.match(stdout, /Sổ Chi Tiêu: http:\/\/127\.0\.0\.1:\d+/);
  }
});
