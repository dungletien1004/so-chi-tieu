import assert from 'node:assert/strict';
import { beforeEach, afterEach, describe, it } from 'node:test';
import { createApp } from '../server/app.js';
import { addMonths, currentMonth } from '../server/dates.js';
import { openDb } from '../server/db.js';

let db;
let server;
let base;

async function start() {
  db = openDb(':memory:');
  server = createApp({ db });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
}

async function stop() {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  db.close();
}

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

async function expectError(promise, status, code, ...fields) {
  const { status: actual, body } = await promise;
  assert.equal(actual, status, JSON.stringify(body));
  assert.equal(body.error.code, code);
  assert.ok(body.error.message);
  if (code === 'VALIDATION') assert.deepEqual(Object.keys(body.error.fields).sort(), fields.sort());
  else assert.ok(!('fields' in body.error));
  return body.error;
}

const categoryId = (name, type = 'expense') =>
  db.prepare('SELECT id FROM categories WHERE name = ? AND type = ?').get(name, type).id;

const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

async function addTx(date, amount, { category = 'Ăn uống', type = 'expense', note = '' } = {}) {
  const res = await call('POST', '/api/transactions', {
    date, type, amount, category_id: categoryId(category, type), note,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

beforeEach(start);
afterEach(stop);

describe('chung', () => {
  it('health', async () => {
    const res = await call('GET', '/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, app: 'sochitieu' });
  });

  it('đường dẫn hoặc phương thức API lạ trả 404 JSON', async () => {
    for (const [method, path] of [
      ['GET', '/api'], ['GET', '/api/nope'], ['PATCH', '/api/categories'], ['DELETE', '/api/categories/abc'],
      ['GET', '/api/exportxcsv'], ['DELETE', '/api/transactions/99999999999999999999'],
    ]) await expectError(call(method, path), 404, 'NOT_FOUND');
  });

  it('body không phải JSON, không phải object, hoặc quá giới hạn', async () => {
    await expectError(call('POST', '/api/categories', '{oops'), 400, 'VALIDATION');
    for (const body of ['[]', 'null', '"x"']) {
      await expectError(call('POST', '/api/transactions', body), 400, 'VALIDATION');
    }
    await expectError(call('POST', '/api/categories', { name: 'x'.repeat(2 * 1024 * 1024) }), 413, 'VALIDATION');
    // Import và restore được phép lớn hơn: 3 MB không còn là 413.
    assert.notEqual((await call('POST', '/api/import', { csv: 'x'.repeat(3 * 1024 * 1024) })).status, 413);
    await expectError(call('POST', '/api/import', { csv: 'x'.repeat(32 * 1024 * 1024) }), 413, 'VALIDATION');
    // Dù lớn đến đâu client vẫn phải nhận được 413 chứ không bị ngắt kết nối.
    await expectError(call('POST', '/api/restore', 'x'.repeat(70 * 1024 * 1024)), 413, 'VALIDATION');
  });

  it('chặn ghi từ Origin lạ, cho phép Origin của chính ứng dụng', async () => {
    const body = { name: 'Thú cưng', type: 'expense', color: '#123456', icon: '🐱' };
    await expectError(call('POST', '/api/categories', body, { Origin: 'http://evil.example' }), 403, 'VALIDATION');
    const { port } = new URL(base);
    for (const origin of ['null', `https://127.0.0.1:${port}`, `http://localhost:${port}`, 'http://127.0.0.1:1', 'http://127.0.0.1']) {
      await expectError(call('POST', '/api/categories', body, { Origin: origin }), 403, 'VALIDATION');
      await expectError(call('DELETE', '/api/categories/1', undefined, { Origin: origin }), 403, 'VALIDATION');
    }
    assert.equal((await call('POST', '/api/categories', body, { Origin: base })).status, 201);
  });

  it('lỗi bất ngờ trả 500 INTERNAL, không lộ chi tiết', async (t) => {
    const log = t.mock.method(console, 'error', () => {});
    db.exec('DROP TABLE budgets');
    const error = await expectError(call('GET', '/api/budgets'), 500, 'INTERNAL');
    assert.doesNotMatch(error.message, /budgets|SQL/i);
    assert.equal(log.mock.callCount(), 1);
  });
});

describe('danh mục', () => {
  it('có đủ danh mục mặc định, sắp theo type rồi name', async () => {
    const { body } = await call('GET', '/api/categories');
    assert.deepEqual(body.map((c) => c.name), [
      'Ăn uống', 'Đi lại', 'Giải trí', 'Giáo dục', 'Hoá đơn', 'Khác', 'Mua sắm', 'Nhà ở', 'Sức khoẻ',
      'Đầu tư', 'Lương', 'Thu khác', 'Thưởng',
    ].sort((a, b) => {
      const income = ['Đầu tư', 'Lương', 'Thu khác', 'Thưởng'];
      return income.includes(a) - income.includes(b) || a.localeCompare(b, 'vi');
    }));
    assert.deepEqual(Object.keys(body[0]).sort(), ['color', 'icon', 'id', 'name', 'type']);
    assert.equal(body[0].name, 'Ăn uống');
  });

  it('tạo, sửa, xoá', async () => {
    const created = await call('POST', '/api/categories', { name: '  Thú cưng ', type: 'expense', color: '#ABCDEF', icon: '🐶' });
    assert.equal(created.status, 201);
    const { id } = created.body;
    assert.deepEqual(created.body, { id, name: 'Thú cưng', type: 'expense', color: '#abcdef', icon: '🐶' });

    const updated = await call('PUT', `/api/categories/${id}`, { name: 'Mèo', color: '#000000', icon: '👨‍👩‍👧' });
    assert.equal(updated.status, 200);
    assert.deepEqual(updated.body, { id, name: 'Mèo', type: 'expense', color: '#000000', icon: '👨‍👩‍👧' });

    const removed = await call('DELETE', `/api/categories/${id}`);
    assert.equal(removed.status, 204);
    assert.equal(removed.body, '');
    await expectError(call('DELETE', `/api/categories/${id}`), 404, 'NOT_FOUND');
  });

  it('validate', async () => {
    await expectError(call('POST', '/api/categories', {}), 400, 'VALIDATION', 'name', 'type', 'color', 'icon');
    const good = { name: 'A', type: 'income', color: '#112233', icon: '🎁' };
    for (const [field, value] of [
      ['name', '   '], ['name', 'x'.repeat(51)], ['name', 5], ['type', 'other'],
      ['color', 'red'], ['color', '#12345'], ['color', '#12345g'], ['icon', 'ab'], ['icon', '🎁🎁'], ['icon', ''],
    ]) await expectError(call('POST', '/api/categories', { ...good, [field]: value }), 400, 'VALIDATION', field);
  });

  it('trùng tên cùng loại -> 409, khác loại thì được', async () => {
    const body = { name: 'Ăn uống', type: 'expense', color: '#112233', icon: '🎁' };
    await expectError(call('POST', '/api/categories', body), 409, 'CONFLICT');
    await expectError(call('POST', '/api/categories', { ...body, name: 'Ăn uống'.normalize('NFD') }), 409, 'CONFLICT');
    assert.equal((await call('POST', '/api/categories', { ...body, type: 'income' })).status, 201);
    await expectError(call('PUT', `/api/categories/${categoryId('Khác')}`, body), 409, 'CONFLICT');
    assert.equal((await call('PUT', `/api/categories/${categoryId('Ăn uống')}`, body)).status, 200);
  });

  it('PUT không cho đổi type và báo 404 khi không có', async () => {
    const body = { name: 'X', type: 'income', color: '#112233', icon: '🎁' };
    await expectError(call('PUT', `/api/categories/${categoryId('Khác')}`, body), 400, 'VALIDATION', 'type');
    await expectError(call('PUT', '/api/categories/9999', body), 404, 'NOT_FOUND');
  });

  it('xoá: 409 khi còn giao dịch; xoá được thì mất luôn budget', async () => {
    const id = categoryId('Ăn uống');
    await call('PUT', `/api/budgets/${id}`, { monthly_limit: 1000 });
    const tx = await addTx('2024-05-01', 1000);
    await expectError(call('DELETE', `/api/categories/${id}`), 409, 'CONFLICT');
    assert.equal(count('budgets'), 1);
    await call('DELETE', `/api/transactions/${tx.id}`);
    assert.equal((await call('DELETE', `/api/categories/${id}`)).status, 204);
    assert.equal(count('budgets'), 0);
  });
});

describe('giao dịch', () => {
  it('tạo, sửa, xoá', async () => {
    const tx = await addTx('2024-02-29', 45000, { note: ' Phở bò ' });
    assert.deepEqual(Object.keys(tx).sort(), ['amount', 'category_id', 'created_at', 'date', 'id', 'note', 'type']);
    assert.equal(tx.note, 'Phở bò');
    assert.equal(new Date(tx.created_at).toISOString(), tx.created_at);

    const change = { date: '2024-03-01', type: 'income', amount: 9, category_id: categoryId('Lương', 'income') };
    const updated = await call('PUT', `/api/transactions/${tx.id}`, change);
    assert.equal(updated.status, 200);
    assert.deepEqual(updated.body, { ...change, id: tx.id, note: '', created_at: tx.created_at });

    assert.equal((await call('DELETE', `/api/transactions/${tx.id}`)).status, 204);
    await expectError(call('DELETE', `/api/transactions/${tx.id}`), 404, 'NOT_FOUND');
    await expectError(call('PUT', `/api/transactions/${tx.id}`, change), 404, 'NOT_FOUND');
  });

  it('không cấp lại mã của mục đã xoá, để tab cũ không sửa/xoá nhầm mục mới', async () => {
    const old = await addTx('2024-05-01', 1);
    await call('DELETE', `/api/transactions/${old.id}`);
    assert.notEqual((await addTx('2024-05-01', 2)).id, old.id);
    await expectError(call('DELETE', `/api/transactions/${old.id}`), 404, 'NOT_FOUND');

    const body = { name: 'A', type: 'expense', color: '#112233', icon: '🎁' };
    const { id } = (await call('POST', '/api/categories', body)).body;
    await call('DELETE', `/api/categories/${id}`);
    assert.notEqual((await call('POST', '/api/categories', body)).body.id, id);
  });

  it('validate cả POST lẫn PUT', async () => {
    const good = { date: '2024-05-01', type: 'expense', amount: 1000, category_id: categoryId('Khác'), note: '' };
    const { id } = await addTx('2024-05-01', 1);
    for (const [field, value] of [
      ['date', '2023-02-29'], ['date', '2024-13-01'], ['date', '2024-04-31'], ['date', '2024-5-1'],
      ['date', '2024-05-00'], ['date', '0024-05-01'], ['date', undefined],
      ['amount', 0], ['amount', -5], ['amount', 1.5], ['amount', '1000'], ['amount', 1e12 + 1], ['amount', 1e300], ['amount', null],
      ['type', 'x'], ['category_id', 9999], ['category_id', '1'], ['category_id', categoryId('Lương', 'income')],
      ['note', 5], ['note', 'x'.repeat(501)],
    ]) {
      await expectError(call('POST', '/api/transactions', { ...good, [field]: value }), 400, 'VALIDATION', field);
      await expectError(call('PUT', `/api/transactions/${id}`, { ...good, [field]: value }), 400, 'VALIDATION', field);
    }
    await expectError(call('POST', '/api/transactions', {}), 400, 'VALIDATION', 'date', 'type', 'amount', 'category_id');
    assert.equal(count('transactions'), 1);
  });

  it('lọc, tổng, sắp xếp và phân trang', async () => {
    await addTx('2024-05-01', 100, { note: 'ĂN PHỞ' });
    await addTx('2024-05-02', 200, { note: 'giảm 50% _x' });
    await addTx('2024-05-02', 300, { category: 'Đi lại', note: 'xăng' });
    await addTx('2024-05-03', 5000, { category: 'Lương', type: 'income' });
    const list = async (query) => (await call('GET', `/api/transactions?${query}`)).body;
    const amounts = async (query) => (await list(query)).items.map((t) => t.amount);

    assert.deepEqual(await amounts(''), [5000, 300, 200, 100]);
    const page = await list('limit=1&offset=1');
    assert.deepEqual(page.items.map((t) => t.amount), [300]);
    assert.equal(page.total, 4);
    assert.equal(page.sum_income, 5000);
    assert.equal(page.sum_expense, 600);

    assert.deepEqual(await amounts('from=2024-05-02&to=2024-05-02'), [300, 200]);
    assert.deepEqual(await amounts('type=income'), [5000]);
    assert.deepEqual(await amounts(`category_id=${categoryId('Đi lại')}`), [300]);
    assert.deepEqual(await amounts(`q=${encodeURIComponent('ăn phở')}`), [100]);
    assert.deepEqual(await amounts(`q=${encodeURIComponent('ăn phở'.normalize('NFD'))}`), [100]);
    assert.deepEqual(await amounts('q=%25'), [200]); // % không phải ký tự đại diện
    assert.deepEqual(await amounts(`q=${encodeURIComponent("' OR 1=1 --")}`), []);
    assert.deepEqual(await amounts('type=&category_id=&q=&from=&to=&limit=&offset='), [5000, 300, 200, 100]);
    assert.deepEqual(await list('q=khongco'), { items: [], total: 0, sum_income: 0, sum_expense: 0 });
  });

  it('limit mặc định 50, tối đa 500', async () => {
    const insert = db.prepare("INSERT INTO transactions (date, type, amount, category_id, created_at) VALUES ('2024-01-01', 'expense', 1, ?, 'x')");
    for (let i = 0; i < 510; i++) insert.run(categoryId('Khác'));
    assert.equal((await call('GET', '/api/transactions')).body.items.length, 50);
    assert.equal((await call('GET', '/api/transactions?limit=9999')).body.items.length, 500);
  });

  it('query sai -> 400', async () => {
    for (const [query, field] of [
      ['from=abc', 'from'], ['to=2024-02-30', 'to'], ['from=2024-02-02&to=2024-02-01', 'to'], ['type=x', 'type'],
      ['category_id=x', 'category_id'], ['limit=0', 'limit'], ['limit=-1', 'limit'], ['offset=1.5', 'offset'],
    ]) await expectError(call('GET', `/api/transactions?${query}`), 400, 'VALIDATION', field);
  });
});

describe('ngân sách', () => {
  it('đặt, cập nhật, xem spent theo tháng, xoá', async () => {
    const id = categoryId('Ăn uống');
    assert.deepEqual((await call('PUT', `/api/budgets/${id}`, { monthly_limit: 100 })).body, { category_id: id, monthly_limit: 100 });
    assert.equal((await call('PUT', `/api/budgets/${id}`, { monthly_limit: 5000 })).status, 200);
    await addTx('2024-05-01', 700);
    await addTx('2024-05-31', 300);
    await addTx('2024-06-01', 50);
    await addTx(`${currentMonth()}-01`, 7);
    const get = async (query) => (await call('GET', `/api/budgets${query}`)).body;
    assert.deepEqual(await get('?month=2024-05'), [{ category_id: id, monthly_limit: 5000, spent: 1000 }]);
    assert.equal((await get('?month=2024-07'))[0].spent, 0);
    assert.equal((await get(''))[0].spent, 7);
    assert.equal((await call('DELETE', `/api/budgets/${id}`)).status, 204);
    assert.deepEqual(await get(''), []);
    await expectError(call('DELETE', `/api/budgets/${id}`), 404, 'NOT_FOUND');
  });

  it('nhánh lỗi', async () => {
    const id = categoryId('Ăn uống');
    for (const monthly_limit of [0, -1, 1.5, '5', undefined, 1e13]) {
      await expectError(call('PUT', `/api/budgets/${id}`, { monthly_limit }), 400, 'VALIDATION', 'monthly_limit');
    }
    await expectError(call('PUT', `/api/budgets/${categoryId('Lương', 'income')}`, { monthly_limit: 5 }), 400, 'VALIDATION', 'category_id');
    await expectError(call('PUT', '/api/budgets/9999', { monthly_limit: 5 }), 404, 'NOT_FOUND');
    await expectError(call('GET', '/api/budgets?month=2024-13'), 400, 'VALIDATION', 'month');
  });
});

describe('báo cáo', () => {
  it('summary', async () => {
    await addTx('2024-01-31', 40);
    await addTx('2024-02-01', 100);
    await addTx('2024-02-29', 200);
    await addTx('2024-02-29', 250, { category: 'Đi lại' });
    await addTx('2024-02-05', 9000, { category: 'Lương', type: 'income' });
    await addTx('2024-03-01', 1);
    const { body } = await call('GET', '/api/reports/summary?month=2024-02');
    const { by_day: days, ...rest } = body;
    assert.deepEqual(rest, {
      month: '2024-02', income: 9000, expense: 550, balance: 8450, prev: { income: 0, expense: 40 },
      by_category: [
        { category_id: categoryId('Lương', 'income'), type: 'income', total: 9000, count: 1 },
        { category_id: categoryId('Ăn uống'), type: 'expense', total: 300, count: 2 },
        { category_id: categoryId('Đi lại'), type: 'expense', total: 250, count: 1 },
      ],
    });
    assert.equal(days.length, 29);
    assert.deepEqual(days[0], { date: '2024-02-01', income: 0, expense: 100 });
    assert.deepEqual(days[1], { date: '2024-02-02', income: 0, expense: 0 });
    assert.deepEqual(days[28], { date: '2024-02-29', income: 0, expense: 450 });
  });

  it('summary: tháng 1 so với tháng 12 năm trước; mặc định tháng này; tháng sai', async () => {
    await addTx('2023-12-31', 77);
    assert.equal((await call('GET', '/api/reports/summary?month=2024-01')).body.prev.expense, 77);
    assert.equal((await call('GET', '/api/reports/summary')).body.month, currentMonth());
    await expectError(call('GET', '/api/reports/summary?month=2024-1'), 400, 'VALIDATION', 'month');
  });

  it('trend', async () => {
    await addTx('2023-10-31', 999);
    await addTx('2023-11-01', 10);
    await addTx('2024-01-31', 30, { category: 'Lương', type: 'income' });
    assert.deepEqual((await call('GET', '/api/reports/trend?months=3&end=2024-01')).body, [
      { month: '2023-11', income: 0, expense: 10 },
      { month: '2023-12', income: 0, expense: 0 },
      { month: '2024-01', income: 30, expense: 0 },
    ]);
    const { body } = await call('GET', '/api/reports/trend');
    assert.equal(body.length, 12);
    assert.equal(body[0].month, addMonths(currentMonth(), -11));
    assert.equal(body[11].month, currentMonth());
    assert.equal((await call('GET', '/api/reports/trend?months=36')).body.length, 36);
    for (const months of ['0', '37', 'x']) {
      await expectError(call('GET', `/api/reports/trend?months=${months}`), 400, 'VALIDATION', 'months');
    }
    await expectError(call('GET', '/api/reports/trend?end=x'), 400, 'VALIDATION', 'end');
  });
});

describe('CSV', () => {
  const exportCsv = async (query = '') => {
    const res = await fetch(`${base}/api/export.csv${query}`);
    // res.text() sẽ bỏ mất BOM nên đọc byte thô.
    return { res, csv: Buffer.from(await res.arrayBuffer()).toString('utf8') };
  };

  it('export: header, BOM, CRLF, lọc ngày', async () => {
    await addTx('2024-05-02', 200, { note: 'hai, ba' });
    await addTx('2024-05-01', 100);
    const { res, csv } = await exportCsv();
    assert.equal(res.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.match(res.headers.get('content-disposition'), /^attachment/);
    assert.equal(csv, '\ufeffdate,type,category,amount,note\r\n2024-05-01,expense,Ăn uống,100,\r\n2024-05-02,expense,Ăn uống,200,"hai, ba"\r\n');
    assert.equal((await exportCsv('?from=2024-05-02&to=2024-05-02')).csv.split('\r\n').length, 3);
    await expectError(call('GET', '/api/export.csv?from=x'), 400, 'VALIDATION', 'from');
  });

  it('round-trip giữ nguyên ghi chú khó và công thức bị vô hiệu hoá', async () => {
    const notes = [
      'thường', 'a "b" c', 'phẩy, chấm', 'dòng 1\ndòng 2', 'crlf\r\nxong', '=HYPERLINK("http://x","y")',
      '+84 912', '-5', '@SUM(A1)', "'=đã có nháy", "''-hai nháy", "'chữ thường", '"', '🍜 phở',
    ];
    for (const note of notes) await addTx('2024-05-01', 1000, { note });
    await call('POST', '/api/categories', { name: '=Lạ, "x"', type: 'income', color: '#112233', icon: '🎁' });
    await addTx('2024-05-02', 5, { category: '=Lạ, "x"', type: 'income' });

    const { csv } = await exportCsv();
    assert.doesNotMatch(csv, /(^|,)"?[=+\-@]/m);

    db.exec('DELETE FROM transactions; DELETE FROM categories');
    const res = await call('POST', '/api/import', { csv });
    assert.deepEqual(res.body, { imported: notes.length + 1, skipped: 0, errors: [] });
    assert.deepEqual(
      db.prepare("SELECT note FROM transactions WHERE type = 'expense' ORDER BY id").all().map((r) => r.note), notes);
    assert.ok(categoryId('=Lạ, "x"', 'income'));
    assert.equal((await exportCsv()).csv, csv);
  });

  it('import: bỏ dòng lỗi kèm đúng số dòng, nhập dòng hợp lệ, tự tạo danh mục', async () => {
    const before = count('categories');
    const csv = [
      'date,type,category,amount,note',
      '2024-05-01,expense,Ăn uống,1000,"hai', // dòng 2-3
      'dòng"',
      '2024-02-30,expense,Ăn uống,1000,', // 4
      '', // 5
      '2024-05-01,expense,Cà phê,2000,mới', // 6
      '2024-05-01,income,Cà phê,1.5,', // 7
      '2024-05-01,chi,Cà phê,5,', // 8
      '2024-05-01,expense,,5,', // 9
      '2024-05-01,expense,Khác,5,thừa,cột', // 10
      '2024-05-01,expense,Khác,5,"x"y', // 11
      '2024-05-01,expense,Cà phê,3000', // 12: thiếu ô ghi chú vẫn được
      '2024-05-01,expense,Hỏng,5,"chưa đóng', // 13
      '2024-05-01,expense,Khác,4000,cuối', // 14
    ].join('\n');
    const { status, body } = await call('POST', '/api/import', { csv });
    assert.equal(status, 200);
    assert.equal(body.imported, 4);
    assert.equal(body.skipped, 7);
    assert.deepEqual(body.errors.map((e) => e.line), [4, 7, 8, 9, 10, 11, 13]);
    assert.ok(body.errors.every((e) => e.message));
    assert.equal(count('categories'), before + 1);
    assert.equal(db.prepare('SELECT note FROM transactions ORDER BY id').get().note, 'hai\ndòng');
  });

  it('import: ngoặc kép hỏng không làm mất im lặng các dòng hợp lệ phía sau', async () => {
    const csv = [
      'date,type,category,amount,note',
      '2024-05-01,expense,Khác,1,"chưa đóng',
      '2024-05-02,expense,Khác,2,tốt',
      '2024-05-03,expense,Khác,3,"có, phẩy"',
    ].join('\n');
    const { body } = await call('POST', '/api/import', { csv });
    assert.deepEqual([body.imported, body.skipped, body.errors.map((e) => e.line)], [2, 1, [2]]);
    assert.deepEqual(db.prepare('SELECT amount FROM transactions ORDER BY id').all().map((r) => r.amount), [2, 3]);
  });

  it('import: thiếu csv hoặc sai tiêu đề -> 400', async () => {
    for (const body of [{}, { csv: 5 }, { csv: '' }, { csv: '\n\n' }, { csv: 'a,b\n1,2' }, { csv: '2024-05-01,expense,Khác,5,' }]) {
      await expectError(call('POST', '/api/import', body), 400, 'VALIDATION', 'csv');
    }
  });
});

describe('sao lưu và phục hồi', () => {
  const snapshot = async () => {
    const { exported_at, ...rest } = (await call('GET', '/api/backup')).body;
    assert.ok(!Number.isNaN(Date.parse(exported_at)));
    return rest;
  };

  it('backup rồi restore cho ra đúng dữ liệu cũ', async () => {
    await addTx('2024-05-01', 100, { note: '=1+1' });
    await addTx('2024-05-02', 5, { category: 'Lương', type: 'income' });
    await call('PUT', `/api/budgets/${categoryId('Khác')}`, { monthly_limit: 9 });
    const backup = await snapshot();
    assert.equal(backup.version, 1);

    await addTx('2024-05-03', 1);
    await call('DELETE', `/api/categories/${categoryId('Khác')}`);
    const res = await call('POST', '/api/restore', backup);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { categories: 13, transactions: 2, budgets: 1 });
    assert.deepEqual(await snapshot(), backup);
  });

  it('bản sao lưu sai bị từ chối và dữ liệu giữ nguyên', async () => {
    await addTx('2024-05-01', 100);
    await call('PUT', `/api/budgets/${categoryId('Khác')}`, { monthly_limit: 9 });
    const before = await snapshot();
    const broken = async (change, ...fields) => {
      const copy = structuredClone(before);
      change(copy);
      await expectError(call('POST', '/api/restore', copy), 400, 'VALIDATION', ...fields);
      assert.deepEqual(await snapshot(), before);
    };
    await broken((b) => { b.version = 2; }, 'version');
    await broken((b) => { delete b.budgets; }, 'budgets');
    await broken((b) => { b.transactions[0].amount = -1; }, 'transactions[0].amount');
    await broken((b) => { b.transactions[0].category_id = 9999; }, 'transactions[0].category_id');
    await broken((b) => { b.transactions[0].created_at = 'hôm qua'; }, 'transactions[0].created_at');
    await broken((b) => { b.transactions.push(b.transactions[0]); }, 'transactions[1].id');
    // Mã sát giới hạn số nguyên của JS: giao dịch tạo sau đó sẽ làm mọi lần đọc báo lỗi 500.
    await broken((b) => { b.transactions[0].id = Number.MAX_SAFE_INTEGER; }, 'transactions[0].id');
    await broken((b) => { b.categories[12].id = Number.MAX_SAFE_INTEGER; }, 'categories[12].id');
    await broken((b) => { b.transactions.push(null); }, 'transactions[1]');
    await broken((b) => { b.categories[1].id = b.categories[0].id; }, 'categories[1].id');
    await broken((b) => { b.categories[1].name = b.categories[0].name; }, 'categories[1].name');
    await broken((b) => { b.budgets[0].category_id = categoryId('Lương', 'income'); }, 'budgets[0].category_id');
    await broken((b) => { b.budgets[0].monthly_limit = 0; }, 'budgets[0].monthly_limit');
  });

  it('sau khi restore mã lớn nhất được phép, app vẫn tạo, đọc và xoá được', async () => {
    await addTx('2024-05-01', 100);
    const backup = await snapshot();
    backup.transactions[0].id = 99_999_999_999_999;
    assert.equal((await call('POST', '/api/restore', backup)).status, 200);
    const tx = await addTx('2024-05-02', 5);
    assert.equal((await call('GET', '/api/transactions')).body.total, 2);
    assert.equal((await call('DELETE', `/api/transactions/${tx.id}`)).status, 204);
  });

  it('lỗi SQL giữa chừng thì rollback toàn bộ', async (t) => {
    t.mock.method(console, 'error', () => {});
    await addTx('2024-05-01', 100);
    const before = await snapshot();
    db.exec(`CREATE TRIGGER boom BEFORE INSERT ON transactions WHEN NEW.note = 'boom'
             BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    const bad = structuredClone(before);
    bad.transactions.push({ ...bad.transactions[0], id: 50, note: 'boom' });
    await expectError(call('POST', '/api/restore', bad), 500, 'INTERNAL');
    assert.deepEqual(await snapshot(), before);
    assert.equal((await call('POST', '/api/restore', before)).status, 200);
  });
});
