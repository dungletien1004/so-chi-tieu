// Bản dịch tiếng Anh của phần nhập sao kê, tách khỏi en.js để hai bên dễ sửa song song. Quy ước giống en.js.
export default {
  // Lối vào
  'Nhập sao kê': 'Import statement', 'Nhập từ sao kê ngân hàng': 'Import from a bank statement', 'Tôi có sao kê ngân hàng': 'I have a bank statement',
  'Nhập sao kê ngân hàng': 'Import a bank statement', 'Nhập sao kê…': 'Import statement…',
  'Lấy giao dịch từ file sao kê tải về hoặc tin nhắn biến động số dư. File được đọc trong máy này, và bạn xem trước mọi khoản.':
    'Bring in transactions from a statement you downloaded, or from bank text messages. The file is read on this device, and you see every entry first.',

  // Chọn file, dán tin
  'Chọn file sao kê': 'Choose a statement', 'Chọn file sao kê…': 'Choose statement…', 'Chọn file khác…': 'Choose another file…',
  'File được đọc ngay trong máy này, không gửi đi đâu.': 'The file is read right here on this device and isn’t sent anywhere.',
  'Bạn xem trước mọi khoản rồi mới quyết định nhập.': 'You see every entry before deciding to import.',
  'Các khoản bạn chọn được ghi vào sổ trên máy chạy Sổ Chi Tiêu.': 'The entries you pick are saved to the book on the computer running Sổ Chi Tiêu.',
  'Kéo file sao kê vào đây, hoặc': 'Drag a statement here, or', 'File Excel (.xlsx) hoặc CSV tải từ ngân hàng hay ví điện tử.': 'An Excel (.xlsx) or CSV file from your bank or e-wallet.',
  'Mỗi lần nhập một file. Đang đọc file đầu tiên.': 'One file at a time. Reading the first one.',
  'Phần này mới được thử với file mô phỏng, chưa với file thật của ngân hàng. Hãy xem kỹ bản xem trước.': 'This has only been tested with simulated files, not real ones from banks. Look over the preview carefully.',
  'Hoặc dán tin nhắn ngân hàng': 'Or paste bank messages', 'Tin nhắn biến động số dư': 'Balance alert messages', 'Dán một hoặc nhiều tin, mỗi tin cách nhau một dòng trống.': 'Paste one or more messages, with a blank line between them.',
  'Dán nội dung tin nhắn vào ô này trước.': 'Paste a message into this box first.', 'Đọc tin nhắn': 'Read messages', 'Tin nhắn đã dán': 'Pasted messages',
  'Sao kê chỉ nhập được vào sổ tiền đồng': 'Statements can only go into a VND book',
  'Sổ đang dùng {currency}, còn sao kê ngân hàng Việt Nam ghi bằng đồng. Nhập vào thì 50.000 đồng sẽ thành 50.000 {currency}.': 'This book uses {currency}, but Vietnamese statements are in đồng. Importing would turn 50,000 đồng into 50,000 {currency}.',
  'Mở Cài đặt': 'Open Settings', 'Quay lại': 'Back',

  // Trợ giúp
  'Ngân hàng của bạn chưa đọc được?': 'Your bank isn’t recognised?', 'Nói thật:': 'To be honest:',
  'phần đọc sao kê mới chỉ được thử với file mô phỏng, chưa thử với file thật của ngân hàng nào. Vì vậy sổ luôn cho bạn xem trước và hoàn tác.':
    'statement reading has only been tested with simulated files, not a real file from any bank. That’s why you always get a preview and an undo.',
  'Đã biết bố cục file:': 'File layout known:', 'Chưa biết bố cục, ứng dụng tự dò cột:': 'Layout unknown, columns are worked out:', 'Dò không ra:': 'If that fails:',
  'bạn tự chỉ cột ngày và cột tiền một lần, sổ nhớ cho lần sau.': 'point out the date and amount columns once and they’re remembered next time.',
  'Muốn giúp ngân hàng của bạn được đọc tốt hơn?': 'Want to help your bank’s files work better?',
  'Chép file sao kê ra một bản khác, xoá bớt chỉ để lại vài dòng.': 'Make a copy of the statement and delete all but a few rows.',
  'Thay tên, số tài khoản, nội dung và số tiền bằng chữ và số bịa. Giữ nguyên tên cột và cách viết ngày, số.': 'Replace names, account numbers, descriptions and amounts with made-up ones. Keep the column names and the way dates and numbers are written.',
  'Gửi bản đã che đó cho người làm dự án qua trang mã nguồn của Sổ Chi Tiêu.': 'Send that masked copy to the project through the Sổ Chi Tiêu source code page.',
  'Ứng dụng không tự gửi gì cả. Đừng gửi file gốc.': 'The app never sends anything by itself. Don’t send the original file.',
  'Quên những gì đã nhớ': 'Forget what was learned', 'Đã quên danh mục theo người nhận, cách ghép cột và ví theo tài khoản.': 'Forgot the learned categories, column choices and wallets.',

  // Đang đọc
  'Đang đọc…': 'Reading…', 'Đang đọc {name}': 'Reading {name}', 'File lớn nên cần thêm vài giây. Bạn vẫn dùng được các màn hình khác.': 'It’s a large file, so this takes a few more seconds. You can still use other screens.',
  'Đang so với sổ của bạn': 'Comparing with your book', 'Chưa so được với sổ': 'Couldn’t compare with your book', 'Chưa có gì được ghi vào sổ.': 'Nothing has been added to your book.',
  'Kỳ này không có giao dịch': 'No transactions in this period', 'Ứng dụng đọc được bảng trong {name} nhưng không thấy giao dịch nào.': 'The table in {name} was read, but it has no transactions.',
  'Nếu bạn biết chắc là có, hãy tự chỉ cột ngày và cột tiền.': 'If you know there are some, point out the date and amount columns yourself.', 'Tự ghép cột': 'Choose columns',

  // Chọn ví
  'Sao kê này là của ví nào?': 'Which wallet is this statement for?', 'Các tin này là của ví nào?': 'Which wallet are these messages for?', 'Đọc được: {what}.': 'Found: {what}.',
  'tài khoản {account}': 'account {account}', '{count} giao dịch': '{count} transaction|{count} transactions',
  'Mỗi ví nên ứng với một tài khoản, để số dư đúng và nhập kỳ sau không bị trùng.': 'Use one wallet per account, so balances are right and later imports don’t repeat entries.',
  'Như lần trước': 'Same as last time', 'Tạo ví mới cho sao kê này': 'Create a wallet for this statement', 'Thẻ': 'Card', 'Tên ví': 'Wallet name', 'Tạo ví và tiếp tục': 'Create wallet and continue',
  'Đặt tên cho ví, ví dụ Vietcombank.': 'Name the wallet, for example Vietcombank.', 'Đặt số dư ban đầu là {amount}': 'Set the opening balance to {amount}',
  'Đây là số dư ngay trước giao dịch đầu tiên trong file. Nếu sẽ nhập cả các kỳ cũ hơn, hãy nhập kỳ cũ nhất trước.': 'This is the balance just before the first transaction in the file. If you also plan to import older periods, start with the oldest.',

  // Ghép cột
  'Chỉ giúp cột nào là gì': 'Tell us what each column is', 'Bấm số của dòng chứa tên cột. Tên cột nằm trên hai dòng thì bấm cả hai.': 'Press the number of the row with the column names. If the names take two rows, press both.',
  'Ở đầu mỗi cột cần dùng, chọn cột đó là gì. Cần cột ngày và cột tiền.': 'At the top of each column you need, choose what it is. You need a date column and an amount column.',
  'Xem kết quả bên dưới có đúng với file không.': 'Check that the result below matches your file.', 'Các dòng đầu của file': 'First rows of the file', 'Bảng trên chỉ hiện 80 dòng đầu, không phải cả file.': 'Only the first 80 rows are shown here, not the whole file.',
  'Cột {name} là gì': 'What column {name} is', 'Dòng {row} là dòng tiêu đề': 'Row {row} has the column names', 'Không dùng': 'Not used', 'Để ứng dụng tự dùng': 'Let the app use it',
  'Tiền ra (ghi nợ)': 'Money out (debit)', 'Tiền vào (ghi có)': 'Money in (credit)', 'Số tiền (một cột)': 'Amount (one column)', 'Số dư': 'Balance', 'Mô tả': 'Description', 'Người nhận/gửi': 'Payee/sender', 'Mã giao dịch': 'Reference',
  'Chiều tiền của cột số tiền': 'Direction of the amount column', 'Để ứng dụng tự xác định': 'Work it out for me', 'Số dương là tiền vào, số âm là tiền ra': 'Positive is money in, negative is money out',
  'Số dương là tiền ra, số âm là tiền vào': 'Positive is money out, negative is money in', 'Mọi dòng đều là tiền ra': 'Every row is money out', 'Mọi dòng đều là tiền vào': 'Every row is money in',
  'Thứ tự ngày': 'Date order', 'Ngày trước, tháng sau (31/12)': 'Day first (31/12)', 'Tháng trước, ngày sau (12/31)': 'Month first (12/31)', 'Sheet': 'Sheet', '{count} dòng': '{count} row|{count} rows',
  'Với cách ghép này: {count} giao dịch': 'With these choices: {count} transaction|With these choices: {count} transactions', 'Tiền vào {in}, tiền ra {out}.': 'Money in {in}, money out {out}.',
  'Chưa đọc được giao dịch nào': 'No transactions found yet', 'Chưa thấy giao dịch nào với cách ghép này. Thử cột khác hoặc dòng tiêu đề khác.': 'These choices don’t give any transactions. Try another column or another header row.',
  'Chưa đọc được giao dịch nào với cách ghép hiện tại. Sửa các cột ở trên rồi thử lại.': 'The current choices don’t give any transactions. Change the columns above and try again.', 'Dùng cách ghép này': 'Use these columns',
  '(không có mô tả)': '(no description)', '(trống)': '(blank)',

  // Xem trước
  'Ứng dụng hiểu file thế này': 'Here’s how the file was read', 'Xem lại trước khi ghi vào sổ': 'Check before adding to your book', 'Ứng dụng đọc được': 'What was read', 'Tổng tiền trong file': 'Totals in the file',
  'Tiền vào': 'Money in', 'Tiền ra': 'Money out', 'Chênh lệch': 'Difference', 'Không nhận ra, vẫn đọc được': 'Not recognised, but readable', 'Tài khoản': 'Account', 'Ghi vào ví': 'Goes into', 'Đổi ví': 'Change',
  'Nếu file thiếu giao dịch ở đầu hoặc cuối, ứng dụng không tự biết được. Hãy so khoảng ngày và số giao dịch với ứng dụng ngân hàng.': 'If transactions are missing at the start or end of the file, there’s no way to tell. Compare the dates and the count with your bank’s app.',
  'Đang dùng cách ghép cột bạn đã chọn lần trước.': 'Using the columns you chose last time.', 'Sửa cách ghép cột': 'Change columns',
  'Cần bạn xem lại': 'Please check', 'Chi tiết khi đọc': 'Reading details', 'Không nhập được file này': 'This file can’t be imported',
  'Đọc lại: ngày trước tháng': 'Read again: day first', 'Đọc lại: tháng trước ngày': 'Read again: month first', 'Đọc sheet “{name}”': 'Read sheet “{name}”', 'Bỏ chọn cả hai dòng': 'Untick both rows',
  'Xem các điểm ở trên rồi đánh dấu ô này trước khi nhập.': 'Read the points above, then tick this box before importing.', 'Tôi đã xem các điểm trên và vẫn muốn nhập': 'I’ve read the points above and still want to import',
  'Tôi đã kiểm tra số tiền, chiều tiền và ngày của các khoản': 'I’ve checked the amounts, directions and dates',
  'Tin nhắn không có mã chung với sao kê. Nếu sau này nhập cả file sao kê của những ngày này, hãy xem các dòng “Có thể trùng”.': 'Messages share no reference with statements. If you later import a statement for these days, check the rows marked “Possible duplicate”.',
  'Các tin thuộc {n} tài khoản khác nhau nhưng sẽ ghi chung vào một ví.': 'These messages are from {n} different accounts but will all go into one wallet.',
  'Sổ có quá nhiều khoản trong khoảng ngày này nên chưa dò được các khoản ghi tay có thể trùng.': 'Your book has too many entries in this period to look for possible duplicates of ones you typed in.',
  '{count} dòng giống giao dịch nhưng không đọc được': '{count} row looks like a transaction but couldn’t be read|{count} rows look like transactions but couldn’t be read', '{count} dòng khác đã bỏ qua': '{count} other row skipped|{count} other rows skipped',
  'Còn {count} dòng bỏ qua nữa không liệt kê ở đây.': '{count} more skipped rows aren’t listed here.', 'Xem thêm {n} dòng': 'Show {n} more', 'Nội dung trong file': 'Content in the file',
  '{count} tin không dùng được': '{count} message can’t be used|{count} messages can’t be used',

  // So với sổ
  'So với sổ của bạn': 'Compared with your book', '{count} khoản đã có trong sổ, sẽ không nhập lại.': '{count} entry is already in your book and won’t be imported again.|{count} entries are already in your book and won’t be imported again.',
  '{count} khoản bạn đã xoá trước đây.': '{count} entry you deleted before.|{count} entries you deleted before.', 'Nhập lại khoản này': 'Import it again', 'Vẫn nhập khoản này': 'Import it anyway', 'Nhập lại cả {n} khoản': 'Import all {n} again', 'Thôi, đừng nhập lại': 'Don’t import them again',
  '{count} khoản có thể đã được ghi: cùng ngày và cùng số tiền với khoản trong sổ.': '{count} entry may already be recorded: your book has one with the same date and amount.|{count} entries may already be recorded: your book has ones with the same date and amount.',
  'Bỏ chọn tất cả': 'Untick all', 'Vẫn nhập cả {n} khoản': 'Import all {n} anyway',
  '{count} khoản giống tiền chuyển giữa hai ví của bạn: ví kia có khoản ngược chiều cùng ngày, cùng số tiền.': '{count} entry looks like a transfer between your wallets: another wallet has the opposite entry with the same date and amount.|{count} entries look like transfers between your wallets: another wallet has opposite entries with the same dates and amounts.',
  'Đánh dấu là chuyển khoản': 'Mark as transfer',

  // Danh mục
  'Đặt danh mục theo người nhận': 'Set categories by payee', 'Đặt một lần cho cả nhóm. Sổ sẽ nhớ cho các lần nhập sau.': 'Set it once for the whole group. It’s remembered for later imports.', 'Chọn danh mục cho {name}': 'Choose a category for {name}', 'Xem thêm nhóm ({n})': 'More groups ({n})',
  'Danh mục cho “{name}”': 'Category for “{name}”', 'Danh mục cho {count} dòng': 'Category for {count} row|Category for {count} rows', 'Áp cho cả {n} dòng của “{name}”': 'Apply to all {n} rows for “{name}”', 'Lần sau gặp lại sẽ tự chọn danh mục này.': 'This category will be chosen automatically next time.',
  'Tiền được hoàn lại? Sổ chưa trừ được vào khoản chi cũ nên sẽ ghi là khoản thu. Nếu được hoàn đủ, bạn có thể bỏ chọn cả khoản chi lẫn khoản hoàn.': 'Is this a refund? It can’t be taken off the original expense yet, so it counts as income. If it was refunded in full, you can untick both the expense and the refund.',
  'Hoặc: chuyển sang ví khác của tôi': 'Or: moved to another wallet of mine', 'Hoặc: chuyển từ ví khác của tôi': 'Or: moved from another wallet of mine',
  'Không tính vào thu hay chi. Rút tiền mặt, nạp ví điện tử cũng thuộc loại này.': 'Not counted as income or expense. Cash withdrawals and e-wallet top-ups belong here too.',

  // Danh sách
  'Từng giao dịch': 'Every transaction', 'Tìm tên, nội dung, số tiền': 'Search name, text, amount', 'Lọc dòng': 'Filter rows', 'Tất cả': 'All', 'Chưa phân loại': 'Uncategorised', 'Có thể trùng': 'Possible duplicate', 'Đã có trong sổ': 'Already in book',
  'Bạn đã xoá': 'You deleted', 'Bạn đã xoá trước đây': 'You deleted this before', 'Đã ghi là chuyển khoản ngày {date}': 'Already recorded as a transfer on {date}', 'Có thể trùng: {name}, ví {wallet}': 'Possible duplicate: {name}, {wallet}',
  'Ví {wallet} có khoản ngược chiều': '{wallet} has the opposite entry', 'Gộp với khoản ở ví {wallet}': 'Joined with the entry in {wallet}', 'Kiểm lại chiều tiền': 'Check the direction', 'Tin không ghi ngày': 'No date in the message',
  'Sang {wallet}': 'To {wallet}', 'Từ {wallet}': 'From {wallet}', 'Chiều tiền': 'Direction', 'Nguyên văn': 'Original text', 'Giờ': 'Time', 'Số dư sau đó': 'Balance after', 'Dòng trong file': 'Row in file',
  'Đây là chuyển khoản giữa hai ví': 'This is a transfer between my wallets', 'Thôi, đây không phải chuyển khoản': 'This isn’t a transfer', 'Nhập {name}, {amount}, {date}': 'Import {name}, {amount}, {date}', 'Danh mục của {name}: {category}': 'Category of {name}: {category}',
  'Chọn tất cả {count} dòng': 'Select the {count} row|Select all {count} rows', 'Chọn cả {count} dòng đang lọc': 'Select the {count} row shown by the filter|Select all {count} rows in this filter', 'Đặt danh mục cho {count} khoản chi': 'Set category for {count} expense|Set category for {count} expenses',
  'Đặt danh mục cho {count} khoản thu': 'Set category for {count} income entry|Set category for {count} income entries', 'Không có dòng nào khớp.': 'No matching rows.', 'Dòng {from}–{to} trên {total}': 'Rows {from}–{to} of {total}', 'Trang': 'Page', 'trên {pages}': 'of {pages}',
  'Nhập {count} khoản': 'Import {count} entry|Import {count} entries', 'Nhập': 'Import', 'Bỏ, không nhập': 'Cancel', 'Đang chọn: vào {in}, ra {out}': 'Selected: {in} in, {out} out', 'Chưa chọn khoản nào.': 'Nothing selected.',
  'Mọi khoản trong file đã có trong sổ.': 'Everything in this file is already in your book.', 'Đã khoá nút nhập vì số tiền sẽ sai.': 'Importing is locked because the amounts would be wrong.',

  // Ghi, hoàn tác
  'Đang ghi vào sổ': 'Adding to your book', '{n} trên {all} khoản. Đừng đóng trang này.': '{n} of {all} entries. Keep this page open.', 'Chờ một chút…': 'One moment…', 'Đã nhập {count} khoản': 'Imported {count} entry|Imported {count} entries',
  'Vào ví {wallet}.': 'Into {wallet}.', 'Bỏ qua {count} khoản đã có trong sổ.': 'Skipped {count} already in your book.', '{count} khoản bạn không chọn.': '{count} you left out.',
  '{count} khoản được gộp thành chuyển khoản với ví khác.': '{count} was joined into a transfer with another wallet.|{count} were joined into transfers with another wallet.',
  'Số dư ví {wallet} giờ là {amount}, khớp số dư cuối trong file.': '{wallet} now has {amount}, matching the closing balance in the file.',
  'Số dư ví {wallet} giờ là {amount}, còn trong file là {closing}. Thường là do số dư ban đầu của ví chưa đúng hoặc còn thiếu một kỳ sao kê.': '{wallet} now has {amount}, but the file says {closing}. Usually the wallet’s opening balance is off or a statement period is missing.',
  'Xem các khoản vừa nhập': 'See imported entries', 'Các khoản vừa nhập': 'Imported entries', 'Nhập file khác': 'Import another file', 'Hoàn tác cả lô': 'Undo this import', 'Hoàn tác cả lô {name}': 'Undo the import of {name}', 'Đang hoàn tác…': 'Undoing…', 'Đã hoàn tác': 'Undone',
  'Đã hoàn tác {name}': 'Undid {name}', 'Đã hoàn tác. Các khoản vừa nhập nằm trong thùng rác.': 'Undone. The imported entries are in the trash.', 'Chưa hoàn tác xong. Bấm lại để tiếp tục.': 'Undo didn’t finish. Press it again to continue.',
  'Sổ đã được thay bằng dữ liệu khác nên không làm tiếp được với lô này.': 'Your book was replaced with other data, so this import can’t continue.',
  'Đã nhập trong phiên này': 'Imported this session', 'Danh sách này mất khi bạn đóng hoặc tải lại trang.': 'This list goes away when you close or reload the page.',
  'Chưa nhập được. Sổ vẫn như trước khi bấm Nhập.': 'The import didn’t go through. Your book is as it was before.',
  'Ghi dở dang rồi gặp lỗi. Phần đã ghi nằm trong mục “Đã nhập trong phiên này”; hãy bấm Hoàn tác ở đó rồi nhập lại.': 'The import stopped partway. What was added is listed under “Imported this session”; undo it there, then import again.',
  'Còn khoản chưa phân loại': 'Some entries have no category yet', 'Dọn lúc nào cũng được: mở danh sách, chọn khoản rồi đổi danh mục. Lần nhập sau sổ sẽ theo lựa chọn của bạn.': 'Sort them whenever you like: open the list, pick an entry and change its category. The next import follows your choices.',
  '{count} khoản thu': '{count} income entry|{count} income entries', '{count} khoản chi': '{count} expense|{count} expenses', 'Xem thêm': 'Show more', 'Không còn khoản nào của lô này trong sổ.': 'Nothing from this import is left in your book.',

  // Lỗi của file
  'Mở file bằng Excel.': 'Open the file in Excel.', 'Chọn Tệp, Lưu dưới dạng, rồi chọn kiểu “Sổ làm việc Excel (.xlsx)”.': 'Choose File, Save As, then the type “Excel Workbook (.xlsx)”.', 'Quay lại đây và chọn bản vừa lưu.': 'Come back here and choose the copy you saved.',
  'Không có Excel thì dùng LibreOffice. Google Trang tính cũng làm được, nhưng khi đó file sẽ được tải lên Google.': 'No Excel? LibreOffice works. Google Sheets does too, but that uploads the file to Google.',
  'Vào ứng dụng hoặc trang web của ngân hàng và tải lại sao kê.': 'Go to your bank’s app or website and download the statement again.', 'Đợi tải xong hẳn rồi chọn file đó, không mở và lưu lại bằng ứng dụng khác.': 'Wait for the download to finish and choose that file, without opening and saving it in another app.',
  'Đây là file nén': 'This is a zip archive', 'Đây là file nén. Hãy giải nén rồi chọn file sao kê bên trong.': 'This is a zip archive. Extract it, then choose the statement inside.', 'Đây là ảnh': 'This is a picture',
  'Ứng dụng không đọc được chữ trong ảnh. Hãy tải sao kê dạng Excel hoặc CSV, hoặc dán tin nhắn biến động số dư.': 'Text in pictures can’t be read. Download the statement as Excel or CSV, or paste your balance alert messages.',
  'File trống': 'Empty file', 'File không có dữ liệu. Hãy tải lại sao kê từ ngân hàng.': 'This file is empty. Download the statement from your bank again.',
  'File quá lớn': 'File too large', 'File quá lớn để đọc trên máy này. Hãy tải sao kê theo kỳ ngắn hơn.': 'This file is too large to read here. Download a statement for a shorter period.',
  'Tải sao kê từng quý hoặc từng tháng.': 'Download one quarter or one month at a time.', 'Nhập lần lượt từng file. Các kỳ có chồng nhau cũng không bị ghi trùng.': 'Import the files one by one. Overlapping periods won’t be recorded twice.',
  'File có mật khẩu': 'Password-protected file', 'File có mật khẩu. Hãy mở bằng Excel, lưu một bản không có mật khẩu rồi chọn lại.': 'This file has a password. Open it in Excel, save a copy without the password, then choose that copy.',
  'Mở file bằng Excel và nhập mật khẩu ngân hàng đã báo cho bạn.': 'Open the file in Excel with the password your bank gave you.', 'Chọn Tệp, Thông tin, Bảo vệ sổ làm việc, Mã hoá bằng mật khẩu.': 'Choose File, Info, Protect Workbook, Encrypt with Password.',
  'Xoá trống ô mật khẩu, bấm OK rồi lưu file.': 'Clear the password box, press OK, then save the file.', 'Ứng dụng này không hỏi mật khẩu của file.': 'This app never asks for the file’s password.',
  'Định dạng Excel cũ (.xls)': 'Old Excel format (.xls)', 'Đây là định dạng Excel cũ (.xls). Hãy mở bằng Excel hoặc Google Trang tính, lưu thành .xlsx rồi chọn lại.': 'This is the old Excel format (.xls). Open it in Excel or Google Sheets, save it as .xlsx, then choose it again.',
  'Đây là file PDF': 'This is a PDF', 'Chưa đọc được PDF. Hãy tải bản Excel hoặc CSV nếu ngân hàng có.': 'PDF files can’t be read yet. Download the Excel or CSV version if your bank offers one.',
  'Mở lại mục Sao kê trong ứng dụng hoặc trang web của ngân hàng.': 'Go back to Statements in your bank’s app or website.',
  'Ở chỗ chọn kiểu file, chọn Excel hoặc CSV thay cho PDF. Ứng dụng không có lựa chọn này thì thử trên trang web của ngân hàng.': 'Where you pick the file type, choose Excel or CSV instead of PDF. If the app doesn’t offer it, try the bank’s website.',
  'Nếu ngân hàng chỉ cho tải PDF, bạn có thể dán tin nhắn biến động số dư.': 'If your bank only offers PDF, you can paste your balance alert messages instead.',
  'Chưa đọc được loại file này': 'File type not supported', 'Chưa đọc được loại file này. Hãy dùng file .xlsx hoặc .csv.': 'This file type isn’t supported. Use an .xlsx or .csv file.',
  'Kiểu nén lạ': 'Unusual packing', 'Chưa đọc được kiểu nén của file này. Hãy mở bằng Excel, lưu lại thành .xlsx rồi chọn lại.': 'This file is packed in a way that can’t be read. Open it in Excel, save it as .xlsx, then choose it again.',
  'Trình duyệt quá cũ': 'Browser too old', 'Trình duyệt này quá cũ để đọc file Excel. Hãy cập nhật trình duyệt, hoặc dùng file CSV.': 'This browser is too old to read Excel files. Update it, or use a CSV file.',
  'Cập nhật trình duyệt lên bản mới nhất rồi thử lại.': 'Update your browser to the latest version and try again.', 'Hoặc tải sao kê dạng CSV từ ngân hàng.': 'Or download the statement as CSV from your bank.',
  'File bị hỏng': 'Damaged file', 'File bị hỏng hoặc tải chưa xong. Hãy tải lại từ ngân hàng.': 'This file is damaged or didn’t finish downloading. Download it from your bank again.',
  'Cách ghép cột chưa đủ': 'Column choices incomplete', 'Cách chọn cột chưa đủ. Cần một cột ngày và một cột số tiền, hoặc các cột tiền ra/tiền vào.': 'The column choices are incomplete. Pick a date column and either an amount column or money out/in columns.',
  'Có lỗi khi đọc file': 'Couldn’t read the file', 'Có lỗi khi đọc file. Chưa có gì được nhập.': 'Something went wrong while reading the file. Nothing was imported.', 'Thử lại một lần nữa.': 'Try once more.', 'Nếu vẫn lỗi, thử sao kê của kỳ ngắn hơn hoặc dạng CSV.': 'If it fails again, try a shorter period or a CSV file.',

  // Cảnh báo
  'Số dư trong file MoMo lẫn giữa ví và Túi Thần Tài nên không tự kiểm tra được. Hãy xem kỹ trước khi nhập.': 'Balances in MoMo files mix the wallet and Túi Thần Tài, so they can’t be checked. Look over the rows before importing.',
  '{count} giao dịch không có số dư đi kèm nên chưa kiểm tra được. Hãy xem kỹ dòng đầu và dòng cuối.': '{count} transaction couldn’t be checked against a balance. Look closely at the first and last rows.|{count} transactions couldn’t be checked against a balance. Look closely at the first and last rows.',
  'File không có đủ số dư để tự kiểm tra. Hãy xem kỹ vài dòng trước khi nhập.': 'There isn’t enough balance information to check this file. Look over a few rows before importing.',
  'Dòng {row}: số dư tính được là {expected}, trong file là {actual}. Có thể thiếu giao dịch hoặc sai số tiền.': 'Row {row}: the balance should be {expected}, but the file says {actual}. A transaction may be missing or an amount may be wrong.',
  'Kết quả không khớp số dư cuối kỳ {closing}. File có thể thiếu giao dịch.': 'The result doesn’t match the closing balance of {closing}. Some transactions may be missing.', 'Tổng tiền ra/vào không khớp dòng tổng trong file.': 'Money out/in doesn’t match the totals in the file.',
  '{count} dòng có số dư không đọc được.': 'The balance couldn’t be read on {count} row.|The balance couldn’t be read on {count} rows.', 'Chưa tự nhận ra bảng giao dịch. Hãy chỉ giúp cột ngày và cột tiền.': 'The transaction table wasn’t recognised. Point out the date and amount columns.',
  'Tên cột lạ nên cột tiền được suy từ số dư. Hãy kiểm tra tiền vào/ra.': 'The column names were unfamiliar, so the amount columns were worked out from the balances. Check money in/out.',
  'Theo số dư, hai cột nợ và có trong file bị đảo nhãn. Đã đổi lại; hãy kiểm tra.': 'According to the balances, the debit and credit labels are swapped. They were switched back; please check.', 'Theo số dư, dấu của số tiền bị đảo. Đã đổi lại; hãy kiểm tra.': 'According to the balances, the amount signs are reversed. They were flipped; please check.',
  'File không ghi tiền vào hay ra. {count} giao dịch được xác định theo số dư.': 'The file doesn’t say whether money came in or went out. {count} transaction was worked out from the balances.|The file doesn’t say whether money came in or went out. {count} transactions were worked out from the balances.',
  'File còn bảng giao dịch khác (sheet khác hoặc tài khoản khác). Lần này chỉ đọc một bảng.': 'This file has other transaction tables (another sheet or account). Only one table was read.', 'Có số âm trong cột tiền ra/vào, được hiểu là khoản hoàn lại.': 'Some money out/in values are negative. They were treated as reversals.',
  '{count} giao dịch có phí hoặc thuế ở cột riêng, chưa được cộng vào.': '{count} transaction has fees or tax in a separate column, not included in the amount.|{count} transactions have fees or tax in a separate column, not included in the amount.',
  'Có dòng không đọc được nên chưa được nhập. Xem danh sách bên dưới.': 'Some rows couldn’t be read and won’t be imported. See the list below.', '{count} dòng nằm sau số dư cuối kỳ không được nhập (thường là phụ lục).': '{count} row after the closing balance won’t be imported (usually an appendix).|{count} rows after the closing balance won’t be imported (usually an appendix).',
  'Không có giao dịch nào trong file này.': 'There are no transactions in this file.', 'Đã bỏ qua {count} giao dịch không thành công.': 'Skipped {count} unsuccessful transaction.|Skipped {count} unsuccessful transactions.', 'Đã bỏ qua giao dịch có trạng thái lạ: {values}.': 'Skipped transactions with an unfamiliar status: {values}.',
  'Dòng {row} có thể là tiền chuyển qua lại với Túi Thần Tài, bị ghi hai lần.': 'Row {row} may be a transfer to or from Túi Thần Tài that is listed twice.', 'File có thể ghi tháng trước ngày. Hãy chọn đúng thứ tự ngày/tháng.': 'This file may put the month before the day. Choose the correct date order.',
  'Cột ngày có hai kiểu dữ liệu. Excel có thể đã đảo ngày và tháng; nên dùng file gốc từ ngân hàng.': 'The date column mixes two formats. Excel may have swapped days and months; use the original file from your bank.', 'Có vẻ Excel đã đảo ngày và tháng trong file này. Hãy dùng file gốc tải từ ngân hàng.': 'Excel appears to have swapped days and months in this file. Use the original file from your bank.',
  '{count} giao dịch có ngày nằm ngoài kỳ sao kê ({from} – {to}). Hãy kiểm tra ngày.': '{count} transaction is dated outside the statement period ({from} – {to}). Check the dates.|{count} transactions are dated outside the statement period ({from} – {to}). Check the dates.',
  'Mọi số tiền đều dưới 1.000 đồng. Có thể Excel đã làm mất ba số 0; hãy dùng file gốc tải từ ngân hàng.': 'Every amount is under 1,000 đồng. Excel may have dropped three zeros; use the original file from your bank.', 'Ngày trong file là dạng số và đã được quy đổi. Hãy kiểm tra lại ngày.': 'Dates were stored as numbers and have been converted. Check them.',
  '{count} giao dịch có ngày ở tương lai. Hãy kiểm tra thứ tự ngày/tháng.': '{count} transaction is dated in the future. Check the day/month order.|{count} transactions are dated in the future. Check the day/month order.', 'File dùng cả dấu chấm và dấu phẩy để ngăn hàng nghìn. Hãy kiểm tra số tiền.': 'The file uses more than one thousands separator. Check the amounts.',
  'Sao kê này có vẻ không phải tiền đồng ({currency}). Sổ chỉ ghi được VND.': 'This statement doesn’t appear to be in VND ({currency}). Only VND can be recorded.', 'Sao kê này có vẻ không phải tiền đồng. Sổ chỉ ghi được VND.': 'This statement doesn’t appear to be in VND. Only VND can be recorded.',
  'File dùng bảng mã cũ, chữ tiếng Việt có thể sai dấu.': 'This file uses an old text encoding, so Vietnamese accents may be wrong.', 'File CSV có thể bị cắt giữa chừng, có thể thiếu giao dịch.': 'The CSV file may be cut off, so transactions may be missing.',
  'File có quá nhiều cột; các cột sau cột {limit} không được đọc.': 'The file has too many columns; columns after {limit} weren’t read.', 'File có điểm lạ ({code}). Hãy xem kỹ trước khi nhập.': 'Something in this file is unusual ({code}). Look it over before importing.',

  // Đối chiếu
  'Đã đối chiếu với số dư từng dòng trong file: khớp.': 'Checked against the balance on every row in the file: it matches.', 'Đã đối chiếu với dòng tổng trong file: khớp.': 'Checked against the totals in the file: they match.', 'Đã đối chiếu với số dư đầu kỳ và cuối kỳ trong file: khớp.': 'Checked against the opening and closing balances in the file: they match.',
  'Đã đối chiếu, số liệu khớp.': 'Checked: the figures match.', 'Đối chiếu được phần lớn với số dư trong file, còn vài dòng chưa kiểm được.': 'Most rows match the balances in the file, but a few couldn’t be checked.', '{matched} trên {checked} dòng khớp với số dư trong file. Phần còn lại cần xem lại.': '{matched} of {checked} rows match the balances in the file. The rest need a look.',
  'Không khớp với số dư trong file. Hãy tìm chỗ sai trước khi nhập.': 'Doesn’t match the balances in the file. Find out why before importing.', 'Không đối chiếu được vì file không có cột số dư.': 'Couldn’t be checked because the file has no balance column.', 'Không đối chiếu được vì file có quá ít dòng.': 'Couldn’t be checked because the file has too few rows.',
  'Không đối chiếu được vì số dư trong file lẫn giữa ví và Túi Thần Tài.': 'Couldn’t be checked because the balances mix the wallet and Túi Thần Tài.', 'Không đối chiếu được với số dư trong file.': 'Couldn’t be checked against balances in the file.',

  // Lý do bỏ dòng
  'Không phải giao dịch': 'Not a transaction', 'Dòng số dư hoặc dòng tổng': 'Balance or total row', 'Không đọc được số tiền': 'Amount couldn’t be read', 'Ngày không hợp lệ': 'Invalid date', 'Thiếu ngày': 'No date', 'Số ô không khớp tiêu đề': 'Cells don’t line up with the header',
  'Có cả tiền vào và tiền ra': 'Has both money in and money out', 'Không rõ tiền vào hay ra': 'Unclear whether money came in or went out', 'Số tiền có phần lẻ dưới 1 đồng': 'Amount has a fraction of a đồng', 'Số tiền quá lớn': 'Amount is too large', 'Giao dịch không thành công': 'Transaction didn’t succeed',
  'Ghi lặp của lần nạp Túi Thần Tài': 'Duplicate entry of a Túi Thần Tài top-up', 'Nằm sau số dư cuối kỳ': 'Comes after the closing balance', 'Không có số tiền': 'No amount',

  // Tin nhắn
  'Chưa có nội dung tin.': 'There’s no message text.', 'Đây là tin chứa mã xác thực, không phải giao dịch. Đừng chia sẻ mã này.': 'This message contains a verification code, not a transaction. Don’t share the code.', 'Tin báo giao dịch không thành công.': 'This message says the transaction failed.',
  'Tin này nhắc hoặc yêu cầu thanh toán, tiền chưa chuyển.': 'This message asks for a payment. No money has moved yet.', 'Tin này không phải tiền đồng. Hãy đổi ra VND rồi nhập tay.': 'This message isn’t in VND. Convert it and enter it by hand.', 'Tin này giống quảng cáo, không phải giao dịch.': 'This looks like a promotion, not a transaction.',
  'Không tìm thấy số tiền trong tin.': 'No amount was found in this message.', 'Không rõ tiền vào hay tiền ra. Hãy nhập tay.': 'It’s unclear whether money came in or went out. Enter it by hand.', 'Không đọc chắc được số tiền. Hãy nhập tay.': 'The amount couldn’t be read reliably. Enter it by hand.',
};
