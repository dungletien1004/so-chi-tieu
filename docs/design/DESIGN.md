# Đặc tả cải tiến Sổ Chi Tiêu: "Vở ô ly, bút dạ vàng, bảng phấn"

Tôi đã chạy app thật và xem đủ màn hình ở 390px và 1440px, sáng và tối, có bản tiếng Anh cho màn hình đầu và Tổng quan. Tôi dựng một bản mẫu tĩnh cho hướng mới và chụp lại. Không sửa hay commit gì trong repo; các tiến trình tôi mở đã tắt.

- **Ảnh bản mẫu** ở [`shots/`](shots/), tên `P-*.png`. Ảnh hiện trạng `01–13` được nhắc ở dưới làm bằng chứng cho phần chẩn đoán, không lưu trong repo.
- **Bản mẫu** là [`proto.html`](proto.html). Phục vụ thư mục `docs/design/` bằng HTTP rồi mở `?w=1` (màn hình chào), không tham số (Tổng quan), `?d=1` (tối). CSS chép được nhưng không phải mã sản phẩm.
- **Số trong bản mẫu là số minh hoạ**, kể cả "ít hơn cùng kỳ 640 nghìn" và "150 nghìn".
- Font đã cắt và giấy phép ở [`fonts/`](fonts/).

## 0. Thứ tự làm (tác động / công sức)

| # | Việc | Công | Mục |
|---|---|---|---|
| 1 | **Sửa so sánh sai**: đang so tháng dở dang với cả tháng trước | S | 4.1 |
| 2 | Bảng màu mới sáng/tối, font số 21 KB, bút dạ vàng | S | 2 |
| 3 | Màn hình chào có ô nhập nhanh dùng được ngay | M | 3 |
| 4 | Điều hướng điện thoại: nút Ghi vào giữa thanh, mục "Thêm" | S–M | 4.0 |
| 5 | Lịch ô ly thay biểu đồ cột theo ngày; thanh ngang thay donut | M | 4.1 |
| 6 | Sổ mẫu chạy trong bộ nhớ, tách hẳn sổ thật | M | 3.3 |
| 7 | Câu nhận xét từ dữ liệu | M | 5.3 |
| 8 | Phản hồi khi lưu (vệt bút dạ) | S | 5.1 |
| 9 | Gọn bộ lọc Giao dịch, form nhập, Ngân sách | M | 4.2–4.4 |
| 10 | README và trang giới thiệu | M | 6 |

Làm 1–4 trước. Chỉ bốn việc này đã đổi hẳn 10 giây đầu.

## 1. Chẩn đoán

### 10 giây đầu hiện nay (`01-first-mobile.png`, `01-first-desktop.png`)
Người lạ thấy theo thứ tự: tên app, nút "Theo hệ thống", chữ "Tổng quan", hai ô chọn tháng/năm của một sổ trống, rồi "Trang đầu tiên còn trắng". **Không chỗ nào nói đây là gì, miễn phí, không tài khoản, hay dữ liệu ở máy mình.** Trên máy tính khoảng 60% màn hình là nền trống.

### Thứ làm nó "bình thường"
1. **Tím `#5b2fb0` ở mọi nơi**: nút, tab, số tiền chi, cột biểu đồ, thanh ngân sách, donut. Ý tưởng gốc "mực tím" rất hay, nhưng tím làm *nút* thì đọc ra tím SaaS.
2. **Vở ô ly chỉ có ở một thẻ.** Chữ không ngồi trên dòng kẻ. Ở màn hình chào, chữ bị lót nền trắng đục lỗ lên ô ly.
3. **Donut 9 màu lấy từ màu danh mục** chiếm gần nửa màn hình điện thoại (`10-dash-mobile-dark-fold.png`). Đọc được là nhờ danh sách bên dưới chứ không nhờ hình.
4. **Biểu đồ theo ngày bị tiền nhà đè** (`10-dash-desktop.png`): cột ngày 1 cao 4,8 tr, các ngày khác gần như phẳng.
5. **Nút + che số tiền** ở Tổng quan, che nút xoá ở Giao dịch và Danh mục (`10-dash-mobile-dark-fold.png`, `11-giao-dich-mobile.png`, `11-danh-muc-mobile.png`).
6. **Đầu trang điện thoại tốn khoảng 180px** trước khi tới con số đầu tiên. Ở Giao dịch là khoảng 460px (`11-giao-dich-mobile.png`).
7. **"Nhấn N trên bàn phím"** hiện cả trên điện thoại (`03-empty-giao-dich-mobile.png`).

### Lỗi làm mất niềm tin
Ngày 23/12 app báo "Chi: Ít hơn tháng trước 2.792.000 ₫ (15,7%)". Nhưng `prev` là tổng **cả** tháng 11 (`monthTotals` trong `server/routes/reports.js`). Vì vậy gần như mọi ngày trong tháng app đều khen người dùng tiêu ít hơn.

### Nên giữ
- Phép tính Thu − Chi = Còn lại viết như trong vở. Đây là hạt giống bản sắc.
- Số tiền gõ tắt "50k", nút "+000", đọc số thành lời.
- Trạng thái ngân sách có cả chữ lẫn icon, "Xem dạng bảng", viền focus rõ, giọng văn ngắn và thật.
- Emoji danh mục trên nền tròn nhạt.

## 2. Bản sắc thị giác

**Ý tưởng:** sáng là *trang vở ô ly, viết mực tím, tô bút dạ vàng*. Tối là *bảng xanh lớp học, viết phấn*. Người Việt nhận ra ngay, người nước ngoài thấy lạ mà vẫn hiểu. Nó hợp với tiền bạc vì sổ sách vốn là chỗ người ta tin. Xem `P-dash.png`, `P-dash-dark.png`.

Mỗi màu chỉ một việc:
- **Mực** để viết: chữ, số tiền chi, nút chính.
- **Vàng bút dạ** chỉ đánh dấu *một thứ quan trọng nhất*: số Còn lại, ô hôm nay, tab đang mở, dòng vừa ghi. Không dùng làm nút hay nền thẻ.
- **Đỏ** chỉ cho lề vở, lỗi, vượt hạn mức. Khoản chi thường **không** đỏ.
- **Xanh lá** chỉ cho khoản thu.

### 2.1 Màu (đã tính tương phản bằng script)

| Token | Sáng | Tối | Ghi chú |
|---|---|---|---|
| `--desk` | `#e9edf6` | `#10201b` | nền trang |
| `--paper` | `#ffffff` | `#182c26` | mặt giấy / mặt bảng |
| `--ink` | `#231650` | `#f3f5ec` | trên paper 16,1 / 13,4 |
| `--muted` | `#575073` | `#b3c4ba` | trên desk 6,4 / 9,3 |
| `--line` | `#cdd3e4` | `#335046` | chỉ trang trí |
| `--control` (viền ô nhập) | `#7e7a9a` | `#7f998d` | trên paper 4,1 / 4,8 |
| `--accent` (nút, link) | `#4a2a9c` | `#cbbcff` | trên desk 8,5 / 9,8 |
| `--accent-ink` | `#ffffff` | `#1c1440` | trên accent 10,0 / 10,0 |
| `--accent-soft` (hover) | `#e6e0f7` | `#2f3d4a` | ink trên nền này 12,6 / 10,1 |
| `--hl` (bút dạ, mới) | `#ffe14d` | `#6b5a12` | ink trên hl 12,4 / 6,2 |
| `--hl-ring` (viền ô hôm nay, mới) | `#ffe14d` | `#ffe27a` | vàng trên trắng chỉ 1,3, nên **luôn kèm** chữ hoặc `aria-current` |
| `--grid` | `#d9e1f3` | `#213a32` | |
| `--margin` | `#ee7c88` | `#a8566a` | |
| `--expense` (hình) | `#6a49c4` | `#9b84e6` | 6,2 / 4,8 |
| `--income` (hình) | `#0a7f5f` | `#33a072` | 5,0 / 4,5 |
| `--income-text` | `#08694f` | `#86dfb0` | trên desk 5,7 / 10,6 |
| `--bad` | `#c0263a` | `#ff97a1` | trên desk 5,0 / 8,2 |
| `--bad-soft` | `#fdecee` | `#46242c` | bad trên nền này 5,1 / 6,6 |
| `--warn` (thanh) | `#b45f06` | `#dba040` | 4,6 / 6,4 |
| `--warn-text` | `#8f4a00` | `#f5c26b` | 6,7 / 9,0 |
| `--focus` | `#1b5fd0` | `#8ab8ff` | trên desk 5,0 / 8,3 |

- Cặp thu/chi đạt kiểm tra mù màu ở cả hai chế độ.
- **Nút `.danger` chế độ tối** phải dùng chữ `#1c1440`, vì nền `--bad` nay sáng.

**Thang lịch ô ly** (nhạt đến đậm, kèm màu chữ):

| Mức | Sáng, nền / chữ | Tối, nền / chữ |
|---|---|---|
| 1 | `#ebe5fb` / `#231650` | `#2b3a48` / `#f3f5ec` |
| 2 | `#c9bbf2` / `#231650` | `#45497a` / `#f3f5ec` |
| 3 | `#8063cf` / `#fff` (4,56) | `#a18fe6` / `#1c1440` |
| 4 | `#4a2a9c` / `#fff` | `#cbbcff` / `#1c1440` |

Đổi theo: `theme_color` thành `#e9edf6`, `background_color` thành `#e9edf6`. Đặt `<meta theme-color>` theo chế độ sáng/tối; `early.js` cập nhật khi người dùng đổi.

### 2.2 Chữ
- **Số tiền lớn, tiêu đề, tên app: Baloo 2, độ đậm 700, tự nhúng.** Lý do:
  - Nét tròn như bút bi, đủ dấu tiếng Việt, có chữ số đều cột (`tabular-nums`: 0, 1, 7 đều rộng 60/100 khi đo). Lexend và Be Vietnam Pro **không có**, số sẽ lệch cột.
  - Giấy phép OFL, dòng bản quyền không khai báo tên bảo lưu, nên được cắt gọn font.
- File đã cắt: [`fonts/baloo700.woff2`](fonts/baloo700.woff2), **21,2 KB**, gồm chữ Việt, số, dấu câu và ₫ $ € £ ¥. ₩ và ฿ rơi về font hệ thống.
- Đặt vào `public/fonts/`, kèm [`OFL.txt`](fonts/OFL.txt), `font-display: swap`, preload. Thêm vào `SHELL` của `sw.js` rồi chạy `stamp-sw.mjs`. `server/static.js` đã có MIME woff2.
- **Mọi thứ khác giữ font hệ thống.**

| Vai trò | Cỡ/dòng | Font |
|---|---|---|
| Lời chào | 36/48 (máy tính 48/60) | Baloo 700 |
| Số Còn lại | 36/48 (từ 10 chữ số: 30/48) | Baloo 700 |
| Số Thu, Chi; số trong form | 22/24; 32/40 | Baloo 700 |
| H1 / H2 | 24/32 / 18/24 | Baloo 700 |
| Thân, dòng giao dịch | 16/24 | hệ thống 400/600 |
| Phụ | 14/24 | hệ thống |
| Nhãn tab, số trong lịch | 12/16 | hệ thống, 600 cho số |

Nhịp dòng là **24px**, đúng ô ly. Chữ trên giấy kẻ phải ngồi lên dòng.

### 2.3 Hình khối
- **Bo góc theo vai trò:** trang vở 0 trên điện thoại (tràn hai mép) và 4px trên máy tính; ô lịch 3px; nút và ô nhập 6–8px; thẻ 10px; nút Ghi 12px; bảng trượt 16px ở hai góc trên.
- **Bóng:** thẻ không viền, không bóng, tách bằng nền. Chỉ dialog, toast và tooltip có bóng `0 12px 32px rgb(35 22 80 / .22)` (tối: `rgb(0 0 0 / .5)`).
- **Giấy kẻ:** chỉ dòng ngang 24px và lề đỏ ở 47px. Bỏ kẻ dọc trong vùng chữ vì gây nhiễu số. Cột lề trái **có việc làm**: chứa dấu +, −, =.
- **Icon:** nét 2px, khung 24, đầu tròn. Emoji chỉ dành cho danh mục và ví.
- **Logo:** giữ quyển sổ, đổi gáy sang `#4a2a9c`, dòng thứ ba được tô vàng. SVG có trong `proto.html`; phải xuất lại PNG và bản maskable.

### 2.4 Số tiền
- Chi: màu mực, dấu "−" thật. Thu: xanh, dấu "+". Chuyển khoản: màu muted, không dấu, dạng "Tiền mặt → Vietcombank".
- Ký hiệu ₫ cùng cỡ với số, cách bằng khoảng trắng không ngắt.
- Trong câu văn dùng "150 nghìn", "1,2 triệu". Trong bảng và danh sách dùng số đầy đủ.

## 3. Lần đầu mở app

### 3.1 Màn hình chào (`P-welcome.png`, `P-welcome-360.png`)
Hiện khi sổ không có giao dịch nào. **Không phải popup, không nhiều bước.** Ẩn H1 "Tổng quan" và bộ chọn tháng.

```
[logo] Sổ Chi Tiêu                    English
┌ giấy kẻ, lề đỏ ────────────────────────────┐
│ Ghi một dòng, biết tiền đi đâu.            │
│ Gõ như nhắn tin. Sổ tự hiểu…               │
│ [ cà phê 35k                      ( Ghi ) ]│
│ 🍜 Ăn uống, hôm nay             35.000 ₫  │
│ [phở 45k] [đổ xăng 80k] [lương 12tr]       │
└────────────────────────────────────────────┘
[ Xem thử một sổ đã ghi 4 tháng ]
✓ Miễn phí…   ✓ Không cần tài khoản…   ✓ Trong máy bạn…
Tôi có file sao lưu
```

Nút "Xem thử" đặt **trước** ba lời hứa. Trong bản mẫu nó ở sau và bị đẩy khỏi màn hình 360×640. Máy tính chia hai cột: trái là phần trên, phải là bản Tổng quan thu nhỏ của sổ mẫu, dựng bằng HTML thật với `inert` và `aria-hidden`.

| Vị trí | Tiếng Việt | English |
|---|---|---|
| Tiêu đề | Ghi một dòng, biết tiền đi đâu. | Write one line. See where it goes. |
| Phụ đề | Gõ như nhắn tin. Sổ tự hiểu số tiền và danh mục. | Type it like a text. The amount and category are worked out for you. |
| Chữ gợi ý trong ô | cà phê 35k | coffee 4 |
| Nhãn ẩn của ô | Khoản đầu tiên | Your first entry |
| Nút | Ghi | Add |
| Mẫu bấm được | phở 45k, đổ xăng 80k, lương 12tr | lunch 12, gas 40, salary 3000 |
| Sổ mẫu | Xem thử một sổ đã ghi 4 tháng | Look inside a book with 4 months of entries |
| Lời hứa 1 | **Miễn phí, không quảng cáo.** Mã nguồn mở, ai cũng xem được. | **Free, no ads.** The code is open for anyone to read. |
| Lời hứa 2 | **Không cần tài khoản.** Không hỏi email, không nối ngân hàng. | **No account.** No email, no bank connection. |
| Lời hứa 3 | **Sổ nằm trong máy bạn.** Tắt mạng rồi thử, sổ vẫn chạy. | **Your book stays on this device.** Go offline and try it. It still works. |
| Khôi phục | Tôi có file sao lưu | I have a backup file |

Quy tắc:
- Bấm một mẫu thì **điền vào ô và hiện dòng xem trước**, không tự lưu.
- Không tự focus trên điện thoại, vì bàn phím sẽ che hết lời chào. Máy tính thì tự focus.
- Dùng đúng bộ phân tích của ô nhập nhanh mà agent kia đang làm; mẫu tiếng Anh phải khớp nó. Bộ phân tích phải nhận "phở", "đổ xăng", "lương", "coffee", "lunch", "gas", "salary".
- Câu "Tắt mạng rồi thử" chỉ hiện khi `navigator.serviceWorker.controller` đã có. Trước đó dùng "Không gửi đi đâu cả." / "Nothing is sent anywhere."
- Chế độ máy chủ: lời hứa 3 là "Sổ nằm trong file trên máy chạy Sổ Chi Tiêu." / "Your book is a file on the computer running Sổ Chi Tiêu."
- `settings.js` luôn mặc định tiếng Việt. Khi chưa có lựa chọn lưu, chọn `vi` nếu `navigator.languages` có mục bắt đầu bằng `vi`, ngược lại `en`. Tiền tệ mặc định vẫn VND, nhưng ở bản tiếng Anh hiện "Currency: VND. Change" ngay dưới ô nhập.

### 3.2 Sau khoản đầu tiên
Chuyển sang Tổng quan, dòng vừa ghi có vệt bút dạ (mục 5.1). Phần chưa đủ dữ liệu nói rõ khi nào có:
- Lịch: "Ngày nào có ghi, ô đó đậm lên." / "Days you record get darker."
- 12 tháng: **ẩn hẳn** tới khi có 2 tháng dữ liệu.
- Ngân sách: chỉ hiện khi đã có hạn mức hoặc có từ 10 khoản chi.

### 3.3 Sổ mẫu tách riêng
Hiện sổ mẫu **ghi vào sổ thật** rồi phải xoá. Người cẩn thận sẽ không dám bấm. Đổi thành:
- `createLocalApi(memStore())` chạy trong RAM. `memStore` đã có ở `test-frontend/memstore.mjs`, chuyển vào `public/js/`. Dùng được ở cả chế độ máy chủ.
- Dải trên cùng, dính, nền `--hl`, cao 48px: **"Đây là sổ mẫu. Bấm thoải mái, không lưu lại gì."** với nút **"Mở sổ của tôi"** / "This is a sample book. Try anything, nothing is saved." / "Open my book".
- Ghi thử vẫn chạy thật. Tải lại trang thì về màn hình chào.
- **Ẩn sao lưu, khôi phục và xoá sạch** khi đang ở sổ mẫu.
- Người đã tạo mẫu kiểu cũ vẫn phải thấy nút "Xoá dữ liệu mẫu".
- Hai danh mục mẫu nên đa dạng hơn: 6 giao dịch gần nhất hiện toàn 🍜.

## 4. Từng màn hình

### 4.0 Khung và điều hướng điện thoại
- **Đầu trang một dòng, 56px:** logo và tên bên trái; bên phải là "Tháng 12 ▾" (Tổng quan, Ngân sách) hoặc icon tìm và lọc (Giao dịch). Bỏ nút màu giao diện và ngôn ngữ khỏi đây, chuyển vào Cài đặt.
- **Bấm tháng** mở bảng trượt: hàng ‹ 2026 › và lưới 12 tháng 4×3, ô cao 48px. Giữ hai nút ‹ › trên máy tính.
- **Thanh dưới, 64px + safe-area:** Tổng quan | Giao dịch | **[+]** | Ngân sách | Thêm.
  - Nút Ghi 56×48px, bo 12px, nằm **trong** thanh, không nổi. Hết che nội dung.
  - Tab đang mở: chữ `--ink` đậm 700, vệt vàng sau nhãn, `aria-current`.
- **Mục "Thêm"** (`#/them`), dòng cao 56px, thứ tự: Ví, Định kỳ, Danh mục, Thùng rác, Sao lưu và dữ liệu, Cài đặt. Các route cũ vẫn chạy.
- **Vùng ngón cái:** hành động chính nằm ở 1/3 dưới. Nút xoá không đặt cạnh nút lưu.
- Toast nằm trên thanh dưới 8px, rộng hết trừ lề 16px, vì không còn nút tròn phải tránh.
- **Máy tính:** giữ thanh trái 240px, thêm Ví, Định kỳ, Thùng rác sau một đường kẻ; Cài đặt ở đáy. Nội dung rộng tối đa 1080px.

### 4.1 Tổng quan (`P-dash.png`, `P-dash-desktop.png`)
Thứ tự điện thoại: ô nhập nhanh, trang vở, một câu nhận xét, lịch ô ly, Chi vào đâu, Ngân sách, Gần đây, 12 tháng.
Máy tính: cột trái 440px (nhập nhanh, trang vở, nhận xét, ngân sách, gần đây); cột phải (lịch, Chi vào đâu, 12 tháng).

**Trang vở:** cao 204px (hiện khoảng 263px). Thu 48px, Chi 48px, vạch mực 2px, Còn lại 60px với số được tô bút dạ.
- Còn lại âm: số màu `--bad`, không tô vàng, dòng phụ "Chi nhiều hơn thu {x}".
- Khi có nhiều ví: thêm một dòng dưới trang vở, "Trong các ví: 12.340.000 ₫ ›". **Không trộn số dư ví với Còn lại của tháng.**

**So sánh đúng:** tháng đang xem là tháng này thì so ngày 1..D với ngày 1..min(D, số ngày tháng trước) của tháng trước. Tháng cũ thì so cả tháng.
- Tính từ `by_day` của `api.summary(tháng trước)`, không cần API mới.
- Chữ: "ít hơn cùng kỳ 640 nghìn" / "640K less than this point last month". Chênh dưới 5%: "gần bằng cùng kỳ". Kỳ trước bằng 0: bỏ dòng.
- Bỏ phần trăm ở đây.

**Lịch ô ly, "Mỗi ô một ngày" / "One square, one day"** thay biểu đồ cột theo ngày:
- Lưới 7 cột, tuần từ thứ Hai, khe 2px, ô cao 44px (máy tính 56px). Góc trên trái là ngày, góc dưới phải là số gọn (470k).
- Mức màu theo **phân vị các ngày có chi** trong tháng: ≤25%, ≤50%, ≤80%, còn lại. Nhờ vậy tiền nhà không làm phẳng các ngày khác. Dưới 4 ngày có chi thì chỉ dùng mức 2.
- Ngày không chi: ô trắng viền grid. Ngày chưa tới: chỉ số ngày, không viền. Hôm nay: viền `--hl-ring` 3px. Ngày có thu: chấm xanh 6px ở góc trên phải.
- Mỗi ô là một link tới Giao dịch của ngày đó, `aria-label="Thứ Tư 23/12, chi 470.000 ₫"`. Ở 360px mỗi ô rộng khoảng 41px, vẫn trên mức 24px của AA.
- Giữ "Xem dạng bảng".
- Số cỡ 12px. Nếu dài hơn 5 ký tự thì bỏ phần thập phân.

**Chi vào đâu:** bỏ donut, dùng thanh ngang xếp hạng.
- Mỗi hàng: emoji, tên, %, số tiền, thanh 8px màu `--expense`, dài theo khoản lớn nhất. Cả hàng là link.
- 5 dòng đầu, rồi "Xem cả 9" mở tại chỗ.
- Một màu mực nên không phụ thuộc màu danh mục người dùng tự chọn.

**12 tháng:** giữ cột đôi, chỉ vẽ từ tháng đầu tiên có dữ liệu. Tháng hiện tại có nhãn "đang ghi" và cột Chi mờ 55%, vì chưa trọn tháng.

**Ngân sách:** 3 mục căng nhất, thêm vạch mốc hôm nay (mục 4.4).
**Gần đây:** 5 dòng.

### 4.2 Giao dịch
- Thay bốn ô có nhãn bằng một hàng 48px: ô tìm "Tìm ghi chú" và nút "Lọc". Bên dưới là dải chip cuộn ngang: Tháng này, Chi, Thu, danh mục đang lọc (có ×). Danh sách bắt đầu ở khoảng 170px thay vì 460px.
- Nút Lọc mở bảng trượt: thời gian, loại, danh mục, ví. Nút dưới cùng "Xem 48 khoản".
- Mặc định **tháng này** thay cho "Mọi lúc".
- Đầu ngày **dính** khi cuộn: trái "Hôm nay, 23/12", phải tổng chi ngày đó. Năm chỉ hiện khi khác năm nay. Ngày nằm vắt qua hai trang thì không hiện tổng.
- Dòng: có ghi chú thì **ghi chú là chữ chính** ("Bún chả"), dòng phụ "Ăn uống, Tiền mặt". Hiện giờ cột chữ đậm toàn "Ăn uống" (`11-giao-dich-desktop.png`).
- Bỏ thùng rác ở từng dòng trên điện thoại. Xoá trong màn hình sửa, rồi toast "Đã xoá. [Hoàn tác]" trong 8 giây. Có thùng rác rồi thì **bỏ hộp hỏi xác nhận**.
- Khi có chọn nhiều: giữ lâu 450ms hoặc nút "Chọn"; thanh thao tác thay thanh dưới.
- Rỗng: "Chưa ghi khoản nào trong tháng 12." Câu "Nhấn N" chỉ hiện với `@media (hover: hover) and (pointer: fine)`.
- Lọc không ra: "Không có khoản nào khớp." và nút "Bỏ lọc".

### 4.3 Form ghi khoản
Lưới danh mục, ngày và ghi chú đang xếp dọc, nên ghi chú nằm dưới mép màn hình (`02-form-mobile.png`).
- Thứ tự mới: Số tiền (32px, căn phải, giấy kẻ), Chi/Thu/Chuyển khoản, Danh mục, Ghi chú, một hàng "Hôm nay ▾ | Tiền mặt ▾ | Lặp lại".
- **Danh mục hay dùng lên trước:** xếp theo số lần dùng trong 60 ngày, hoà thì theo `sort_order`. Hiện 7 ô và ô "Khác…". Hiện "Khác" chen giữa vì xếp theo chữ cái.
- Tự chọn danh mục theo ghi chú đã từng dùng, và ghi "Theo lần trước" cạnh nhãn.
- Danh mục đang chọn: viền mực 2px và dấu ✓ ở góc, không chỉ đổi nền.
- Ngày: hiện "Hôm nay, thứ Tư 23/12". Ô ngày của trình duyệt hiện `12/23/2026` theo ngôn ngữ trình duyệt, dễ đọc nhầm. Luôn kèm chữ của app.
- Nút Lưu ghi luôn số tiền: **"Lưu 35.000 ₫"**. "Lưu và ghi tiếp" thành nút chữ.
- Ví chỉ hiện khi có từ 2 ví.
- Lỗi: chỉ focus ô sai đầu tiên. Bỏ khung đỏ quanh cả lưới, chỉ giữ dòng chữ. Câu chữ: "Nhập số tiền, ví dụ 35k." / "Chọn một danh mục."

### 4.4 Ngân sách
- Mỗi mục trên điện thoại cao khoảng 150px vì icon sửa/xoá chiếm riêng một dòng (`11-ngan-sach-mobile.png`). Đổi: **bấm cả dòng để sửa**, xoá nằm trong hộp sửa. Còn khoảng 88px.
- Số chính là **Còn 833.000 ₫** (18px, 600). "4.167.000 trên 5.000.000 ₫" là dòng phụ.
- **Vạch mốc hôm nay** trên thanh: vị trí D / số ngày tháng, 2×16px màu mực, chú thích một lần ở đầu trang. Chỉ ở tháng này.
- Dòng phụ khi còn hạn mức: "Khoảng 92 nghìn mỗi ngày tới hết tháng" = còn lại / (số ngày tháng − D + 1).
- Đầu trang: tổng hạn mức vẽ kiểu trang vở (Hạn mức − Đã chi = Còn).
- Rỗng: "Đặt hạn mức cho một danh mục" và 3 gợi ý lấy từ dữ liệu: "Ăn uống, 3 tháng qua khoảng 4,1 triệu mỗi tháng [Đặt 4,1 triệu]".

### 4.5 Danh mục, Ví, Thùng rác, Định kỳ
- **Danh mục:** bấm dòng để sửa, bỏ icon bút và thùng rác. Hai tab Chi/Thu. Dòng phụ "42 khoản".
- **Ví:** mỗi ví một dòng 64px (emoji, tên, số dư Baloo 22px), tổng ở cuối kiểu cộng sổ với vạch mực. Không vẽ thẻ ngân hàng giả.
- **Thùng rác:** dòng phụ "Xoá hẳn sau 12 ngày", nút "Khôi phục".
- **Định kỳ chờ xác nhận:** một dải trên Tổng quan, "Có 2 khoản tới hạn: Internet, Tiền nhà. [Xem]".

### 4.6 Dữ liệu và Cài đặt
- Tách hai trang. **Sao lưu và dữ liệu:** Dữ liệu đang ở đâu, Sao lưu, Khôi phục, CSV. "Xoá sạch" ở cuối, sau đường kẻ.
- Khối đầu: "Sổ này nằm trong trình duyệt Chrome trên máy này. 664 khoản. Sao lưu lần cuối: 3 ngày trước."
- Ô chọn file nay hiện "Choose File / No file chosen" bằng tiếng Anh (`11-du-lieu-desktop.png`). Dùng `<label class="btn">` "Chọn file…" bọc input ẩn đúng cách.

### 4.7 Tải và lỗi
- Giữ ngưỡng 180ms; sau đó hiện giấy kẻ trống đúng kích thước, không khối xám nhấp nháy.
- Lỗi trong một thẻ chỉ thay thẻ đó: "Không đọc được phần này. [Thử lại]".

## 5. Khoảnh khắc thích thú

### 5.1 Lưu một khoản: vệt bút dạ (khoảnh khắc chính)
1. Bảng trượt đóng: 180ms, `cubic-bezier(.4,0,1,1)`.
2. Dòng mới hiện trong danh sách; vệt vàng quét trái sang phải bằng `transform: scaleX(0→1)`, gốc trái, 320ms, `cubic-bezier(.2,.8,.2,1)`. Giữ 1,2 giây rồi mờ trong 400ms.
3. Ô hôm nay trên lịch đổi mức màu, 200ms.
4. Toast: "Đã ghi 35.000 ₫, Ăn uống. Hôm nay đã chi 120.000 ₫. [Sửa] [Hoàn tác]". Hết 6 giây vẫn ở lại, xem 5.4.

Chỉ dùng `transform` và `opacity`. Không rung, không âm thanh, không pháo giấy.

### 5.2 Vi tương tác khác
- Bảng trượt mở: 240ms, `cubic-bezier(.2,.8,.2,1)`.
- Nhấn nút: `scale(.98)`, 80ms.
- Dòng xem trước ô nhập nhanh: hiện tức thì, không chuyển động.
- Số Còn lại: **không chạy đếm số**. Tiền phải đọc được ngay.
- `prefers-reduced-motion`: bỏ hết chuyển động; dòng mới vẫn có nền vàng tĩnh 1,6 giây.

### 5.3 Câu nhận xét
Viết hàm thuần `public/js/insights.js`: `insights({today, cur, prev, tx14, budgets, categories}) → [{id, text, href}]`. Test bằng `node --test`. Hiện **một** câu, là câu đầu tiên thoả điều kiện, cả câu là link. Chỉ hiện ở tháng này.

Ký hiệu: D là ngày hôm nay, N là số ngày trong tháng. `cur`, `prev` là hai lần gọi `summary`. `tx14` là khoản chi 14 ngày gần nhất (`limit 500`; nếu `total > 500` thì bỏ các câu tuần). Hai kỳ **luôn cùng số ngày**.

| Ưu tiên | Câu | Công thức và điều kiện |
|---|---|---|
| 1 | "Ăn uống đã vượt hạn mức 116 nghìn." | spent − limit > 0; chọn mục vượt nhiều nhất |
| 2 | "Với đà này, Ăn uống sẽ chạm hạn mức khoảng ngày 27." | ngày = ceil(limit ÷ (spent ÷ D)). Cần D ≥ 7, ≥ 5 khoản, ngày trong (D, N], và khoản lớn nhất ≤ 50% spent (loại Nhà ở, Hoá đơn trả một lần) |
| 3 | "7 ngày qua bạn chi ít hơn 7 ngày trước đó 150 nghìn. Nhiều nhất là Ăn uống." | A = tổng [D−6, D], B = tổng [D−13, D−7]. Cần mỗi kỳ ≥ 3 ngày có ghi, \|A−B\| ≥ 10% B. "Nhiều nhất" = danh mục có tổng lớn nhất trong A |
| 4 | "Đi lại tăng nhiều nhất so với cùng kỳ: thêm 320 nghìn." | max theo danh mục (tổng 1..D tháng này − cùng khoảng tháng trước). Cần D ≥ 7, tăng ≥ 20% và ≥ 2% tổng chi. Cần danh sách khoản chi cả hai kỳ |
| 5 | "Ngày chi nhiều nhất là 16/12: 1,7 triệu, phần lớn cho Mua sắm." | max `by_day.expense`, bỏ ngày có một khoản > 80% là Nhà ở. "Phần lớn" chỉ khi danh mục ≥ 50% ngày đó |
| 6 | "Cuối tuần bạn chi trung bình 640 nghìn mỗi ngày, ngày thường 310 nghìn." | trung bình trên **mọi** ngày đã qua. Cần D ≥ 14, chênh ≥ 25% |
| – | không có câu nào | ẩn khối, không điền câu chung chung |

Câu 3 tiếng Anh: "You spent 150K less in the last 7 days than the 7 before. Most went to Food."

- Dùng "7 ngày qua", không dùng "tuần này": tuần dở dang sẽ lặp lại đúng lỗi so sánh ở mục 1.
- Làm tròn: dưới 1 triệu tới 10 nghìn, trên đó tới 0,1 triệu; tiền tệ khác lấy 2 chữ số có nghĩa.
- Giọng: nêu sự thật, không khen, không trách.
- Mỗi câu là một chuỗi `t()` trọn vẹn để `strings.mjs` bắt được.

### 5.4 Thông báo và phím
- **Thông báo có nút hành động, và thông báo lỗi, không tự biến mất theo giờ.** Hết giờ thì nó chỉ nhường chỗ khi người dùng chạm ra ngoài, sang màn hình khác, hoặc bấm Esc. Có lời mời hoàn tác mới thì lời mời cũ đóng. Lý do: người dùng bàn phím và trình đọc màn hình không kịp tới nút trong vài giây.
- Thông báo chỉ có chữ tự đóng sau 4 giây, câu dài thì lâu hơn (70ms mỗi ký tự).
- **Ctrl+Z hoặc ⌘Z** bấm nút Hoàn tác đang hiện. Ô nhập đang có chữ thì phím này vẫn là hoàn tác gõ chữ. Máy có chuột thì nút ghi kèm tên phím.
- Hộp thoại đang mở thì thông báo nằm trong hộp thoại, ở mép trên màn hình, vì phần còn lại của trang bị khoá.
- **Phím tắt một chữ phải tắt được.** Hiện chỉ có N (ghi khoản mới), công tắc ở Cài đặt. Thêm phím như vậy thì dùng chung công tắc này.

## 6. README và trang giới thiệu

**Thông điệp chính:** "Ghi một dòng, biết tiền đi đâu." Phụ: "Sổ thu chi miễn phí. Không tài khoản, không quảng cáo, sổ nằm trong máy bạn."

**Trang `public/gioi-thieu.html` và `public/about.html`** (HTML tĩnh, dùng chung token và font, chỉ link về app). Link gốc `./` **vẫn mở thẳng app**; màn hình chào đã làm việc của landing.

Lỗi sẽ gặp: `sw.js` trả `./` cho **mọi** lượt điều hướng, nên máy đã cài app sẽ mở landing ra app. Phải loại hai đường dẫn này khỏi handler `fetch`. CSP của trang cũng phải giữ `default-src 'self'`.

Cấu trúc:
1. Trang vở: tiêu đề, nút "Mở sổ" (không cài gì), ảnh điện thoại Tổng quan sáng.
2. Ba bước có ảnh thật: gõ "cà phê 35k", thấy lịch ô ly, đặt hạn mức.
3. "Dữ liệu của bạn đi đâu? Không đi đâu cả." Kèm cách tự kiểm tra: tắt mạng rồi mở lại; mở tab Network xem không có yêu cầu nào mang dữ liệu; link tới dòng CSP `default-src 'self'` trong `index.html`.
4. **Giới hạn nói thẳng:** không tự đồng bộ giữa các máy; xoá dữ liệu trình duyệt là mất sổ nên cần sao lưu; không nối ngân hàng.
5. Câu hỏi: cài lên màn hình chính, đổi máy, xuất Excel.
6. Nút "Mở sổ" lần nữa, giấy phép MIT, link mã nguồn.

**README:** ảnh ghép, một câu, link dùng thử, 3 gạch đầu dòng, rồi mới tới cách tự chạy và phát triển. Tiếng Việt trước, link `README.en.md`.

**Ảnh cần có** (390×844 @2x, chụp từ sổ mẫu; script CDP có sẵn ở [`cdp.mjs`](cdp.mjs)):
1. Tổng quan sáng và tối cạnh nhau (ảnh bìa).
2. Ô nhập nhanh đang có dòng xem trước.
3. Lịch ô ly kèm câu nhận xét.
4. Ngân sách có một mục vượt.
5. Tổng quan máy tính 1440×900.
6. Ảnh chia sẻ 1200×630: trang vở và tiêu đề.

Thêm ảnh 1 và 3 vào `screenshots` của manifest để hộp cài đặt trên Android đẹp hơn. WebP, mỗi ảnh dưới 80 KB, không đưa vào `SHELL`.

## 6b. Thay đổi sau khi đo khả năng truy cập (WCAG 2.2 AA)

Đo trên giao diện thật bằng `test-frontend/a11y-browser.mjs`. Mọi token màu ở mục 2.1 đạt nên giữ nguyên. Những chỗ đã đổi:

| Chỗ | Trước | Sau | Vì sao |
|---|---|---|---|
| Cột Chi của tháng đang ghi | cả cột mờ .55 (2,46:1 sáng, 2,41:1 tối) | ruột mờ .4, viền đặc 1,5px màu `--expense` | hình cần 3:1 |
| Ô hôm nay trên lịch | viền vàng 3px | viền vàng, thêm nét `--ink` mảnh sát trong | vàng trên trắng chỉ 1,3:1 |
| Số Còn lại | 2.25rem, từ 14 ký tự thì nhỏ hơn | thêm giới hạn 9,6vw; từ 375px trở lên như cũ | trang tràn ngang ở 320px |
| Dòng kẻ, chiều cao dòng trang vở, ô lịch | px | rem, cỡ thường như cũ | chữ hệ thống lớn đè lên nhau |
| Dòng phụ của giao dịch | cắt sau một dòng | tối đa hai dòng | mất tên ví ở màn hình hẹp |
| Dải sổ mẫu, máy hẹp hơn 26rem | cao 48px | cao 68px | chữ bị cắt |
| Ô ngày khi dùng bàn phím | chữ của app | ô ngày thật của trình duyệt | không thấy đang sửa ngày, tháng hay năm |
| Biểu đồ các tháng, bố cục hẹp | dời xuống cuối bằng `order` | nằm cuối trong DOM | phím Tab nhảy xuống rồi quay lên |

**Thứ tự ở Tổng quan:** DOM, phím Tab và thứ tự đọc luôn theo thứ tự nhìn thấy. Dưới 72rem: trang vở, lịch, Chi vào đâu, Ngân sách, Gần đây, biểu đồ. Từ 72rem: hết cột trái rồi tới cột phải, biểu đồ ở cuối cột phải. Hai cột cao thấp độc lập nên lưới CSS không đặt được cả hai từ một thứ tự DOM; `inOrder()` trong `dashboard.js` dời thẻ khi đổi bố cục.

## 7. KHÔNG nên làm
- Không dùng font viết tay cho số tiền. Đã thử Mali và Playpen: trông trẻ con, Playpen nặng 195 KB.
- Không đưa ô ly vào mọi thẻ. Chỉ trang vở, màn hình chào, ô số tiền và lịch.
- Không tô vàng quá một điểm trong nội dung mỗi màn hình (tab và ô hôm nay không tính).
- Không tô đỏ khoản chi bình thường.
- Không gradient trang trí, kính mờ, thẻ ngân hàng giả, minh hoạ người 3D.
- Không giới thiệu nhiều bước, không mũi tên chỉ dẫn từng nút.
- Không hỏi "Cài ứng dụng?" tự động. Chỉ để nút trong Cài đặt.
- Không so sánh kỳ chưa trọn với kỳ trọn, ở bất kỳ đâu.
- Không để nút hành động biến mất theo giờ (mục 5.4), và không dùng `order` hay lưới để đổi thứ tự nhìn thấy khác với DOM.
- Không câu khen/chê ("Giỏi lắm!", "Bạn tiêu quá tay").
- Không viết "bảo mật tuyệt đối" hay "mã hoá": sổ trong trình duyệt không được mã hoá. Chỉ nói điều kiểm chứng được.
- Không bịa số người dùng, đánh giá hay lời khen trên trang giới thiệu.

## Tiêu chí nghiệm thu
- 360×640, lần đầu: thấy tiêu đề, ô nhập và nút Ghi mà không cuộn. Từ mở link tới lưu khoản đầu bằng mẫu bấm sẵn: 2 lần chạm.
- 390×844, có dữ liệu: thấy trọn trang vở, câu nhận xét và lịch. Khi có thêm ô nhập nhanh 56px, lịch được phép cuộn một phần.
- Không phần tử nổi nào che số tiền hoặc nút.
- Ngày 5 của tháng, app không báo "ít hơn" nếu 5 ngày đầu tháng trước chi ít hơn.
- Tắt mạng, mở lại: font, icon và app đều có. Font thêm không quá 22 KB.

## Chưa kiểm chứng
- Chưa thử trên máy Android thật, trình đọc màn hình, hay người dùng thật.
- Bản mẫu chỉ có màn hình chào và Tổng quan; các màn hình khác là đặc tả chữ.
- Trong bản mẫu còn lệch nhỏ cần chỉnh khi làm thật: icon thanh dưới chưa thẳng hàng, dấu "=" cao hơn dòng chữ, lịch thừa khoảng 24px ở đáy.

## Phụ lục: nguồn font
- Font: Baloo 2, độ đậm 700, bản cắt gọn do Google Fonts tạo qua `https://fonts.googleapis.com/css2?family=Baloo+2:wght@700&text=…` (tham số `text` là bộ ký tự bên dưới; file tải từ `fonts.gstatic.com`).
- 21.200 byte, SHA-256 `48b9e9900dc14c82cfbadcacbe127d33a6561a703f66a239212ded9e327b2431`.
- Mã nguồn font: https://github.com/EkType/Baloo2
- Giấy phép, chép nguyên văn vào `fonts/OFL.txt`: https://raw.githubusercontent.com/google/fonts/main/ofl/baloo2/OFL.txt
- Bộ ký tự (có thêm khoảng trắng không ngắt U+00A0):

```
aàáảãạăằắẳẵặâầấẩẫậbcdđeèéẻẽẹêềếểễệfghiìíỉĩịjklmnoòóỏõọôồốổỗộơờớởỡợpqrstuùúủũụưừứửữựvwxyỳýỷỹỵzAÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬBCDĐEÈÉẺẼẸÊỀẾỂỄỆFGHIÌÍỈĨỊJKLMNOÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢPQRSTUÙÚỦŨỤƯỪỨỬỮỰVWXYỲÝỶỸỴZ0123456789 .,:;!?+-−–×=/%()"'’“”…₫$€£¥&
```
