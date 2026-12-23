// Chạy cùng một thao tác trên adapter cục bộ và adapter HTTP + server thật, rồi so kết quả và toàn bộ dữ liệu sau đó.
// Đồng hồ được giữ yên trong mỗi bước, nên created_at, updated_at, deleted_at cũng phải bằng nhau từng mili giây.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { httpApi } from '../public/js/api-http.js';
import { createLocalApi } from '../public/js/api-local.js';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { memStore } from './memstore.mjs';

export const START = Date.parse('2026-03-20T05:00:00.000Z');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const realFetch = globalThis.fetch;

/** Chỉ câu chữ của `message` và giá trị ngẫu nhiên của `uid` được phép khác nhau. */
const comparable = (value) => JSON.parse(JSON.stringify(value ?? null, (key, x) => {
  if (key === 'uid') { assert.match(x, UUID); return '*'; }
  return key === 'message' ? '*' : x;
}));

async function plain(v) {
  if (!(v instanceof Blob)) return v;
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await v.arrayBuffer());
  return text.startsWith('{') ? JSON.parse(text) : text;
}

/** Kết quả, hoặc lỗi gồm status, mã và các khoá fields theo đúng thứ tự. */
export async function outcome(fn) {
  try {
    return comparable(await plain(await fn()));
  } catch (e) {
    if (!e.code || typeof e.status !== 'number') throw e;
    return comparable({ status: e.status, code: e.code, fields: e.fields && Object.keys(e.fields), reason: e.reason, detail: e.detail });
  }
}

/** Mã uid không được đổi theo thời gian và không được trùng. */
function uidWatcher() {
  let seen = new Map();
  return {
    reset() { seen = new Map(); },
    check(state) {
      for (const table of ['wallets', 'categories', 'transactions', 'recurring']) {
        assert.equal(new Set(state[table].map((x) => x.uid)).size, state[table].length, `${table}: uid trùng`);
        for (const x of state[table]) {
          const key = `${table}/${x.id}`;
          assert.equal(x.uid, seen.get(key) ?? x.uid, `${key}: uid bị đổi`);
          seen.set(key, x.uid);
        }
      }
    },
  };
}

export async function startPair(t, { now = START } = {}) {
  mock.timers.enable({ apis: ['Date'], now });
  const db = openDb(':memory:');
  const server = createApp({ db });
  server.keepAliveTimeout = 120_000; // như test/helpers.js: máy bận thì fetch dùng lại đúng kết nối vừa bị đóng
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}/`;
  globalThis.fetch = (url, opts) => realFetch(new URL(url, base), opts);
  const store = memStore();
  const local = createLocalApi(store);
  await local.init();
  t.after(async () => {
    globalThis.fetch = realFetch;
    mock.timers.reset();
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
    db.close();
  });
  const watch = [uidWatcher(), uidWatcher()];
  const states = async () => [await plain(await local.backup()), await plain(await httpApi.backup())];

  const pair = {
    db, store, local, http: httpApi, states,
    tick: (ms) => mock.timers.tick(ms),
    async sameState(label) {
      const both = await states();
      both.forEach((s, i) => watch[i].check(s));
      assert.deepEqual(comparable(both[0]), comparable(both[1]), `${label}: dữ liệu sau thao tác`);
      return both[0];
    },
    /** `fn(api)` chạy trên cả hai; so kết quả, rồi so toàn bộ dữ liệu. Trả kết quả chung. */
    async same(label, fn) {
      mock.timers.tick(1000);
      const a = await outcome(() => fn(local));
      const b = await outcome(() => fn(httpApi));
      assert.deepEqual(a, b, `${label}: kết quả`);
      await pair.sameState(label);
      return a;
    },
    /** Như same, và phải là lỗi VALIDATION đúng các khoá này. Dữ liệu không được đổi. */
    async bad(label, fields, fn) { return pair.fails(label, { status: 400, code: 'VALIDATION', fields }, fn); },
    async missing(label, fn) { return pair.fails(label, { status: 404, code: 'NOT_FOUND', fields: null }, fn); },
    async clash(label, fn) { return pair.fails(label, { status: 409, code: 'CONFLICT', fields: null }, fn); },
    /** Lỗi phải có đúng lý do này, giống nhau ở hai bên. Trả `detail`. */
    async reason(label, want, fn) {
      const got = await pair.same(label, fn);
      assert.equal(got.reason, want, label);
      return got.detail;
    },
    async fails(label, want, fn) {
      const { exported_at: _, ...before } = await pair.sameState(label);
      const { reason, detail, ...got } = await pair.same(label, fn);
      if (want.status === 409) assert.ok(reason, `${label}: 409 phải có reason`);
      if (want.fields) got.fields.sort();
      assert.deepEqual(got, { ...want, fields: want.fields && [...want.fields].sort() }, label);
      const { exported_at: __, ...after } = (await states())[0];
      assert.deepEqual(after, before, `${label}: lỗi mà dữ liệu vẫn đổi`);
    },
    /** Thao tác thành công (mọi endpoint xoá trả null). */
    async ok(label, fn) {
      const got = await pair.same(label, fn);
      assert.ok(!(got?.code && got.status), `${label}: ${JSON.stringify(got)}`);
      return got;
    },
    /** Khôi phục cùng một nội dung cho cả hai bên; uid mới được phép thay uid cũ. */
    async restore(label, data) {
      const text = typeof data === 'string' ? data : JSON.stringify(data);
      for (const w of watch) w.reset();
      return pair.same(label, (a) => a.restore(text));
    },
  };
  await pair.sameState('sổ mới');
  return pair;
}
