// Tấn công bộ đọc: file hỏng, file dối, file khổng lồ. Mọi lỗi phải có mã và không được là INTERNAL.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { LIMITS, parseStatement } from '../public/js/statement/index.js';
import { assertScales } from './scaling.mjs';
import * as f from './statement-fixtures.mjs';
import { FakeDOMParser, csv, xlsx, zip } from './statement-files.mjs';

const enc = new TextEncoder();
const CODES = new Set(['EMPTY_FILE', 'TOO_LARGE', 'PASSWORD_PROTECTED', 'LEGACY_XLS', 'PDF', 'UNSUPPORTED_FORMAT', 'ZIP64', 'NO_DEFLATE_RAW', 'NO_HTML_PARSER', 'CORRUPT_FILE', 'INVALID_MAPPING']);
let seed = 20261223;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;

async function survive(bytes, note = '') {
  try {
    const r = await parseStatement(bytes, { DOMParser: FakeDOMParser, today: '2026-12-23' });
    assert.ok(['ready', 'review', 'mapping', 'empty'].includes(r.status));
    for (const x of r.transactions) assert.ok(Number.isSafeInteger(x.amount) && x.amount && /^\d{4}-\d\d-\d\d$/.test(x.date), note);
    JSON.stringify(r);
    return r;
  } catch (e) {
    assert.ok(CODES.has(e.code), `${note}: ${e.code} ${e.cause?.stack ?? e.stack}`);
    return e;
  }
}
const book = (sheetXml, extra = []) => {
  const HEAD = '<?xml version="1.0"?>';
  return zip([
    { name: 'xl/workbook.xml', data: `${HEAD}<workbook xmlns:r="r"><sheets><sheet name="a" r:id="rId1"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${HEAD}<Relationships><Relationship Id="rId1" Type="x/worksheet" Target="s.xml"/></Relationships>` },
    { name: 'xl/s.xml', data: sheetXml }, ...extra,
  ]);
};

test('cắt cụt ở mọi vị trí', async () => {
  const good = xlsx(f.mb());
  for (let n = 0; n < good.length; n += 37) assert.ok((await survive(good.slice(0, n), `cắt ${n}`)).code, `cắt ${n} phải bị từ chối`);
  const text = csv(f.mb());
  for (let n = 1; n < text.length; n += 13) {
    const r = await survive(text.slice(0, n), `csv cắt ${n}`);
    for (const [i, x] of (r.transactions ?? []).entries()) if (r.status === 'ready') assert.equal(x.amount, f.MB_EXPECTED[i].amount);
  }
});

test('lật byte: hoặc từ chối, hoặc ra đúng kết quả cũ', async () => {
  const good = xlsx(f.mb()), want = f.MB_EXPECTED.map((x) => x.amount).join();
  for (let i = 0; i < 400; i++) {
    const b = good.slice();
    b[rnd(b.length)] ^= 1 + rnd(255);
    const r = await survive(b, 'lật byte');
    if (r.transactions && r.status === 'ready') assert.equal(r.transactions.map((x) => x.amount).join(), want);
  }
});

test('ZIP dối kích thước, CRC, và bom nén', async () => {
  const one = (lie, data = 'x'.repeat(1000)) => zip([{ name: 'xl/workbook.xml', data, lie }]);
  assert.equal((await survive(one({ size: 10 }))).detail.why, 'zip-size');
  assert.equal((await survive(one({ size: 2000 }))).detail.why, 'zip-size');
  assert.equal((await survive(one({ crc: 1 }))).detail.why, 'zip-crc');
  assert.equal((await survive(one({ packed: 5 }))).code, 'CORRUPT_FILE');
  assert.equal((await survive(one({ packed: 1e9 }))).detail.why, 'zip-entry-range');
  assert.equal((await survive(one({ size: 3e9 }))).code, 'TOO_LARGE');
  // 300 MB số 0 nén còn ~300 KB; khai đúng thì chặn trước khi giải nén, khai dối thì dừng ngay khi vượt.
  const MB = 1024 * 1024;
  const bomb = deflateRawSync(new Uint8Array(300 * MB)), little = deflateRawSync(new Uint8Array(75 * MB));
  const open = (packed, size) => () => survive(zip([{ name: 'xl/workbook.xml', data: '', packed, lie: { size, packed: packed.length } }]));
  await assertScales('bom nén khai dối: dừng ngay khi vượt', open(little, 1000), open(bomb, 1000), { limit: 3 });
  for (const size of [300 * MB, 1000]) {
    const before = process.memoryUsage().arrayBuffers;
    const e = await open(bomb, size)();
    assert.equal(e.code, size === 1000 ? 'CORRUPT_FILE' : 'TOO_LARGE');
    assert.ok(process.memoryUsage().arrayBuffers - before < 60e6);
  }
  // Nhiều mục cộng lại vượt giới hạn
  const half = new Uint8Array(LIMITS.unzipped * 0.6);
  assert.equal((await survive(zip([{ name: 'xl/workbook.xml', data: '<workbook xmlns:r="r"><sheets><sheet name="a" r:id="a"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<R><Relationship Id="a" Type="/worksheet" Target="a.xml"/></R>' },
    { name: 'xl/sharedStrings.xml', data: Buffer.concat([Buffer.from('<sst>'), Buffer.alloc(half.length, 32), Buffer.from('</sst>')]) },
    { name: 'xl/a.xml', data: half }]))).code, 'TOO_LARGE');
  assert.equal((await survive(zip(Array.from({ length: LIMITS.entries + 1 }, (_, i) => ({ name: `f${i}`, data: '' }))))).detail.what, 'entries');
});

test('XML dị dạng', async () => {
  const s = (rows) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
  for (const xml of ['', '<', '<worksheet', '<worksheet a="', '<worksheet>', '<a></b>', '<!DOCTYPE x [<!ENTITY a "b">]><worksheet/>', '<a>'.repeat(100), '<!-- ', '<a><![CDATA[', '< a/>', '</a>',
    s('<row r="0"/>'), s('<row r="x"/>'), s('<row><c r="??"><v>1</v></c></row>'), s('<row><c t="s"><v>5</v></c></row>')]) {
    assert.equal((await survive(book(xml), xml.slice(0, 40))).code, 'CORRUPT_FILE', xml.slice(0, 60));
  }
  for (const xml of [s('<row r="1"><c r="XFD1"><v>1</v></c><c r="A1" t="inlineStr"><is><t>&#0;&#x110000;&bad;&amp;</t></is></c></row>'), s('<c r="A1"><v>1</v></c><row><c><v>1</v></c></row>'),
    s('<row r="5"><c r="A5"><v>1</v></c></row><row r="2"><c r="A2"><v>2</v></c></row>'), s('<row><c><v>1e999</v></c><c t="d"><v>2026-10-01</v></c><c t="zzz"><v>-0</v></c></row>'), `\ufeff${s('<row><c><v>1</v></c></row>')}`]) {
    assert.ok((await survive(book(xml))).status, xml);
  }
  const sheets = Array.from({ length: LIMITS.sheets + 1 }, (_, i) => ({ name: `s${i}`, rows: [['a']] }));
  assert.equal((await survive(xlsx(sheets))).detail.what, 'sheets');
});

test('ô cực dài và chuỗi gây lùi biểu thức', async () => {
  const long = ['a'.repeat(3e6), ' '.repeat(1e6), '1,'.repeat(1e6), 'MBVCB.1.' + '.'.repeat(1e6), '-'.repeat(1e6), 'CT tu ' + ' toi'.repeat(5e5), 'DEN: '.repeat(3e5), '01/10/2026 ' + '\n'.repeat(1e6), '('.repeat(1e6), '"'.repeat(1e6 + 1)];
  const run = async (s) => {
    const head = ['Ngày', 'Nội dung', 'Nợ', 'Có', 'Số dư'];
    const rows = [[s], head, ['01/10/2026', s, '1,000', null, '9,000'], [s, s, s, s, s], ['02/10/2026', 'b', '1,000', null, '8,000']];
    const r = await survive(xlsx(rows));
    assert.ok(r.transactions.length >= 2, s.slice(0, 10));
    await survive(csv(rows)); await survive(enc.encode(s)); await survive(f.html(rows));
  };
  for (const s of long) await assertScales(JSON.stringify(s.slice(0, 10)), () => run(s.slice(0, s.length / 4)), () => run(s));
});

test('đầu vào ngẫu nhiên', async () => {
  const heads = [[], [0x50, 0x4b, 3, 4], [0xd0, 0xcf, 0x11, 0xe0], [0x3c], [0xef, 0xbb, 0xbf], [0xff, 0xfe], [0xfe, 0xff], [0x25, 0x50, 0x44, 0x46]];
  for (let i = 0; i < 2000; i++) await survive(Uint8Array.from([...heads[rnd(heads.length)], ...Array.from({ length: rnd(400) }, () => rnd(256))]), 'byte ngẫu nhiên');
  const bits = ['Ngày', 'Nợ', 'Có', 'Số tiền', 'Số dư', 'Nội dung', '01/10/2026', '13/13/2026', '1,000', '-5.000', '0', '', '', 'a', '"', ';', ',', '\t', '\n', '\n', 'Số dư cuối kỳ', 'Tổng', '1,5', '9'.repeat(30), '=', '<td>', '\0', '\r', '46000'];
  for (let i = 0; i < 4000; i++) await survive(enc.encode(Array.from({ length: rnd(120) }, () => bits[rnd(bits.length)] + (rnd(2) ? ',' : '')).join('')), 'chữ ngẫu nhiên');
  // Lưới ngẫu nhiên dựng từ mảnh sao kê thật dạng: chạm sâu hơn vào phần ghép cột.
  for (let i = 0; i < 400; i++) {
    const width = 2 + rnd(8);
    const grid = Array.from({ length: 2 + rnd(12) }, () => Array.from({ length: width }, () => { const v = bits[rnd(bits.length)]; return rnd(9) ? v : rnd(60000); }));
    await survive(xlsx(grid.map((r) => r.map((v) => (typeof v === 'string' ? v.replace(/\0/g, '') : v)))), 'lưới ngẫu nhiên');
  }
});

test('file lớn: 200.000 dòng', async (t) => {
  const N = 200_000, HEAD = 2, money = (n) => String(n).replace(/(\d)(?=(\d{3})+$)/g, '$1,');
  const rows = [['Số dư đầu kỳ: 9,000,000,000'], ['Ngày giao dịch', 'Số bút toán', 'Phát sinh nợ', 'Phát sinh có', 'Số dư', 'Nội dung', 'Đối tác']];
  let left = 9e9, sum = 0;
  for (let i = 0; i < N; i++) {
    const a = 1000 + (i * 7919) % 90000, inc = i % 3 === 0;
    left += inc ? a : -a; sum += inc ? a : -a;
    rows.push([`${String(1 + (i * 28 / N | 0)).padStart(2, '0')}/09/2026 08:00:00`, `FT${i}`, inc ? null : money(a), inc ? money(a) : null, money(left), `MBVCB.${i}.222.tien an ${i % 500}.CT tu 1010101010 TRAN THI BINH toi 0909090909 LE VAN AN tai MB`, i % 2 ? `NGUYEN ${i % 900}` : null]);
  }
  for (const [name, make] of [['csv', csv], ['xlsx', xlsx]]) {
    const read = (list) => { const bytes = make(list); return () => parseStatement(bytes, { today: '2026-12-23' }); };
    const whole = read(rows);
    const started = performance.now();
    const r = await whole();
    t.diagnostic(`${name}: ${(performance.now() - started).toFixed(0)} ms`);
    await assertScales(`${name} 50.000 và 200.000 dòng`, read(rows.slice(0, HEAD + N / 4)), whole);
    assert.equal(r.transactions.length, N); assert.equal(r.status, 'ready'); assert.equal(r.balance.checked, N);
    assert.equal(r.transactions.reduce((s, x) => s + x.amount, 0), sum);
    assert.equal(new Set(r.transactions.map((x) => x.key)).size, N);
  }
  // Rất nhiều dòng rác và không có tiêu đề
  const junk = Array.from({ length: N }, (_, i) => [i, i * 3, i * 7, 'x', i % 11]);
  const started = performance.now();
  assert.equal((await parseStatement(csv(junk))).status, 'mapping');
  t.diagnostic(`rác: ${(performance.now() - started).toFixed(0)} ms`);
  const wide = Array.from({ length: LIMITS.rows + 1 }, () => ['a']);
  await assert.rejects(parseStatement(csv(wide)), (e) => e.code === 'TOO_LARGE' && e.detail.what === 'rows');
});
