// Máy chủ thật trên DB trong bộ nhớ, dùng chung cho các file test API.
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export async function startApi(db = openDb(':memory:')) {
  const server = createApp({ db });
  // Máy đang bận thì khoảng nghỉ giữa hai lần gọi dễ vượt 5 giây mặc định, và fetch dùng lại đúng kết nối vừa bị đóng.
  server.keepAliveTimeout = 120_000;
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function call(method, path, body, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    const isJson = res.headers.get('content-type')?.startsWith('application/json');
    return { status: res.status, body: isJson ? JSON.parse(text) : text, headers: res.headers };
  }

  return {
    db,
    base,
    call,
    /** Gọi, kiểm tra status rồi trả body. */
    async ok(method, path, body, status = 200) {
      const res = await call(method, path, body);
      assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(res.body)}`);
      return res.body;
    },
    async stop() {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      db.close();
    },
  };
}

export async function expectError(promise, status, code, ...fields) {
  const { status: actual, body } = await promise;
  assert.equal(actual, status, JSON.stringify(body));
  assert.equal(body.error.code, code);
  assert.ok(body.error.message);
  if (code === 'VALIDATION') assert.deepEqual(Object.keys(body.error.fields).sort(), fields.sort());
  else assert.ok(!('fields' in body.error));
  if (code === 'CONFLICT') assert.match(body.error.reason, /^[A-Z_]+$/);
  return body.error;
}
