# Nhập sao kê ngân hàng từ file: nghiên cứu và đặc tả

Các nguồn được đọc ngày 23/12/2026. Định dạng file của ngân hàng thay đổi theo thời gian, nên hãy xem ngày của từng nguồn trước khi dựa vào nó.

## 0. Kết luận dùng ngay

1. **Đọc XLSX không cần thư viện là khả thi.** Bố cục thật đã rõ cho Vietcombank, MB, BIDV, Techcombank và MoMo.
2. **Không tìm được cấu trúc file cá nhân của VietinBank, TPBank, VPBank, Sacombank, Agribank.** ACB chỉ biết một phần. Các ngân hàng này phải dựa vào bộ dò tổng quát.
3. **Dùng cột số dư để tự kiểm chứng.** Hệ thức `số dư trước + có − nợ = số dư sau` xác nhận cùng lúc cột nào nợ/có, dấu ngăn nghìn và thứ tự dòng.
4. **File XLS của Techcombank có mật khẩu.** Bộ đọc ZIP sẽ không mở được, cần báo lỗi riêng.
5. **Đuôi `.xls` không nói lên định dạng.** File `.xls` của Vietcombank có thể là HTML. Phải nhận dạng bằng byte đầu.
6. **Đừng kỳ vọng đoán danh mục theo từ khóa.** Dự án HeyMai đo trên 303 dòng thật của 4 người: lần đoán đầu đúng 7,3%. Giả lập nhớ danh mục theo người nhận thì đạt 46,5% [6].

### Mức bằng chứng

- **[A]** Mã nguồn mở mà tác giả ghi là đã đối chiếu file thật, hoặc tài liệu gốc mở được. Người nghiên cứu **không cầm file thật nào**, chỉ đọc parser và file giả lập cùng bố cục.
- **[B]** Bài hướng dẫn hoặc báo của bên thứ ba.
- **[C]** Mã nguồn mở không nói dựa trên file thật, hoặc dữ liệu tự tạo. Chỉ dùng làm gợi ý.
- **[N]** Nhớ hoặc suy luận, chưa đối chiếu nguồn.

Số trong ngoặc vuông như [6] trỏ tới danh sách nguồn ở mục 9.

## 1. Bảng theo ngân hàng

### 1.1. Nơi tải, định dạng, giới hạn

| Ngân hàng | Nơi tải | Định dạng | Giới hạn |
|---|---|---|---|
| Vietcombank | VCB Digibank web/app → Tài khoản → Sao kê / Lịch sử giao dịch [B, 19/08/2026][1] | Excel hoặc PDF [B][1]; bản `.xls` ruột HTML [A, 14/09/2026][2] | Không tìm được |
| Techcombank | App → Tài khoản & Thẻ → Quản lý tài khoản → Tải sao kê tài khoản (trang ngân hàng, metadata 09/12/2026, có nhãn "đã hết hạn") [3] | PDF hoặc XLS, **có mật khẩu 10 ký tự**: 6 số cuối CCCD + 4 số cuối SĐT [3][4] | Không tìm được |
| MB | App → Tổng số dư VND → chọn TK → Truy vấn; web online.mbbank.com.vn [B, 05/09/2026][5] | Bài [5] ghi PDF/CSV; parser thật đọc `.xlsx` [A][6]. **Mâu thuẫn, cần file thật** | Không tìm được cho cá nhân |
| VietinBank | iPay web → Lịch sử giao dịch / Sao kê [B, 19/08/2026][7] | Web: Excel, PDF. App thiên về PDF/email [7]. Gặp cả `.xlsx` và `.xls` [2] | Không tìm được |
| BIDV | SmartBanking → Tài khoản thanh toán → tải hoặc gửi email [B, 19/08/2026][8] | "Chủ yếu PDF" [8]; có `.xlsx` [A][6] và `.xls` [2] | Không tìm được |
| ACB | ACB ONE app/web → Lịch sử giao dịch → Xuất sao kê [B, 19/08/2026][9] | Excel, PDF [9]; `.xlsx` [2] | Thường 3 tháng/lần [9] |
| TPBank | App có mục "Lấy sao kê/xác nhận" (chỉ thấy trong kết quả tìm kiếm) | Không tìm được | Không tìm được |
| VPBank | NEO → Tài khoản → Sao kê → Xuất (vpbank.com.vn, 07/03/2023) [10] | Không tìm được | Bài nói chung "1–3 tháng" [10] |
| Sacombank | Không tìm được hướng dẫn xuất tài khoản thanh toán | `.xls` [2] | Không tìm được |
| Agribank | Internet Banking → Xem lịch sử → "Tải file Excel" [B, 24/12/2025][11] | Excel [11] | 30 ngày/lần tra cứu [11] |
| MoMo | Lịch sử GD → biểu tượng 4 ô → Tải dữ liệu giao dịch → nhập email (momo.vn, 03/11/2025) [12] | Excel qua email, chậm nhất 2 giờ | 12 tháng gần nhất [12] |
| ZaloPay | Không tìm được chức năng xuất file cho cá nhân | – | – |

### 1.2. Cấu trúc file (tên cột nguyên văn)

Số dòng phía trên bảng dưới đây lấy từ **file giả lập** của các dự án nguồn. Đừng mã hóa cứng. `\n` là xuống dòng trong ô.

#### Vietcombank `.xlsx` [A][6]

- Tên sheet trong file giả lập: `Vietcombank_Account_Statement`. Khoảng 8 dòng trên bảng, cột A trống.
- Cột:
  - `STT\nNo.`
  - `Ngày/\nTNX Date/ Số CT/ Doc No`
  - `Số tiền ghi nợ/\nDebit`
  - `Số tiền ghi có/\nCredit`
  - `Số dư/\nBalance`
  - `Nội dung chi tiết/\nTransactions in detail`
- **Ô ngày gộp ngày và số chứng từ:** `01/10/2026\n5091 - 10001`. Không có giờ.
- Nghìn dùng dấu phẩy (`150,000`), bên không phát sinh để trống.
- Cuối bảng: `Tổng số/ Total:`, `Số dư cuối kỳ/ Closing balance:`, lời cảm ơn. Số ở các dòng này có hậu tố ` VND`.

#### Vietcombank: hai biến thể PDF công khai

- PDF Hải Phòng 22/09/2024 (đã tải và trích được chữ) [A][13]: `Ngày giao dịch | Số tham chiếu | Số tiền ghi nợ | Số tiền ghi có | Mô tả`. Không có số dư, số dạng `500,000.00`.
- PDF MTTQ 09/2024 (đọc qua bản trích chữ của người khác) [A][14]: nghìn dùng **dấu chấm** (`50.000`).
- Vậy cùng một ngân hàng có 3 kiểu số. **Không được gán dấu ngăn nghìn theo ngân hàng.**

#### MB `.xlsx` [A][6]

HeyMai khớp 239/239 dòng của một sao kê thật. Dự án độc lập [15] cho cùng bố cục.

- Khoảng 6 dòng trên bảng, có tiêu đề "SỔ PHỤ CHI TIẾT KIÊM BÁO NỢ/BÁO CÓ".
- **Hai dòng tiêu đề, Việt rồi Anh:**
  - `Ngày giao dịch | Ngày hạch toán | Số bút toán | Phát sinh nợ | Phát sinh có | Số dư lũy kế | Nội dung | Đơn vị thụ hưởng/ Đơn vị chuyển | Tài khoản | Ngân hàng đối tác`
  - `Transaction date | Accounting Date | Transaction No | Debit | Credit | Accumulated balance | Details | Beneficiary/Applicant | Account | Remitter Bank`
- Ngày `dd/mm/yyyy HH:MM:SS`, nghìn dấu phẩy.
- Cuối bảng: `Tổng phát sinh trong kỳ / Total`, `Số dư cuối kỳ / Closing Balance: …`, `Chứng từ này được xuất tự động…`.
- Bẫy:
  - Phí SMS có 2 dòng chung một mã nhưng khác số tiền.
  - Mô tả bị ngắt giữa từ (`STARBU CKS`).

#### BIDV `.xlsx`, mẫu CT001/KH [A][6]

- Khoảng 5 dòng trên bảng, cột A trống.
- Cột: `STT | Ngày giao dịch | Ngày hiệu lực | Mã giao dịch | Phát sinh nợ | Phát sinh có | Số dư | Số chứng từ | Mã GDV | Mã CN | Diễn giải | Tài khoản đổi ứng | Tên đối ứng | Ngân hàng đối ứng | Số tham chiếu`. Chữ "đổi ứng" chép nguyên văn từ file giả lập.
- Dòng tiêu đề thứ hai, tiếng Anh trong ngoặc: `(No) (Trans.Date) (EFD.Date) (Trans.Code) (Debit amount) (Credit amount) (Balance) SEQ No.`
- Tiếp theo là các dòng `Số dư đầu kỳ` và `(Opening balance)`.
- Ngày có giờ. Số không có dấu ngăn. **Bên không phát sinh ghi 0** chứ không để trống.
- `Mã giao dịch` là mã loại (`DD`, `DW`, `IIPD`), **không phải mã duy nhất**. HeyMai dùng `Số chứng từ`.
- Cuối bảng: `Cộng phát sinh`, `Số dư cuối kỳ`, chữ ký.

#### Techcombank cá nhân `.xlsx` [A][6][15][16]

Ba dự án mô tả khớp nhau.

- Bảng rất thưa, khoảng 43–50 cột do ô gộp.
- Cột: `Ngày giao dịch (1)\nTransaction Date | Đối tác\nRemitter | NH Đối tác\nRemitter Bank | Diễn giải\nDetails | Số bút toán\nTransaction No | Nợ TKTT\nDebit | Có TKTT\nCredit | Số dư (2)\nBalance`
- Ngày không có giờ, nghìn dấu phẩy, mã dạng `FT…\BNK` (dấu `\` ở đây là ký tự thật).
- Bẫy:
  - **Chân trang nằm giữa bảng** (ngày giờ in, "Phiếu này được in từ…", số trang).
  - `Số dư cuối kỳ/ Ending balance` nằm ở **cột Nợ**.
  - Dòng trả lãi không có mã bút toán.
  - File khai sai kích thước (`dimension` = A1:A1), không được tin.
  - Sau bảng có thể có phụ lục "Sinh lời tự động", phải dừng ở `Số dư cuối kỳ`.
- Biến thể thứ hai [15]: tiêu đề sau chuẩn hóa là `ngay, dien giai, chi tiet, no, co, so du`.

#### ACB

- `Ngày | Số GD | Diễn giải | Ghi nợ | Ghi có | Số dư`, ngày `dd-mm-yy`, nghìn dấu chấm. Theo báo cáo DOS/Give trích hướng dẫn ACB 2014 và 2019 [17]; đây là lưới trên màn hình và bản in, không phải file Excel. PDF 2014 tải được nhưng không trích ra được các tên cột này, nên **chưa tự xác nhận**.
- Biến thể [C][18]: `Ngày giao dịch, Số GD, Số tiền rút ra, Số tiền gửi vào, Số dư, Nội dung giao dịch`.
- Biến thể cổng cũ 2024, theo [17]: mô tả nằm ở **dòng riêng dưới giao dịch**.

#### VietinBank, Sacombank, Agribank

Không tìm được tên cột.

#### TPBank, VPBank

Không tìm được nguồn thật. Có preset của một app [C][19], chưa kiểm chứng:

- TPBank: `Ngày, Nội dung, Số tiền, Số dư`
- VPBank: `Ngày giao dịch, Số tiền, Nội dung, Loại giao dịch`

#### MoMo `.xlsx` [A][6]

Tác giả ghi là đo trên 2 file thật, 10/2026.

- Dòng 1 là tiêu đề: `STT | Thời gian | Mã giao dịch | Loại giao dịch | Tài khoản chuyển | Tên định danh Tài khoản chuyển | Tài khoản nhận | Tên định danh Tài khoản nhận | Số Tiền | Số Dư Sau giao dịch | Trạng Thái GD`. Hai cột "Tên định danh" có xuống dòng trong ô, nên khớp theo chữ đầu.
- **Một cột số tiền có dấu** (âm là tiền ra). Dòng mới nhất ở trên. Ngày `dd/mm/yyyy HH:MM:SS`.
- Mô tả nằm ở `Loại giao dịch` ("Thanh toán cho …", "Chuyển đến …", "Nhận từ …").
- Bẫy:
  - Phải bỏ dòng có `Trạng Thái GD` khác "Thành công".
  - Nạp Túi Thần Tài sinh **hai dòng**: bỏ dòng có tài khoản chuyển là `momo_root` và loại bắt đầu bằng "Nạp tiền vào Túi Thần Tài". Giữ dòng "Tiền lời Túi Thần Tài".
  - Số dư lẫn giữa ví và túi nên **không kiểm chứng được bằng số dư**.

## 2. Biến thể tên cột

Các tên dưới đây đã bỏ dấu và chuyển chữ thường. **In đậm** là có trong bố cục mức [A]. Còn lại là [C].

| Vai trò | Biến thể |
|---|---|
| Ngày | **ngay giao dich**, **ngay**, **tnx date**, **transaction date**, **trans.date**, **thoi gian**, ngay gd, txn date, date |
| Ngày phụ (chỉ dùng khi thiếu ngày chính) | **ngay hach toan**, **accounting date**, **ngay hieu luc**, **efd.date**, ngay hl, value date, posting date, ngay kh thuc hien |
| Mô tả | **noi dung chi tiet**, **transactions in detail**, **noi dung**, **details**, **dien giai**, **mo ta**, **loai giao dich** (chỉ MoMo), noi dung giao dich, description, remark, narrative |
| Ghi nợ | **so tien ghi no**, **phat sinh no**, **no tktt**, **debit**, **debit amount**, ghi no, so tien rut ra, rut ra, rut tien, tien ra, no, withdrawal, dr |
| Ghi có | **so tien ghi co**, **phat sinh co**, **co tktt**, **credit**, **credit amount**, ghi co, so tien gui vao, gui vao, gui tien, tien vao, co, deposit, cr |
| Số tiền có dấu | **so tien**, amount, gia tri, so tien gd |
| Chiều (đi với số tiền không dấu) | loai giao dich, cr/dr, loai |
| Số dư | **so du**, **balance**, **so du luy ke**, **accumulated balance**, **so du sau giao dich**, running balance, so du cuoi |
| Mã giao dịch | **so but toan**, **transaction no**, **so chung tu**, **seq no**, **so ct**, **doc no**, **so tham chieu**, **ma giao dich**, so gd, reference |
| Đối tác | **don vi thu huong/ don vi chuyen**, **beneficiary/applicant**, **doi tac**, **remitter**, **ten doi ung**, **ten dinh danh tai khoan nhan/chuyen** |
| Trạng thái | **trang thai gd** |

- `no` và `co` chỉ được khớp **trùng cả ô**, không khớp chuỗi con.
- Techcombank Business có thêm cột `Phí`, `Thuế GTGT` riêng trong sao kê tháng [17].

## 3. Mẫu tin biến động số dư

Tên và số tài khoản đã được che hoặc thay. Dấu ` / ` trong các mẫu là xuống dòng.

### 3.1. Mẫu có gốc thật [A]

Lấy từ kho mẫu tin người dùng zenmoney/sms-formats [20], hoặc từ parser ghi rõ là viết theo mẫu thật [21][22].

```text
VCB app:    Số dư TK VCB 10xxxxxx29 -65,000 VND lúc 22-02-2024 11:31:18. Số dư 1,886,900 VND. Ref MBVCB.5353444593.<TÊN> transfer.CT tu <TK> <TÊN> toi<TK> <TÊN>
VCB SMS:    SD TK 1234567890 -303,000VND luc 05-03-2024 20:24:35. SD 301,211,180VND. Ref MBVCB.…
VCB thẻ:    The VCB Visa 428310...814 su dung tai <NƠI> so tien 180,000 VND luc 05-04-2020 10:15:12
BIDV:       TK 880xxx3447 tai BIDV -325,440VND vao 14:11 18/04/2026. So du:102,526VND. ND: Retail-…-Lazada VN
BIDV EN:    Transaction time: 18:41 22/04/2026 Accounts: … Transaction amount: -500,000 VND Ending balance: 567,380 VND Transaction note: … Transaction code: …
BIDV thẻ:   Thẻ 5119xx5218, số tiền 14,000 VND; Grab* …; 20/11/2026 19:52:07
TPBank:     (TPBank):16/06/21;16:34 TK: xxxx9314401 PS: -65.000VND SD: 2.366.571VND SD KHA DUNG: 2.366.571VND ND: …
            (mẫu 08/12/2026 tách dòng và có thêm dòng cuối "SO GD: …") [21]
TCB EN:     Account 1234567890 Amount: - 175,000 Balance: 47,796,020 GD THE QUA POS SO THE … NGAY 06/03/2023 TAI <NƠI> APPCODE …
TCB push:   tiêu đề "+ VND 10,000"; thân "Account: … / Balance: VND 1,500,954 / <nội dung>. Ma tham chieu <6 số>" (12/2026) [21]
VietinBank: VietinBank: 16/10/2026 07:38 / TK: … / GD: -50,000 VND / SDC: xxx,000 VND / ND: … (người dùng cung cấp, 16/10/2026) [22]
```

### 3.2. Mẫu chỉ thấy trong test hoặc README [C]

Nhiều dự án độc lập giống nhau nên khá tin được, nhưng chưa xác nhận là tin gốc [23].

```text
MB:             TK 03xxx45|GD: +50,000VND 13/02/25 15:41 |SD: 1,234,567VND|ND: …     (có thể có |TU: hoặc |DEN: trước ND)
ACB:            ACB: TK 10203040(VND) + 250,000 luc 09:15 03/12/2026. So du 15,250,000. GD: …     ("GD:" ở đây là NỘI DUNG)
Agribank:       Agribank: 21:00 26/11/2026 Tài khoản 19…: -20,000VND. Nội dung giao dịch: …. Số dư cuối: 56,056VND
Sacombank:      Sacombank 27/10/2026 12:30 TK:0601xxxx PS:-99,000VND So du kha dung:1,901,000VND ND:…
VietinBank mới: Thời gian: … / Tài khoản: … / Giao dịch: -75,000VND / Số dư hiện tại: … / Nội dung: …
MoMo:           Bạn đã nhận 500.000đ từ …
ZaloPay:        Thanh toán thành công 45.000đ tại …
```

- **VPBank:** không tìm được mẫu đáng tin.
- **MoMo/ZaloPay:** không có dấu +/−, phải suy chiều từ động từ.

### 3.3. Regex tổng quát

Đã chạy thử: đúng 14/14 mẫu tin và loại đúng 1 tin OTP. Mẫu thử là các mẫu trên và biến thể rút gọn, trong đó có mẫu [C], nên đây chưa phải kiểm chứng trên tin thật mới.

```js
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

// Chạy trên fold(text). Nhóm 1 là dấu, nhóm 2 là số tiền.
const AMOUNT = /(?:^|[^0-9a-z])([+\-\u2212\u2013])\s*(?:vnd\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,})(?![\d])/;

// Loại trước khi tìm số tiền.
const OTP = /\botp\b|ma xac thuc/;
```

- Lấy **kết quả đầu tiên**, vì nội dung chuyển khoản có thể chứa số tiền khác.
- Loại OTP trước. Tin OTP của VCB có câu "amount 500,000 VND".
- Bỏ dấu bằng NFD là bắt buộc: thông báo iPhone có thể gửi chữ dạng tổ hợp rời [21].
- Nội dung nằm sau `ND:`, `Nội dung:`, `Nội dung giao dịch:`, `Ref`, `Transaction note:`; riêng ACB là `GD:`.
- **Chưa xử lý:** tin thẻ không dấu (coi là chi), tin ví không dấu, số tiền dưới 1.000 đ.

## 4. Phần rác trong mô tả

| Mẫu | Ví dụ / ghi chú |
|---|---|
| VCB → VCB hoặc đi ngoài | `MBVCB.<số>.<số>.<NỘI DUNG>.CT tu <TK> <TÊN> toi <TK> <TÊN> [tai <NH>]` [A]. Giữ nội dung và người bên kia (tiền ra lấy sau `toi`, tiền vào lấy sau `CT tu`) |
| VCB đơn giản | `MBVCB.7105247970.bao lu.CT`; nội dung có thể rỗng: `MBVCB.7104575037..CT` [A][13] |
| VCB nhận liên ngân hàng | `5344IBT1hW253JC1.<ND>.20251210.165914.<TK>.<TÊN>.970403` (số cuối là mã BIN ngân hàng) [A][20]; `292976.010924.013647.<ND>`; tiền tố số rất dài `0200970405…` [A][14] |
| VCB định kỳ | `VCB.CTDK.31/03/2024.<TÊN>. CT tu …` [A][14] |
| VCB trả qua QR | `toi VQRQ… <CỬA HÀNG>` [A][6] |
| Techcombank | `FT\d+(\\BNK)?`; đuôi `. Ma tham chieu \d{6}` [A] |
| MB | Đầu `CUSTOMER `; trong nội dung có `… DEN: <TÊN>` [A][6] |
| BIDV | `TKThe :<TK>, tai <NH>. <ND> -CTLNHIDI…` [A][20] |
| ACB | Đuôi `GD 6342BIDVELQ4BYZI 081226-20:57:27` [C][23] |
| MoMo gửi sang | `<số>-<TÊN> chuyen tien qua MoMo-<ND>-…-MOMO<số>MOMO…` [C][24] |

### Quy tắc đề xuất

- Luôn **giữ mô tả gốc**. Bản làm sạch chỉ để hiển thị và đoán danh mục.
- Xóa chuỗi từ 6 chữ số trở lên và mã trộn chữ-số từ 10 ký tự trở lên. Nếu làm sạch xong mà rỗng thì hiện tên đối tác.
- Ưu tiên cột đối tác khi có. Nhớ danh mục **theo người nhận và chiều tiền**.
- Trong 303 dòng của HeyMai, 30% là tiền **vào** nhưng người dùng gán mục **chi** (người nhà gửi tiền nhà, bạn trả tiền ăn) [6].

## 5. Kỹ thuật đọc file

### 5.1. Giải nén trong trình duyệt

Nguồn đã đọc: MDN sửa 22/06/2026 [25], dữ liệu tương thích của MDN [26], caniuse [27].

| Trình duyệt | `DecompressionStream` | `'deflate-raw'` |
|---|---|---|
| Chrome / Chrome Android | 80 | **103** |
| Edge | – | **103** |
| Firefox | 113 | **113** |
| Safari / iOS | 16.4 | **16.4** |

- caniuse ghi 96,22% người dùng toàn cầu.
- MDN: chạy được trong Web Worker; định dạng không hỗ trợ ném `TypeError`.
- Nên thử `new DecompressionStream('deflate-raw')`, nếu lỗi thì mời người dùng cập nhật trình duyệt.

### 5.2. Đọc ZIP [N]

- Tìm EOCD (`PK\5\6`) từ cuối file, đọc central directory và lấy kích thước nén **từ đó**. Header cục bộ có thể ghi 0.
- Phương thức 0 là không nén, 8 là deflate.
- Cắt đúng số byte nén. Thừa byte sau luồng sẽ gây lỗi.
- ZIP64 nhận ra khi trường bằng `0xFFFFFFFF` hoặc `0xFFFF`. Sao kê cá nhân khó gặp, chỉ cần báo lỗi rõ.
- Chống bom ZIP: HeyMai giới hạn 60 MB sau giải nén và 400 mục [6].

### 5.3. Nội dung bảng

- Đường dẫn sheet lấy từ `xl/workbook.xml` và file `.rels`, không giả định `sheet1.xml` [N].
- Kiểu ô: `s`, `inlineStr`, `str`, `n`, `b`, `e`, `d` (đọc từ [28]).
- `s` là chỉ số vào sharedStrings. Phải nối mọi `<t>` trong các `<r>` và bỏ `<rPh>` [N].
- Vị trí cột lấy từ thuộc tính `r` (ví dụ "AQ12"), không đếm thứ tự `<c>`. Bỏ qua `dimension` vì Techcombank ghi sai.
- **Ô ngày:** `c@s` → `cellXfs[s].numFmtId`. Id dựng sẵn 14–17 và 22 là ngày; 18–21 và 45–47 là giờ (đọc từ [29]). Id tùy biến: xem `formatCode` có d/m/y sau khi bỏ phần trong ngoặc kép và ngoặc vuông [N].
- **Serial:** hệ 1904 lệch 1.462 ngày so với hệ 1900 (đọc từ [30]). Công thức `ms = (serial − 25569) × 86400000`, đọc bằng `getUTC*`; hệ 1904 cộng thêm 1462 vào serial [N]. Cờ là `date1904` trong `workbookPr`.
- Ở các bố cục [A], ngày và tiền chủ yếu là **chuỗi**. Nhánh serial là dự phòng, hay gặp khi người dùng mở rồi lưu lại bằng Excel.

### 5.4. Nhận dạng bằng byte đầu

| Byte đầu | Là gì | Xử lý |
|---|---|---|
| `50 4B 03 04` | XLSX | Đọc |
| `D0 CF 11 E0` | `.xls` nhị phân **hoặc XLSX có mật khẩu** [N] | Tìm chuỗi UTF-16LE `EncryptedPackage` để phân biệt |
| `<`, `<html`, `<table` | HTML đội lốt `.xls` | `DOMParser`, đọc `<table>`, xử lý colspan/rowspan |
| `%PDF` | PDF | Hướng dẫn tải bản Excel |
| Khác | CSV | Dò `;`, `,`, tab; thử UTF-8, UTF-16, rồi `windows-1258` (`TextDecoder` hỗ trợ [31]) |

- **File có mật khẩu:** luồng `\EncryptedPackage` chứa toàn bộ file gốc đã mã hóa (đọc từ [32]). Giải bằng WebCrypto là khả thi nhưng tốn công (đọc OLE, băm lặp nhiều vòng) [N]. Bản đầu nên báo: "File có mật khẩu. Hãy mở bằng Excel, lưu lại bản không mật khẩu".
- **`.xls` nhị phân (BIFF8):** làm được nhưng phải tự viết bộ đọc OLE và bản ghi BIFF [N]. Khuyên bản đầu không hỗ trợ và hướng dẫn lưu lại thành `.xlsx`. Sacombank, BIDV, VietinBank đều có `.xls` [2], nên đây là khoảng trống thật.

### 5.5. PDF

- Không xác nhận được ngân hàng nào **chỉ** cho PDF. BIDV được mô tả là "chủ yếu PDF" [8].
- Có lớp chữ: PDF Vietcombank Hải Phòng (đã trích được chữ) [13] và PDF MTTQ [14]. Dự án [15] có parser PDF cho Techcombank và MB.
- GPAcc nói đọc được PDF ký số của mọi ngân hàng, còn bản scan (ảnh) thì không [2].
- Tự viết bộ đọc PDF không thư viện tốn công hơn XLSX nhiều [N]. Nên để ngoài bản đầu.

## 6. Thuật toán dò tiêu đề và ghép cột

1. **Nhận dạng byte → lưới ô chuỗi** `grid[r][c]`, giữ xuống dòng trong ô.
2. **Chuẩn hóa ô tiêu đề:** bỏ dấu, chữ thường, bỏ `(1)`/`(2)`, gộp khoảng trắng. Tách theo `\n` và `/` thành các phần, giữ cả chuỗi đầy đủ.
3. **Dò dòng tiêu đề** trong 60 dòng đầu của mọi sheet. Điểm mỗi ô: trùng cả ô 3, trùng một phần 2, chứa cụm từ trọn vẹn 1. Dòng hợp lệ cần **ngày + (nợ và có, hoặc số tiền)**. Chọn dòng điểm cao nhất.
4. **Dòng tiêu đề thứ hai:** nếu dòng ngay dưới cũng khớp từ 3 vai trò trở lên và không có ngày hợp lệ thì gộp (MB, BIDV; hoặc kiểu "Phát sinh" ở trên, "Nợ/Có" ở dưới).
5. **Gán cột** theo điểm giảm dần, mỗi cột một vai trò. Ưu tiên: số dư trước số tiền; ngày giao dịch trước ngày hiệu lực; `Loại giao dịch` chỉ là mô tả khi không có cột mô tả nào khác.
6. **Lọc dòng dữ liệu:** ô ngày phải **bắt đầu** bằng ngày hợp lệ và dòng có số tiền khác 0. Bỏ qua dòng không đạt thay vì dừng, vì Techcombank có chân trang giữa bảng. Dừng ở `so du cuoi ky`, `closing/ending balance`. Bỏ `so du dau`, `tong`, `cong`, `total` nhưng ghi lại để đối chiếu.
7. **Ngày:** `^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})`, luôn **ngày trước tháng**, thêm dạng `yyyy-mm-dd`. Phần còn lại của ô là giờ hoặc số chứng từ (VCB). Không có giờ thì đánh dấu là không có, đừng bịa 00:00.
8. **Số tiền:** bỏ VND, đ và khoảng trắng; đuôi `[.,]\d{2}$` là phần lẻ; `[.,]` theo sau đúng 3 chữ số là ngăn nghìn; dạng khác báo lỗi. Ô kiểu số dùng thẳng. Coi `0`, trống, `-` là không phát sinh.
9. **Chiều tiền:** hai cột nợ/có; hoặc một cột có dấu; hoặc cột chiều; cuối cùng suy từ biến động số dư.
10. **Kiểm chứng số dư** theo cả hai chiều (cũ→mới, mới→cũ):
    - Khớp từ 95% số dòng: nhập, hiện "đã đối chiếu".
    - Không khớp: thử đổi vai nợ/có. Vẫn không khớp thì hiện bước ghép cột tay có điền sẵn.
    - Không có số dư: đối chiếu với dòng tổng nếu có, và luôn cho xem trước 5 dòng.
11. **Không tìm được tiêu đề:** suy cột từ dữ liệu (cột toàn ngày, cột chữ dài nhất, bộ ba cột số thỏa hệ thức số dư).
12. **Chống trùng khi nhập chồng kỳ:** khóa = tài khoản + mã + ngày + số tiền có dấu + số dư. Không dùng riêng mã (MB trùng mã). Không dùng riêng ngày + tiền + mô tả (hai ly cà phê giống nhau là hai giao dịch).
13. **Nhớ ghép cột** theo dấu vân tay của dòng tiêu đề, để lần sau không hỏi lại.

Ngưỡng 60 dòng, 95% và thang điểm 3/2/1 là đề xuất [N], cần chỉnh khi có file thật.

## 7. Cần xin file thật từ người dùng

Nhắc người dùng thay tên, số tài khoản và nội dung, nhưng **giữ nguyên tiêu đề, dạng ngày, dạng số, dòng đầu và dòng cuối**. Lưu lại bằng Excel có thể đổi định dạng gốc, nên lý tưởng là một công cụ trong app xuất "khung file" đã ẩn dữ liệu.

**Ưu tiên cao (hiện chưa biết cấu trúc)**

1. VietinBank iPay web (`.xls`/`.xlsx`).
2. Agribank "Tải file Excel".
3. TPBank, VPBank, Sacombank: có cho Excel không, tên cột là gì.
4. ACB ONE Excel hiện nay.

**Cần xác nhận**

5. Techcombank app: file "XLS" là XLSX mã hóa hay BIFF? Mật khẩu có đúng công thức ở mục 1.1?
6. MB: CSV hay XLSX? Nếu CSV thì dấu phân cách và bảng mã nào?
7. Vietcombank: web so với app; bản `.xls` HTML có cùng tên cột không?
8. BIDV: người dùng cá nhân có lấy được Excel từ app không?
9. MoMo: một file mới, có giao dịch thất bại và Túi Thần Tài.
10. ZaloPay: có chức năng xuất không?
11. Tin biến động số dư gốc của VPBank, Sacombank, Agribank, MB, ACB, MoMo, ZaloPay.

## 8. Những gì không truy cập được

- PDF "VietinBank ERP UseCase Sao kê v1.0" trên developer.vietinbank.vn: lỗi phân giải tên miền. Đáng thử lại, có thể chứa tên trường.
- Hai kho GitHub `hoc2k1/expo-so-chi-tieu` và `ElevitionMinhHoang/AI-Business-Analysis-TCB`: GitHub báo không tìm thấy.
- Không tìm được bài hướng dẫn xuất file chính thức của TPBank, Sacombank, Agribank, ZaloPay.
- Nhiều trang web được đọc qua công cụ tóm tắt, nên câu trích từ bài báo có thể không đúng từng chữ. Tên cột và mẫu tin được đọc trực tiếp từ mã nguồn, trừ phần ACB theo [17].

## 9. Nguồn

- [1] https://vietbooks.vn/blog/sao-ke-ngan-hang/nhap-sao-ke-vietcombank-tu-dong/
- [2] https://github.com/quocphuoc88/GPAcc-Releases/releases/tag/v2.0.12
- [3] https://techcombank.com/thong-tin/blog/sao-ke-luong
- [4] https://vietbooks.vn/blog/sao-ke-ngan-hang/cach-lay-sao-ke-techcombank/ (05/09/2026)
- [5] https://vietbooks.vn/blog/sao-ke-ngan-hang/cach-lay-sao-ke-mb-bank/
- [6] https://github.com/shinohara-tran/HeyMai (`src/vnfin/parsers/`, `tests/`, `docs/decisions/05` và `14`; commit 22/12/2026)
- [7] https://vietbooks.vn/blog/sao-ke-ngan-hang/cach-lay-sao-ke-vietinbank/
- [8] https://vietbooks.vn/blog/sao-ke-ngan-hang/cach-lay-sao-ke-bidv/
- [9] https://vietbooks.vn/blog/sao-ke-ngan-hang/nhap-sao-ke-acb-tu-dong/
- [10] https://www.vpbank.com.vn/bi-kip-va-chia-se/corporate-story-and-tips/corporate-sat-category/tim-hieu-sao-ke-la-gi
- [11] https://dienmaycholon.com/kinh-nghiem/cach-xem-lich-su-giao-dich-agribank
- [12] https://www.momo.vn/tin-tuc/thong-bao/ban-tin-gop-y-va-tinh-nang-moi-thang-10-2025-8097
- [13] https://cdn.haiphong.gov.vn/gov-hpg/SiteFolders/Root/6464/tintuc/2024/9/22.9-cap-nhan-ds-ung-ho-tai-nh-vietcombank.pdf
- [14] https://github.com/bhbghghbgb/yagusk (`remnants/vcb_firstpage_elements.txt`), https://github.com/CallMeIAmTDF/chuyen_du_lieu_sao_ke
- [15] https://github.com/fchienvuhoang/dh (`src/lib/mbbank*.ts`, `src/lib/techcombank*.ts`)
- [16] https://github.com/maxubrq/wealthmetrics (`src/import/parsers/techcombank.ts`)
- [17] https://github.com/DOS/Give (`docs/research/bank-statements.md`, 31/10/2026; parser của họ dùng dữ liệu tổng hợp)
- [18] https://github.com/duksosleepy/lug-back (`src/accounting/bank_configs.py`, 2025)
- [19] https://github.com/trile0000/moneymoney (`js/features/csvWizard.js`)
- [20] https://github.com/zenmoney/sms-formats (`src/*-vn_*`)
- [21] https://github.com/maingocanh1702/my-money-went-bot (`handlers/noti_parser_tcb.py`, `noti_parser_tpb.py`, `noti_parser_ocb.py`)
- [22] https://github.com/triet4p/aegis-f (`artifacts/sprint-3/handoffs/vietinbank-notification-context.md`)
- [23] https://github.com/at6pm/6pm, https://github.com/ptn1411/pay-personal, https://github.com/khoa95hg/ios-bank-noti-api, https://github.com/LightKnight3r/hotrothue-gateway, https://github.com/dunkeyyfong/LoaTienVe-iOS
- [24] https://github.com/FinMate-Team-BE/FinMate_BE (`ai-service/app/data/provider_patterns.json`)
- [25] https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream/DecompressionStream
- [26] https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/DecompressionStream.json
- [27] https://caniuse.com/mdn-api_decompressionstream_decompressionstream_deflate-raw
- [28] https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.cellvalues
- [29] https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.numberingformat
- [30] https://support.microsoft.com/en-us/office/date-systems-in-excel-e7fe7167-48a9-4b96-bb53-5612a800b487
- [31] https://developer.mozilla.org/en-US/docs/Web/API/TextDecoder/encoding
- [32] https://learn.microsoft.com/en-us/openspecs/office_file_formats/ms-offcrypto/b60c8b35-2db2-4409-8710-59d88a793f83

Chưa kiểm tra giấy phép của các kho mã nguồn trên. Muốn chép mã, không chỉ tham khảo bố cục, thì phải kiểm tra giấy phép từng kho.

## 10. Bộ dữ liệu thử nên dựng

Mọi tên, số tài khoản và nội dung phải là dữ liệu bịa. Không đưa sao kê thật vào kho mã. Các con số dưới đây đã tính cho khớp số dư, có thể dùng thẳng. Cột "Số dư" là số dư sau giao dịch.

Tên file là gợi ý. Mỗi file nên đi kèm một file `.expected.json` ghi danh sách giao dịch mong đợi (ngày, có giờ hay không, số tiền có dấu, mô tả, mã, số dư).

### 10.1. Mỗi bố cục mức [A] một file

#### `vcb.xlsx`: Vietcombank

Dựng: 8 dòng thông tin, cột A trống, 6 cột tiêu đề song ngữ có `\n` trong ô, mọi giá trị là chuỗi.

| STT | Ô ngày | Nợ | Có | Số dư | Nội dung |
|---|---|---|---|---|---|
| – | `Số dư đầu kỳ/ Opening balance:` (nằm **trên** bảng) | | | `1,000,000 VND` | |
| 1 | `01/10/2026\n5091 - 10001` | `150,000` | | `850,000` | `MBVCB.111.222.tien an.CT tu 1010101010 TRAN THI BINH toi 0909090909 LE VAN AN tai MB` |
| 2 | `03/10/2026\n5091 - 10002` | | `2,000,000` | `2,850,000` | `MBVCB.555.CT tu 2020202020 PHAM VAN CUONG toi 1010101010 TRAN THI BINH` |
| 3 | `05/10/2026\n5092 - 10003` | `50,000` | | `2,800,000` | `MBVCB.333.444.Thanh toan QR.CT tu 1010101010 TRAN THI BINH toi VQRQABC1234 PHO GA 12 tai BIDV` |
| – | `Tổng số/ Total:` | `200,000 VND` | `2,000,000 VND` | | |
| – | `Số dư cuối kỳ/ Closing balance:` | | | `2,800,000 VND` | |

- Bẫy: **ô ngày gộp số chứng từ**, dòng tổng, hậu tố ` VND`, dòng cảm ơn cuối file.
- Mong đợi: 3 giao dịch (−150.000, +2.000.000, −50.000); không có giờ; mã `5091 - 10001`…; đối tác lần lượt là LE VAN AN, PHAM VAN CUONG, PHO GA 12.

#### `mb.xlsx`: MB

Dựng: 6 dòng thông tin, trong đó có `Số dư đầu kỳ/ Opening Balance: 1,000,000 VND`; rồi **hai dòng tiêu đề Việt và Anh**, đủ 10 cột.

| Ngày giao dịch | Ngày hạch toán | Số bút toán | Nợ | Có | Số dư lũy kế | Nội dung | Đơn vị thụ hưởng/ chuyển |
|---|---|---|---|---|---|---|---|
| `01/09/2026 08:00:00` | `01/09/2026` | `FT001` | `50,000` | | `950,000` | `CUSTOMER P1 QR STARBU CKS. DEN: CONG TY A` | `CONG TY A` |
| `02/09/2026 09:30:00` | `02/09/2026` | `FT002` | | `2,000,000` | `2,950,000` | `NGUYEN VAN BO chuyen tien` | `NGUYEN VAN BO` |
| `03/09/2026 04:00:00` | `03/09/2026` | `SMS.202609` | `2,500` | | `2,947,500` | `DICH VU SMS GOI CO BAN` | |
| `03/09/2026 04:00:00` | `03/09/2026` | `SMS.202609` | `25,000` | | `2,922,500` | `DICH VU SMS GOI CO BAN` | |
| `Tổng phát sinh trong kỳ / Total` | | | `77,500` | `2,000,000` | | | |
| `Số dư cuối kỳ / Closing Balance: 2,922,500 VND` | | | | | | | |

- Bẫy: hai dòng tiêu đề, hai cột ngày, hai dòng phí **trùng mã khác tiền**, từ bị ngắt, số dư cuối kỳ nằm chung ô với nhãn.
- Mong đợi: 4 giao dịch, có giờ. Không gộp hai dòng `SMS.202609`. Dùng ngày giao dịch, không dùng ngày hạch toán.

#### `bidv.xlsx`: BIDV

Dựng: 5 dòng thông tin, cột A trống, đủ 15 cột tiếng Việt, dòng tiêu đề thứ hai tiếng Anh trong ngoặc, rồi `Số dư đầu kỳ` (cột số dư = 200000) và `(Opening balance)`.

| STT | Ngày giao dịch | Ngày hiệu lực | Mã giao dịch | Nợ | Có | Số dư | Số chứng từ | Diễn giải | Tên đối ứng |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `27/07/2026 01:26:09` | `27/07/2026` | `IIPD` | 0 | 19 | 200019 | 101 | `Thanh toan lai thang 07/2026` | |
| 2 | `31/07/2026 09:00:21` | `31/07/2026` | `DD` | 0 | 350000 | 550019 | 102 | `LE THI BINH chuyen tien` | `LE THI BINH` |
| 3 | `31/07/2026 11:58:13` | `31/07/2026` | `DW` | 350000 | 0 | 200019 | 103 | `MB-TKThe ZLP000_CONG TY VI` | `VI DIEN TU` |
| – | `Cộng phát sinh` (đặt ở cột STT) | | | 350000 | 350019 | | | | |
| – | `Số dư cuối kỳ` (đặt ở cột STT) | | | | | 200019 | | | |

- Bẫy: tiền là **ô kiểu số**, bên không phát sinh ghi `0`, `Mã giao dịch` không phải mã duy nhất, dòng chữ ký cuối file, giao dịch chỉ 19 đồng.
- Mong đợi: 3 giao dịch (+19, +350.000, −350.000), mã lần lượt 101, 102, 103.

#### `tcb.xlsx`: Techcombank

Dựng: lưới rộng 50 cột. Đặt cột (chỉ số từ 0): ngày 1, đối tác 6, NH đối tác 11, diễn giải 17, mã 21, nợ 31, có 37, số dư 42. Có dòng trống xen giữa.

| Ngày (cột 1) | Đối tác | Diễn giải | Mã | Nợ (31) | Có (37) | Số dư (42) |
|---|---|---|---|---|---|---|
| `Số dư đầu kỳ/ Opening balance` | | | | | | `500,000` |
| `24/09/2026` | | `LE THI BINH Chuyen tien` | `FT0001\BNK` | | `10,000` | `510,000` |
| `25/09/2026` | `NGUYEN MINH AN` | `Nguyen Minh An chuyen` | `FT0002` | `500,000` | | `10,000` |
| **chân trang:** cột 2 = `17/10/2026 23:16:47`, cột 10 = `Phiếu này được in từ dịch vụ ngân hàng điện tử`, cột 46 = `1`, cột 47 = `/2` | | | | | | |
| `26/09/2026` | | `Tra lai so du tren tai khoan - thang 09/2026` | (trống) | | `11` | `10,011` |
| `Cộng doanh số/Total volume` | | | | `500,000` | `10,011` | |
| `Số dư cuối kỳ/ Ending balance` | | | | `10,011` | | |

- Sau bảng thêm phụ lục `Sinh lời tự động` có 2 dòng bắt đầu bằng ngày và có số tiền.
- Sửa XML của sheet để ghi **`<dimension ref="A1:A1"/>`**.
- Bẫy: **chân trang giữa bảng**, **dimension sai**, số dư cuối kỳ nằm ở cột Nợ, dòng lãi không có mã, phụ lục sau bảng.
- Mong đợi: đúng 3 giao dịch (+10.000, −500.000, +11). Không có giao dịch ngày 17/10/2026, không có giao dịch nào từ phụ lục.

#### `tcb-bien-the-2.xlsx`: Techcombank tiêu đề ngắn

- Tiêu đề sau chuẩn hóa: `ngay, dien giai, chi tiet, no, co, so du` [15]. Dạng chữ gốc có dấu chưa biết chắc, đề xuất `Ngày | Diễn giải | Chi tiết | Nợ | Có | Số dư` [N].
- Dùng lại số liệu của `tcb.xlsx`, bỏ chân trang và phụ lục.
- Bẫy: `Nợ` và `Có` chỉ khớp trùng cả ô. Thêm ở phần đầu một dòng có chữ "Có" trong câu để chắc rằng nó không bị nhận nhầm là tiêu đề.

#### `momo.xlsx`: MoMo

Dựng: dòng 1 là tiêu đề, đủ 11 cột, **mới nhất ở trên**, `Số Tiền` là một cột có dấu.

| Thời gian | Mã | Loại giao dịch | Tài khoản chuyển | Số Tiền | Trạng Thái GD | Kết quả mong đợi |
|---|---|---|---|---|---|---|
| `06/10/2026 08:00:00` | `M6` | `Tiền lời Túi Thần Tài` | `momo_root` | 120 | `Thành công` | Giữ, +120 |
| `05/10/2026 20:00:00` | `M5` | `Nạp tiền vào Túi Thần Tài` | `momo_root` | 500000 | `Thành công` | **Bỏ** (mặt kia của M4) |
| `05/10/2026 20:00:00` | `M4` | `Nạp tiền vào Túi Thần Tài` | `09xxxxxxxx` | -500000 | `Thành công` | Giữ, −500.000 |
| `03/10/2026 12:10:00` | `M3` | `Nhận từ NGUYEN VAN A` | `08xxxxxxxx` | 200000 | `Thành công` | Giữ, +200.000 |
| `02/10/2026 12:05:00` | `M2` | `Thanh toán cho Cửa hàng B` | `09xxxxxxxx` | -100000 | `Thất bại` | **Bỏ** |
| `01/10/2026 07:30:00` | `M1` | `Thanh toán cho Quán cà phê C` | `09xxxxxxxx` | -45000 | `Thành công` | Giữ, −45.000 |

- Chữ `Thất bại` và chữ chính xác của các loại giao dịch là giả định [N]; nguồn chỉ xác nhận "Thành công" và các tiền tố đã nêu ở mục 1.2.
- Điền `Số Dư Sau giao dịch` sao cho dòng M5 và M6 là số dư của túi, để số dư không liền mạch.
- Mong đợi: 4 giao dịch, tổng −344.880; app không chặn vì số dư lệch.

### 10.2. Biến thể định dạng (sinh lại từ các file trên)

| File | Cách tạo | Kiểm tra |
|---|---|---|
| `vcb-html.xls` | Bảng của `vcb.xlsx` viết thành HTML, đuôi `.xls`, có colspan. Tên cột của bản HTML thật chưa biết [N] | Nhận dạng theo byte, ra kết quả như `vcb.xlsx` |
| `vcb-dau-cham.xlsx` | Đổi `150,000` thành `150.000` | Không phụ thuộc dấu ngăn theo ngân hàng |
| `vcb-phan-le.xlsx` | Đổi `150,000` thành `150,000.00`, bỏ cột số dư | Phần lẻ và trường hợp không có số dư |
| `mb-inlinestr.xlsx` | Ghi ô bằng `inlineStr` thay vì sharedStrings | Cả hai kiểu chuỗi |
| `mb-rich-text.xlsx` | Một mô tả tách thành nhiều `<r>` | Nối đủ các đoạn chữ |
| `mb-serial-1900.xlsx` | Ngày là số serial kèm style ngày | Đúng ngày, không lệch múi giờ |
| `mb-serial-1904.xlsx` | Như trên, bật `date1904` | Lệch 1.462 ngày được xử lý |
| `mb.csv`, `mb-cham-phay.csv` | Dấu phẩy có ngoặc kép; dấu chấm phẩy, UTF-8 có BOM | Dò dấu phân cách và bảng mã |
| `bidv-khong-nen.xlsx` | ZIP dùng phương thức 0 | Đọc mục không nén |
| `bidv-data-descriptor.xlsx` | ZIP ghi kích thước 0 ở header cục bộ | Lấy kích thước từ central directory |
| `bidv-moi-truoc.xlsx` | Đảo thứ tự dòng, mới nhất ở trên | Đối chiếu số dư theo cả hai chiều |
| `tcb-doi-nhan.xlsx` | Đổi tên hai cột tiền thành nhãn lạ | Suy cột từ hệ thức số dư |
| `nhieu-sheet.xlsx` | Sheet đầu là thông tin, bảng ở sheet hai | Dò mọi sheet, đọc `.rels` |

### 10.3. File phải bị từ chối bằng thông báo rõ

| File | Thông báo mong đợi |
|---|---|
| `co-mat-khau.xlsx` (đặt mật khẩu bằng Excel) | Có mật khẩu, hướng dẫn lưu lại bản không mật khẩu |
| `nhi-phan.xls` (Excel 97–2003) | Định dạng cũ, hướng dẫn lưu thành `.xlsx` |
| `sao-ke.pdf` | Hướng dẫn tải bản Excel |
| `hong.xlsx` (cắt mất nửa cuối) | File hỏng, mời tải lại |
| `khong-phai-sao-ke.xlsx` (bảng điểm, không có cột tiền) | Không tìm thấy bảng giao dịch, mở bước ghép cột tay |
| `bom.xlsx` (giải nén vượt giới hạn) | Dừng sớm, trang không treo |
| `mb-sai-so-du.xlsx` (sửa một số dư) | Chỉ ra dòng lệch đầu tiên, không nhập âm thầm |

### 10.4. Chống trùng

- `mb-thang-8-9.xlsx` và `mb-thang-9-10.xlsx`: chồng nhau tháng 9. Nhập lần lượt cả hai, mỗi giao dịch tháng 9 chỉ có một bản.
- `vcb-hai-ly-ca-phe.xlsx`: hai dòng cùng ngày, cùng tiền, cùng nội dung, khác số chứng từ. Phải giữ cả hai.
- Nhập cùng một file hai lần: lần hai thêm 0 giao dịch.

### 10.5. Tin biến động số dư

Tạo `tin-bien-dong.json`, mỗi phần tử gồm `text`, `amount` có dấu (hoặc `null`), `description`, `balance` và `evidence` (`A` hoặc `C`):

- Mọi mẫu ở mục 3.1 và 3.2, điền số cụ thể vào chỗ `…`.
- Mẫu TPBank bị dính liền: `(TPBank): 26/11/26;21:00TK: xxxx4567890PS:+20.000VNDSD: 83.049VND…` → +20.000.
- Mẫu ACB có số tiền khác trong nội dung: `… + 250,000 luc … GD: CHUYEN +999,000 VND` → +250.000.
- Mẫu VCB ở dạng Unicode NFD → cùng kết quả với dạng NFC.
- Tin OTP `Your OTP is 273415, valid in 1 minutes. Transaction details: Topup, amount 500,000 VND` → `null`.
- Tin quảng cáo "giảm 50.000đ" → `null`.
