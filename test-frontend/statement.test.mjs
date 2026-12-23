import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_AMOUNT } from '../public/js/format.js';
import { LIMITS, parseStatement } from '../public/js/statement/index.js';
import { parseAmount, parseDate } from '../public/js/statement/values.js';
import * as f from './statement-fixtures.mjs';
import { FakeDOMParser, csv, ole, serial, xlsx, zip } from './statement-files.mjs';

const TODAY = '2026-12-23';
const parse = (bytes, o) => parseStatement(bytes, { today: TODAY, ...o });
const codes = (r) => r.warnings.map((w) => w.code);
const checks = (r) => r.warnings.filter((w) => w.level === 'check').map((w) => w.code);
const reasons = (r) => r.skipped.map((s) => s.reason);
function expectTx(r, want) {
  assert.equal(r.transactions.length, want.length, JSON.stringify([r.status, r.warnings, r.transactions, r.skipped], null, 1).slice(0, 3000));
  want.forEach((w, i) => { for (const [k, v] of Object.entries(w)) assert.deepEqual(r.transactions[i][k], v, `dòng ${i}, ${k}`); });
}
const verified = (r, checked) => {
  assert.equal(r.balance.status, 'verified', JSON.stringify([r.balance, r.warnings]));
  if (checked) assert.equal(r.balance.checked, checked);
  assert.deepEqual(checks(r), []);
  assert.equal(r.status, 'ready');
};
const fails = (bytes, code, detail) => assert.rejects(parse(bytes), (e) => {
  assert.equal(e.name, 'StatementError'); assert.equal(e.code, code, String(e.cause?.stack ?? e.stack));
  if (detail) assert.deepEqual(e.detail, detail);
  return true;
});

test('giới hạn số tiền trùng với ứng dụng', () => assert.equal(LIMITS.amount, MAX_AMOUNT));

/* ---------- 10.1 ---------- */
test('Vietcombank: ô ngày gộp số chứng từ, dòng tổng, hậu tố VND', async () => {
  const r = await parse(xlsx([{ name: 'Vietcombank_Account_Statement', rows: f.vcb() }]));
  expectTx(r, f.VCB_EXPECTED);
  verified(r, 3);
  assert.equal(r.bank, 'vietcombank'); assert.equal(r.account, '1010101010'); assert.equal(r.currency, 'VND');
  assert.deepEqual(r.period, { from: '2026-10-01', to: '2026-10-05' });
  assert.equal(r.balance.closingMatches, true); assert.equal(r.balance.totalsMatch, true); assert.equal(r.balance.opening, 1000000);
  assert.equal(r.mapping.confidence, 'high'); assert.deepEqual(r.mapping.headerRows, [9]);
  assert.deepEqual(r.mapping.columns, { index: 1, date: 2, debit: 3, credit: 4, balance: 5, description: 6 });
  assert.equal(r.transactions[0].rawDescription, f.VCB_ROWS[0][5]);
  assert.deepEqual(reasons(r), ['TOTAL', 'CLOSING', 'NOT_A_TRANSACTION']);
});

test('MB: hai dòng tiêu đề, trùng mã khác tiền, dùng ngày giao dịch', async () => {
  const r = await parse(xlsx([f.mb()].map((rows) => ({ name: 'S', rows }))));
  expectTx(r, f.MB_EXPECTED);
  verified(r, 4);
  assert.equal(r.bank, 'mb'); assert.equal(r.account, '3030303030');
  assert.deepEqual(r.mapping.headerRows, [7, 8]);
  assert.equal(r.mapping.columns.date2, 1);
  assert.equal(new Set(r.transactions.map((x) => x.key)).size, 4);
});

test('BIDV: ô số, bên không phát sinh ghi 0, mã là số chứng từ', async () => {
  const r = await parse(xlsx(f.bidv()));
  expectTx(r, f.BIDV_EXPECTED);
  verified(r, 3);
  assert.equal(r.bank, 'bidv'); assert.equal(r.account, '6060606060');
});

test('Techcombank: chân trang giữa bảng, dimension sai, phụ lục sau bảng', async () => {
  const r = await parse(xlsx([f.tcbSheet()]));
  expectTx(r, f.TCB_EXPECTED);
  verified(r, 3);
  assert.equal(r.bank, 'techcombank'); assert.equal(r.balance.closing, 10011);
  assert.deepEqual(r.warnings, [{ code: 'ROWS_AFTER_END', level: 'info', count: 2 }]);
  assert.equal(reasons(r).filter((x) => x === 'AFTER_END').length, 2);
});

test('Techcombank: tiêu đề ngắn, "Nợ"/"Có" chỉ khớp trọn ô', async () => {
  const r = await parse(xlsx(f.tcb2()));
  expectTx(r, f.TCB_EXPECTED.map(({ date, amount, balance }) => ({ date, amount, balance })));
  verified(r, 3);
  assert.deepEqual(r.mapping.headerRows, [3]);
  assert.equal(r.transactions[0].rawDescription, 'LE THI BINH Chuyen tien');
});

test('MoMo: một cột có dấu, bỏ giao dịch thất bại và mặt kia của Túi Thần Tài', async () => {
  const r = await parse(xlsx(f.momo()));
  expectTx(r, [
    { code: 'M6', amount: 120 }, { code: 'M4', amount: -500000 },
    { code: 'M3', amount: 200000, counterparty: 'NGUYEN VAN A' }, { code: 'M1', amount: -45000, counterparty: 'Quán cà phê C', time: '07:30:00', date: '2026-10-01' },
  ]);
  assert.equal(r.transactions.reduce((s, x) => s + x.amount, 0), -344880);
  assert.equal(r.bank, 'momo'); assert.equal(r.status, 'review'); assert.equal(r.balance.reason, 'MIXED_WALLETS');
  assert.deepEqual(codes(r), ['STATUS_SKIPPED', 'NOT_VERIFIED']);
  assert.deepEqual(reasons(r), ['INTERNAL_MIRROR', 'STATUS_NOT_SUCCESS']);
});

/* ---------- 10.2 ---------- */
test('HTML đội lốt .xls cho kết quả như XLSX', async () => {
  const r = await parse(f.html(f.vcb()), { fileName: 'sao-ke.xls', DOMParser: FakeDOMParser });
  assert.equal(r.format, 'html');
  expectTx(r, f.VCB_EXPECTED);
  verified(r, 3);
  await fails(f.html(f.vcb()), 'NO_HTML_PARSER');
});

test('HTML: bảng lồng nhau, mỗi trang một bảng, rowspan', async () => {
  const page = (rows) => `<table><tr><th rowspan=2>Ngày</th><th colspan=2>Phát sinh</th><th rowspan=2>Số dư</th><th rowspan=2>Nội dung</th></tr><tr><th>Nợ</th><th>Có</th></tr>${rows}</table>`;
  const doc = `<table><tr><td>Số dư đầu kỳ: 100,000<table><tr><td>Vietcombank</td></tr></table></td></tr></table>
    ${page('<tr><td>01/10/2026</td><td>10,000</td><td></td><td>90,000</td><td>a&amp;b</td></tr>')}
    ${page('<tr><td>02/10/2026</td><td></td><td>5,000</td><td>95,000</td><td><p>x</p><p>y</p></td></tr>')}`;
  const r = await parse(new TextEncoder().encode(doc), { DOMParser: FakeDOMParser });
  expectTx(r, [{ amount: -10000, rawDescription: 'a&b' }, { amount: 5000, rawDescription: 'x\ny' }]);
  verified(r, 2);
});

test('dấu ngăn nghìn: chấm, phần lẻ, không có cột số dư', async () => {
  const dots = JSON.parse(JSON.stringify(f.vcb()).replace(/(\d),(?=\d{3})/g, '$1.'));
  verified(await parse(xlsx(dots)), 3);
  expectTx(await parse(xlsx(dots)), f.VCB_EXPECTED);
  const cents = f.vcb().map((r) => r && r.filter((_, c) => c !== 5 || r.length < 7).map((v) => (/^[\d,]+$/.test(v ?? '') && v.includes(',') ? `${v}.00` : v)));
  const r = await parse(xlsx(cents));
  expectTx(r, f.VCB_EXPECTED.map((x) => ({ ...x, balance: null })));
  assert.equal(r.balance.status, 'verified'); assert.equal(r.balance.method, 'totals'); assert.equal(r.status, 'ready');
});

test('inlineStr, chữ nhiều định dạng, tiền tố namespace, không có thuộc tính r', async () => {
  for (const o of [{ inline: true }, { prefix: 'x' }, { inline: true, prefix: 'x' }]) {
    const r = await parse(xlsx(f.mb(), o));
    expectTx(r, f.MB_EXPECTED); verified(r, 4);
  }
  const rich = f.mb();
  rich[8] = [...rich[8]]; rich[8][6] = { rich: ['CUSTOMER P1 QR ', 'STARBU', ' CKS. DEN: CONG TY A'] };
  expectTx(await parse(xlsx(rich)), f.MB_EXPECTED);
  expectTx(await parse(xlsx(rich, { inline: true })), f.MB_EXPECTED);
  const plain = [['Ngày', 'Số tiền', 'Số dư', 'Nội dung'], ['01/10/2026', -5000, 95000, 'a'], ['02/10/2026', 10000, 105000, 'b']];
  const r = await parse(xlsx(plain, { refs: false }));
  expectTx(r, [{ amount: -5000, row: 2 }, { amount: 10000, row: 3 }]); verified(r, 1);
});

test('ngày là serial hệ 1900 và 1904', async () => {
  for (const date1904 of [false, true]) {
    const rows = f.mb(f.MB_ROWS.map((r) => {
      const [d, t] = r[0].split(' ');
      return [{ serial: serial(d.split('/').reverse().join('-'), t, date1904) }, { serial: serial('2026-09-02', undefined, date1904), style: 2 }, ...r.slice(2)];
    }));
    const r = await parse(xlsx(rows, { date1904 }));
    expectTx(r, f.MB_EXPECTED); verified(r, 4);
  }
});

test('ngày mất định dạng hoặc lẫn hai kiểu thì cảnh báo', async () => {
  const lost = f.mb(f.MB_ROWS.map((r) => [serial(r[0].slice(0, 10).split('/').reverse().join('-')), ...r.slice(1)]));
  let r = await parse(xlsx(lost));
  expectTx(r, f.MB_EXPECTED.map((x) => ({ date: x.date, amount: x.amount, time: null })));
  assert.deepEqual(checks(r), ['DATE_SERIAL_GUESSED']);
  // Excel tiếng Anh đọc 01/09 thành 9 tháng 1 và để nguyên chuỗi với ngày lớn hơn 12.
  const mixed = f.mb(f.MB_ROWS.map((x, i) => (i ? x : [{ serial: serial('2026-01-09') }, ...x.slice(1)])));
  r = await parse(xlsx(mixed));
  assert.ok(checks(r).includes('MIXED_DATE_TYPES')); assert.equal(r.status, 'review');
});

test('CSV: dấu phẩy, chấm phẩy + BOM, tab, UTF-16, windows-1258, cột số để nguyên', async () => {
  const utf16 = (s) => { const b = Buffer.from(`\ufeff${s}`, 'utf16le'); return new Uint8Array(b); };
  const text = new TextDecoder().decode(csv(f.mb(), { delimiter: '\t' }));
  const files = {
    ',': csv(f.mb()), ';': csv(f.mb(), { delimiter: ';', bom: true, eol: '\n' }), '\t': csv(f.mb(), { delimiter: '\t' }), '|': csv(f.mb(), { delimiter: '|' }),
  };
  for (const [d, bytes] of Object.entries(files)) {
    const r = await parse(bytes);
    assert.equal(r.delimiter, d); expectTx(r, f.MB_EXPECTED); verified(r, 4);
  }
  for (const bytes of [utf16(text), new Uint8Array(Buffer.from(text, 'utf16le')), new TextEncoder().encode(`sep=;\r\n${new TextDecoder().decode(files[';']).slice(1)}`)]) {
    const r = await parse(bytes);
    expectTx(r, f.MB_EXPECTED); verified(r, 4);
  }
  expectTx(await parse(csv(f.bidv())), f.BIDV_EXPECTED);
  // windows-1258: chỉ dùng tiêu đề không dấu và một ký tự có dấu để buộc rơi khỏi UTF-8.
  const old = Buffer.concat([Buffer.from('Ngay,So tien,So du,Noi dung\n01/10/2026,-5000,95000,'), Buffer.from([0xe0]), Buffer.from('\n02/10/2026,1000,96000,b\n')]);
  const r = await parse(new Uint8Array(old));
  expectTx(r, [{ amount: -5000, rawDescription: 'à' }, { amount: 1000 }]);
  assert.equal(r.encoding, 'windows-1258'); assert.deepEqual(checks(r), ['ENCODING_GUESSED']);
});

test('CSV không bọc ngoặc kép quanh "50,000" thì từ chối dòng, không đọc lệch cột', async () => {
  const body = 'Ngày,Nợ,Có,Số dư,Nội dung\n01/10/2026,50,000,,950,000,an trua\n02/10/2026,,20,000,970,000,luong\n';
  const r = await parse(new TextEncoder().encode(body));
  assert.equal(r.transactions.length, 0); assert.equal(r.status, 'mapping');
  assert.deepEqual(new Set(reasons(r)), new Set(['COLUMN_COUNT']));
});

test('ZIP không nén và ZIP dùng data descriptor', async () => {
  for (const zipOptions of [{ store: true }, { descriptor: true }]) {
    const r = await parse(xlsx(f.bidv(), { zipOptions }));
    expectTx(r, f.BIDV_EXPECTED); verified(r, 3);
  }
});

test('thứ tự mới nhất ở trên, và thứ tự trong ngày ngược với thứ tự ngày', async () => {
  let r = await parse(xlsx(f.bidv([...f.BIDV_ROWS].reverse())));
  expectTx(r, [...f.BIDV_EXPECTED].reverse()); verified(r, 3);
  assert.equal(r.balance.order, 'desc');
  const [a, b, c, d] = f.MB_ROWS;
  r = await parse(xlsx(f.mb([c, d, b, a])));
  assert.equal(r.balance.order, 'mixed'); verified(r, 3);
});

test('nhãn cột tiền lạ: suy từ hệ thức số dư', async () => {
  const r = await parse(xlsx([f.tcbSheet({ debitLabel: 'Cột X', creditLabel: 'Cột Y' })]));
  expectTx(r, f.TCB_EXPECTED);
  assert.equal(r.mapping.source, 'inferred'); assert.equal(r.mapping.confidence, 'low');
  assert.equal(r.mapping.columns.debit, 31); assert.equal(r.mapping.columns.credit, 37); assert.equal(r.mapping.columns.code, 21);
  assert.equal(r.status, 'review'); assert.ok(checks(r).includes('COLUMNS_INFERRED'));
});

test('không có tiêu đề nào vẫn suy được khi số dư chứng minh', async () => {
  const rows = [['01/10/2026', 'mua sach', '10,000', null, '90,000'], ['02/10/2026', 'luong thang chin', null, '50,000', '140,000'],
    ['03/10/2026', 'tien dien', '30,000', null, '110,000'], ['04/10/2026', 'tien nuoc', '5,000', null, '105,000']];
  const r = await parse(csv(rows));
  expectTx(r, [{ amount: -10000 }, { amount: 50000, description: 'luong thang chin' }, { amount: -30000 }, { amount: -5000 }]);
  assert.equal(r.mapping.source, 'inferred'); assert.equal(r.status, 'review');
});

test('nhiều sheet: bảng ở sheet hai, đường dẫn lấy từ .rels; sheet ẩn và bảng thừa', async () => {
  const info = { name: 'Thông tin', rows: [['Số tài khoản', '8080808080'], ['Xin chào']] };
  let r = await parse(xlsx([info, { name: 'GD', rows: f.mb().slice(5), path: 'la/bang-ke.xml' }]));
  expectTx(r, f.MB_EXPECTED); verified(r, 4);
  assert.equal(r.mapping.sheet, 1); assert.equal(r.account, '8080808080'); assert.equal(r.preview.length, 2);
  r = await parse(xlsx([{ name: 'Nháp', hidden: true, rows: f.mb() }, { name: 'Thật', rows: f.vcb() }]));
  expectTx(r, f.VCB_EXPECTED);
  assert.deepEqual(r.warnings.find((w) => w.code === 'OTHER_TABLES').sheets, [0]); assert.equal(r.status, 'review');
  expectTx(await parse(xlsx([{ name: 'A', rows: f.mb() }, { name: 'B', rows: f.vcb() }]), { sheet: 0 }), f.MB_EXPECTED);
});

/* ---------- 10.3 ---------- */
test('file bị từ chối có mã lỗi riêng', async () => {
  const good = xlsx(f.mb());
  await fails(new Uint8Array(), 'EMPTY_FILE');
  await fails(ole(['EncryptionInfo', 'EncryptedPackage']), 'PASSWORD_PROTECTED');
  await fails(xlsx(f.mb(), { zipOptions: { encrypted: true } }), 'PASSWORD_PROTECTED');
  await fails(ole(['Workbook']), 'LEGACY_XLS');
  await fails(new TextEncoder().encode('%PDF-1.7\n%âãÏÓ'), 'PDF');
  await fails(good.slice(0, good.length / 2), 'CORRUPT_FILE', { why: 'zip-no-directory' });
  await fails(new TextEncoder().encode('MIME-Version: 1.0\n'), 'UNSUPPORTED_FORMAT', { kind: 'mhtml' });
  await fails(new TextEncoder().encode('<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"></Workbook>'), 'UNSUPPORTED_FORMAT', { kind: 'spreadsheetml' });
  await fails(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]), 'UNSUPPORTED_FORMAT', { kind: 'image' });
  for (const [name, kind] of [['xl/workbook.bin', 'xlsb'], ['word/document.xml', 'docx'], ['a.csv', 'zip']]) await fails(zip([{ name, data: 'x' }]), 'UNSUPPORTED_FORMAT', { kind });
  await fails(xlsx([[null]]), 'EMPTY_FILE');
  const z64 = good.slice(); new DataView(z64.buffer).setUint32(z64.length - 6, 0xffffffff, true);
  await fails(z64, 'ZIP64');
  await fails(new Uint8Array(LIMITS.file + 1), 'TOO_LARGE', { what: 'file', limit: LIMITS.file });
});

test('trình duyệt thiếu deflate-raw', async (t) => {
  t.mock.method(globalThis, 'DecompressionStream', function no() { throw new TypeError('Unsupported'); });
  await fails(xlsx(f.mb()), 'NO_DEFLATE_RAW');
  expectTx(await parse(xlsx(f.mb(), { zipOptions: { store: true } })), f.MB_EXPECTED);
});

test('không phải sao kê: trả lưới xem trước và gợi ý thay vì ném lỗi', async () => {
  const r = await parse(xlsx([['Bảng điểm'], ['Họ tên', 'Toán', 'Văn'], ['Lê Văn An', 8, 9]]));
  assert.equal(r.status, 'mapping'); assert.deepEqual(r.transactions, []);
  assert.deepEqual(r.warnings, [{ code: 'NO_TABLE_FOUND', level: 'check', missing: ['date', 'amount'] }]);
  assert.deepEqual(r.preview[0].rows[2], { row: 3, cells: ['Lê Văn An', '8', '9'] });
});

test('file chữ không phải bảng: báo lỗi có mã thay vì mở màn hình ghép cột', async () => {
  const text = (s) => new TextEncoder().encode(s);
  const junk = {
    'văn xuôi': 'Hôm nay trời đẹp, tôi đi chợ.\nMua rau, cá, thịt, và ít hoa.\nVề nhà nấu ăn.\nBuổi tối đọc sách, nghe nhạc, rồi đi ngủ sớm.\nNgày mai lại đi làm.\n',
    'một dòng': 'xin chào', 'mã nguồn': 'import { a, b } from "x";\nfunction f(a, b, c) {\n  const x = [1, 2, 3, 4];\n  return g(a);\n}\n// hết\nexport default f;\n',
    JSON: JSON.stringify({ name: 'x', list: [1, 2, { a: 'b' }], deep: { x: 1, y: [true, null] } }, null, 2), 'JSON một dòng': '{"a":1,"b":[1,2,3],"c":"x"}',
    'nhật ký': '2026-10-01 10:00:00 INFO start\n2026-10-01 10:00:01 WARN disk, 80% full, retry\n2026-10-01 10:00:02 INFO done\n', markdown: '# Tiêu đề\n\n- một\n- hai, ba\n\nĐoạn văn, có dấu phẩy.\n',
    'danh sách một cột': 'an\nbinh\ncuc\ndung\n', 'tin nhắn': 'TK 101 -50,000VND 05/10/2026. SD 1,000,000VND. ND pho\n\nTK 101 +2,000,000VND 06/10/2026. SD 3,000,000VND\n',
  };
  for (const [name, s] of Object.entries(junk)) await assert.rejects(parse(text(s)), (e) => e.code === 'UNSUPPORTED_FORMAT' && e.detail.kind === 'text', name);
  // Người dùng đã tự ghép cột thì không chặn.
  assert.equal((await parse(text(junk['danh sách một cột']), { mapping: { columns: { date: 0, amount: 1 } } })).status, 'mapping');
});

test('CSV lệch chuẩn nhưng vẫn là bảng thì không bị từ chối', async () => {
  const text = (s) => new TextEncoder().encode(s);
  const odd = {
    'tiêu đề lạ, một giao dịch': 'Bao cao\nMoc,Dien giai,Con so\n01/10/2026,x,"50,000"\n',
    'không tiêu đề, không ngày': 'a,b,c\nd,e,f\n', 'số ô mỗi dòng mỗi khác nhưng có ngày và tiền': 'x\n01/10/2026,"1,000"\n02/10/2026,"2,000",ghi chu\n03/10/2026,"3,000",a,b\n',
    'nhiều dòng thông tin trước bảng': `${'Dong thong tin rat dai khong co dau phan cach\n'.repeat(30)}P;Q;R;S\n1;2;3;4\n5;6;7;8\n`,
    'khai sẵn dấu phân cách': 'sep=;\nmot dong chu\n', 'hai cột': 'Ma,Con so\nA1,5\nA2,6\nA3,7\n', 'chỉ nhận ra vài tên cột': 'Ngày,Nội dung\nhôm qua,mua rau\n',
    'dòng bị thiếu ô cuối': 'c1,c2,c3,c4\n1,2,3,4\n1,2,3\n1,2,3,4\n1,2\n1,2,3,4\n',
  };
  for (const [name, s] of Object.entries(odd)) assert.equal((await parse(text(s))).status, 'mapping', name);
});

test('tiến độ tăng dần tới 1 và không đổi kết quả; huỷ được ở từng giai đoạn', async () => {
  const rows = [['Ngày giao dịch', 'Số tiền ghi nợ', 'Số tiền ghi có', 'Số dư', 'Nội dung']];
  let left = 1e9;
  for (let i = 0; i < 20000; i++) { left -= 1000; rows.push(['01/10/2026', 1000, '', left, `khoản ${i}`]); }
  for (const [name, bytes, stages] of [['xlsx', xlsx(rows), ['unzip', 'cells', 'rows']], ['csv', csv(rows), ['cells', 'rows']]]) {
    const seen = [];
    const r = await parse(bytes, { onProgress: (n, stage) => seen.push([n, stage]) });
    assert.deepEqual(r, await parse(bytes), name);
    assert.ok(seen.length > 10 && seen.length < 200, `${name}: ${seen.length} lần báo`);
    assert.ok(seen.every(([n], i) => n > (seen[i - 1]?.[0] ?? 0)), `${name}: phải tăng dần`);
    assert.equal(seen.at(-1)[0], 1);
    assert.deepEqual([...new Set(seen.map((x) => x[1]))].sort(), [...stages].sort());
    for (const at of [0.01, 0.3, 0.8]) {
      const ctl = new AbortController();
      let last = 0;
      await assert.rejects(parse(bytes, { signal: ctl.signal, onProgress: (n) => { last = n; if (n >= at) ctl.abort(); } }), { name: 'AbortError' });
      assert.ok(last < 1 && last < at + 0.3, `${name} dừng ở ${last}`);
    }
    // Bấm Huỷ từ bên ngoài khi thư viện đang chạy ở cùng luồng.
    const ctl = new AbortController();
    const job = parse(bytes, { signal: ctl.signal });
    setTimeout(() => ctl.abort(), 1);
    await assert.rejects(job, { name: 'AbortError' });
    await assert.rejects(parse(bytes, { signal: AbortSignal.abort() }), { name: 'AbortError' });
  }
  const swapped = [rows[0], ...rows.slice(1, 200).map((x) => [x[0], '', x[1], x[3], x[4]])]; // phải dựng lại nhiều lần: tiến độ vẫn không lùi
  const seen = [];
  await parse(csv(swapped), { onProgress: (n) => seen.push(n) });
  assert.ok(seen.every((n, i) => !i || n > seen[i - 1]) && seen.at(-1) === 1);
});

test('một số dư bị sửa: chỉ ra dòng lệch đầu tiên, không báo sẵn sàng', async () => {
  const rows = f.MB_ROWS.map((r) => [...r]);
  rows[1][5] = '2,950,001';
  const r = await parse(xlsx(f.mb(rows)));
  assert.equal(r.status, 'review'); assert.equal(r.balance.status, 'mismatch');
  assert.deepEqual(r.warnings.find((w) => w.code === 'BALANCE_MISMATCH'), { code: 'BALANCE_MISMATCH', level: 'check', row: 10, expected: 2950000, actual: 2950001 });
});

test('sửa bất kỳ số tiền hay xoá bất kỳ dòng nào đều bị phát hiện', async () => {
  for (const [make, rows, side] of [[f.mb, f.MB_ROWS, [3, 4]], [f.vcb, f.VCB_ROWS, [2, 3]], [f.bidv, f.BIDV_ROWS, [4, 5]]]) {
    for (let i = 0; i < rows.length; i++) {
      const dropped = await parse(xlsx(make(rows.filter((_, k) => k !== i))));
      assert.notEqual(dropped.status, 'ready', `xoá dòng ${i}`);
      const changed = rows.map((r) => [...r]);
      const c = side.find((k) => changed[i][k]);
      changed[i][c] = typeof changed[i][c] === 'number' ? changed[i][c] + 1000 : '999,000';
      assert.notEqual((await parse(xlsx(make(changed)))).status, 'ready', `sửa dòng ${i}`);
    }
  }
});

test('tiêu đề đảo nợ/có thì đổi vai theo số dư và nói ra', async () => {
  const swap = f.vcb(); swap[8] = [...swap[8]]; [swap[8][3], swap[8][4]] = [swap[8][4], swap[8][3]];
  const r = await parse(xlsx(swap));
  expectTx(r, f.VCB_EXPECTED);
  assert.ok(checks(r).includes('DEBIT_CREDIT_SWAPPED')); assert.equal(r.status, 'review');
});

/* ---------- 10.4 ---------- */
test('chống trùng khi chồng kỳ, nhập hai lần và hai ly cà phê', async () => {
  const mk = (month, start) => Array.from({ length: 3 }, (_, i) => [`0${i + 1}/${month}/2026 08:00:00`, `0${i + 1}/${month}/2026`, `FT${month}${i}`, '1,000', null, String(start - 1000 * (i + 1)).replace(/(\d)(?=(\d{3})+$)/g, '$1,'), 'an sang', null]);
  const noPeriod = (rows) => rows.filter((r) => !/^Từ ngày/.test(r[0])); // dữ liệu ở đây nằm ngoài kỳ ghi trong fixture
  const [aug, sep, oct] = [mk('08', 100000), mk('09', 97000), mk('10', 94000)];
  const a = await parse(xlsx(noPeriod(f.mb([...aug, ...sep], { opening: '100,000', closing: '94,000', totals: ['6,000', '0'] }))));
  const b = await parse(csv(noPeriod(f.mb([...sep, ...oct], { opening: '97,000', closing: '91,000', totals: ['6,000', '0'] }))));
  verified(a, 6); verified(b, 6);
  assert.equal(new Set([...a.transactions, ...b.transactions].map((x) => x.key)).size, 9);
  const coffee = [['1', '01/10/2026\n5091 - 1', '30,000', '', '970,000', 'ca phe'], ['2', '01/10/2026\n5091 - 2', '30,000', '', '940,000', 'ca phe']];
  const c = await parse(xlsx(f.vcb(coffee)));
  assert.equal(new Set(c.transactions.map((x) => x.key)).size, 2);
  // Không mã, không số dư: hai dòng y hệt vẫn là hai giao dịch, và nhập lại cho cùng khoá.
  const bare = csv([['Ngày', 'Số tiền', 'Nội dung'], ['01/10/2026', '-30,000', 'ca phe'], ['01/10/2026', '-30,000', 'ca phe']]);
  const [x, y] = [await parse(bare), await parse(bare)];
  assert.equal(new Set(x.transactions.map((k) => k.key)).size, 2);
  assert.deepEqual(x.transactions.map((k) => k.key), y.transactions.map((k) => k.key));
});

/* ---------- Ghép tay và ghi nhớ ---------- */
test('ghép tay từ gợi ý, rồi nhớ theo dấu vân tay', async () => {
  const rows = [['Ngày', 'Ghi', 'Vào', 'Ra'], ['01/10/2026', 'luong', '50,000', null], ['02/10/2026', 'com', null, '20,000']];
  const file = xlsx(rows);
  const first = await parse(file);
  assert.equal(first.status, 'mapping'); assert.deepEqual(first.mapping.numericColumns, [2, 3]); assert.equal(first.mapping.columns.date, 0);
  const mapping = { sheet: 0, headerRows: [1], columns: { date: 0, description: 1, credit: 2, debit: 3 } };
  const r = await parse(file, { mapping });
  expectTx(r, [{ amount: 50000, description: 'luong' }, { amount: -20000 }]);
  assert.equal(r.status, 'review'); assert.equal(r.mapping.source, 'user');
  const again = await parse(xlsx([['Tiêu đề khác'], null, ...rows]), { savedMappings: { [r.mapping.fingerprint]: mapping } });
  expectTx(again, [{ amount: 50000 }, { amount: -20000 }]); assert.equal(again.mapping.source, 'saved');
  for (const [bad, field] of [[{ columns: {} }, 'date'], [{ columns: { date: 0 } }, 'amount'], [{ sheet: 9, columns: {} }, 'sheet'], [{ columns: { date: 0, amount: 0 } }, 'columns'],
    [{ columns: { date: 0, la: 1 } }, 'la'], [{ columns: { date: 0, amount: 1, debit: 2 } }, 'amount'], [{ columns: { date: 0, amount: 1 }, amountSign: 'x' }, 'amountSign']]) {
    await assert.rejects(parse(file, { mapping: bad }), (e) => e.code === 'INVALID_MAPPING' && e.detail.field === field);
  }
});

/* ---------- Chiều tiền ---------- */
test('một cột không dấu: theo cột chiều, theo số dư, hoặc hỏi người dùng', async () => {
  let r = await parse(csv([['Ngày giao dịch', 'Số tiền', 'Nội dung', 'Loại giao dịch'], ['01/10/2026', '50,000', 'a', 'Ghi nợ'], ['02/10/2026', '70,000', 'b', 'Ghi có']]));
  expectTx(r, [{ amount: -50000 }, { amount: 70000 }]); assert.equal(r.status, 'review');
  const balances = [['Ngày', 'Nội dung', 'Số tiền', 'Số dư'], ['01/10/2026', 'a', '50,000', '950,000'], ['02/10/2026', 'b', '70,000', '1,020,000'], ['03/10/2026', 'c', '20,000', '1,000,000']];
  r = await parse(csv([['Số dư đầu kỳ: 1,000,000'], ...balances]));
  expectTx(r, [{ amount: -50000 }, { amount: 70000 }, { amount: -20000 }]); assert.deepEqual(checks(r), ['DIRECTION_FROM_BALANCE']);
  r = await parse(csv(balances)); // không có số dư đầu: dòng đầu không biết chiều
  expectTx(r, [{ amount: 70000 }, { amount: -20000 }]); assert.deepEqual(reasons(r), ['DIRECTION_UNKNOWN']); assert.equal(r.status, 'review');
  const blind = csv([['Ngày', 'Nội dung', 'Số tiền'], ['01/10/2026', 'a', '50,000'], ['02/10/2026', 'b', '70,000']]);
  r = await parse(blind);
  assert.equal(r.status, 'mapping'); assert.equal(r.transactions.length, 0); assert.equal(r.skipped.length, 2);
  r = await parse(blind, { mapping: { headerRows: [1], columns: { date: 0, description: 1, amount: 2 }, amountSign: 'out' } });
  expectTx(r, [{ amount: -50000 }, { amount: -70000 }]);
  // Mọi số tiền bằng nhau, cùng ngày: hai thứ tự cho hai chiều trái ngược nên không đoán.
  r = await parse(csv([['Ngày', 'Nội dung', 'Số tiền', 'Số dư'], ...[900, 850, 800].map((b) => ['01/10/2026', 'a', '50', String(b)])]));
  assert.equal(r.transactions.length, 0); assert.equal(r.status, 'mapping');
});

test('tháng trước ngày: không đọc bừa mà hỏi', async () => {
  const rows = [['Ngày', 'Nội dung', 'Số tiền'], ['10/05/2026', 'a', '-50,000'], ['10/25/2026', 'b', '-70,000']];
  let r = await parse(csv(rows));
  assert.equal(r.status, 'mapping'); assert.ok(checks(r).includes('DATE_ORDER_SUSPECT'));
  r = await parse(csv(rows), { mapping: { headerRows: [1], columns: { date: 0, description: 1, amount: 2 }, dateOrder: 'mdy' } });
  expectTx(r, [{ date: '2026-10-05' }, { date: '2026-10-25' }]);
});

test('dòng đọc không được luôn được báo, không âm thầm mất', async () => {
  const head = ['Ngày', 'Nội dung', 'Nợ', 'Có'];
  const r = await parse(xlsx([head, ['01/10/2026', 'ok', '1,000', null], ['01/10/2026', 'sai số', '1,5', null], ['32/10/2026', 'sai ngày', '1,000', null],
    [null, 'thiếu ngày', '1,000', null], ['02/10/2026', 'hai bên', '1,000', '2,000'], ['02/10/2026', 'lẻ xu', '10.25', null], ['02/10/2026', 'quá lớn', 2e12, null]]));
  expectTx(r, [{ amount: -1000 }]);
  assert.deepEqual(r.warnings.find((w) => w.code === 'ROWS_UNREADABLE').counts, { BAD_AMOUNT: 1, BAD_DATE: 1, NO_DATE: 1, BOTH_SIDES: 1, FRACTIONAL_AMOUNT: 1, AMOUNT_TOO_LARGE: 1 });
  assert.equal(r.status, 'review');
});

test('các trường hợp phụ', async () => {
  const run = async (rows, o) => parse(xlsx(rows, o));
  // Ngoại tệ, phí riêng, ngày tương lai
  let r = await run([['Loại tiền: USD'], ['Ngày', 'Nội dung', 'Nợ', 'Có', 'Phí'], ['01/12/2027', 'a', '1,000', null, '10']]);
  assert.deepEqual(checks(r), ['FOREIGN_CURRENCY', 'FEE_COLUMNS_IGNORED', 'FUTURE_DATES', 'NOT_VERIFIED']);
  // Kỳ không có giao dịch
  r = await parse(xlsx(f.mb([], { closing: '1,000,000', totals: ['0', '0'] })));
  assert.equal(r.status, 'empty');
  // Số dư cuối từng tháng giữa bảng: đọc tiếp vì số dư nối liền
  const [a, b, c, d] = f.MB_ROWS;
  r = await run(f.mb([a, b, ['Số dư cuối kỳ: 2,950,000'], ['Số dư đầu kỳ: 2,950,000'], c, d]));
  expectTx(r, f.MB_EXPECTED); verified(r, 4);
  // Mới nhất ở trên và "Số dư cuối kỳ" nằm ngay dưới tiêu đề
  r = await run([['Ngày', 'Nội dung', 'Nợ', 'Có', 'Số dư'], [null, 'Số dư cuối kỳ', null, null, '80,000'], ['02/10/2026', 'b', '30,000', null, '80,000'], ['01/10/2026', 'a', null, '10,000', '110,000'], [null, 'Số dư đầu kỳ', null, null, '100,000']]);
  expectTx(r, [{ amount: -30000 }, { amount: 10000 }]); verified(r, 2);
  // Mô tả ở dòng riêng dưới giao dịch
  r = await run([['Ngày', 'Số GD', 'Diễn giải', 'Ghi nợ', 'Ghi có', 'Số dư'], ['01-10-26', '7', null, null, '10.000', '60.000'], [null, null, 'TIEN NHA'], ['02-10-26', '8', null, '4.000', null, '56.000'], [null, null, 'MUA SACH']]);
  expectTx(r, [{ description: 'TIEN NHA', date: '2026-10-01' }, { description: 'MUA SACH' }]); verified(r, 1);
  // Ngày gộp dọc cho hai giao dịch
  r = await parse(xlsx([{ name: 'x', merges: ['A2:A3'], rows: [['Ngày', 'Nội dung', 'Nợ', 'Có', 'Số dư'], ['01/10/2026', 'a', '10.000', null, '90.000'], [null, 'b', '20.000', null, '70.000']] }]));
  expectTx(r, [{ amount: -10000 }, { amount: -20000, date: '2026-10-01' }]);
  // Tiêu đề gộp ngang, giá trị nằm lệch trong khoảng gộp
  r = await parse(xlsx([{ name: 'x', merges: ['C1:D1', 'E1:F1'], rows: [['Ngày', 'Nội dung', 'Nợ', null, 'Có', null, 'Số dư'], ['01/10/2026', 'a', null, '10.000', null, null, '90.000'], ['02/10/2026', 'b', null, null, null, '20.000', '110.000']] }]));
  expectTx(r, [{ amount: -10000 }, { amount: 20000 }]); verified(r, 1);
  // Tiêu đề hai tầng "Phát sinh" / "Nợ | Có"
  r = await run([['Ngày', 'Nội dung', 'Phát sinh', null, 'Số dư'], [null, null, 'Nợ', 'Có', null], ['01/10/2026', 'a', '10.000', null, '90.000'], ['02/10/2026', 'b', null, '5.000', '95.000']]);
  expectTx(r, [{ amount: -10000 }, { amount: 5000 }]); verified(r, 1);
  // Tiêu đề tiếng Anh, "No" là số thứ tự
  r = await run([['No', 'Date', 'Description', 'Debit', 'Credit', 'Balance'], ['1', '01/10/2026', 'a', '10.000', null, '90.000'], ['2', '02/10/2026', 'b', null, '5.000', '95.000']]);
  expectTx(r, [{ amount: -10000 }, { amount: 5000 }]); verified(r, 1);
  // Cột nợ ghi số âm
  r = await run([['Ngày', 'Nội dung', 'Nợ', 'Có', 'Số dư'], ['01/10/2026', 'a', '-10.000', null, '90.000'], ['02/10/2026', 'b', null, '5.000', '95.000'], ['03/10/2026', 'c', '-5.000', null, '90.000']]);
  expectTx(r, [{ amount: -10000 }, { amount: 5000 }, { amount: -5000 }]); verified(r, 2);
});

/* ---------- Giá trị ---------- */
test('đọc số tiền', () => {
  const ok = { '150,000': 150000, '150.000': 150000, '150,000.00': 150000, '1.234.567,89': 1234567.89, '500,000 VND': 500000, '-65,000': -65000, '- 65.000 đ': -65000, '+1,000': 1000, '(50,000)': -50000, '50,000-': -50000,
    19: 19, 200019: 200019, '1 500 000': 1500000, '1\u00a0500\u00a0000': 1500000, '150,00': 150, '0.00': 0, '150000.0': 150000, '-': 0, '': 0, '0': 0, 'VND 1,500': 1500, '\u22121,000': -1000, '50.000₫': 50000 };
  for (const [text, want] of Object.entries(ok)) { const a = parseAmount(text); assert.equal(a.error, undefined, text); assert.equal(a.cents, Math.round(want * 100), text); }
  for (const text of ['1,5', '12,34,567', '1.234,567', '0.500', '1,234,56', 'abc', '1e5', '10 USD', '1,2345', '--5', '1.500.00,00', '01/10/2026', '99999999999999999']) assert.ok(parseAmount(text).error, text);
  assert.equal(parseAmount(150000.00000000003).cents, 15000000);
  assert.ok(parseAmount(NaN).error); assert.ok(parseAmount(1.2345).error);
});

test('đọc ngày', () => {
  const ok = { '01/10/2026': ['2026-10-01', null, ''], '1-2-26': ['2026-02-01', null, ''], '01/10/2026\n5091 - 1': ['2026-10-01', null, '5091 - 1'], '29/02/2024 7:05': ['2024-02-29', '07:05:00', ''],
    '2026-10-01T08:09:10': ['2026-10-01', '08:09:10', ''], '08:00 01/10/2026': ['2026-10-01', '08:00:00', ''], '01.10.2026': ['2026-10-01', null, ''], '01-Oct-2026': ['2026-10-01', null, ''],
    '01/10/2026 12:30 AM': ['2026-10-01', '00:30:00', ''], '01/10/2026 00:00:00': ['2026-10-01', '00:00:00', ''] };
  for (const [text, [date, time, rest]] of Object.entries(ok)) { const d = parseDate(text); assert.deepEqual([d?.date, d?.time, d?.rest], [date, time, rest], text); }
  for (const text of ['29/02/2026', '32/01/2026', '01/10', '01/10/20265', 'Ngày 01/10/2026', '1.500', '10/2026', '']) assert.equal(parseDate(text)?.date ?? null, null, text);
  assert.equal(parseDate('10/25/2026').swapped, true);
});

/* ---------- Sao kê sinh ngẫu nhiên ---------- */
test('800 bố cục ngẫu nhiên: đọc đúng từng đồng, và không bao giờ "sẵn sàng" với dữ liệu sai', async () => {
  let seed = 99;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n, pick = (list) => list[rnd(list.length)];
  let ready = 0;
  for (let round = 0; round < 800; round++) {
    const sep = pick([',', '.', ' ', '']), dec = sep === '' || rnd(3) ? '' : sep === ',' ? '.00' : ',00';
    const money = (n) => (n < 0 ? '-' : '') + String(Math.abs(n)).replace(/(\d)(?=(\d{3})+$)/g, `$1${sep}`) + dec;
    const numeric = rnd(4) === 0, show = (n) => (numeric ? n : money(n));
    const blank = pick([null, 0, '-', '0']), oneColumn = rnd(3) === 0, desc = rnd(2) === 0, n = 2 + rnd(12), open = 5e6 + rnd(1e6);
    let left = open;
    const truth = Array.from({ length: n }, (_, i) => {
      const amount = (rnd(3) ? -1 : 1) * (1 + rnd(200000));
      left += amount;
      return { date: `2026-${String(1 + Math.floor(i / 4)).padStart(2, '0')}-${String(3 + (i % 4) * 7).padStart(2, '0')}`, amount, balance: left, code: `FT${round}X${i}` };
    });
    if (oneColumn && truth.every((x) => x.amount > 0)) continue;
    const columns = [
      ['date', pick(['Ngày', 'Ngày giao dịch', 'Transaction date', 'NGÀY GD', 'Ngày\nDate']), (x) => x.date.split('-').reverse().join('/')],
      ['date2', 'Ngày hiệu lực', () => '28/12/2025'],
      ['code', pick(['Số bút toán', 'Số GD', 'Reference No.', 'Số chứng từ']), (x) => x.code],
      ['balance', pick(['Số dư', 'Balance', 'Số dư lũy kế', 'Số dư (VND)']), (x) => show(x.balance)],
      ['description', pick(['Nội dung', 'Diễn giải', 'Description', 'Mô tả']), () => pick(['tien nha', 'Có 2 người', 'tổng kết', 'số dư ví', '01/01/2020', 'nợ cũ 50,000'])],
      ...(oneColumn ? [['amount', pick(['Số tiền', 'Amount', 'Số tiền GD']), (x) => show(x.amount)]] : [
        ['debit', pick(['Nợ', 'Phát sinh nợ', 'Debit', 'Số tiền ghi nợ/\nDebit', 'Tiền ra']), (x) => (x.amount < 0 ? show(-x.amount) : blank)],
        ['credit', pick(['Có', 'Phát sinh có', 'Credit', 'Số tiền ghi có/\nCredit', 'Tiền vào']), (x) => (x.amount > 0 ? show(x.amount) : blank)]]),
    ].filter(([role]) => !['date2', 'code'].includes(role) || rnd(2)).sort(() => rnd(3) - 1);
    // "Nợ" không dấu mà đứng một mình thì nhập nhằng; cặp nhãn ở đây luôn có dấu hoặc có chữ rõ.
    const order = desc ? [...truth].reverse() : truth;
    const damage = rnd(3) === 0 && n > 3 ? 1 + rnd(n - 2) : -1;
    const body = order.map((x, i) => columns.map(([role, , get]) => (i === damage && ['amount', 'debit', 'credit'].includes(role) ? get({ ...x, amount: x.amount * 10 }) : get(x))));
    const rows = [['SAO KÊ'], [`Số dư đầu kỳ: ${money(open)}`], columns.map((c) => c[1]), ...body];
    const r = await parse(rnd(2) || numeric ? xlsx(rows) : csv(rows, { delimiter: pick([',', ';', '\t']) }));
    const note = JSON.stringify([rows, r.status, r.warnings, r.balance, r.mapping.columns]).slice(0, 4000);
    if (damage >= 0) { assert.notEqual(r.status, 'ready', note); continue; }
    assert.equal(r.status, 'ready', note); ready++;
    assert.deepEqual(r.transactions.map((x) => [x.date, x.amount, x.balance]), order.map((x) => [x.date, x.amount, x.balance]), note);
  }
  assert.ok(ready > 400);
});
