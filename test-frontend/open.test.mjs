// Mở sổ (idb.js) khi yêu cầu mở phải xếp hàng, bị chặn, im lặng hoặc nâng cấp lâu. IndexedDB và đồng hồ đều giả, nên thứ tự sự kiện do test quyết định.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { ApiError } from '../public/js/errors.js';
import { openStore } from '../public/js/idb.js';

const never = () => new Proxy({ indexNames: [], transaction: null }, { get: (o, k) => o[k] ?? (() => never()), set: () => true });
let requests;
let serial = 0;
let name;
beforeEach(() => {
  requests = [];
  name = `sổ ${++serial}`;
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  mock.method(console, 'error', () => {});
  globalThis.indexedDB = { open: () => { const req = {}; requests.push(req); return req; } };
});
afterEach(() => { mock.timers.reset(); mock.restoreAll(); delete globalThis.indexedDB; });

const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const seconds = async (n) => { for (let i = 0; i < n; i++) { mock.timers.tick(1000); await flush(); } };
/** Kết nối giả: dùng tới là báo đã mở được. */
const connection = (id) => ({ id, closed: false, close() { this.closed = true; }, transaction() { throw new ApiError(`mở được ${id}`); } });
/** Bắt đầu mở; `said()` là câu nhận được, hoặc null khi còn chờ. */
function start(onprogress) {
  let said = null;
  openStore(name, { onprogress }).tx('readonly', () => {}).catch((e) => { said = e.message; });
  return () => said;
}
const succeed = async (req, db) => { req.result = db; req.onsuccess(); await flush(); };
const upgrade = (req, from = 1) => { req.result = never(); req.transaction = never(); req.onupgradeneeded({ oldVersion: from }); };

test('báo "tab khác" rồi thử lại: yêu cầu cũ chạy nâng cấp thật lâu thì không báo lỗi oan, và kết quả của nó được dùng luôn', async () => {
  const first = start();
  requests[0].onblocked();
  await seconds(3);
  assert.equal(first(), null);
  await seconds(2);
  assert.match(first(), /đang mở ở một tab khác/);
  upgrade(requests[0]); // tab kia vừa đóng
  const again = start();
  await flush();
  await seconds(300);
  assert.equal(again(), null, 'đang nâng cấp thì không được coi là im lặng');
  const db = connection('cũ');
  await succeed(requests[0], db);
  assert.equal(again(), 'mở được cũ');
  const spare = connection('mới');
  await succeed(requests[1], spare);
  assert.deepEqual([db.closed, spare.closed], [false, true], 'kết nối thừa phải được nhả');
});

test('thử lại khi vẫn bị chặn thì vẫn nói đúng lý do', async () => {
  start();
  requests[0].onblocked();
  await seconds(5);
  const again = start();
  await seconds(5);
  assert.match(again(), /đang mở ở một tab khác/);
});

test('không ai trả lời: có hạn, và thử lại dùng được yêu cầu mới', async () => {
  const first = start();
  await seconds(7);
  assert.equal(first(), null);
  await seconds(2);
  assert.match(first(), /chưa mở được sổ/);
  const again = start();
  await flush();
  await succeed(requests[1], connection('mới'));
  assert.equal(again(), 'mở được mới');
});

test('luồng chính nghẽn 30 giây rồi mới xử lý sự kiện thì không tính là 30 giây im lặng', async () => {
  // Sau khi nghẽn, trình duyệt chỉ gọi một nhịp hẹn giờ rồi tới sự kiện đang chờ.
  const first = start();
  await seconds(2);
  mock.timers.tick(1000);
  await succeed(requests[0], connection('chậm'));
  assert.equal(first(), 'mở được chậm');
});

test('yêu cầu cũ nâng cấp hỏng thì chờ yêu cầu kế tiếp; hỏng nốt mới báo, kèm đường lấy dữ liệu', async () => {
  start();
  requests[0].onblocked();
  await seconds(5);
  upgrade(requests[0]);
  let error = null;
  openStore(name).tx('readonly', () => {}).catch((e) => { error = e; });
  await flush();
  requests[0].error = new Error('hỏng');
  requests[0].onerror();
  await flush();
  assert.equal(error, null);
  upgrade(requests[1]);
  requests[1].error = new Error('hỏng');
  requests[1].onerror();
  await flush();
  assert.match(error.message, /Chưa nâng cấp được sổ/);
  assert.equal(typeof error.rescue, 'function');
});

test('tab khác đang nâng cấp cùng sổ: chờ được lâu và thấy tiến độ; tab đó im hẳn thì có hạn', async (t) => {
  const seen = [];
  const waiting = start((...part) => seen.push(part));
  await flush();
  const other = new BroadcastChannel('sochitieu-open');
  t.after(() => other.close());
  const arrive = () => new Promise((ok) => setImmediate(() => setImmediate(ok))); // BroadcastChannel của Node giao tin ở nhịp sau
  for (let i = 0; i < 20; i++) { other.postMessage({ upgrading: name, part: i % 2 ? [i, 20] : undefined }); await arrive(); await seconds(1); }
  assert.equal(waiting(), null);
  assert.ok(seen.length >= 8, `${seen.length} lần báo tiến độ`);
  await seconds(10);
  assert.match(waiting(), /chưa mở được sổ/);
});
