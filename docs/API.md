# Sổ Chi Tiêu — Hợp đồng kiến trúc & API

Ứng dụng quản lý thu chi cá nhân, chạy cục bộ. Đây là nguồn sự thật duy nhất cho backend và frontend.

## Ràng buộc chung

- Node.js >= 24, **không có dependency npm nào** (chỉ module built-in: `node:http`, `node:sqlite`, `node:test`, `node:fs`, `node:path`...).
- ES modules (`"type": "module"` trong package.json).
- Frontend: HTML/CSS/JS thuần, không build step, không CDN, không font/ảnh tải từ mạng (chạy offline).
- Ngôn ngữ giao diện: tiếng Việt. Tiền tệ: VND, số nguyên (không có phần thập phân).
- Server chỉ lắng nghe `127.0.0.1`, cổng mặc định `5173` (đổi bằng env `PORT`).
- File DB: `data/sochitieu.db` (đổi bằng env `DB_PATH`; `:memory:` dùng cho test).

## Hai chế độ chạy (để ai cũng dùng được)

Mục tiêu: người không biết lập trình vẫn dùng được chỉ bằng cách mở một đường link.

1. **Chế độ trình duyệt (mặc định cho đa số người dùng)** — `public/` là một PWA tĩnh hoàn chỉnh, đưa lên bất kỳ static host miễn phí nào (GitHub Pages, Cloudflare Pages...) là chạy. Dữ liệu lưu trong IndexedDB của trình duyệt, không rời khỏi máy người dùng. Cài được lên màn hình chính, chạy offline nhờ service worker.
2. **Chế độ máy chủ cục bộ (tuỳ chọn)** — `npm start`, dữ liệu trong file SQLite.

Frontend gọi dữ liệu qua một lớp duy nhất có hai adapter cùng giao diện: adapter HTTP (gọi `/api/...`) và adapter cục bộ (thực hiện đúng ngữ nghĩa của hợp đồng này ngay trong trình duyệt, kể cả validate, báo cáo, CSV, backup/restore, cùng định dạng lỗi). Khi khởi động, frontend thử `GET api/health` (timeout ngắn): trả `{ "ok": true, "app": "sochitieu" }` thì dùng HTTP, ngược lại dùng cục bộ. File backup JSON và CSV dùng chung định dạng giữa hai chế độ, nên chuyển dữ liệu qua lại được.

Vì có thể được host dưới một đường dẫn con (vd `user.github.io/sochitieu/`), mọi URL trong `public/` phải là **tương đối** (`./js/app.js`, `api/health`), không bắt đầu bằng `/`.

Đa ngôn ngữ: giao diện có tiếng Việt (mặc định) và tiếng Anh; tiền tệ chọn được trong cài đặt (mặc định VND, số nguyên; tiền tệ khác vẫn lưu số nguyên đơn vị nhỏ nhất do người dùng tự quy ước — không có phần thập phân). Cài đặt lưu ở localStorage.

## Cấu trúc thư mục

```
package.json            scripts: start, test, seed
server/
  index.js              điểm vào: tạo DB, start server
  app.js                export createApp({ db }) -> http.Server (chưa listen) — để test được
  db.js                 export openDb(path) -> DatabaseSync, đã migrate + seed danh mục mặc định
  routes/...            (tuỳ backend chia)
  seed.js               tạo ~6 tháng dữ liệu mẫu (npm run seed)
test/                   node:test, chạy bằng `node --test`
public/                 frontend tĩnh, server phục vụ tại /
  index.html
  css/…  js/…
data/                   (gitignore)
```

Ranh giới sở hữu: backend chỉ ghi vào `server/`, `test/`, `package.json`, `.gitignore`. Frontend chỉ ghi vào `public/`.

## Mô hình dữ liệu

```
categories(id INTEGER PK, name TEXT NOT NULL, type TEXT 'income'|'expense',
           color TEXT '#rrggbb', icon TEXT (1 emoji), UNIQUE(name, type))
transactions(id INTEGER PK, date TEXT 'YYYY-MM-DD', type TEXT 'income'|'expense',
             amount INTEGER > 0, category_id INTEGER FK, note TEXT DEFAULT '',
             created_at TEXT ISO)
budgets(category_id INTEGER PK FK, monthly_limit INTEGER > 0)   -- hạn mức áp cho mọi tháng
```

- `transactions.type` phải trùng `type` của danh mục.
- Xoá danh mục còn giao dịch -> 409. Xoá danh mục thì xoá luôn budget của nó.
- Danh mục mặc định được seed khi DB trống: chi (Ăn uống, Đi lại, Nhà ở, Hoá đơn, Mua sắm, Giải trí, Sức khoẻ, Giáo dục, Khác) và thu (Lương, Thưởng, Đầu tư, Thu khác).

## Quy ước API

- Tiền tố `/api`. JSON UTF-8 cả request và response.
- Lỗi: status 4xx/5xx với body `{ "error": { "code": "VALIDATION|NOT_FOUND|CONFLICT|INTERNAL", "message": "thông báo tiếng Việt", "fields": { "amount": "..." } } }` (`fields` chỉ có khi VALIDATION). Có thể thêm `reason` và `detail` cho máy đọc, xem "Lý do lỗi".
- Tháng: `YYYY-MM`. Ngày: `YYYY-MM-DD`. Body request giới hạn 2 MB, riêng `/api/import` là 32 MB, còn `/api/restore`, `/api/transactions/import` và `/api/transactions/import/check` là 128 MB (vượt -> 413). Chỉ server có giới hạn này; chế độ trình duyệt không giới hạn kích thước.
- Đối tượng Category: `{ id, name, type, color, icon }`.
- Đối tượng Transaction: `{ id, date, type, amount, category_id, note, created_at }`.

## Endpoint

### Danh mục
| Method | Path | Body | Trả về |
|---|---|---|---|
| GET | `/api/categories` | – | `Category[]` (sắp theo type, name) |
| POST | `/api/categories` | `{name,type,color,icon}` | 201 `Category` |
| PUT | `/api/categories/:id` | `{name,color,icon}` (không đổi type) | `Category` |
| DELETE | `/api/categories/:id` | – | 204; 409 nếu còn giao dịch |

### Giao dịch
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/transactions` | query: `from`, `to` (ngày, bao gồm), `type`, `category_id`, `q` (tìm trong note, không phân biệt hoa thường), `limit` (mặc định 50, tối đa 500), `offset`. Trả `{ items: Transaction[], total, sum_income, sum_expense }` — `total`/`sum_*` tính trên toàn bộ kết quả lọc, không phụ thuộc phân trang. Sắp theo `date DESC, id DESC`. |
| POST | `/api/transactions` | body `{date,type,amount,category_id,note?}` -> 201 `Transaction` |
| PUT | `/api/transactions/:id` | body như POST -> `Transaction` |
| DELETE | `/api/transactions/:id` | 204 |

### Ngân sách
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/budgets?month=YYYY-MM` | `[{ category_id, monthly_limit, spent }]` — `spent` = tổng chi của danh mục trong tháng (mặc định tháng hiện tại) |
| PUT | `/api/budgets/:category_id` | body `{monthly_limit}` -> `{category_id, monthly_limit}`; chỉ cho danh mục `expense` |
| DELETE | `/api/budgets/:category_id` | 204 |

### Báo cáo
| Method | Path | Trả về |
|---|---|---|
| GET | `/api/reports/summary?month=YYYY-MM` | `{ month, income, expense, balance, prev: { income, expense }, by_category: [{ category_id, type, total, count }] (giảm dần theo total), by_day: [{ date, income, expense }] (đủ mọi ngày trong tháng, kể cả ngày bằng 0) }` |
| GET | `/api/reports/trend?months=12&end=YYYY-MM` | `[{ month, income, expense }]` tăng dần theo tháng, đủ `months` phần tử (1..36), kết thúc ở `end` (mặc định tháng hiện tại) |

### CSV & sao lưu
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/export.csv?from&to` | `text/csv; charset=utf-8` có BOM, header `Content-Disposition: attachment`. Cột: `date,type,category,amount,note` |
| POST | `/api/import` | body `{ csv: "<nội dung>" }`, cùng định dạng cột với export. Danh mục chưa có thì tự tạo. Trả `{ imported, skipped, errors: [{ line, message }] }`. Dòng lỗi bị bỏ qua, dòng hợp lệ vẫn được nhập (trong 1 transaction SQL). |
| GET | `/api/backup` | toàn bộ dữ liệu JSON `{ version: 1, exported_at, categories, transactions, budgets }` |
| POST | `/api/restore` | body là JSON của backup; **thay thế toàn bộ** dữ liệu, nguyên tử. Trả `{ categories, transactions, budgets }` (số lượng) |

### Health
- `GET /api/health` -> `{ "ok": true, "app": "sochitieu" }`

### Tĩnh
- Mọi path không bắt đầu bằng `/api` -> phục vụ file trong `public/` (chống path traversal, đúng Content-Type, `index.html` cho `/`). Không tìm thấy -> 404.
- `/api/*` không khớp -> 404 JSON.

---

# Phiên bản 2 của hợp đồng (ví, chuyển khoản, thùng rác, định kỳ)

Phần này **bổ sung và ghi đè** phần trên khi có khác biệt. Cả hai adapter (server và trình duyệt) phải cho cùng kết quả; hành vi chi tiết nằm ở mục "Ghi chú diễn giải v2" cuối tài liệu. Căn cứ: nghiên cứu người dùng — số dư sai và chuyển khoản bị tính thành thu/chi là lý do mất niềm tin hàng đầu; xoá nhầm không hoàn tác được; nhập lặp lại các khoản cố định gây bỏ cuộc.

## Nguyên tắc

- Số dư ví **luôn tính lại từ giao dịch**, không lưu số cộng dồn.
- Chuyển khoản là **một bản ghi**, không bao giờ tính vào thu, chi, ngân sách, báo cáo.
- Người chỉ dùng một ví không phải làm thêm thao tác nào: `wallet_id` bỏ trống thì dùng ví mặc định (ví chưa lưu trữ có `sort_order` nhỏ nhất).
- Di trú không mất dữ liệu: DB/IndexedDB phiên bản 1 mở bằng mã mới thì tự nâng cấp (tạo ví "Tiền mặt", gán mọi giao dịch cũ vào đó, sinh `uid`). File backup `version: 1` và CSV 5 cột cũ vẫn nhập được.
- Mọi bản ghi của `categories`, `wallets`, `transactions`, `recurring` có thêm `uid` (UUID v4, duy nhất, bất biến) và `updated_at` (ISO, đổi mỗi lần ghi). Hai trường này phục vụ gộp dữ liệu giữa hai máy về sau; client không gửi lên khi tạo/sửa.

## Mô hình dữ liệu bổ sung

```
wallets(id, uid, name UNIQUE ≤50, type 'cash'|'bank'|'ewallet'|'card'|'other', icon (1 emoji), color '#rrggbb',
        initial_balance INTEGER (âm được, |x| ≤ 10^12), sort_order INTEGER, archived 0|1,
        include_in_total 0|1, updated_at)
categories  + uid, sort_order INTEGER, hidden 0|1, updated_at
transactions + uid, updated_at, wallet_id FK NOT NULL, to_wallet_id FK NULL, deleted_at ISO NULL,
               pending 0|1, recurring_id NULL, occurrence_date NULL, import_key NULL (≤300 ký tự)
             type: 'income'|'expense'|'transfer'|'adjustment'
recurring(id, uid, type 'income'|'expense'|'transfer', amount > 0, category_id NULL, wallet_id, to_wallet_id NULL,
          note, freq 'daily'|'weekly'|'monthly'|'yearly', interval INTEGER 1..365, start_date,
          end_date NULL, max_count NULL (1..1000), mode 'auto'|'confirm', active 0|1,
          last_generated DATE NULL, generated_count INTEGER, updated_at)
budget_total(monthly_limit INTEGER > 0)   -- tối đa một dòng
import_keys(key PK, created_at ISO)       -- mọi khoá sao kê từng nhập, còn lại cả khi giao dịch đã bị xoá
```

Quy tắc theo loại giao dịch:

| type | amount | category_id | wallet_id | to_wallet_id |
|---|---|---|---|---|
| income / expense | nguyên > 0 | bắt buộc, cùng type | ví | phải null |
| transfer | nguyên > 0 | phải null | ví đi | ví đến, khác ví đi |
| adjustment | nguyên ≠ 0 (có dấu) | phải null | ví | phải null |

Số dư ví = `initial_balance` + thu − chi + chuyển đến − chuyển đi + tổng adjustment, chỉ tính giao dịch **không** `deleted_at` và **không** `pending`.

Giao dịch đã xoá (trong thùng rác) và giao dịch `pending` bị loại khỏi **mọi** danh sách, tổng, số dư, ngân sách, báo cáo, CSV — trừ các endpoint dành riêng cho chúng.

Đối tượng Transaction v2: `{ id, uid, date, type, amount, category_id, wallet_id, to_wallet_id, note, pending, recurring_id, occurrence_date, import_key, created_at, updated_at }` (thêm `deleted_at` khi trả từ thùng rác).
Category v2: `{ id, uid, name, type, color, icon, sort_order, hidden, updated_at }`. `GET /api/categories` sắp theo type, sort_order, name. Danh mục `hidden` vẫn được trả về (giao diện tự ẩn khỏi lưới chọn).

## Endpoint mới / thay đổi

### Ví
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/wallets` | `Wallet[]` theo sort_order, mỗi ví có thêm `balance` |
| POST | `/api/wallets` | `{name,type,icon,color,initial_balance?=0,include_in_total?=true}` -> 201 |
| PUT | `/api/wallets/:id` | như POST + `archived?` . Không được lưu trữ ví cuối cùng còn hoạt động (409) |
| PUT | `/api/wallets/order` | `{ids:[...]}` đủ mọi ví -> `Wallet[]` |
| DELETE | `/api/wallets/:id` | 204; 409 nếu còn giao dịch chưa xoá hoặc quy tắc định kỳ dùng ví, hoặc là ví cuối cùng còn hoạt động. Giao dịch của ví đang nằm trong thùng rác thì bị xoá hẳn theo. |

### Giao dịch (thay đổi)
- `POST/PUT` nhận thêm `wallet_id?`, `to_wallet_id?` theo bảng quy tắc trên.
- `GET /api/transactions` thêm lọc `wallet_id` (khớp `wallet_id` hoặc `to_wallet_id`); `type` nhận cả 4 giá trị. `sum_income`/`sum_expense` chỉ cộng income/expense.
- `DELETE /api/transactions/:id` giờ là **xoá mềm** (đặt `deleted_at`) -> 204. Riêng giao dịch `pending` thì xoá hẳn (nghĩa là "bỏ qua kỳ này").
- `POST /api/transactions/bulk` body `{ ids: number[] (1..100.000), action: 'delete'|'restore'|'set_category'|'set_wallet', category_id?, wallet_id?, skip_missing?: boolean = false }` -> `{ affected }`. Nguyên tử: một id không tồn tại/đã xoá, hoặc `set_category` gặp giao dịch khác type với danh mục, hoặc `set_wallet` làm transfer có hai ví trùng nhau -> 400, không đổi gì.
- `POST /api/transactions/:id/confirm` body tuỳ chọn `{ amount?, date? }` -> Transaction với `pending: false`. 409 nếu không pending.
- `GET /api/transactions/pending` -> `Transaction[]` theo date tăng dần.

### Nhập từ sao kê ngân hàng
Người dùng thường nhập các kỳ sao kê chồng nhau. Mỗi giao dịch đọc từ sao kê có một khoá chống trùng (`key` do `public/js/statement/` tạo), gửi lên thành `import_key`. Khoá đã từng nhập thì không nhập lại, **kể cả khi người dùng đã xoá giao dịch đó**, trừ khi họ chủ động chọn nhập lại (`force`).

| Method | Path | Ghi chú |
|---|---|---|
| POST | `/api/transactions/import/check` | body `{ keys: string[] (1..100.000) }` -> `{ existing: string[], deleted: string[] }`. `existing`: các khoá đã từng nhập, giữ thứ tự đầu vào. `deleted`: phần của `existing` không còn giao dịch chưa xoá nào mang nó, để giao diện báo "N khoản bạn đã xoá trước đây" và mời nhập lại |
| POST | `/api/transactions/import` | body `{ items: [...] (1..100.000), force?: boolean = false }`, mỗi item như body POST giao dịch, `import_key` bắt buộc -> 200 `{ imported, skipped, ids }`. Nguyên tử: một item sai thì 400 và không ghi gì |

`POST/PUT /api/transactions` cũng nhận `import_key?`.

### Thùng rác
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/trash` | `{ items: Transaction[] (có deleted_at), total }` mới xoá trước |
| POST | `/api/trash/:id/restore` | -> Transaction. 404 nếu không nằm trong thùng rác; 409 nếu `import_key` của nó đang gắn với một giao dịch chưa xoá |
| DELETE | `/api/trash/:id` | xoá hẳn, 204 |
| DELETE | `/api/trash` | xoá hẳn tất cả, 204 |

Mục trong thùng rác quá 30 ngày bị xoá hẳn tự động (khi khởi động và khi gọi `GET /api/trash`).
Xoá danh mục: 409 nếu còn giao dịch **chưa xoá** hoặc quy tắc định kỳ dùng nó; giao dịch của nó trong thùng rác bị xoá hẳn theo.

### Danh mục (bổ sung)
- `PUT /api/categories/:id` nhận thêm `hidden?`.
- `PUT /api/categories/order` body `{ type, ids: [...] }` (đủ mọi danh mục của type đó) -> `Category[]` của type đó.
- `POST /api/categories/:id/merge` body `{ into_id }` (cùng type, khác id) -> `{ moved }`: chuyển mọi giao dịch (kể cả trong thùng rác và pending) và quy tắc định kỳ sang danh mục đích, xoá danh mục nguồn cùng hạn mức của nó. Nguyên tử.

### Ngân sách (bổ sung)
- `GET /api/budgets/total?month=` -> `{ monthly_limit: number|null, spent }` (`spent` = tổng chi tháng đó, mọi danh mục).
- `PUT /api/budgets/total` `{monthly_limit}` -> `{monthly_limit}`; `DELETE /api/budgets/total` -> 204, 404 nếu chưa đặt.

### Báo cáo (thay đổi)
- `summary` và `trend` nhận thêm `wallet_id?` để chỉ tính thu/chi của một ví. Transfer và adjustment không bao giờ xuất hiện trong báo cáo.

### Định kỳ
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/recurring` | `Recurring[]`, mỗi cái có thêm `next_date` (null nếu đã hết) |
| POST | `/api/recurring` | 201. Validate theo bảng quy tắc loại giao dịch (không có adjustment) |
| PUT | `/api/recurring/:id` | sửa chỉ ảnh hưởng các kỳ chưa sinh; không đổi được `start_date` khi `generated_count > 0` (400). `POST` cũng nhận `resume_from?`. Nhận thêm `resume_from?` khi quy tắc đang chạy hoặc đang được bật lại, để bỏ qua các kỳ lùi ngày do tạm dừng hay do đổi lịch |
| DELETE | `/api/recurring/:id` | 204; giao dịch đã sinh được giữ, `recurring_id` của chúng thành null; giao dịch pending của quy tắc bị xoá |
| POST | `/api/recurring/run` | body `{ today: 'YYYY-MM-DD' }` -> `{ created, pending }` (số giao dịch tạo mới trong lần gọi này, và tổng số đang pending). Idempotent. Mỗi lần tối đa 1000 kỳ mỗi quy tắc: client gọi lặp tới khi `created = 0` |
| GET | `/api/recurring/upcoming?from&to` | `[{ recurring_id, date, type, amount, category_id, wallet_id, to_wallet_id, note }]` các kỳ **chưa sinh** trong khoảng (tối đa 366 ngày, 500 phần tử), tăng dần theo ngày |

Quy tắc lịch (phải giống nhau từng ngày ở hai adapter):
- Kỳ thứ n (n = 0, 1, 2…) tính **từ `start_date`**, không cộng dồn từ kỳ trước: daily = start + n·interval ngày; weekly = start + 7·n·interval ngày; monthly = cùng ngày-trong-tháng của start sau n·interval tháng, nếu tháng đó không có ngày ấy thì lấy ngày cuối tháng (31/1 → 28/2 → 31/3); yearly tương tự với 29/2 → 28/2 ở năm không nhuận.
- Hết khi vượt `end_date` (bao gồm) hoặc đã sinh đủ `max_count` kỳ (kỳ bị bỏ qua không tính).
- `run` sinh **mọi** kỳ có ngày ≤ `today` và > `last_generated` (tối đa 1000 kỳ mỗi quy tắc mỗi lần), cập nhật `last_generated`, `generated_count`. `last_generated` là kỳ cuối đã sinh **hoặc đã bỏ qua** khi bật lại. Quy tắc `active = 0` không sinh và không tính upcoming. Giao dịch sinh ra có `recurring_id`, `occurrence_date`, `date = occurrence_date`, `pending = (mode === 'confirm')`.
- `next_date` = kỳ đầu tiên chưa sinh.

### CSV & sao lưu (thay đổi)
- Export cột: `date,type,category,amount,note,wallet,to_wallet`. Transfer/adjustment để trống `category`; adjustment có `amount` có dấu.
- Import nhận cả header 5 cột cũ (ví mặc định). Tên ví chưa có thì tự tạo (type `other`, icon 👛, màu `#64748b`, số dư ban đầu 0).
- Backup `version: 2`: `{ version: 2, exported_at, wallets, categories, transactions (kể cả thùng rác và pending, đủ mọi trường), budgets, budget_total: number|null, recurring, import_keys: [{ key, created_at }] }`.
- Restore nhận `version` 1 hoặc 2. Bản 1: tạo ví mặc định, gán mọi giao dịch vào đó, sinh `uid`. Trả `{ wallets, categories, transactions, budgets, recurring }` (số lượng).

## Ghi chú diễn giải v2

Mục này dành cho người cài adapter trình duyệt. Nó ghi hành vi chính xác của server ở những chỗ các bảng trên chưa nói hết; khi hai nơi khác nhau, mục này đúng hơn. Mã tham chiếu: `server/schedule.js` (lịch, hàm thuần), `server/validate.js` (từng trường), `server/backup.js` (restore), `server/records.js` (thứ tự trường), `test/v2.test.js` (ví dụ cho hầu hết hành vi).

Cách đọc: `(x)` nghĩa là lỗi 400 `VALIDATION` với khoá `fields.x`. "A → B" nghĩa là kiểm tra A trước, A lỗi thì không xét B. Các lỗi trường không có mũi tên ở giữa được gom hết trong một phản hồi. Câu chữ của `message` không cần giống nhau.

### Chung
- Cờ (`archived`, `include_in_total`, `hidden`, `pending`, `active`) luôn trả `true`/`false`, kể cả trong backup. Đầu vào nhận `true`/`false`/`1`/`0`; giá trị khác, kể cả `null`, là lỗi ở chính trường đó.
- PUT **giữ giá trị đang có** khi không gửi các trường: `wallet_id`, `initial_balance`, `include_in_total`, `archived`, `hidden`, `active`, `end_date`, `max_count`. Lý do: client cũ không biết các trường này không được làm đổi số dư. Ngoại lệ:
  - `wallet_id: null` cũng giữ ví đang có.
  - `end_date: null`, `max_count: null` xoá giới hạn.
  - `note` không gửi hoặc `null` thì thành `''`.
- Ví mặc định = ví `archived = false` có `sort_order` nhỏ nhất, bằng nhau thì id nhỏ nhất. Dùng khi POST không gửi `wallet_id` hoặc gửi `null`.
- Body rỗng chỉ dùng được ở `POST /transactions/:id/confirm` (JSON `null` cũng được coi là rỗng) và `POST /trash/:id/restore`. Endpoint khác cần body mà nhận body rỗng, không phải JSON, hoặc không phải đối tượng: 400 `VALIDATION` với `fields` rỗng.
- `updated_at` đổi ở mọi lần ghi, gồm xoá mềm, khôi phục, gộp, xác nhận, và khi `run` cập nhật quy tắc. Riêng hai endpoint `order` chỉ ghi những dòng thực sự đổi `sort_order`.
- **Chuẩn hoá chữ**, áp dụng như nhau cho API, CSV và restore, trước khi so trùng, đo độ dài và lưu:
  - Tên ví và danh mục: cắt khoảng trắng hai đầu → NFC → `toWellFormed()` (nửa emoji còn lại khi chuỗi bị cắt giữa ký tự thành U+FFFD, đúng như SQLite lưu).
  - `import_key`: cắt khoảng trắng → `toWellFormed()`, không NFC. `note`: cắt khoảng trắng, đo độ dài, rồi nửa emoji cũng thành U+FFFD khi lưu.
  - Vì vậy hai tên hoặc hai khoá chỉ khác nhau ở nửa emoji là **một**: tạo tên thứ hai thì 409; CSV gộp vào cùng một mục; trong một lô `import` chỉ dòng đầu được nhập; restore báo (`name`) hoặc (`key`) ở bản ghi sau.
- Mã hợp lệ: số nguyên từ 1 đến 99.999.999.999.999. Vượt giới hạn trong body hoặc file backup là lỗi ở trường đó; trong backup, `sort_order` và `generated_count` cũng có cùng giới hạn trên.
- Mã tự cấp luôn lớn hơn mọi mã từng có trong bảng đó, kể cả mã đã xoá và mã có trước khi restore.
- PUT/DELETE theo id: 404 → lỗi trường → 409.

### Lý do lỗi
Đối tượng lỗi có thể có `reason` (mã ổn định) và `detail` (số liệu đi kèm). Câu trong `message` có thể đổi, `reason` thì không. Mọi lỗi 409 đều có `reason`. Lỗi VALIDATION không có `reason` nghĩa là chỉ cần xem `fields`. Hai adapter trả cùng `reason` và `detail`. Câu chữ vi/en cho từng mã: `public/js/reasons.js`.

| `reason` | Status | `detail` | Khi nào |
|---|---|---|---|
| `NAME_TAKEN` | 409 | `entity`: `wallet`/`category`; `name` đã chuẩn hoá | Trùng tên |
| `HAS_TRANSACTIONS` | 409 | `entity`; `count`: mọi giao dịch chưa xoá; `pending`: phần đang chờ trong số đó | Xoá ví hoặc danh mục còn giao dịch |
| `HAS_RECURRING` | 409 | `entity`; `count` | Xoá ví hoặc danh mục đang có quy tắc dùng |
| `LAST_ACTIVE_WALLET` | 409 | `action`: `archive`/`delete` | Lưu trữ hoặc xoá ví cuối cùng còn hoạt động |
| `NOT_PENDING` | 409 | | `confirm` một khoản không chờ |
| `IMPORT_KEY_ALIVE` | 409 | `count`: số khoản bị vướng | Khôi phục sẽ làm một dòng sao kê được tính hai lần |
| `TRANSACTIONS_MISSING` | 400 (`ids`) | | `bulk` có mã không còn, hoặc không nằm trong thùng rác với `restore` |
| `CATEGORY_TYPE_MISMATCH` | 400 (`category_id`) | | `bulk` `set_category` gặp khoản khác loại |
| `SAME_WALLET` | 400 (`wallet_id`) | | `bulk` `set_wallet` làm chuyển khoản có hai ví trùng nhau |
| `INTO_NOT_FOUND`, `INTO_SAME`, `INTO_TYPE_MISMATCH` | 400 (`into_id`) | | Đích của `merge` không có, trùng nguồn, khác loại |
| `EXPENSE_ONLY` | 400 (`category_id`) | | Đặt hạn mức cho danh mục thu |
| `ITEMS_INVALID` | 400 | `count`: tổng số lỗi, kể cả phần không liệt kê | `transactions/import` có item sai |
| `CSV_EMPTY`, `CSV_BAD_HEADER` | 400 (`csv`) | | File CSV trống, hoặc thiếu cột |
| `BACKUP_VERSION` | 400 (`version`) | | Bản sao lưu không được hỗ trợ |
| `BACKUP_INVALID` | 400 | `count`: tổng số lỗi | Bản sao lưu có bản ghi sai |

### Bảng quy tắc loại giao dịch (dùng chung cho giao dịch và quy tắc định kỳ)
- `wallet_id` không tồn tại hoặc không phải số: (`wallet_id`).
- `transfer`/`adjustment` có `category_id` khác null: (`category_id`). `income`/`expense` thiếu, không tồn tại, hoặc khác type: (`category_id`).
- `transfer` thiếu `to_wallet_id`, ví đến không tồn tại, hoặc trùng ví đi (kể cả khi ví đi là ví mặc định được điền tự động): (`to_wallet_id`). Loại khác mà có `to_wallet_id` khác null: (`to_wallet_id`).
- `amount`: |x| ≤ 10^12; `adjustment` nguyên khác 0, loại khác nguyên dương: (`amount`).
- `type` không dùng được ở ngữ cảnh đó: (`type`). Các trường khác khi ấy vẫn được xét, nhưng lỏng hơn: `amount` phải là số nguyên dương, `category_id` chỉ cần tồn tại, `to_wallet_id` bỏ qua. Ví dụ POST giao dịch với `{}` báo `date, type, amount, category_id`.

### Ví
- POST, PUT và `order` đều trả ví kèm `balance`.
- Ví mới: `sort_order` = lớn nhất + 1, `archived = false`. POST vẫn kiểm tra kiểu của `archived` nếu có gửi, nhưng không dùng giá trị.
- `name` được chuẩn hoá theo "Chuẩn hoá chữ" ở trên rồi mới so trùng (phân biệt hoa thường). Trùng: 409.
- PUT: 404 → lỗi trường → 409 trùng tên → 409 lưu trữ ví cuối cùng còn hoạt động. Lưu lại một ví vốn đã lưu trữ thì không lỗi.
- DELETE: 404 → 409 nếu không còn ví **đang hoạt động** nào khác (còn ví đã lưu trữ cũng không tính) → 409 nếu còn giao dịch chưa xoá, gồm cả pending, dùng ví làm ví đi hoặc ví đến → 409 nếu có quy tắc định kỳ dùng ví.
- Ghi giao dịch vào ví đã lưu trữ vẫn được khi gửi rõ `wallet_id`; giao diện tự ẩn ví đó khỏi danh sách chọn.
- `PUT /wallets/order`: `ids` phải gồm đúng mọi ví, kể cả ví lưu trữ, mỗi mã một lần, nếu không (`ids`). `sort_order` mới = vị trí từ 0.
- Ví mặc định được tạo sẵn: `Tiền mặt`, `cash`, 💵, `#22c55e`, `initial_balance` 0, `sort_order` 0, `include_in_total` true. Ở chế độ trình duyệt, tên theo ngôn ngữ giao diện lúc tạo (tiếng Anh: `Cash`), giống các danh mục mặc định; áp dụng cho sổ mới, nâng cấp từ bản 1 và restore bản 1.

### Danh mục
- Kho dữ liệu mới: `sort_order` theo vị trí trong danh sách mặc định ở đầu tài liệu, đếm riêng từng type (chi 0–8, thu 0–3).
- Nâng cấp từ bản 1 và restore backup bản 1: mọi `sort_order` = 0, nên vẫn hiện theo tên như trước.
- Danh mục mới, kể cả do import tạo: lớn nhất trong type + 1 (chưa có thì 0).
- Sắp xếp: type (`expense` trước), `sort_order`, tên theo `Intl.Collator('vi')`, id.
- `PUT /categories/order`: (`type`) → (`ids`). `ids` phải gồm đúng mọi danh mục của type đó, kể cả đang ẩn.
- `merge`: 404 nếu nguồn không có → (`into_id`) cho mọi lỗi của đích: không tồn tại, trùng nguồn, khác type. `moved` đếm giao dịch, gồm thùng rác và pending, **không** đếm quy tắc định kỳ. Hạn mức của đích giữ nguyên, hạn mức của nguồn mất.
- DELETE: 404 → 409 nếu còn giao dịch chưa xoá, gồm pending → 409 nếu có quy tắc định kỳ dùng nó.

### Giao dịch
- Mục trong thùng rác coi như không tồn tại với PUT, DELETE, `confirm` (404) và `bulk` (`ids`).
- PUT trên khoản pending được phép và giữ nguyên `pending`, `recurring_id`, `occurrence_date`.
- PUT đổi sang `transfer` phải gửi `to_wallet_id`; đổi sang loại khác thì `to_wallet_id` về null.
- Lọc `wallet_id` hoặc `category_id` không tồn tại: kết quả rỗng, tổng 0, không lỗi. Không phải số nguyên dương: lỗi ở tham số đó.
- `confirm`: 404 → 409 nếu không pending → (`amount`), (`date`). Gửi `null` là lỗi, không gửi thì giữ giá trị cũ. `date` đổi được, `occurrence_date` không đổi.
- `pending` sắp theo `date`, rồi id, đều tăng dần.
- `bulk`:
  - Mã lặp chỉ tính một lần; `affected` = số mã khác nhau.
  - Bước 1, gom lỗi: (`ids`) không phải mảng 1..100.000 số nguyên dương; (`action`); (`category_id`) khi `set_category` mà danh mục không tồn tại; (`wallet_id`) khi `set_wallet` mà ví không tồn tại.
  - (`skip_missing`) sai kiểu: gom chung ở bước 1; theo quy tắc cờ chung. `skip_missing: true` thì mã không tồn tại hoặc đã xoá được bỏ qua thay vì báo lỗi ở bước 2, và `affected` chỉ đếm khoản thật sự đổi (có thể là 0). Các kiểm tra khác giữ nguyên. Dùng để hoàn tác một lô mà vài khoản đã bị xoá tay.
  - Bước 2: (`ids`) có mã không tồn tại hoặc đã xoá.
  - Bước 3: (`category_id`) có giao dịch khác type với danh mục, gồm mọi `transfer`/`adjustment`; (`wallet_id`) có chuyển khoản mà ví đến chính là ví mới.
  - `restore`: đưa khoản trong thùng rác trở lại. Ở bước 2, (`ids`) có mã **không** nằm trong thùng rác. Sau bước 2 → 409 `IMPORT_KEY_ALIVE` theo đúng quy tắc của `/trash/:id/restore`, thêm trường hợp hai khoản cùng `import_key` được khôi phục trong một lượt; `skip_missing` không bỏ qua lỗi này. Dùng để hoàn tác việc xoá N khoản bằng một lời gọi.
  - `set_wallet` chỉ đổi ví đi. Khoản pending được phép; `delete` xoá hẳn khoản pending và xoá mềm khoản khác.

### Khoá chống trùng và nhập theo lô
- `import_key` được cắt khoảng trắng hai đầu; chuỗi rỗng coi như null. Không phải chuỗi, hoặc dài hơn 300 ký tự (`String.length` sau khi cắt): (`import_key`). So khớp chính xác từng ký tự, phân biệt hoa thường, không chuẩn hoá Unicode.
- PUT không gửi `import_key` thì giữ khoá cũ; gửi `null` hoặc `''` thì xoá khoá khỏi giao dịch, nhưng khoá đó vẫn được ghi nhớ.
- **Ghi nhớ khoá:** mọi khoá khác null đi qua `POST /transactions`, `PUT /transactions/:id` hoặc `POST /transactions/import` đều vào `import_keys` nếu chưa có (`created_at` = lúc ghi nhớ lần đầu). Chỉ restore mới thay danh sách này. Xoá mềm, xoá hẳn, làm trống thùng rác, xoá ví hay danh mục đều không đụng tới nó.
- `POST`/`PUT` một giao dịch lẻ **không** từ chối khoá đã có, và nhiều giao dịch được mang cùng khoá. Muốn nhập lại cả lô đã xoá thì dùng `import` với `force`.
- `import/check`:
  - (`keys`) khi không phải mảng 1..100.000, hoặc có phần tử không phải chuỗi 1..300 ký tự sau khi cắt.
  - Cả `existing` và `deleted` trả nguyên chuỗi client gửi (chưa cắt), theo thứ tự đầu vào; khoá lặp trong đầu vào thì cũng lặp trong kết quả. Không ghi gì.
  - "Giao dịch chưa xoá" = `deleted_at` null, gồm cả khoản pending. Giao dịch nằm trong thùng rác tính là đã xoá.
- `import`:
  - `ids`: mã các giao dịch vừa tạo, theo thứ tự item được nhập (item bị bỏ qua không có chỗ), nên `ids.length = imported`.
  - (`items`) khi không phải mảng 1..100.000 và (`force`) khi sai kiểu, gom chung → lỗi từng item, gom chung. `force` theo quy tắc cờ chung: nhận cả `1`/`0`, `null` là lỗi.
  - Khoá lỗi dạng `items[3].amount`; item không phải đối tượng là `items[3]`. Chỉ báo 20 lỗi đầu theo thứ tự item. Mọi item đều được kiểm tra, kể cả item sẽ bị bỏ qua vì trùng khoá.
  - Thiếu khoá, hoặc khoá rỗng: (`items[i].import_key`).
  - `force: true`: chỉ bỏ qua item có khoá đang gắn với một giao dịch chưa xoá, hoặc trùng khoá với item đứng trước trong lô. Khoá chỉ còn trong `import_keys` (giao dịch đã xoá mềm hay xoá hẳn) thì được nhập lại, thành giao dịch mới. Bản cũ trong thùng rác giữ nguyên, nhưng không khôi phục được (409) chừng nào bản nhập lại chưa bị xoá.
  - Không `force`: item có khoá đã ghi nhớ, hoặc trùng khoá với item đứng trước trong lô, tính vào `skipped`; dòng đứng trước thắng. `imported + skipped` = số item.
  - Giao dịch được tạo theo thứ tự item, `pending` luôn false, `recurring_id` và `occurrence_date` null. Trường lạ trong item bị bỏ qua. Thiếu `wallet_id` thì dùng ví mặc định.
- CSV không xuất và không đọc `import_key`.

### Thùng rác
- Sắp theo `deleted_at` giảm dần, rồi id giảm dần. Không phân trang.
- Dọn mục có `deleted_at` cũ hơn đúng 30 × 24 giờ.
- `restore` và xoá hẳn một mục không nằm trong thùng rác: 404. `DELETE /trash` khi rỗng vẫn 204.
- `restore`: 404 → 409 `CONFLICT` nếu mục có `import_key` khác null và một giao dịch **chưa xoá** khác (gồm cả khoản pending) đang mang đúng khoá đó. Trường hợp này xảy ra khi người dùng nhập lại sao kê bằng `force` rồi mở bản cũ trong thùng rác; khôi phục sẽ tính cùng một khoản hai lần. Muốn lấy lại bản cũ thì xoá bản mới trước. Khoá chỉ còn nằm trong `import_keys`, hoặc chỉ gắn với mục khác trong thùng rác, thì không chặn.
- `restore` không có nhánh 409 nào về ví hay danh mục: xoá ví hoặc danh mục đã xoá hẳn mục thùng rác dùng nó.

### Ngân sách và báo cáo
- `DELETE /budgets/total` khi chưa đặt: 404, giống hạn mức từng danh mục.
- `PUT /budgets/:category_id`: 404 → body không phải đối tượng (`fields` rỗng) → (`category_id`) nếu là danh mục thu → (`monthly_limit`).
- `summary` gom lỗi (`month`), (`wallet_id`); `trend` gom (`months`), (`end`), (`wallet_id`).

### Định kỳ
- Bắt buộc gửi: `type`, `amount`, `freq`, `interval`, `start_date`, `mode`, cùng danh mục/ví đến theo bảng quy tắc. Mặc định khi POST: `active` true, `end_date` và `max_count` null, `note` `''`.
- Lỗi: (`freq`); (`interval`) ngoài 1..365; (`start_date`) sai ngày, hoặc khác giá trị cũ khi `generated_count > 0`; (`end_date`) sai ngày hoặc trước `start_date`; (`max_count`) ngoài 1..1000; (`mode`); (`active`).
- `max_count` tính theo `generated_count`: còn `max_count - generated_count` kỳ kể từ kỳ đầu tiên có ngày > `last_generated`. Nhờ vậy vẫn đúng khi đổi `freq`/`interval` giữa chừng. Các kỳ mới sau khi đổi vẫn tính từ `start_date`.
- Không có kỳ nào sau 2100-12-31.
- `next_date` không phụ thuộc `active`: quy tắc tạm dừng vẫn có `next_date`.
- `run`: (`today`). Sinh theo id quy tắc tăng dần, trong mỗi quy tắc theo ngày tăng dần; thứ tự này quyết định id giao dịch. `today` lùi về trước thì không sinh gì.
- **Mỗi lần `run` sinh tối đa 1000 kỳ mỗi quy tắc.** Phần còn lại chỉ được sinh ở lần gọi sau, nên client phải gọi lặp lại cùng `today` tới khi `created = 0`.
- Kỳ đã sinh mà người dùng xoá thì không sinh lại.
- `upcoming`: phải có cả (`from`) và (`to`); (`to`) nếu trước `from`, hoặc khoảng dài hơn 366 ngày tính cả hai đầu. Sắp theo ngày, rồi `recurring_id`, sau đó cắt còn 500. `max_count` tính cả các kỳ chưa sinh nằm trước `from`.
- DELETE: xoá hẳn khoản pending của quy tắc. Giao dịch còn lại, kể cả trong thùng rác, có `recurring_id` null nhưng giữ `occurrence_date`.

#### Bỏ qua kỳ lùi ngày: `resume_from`
- POST, và mọi PUT, mà sau đó quy tắc có `active = true` nhận thêm `resume_from: 'YYYY-MM-DD'`. Mọi kỳ chưa sinh có ngày **trước** `resume_from` bị bỏ qua; kỳ rơi đúng `resume_from` vẫn được sinh.
- Không gửi `resume_from` thì `run` sau đó **sinh bù mọi kỳ chưa sinh**: các kỳ trong lúc tạm dừng, và cả các kỳ lùi ngày xuất hiện do đổi `freq`, `interval`, `end_date` hoặc `max_count`. Ví dụ: hằng tháng từ 1/1, ngày 28/3 đổi sang hằng tuần thì lần `run` kế tiếp sinh ngay các kỳ 4, 11, 18, 25/3. Giao diện nên gửi ngày hôm nay khi bật lại và khi người dùng đổi lịch, trừ khi họ chọn sinh bù.
- **Đổi `start_date`** (chỉ được khi `generated_count = 0`) xoá dấu bỏ qua cũ: `last_generated` về null, nên các kỳ của lịch mới được sinh từ đầu. Nếu cùng yêu cầu có `resume_from` thì `last_generated` tính lại hoàn toàn theo lịch mới và `resume_from`, không xét dấu cũ.
- Cách tính (hàm `skipBefore`): `last_generated` = kỳ cuối cùng có ngày < `resume_from`, tính theo lịch **sau khi áp các thay đổi trong cùng yêu cầu PUT**, và không bao giờ lùi so với giá trị cũ (trừ khi đổi `start_date`, như trên). Không có kỳ nào như vậy thì giữ nguyên. Phép tính này không xét `end_date` và `max_count`.
- `generated_count` không đổi, nên kỳ bỏ qua không tiêu hao `max_count`. Hệ quả: `last_generated` có thể khác null khi `generated_count = 0`.
- Ví dụ: hằng tháng từ 31/1/2024, `max_count` 4, đã sinh kỳ 31/1, tạm dừng, bật lại với `resume_from: '2024-04-30'` → `last_generated` = 2024-03-31, `next_date` = 2024-04-30, và còn sinh đúng 3 kỳ: 30/4, 31/5, 30/6.
- (`resume_from`) khi sai định dạng (kể cả `null`), hoặc khi `active` sau yêu cầu là false. Nếu chính `active` sai kiểu thì không xét điều kiện về `active`: `resume_from` đúng định dạng chỉ báo (`active`), sai định dạng báo cả (`active`) và (`resume_from`).
- `resume_from` không được lưu và không có trong phản hồi.

### CSV
- Ô số không thêm dấu `'` chống công thức, nên khoản điều chỉnh âm xuất là `-5`. Các ô chữ, gồm tên ví, vẫn theo quy tắc cũ.
- Tiêu đề chỉ bắt buộc `date,type,category,amount`; `note`, `wallet`, `to_wallet` có thể thiếu.
- Ô `wallet` trống = ví mặc định tại lúc bắt đầu import. Tên ví so khớp cả ví đã lưu trữ.
- Dòng lỗi (tính vào `skipped`, có trong `errors`): sai bảng quy tắc loại giao dịch, tên ví hoặc danh mục quá 50 ký tự, và các lỗi đã có từ bản 1. Dòng lỗi không tạo ví hay danh mục nào. Dòng sai `type` thì không xét tiếp quy tắc về tên danh mục và ví.
- Dòng hợp lệ tạo mục còn thiếu theo thứ tự: ví đi, ví đến, danh mục.
- Số dư ban đầu của ví không có trong CSV; muốn chuyển đầy đủ thì dùng backup.

### Sao lưu và phục hồi
- Trong backup, ví không có `balance`, quy tắc không có `next_date`, giao dịch luôn có `deleted_at` (null nếu chưa xoá). Mỗi danh sách sắp theo id.
- Kiểm tra: (`version`) → các danh sách bị thiếu, theo tên danh sách → từng bản ghi.
- Khoá lỗi có dạng `transactions[3].amount`; phần tử không phải đối tượng thì là `transactions[3]`. Chỉ báo 20 lỗi đầu, theo thứ tự: `wallets`, `categories`, `recurring`, `transactions`, `budgets`, `budget_total`, `import_keys`.
- Bản 2 đòi **đủ mọi trường** của từng bản ghi, trừ `import_key` (thiếu thì coi là null, vì file bản 2 cũ chưa có); thiếu trường nào báo ở trường đó. Không đoán giá trị, vì đoán có thể làm sai số dư hoặc làm sống lại mục đã xoá.
- Bản 2 còn kiểm tra:
  - `uid`: UUID v4 viết thường, không trùng trong cùng danh sách.
  - `updated_at`, `created_at`, `deleted_at`: thời điểm ISO có múi giờ.
  - `sort_order`: số nguyên ≥ 0. Tên ví không trùng: (`wallets[i].name`).
  - `last_generated`: null hoặc ngày. (`generated_count`) khi không phải số nguyên ≥ 0, hoặc > 0 mà `last_generated` null.
  - `recurring_id`: null hoặc có trong danh sách `recurring`.
  - (`wallets`) khi không có ví nào đang hoạt động, kể cả danh sách rỗng.
  - (`budget_total`) khi thiếu, hoặc không phải null hay số tiền hợp lệ.
- `import_keys` (chỉ bản 2), sắp theo `key` trong file backup:
  - Thiếu hẳn thì coi là danh sách rỗng. Có mà không phải mảng: (`import_keys`), báo cùng lúc với các danh sách bị thiếu.
  - (`import_keys[i].key`) khi không phải chuỗi 1..300 ký tự hoặc bị trùng; (`import_keys[i].created_at`) khi không phải thời điểm hợp lệ.
  - Sau đó **luôn** bổ sung khoá của mọi giao dịch trong file, kể cả trong thùng rác, nếu danh sách chưa có, với `created_at` của giao dịch đầu tiên mang khoá đó. Vì vậy file cũ và file bị sửa tay vẫn chống trùng đúng.
  - Restore bản 1 xoá sạch danh sách. Phản hồi của restore không đếm `import_keys`.
- `deleted_at` được đổi về UTC (`toISOString()`) khi lưu.
- Bản 1: chỉ đọc các trường của bản 1; trường lạ như `wallet_id`, `deleted_at`, `import_key` bị bỏ qua, không báo lỗi. Ví mặc định có id 1; `uid` sinh mới; `updated_at` của giao dịch = `created_at` của nó; `budget_total` và mọi quy tắc định kỳ hiện có bị xoá. Loại giao dịch ngoài `income`/`expense` là lỗi (`transactions[i].type`).
- Giới hạn 128 MB của `/api/restore` ứng với khoảng 280.000 giao dịch có khoá sao kê (100.000 giao dịch là khoảng 45 MB). Lớn hơn thì server trả 413; chế độ trình duyệt vẫn nhận.

### Nâng cấp dữ liệu từ bản cũ
- Từ schema 2 (chưa có khoá chống trùng) lên 3: mọi `import_key` là null, `import_keys` rỗng, không đổi gì khác. Số phiên bản schema này là của kho dữ liệu; `version` của file backup vẫn là 2.
- Từ bản 1: giữ nguyên id và mọi trường cũ; `updated_at` của giao dịch = `created_at`; ví, `uid`, `sort_order` như mô tả ở trên.
- Trình duyệt: IndexedDB có số phiên bản riêng, 1 đến 3 trùng với server; 4 bỏ các chỉ mục không còn dùng; 5 gom khoá sao kê thành gói (`key_packs`) để nhập lô lớn nhanh hơn. Bản 4 và 5 không đổi nội dung dữ liệu. Mã cũ không mở được sổ bản mới nên không thể ghi mà tab mới không biết. Nâng cấp trong một transaction `versionchange`; lỗi ở đâu thì sổ cũ còn nguyên. Khi đi từ bản 1, dữ liệu cũ được giữ thêm dưới dạng file backup bản 1 cho tới khi người dùng xoá sạch dữ liệu.
- Chỉ server: trước khi nâng cấp, file DB được chép thành `<tên file>.truoc-nang-cap-v<phiên bản cũ>.bak` ở cùng thư mục (ví dụ `sochitieu.db.truoc-nang-cap-v2.bak`). Bản chép đã có thì không bao giờ ghi đè: nội dung giống hệt thì không chép thêm, khác (người dùng đã quay về bản cũ và ghi tiếp) thì bản mới mang số: `.2.bak`, `.3.bak`… Không chép được thì server dừng với thông báo và không nâng cấp. Không áp dụng cho `:memory:` và DB mới tạo.
