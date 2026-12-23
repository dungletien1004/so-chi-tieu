# Thư viện đọc sao kê — tài liệu cho người nối giao diện

Mã nguồn: `public/js/statement/`. Test: `test-frontend/statement*.test.mjs`. Nghiên cứu về định dạng file: `docs/research/sao-ke-ngan-hang.md`.

Thư viện nhận byte của file, trả về giao dịch đã chuẩn hoá kèm bằng chứng đối chiếu. Thư viện không lưu gì, không gọi mạng và không chứa câu chữ giao diện: mọi lỗi, cảnh báo, lý do đều là mã. Giao diện dịch mã sang vi/en (gợi ý ở mục 7).

**Nguyên tắc:** sai ở đây là sai số tiền trong sổ của người dùng. Giao diện phải luôn cho xem trước, và không được tự nhập khi `status` khác `ready`.

## 1. API công khai

```js
import {
  parseStatement, parseBankMessage, parseBankMessages, dedupeKey,
  StatementError, LIMITS, ROLES,
} from './statement/index.js';

const result = await parseStatement(bytes, options);
```

`bytes` là `Uint8Array` hoặc `ArrayBuffer`. Hàm hoặc trả kết quả (mục 2), hoặc ném `StatementError` (mục 3).

| Tuỳ chọn | Ý nghĩa |
|---|---|
| `fileName` | Chỉ dùng để đoán ngân hàng. Định dạng luôn nhận theo byte đầu. |
| `account` | Chuỗi thay cho số tài khoản đọc được trong file. Đi vào `result.account` và khoá chống trùng. |
| `sheet` | Chỉ xét sheet có chỉ số này (từ 0). |
| `mapping` | Cách ghép cột người dùng chọn. Khi có, thư viện không tự dò và không tự sửa. |
| `savedMappings` | `{ [fingerprint]: { columns, amountSign?, dateOrder? } }`. Tiêu đề trùng dấu vân tay thì dùng lại. Được bỏ qua khi có `mapping`. |
| `today` | `YYYY-MM-DD`, để phát hiện ngày ở tương lai. Mặc định là hôm nay theo UTC. |
| `DOMParser` | Lớp thay thế, chỉ cần khi test. |
| `onProgress` | `(phần, giai đoạn)`: `phần` là ước lượng từ 0 tới 1, chỉ tăng; `giai đoạn` là `unzip` (giải nén), `cells` (đọc ô) hoặc `rows` (dựng giao dịch). Lần cuối luôn là 1 khi thành công. |
| `signal` | `AbortSignal`. Bị huỷ thì hàm ném `signal.reason` (thường là `AbortError`), không phải `StatementError`. |

Có `onProgress` hoặc `signal` thì thư viện nghỉ một nhịp sau mỗi khoảng 40 ms, nên chạy ở luồng chính vẫn bấm được nút Huỷ. Riêng ruột HTML: `DOMParser` chạy một mạch nên chỉ dừng được sau khi nó xong.

**`mapping`:** `{ sheet?, headerRows?, firstRow?, columns, amountSign?, dateOrder? }`

- `sheet`: chỉ số từ 0, mặc định 0.
- `headerRows`: mảng số dòng tiêu đề, ví dụ `[7, 8]`. Thiếu thì không có `fingerprint` nên không nhớ được.
- `firstRow`: dòng dữ liệu đầu tiên. Thiếu thì là dòng ngay sau tiêu đề.
- `columns`: `{ vai trò: chỉ số cột }`. Bắt buộc có `date`, và **hoặc** `amount`, **hoặc** `debit`/`credit` (một hay cả hai). Không được có cả hai kiểu. Vai trò nào không dùng thì bỏ hoặc để `null`.
- `amountSign`: chỉ có tác dụng với cột `amount`.
  - `auto` (mặc định): tự xác định, không chắc thì hỏi.
  - `signed`: dấu trong file là đúng, số dương là tiền vào.
  - `inverted`: ngược lại, số dương là tiền ra.
  - `in` / `out`: mọi dòng đều là tiền vào / tiền ra.
- `dateOrder`: `dmy` (mặc định) hoặc `mdy`.

**Cách đánh số:** số dòng (`row`, `headerRows`, `firstRow`) là số dòng thật trong Excel, từ 1. Chỉ số cột và sheet tính từ 0. Với CSV, dòng là thứ tự bản ghi; với HTML, là thứ tự `<tr>` tính qua mọi bảng.

**Vai trò cột (`ROLES`):** `date`, `date2` (ngày phụ), `time`, `balance`, `debit`, `credit`, `direction` (cột ghi nợ/có bằng chữ), `amount`, `description`, `description2`, `counterparty`, `counterpartyBank`, `counterpartyAccount`, `fromName`, `toName`, `fromAccount`, `toAccount`, `code`, `status`, `type`, `fee`, `index`. Màn hình ghép tay chỉ cần cho chọn: `date`, `debit`, `credit`, `amount`, `balance`, `description`, `counterparty`, `code`.

**Giới hạn (`LIMITS`):** 30 MB mỗi file, 160 MB sau giải nén, 1.000 mục ZIP, 50 sheet, 400.000 dòng, 12 triệu ô, 256 cột, 1.000 tỷ đồng mỗi giao dịch.

## 2. Kết quả của `parseStatement`

| `status` | Nghĩa | Giao diện nên làm |
|---|---|---|
| `ready` | Đã đối chiếu khớp, không có cảnh báo mức `check` | Cho xem trước, nút nhập là hành động chính |
| `review` | Đọc được nhưng có điểm cần người dùng xem | Hiện cảnh báo trước bảng xem trước, yêu cầu xác nhận |
| `mapping` | Cần ghép cột tay. `transactions` có thể rỗng hoặc chỉ là bản tạm | Mở màn hình ghép cột, điền sẵn từ `mapping`. Không được nhập `transactions` của kết quả này |
| `empty` | Có bảng nhưng kỳ này không có giao dịch | Báo và dừng |

```js
{
  status, format /* xlsx|csv|html */, encoding, delimiter,
  bank,      // vietcombank|techcombank|mb|bidv|vietinbank|agribank|tpbank|vpbank|sacombank|momo|acb|null; chỉ để hiển thị
  account,   // số tài khoản đọc được, có thể bị che bằng x hoặc *, hoặc null
  currency,  // 'VND', mã khác, 'OTHER' (có ngoại tệ nhưng không rõ), hoặc null
  period: { from, to } | null,
  transactions: [{
    row, date /* YYYY-MM-DD */, time /* HH:MM:SS | null */,
    amount,           // số nguyên, âm là tiền ra
    description,      // đã làm sạch, để hiển thị
    rawDescription,   // nguyên văn
    counterparty, code, type, // '' khi không có
    balance,          // số dư sau giao dịch | null
    key,              // khoá chống trùng
  }],
  mapping: {
    sheet, sheetName, headerRows, firstRow, columns, amountSign, dateOrder,
    source,           // header | inferred | user | saved | suggested
    confidence,       // high | medium | low | user | none
    fingerprint,      // null khi không có dòng tiêu đề
    numericColumns,   // chỉ có khi source = suggested: các cột trông như tiền
  },
  balance: {
    status,           // verified | partial | mismatch | unverified
    method,           // chain (từng dòng) | totals (dòng tổng) | summary (số dư đầu/cuối kỳ) | null
    order,            // asc | desc (mới nhất ở trên) | mixed | null
    checked, matched, firstMismatch: { row, expected, actual } | null,
    opening, closing, closingMatches, totals: { debit, credit } | null, totalsMatch,
    reason,           // NO_BALANCE_COLUMN | TOO_FEW_ROWS | MIXED_WALLETS | NO_ROWS | NO_TABLE | BALANCE_GAPS | null
  },
  warnings: [{ code, level /* info | check */, ...tham số }],
  skipped: [{ row, reason, cells }], skippedCount,
  preview: [{ index, name, hidden, rowCount, columnCount, rows: [{ row, cells }] }],
}
```

- `preview` có tối đa 10 sheet, 80 dòng và 60 cột mỗi sheet; ô bị cắt ở 160 ký tự.
- `skipped` giữ chi tiết khoảng 5.000 dòng; `skippedCount` là tổng số thật.
- Có thể truyền lại `result.mapping` vào `options.mapping` khi nó đã đủ cột. Khi người dùng đổi `headerRows`, phải bỏ `firstRow` cũ.

## 3. Mã lỗi

`StatementError` có `name === 'StatementError'`, `code`, `detail`, và `cause` nếu có.

| `code` | Khi nào | `detail` |
|---|---|---|
| `EMPTY_FILE` | File 0 byte hoặc không có ô nào | |
| `TOO_LARGE` | Vượt `LIMITS` | `what`: `file`, `unzipped`, `entries`, `sheets`, `rows`, `cells`; `limit` |
| `PASSWORD_PROTECTED` | XLSX mã hoá hoặc ZIP đặt mật khẩu | |
| `LEGACY_XLS` | `.xls` nhị phân (Excel 97–2003) | |
| `PDF` | File PDF | |
| `UNSUPPORTED_FORMAT` | Định dạng khác | `kind`: `xlsb`, `ods`, `docx`, `zip`, `spreadsheetml`, `mhtml`, `image`, `text`, `unknown` |
| `ZIP64` | ZIP64 | |
| `NO_DEFLATE_RAW` | Trình duyệt không giải nén được | |
| `NO_HTML_PARSER` | Không có `DOMParser` (Web Worker) | |
| `CORRUPT_FILE` | File hỏng, cắt cụt, sai CRC | `why`: mã gỡ lỗi, không hiện cho người dùng |
| `INVALID_MAPPING` | `mapping` hoặc `savedMappings` không dùng được | `field` |
| `INTERNAL` | Lỗi lập trình | xem `cause` |

**`kind: 'text'`:** file chữ không giống bảng. Chỉ báo khi **không** nhận ra gì cả: không có dòng `sep=`, không dòng tiêu đề nào có từ hai tên cột quen, số dư không giúp suy ra cột, không dòng nào có cả ngày lẫn số tiền, và không có số ô nào lặp lại đủ nhiều (từ 2 dòng và nửa số dòng; nếu chỉ có hai ô thì từ 3 dòng và 80%). Có một trong các dấu hiệu đó thì vẫn trả `mapping` như trước. Không áp dụng khi truyền `mapping`.

## 4. Cảnh báo

Mức `info` không ảnh hưởng `status`. Mức `check` làm kết quả không thể là `ready`.

| Nhóm | `code` | Tham số | Nghĩa |
|---|---|---|---|
| Đối chiếu | `BALANCE_MISMATCH` | `row, expected, actual` | Dòng đầu tiên có số dư không nối với dòng trước |
| | `CLOSING_MISMATCH` | `closing` | Không khớp số dư cuối kỳ |
| | `TOTALS_MISMATCH` | `totals` | Không khớp dòng tổng của file |
| | `NOT_VERIFIED` | `reason`, `count` | Không có gì để đối chiếu; `BALANCE_GAPS`: `count` dòng nằm ngoài chuỗi số dư nên chưa được kiểm (khi đó `balance.status` là `partial`) |
| | `BALANCE_UNREADABLE` | `count` | Có ô số dư không đọc được |
| Ghép cột | `NO_TABLE_FOUND` | `missing`: `date`, `amount` | Không tự tìm được bảng |
| | `COLUMNS_INFERRED` | | Cột tiền được suy từ số dư, không phải từ tiêu đề |
| | `DEBIT_CREDIT_SWAPPED` | | Số dư cho thấy nhãn nợ/có bị đảo; đã đổi lại |
| | `SIGN_INVERTED` | | Số dư cho thấy dấu bị đảo; đã đổi lại |
| | `DIRECTION_FROM_BALANCE` | `count` | Chiều tiền suy từ biến động số dư |
| | `OTHER_TABLES` | `sheets` | Còn bảng giao dịch khác chưa đọc. Nếu `sheets` chứa chính `mapping.sheet` thì bảng đó nằm cùng sheet, thường là tài khoản thứ hai |
| | `NEGATIVE_IN_COLUMN` | | Cột nợ/có lẫn số âm, coi là bút toán đảo |
| | `FEE_COLUMNS_IGNORED` | `columns, count` | Có cột phí/thuế riêng, chưa cộng vào số tiền |
| Dòng | `ROWS_UNREADABLE` | `counts`: `{ lý do: số dòng }` | Có dòng giống giao dịch nhưng không đọc được |
| | `ROWS_AFTER_END` | `count` | Có dòng giống giao dịch nằm sau số dư cuối kỳ. Mức `info` hoặc `check` |
| | `NO_TRANSACTIONS` | | Không có giao dịch nào |
| | `STATUS_SKIPPED` | `count, values` | Đã bỏ giao dịch không thành công (`info`) |
| | `STATUS_UNKNOWN` | `values` | Đã bỏ dòng có trạng thái lạ |
| | `POSSIBLE_INTERNAL_PAIR` | `row` | MoMo: có thể là hai mặt của một lần chuyển với Túi Thần Tài |
| Ngày, số | `DATE_ORDER_SUSPECT` | `count` | Có ngày chỉ hợp lệ khi đọc tháng trước ngày, hoặc mọi ngày đều đảo được và khi đảo thì khoảng thời gian ngắn hơn hẳn |
| | `EXCEL_DATES_SUSPECT` | `count` | Như trên nhưng là ô ngày của Excel: `dateOrder` không sửa được, cần file gốc |
| | `OUTSIDE_PERIOD` | `count, from, to` | Có giao dịch nằm ngoài kỳ sao kê ghi ở đầu file |
| | `AMOUNTS_TINY` | | Mọi số tiền và số dư đều dưới 1.000 đồng; có thể `150.000` đã bị Excel đọc thành 150 |
| | `MIXED_DATE_TYPES` | `text, cell` | Cột ngày lẫn chữ và ô ngày; Excel có thể đã đảo ngày/tháng |
| | `DATE_SERIAL_GUESSED` | `count` | Ngày là số trần, được hiểu là ngày của Excel |
| | `FUTURE_DATES` | `count` | Có ngày ở tương lai |
| | `MIXED_SEPARATORS` | `separators` | File trộn hai kiểu dấu ngăn nghìn |
| | `FOREIGN_CURRENCY` | `currency` | Không phải VND |
| File | `ENCODING_GUESSED` | `encoding` | Bảng mã cũ, dấu tiếng Việt có thể sai |
| | `CSV_UNCLOSED_QUOTE` | | CSV thiếu dấu ngoặc kép đóng, hoặc dòng cuối bị cắt dở; có thể thiếu dòng |
| | `COLUMNS_TRUNCATED` | `limit` | Có ô ngoài cột thứ 256 |

## 5. Lý do bỏ dòng (`skipped[].reason`)

**Cần báo người dùng** (được đếm trong `ROWS_UNREADABLE.counts`):

| Mã | Nghĩa |
|---|---|
| `BAD_AMOUNT` | Số tiền không rõ dạng, là ngoại tệ, hoặc bị trống trong khi số dư thay đổi |
| `BAD_DATE` / `NO_DATE` | Có tiền nhưng ngày sai / thiếu ngày |
| `COLUMN_COUNT` | CSV: dòng nhiều ô hơn tiêu đề, thường do `50,000` không có ngoặc kép |
| `BOTH_SIDES` | Cả nợ và có đều khác 0 |
| `DIRECTION_UNKNOWN` | Không biết tiền vào hay ra |
| `FRACTIONAL_AMOUNT` | Có phần lẻ dưới 1 đồng |
| `AMOUNT_TOO_LARGE` | Vượt giới hạn của ứng dụng |

**Bình thường:** `OPENING`, `CLOSING`, `TOTAL`, `HEADER_REPEAT`, `NO_AMOUNT`, `NOT_A_TRANSACTION`, `AFTER_END`, `STATUS_NOT_SUCCESS`, `INTERNAL_MIRROR` (mặt kia của lần nạp Túi Thần Tài). Nên để trong phần "Xem các dòng đã bỏ qua", thu gọn sẵn.

## 6. Luồng gọi đầy đủ

`ui` và `store` dưới đây là chỗ giao diện tự cài đặt.

<!-- vi-du -->
```js
import { parseStatement } from './statement/index.js';

export async function importStatement(file, { ui, store }) {
  // 1. Đọc file
  let bytes;
  let first;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
    first = await parseStatement(bytes, { fileName: file.name });
  } catch (err) {
    return ui.error(err.code ?? 'CORRUPT_FILE', err.detail);
  }

  // 2. Chọn ví, rồi đọc lại với `account` cố định theo ví để khoá chống trùng ổn định.
  const wallet = await ui.pickWallet({ bank: first.bank, account: first.account });
  if (!wallet) return null;
  const options = { fileName: file.name, account: `wallet:${wallet.uid}`, savedMappings: await store.loadMappings() };
  let result;
  try {
    result = await parseStatement(bytes, options);
  } catch (err) {
    if (err.code !== 'INVALID_MAPPING') return ui.error(err.code, err.detail);
    delete options.savedMappings; // bản đã nhớ bị hỏng: bỏ nó và dò lại
    result = await parseStatement(bytes, options);
  }

  // 3. Ghép tay cho đến khi có giao dịch để xem, hoặc người dùng thôi.
  let chosen = null;
  while (result.status === 'mapping') {
    // Trả { sheet, headerRows, columns, amountSign, dateOrder }, không kèm firstRow cũ.
    chosen = await ui.mapColumns({ preview: result.preview, suggested: result.mapping, warnings: result.warnings });
    if (!chosen) return null;
    try {
      result = await parseStatement(bytes, { ...options, mapping: chosen });
    } catch (err) {
      ui.error(err.code, err.detail); // thường là INVALID_MAPPING: cho chọn lại
    }
  }
  if (result.status === 'empty') return ui.empty(result);

  // 4. Chống trùng: khoá đã có thì đánh dấu, mặc định không nhập lại.
  const existing = await store.importedKeys(wallet.uid);
  const rows = result.transactions.map((tx) => ({ ...tx, duplicate: existing.has(tx.key) }));

  // 5. Luôn cho xem trước. `review` phải hiện cảnh báo và cần xác nhận.
  const accepted = await ui.preview({ rows, result, mustConfirm: result.status === 'review' });
  if (!accepted) return null;

  // 6. Lưu, kèm khoá để lần sau nhận ra.
  await store.save(accepted.map((tx) => ({
    date: tx.date, type: tx.amount < 0 ? 'expense' : 'income', amount: Math.abs(tx.amount),
    note: tx.description.slice(0, 500), wallet_id: wallet.id, import_key: tx.key,
  })));

  // 7. Chỉ nhớ cách ghép sau khi người dùng đã nhập. Không nhớ `in`/`out`: kỳ sau có thể có cả hai chiều.
  const { fingerprint, columns, amountSign, dateOrder } = result.mapping;
  if (chosen && fingerprint && !['in', 'out'].includes(amountSign)) {
    await store.saveMapping(fingerprint, { columns, amountSign, dateOrder });
  }
  return { added: accepted.length, duplicates: rows.filter((x) => x.duplicate).length };
}
```

**Khoá chống trùng (`key`):**

- Gồm: `account`, mã giao dịch, ngày, số tiền có dấu, số dư. Thiếu mã thì dùng mô tả thay cho mã. Mã toàn chữ số được bỏ số 0 ở đầu; phần dài quá 120 ký tự được rút gọn kèm mã băm.
- Hai dòng giống hệt nhau trong một file được thêm `#2`, `#3`. Vì vậy phải gọi lại `parseStatement` với `account` mới; không tự dựng khoá bằng `dedupeKey`, hàm này không thêm hậu tố đó.
- `account` phải là giá trị bất biến như `wallet.uid`. Nếu dùng số đọc từ file, bản XLSX và bản CSV của cùng tài khoản có thể cho hai khoá khác nhau.
- **Chỗ lưu:** khoá nằm ở trường `import_key` của giao dịch và danh sách `import_keys` (xem `docs/API.md`). Khoản đã xoá vẫn tính là đã nhập; muốn nhập lại phải gửi `force`.

## 7. Gợi ý câu chữ

Trong bảng, `{…}` là tham số. Nên định dạng tiền trước khi chèn.

### Lỗi

| Mã | Tiếng Việt | English |
|---|---|---|
| `EMPTY_FILE` | File không có dữ liệu. Hãy tải lại sao kê từ ngân hàng. | This file is empty. Download the statement from your bank again. |
| `TOO_LARGE` | File quá lớn để đọc trên máy này. Hãy tải sao kê theo kỳ ngắn hơn. | This file is too large to read here. Download a statement for a shorter period. |
| `PASSWORD_PROTECTED` | File có mật khẩu. Hãy mở bằng Excel, lưu một bản không có mật khẩu rồi chọn lại. | This file has a password. Open it in Excel, save a copy without the password, then choose that copy. |
| `LEGACY_XLS` | Đây là định dạng Excel cũ (.xls). Hãy mở bằng Excel hoặc Google Trang tính, lưu thành .xlsx rồi chọn lại. | This is the old Excel format (.xls). Open it in Excel or Google Sheets, save it as .xlsx, then choose it again. |
| `PDF` | Chưa đọc được PDF. Hãy tải bản Excel hoặc CSV nếu ngân hàng có. | PDF files can't be read yet. Download the Excel or CSV version if your bank offers one. |
| `UNSUPPORTED_FORMAT` | Chưa đọc được loại file này. Hãy dùng file .xlsx hoặc .csv. | This file type isn't supported. Use an .xlsx or .csv file. |
| `UNSUPPORTED_FORMAT`, `kind: 'text'` | File này chỉ có chữ, không có bảng giao dịch. Hãy tải sao kê dạng Excel hoặc CSV từ ngân hàng. | This file only has text, not a table of transactions. Download the Excel or CSV statement from your bank. |
| `UNSUPPORTED_FORMAT`, `kind: 'zip'` | Đây là file nén. Hãy giải nén rồi chọn file sao kê bên trong. | This is a zip archive. Extract it, then choose the statement inside. |
| `ZIP64` | Chưa đọc được kiểu nén của file này. Hãy mở bằng Excel, lưu lại thành .xlsx rồi chọn lại. | This file is packed in a way that can't be read. Open it in Excel, save it as .xlsx, then choose it again. |
| `NO_DEFLATE_RAW` | Trình duyệt này quá cũ để đọc file Excel. Hãy cập nhật trình duyệt, hoặc dùng file CSV. | This browser is too old to read Excel files. Update it, or use a CSV file. |
| `NO_HTML_PARSER` | Không nên hiện. Hãy gọi lại ở luồng chính. | Should not be shown. Retry on the main thread. |
| `CORRUPT_FILE` | File bị hỏng hoặc tải chưa xong. Hãy tải lại từ ngân hàng. | This file is damaged or didn't finish downloading. Download it from your bank again. |
| `INVALID_MAPPING` | Cách chọn cột chưa đủ. Cần một cột ngày và một cột số tiền, hoặc các cột tiền ra/tiền vào. | The column choices are incomplete. Pick a date column and either an amount column or money out/in columns. |
| `INTERNAL` | Có lỗi khi đọc file. Chưa có gì được nhập. | Something went wrong while reading the file. Nothing was imported. |

### Cảnh báo

| Mã | Tiếng Việt | English |
|---|---|---|
| `BALANCE_MISMATCH` | Dòng {row}: số dư tính được là {expected}, trong file là {actual}. Có thể thiếu giao dịch hoặc sai số tiền. | Row {row}: the balance should be {expected}, but the file says {actual}. A transaction may be missing or an amount may be wrong. |
| `CLOSING_MISMATCH` | Kết quả không khớp số dư cuối kỳ {closing}. File có thể thiếu giao dịch. | The result doesn't match the closing balance of {closing}. Some transactions may be missing. |
| `TOTALS_MISMATCH` | Tổng tiền ra/vào không khớp dòng tổng trong file. | Money out/in doesn't match the totals in the file. |
| `NOT_VERIFIED` | File không có đủ số dư để tự kiểm tra. Hãy xem kỹ vài dòng trước khi nhập. | There isn't enough balance information to check this file. Look over a few rows before importing. |
| `NOT_VERIFIED`, `reason: 'MIXED_WALLETS'` | Số dư trong file MoMo lẫn giữa ví và Túi Thần Tài nên không tự kiểm tra được. Hãy xem kỹ trước khi nhập. | Balances in MoMo files mix the wallet and Túi Thần Tài, so they can't be checked. Look over the rows before importing. |
| `NOT_VERIFIED`, `reason: 'BALANCE_GAPS'` | {count} giao dịch không có số dư đi kèm nên chưa kiểm tra được. Hãy xem kỹ dòng đầu và dòng cuối. | {count} transactions couldn't be checked against a balance. Look closely at the first and last rows. |
| `BALANCE_UNREADABLE` | {count} dòng có số dư không đọc được. | The balance couldn't be read on {count} rows. |
| `NO_TABLE_FOUND` | Chưa tự nhận ra bảng giao dịch. Hãy chỉ giúp cột ngày và cột tiền. | The transaction table wasn't recognised. Point out the date and amount columns. |
| `COLUMNS_INFERRED` | Tên cột lạ nên cột tiền được suy từ số dư. Hãy kiểm tra tiền vào/ra. | The column names were unfamiliar, so the amount columns were worked out from the balances. Check money in/out. |
| `DEBIT_CREDIT_SWAPPED` | Theo số dư, hai cột nợ và có trong file bị đảo nhãn. Đã đổi lại; hãy kiểm tra. | According to the balances, the debit and credit labels are swapped. They were switched back; please check. |
| `SIGN_INVERTED` | Theo số dư, dấu của số tiền bị đảo. Đã đổi lại; hãy kiểm tra. | According to the balances, the amount signs are reversed. They were flipped; please check. |
| `DIRECTION_FROM_BALANCE` | File không ghi tiền vào hay ra. {count} giao dịch được xác định theo số dư. | The file doesn't say whether money came in or went out. {count} transactions were worked out from the balances. |
| `OTHER_TABLES` | File còn bảng giao dịch khác (sheet khác hoặc tài khoản khác). Lần này chỉ đọc một bảng. | This file has other transaction tables (another sheet or account). Only one table was read. |
| `NEGATIVE_IN_COLUMN` | Có số âm trong cột tiền ra/vào, được hiểu là khoản hoàn lại. | Some money out/in values are negative. They were treated as reversals. |
| `FEE_COLUMNS_IGNORED` | {count} giao dịch có phí hoặc thuế ở cột riêng, chưa được cộng vào. | {count} transactions have fees or tax in a separate column, not included in the amount. |
| `ROWS_UNREADABLE` | Có dòng không đọc được nên chưa được nhập. Xem danh sách bên dưới. | Some rows couldn't be read and won't be imported. See the list below. |
| `ROWS_AFTER_END` | {count} dòng nằm sau số dư cuối kỳ không được nhập (thường là phụ lục). | {count} rows after the closing balance won't be imported (usually an appendix). |
| `NO_TRANSACTIONS` | Không có giao dịch nào trong file này. | There are no transactions in this file. |
| `STATUS_SKIPPED` | Đã bỏ qua {count} giao dịch không thành công. | Skipped {count} unsuccessful transactions. |
| `STATUS_UNKNOWN` | Đã bỏ qua giao dịch có trạng thái lạ: {values}. | Skipped transactions with an unfamiliar status: {values}. |
| `POSSIBLE_INTERNAL_PAIR` | Dòng {row} có thể là tiền chuyển qua lại với Túi Thần Tài, bị ghi hai lần. | Row {row} may be a transfer to or from Túi Thần Tài that is listed twice. |
| `DATE_ORDER_SUSPECT` | File có thể ghi tháng trước ngày. Hãy chọn đúng thứ tự ngày/tháng. | This file may put the month before the day. Choose the correct date order. |
| `MIXED_DATE_TYPES` | Cột ngày có hai kiểu dữ liệu. Excel có thể đã đảo ngày và tháng; nên dùng file gốc từ ngân hàng. | The date column mixes two formats. Excel may have swapped days and months; use the original file from your bank. |
| `EXCEL_DATES_SUSPECT` | Có vẻ Excel đã đảo ngày và tháng trong file này. Hãy dùng file gốc tải từ ngân hàng. | Excel appears to have swapped days and months in this file. Use the original file from your bank. |
| `OUTSIDE_PERIOD` | {count} giao dịch có ngày nằm ngoài kỳ sao kê ({from} – {to}). Hãy kiểm tra ngày. | {count} transactions are dated outside the statement period ({from} – {to}). Check the dates. |
| `AMOUNTS_TINY` | Mọi số tiền đều dưới 1.000 đồng. Có thể Excel đã làm mất ba số 0; hãy dùng file gốc tải từ ngân hàng. | Every amount is under 1,000 đồng. Excel may have dropped three zeros; use the original file from your bank. |
| `DATE_SERIAL_GUESSED` | Ngày trong file là dạng số và đã được quy đổi. Hãy kiểm tra lại ngày. | Dates were stored as numbers and have been converted. Check them. |
| `FUTURE_DATES` | {count} giao dịch có ngày ở tương lai. Hãy kiểm tra thứ tự ngày/tháng. | {count} transactions are dated in the future. Check the day/month order. |
| `MIXED_SEPARATORS` | File dùng cả dấu chấm và dấu phẩy để ngăn hàng nghìn. Hãy kiểm tra số tiền. | The file uses more than one thousands separator. Check the amounts. |
| `FOREIGN_CURRENCY` | Sao kê này có vẻ không phải tiền đồng ({currency}). Sổ chỉ ghi được VND. | This statement doesn't appear to be in VND ({currency}). Only VND can be recorded. |
| `ENCODING_GUESSED` | File dùng bảng mã cũ, chữ tiếng Việt có thể sai dấu. | This file uses an old text encoding, so Vietnamese accents may be wrong. |
| `CSV_UNCLOSED_QUOTE` | File CSV có thể bị cắt giữa chừng, có thể thiếu giao dịch. | The CSV file may be cut off, so transactions may be missing. |
| `COLUMNS_TRUNCATED` | File có quá nhiều cột; các cột sau cột {limit} không được đọc. | The file has too many columns; columns after {limit} weren't read. |

Khi `balance.status === 'verified'`, có thể hiện: "Đã đối chiếu, số liệu khớp" / "Checked: the figures match". Chỉ nói "đối chiếu số dư từng dòng" khi `method === 'chain'`.

### Lý do bỏ dòng

| Mã | Tiếng Việt | English |
|---|---|---|
| `BAD_AMOUNT` | Không đọc được số tiền | Amount couldn't be read |
| `BAD_DATE` | Ngày không hợp lệ | Invalid date |
| `NO_DATE` | Thiếu ngày | No date |
| `COLUMN_COUNT` | Số ô không khớp tiêu đề | Cells don't line up with the header |
| `BOTH_SIDES` | Có cả tiền vào và tiền ra | Has both money in and money out |
| `DIRECTION_UNKNOWN` | Không rõ tiền vào hay ra | Unclear whether money came in or went out |
| `FRACTIONAL_AMOUNT` | Số tiền có phần lẻ dưới 1 đồng | Amount has a fraction of a đồng |
| `AMOUNT_TOO_LARGE` | Số tiền quá lớn | Amount is too large |
| `STATUS_NOT_SUCCESS` | Giao dịch không thành công | Transaction didn't succeed |
| `INTERNAL_MIRROR` | Ghi lặp của lần nạp Túi Thần Tài | Duplicate entry of a Túi Thần Tài top-up |
| `AFTER_END` | Nằm sau số dư cuối kỳ | Comes after the closing balance |
| `NO_AMOUNT` | Không có số tiền | No amount |
| `OPENING`, `CLOSING`, `TOTAL` | Dòng số dư hoặc dòng tổng | Balance or total row |
| `HEADER_REPEAT`, `NOT_A_TRANSACTION` | Không phải giao dịch | Not a transaction |

## 8. Tin biến động số dư dán vào

`parseBankMessage(text)` tách một tin. `parseBankMessages(text)` tách nhiều tin (mỗi tin một dòng hoặc một đoạn) và trả một mảng. Hai hàm này đồng bộ và không ném lỗi với đầu vào là chuỗi.

```js
{ ok: true, amount, date, time, balance, account, bank, code,
  description, rawDescription, counterparty,
  direction,   // 'sign': tin có dấu +/−; 'verb': suy từ động từ
  confidence,  // 'high': có dấu và có số dư; còn lại 'low'
  text }
{ ok: false, reason, text }
```

- `date` có thể là `null` (thông báo Techcombank không ghi ngày). Giao diện nên điền hôm nay và cho sửa.
- `confidence: 'low'` thì phải cho người dùng xác nhận chiều tiền.
- Kết quả không có `key`. Khoá của tin và khoá của sao kê không khớp nhau, nên cùng một giao dịch nhập từ cả hai nguồn sẽ bị trùng. Có thể gợi ý trùng theo ngày và số tiền, nhưng phải để người dùng quyết định.

| `reason` | Tiếng Việt | English |
|---|---|---|
| `EMPTY` | Chưa có nội dung tin. | There's no message text. |
| `OTP` | Đây là tin chứa mã xác thực, không phải giao dịch. Đừng chia sẻ mã này. | This message contains a verification code, not a transaction. Don't share the code. |
| `FAILED` | Tin báo giao dịch không thành công. | This message says the transaction failed. |
| `REQUEST` | Tin này nhắc hoặc yêu cầu thanh toán, tiền chưa chuyển. | This message asks for a payment. No money has moved yet. |
| `FOREIGN_CURRENCY` | Tin này không phải tiền đồng. Hãy đổi ra VND rồi nhập tay. | This message isn't in VND. Convert it and enter it by hand. |
| `PROMOTION` | Tin này giống quảng cáo, không phải giao dịch. | This looks like a promotion, not a transaction. |
| `NO_AMOUNT` | Không tìm thấy số tiền trong tin. | No amount was found in this message. |
| `NO_DIRECTION` | Không rõ tiền vào hay tiền ra. Hãy nhập tay. | It's unclear whether money came in or went out. Enter it by hand. |
| `BAD_AMOUNT` | Không đọc chắc được số tiền. Hãy nhập tay. | The amount couldn't be read reliably. Enter it by hand. |

## 9. Chỗ đặc tả mơ hồ và lựa chọn

- **Khớp từ 95% nhưng chưa đủ 100%** là `partial` và `review`, không coi là đã đối chiếu.
- **Số dư lệch:** ít nhất nửa số mắt xích khớp thì `review`, ít hơn thì `mapping`. Khi dưới nửa, thư viện thử đổi nợ/có rồi suy cột khác. Phương án thay thế chỉ được nhận khi khớp toàn bộ với ít nhất 3 mắt xích, và luôn kèm cảnh báo.
- **Có `mapping` hoặc `savedMappings` khớp:** không tự sửa. Số dư lệch thì `review`; chỉ quay lại `mapping` khi không có giao dịch nào.
- **Không có gì để đối chiếu** (kể cả MoMo) thì tối đa là `review`.
- **"Số dư cuối kỳ" giữa bảng:** chỉ đọc tiếp khi số dư dòng sau nối liền; nếu không thì dừng và đếm các dòng bỏ lại.
- **Một cột tiền toàn số dương, không cột chiều, không số dư:** không đoán, trả `mapping`.
- **Tiền lẻ và ngoại tệ:** dòng có phần lẻ bị bỏ kèm lý do. File ngoại tệ có số chẵn vẫn trả giao dịch kèm `FOREIGN_CURRENCY`.
- **Ngày:** luôn đọc ngày trước tháng, trừ khi `dateOrder: 'mdy'`. Không có giờ thì `time` là `null`.
- **Tin có chữ OTP** chỉ được nhận khi chữ đó nằm trong nội dung chuyển khoản (sau `ND:`, `Ref`…) và tin có cả số tiền có dấu lẫn số dư.
- **Không có số dư đầu kỳ:** chuỗi số dư không kiểm được số tiền của giao dịch cũ nhất, nhưng kết quả vẫn có thể là `ready`. Riêng khi số tiền đó đúng bằng số dư (có thể là số dư mang sang) thì là `BALANCE_GAPS`.

## 10. Lưu ý khi nối giao diện

- **Chặn ngoại tệ:** khi có `FOREIGN_CURRENCY`, giao diện nên khoá nút nhập, vì 50 USD sẽ thành 50 đồng.
- **Web Worker:** Worker không có `DOMParser`. Nếu chạy trong Worker và gặp `NO_HTML_PARSER`, hãy gọi lại ở luồng chính.
- **Thời gian:** trên máy phát triển, 200.000 dòng mất 2,2–3,1 giây (CSV) và 3,8–5,4 giây (XLSX) trong Node; XLSX 50.000 dòng mất 0,67 giây trong Chrome. Chưa đo trên điện thoại.
- **Thiếu dòng không phát hiện được:** nếu file không ghi số dư đầu kỳ, cuối kỳ hay dòng tổng thì việc xoá giao dịch đầu hoặc cuối không để lại dấu vết. CSV bị cắt đúng cuối dòng và không có số dư cuối kỳ hay dòng tổng vẫn có thể là `ready`. Nên hiện khoảng ngày và số giao dịch để người dùng tự đối chiếu.
- **Độ dài ghi chú:** `description` và `rawDescription` có thể dài hơn 500 ký tự (`MAX_NOTE`).
- **Nội dung từ file là dữ liệu không tin cậy:** phải chèn bằng `textContent`, không dùng `innerHTML`.
- **Chuyển khoản giữa hai ví của mình** hiện ra là một khoản chi và một khoản thu. Thư viện không nhận ra.
- **Đoán danh mục:** nên nhớ theo `counterparty` và chiều tiền. Đoán theo từ khoá có độ chính xác thấp (xem tài liệu nghiên cứu).

## 11. Màn hình nhập sao kê đã nối thế nào

Màn hình `#/nhap-sao-ke` nằm ở `public/js/views/statement.js`, các phần phụ ở `public/js/bank/`. Test: `test-frontend/bank.test.mjs` (chạy trong `npm test`) và `test-frontend/bank-browser.mjs` (Chrome thật, chạy tay).

| File | Việc |
|---|---|
| `reader.js`, `worker.js` | Chạy `parseStatement` trong Web Worker, có tiến độ, huỷ được. Không có Worker kiểu module, hoặc gặp `NO_HTML_PARSER`, thì đọc ở luồng chính |
| `texts.js` | Câu chữ cho mọi mã ở mục 7 và 8. Test so từng câu tiếng Việt với các bảng đó, nên sửa ở đây thì phải sửa cả bảng |
| `rows.js` | Dựng dòng xem trước, dò trùng, gợi ý chuyển khoản, đổi thành dữ liệu gửi đi |
| `learn.js` | Nhớ danh mục theo người nhận, cách ghép cột, ví theo tài khoản (localStorage) |
| `commit.js` | Ghi cả lô, tự gỡ khi hỏng, hoàn tác |
| `mapper.js`, `review.js`, `picker.js` | Ghép cột, xem trước, chọn danh mục |

Khác với ví dụ ở mục 6:

- File có `status: 'mapping'` ngay lần đọc đầu thì ghép cột trước, chọn ví sau.
- Ghi chú lưu vào sổ là `{counterparty}: {description}` khi mô tả chưa nhắc tới người nhận.
- Số dư ban đầu của ví mới lấy từ `balance.opening`. Thiếu thì tính từ dòng đầu, chỉ khi chuỗi số dư đã `verified`.

**Trạng thái một dòng:**

| Trạng thái | Khi nào | Mặc định |
|---|---|---|
| Mới | Khoá chưa từng nhập, hoặc vừa bị gỡ do hoàn tác cả lô trong phiên này | Chọn |
| Đã có | Khoá đang gắn với giao dịch chưa xoá | Không chọn được |
| Đã xoá | Khoá đã nhập nhưng không còn giao dịch nào | Bỏ chọn; chọn lại thì gửi `force` |
| Có thể trùng, cùng ví | Sổ có khoản khác cùng ví, ngày, số tiền, chiều | Bỏ chọn |
| Có thể trùng, ví khác | Như trên nhưng ở ví khác | Chọn, kèm nhắc |
| Đã ghi là chuyển khoản | Sổ có chuyển khoản cùng số tiền, đúng chiều, lệch tối đa 1 ngày | Bỏ chọn |
| Giống chuyển khoản | Ví khác có khoản ngược chiều cùng ngày, cùng số tiền | Chọn; người dùng bấm thì khoản ở ví kia được đổi thành chuyển khoản, không tạo khoản mới |

**Khoá của tin dán:** `msg1|wallet:{uid}|{ngày}|{giờ}|{số tiền}|{số dư}|{mã băm của tin}`, thêm `#2`, `#3` cho tin giống hệt trong cùng lần dán. Khoá này chỉ nhận ra khi dán lại đúng tin đó. Tin không ghi ngày mà dán lại vào ngày khác thì không nhận ra.

**Ghi và hoàn tác:** mỗi việc là một lượt gọi nguyên tử, tới 100.000 khoản. `import` trả `ids` theo thứ tự item; hoàn tác là `bulk` với `action: 'delete'` và `skip_missing: true`, nên khoản người dùng đã tự xoá không cản trở. Chỉ file trên 100.000 dòng mới chia nhiều lượt; khi đó một lượt hỏng thì các khoản đã ghi được chuyển vào thùng rác. Khoản được gộp thành chuyển khoản với ví khác được sửa bằng lượt gọi riêng trước khi ghi lô, và được trả lại nếu lô hỏng. Mất câu trả lời của máy chủ thì tìm lại khoản vừa ghi theo khoá và thời điểm rồi gỡ.

## 12. Cần file thật mới tin được

Chưa có file ngân hàng thật nào được thử. Mọi test dùng file giả lập dựng theo tài liệu nghiên cứu. Đã chạy trong Node và Chrome; chưa thử Safari và Firefox.

- **Vietcombank, MB, BIDV, Techcombank, MoMo:** bố cục thật; chữ trạng thái thất bại của MoMo; cách MoMo ghi việc rút tiền từ Túi Thần Tài (hiện chỉ cảnh báo).
- **`.xls` HTML của Vietcombank:** chưa biết tên cột thật.
- **File Techcombank có mật khẩu:** nhận dạng mới chỉ thử trên vỏ OLE giả.
- **CSV của MB:** chưa biết dấu phân cách và bảng mã thật.
- **VietinBank, Agribank, Sacombank, TPBank, VPBank, ACB:** hoàn toàn dựa vào bộ dò tổng quát.
- **Mẫu tin chưa có gốc xác nhận:** MB, ACB, Agribank, Sacombank, VietinBank mẫu mới, MoMo, ZaloPay.
