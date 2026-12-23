// Test phá của lượt rà soát độc lập. File dựng bằng statement-review-files.mjs, không dùng chung bộ tạo với các test khác.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBankMessage, parseStatement } from '../public/js/statement/index.js';
import { describe } from '../public/js/statement/describe.js';
import { readHtml } from '../public/js/statement/html.js';
import { assertScales } from './scaling.mjs';
import * as F from './statement-review-files.mjs';

const { csv, d, xlsx } = F;
const parse = (b, o = {}) => parseStatement(b, { today: '2026-12-23', ...o });
const checks = (r) => r.warnings.filter((w) => w.level === 'check').map((w) => w.code);
const money = (r) => r.transactions.map((t) => [t.date, t.amount].join(' '));
const suspicious = (r, code) => { assert.notEqual(r.status, 'ready'); assert.ok(checks(r).includes(code), JSON.stringify(r.warnings)); };

const HEAD = ['Ngày giao dịch', 'Số bút toán', 'Nợ', 'Có', 'Số dư', 'Diễn giải'];
const OPEN = ['Số dư đầu kỳ: 1,000,000'];
const ROWS = [['01/10/2026', 'A1', '100,000', '', '900,000', 'a'], ['02/10/2026', 'A2', '', '50,000', '950,000', 'b'], ['13/10/2026', 'A3', '10,000', '', '940,000', 'c'],
  ['14/10/2026', 'A4', '20,000', '', '920,000', 'd'], ['15/10/2026', 'A5', '20,000', '', '900,000', 'e']];
const edit = (rows, r, c, v) => rows.map((x, i) => (i === r ? x.map((y, k) => (k === c ? v : y)) : x));

test('bố cục mức [A] dựng độc lập: XLSX và CSV cho cùng giao dịch và cùng khoá', async () => {
  const want = {
    vcb: ['ready', ['2026-10-01 -150000', '2026-10-03 2000000', '2026-10-05 -50000']],
    mb: ['ready', ['2026-09-01 -50000', '2026-09-02 2000000', '2026-09-03 -2500', '2026-09-03 -25000']],
    bidv: ['ready', ['2026-07-27 19', '2026-07-31 350000', '2026-07-31 -350000']],
    tcb: ['ready', ['2026-09-24 10000', '2026-09-25 -500000', '2026-09-26 11']],
    momo: ['review', ['2026-10-06 120', '2026-10-05 -500000', '2026-10-03 200000', '2026-10-01 -45000']],
  };
  for (const [name, [status, list]] of Object.entries(want)) {
    const a = await parse(xlsx({ S: F[name]() })), b = await parse(csv(F[name](), ';'));
    assert.deepEqual([a.status, money(a)], [status, list], name);
    assert.deepEqual(b.transactions.map((t) => t.key), a.transactions.map((t) => t.key), name);
  }
});

test('mất hoặc sai giao dịch đầu tiên không được coi là "thứ tự trộn"', async () => {
  suspicious(await parse(csv([OPEN, HEAD, ...ROWS.slice(1)])), 'BALANCE_MISMATCH');
  suspicious(await parse(csv([OPEN, HEAD, ...edit(ROWS, 0, 2, '10,000')])), 'BALANCE_MISMATCH');
  suspicious(await parse(csv([OPEN, HEAD, ...[...ROWS].reverse().slice(0, 4)])), 'BALANCE_MISMATCH');
  // Trộn thật (ngày tăng, trong ngày giảm) vẫn đọc được, và số dư cuối kỳ được so đúng.
  const day = ROWS.map((r, i) => [i < 3 ? '01/10/2026' : '02/10/2026', ...r.slice(1)]), mixed = [day[2], day[1], day[0], day[4], day[3]];
  const r = await parse(csv([OPEN, HEAD, ...mixed, ['Số dư cuối kỳ: 900,000']]));
  assert.deepEqual([r.status, r.balance.order, r.balance.closingMatches], ['ready', 'mixed', true]);
  suspicious(await parse(csv([OPEN, HEAD, ...mixed, ['Số dư cuối kỳ: 800,000']])), 'CLOSING_MISMATCH');
});

test('dòng nằm ngoài chuỗi số dư không được tính là đã đối chiếu', async () => {
  let r = await parse(csv([OPEN, HEAD, ...ROWS, ['16/10/2026', 'A6', '50', '', '', 'x']]));
  suspicious(r, 'NOT_VERIFIED');
  assert.deepEqual([r.balance.status, r.balance.reason], ['partial', 'BALANCE_GAPS']); assert.equal('gaps' in r.balance, false);
  suspicious(await parse(csv([HEAD, ['30/09/2026', 'A0', '77,000', '', '', 'z'], ...ROWS])), 'NOT_VERIFIED');
  // Số dư cuối kỳ khớp thì dòng cuối đã được kiểm.
  r = await parse(csv([OPEN, HEAD, ...edit(ROWS, 4, 4, ''), ['Số dư cuối kỳ: 900,000']]));
  assert.equal(r.status, 'ready');
});

test('CSV bị cắt ở bất kỳ byte nào: "ready" thì mọi số tiền phải đúng', async () => {
  const full = csv([OPEN, HEAD, ...ROWS.map((r) => r.map((v) => v.replace(/,/g, '.')))], ';'), want = money(await parse(full));
  assert.equal(want.length, 5);
  for (let n = 1; n < full.length; n++) {
    const r = await parse(full.slice(0, n)).catch((e) => { assert.ok(e.code !== 'INTERNAL'); return null; });
    if (r?.status === 'ready') assert.deepEqual(money(r), want.slice(0, r.transactions.length), `cắt ${n}`);
  }
  suspicious(await parse(new TextEncoder().encode(new TextDecoder().decode(full).split('15/10/2026')[0] + '15/10/2026;A5')), 'CSV_UNCLOSED_QUOTE');
});

test('ô tiền bị trống trong khi số dư đổi thì báo; dòng số dư cuối ngày thì không', async () => {
  suspicious(await parse(csv([OPEN, HEAD, ...edit(ROWS, 4, 2, '')])), 'ROWS_UNREADABLE');
  assert.equal((await parse(csv([OPEN, HEAD, ...ROWS, ['15/10/2026', '', '', '', '900,000', 'cuối ngày']]))).status, 'ready');
  // Mọi số tiền nằm ở cột khác tiêu đề: không được nói là kỳ này không có giao dịch.
  assert.equal((await parse(xlsx({ S: [OPEN, HEAD, ['01/10/2026', 'A1', '', '', '', 'x', '100,000']] }))).status, 'mapping');
});

test('số dư mang sang ghi thành một dòng có ngày không phải là thu nhập', async () => {
  for (const text of ['Opening balance', 'BALANCE B/F', 'Brought forward', 'Số dư đầu kỳ', 'Số dư mang sang', 'Dư đầu kỳ']) {
    const r = await parse(csv([['Date', 'Description', 'Debit', 'Credit', 'Balance'], ['01/10/2026', text, '', '1,000,000', '1,000,000'], ['02/10/2026', 'x', '10,000', '', '990,000'], ['03/10/2026', 'y', '10,000', '', '980,000']]));
    assert.deepEqual([r.status, money(r)], ['ready', ['2026-10-02 -10000', '2026-10-03 -10000']], text);
  }
  suspicious(await parse(csv([HEAD, ['01/10/2026', '', '', '1,000,000', '1,000,000', 'SDDK'], ['02/10/2026', '', '10,000', '', '990,000', 'x']])), 'NOT_VERIFIED');
});

test('ngày và tháng bị đảo mà mọi ngày đều hợp lệ', async () => {
  const days = [1, 3, 5, 8, 12], row = (date, i) => [date, `A${i}`, '', '10,000', `${(i + 2) * 10},000`, 'a'];
  const excel = days.map((x, i) => row(d(2026, x, 10), i)); // Excel tiếng Anh đọc 01/10 thành 10 tháng 1
  suspicious(await parse(xlsx({ S: [HEAD, ...excel] })), 'EXCEL_DATES_SUSPECT');
  const text = csv([HEAD, ...days.map((x, i) => row(`10/${String(x).padStart(2, '0')}/2026`, i))]);
  suspicious(await parse(text), 'DATE_ORDER_SUSPECT');
  let r = await parse(text, { mapping: { headerRows: [1], columns: { date: 0, debit: 2, credit: 3, balance: 4 }, dateOrder: 'mdy' } });
  assert.deepEqual(r.transactions.map((t) => t.date), days.map((x) => `2026-10-${String(x).padStart(2, '0')}`));
  assert.ok(!checks(r).includes('DATE_ORDER_SUSPECT'));
  // Kỳ sao kê ghi trong file là bằng chứng độc lập, theo cả hai hướng.
  const said = (a, b) => [`Từ ngày ${a} đến ngày ${b}`];
  suspicious(await parse(xlsx({ S: [said('01/10/2026', '12/10/2026'), HEAD, ...excel] })), 'OUTSIDE_PERIOD');
  suspicious(await parse(xlsx({ S: [['Từ ngày', '01/11/2026'], ['Đến ngày', '30/11/2026'], OPEN, HEAD, ...ROWS] })), 'OUTSIDE_PERIOD');
  r = await parse(csv([said('01/01/2026', '31/12/2026'), HEAD, ...days.map((m, i) => row(`10/${String(m).padStart(2, '0')}/2026`, i))]));
  assert.equal(r.status, 'ready'); // lãi hằng tháng, kỳ cả năm
});

test('"150.000" thành số 150 sau khi mở bằng Excel tiếng Anh', async () => {
  suspicious(await parse(xlsx({ S: [HEAD, ['01/10/2026', 'A1', 100, '', 900, 'a'], ['13/10/2026', 'A2', '', 50, 950, 'b'], ['14/10/2026', 'A3', 10, '', 940, 'c']] })), 'AMOUNTS_TINY');
  assert.equal((await parse(xlsx({ S: F.bidv() }))).status, 'ready');
});

test('hai tài khoản trong một file: không bỏ âm thầm tài khoản nào', async () => {
  const acc = (n, b) => [[`Số tài khoản: ${n}`], [`Số dư đầu kỳ: ${b},000,000`], HEAD, ['01/10/2026', `${n}1`, '100,000', '', `${b - 1},900,000`, 'a'], ['02/10/2026', `${n}2`, '100,000', '', `${b - 1},800,000`, 'a'], [`Số dư cuối kỳ: ${b - 1},800,000`]];
  suspicious(await parse(csv([...acc('11112222', 2), ...acc('33334444', 5)])), 'OTHER_TABLES');
  suspicious(await parse(csv([['Ngày', 'Nợ', 'Có', 'Số dư'], ['01/10/2026', '100,000', '', '900,000'], ['02/10/2026', '100,000', '', '800,000'], ...acc('33334444', 5)])), 'OTHER_TABLES');
});

test('loại tiền không nhận ra không được mặc định là VND', async () => {
  for (const [text, want] of [['Currency: US Dollar', 'OTHER'], ['Loại tiền: Đô la Mỹ', 'OTHER'], ['Currency: NZD', 'OTHER'], ['Loại tiền: USD', 'USD'], ['Tài khoản ngoại tệ USD', 'USD']]) {
    const r = await parse(csv([[text], OPEN, HEAD, ...ROWS]));
    suspicious(r, 'FOREIGN_CURRENCY'); assert.equal(r.currency, want);
  }
  for (const text of ['Loại tiền: VNĐ', 'Loại tiền/ Currency: VND', 'Loại tiền: Việt Nam đồng', 'Loại tiền gửi: Không kỳ hạn', 'Loại tiền']) assert.equal((await parse(csv([[text], OPEN, HEAD, ...ROWS]))).status, 'ready', text);
});

test('Excel lưu lại file: ngày thành serial, số thành ô số, hệ 1904, giờ SA/CH', async () => {
  const cell = (v) => {
    if (typeof v !== 'string') return v;
    if (/^\d{1,3}(,\d{3})+$/.test(v)) return +v.replace(/,/g, '');
    const m = /^(\d\d)\/(\d\d)\/(\d{4})(?: (\d\d):(\d\d):(\d\d))?$/.exec(v);
    return m ? d(+m[3], +m[2], +m[1], m[4] ? (m[4] * 3600 + m[5] * 60 + +m[6]) / 86400 : 0) : v;
  };
  for (const name of ['vcb', 'mb', 'bidv', 'tcb', 'momo']) {
    const before = await parse(xlsx({ S: F[name]() }));
    for (const date1904 of [false, true]) {
      const after = await parse(xlsx({ S: F[name]().map((r) => r.map(cell)) }, { date1904, numFmt: 'dd/mm/yyyy hh:mm' }));
      assert.deepEqual(after.transactions.map((t) => [t.key, t.time]), before.transactions.map((t) => [t.key, t.time]), name);
      assert.equal(after.status, before.status);
    }
  }
  assert.equal((await parse(csv([OPEN, HEAD, ...edit(ROWS, 0, 0, '01/10/2026 08:00:00 CH')]))).transactions[0].time, '20:00:00');
});

test('khoá chống trùng: ổn định khi Excel bỏ số 0 đầu, không va chạm khi mô tả dài chỉ khác ở cuối', async () => {
  const key = async (code, desc) => (await parse(xlsx({ S: [['Ngày', 'Số bút toán', 'Số tiền', 'Diễn giải'], ['01/10/2026', code, '-5,000', desc]] }), { account: 'w' })).transactions[0].key;
  assert.equal(await key('000123', 'a'), await key(123, 'a'));
  assert.equal(await key('', 'Ca  phê\nsữa'), await key('', 'CA PHE SUA'));
  const long = 'CHUYEN TIEN '.repeat(40);
  assert.notEqual(await key('', `${long} cho An`), await key('', `${long} cho Binh`));
  assert.ok((await key('', 'x'.repeat(5000))).length < 300);
});

test('không treo: mô tả toàn dấu câu, vùng gộp trùng lặp, HTML lồng sâu', async () => {
  // Mô tả toàn dấu câu: biểu thức cắt đuôi từng chạy bậc hai theo độ dài.
  const punct = (n) => () => { const s = `x${'. ,;'.repeat(n)}x`; for (let i = 0; i < 4000; i++) describe(s); };
  punct(60)();
  await assertScales('mô tả toàn dấu câu', punct(60), punct(240));
  const N = 1200, junk = `x${'. ,;'.repeat(230)}x`;
  const rows = Array.from({ length: N }, (_, i) => `<row r="${i + 2}"><c r="A${i + 2}" t="s"><v>0</v></c><c r="C${i + 2}"><v>1000</v></c><c r="F${i + 2}" t="s"><v>1</v></c></row>`).join('');
  const head = `<row r="1">${HEAD.map((h, i) => `<c r="${F.col(i)}1" t="inlineStr"><is><t>${h}</t></is></c>`).join('')}</row>`;
  // 300.000 vùng gộp trùng nhau: chi phí không được phụ thuộc bề cao của vùng.
  const merged = (last) => xlsx({ S: `<worksheet><sheetData>${head}${rows}</sheetData><mergeCells>${`<mergeCell ref="A2:A${last}"/>`.repeat(300000)}</mergeCells></worksheet>` },
    { extra: { 'xl/sharedStrings.xml': `<sst><si><t>01/10/2026</t></si><si><t>${junk}</t></si></sst>` } });
  const [low, tall] = [merged(12), merged(1002)];
  const read = (file) => async () => { assert.equal((await parse(file)).transactions.length, N); };
  await assertScales('vùng gộp trùng lặp', read(low), read(tall), { limit: 2.2 });
  const never = class { parseFromString() { throw new Error('không được gọi'); } };
  for (const tag of ['<div>', '<table><tr><td>', '<b></i>']) assert.throws(() => readHtml(new TextEncoder().encode(`<table>${tag.repeat(6000)}`), never), (e) => e.code === 'CORRUPT_FILE' && e.detail.why === 'html-depth');
  let called = 0;
  const stub = class { parseFromString() { called++; return { querySelectorAll: () => [] }; } };
  readHtml(new TextEncoder().encode(`<table>${'<tr><td><b>1</b><br>'.repeat(20000)}</table>`), stub);
  assert.equal(called, 1);
});

test('sửa, xoá, nhân đôi, dời từng ô: không bao giờ "ready" với dữ liệu khác bản gốc', async () => {
  for (const [name, grid] of [['vcb', F.vcb()], ['mb', F.mb()], ['bidv', F.bidv()], ['tcb', F.tcb()], ['chung', [OPEN, HEAD, ...ROWS, ['Số dư cuối kỳ: 900,000']]]]) {
    const truth = money(await parse(csv(grid))).join();
    const check = async (note, rows) => { const r = await parse(csv(rows)).catch((e) => { assert.notEqual(e.code, 'INTERNAL', note); return null; }); if (r?.status === 'ready') assert.equal(money(r).join(), truth, `${name} ${note}`); };
    for (let i = 0; i < grid.length; i++) {
      await check(`xoá dòng ${i}`, grid.filter((_, k) => k !== i));
      await check(`nhân đôi dòng ${i}`, [...grid.slice(0, i + 1), ...grid.slice(i)]);
      for (let c = 0; c < grid[i].length; c++) {
        if (grid[i][c] === '' || grid[i][c] === undefined) continue;
        for (const v of ['', `${grid[i][c]}0`, `-${grid[i][c]}`]) await check(`ô ${i},${c} = ${v}`, edit(grid, i, c, v));
        await check(`mất ô ${i},${c}`, grid.map((r, k) => (k === i ? r.filter((_, j) => j !== c) : r)));
      }
    }
  }
});

test('khoá lạ trong mapping không làm bẩn prototype', async () => {
  const file = csv([HEAD, ...ROWS]);
  for (const columns of [JSON.parse('{"__proto__":{"date":0},"date":0,"amount":2}'), { date: 0, amount: 2, constructor: 1 }]) await assert.rejects(parse(file, { mapping: { columns } }), (e) => e.code === 'INVALID_MAPPING');
  const r = await parse(csv([['__proto__', 'constructor', 'toString', 'Ngày', 'Số tiền'], ['1', '2', '3', '01/10/2026', '-5,000']]), { savedMappings: JSON.parse('{"__proto__":{"columns":{"date":0}}}') });
  assert.equal(r.transactions[0].amount, -5000); assert.equal({}.date, undefined);
});

test('tin nhắn: thứ không phải giao dịch', () => {
  const rejected = {
    OTP: ['Ma OTP 273415 de thanh toan -500,000 VND. So du 1,000,000 VND', 'VCB: Quy khach dang thuc hien GD -500,000VND tai SHOPEE. Ma xac thuc giao dich la 123456. So du: 2,000,000VND', 'Your verification code is 123456. Thanh toan 500,000 VND'],
    FAILED: ['TK 0123456789 GD: -500,000VND khong thanh cong. SD: 1,000,000VND', 'Giao dich -500,000 VND that bai do khong du so du. So du: 100,000 VND', 'VCB: GD -200,000VND bi tu choi luc 01-10-2026'],
    PROMOTION: ['Hoan tien 50,000 VND khi thanh toan thanh cong tai CGV', 'MB: Nhan ngay +50,000VND khi mo the. LH 1900545426'],
    REQUEST: ['Nhac no: khoan vay cua ban den han -1,500,000 VND ngay 01/10/2026', 'Ban sap thanh toan 500,000 VND', 'Nguyen Van A yeu cau ban chuyen 500,000 VND'],
    FOREIGN_CURRENCY: ['TK 123456 GD: -5,000 USD SD: 11,000 USD'],
  };
  for (const [reason, list] of Object.entries(rejected)) for (const text of list) assert.equal(parseBankMessage(text).reason, reason, text);
});

test('tin nhắn: không lấy số dư hay số tài khoản làm số tiền', () => {
  const cases = [
    ['So du TK 0123 la 1,000,000 VND. Thanh toan thanh cong 45.000d tai X', -45000],
    ['TK 1234 - 5678 thay doi: -50,000 VND SD 1,000,000 VND', -50000],
    ['TK 123456 GD: 50,000 VND SD: +1,000,000VND', null],
    ['TK 123456 +500,000VND hoan tra GD that bai. SD: 1,500,000VND', 500000],
    ['TK 880xxx3447 tai BIDV -1,000VND vao 14:11 18/04/2026. So du:102,526VND. ND: OTP that bai yeu cau hoan tien khi 5 USD', -1000],
  ];
  for (const [text, want] of cases) { const r = parseBankMessage(text); assert.equal(r.ok ? r.amount : null, want, text); }
});
