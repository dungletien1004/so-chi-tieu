<!-- Người bảo trì: đổi địa chỉ trang web thì chạy MỘT lệnh rồi commit:
     npm run dat-link -- https://TEN.github.io/TEN-REPO/
     Lệnh này điền vào mọi ô "dat-link". Đừng sửa tay từng chỗ. -->

# Sổ Chi Tiêu

**Ghi một dòng, biết tiền đi đâu.** Sổ thu chi miễn phí, mở link là dùng.

![Tổng quan trên máy tính, màu sáng, và trên điện thoại, màu tối: thu trừ chi còn lại bao nhiêu, lịch chi từng ngày, tiền vào đâu](docs/screenshots/bia-vi.webp)

<!-- dat-link:thu -->
**[Mở sổ ngay](https://dungletien1004.github.io/so-chi-tieu/)** · [Trang giới thiệu](https://dungletien1004.github.io/so-chi-tieu/gioi-thieu.html)
<!-- /dat-link -->

[English](README.en.md)

- **Ghi nhanh như nhắn tin.** Gõ “cà phê 35k” hay “hôm qua grab 52k”, sổ tự tách số tiền, ngày và đoán danh mục.
- **Không tài khoản, không quảng cáo.** Không hỏi email, không có bản trả phí.
- **Sổ nằm trong máy bạn.** Dữ liệu ở trong trình duyệt của bạn, tắt mạng vẫn chạy. Mã nguồn mở để ai cũng kiểm được.

| Gõ một dòng | Nhìn cả tháng | Đặt hạn mức |
|---|---|---|
| ![Gõ “hôm qua cà phê 35k”, sổ điền sẵn số tiền, ngày, danh mục](docs/screenshots/nhap-nhanh-vi-sang.webp) | ![Lịch tháng, mỗi ô là số tiền chi một ngày](docs/screenshots/lich-vi-sang.webp) | ![Hạn mức từng danh mục, mục đã vượt có màu đỏ](docs/screenshots/han-muc-vi-sang.webp) |

| Tiền ở từng ví | Khoản lặp lại | Nhập sao kê |
|---|---|---|
| ![Ba ví viết như phép cộng trong vở: tiền mặt, ngân hàng, ví điện tử, và tổng](docs/screenshots/vi-vi-sang.webp) | ![Khoản định kỳ: một khoản đang chờ xác nhận, bên dưới là các lịch lặp lại](docs/screenshots/dinh-ky-vi-sang.webp) | ![Xem trước file sao kê: tiền vào, tiền ra, đã khớp số dư từng dòng](docs/screenshots/xem-truoc-sao-ke-vi-sang.webp) |

Số liệu trong ảnh là sổ mẫu. Bạn cũng xem được sổ mẫu đó ngay ở màn hình đầu tiên.

## Nên biết trước khi dùng

- **Xoá dữ liệu trình duyệt là mất sổ.** Không ai giữ bản dự phòng giúp bạn. Hãy vào “Sao lưu và dữ liệu” lấy file sao lưu đều đặn, cất ở nơi khác.
- **Không tự đồng bộ giữa các máy.** Mỗi trình duyệt là một sổ riêng. Chuyển máy bằng file sao lưu.
- **Trên iPhone, hãy thêm vào Màn hình chính** trước khi ghi nhiều. Safari có thể xoá dữ liệu của trang nếu bạn không mở trong 7 ngày dùng Safari.
- **Không nối ngân hàng.** Bạn tự ghi từng khoản, hoặc nhập từ file sao kê bạn tải về.
- **Đọc sao kê mới được thử với file giả lập,** chưa gặp file thật của ngân hàng nào. Hãy xem kỹ bản xem trước; nhập rồi vẫn hoàn tác được cả lô.
- **Sổ không được mã hoá.** Ai mở được trình duyệt trên máy bạn thì xem được sổ.
- **Mới được kiểm trên Chrome máy tính.** Chưa thử trên điện thoại thật, Safari hay Firefox.
- **Khả năng truy cập mới được kiểm bằng công cụ** (tương phản, bàn phím, tên cho trình đọc màn hình, chữ lớn). Chưa có người dùng trình đọc màn hình nào thử. [Bạn thử giúp được không?](CONTRIBUTING.md#thử-với-trình-đọc-màn-hình)

## Có gì trong sổ

- Tổng quan: Thu − Chi = Còn lại, lịch chi từng ngày, chi vào đâu, và một câu nhận xét tính từ số liệu của bạn.
- Nhiều ví: số dư từng ví, chuyển khoản kèm phí, điều chỉnh cho khớp tiền thật. Chỉ dùng một ví thì không thấy gì thêm.
- Khoản định kỳ và trả góp: tới hạn thì tự ghi hoặc hỏi bạn trước.
- Nhập sao kê từ file Excel, CSV hoặc tin nhắn biến động số dư. File được đọc trong máy bạn, có bản xem trước, và bỏ qua khoản đã nhập.
- Hạn mức theo danh mục và cho cả tháng, có vạch cho biết đang chi nhanh hay chậm so với ngày trong tháng.
- Danh mục tự đặt tên, màu, biểu tượng, sắp xếp và gộp được.
- Tìm, lọc, sửa nhiều giao dịch một lúc. Lỡ xoá thì hoàn tác, hoặc lấy lại từ thùng rác trong 30 ngày.
- Sao lưu và khôi phục bằng một file. Xuất, nhập CSV để dùng với Excel hay Google Sheets.
- Tiếng Việt và tiếng Anh, 12 loại tiền tệ (số nguyên, không có phần lẻ), màu sáng và tối.
- Cài được lên màn hình chính.

**Bạn giúp được:** bộ đọc sao kê cần file thật để đọc đúng ngân hàng của bạn. [gửi một file sao kê đã che thông tin](CONTRIBUTING.md#gửi-file-sao-kê-mẫu).

## Chạy trên máy mình

Cần [Node.js](https://nodejs.org) 24 trở lên. Không phải cài thêm gói nào.

1. Tải mã nguồn: bấm **Code → Download ZIP** trên trang này rồi giải nén, hoặc dùng `git clone`.
2. Mở cửa sổ dòng lệnh trong thư mục đó và chạy:

   ```
   npm start
   ```

3. Mở <http://127.0.0.1:5173>.

Ở cách này, sổ nằm trong file `data/sochitieu.db` (SQLite) thay vì trong trình duyệt. Máy chủ chỉ nhận kết nối từ chính máy bạn. Muốn sao lưu, dùng nút trong ứng dụng, hoặc dừng máy chủ rồi chép file đó.

| Biến môi trường | Mặc định | Để làm gì |
|---|---|---|
| `PORT` | `5173` | Đổi cổng |
| `DB_PATH` | `data/sochitieu.db` | Đổi chỗ để file dữ liệu |

Hai cách chạy dùng chung định dạng file sao lưu, nên chuyển sổ qua lại được.

## Tự đặt một bản lên mạng

Thư mục `public/` là một trang web tĩnh hoàn chỉnh, không cần bước build. Đưa nó lên bất kỳ nơi nào có HTTPS là chạy, kể cả trong một đường dẫn con.

Với GitHub Pages: fork dự án, vào **Settings → Pages → Source** chọn **GitHub Actions**, rồi vào **Actions** chạy “Deploy to GitHub Pages”. Từ đó mỗi lần đẩy lên `main`, trang được đăng lại nếu test qua.

Người dùng bản của bạn vẫn giữ sổ trong trình duyệt của họ. Bạn không nhận được dữ liệu nào.

## Dành cho lập trình viên

HTML, CSS và JavaScript thuần, không dependency, không build. Cùng một giao diện chạy với hai nơi lưu: IndexedDB trong trình duyệt, hoặc máy chủ Node với SQLite. Test so khớp hai bên từng thao tác.

- [CONTRIBUTING.md](CONTRIBUTING.md): cách chạy, test, quy ước, kiến trúc.
- [docs/API.md](docs/API.md): mô hình dữ liệu và hợp đồng API.
- [docs/STATEMENT.md](docs/STATEMENT.md): thư viện đọc sao kê.
- [docs/design/DESIGN.md](docs/design/DESIGN.md): đặc tả giao diện.
- [docs/research/nhu-cau-nguoi-dung.md](docs/research/nhu-cau-nguoi-dung.md): nghiên cứu nhu cầu người dùng.

## Giấy phép

[MIT](LICENSE). Font số và tiêu đề là Baloo 2, theo giấy phép [OFL](public/fonts/OFL.txt).
