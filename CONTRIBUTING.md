# Góp sức cho Sổ Chi Tiêu

[English summary](#english-summary)

Không cần biết lập trình vẫn giúp được. Thứ dự án cần nhất lúc này là **file sao kê ngân hàng mẫu**.

## Gửi file sao kê mẫu

Bộ đọc sao kê được dựng theo tài liệu và file giả lập, chưa gặp file ngân hàng thật nào. Một file thật, đã che thông tin của bạn, giúp mọi người dùng cùng ngân hàng.

**Issue trên GitHub là công khai, ai cũng tải được file bạn đính kèm.** Hãy che trước, mở lại xem một lượt, rồi mới gửi. Không chắc thì đừng gửi file, chỉ cần chép lại dòng tiêu đề của bảng.

### Che cái gì

- Tên bạn, địa chỉ, số điện thoại, email, số giấy tờ, mã khách hàng.
- Số tài khoản, số thẻ, của bạn và của người khác. Thay bằng số bịa **cùng độ dài**.
- Tên người chuyển, người nhận. Thay bằng “NGUYEN VAN A”.
- Nội dung chuyển khoản và mã giao dịch. Thay bằng chữ bịa cùng kiểu, ví dụ `NGUYEN VAN A chuyen tien`.
- Số tiền, nếu bạn muốn. Hãy đổi luôn số dư để `số dư trước + tiền vào − tiền ra = số dư sau` vẫn đúng, vì bộ đọc dựa vào phép tính này.
- Tên file, tên các sheet, ô ẩn và ghi chú trong ô, nếu có thông tin của bạn. Trong Excel, xem thêm **File → Info → Inspect Document**: file có thể lưu tên người tạo.

Chỉ cần 5 đến 10 giao dịch. Xoá bớt dòng ở giữa cũng được.

### Giữ nguyên cái gì

- **Dòng tiêu đề của bảng**, từng chữ, kể cả chỗ xuống dòng.
- **Các dòng phía trên bảng và dòng cuối** (tổng cộng, số dư cuối, lời cảm ơn). Chỉ thay phần thông tin cá nhân trong đó.
- **Dạng ngày** (`01/10/2026`, có giờ hay không) và **dạng số** (`150,000` hay `150.000`, có dấu trừ hay không, ô để trống).
- Thứ tự cột, cột trống, ô gộp, loại file.

Lưu lại bằng Excel có thể đổi định dạng gốc. Vì vậy hãy ghi rõ bạn đã sửa bằng gì, file gốc có đuôi gì, và file có đặt mật khẩu không. Đừng gửi mật khẩu: nó thường ghép từ số giấy tờ và số điện thoại.

### Kèm theo

Tên ngân hàng, tải từ web hay ứng dụng, tháng tải, và các bước bấm để ra file đó. Gửi bằng một issue mới trong kho mã nguồn này.

### Đang thiếu nhất

1. VietinBank iPay (web), Agribank (“Tải file Excel”), ACB ONE.
2. TPBank, VPBank, Sacombank: có cho tải Excel không, tên cột là gì.
3. Vietcombank, MB, BIDV, Techcombank, MoMo: đã đoán được bố cục, cần file thật để xác nhận. MB có cho CSV không, Techcombank mở file có hỏi mật khẩu không.
4. Tin nhắn biến động số dư của VPBank, Sacombank, Agribank, MB, ACB, MoMo, ZaloPay. Chép nguyên văn, thay số tài khoản, tên, số dư.

Danh sách đầy đủ ở [nghiên cứu về sao kê, mục 7](docs/research/sao-ke-ngan-hang.md#7-cần-xin-file-thật-từ-người-dùng).

**Người bảo trì:** không đưa file người dùng gửi vào kho mã. Dựng lại bố cục bằng dữ liệu bịa trong `test-frontend/statement-fixtures.mjs`.

## Báo lỗi

Ghi rõ máy và trình duyệt, các bước dẫn tới lỗi, và bạn mong thấy gì. Đừng đính kèm file sao lưu: trong đó là toàn bộ sổ của bạn. Báo cáo từ điện thoại thật, Safari và Firefox rất quý vì dự án chưa thử được ở đó.

## Thử với trình đọc màn hình

**Chưa ai thử Sổ Chi Tiêu bằng trình đọc màn hình thật.** Test tự động chỉ thấy những gì Chrome đưa cho công nghệ hỗ trợ, không biết máy đọc lên thành gì. Nếu bạn dùng NVDA, VoiceOver hay TalkBack, một lượt thử dưới đây rất quý. Không cần làm hết.

Trước khi thử, bấm “Xem thử một sổ đã ghi 4 tháng” để có dữ liệu. Sổ mẫu không lưu lại gì.

| # | Trình đọc | Làm | Phải nghe hoặc thấy |
|---|---|---|---|
| 1 | NVDA, Chrome | Ở ô nhập nhanh gõ “cà phê 35k”, Enter. Chờ 15 giây, bấm Ctrl+Z | Câu “Đã ghi…” đọc đúng một lần, có nhắc nút Hoàn tác. Sau Ctrl+Z: “Đã bỏ khoản vừa ghi” |
| 2 | NVDA | Ở Tổng quan, Tab tới biểu đồ các tháng, bấm mũi tên trái, phải | Mỗi lần một tháng: tên tháng, thu, chi, còn lại |
| 3 | NVDA | Danh mục, mở một danh mục đang dùng, bấm Xoá danh mục, xác nhận | Tên hộp, câu cảnh báo, rồi lý do chưa xoá được |
| 4 | VoiceOver, iPhone | Giao dịch, vuốt qua vài dòng. Bấm Chọn, đánh dấu hai khoản, Xoá, vuốt tới Hoàn tác | Nghe ra khoản nào là chi, khoản nào là thu (dấu “−” có được đọc không?). Nút Hoàn tác còn đó |
| 5 | VoiceOver, iPhone | Mở form ghi khoản, nhập số tiền, chọn danh mục, đổi ngày | Số tiền đọc cả bằng chữ. Ô ngày mở và đổi được |
| 6 | TalkBack | Xoá một khoản, chờ 20 giây. Rồi vào Ví, Sắp xếp, bấm nút xuống | Thông báo còn nguyên. Nghe “vị trí 2 trên 3” |
| 7 | NVDA hoặc TalkBack | Nhập sao kê: chọn file, chọn ví, xem trước, nhập | Mỗi bước đọc tên bước đúng một lần. Khi đọc file lớn, nghe được tiến độ và tới được nút Huỷ |
| 8 | Bất kỳ | Sửa danh mục, đi qua các emoji. Rồi Cài đặt, đổi sang English | Tên emoji nghe hiểu được. Giọng đọc đổi sang tiếng Anh |
| 9 | Điện thoại thật | Đặt chữ hệ thống lớn nhất, đi qua mọi màn hình; thử cả ngoài nắng | Không mất chữ, không mất nút, đọc được |

Báo lại bằng một issue: trình đọc và phiên bản, trình duyệt, máy, số của bước, **câu máy đã đọc nguyên văn**, và câu bạn mong nghe. Bước nào ổn cũng xin ghi lại.

## Chạy và test

Cần Node.js 24 trở lên (bản CI dùng). Không có bước cài gói.

| Lệnh | Để làm gì |
|---|---|
| `npm start` | Chạy với SQLite ở <http://127.0.0.1:5173> |
| `npm test` | Toàn bộ test, không cần Chrome hay mạng |
| `npm run stamp` | Cập nhật danh sách file và phiên bản cache trong `public/sw.js` |
| `npm run shots` | Chụp lại ảnh cho README, trang giới thiệu, manifest |
| `node test-frontend/browser.mjs` | Kiểm nâng cấp dữ liệu, service worker, giao diện trên Chrome thật |
| `node test-frontend/intro-browser.mjs` | Kiểm trang giới thiệu khi đã cài ứng dụng và mất mạng |
| `node test-frontend/ui-browser.mjs` | Kiểm lỗi chỉ thấy trên Chrome thật: bấm đúp, hai tab, khôi phục giữa chừng, qua nửa đêm |
| `node test-frontend/a11y-browser.mjs` | Kiểm khả năng truy cập mọi màn hình: tên, tương phản, phím, 320px, chữ lớn. Khoảng 7 phút; `A11Y_ONLY=phím,thứ-tự` chạy từng phần |

- Để thử mà không đụng tới sổ của bạn, đặt `DB_PATH` sang file khác. `npm run seed` tạo dữ liệu mẫu vào `DB_PATH` đó.
- Muốn thử chế độ trình duyệt, phục vụ riêng thư mục `public/` bằng một máy chủ tĩnh bất kỳ, ví dụ `npx serve public`.
- Các lệnh cần Chrome tìm nó ở `C:\Program Files\Google\Chrome\Application\chrome.exe`. Ở chỗ khác thì đặt biến môi trường `CHROME`.
- `browser.mjs` còn cần đủ lịch sử git, vì nó lấy các bản cũ ra để thử nâng cấp.
- Với Node 22, một test về ký tự NUL trong tên ví (“nửa emoji…”) báo lỗi do khác biệt của `node:sqlite` ở bản đó.

### Ảnh chụp

`npm run shots` dựng sổ mẫu ở một ngày cố định rồi chụp vào `docs/screenshots/` và `public/anh/`. Thêm một màn hình là thêm một dòng vào `SHOTS` trong [tools/screenshots.mjs](tools/screenshots.mjs). Màn hình chưa có trong ứng dụng thì bị bỏ qua kèm cảnh báo. Chụp thử vài màn hình: `npm run shots -- --only=vi,lich`.

## Quy ước

1. **Không thêm dependency**, kể cả khi phát triển. Không build, không CDN, không tải gì từ nơi khác.
2. **Không đưa dữ liệu người dùng vào `innerHTML`.** Dùng `h()` trong `public/js/dom.js`, nó luôn tạo chữ thuần.
3. **URL trong `public/` phải tương đối** (`./js/…`, `api/…`), vì trang có thể nằm trong một đường dẫn con.
4. **Đủ bản dịch.** Mọi câu hiện ra đi qua `t('…')`, khoá là câu tiếng Việt, bản tiếng Anh ở `public/js/en.js`. Test báo lỗi nếu thiếu.
5. **Sửa gì trong `public/` cũng phải chạy `npm run stamp`** rồi commit cả `public/sw.js`. Quên thì máy đã cài không nhận bản mới; `npm test` sẽ báo.
6. **Tiền là số nguyên.** Ngày là chuỗi `YYYY-MM-DD` theo giờ của máy người dùng.
7. **Không hứa điều không kiểm chứng được.** Giao diện và tài liệu không viết “bảo mật tuyệt đối”, không khen, không trách người dùng. Xem [DESIGN.md mục 7](docs/design/DESIGN.md#7-không-nên-làm).

Mỗi pull request nên làm một việc và có test cho phần thay đổi.

## Kiến trúc

```
public/js/api.js          điểm vào duy nhất tới dữ liệu
  ├─ api-http.js          chế độ máy chủ  → server/ (node:http + node:sqlite)
  └─ api-local.js         chế độ trình duyệt → core.js (quy tắc) → idb.js (IndexedDB)
public/js/views/          các màn hình; menu.js và main.js khai báo chúng
public/js/statement/      đọc sao kê, không phụ thuộc giao diện
server/                   API và SQLite
```

Khi mở, ứng dụng hỏi `api/health`. Có máy chủ trả lời thì dùng SQLite, không thì dùng IndexedDB. Giao diện không biết mình đang chạy với bên nào.

Hai bên phải cho kết quả giống hệt nhau, kể cả mã lỗi. [docs/API.md](docs/API.md) là hợp đồng chung. `test-frontend/parity.test.mjs` chạy từng thao tác trên cả hai rồi so kết quả và toàn bộ dữ liệu sau đó. Vì vậy khi đổi hành vi dữ liệu:

1. Sửa `docs/API.md`.
2. Sửa cả `server/` lẫn `public/js/core.js`, `api-local.js`.
3. Thêm trường hợp vào `parity.test.mjs`.

Đổi cấu trúc dữ liệu thì phải nâng cấp được sổ cũ ở cả hai bên: người dùng không có bản dự phòng nào khác.

## English summary

**Most needed right now: sample bank statements** from Vietnamese banks. The reader has only seen made-up files.

### Sending a sample statement

GitHub issues are public, so mask the file first and check it once more before you attach it.

- **Replace:** names, addresses, phone numbers, emails, ID and customer numbers, account and card numbers (keep the length), transfer descriptions, transaction codes. If you change amounts, change the balances too, so that `previous balance + in − out = new balance` still holds. Check the file name, sheet names, hidden cells and the author stored in the file.
- **Keep exactly:** the table's header row, the lines above the table and the last lines (apart from personal details), the date and number formats, column order, empty columns, merged cells, and the file type.
- **Add:** the bank, whether it came from the website or the app, the month, how you got the file, what you edited it with, and whether it had a password. Never send the password.

Five to ten transactions are enough. If you are unsure about masking, send only the header row as text.

### Testing with a screen reader

**Nobody has tried this app with a real screen reader yet**, so reports from NVDA, VoiceOver or TalkBack users are very welcome. Open the sample book from the first screen, then try any of these:

1. Type “coffee 35k” in the quick entry box, press Enter, wait 15 seconds, press Ctrl+Z. The message should be read once, and undo should still work.
2. Tab to the monthly chart and use the left and right arrows. Each press should read one month.
3. Delete a category that is in use. You should hear the warning, then why it was not deleted.
4. Select two entries with the Select button, delete them, and reach Undo. Can you tell expenses from income?
5. Reorder wallets with the up and down buttons. You should hear the new position.
6. Import a statement. Each step’s name should be read once, and Cancel should be reachable while a file is being read.
7. Switch the language in Settings. The voice should follow.

Please open an issue with the screen reader and version, browser, device, the exact words you heard and what you expected.

### Code

Node.js 24+, nothing to install. `npm start` runs the app, `npm test` runs every test.

- No dependencies, no build step, nothing loaded from other sites.
- Never put user data in `innerHTML`; use `h()` from `public/js/dom.js`.
- URLs inside `public/` must be relative.
- Every visible string goes through `t()` with an English translation in `public/js/en.js`.
- After changing anything in `public/`, run `npm run stamp` and commit `public/sw.js`.
- The browser (IndexedDB) and server (SQLite) adapters must behave identically. Change both, update `docs/API.md`, and add a case to `test-frontend/parity.test.mjs`.

Issues and pull requests in English are welcome.
