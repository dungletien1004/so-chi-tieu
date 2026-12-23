import assert from 'node:assert/strict';
import { it } from 'node:test';
import { escapeFormula, parseCsv, stringifyCsv, unescapeFormula } from '../server/csv.js';

const cells = (text) => parseCsv(text).map((r) => r.cells);

it('parse: BOM, CRLF/LF/CR, ô rỗng, dòng trống', () => {
  assert.deepEqual(cells('\ufeffa,b\r\n1,\r\n\r\n,2\n3,4\r5,6'), [['a', 'b'], ['1', ''], ['', '2'], ['3', '4'], ['5', '6']]);
  assert.deepEqual(cells(''), []);
  assert.deepEqual(cells('""'), [['']]);
  assert.deepEqual(cells('a,'), [['a', '']]);
});

it('parse: ngoặc kép, dấu phẩy, xuống dòng trong ô và số dòng', () => {
  const records = parseCsv('"a ""b"", c","x\r\ny"\r\nz,5" ống');
  assert.deepEqual(records.map((r) => r.cells), [['a "b", c', 'x\r\ny'], ['z', '5" ống']]);
  assert.deepEqual(records.map((r) => r.line), [1, 3]);
});

it('parse: báo lỗi mà không nuốt các dòng sau', () => {
  const records = parseCsv('"a"b,c\n"hở,1\nok,2');
  assert.deepEqual(records.map((r) => [r.line, Boolean(r.error)]), [[1, true], [2, true], [3, false]]);
  assert.deepEqual(records[2].cells, ['ok', '2']);
});

it('escape công thức luôn đảo ngược được', () => {
  for (const s of ['', 'a', '=1', '+1', '-1', '@x', '\tx', "'=1", "''=1", "'a", "'", "''"]) {
    assert.equal(unescapeFormula(escapeFormula(s)), s);
    assert.doesNotMatch(escapeFormula(s), /^[=+\-@\t\r\n]/);
  }
});

it('stringify rồi parse cho lại dữ liệu gốc', () => {
  const rows = [['a', 'b"c'], [' trước', 'sau '], ['x,y', 'm\nn\r\np']];
  assert.deepEqual(cells(stringifyCsv(rows)), rows);
});

it('parse: ngoặc kép hỏng "nuốt" nhiều dòng thì chỉ bỏ dòng hỏng', () => {
  const records = parseCsv('1,"hở\n2,tốt\n3,"có, phẩy"\n4,"nhiều\ndòng"\n5,cuối');
  assert.deepEqual(records.map((r) => [r.line, r.error ? null : r.cells]), [
    [1, null], [2, ['2', 'tốt']], [3, ['3', 'có, phẩy']], [4, ['4', 'nhiều\ndòng']], [6, ['5', 'cuối']],
  ]);
});

it('parse: thời gian tuyến tính với đầu vào hỏng', () => {
  const lines = 50_000;
  const started = performance.now();
  // Mỗi dòng bị cắt mất dấu " ở hai đầu: dòng nào cũng mở một ô kéo dài tới hết file.
  const records = parseCsv('2024-01-01","expense","Khác","5","note\n'.repeat(lines));
  assert.equal(records.length, lines);
  assert.ok(records.every((r, i) => r.error && r.line === i + 1));
  assert.ok(performance.now() - started < 10_000);
});
