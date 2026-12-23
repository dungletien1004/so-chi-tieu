# Nghiên cứu nhu cầu người dùng ứng dụng ghi chép thu chi

Ngày thực hiện: 23/12/2026. Tài liệu này là căn cứ cho lộ trình của "Sổ Chi Tiêu".

**Khuyến nghị:** làm theo 3 đợt.

- **Đợt 1:** an toàn dữ liệu, nhập nhanh, hoàn tác/thùng rác, sắp xếp danh mục.
- **Đợt 2:** nhiều ví và chuyển khoản, giao dịch định kỳ.
- **Đợt 3:** nhập sao kê từ file, sổ nợ, gộp dữ liệu hai máy qua file.

**Ký hiệu**

- **[Đọc]**: đọc nguyên văn từ dữ liệu gốc.
- **[Tóm tắt]**: đọc qua công cụ tóm tắt trang web, ý đúng nhưng câu chữ có thể không nguyên văn.
- **[Suy luận]**: nhận định của người nghiên cứu.

**Nguồn chính:** 437 đánh giá App Store Việt Nam lấy từ RSS công khai của Apple.

- Money Lover 217 (2017–12/2026), MISA 220 (2018–12/2026). 159 đánh giá có từ 3 sao trở xuống.
- [RSS Money Lover](https://itunes.apple.com/vn/rss/customerreviews/page=1/id=486312413/sortby=mosthelpful/json), [RSS MISA](https://itunes.apple.com/vn/rss/customerreviews/page=1/id=865818973/sortby=mosthelpful/json). Đổi `page` 1–3 và `sortby=mostrecent` để xem phần còn lại.
- Đọc thêm Spendee 70, Wallet 92, Cashew 24 (cùng dạng link, id 635861140, 1032467659, 6463662930).
- Số đếm theo chủ đề dưới đây do khớp từ khoá, chỉ là **ước lượng thô**, một đánh giá có thể thuộc nhiều chủ đề.

---

## 1. Phát hiện chính

### 1.1. Người bỏ ghi chép chủ yếu vì mất công

- Nghiên cứu HCI về người bỏ theo dõi tài chính: 57,1% nêu chi phí thu thập/tổng hợp dữ liệu; 14,3% bỏ vì "đã hiểu đủ"; 10,7% do hoàn cảnh đổi; 5,4% vì khó chịu khi thấy số liệu. Mẫu có vẻ là 56 người. [Tóm tắt] <https://pmc.ncbi.nlm.nih.gov/articles/PMC5428074>
- Voz: "Ghi đc mấy bữa bỏ, mất tg vl". [Tóm tắt] <https://voz.vn/t/money-lover-thu-phi-cac-bac-co-nang-cap-len-khong.636227/>
- Một người khác ngừng vì chi tiêu hằng tháng đã ổn định, ghi thêm ít giá trị. [Tóm tắt] <https://voz.vn/t/cac-bac-co-dung-app-quan-ly-tai-chinh-chi-tieu-nao-ko.457659/>
- Con số "phần lớn bỏ sau 2–3 tuần" chỉ thấy ở blog MoMo, một bên cạnh tranh, không có nguồn kiểm chứng. **Đừng trích như sự thật.** [Tóm tắt] <https://www.momo.vn/tai-chinh/blog/app-quan-ly-chi-tieu-5166>

### 1.2. Cách giữ được người dùng là ghi ít trường, ghi ngay

- Một người thấy app nào cũng đòi danh mục, tài khoản, ngày trước khi lưu. Gõ một dòng "450 cc fuel" vào app ghi chú lại bền hơn. [Tóm tắt] <https://www.producthunt.com/p/vitmora/why-do-most-people-stop-using-expense-tracking-apps-after-a-few-weeks>
- Một cặp vợ chồng duy trì 18 tháng bằng cách nhắn "13.31 restaurants lunch at chipotle" cho bot tự viết, lâu hơn mọi hệ thống khác họ từng dùng. [Đọc một phần] <https://news.ycombinator.com/item?id=17313321>
- Người dùng Voz cũng tự làm bot tách nội dung và số tiền. [Tóm tắt] <https://voz.vn/t/xin-moi-nguoi-tips-quan-ly-thu-nhap-va-chi-tieu.958735/>
- Wallet bị chê (03/10/2020) vì bản mới bỏ danh mục hay dùng, "mỗi lần nhập phải bấm vào tìm rất tốn thời gian". [Đọc, RSS Wallet]

### 1.3. Mất, khoá hoặc bị "bắt cóc" dữ liệu gây giận dữ nhất

- Khoảng 36/437 đánh giá nói về khoá tính năng/ép mua (32 trong số đó ≤3 sao); khoảng 12 nói về mất dữ liệu.
- Money Lover 06/12/2022: "Đề nghị app trả lại dữ liệu đã khoá của mình". MISA 27/05/2024: khoá 3/5 nguồn tiền đang dùng. [Đọc, RSS]
- Đây là lợi thế sẵn có của Sổ Chi Tiêu. [Suy luận]
- **Nhưng chúng ta có rủi ro tương đương:** Safari xoá toàn bộ dữ liệu do script ghi, gồm IndexedDB, sau 7 ngày dùng Safari mà không tương tác với trang. App đã thêm vào Màn hình chính có bộ đếm riêng và WebKit không kỳ vọng dữ liệu bị xoá. [Tóm tắt] <https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/>

### 1.4. Số dư sai và chuyển khoản tính nhầm làm mất niềm tin

- Money Lover 02/08/2019, dùng 6 ví: chuyển 5 triệu giữa hai ví làm tổng thu và tổng chi cùng tăng 5 triệu; cùng danh mục "bạn bè" bị tách theo ví; ngân sách phải lập theo từng ví. [Đọc]
- Than phiền tương tự lặp lại ngày 05/04/2025 và 28/09/2025. [Đọc]
- Khoảng 15/437 đánh giá nhắc số dư, lệch hoặc không khớp.

### 1.5. Người dùng ghét bị đổi giao diện và mất quyền kiểm soát danh mục

- Khoảng 36/437 chê cập nhật/giao diện; khoảng 34 nhắc danh mục, nhóm hoặc icon.
- Đợt 10/2023 Money Lover ép gộp nhóm, tạo ra một loạt đánh giá 1 sao và có người mất ngân sách. [Đọc]
- Nhiều người xin sắp xếp lại nhóm (09/01, 20/01 và 01/09/2026). [Đọc]

### 1.6. Muốn bớt nhập tay qua ngân hàng, nhưng ngại bên thứ ba

- Khoảng 23/437 nhắc ngân hàng/sao kê, nhiều ý là liên kết chậm hoặc lỗi. Có người gỡ app vì liên kết qua bên thứ ba "quá rủi ro" (20/05/2025). [Đọc]
- Có người bỏ gói trả phí Money Lover vì không nhập được Excel (07/09/2025). Người dùng MISA cũng xin nhập từ Excel (05/08/2026). [Đọc]
- MISA giải quyết bằng AI đọc sao kê PDF/PNG/JPG. [Tóm tắt] <https://helpmoneykeeper.misa.vn/?p=5709>

### 1.7. Nhu cầu đặc thù Việt Nam: vay nợ, trả góp, dùng chung vợ chồng

- Khoảng 13/437 nhắc vay/nợ/trả góp/hụi; khoảng 8 nhắc gia đình hoặc chia sẻ.
- Money Lover 18/07/2025: vay 2 lần từ một người, trả gộp một lần, app chỉ cho chọn một khoản và không cho sửa số tiền trả. [Đọc]
- MISA 05/10/2026: muốn cả nhà ghi chung một sổ, và muốn có lịch sử xoá. [Đọc]

### 1.8. Dùng thật nhiều nhất là báo cáo và danh mục; phần còn lại là thiểu số

Số liệu sản phẩm Pocket Clear, người hoạt động trong 30 ngày, tự công bố. [Tóm tắt] <https://pocketclear.app/blog/expense-tracking-statistics.html>

| Chức năng | Người trả tiền | Miễn phí |
|---|---|---|
| Xu hướng/báo cáo | 72,8% | 41,1% |
| Danh mục tuỳ chỉnh | 56,4% | 23,1% |
| Danh mục con | 34,9% | 12,4% |
| Ngân sách | 32,4% | không có |
| Giao dịch định kỳ | 18,3% | không có |
| Mục tiêu tiết kiệm | 14,4% | không có |
| Xuất dữ liệu | 13,9% | không có |
| Widget | 13,4% | 5,3% |
| Chế độ cặp đôi | 10,6% | không có |

- Trung vị chỉ 18 giao dịch mỗi người ghi tay. [Tóm tắt]
- Phần đông dừng rất sớm, nên trải nghiệm 20 giao dịch đầu quan trọng hơn tính năng nâng cao. [Suy luận]

---

## 2. Chức năng đề xuất, theo thứ tự ưu tiên

Mỗi tiêu đề ghi: mức bằng chứng · khả thi trong ràng buộc · độ phức tạp. Mô tả hành vi và các ngưỡng là đề xuất [Suy luận], trừ chỗ có nguồn.

### 2.1. Bảo vệ dữ liệu cục bộ — Mạnh · Khả thi · Nhỏ

**Vấn đề:** mất dữ liệu là hỏng toàn bộ lời hứa của sản phẩm.

- Gọi `navigator.storage.persist()` sau giao dịch đầu tiên, kiểm tra `persisted()` mỗi lần mở. WebKit cấp quyền theo heuristic, một ví dụ là đang chạy như app Màn hình chính. [Tóm tắt] <https://webkit.org/blog/14403/updates-to-storage-policy/>
- Trên iOS Safari dạng tab: hiện cảnh báo rõ "Safari có thể xoá dữ liệu nếu bạn không mở trang trong 7 ngày dùng Safari", kèm hướng dẫn thêm vào Màn hình chính. Hiện **ngay từ đầu**, trước khi người dùng nhập nhiều.
- Cần thử trên máy thật: dữ liệu ở tab Safari có sang app Màn hình chính không. Theo trí nhớ của người nghiên cứu (**chưa kiểm chứng**) là không. Nếu đúng, phải hướng dẫn sao lưu rồi khôi phục.
- Cài đặt hiện "Sao lưu gần nhất: X ngày trước". Nhắc bằng dải nhỏ khi có ≥20 giao dịch mới **và** ≥14 ngày chưa sao lưu. Bấm "Để sau" thì ẩn 7 ngày.
- Nút sao lưu dùng Web Share nếu trình duyệt chia sẻ được file (để lưu vào Drive, Zalo, iCloud), nếu không thì tải xuống.
- Khôi phục phải xem trước số giao dịch, khoảng ngày, và cho chọn "Thay thế" hoặc "Gộp".

### 2.2. Nhập nhanh một dòng, kèm gợi ý — Mạnh · Khả thi · Vừa

**Vấn đề:** nguyên nhân bỏ cuộc số một.

- Một ô nhập: `cà phê 35k`, `35k cà phê`, `ăn trưa 45`, `lương +15tr`, `hôm qua grab 52k`, `1tr2 tiền điện`.
- Quy tắc số: `k`/`nghìn`/`ngàn` = ×1.000; `tr`/`triệu`/`củ` = ×1.000.000; `1tr2` = 1.200.000; `1tr25` = 1.250.000; `35.000` và `35,000` = 35.000. Số trần dưới 1.000 với VND thì **gợi ý** ×1.000, không tự nhân âm thầm.
- Ngày: `hôm nay`, `hôm qua`, `hôm kia`, `t2`…`cn` (ngày gần nhất đã qua), `12/3`. Dấu `+` hoặc danh mục thu nghĩa là khoản thu.
- Danh mục: ưu tiên ghi chú trùng trong lịch sử (bỏ dấu, không phân biệt hoa thường), rồi từ điển mặc định, cuối cùng "Chưa phân loại". **Không chặn lưu vì thiếu danh mục.**
- Hiện thẻ xem trước cập nhật khi gõ, chạm từng phần để sửa, Enter là lưu.
- Có bộ lọc "Chưa phân loại (n)" để dọn sau.
- Giữ biểu mẫu hiện tại làm lựa chọn thứ hai.

### 2.3. Hoàn tác, thùng rác, thao tác hàng loạt, quản lý danh mục — Vừa · Khả thi · Nhỏ–vừa

**Bằng chứng:** xin chọn nhiều để xoá (Money Lover 25/08/2026, MISA 29/08/2026), xin lịch sử xoá (MISA 05/10/2026), sắp xếp nhóm (phát hiện 1.5). [Đọc]

- Xoá xong hiện "Hoàn tác" khoảng 6 giây; mục đã xoá nằm trong Thùng rác 30 ngày.
- Chọn nhiều giao dịch để xoá, đổi danh mục hoặc đổi ví.
- Sau khi sửa từ kết quả tìm kiếm, **giữ nguyên từ khoá, bộ lọc và vị trí cuộn**. MISA bị chê đúng lỗi này (02/09/2026). [Đọc]
- Danh mục: kéo sắp xếp, ẩn, đổi tên, gộp A vào B (báo số giao dịch bị ảnh hưởng, hoàn tác được). Xoá danh mục đang dùng thì phải chọn nơi chuyển. Không bao giờ tự gộp.

### 2.4. Nhiều ví và chuyển khoản — Mạnh · Khả thi · Lớn

**Vấn đề:** người dùng có tiền mặt, ngân hàng, ví điện tử, thẻ.

- Di trú: tạo một ví "Tiền mặt", gán mọi giao dịch cũ vào đó. Người chỉ dùng một ví **không thấy** thêm trường nào.
- Ví gồm tên, loại, số dư ban đầu và ngày, thứ tự, lưu trữ, cờ "tính vào tổng".
- Số dư luôn **tính lại từ giao dịch**, không lưu số cộng dồn. Người dùng MISA gặp lỗi sửa giao dịch 2 tháng trước mà số dư hiện tại không đổi (18/11/2026). [Đọc]
- Chuyển khoản là **một bản ghi** loại `transfer` (ví đi, ví đến, số tiền, phí). Không tính vào thu, chi, ngân sách hay biểu đồ. Phí là khoản chi riêng. Không đòi chọn danh mục.
- Nút "Chuyển" nằm ngang hàng Chi/Thu.
- Danh mục và ngân sách **dùng chung mọi ví**. Bộ lọc ví áp dụng cho danh sách và báo cáo.
- "Điều chỉnh số dư": nhập số thực tế, app tạo bản ghi chênh lệch có nhãn riêng, mặc định không tính vào chi tiêu.
- CSV thêm cột ví và ví đến; file CSV/JSON cũ vẫn phải nhập được.

### 2.5. Giao dịch định kỳ và trả góp — Vừa · Khả thi · Vừa

**Bằng chứng:** Spendee được khen vì có (02/06/2025); người dùng Wallet xin nhân bản khoản đi siêu thị mỗi thứ Bảy (16/08/2021). [Đọc]

- Lặp theo ngày, tuần (chọn thứ), tháng (chọn ngày), năm; kết thúc: không, theo ngày, hoặc sau N kỳ (dùng cho trả góp, hiện "kỳ 3/12").
- **Tính từ ngày gốc, không cộng 31 ngày.** Cashew mắc lỗi 31/8 thành 1/10 [Đọc]: <https://github.com/jameskokoska/Cashew/issues/1123>. Ngày 31 trong tháng ngắn thì lấy ngày cuối tháng, tháng sau về lại 31.
- Khi mở app, sinh **tất cả** kỳ đã lỡ, không chỉ một [Đọc]: <https://github.com/jameskokoska/Cashew/issues/865>. Khoá duy nhất (mã quy tắc + ngày) để hai tab không sinh trùng.
- Mỗi quy tắc chọn "Tự ghi" hoặc "Chờ xác nhận" (mặc định). Hỗ trợ xác nhận tất cả, bỏ qua, sửa số tiền kỳ này.
- Sửa quy tắc chỉ ảnh hưởng tương lai.
- Hiện "Sắp tới trong tháng: còn X đ", tính đủ mọi lần lặp [Đọc]: <https://github.com/jameskokoska/Cashew/issues/1292>

### 2.6. Nâng cấp ngân sách — Vừa · Khả thi · Nhỏ–vừa

- Khi nhập, dưới danh mục hiện "Ăn uống: còn 820.000 đ" (MISA 03/08/2026 xin đúng điều này). [Đọc]
- Thêm hạn mức tổng tháng và tổng các hạn mức. Money Lover bỏ phần này và bị phản đối (10/2023). [Đọc]
- Ngưỡng cảnh báo tuỳ chỉnh, mặc định 80%, hiện trong app (xin ở Money Lover 06/07/2026). [Đọc]
- Chọn ngày bắt đầu tháng, ví dụ ngày lương 25. Actual có 125 lượt thích [Đọc]: <https://github.com/actualbudget/actual/issues/975>
- Đổi hạn mức **không sửa lịch sử** các tháng trước [Đọc]: <https://github.com/jameskokoska/Cashew/issues/335>
- Tuỳ chọn cộng dồn phần dư. Một báo cáo nghiên cứu cho thấy biết chính xác "còn tiền" có thể làm **tăng** chi cuối kỳ; cho cộng dồn hoặc chia kỳ ngắn làm giảm hiệu ứng này. [Đọc phần tóm tắt của bài] <https://cepr.org/system/files/2022-08/Dynamic%20Budget%20Monitoring%20-%20When%20Access%20to%20Budget%20Feedback%20Leads%20to%20Increase%20in%20Spending%20-%20Anastasiya%20Pocheptsova%20Ghosh%20&%20Liang%20Huang.pdf>

### 2.7. Nhập sao kê từ file — Nhu cầu mạnh, cách làm này vừa · Khả thi một phần · Lớn

Đây là phương án thay cho liên kết ngân hàng.

- Đợt đầu chỉ CSV và XLSX, xử lý hoàn toàn trên máy. Chưa làm PDF hay ảnh.
- Các bước: chọn file → bỏ dòng tiêu đề thừa → ghép cột (ngày, mô tả, ghi nợ, ghi có hoặc một cột có dấu) → chọn ví → xem trước → nhập. Nhớ cách ghép theo mẫu cột.
- Phát hiện trùng: cùng ví, số tiền, chiều, lệch ≤2 ngày thì đánh dấu "có thể trùng", mặc định bỏ chọn, người dùng quyết định.
- Quy tắc "mô tả chứa GRAB → Di chuyển", gợi ý tạo khi người dùng sửa danh mục.
- Cho hoàn tác cả lô.
- Bổ sung rẻ: dán tin nhắn biến động số dư vào ô nhập nhanh, app tách số tiền và chiều. **Cần xin mẫu tin và mẫu sao kê thật**; nghiên cứu này chưa kiểm tra định dạng của ngân hàng nào.

### 2.8. Sổ nợ/cho vay — Vừa · Khả thi · Vừa

- Tổ chức theo **người**: một số dư ròng mỗi người, bên trong là các lần vay, cho vay và trả.
- Một lần trả được phân bổ cho nhiều khoản (mặc định cũ nhất trước, sửa tay được), sửa và xoá được bản ghi trả.
- Tiền gốc vay/cho vay làm đổi số dư ví nhưng **không** tính thu/chi. Lãi thì có tính.
- Có hạn trả tuỳ chọn, hiện ở "Sắp tới". Ẩn được người đã tất toán (MISA 30/10/2026 xin xoá người ít dùng). [Đọc]
- Làm sau mục 2.4 vì dùng chung khái niệm ví.

### 2.9. Gộp dữ liệu hai máy/vợ chồng qua file — Vừa · Khả thi một phần · Vừa–lớn

- Mỗi bản ghi có UUID, `updatedAt`, tên thiết bị, dấu xoá. "Gộp" giữ bản mới hơn và báo kết quả "thêm 12, cập nhật 3, xoá 1".
- Nhập cùng file hai lần phải ra kết quả như một lần.
- Gọi đúng tên là "Gộp từ file", **không gọi là đồng bộ**.
- Nên thêm UUID và `updatedAt` ngay khi đổi cấu trúc ở mục 2.3–2.4 để khỏi di trú hai lần.

### 2.10. Để sau

- **Nhãn (tag):** vừa · nhỏ. 124 lượt thích ở Actual [Đọc]: <https://github.com/actualbudget/actual/issues/531>
- **Mục tiêu tiết kiệm:** yếu · nhỏ. Không có đánh giá nào trong 437 bản khớp từ khoá "mục tiêu".
- **Ảnh hoá đơn:** yếu ở Việt Nam (khoảng 5/437, vài cái nói về hoá đơn thanh toán app), dù Actual có 219 lượt thích [Đọc]: <https://github.com/actualbudget/actual/issues/530>. Ảnh làm phình dung lượng và file sao lưu.

---

## 3. Không nên làm

- **Liên kết ngân hàng tự động:** cần máy chủ và bên thứ ba; ngay app có thu phí cũng bị chê chậm, lỗi, rủi ro.
- **Đồng bộ đám mây tự làm:** ngoài ràng buộc; khoảng 16/437 đánh giá nhắc đồng bộ, đa số là than phiền.
- **Thông báo hẹn giờ khi app đóng:** Chrome đã ngừng phát triển Notification Triggers. [Tóm tắt] <https://developer.chrome.com/docs/web-platform/notification-triggers>. Đừng hứa nhắc nhở. Thay bằng file `.ics` lặp hằng ngày để lịch điện thoại nhắc.
- **AI đọc hoá đơn/sao kê:** tốn phí hoặc phải gửi dữ liệu ra ngoài.
- **Chia tiền nhóm đầy đủ:** hầu như không thấy ai xin; sổ nợ đủ cho trường hợp đơn giản.
- **Chứng khoán, vàng, tài sản ròng:** có người xin (khoảng 14/437 khớp từ khoá, gồm cả sổ tiết kiệm), nhưng cần giá thị trường và làm loãng sản phẩm. Tạm dùng ví loại "Tài sản" cập nhật tay.
- **Chuỗi ngày liên tiếp, huy hiệu, thông báo trách móc:** có người bỏ app vì thông báo như bị cha mẹ mắng. [Tóm tắt] <https://www.producthunt.com/p/general/what-s-the-money-app-you-rage-quit-and-what-finally-did-it>
- **Popup tự quảng bá hoặc đổi bố cục bất ngờ.**

---

## 4. Cải tiến nhỏ giúp duy trì thói quen

Phần lớn là [Suy luận] từ phát hiện 1.1, 1.2, 1.5, trừ chỗ có nguồn.

1. Chỉ số tiền là bắt buộc. Ngày mặc định hôm nay, ví mặc định là ví dùng gần nhất.
2. Danh mục hay dùng đứng đầu, tính theo 30 ngày gần nhất. Có công tắc giữ thứ tự cố định.
3. Hàng "Ghi lại" gồm 5 khoản lặp nhiều nhất, chạm để điền sẵn. Mỗi giao dịch có nút "Nhân bản".
4. "Lưu và thêm tiếp" **giữ nguyên ngày đã chọn**. Spendee bị chê vì bắt chọn lại ngày mỗi lần nhập khoản cũ (30/09/2026). [Đọc]
5. Bàn phím số mở ngay, nút `000`, tự chấm hàng nghìn, phép tính đơn giản `35+20`.
6. Gợi ý ghi chú cũ khi gõ, chọn thì điền luôn danh mục và số tiền gần nhất.
7. `shortcuts` trong manifest để nhấn giữ icon mở thẳng "Thêm khoản chi" (cần thử theo từng nền tảng).
8. **Quay lại sau khi bỏ dở:** nếu ≥7 ngày không ghi, hiện "Chào bạn quay lại" với 3 lựa chọn: tiếp tục từ hôm nay; ghi một khoản ước lượng cho cả quãng trống; nhập từ sao kê. Không hiện số ngày bị lỡ. Nghiên cứu ở phát hiện 1.1 khuyên hỗ trợ quay lại thay vì nhắc chuyện đã bỏ lỡ. [Tóm tắt]
9. Đánh dấu "Hôm nay không chi gì" bằng một chạm, để phân biệt với quên ghi.
10. Tóm tắt tuần một câu trong app: "Tuần này 1,2 triệu, ít hơn tuần trước 150 nghìn, nhiều nhất là Ăn uống".
11. Cho giá trị từ sớm: có nhận xét hữu ích sau 5–10 giao dịch, không chờ hết tháng.

---

## 5. Giới hạn

- **Không truy cập được:** Reddit (bị chặn hoàn toàn, không trích gì từ đó), Tinhte (403), Voz trang 2 của hai chủ đề, Google Play (không hiện đánh giá), một luận án Wisconsin dùng dữ liệu app thật (hết thời gian chờ).
- **Chưa tìm:** nhóm Facebook. YNAB chỉ tìm thấy bài của hãng, chưa có ý kiến người dùng.
- **Lệch mẫu:** đánh giá App Store chỉ gồm người dùng iOS và nghiêng về người rất thích hoặc rất giận. Người bỏ trong im lặng gần như vắng mặt, trong khi họ là nhóm ta quan tâm nhất.
- **Số đếm từ khoá** chưa được phân loại tay, chỉ nên dùng để so bậc lớn nhỏ.
- **Lượt thích GitHub** phản ánh người dùng kỹ thuật quốc tế. Hầu hết issue đã đóng, chưa kiểm tra là đã làm hay bị từ chối.
- **Pocket Clear** là số liệu một hãng tự công bố, một số chức năng chỉ có ở bản trả tiền.
- **Độ phức tạp** ước lượng khi chưa xem mã nguồn.
- **Nên kiểm chứng rẻ:** nhờ 5–8 người Việt dùng thử 2 tuần, đếm số khoản họ ghi và hỏi vì sao dừng, trước khi làm các mục 2.7–2.9.
