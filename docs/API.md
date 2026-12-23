# Sổ Chi Tiêu — Hợp đồng kiến trúc & API

Ứng dụng quản lý thu chi cá nhân, chạy cục bộ. Đây là nguồn sự thật duy nhất cho backend và frontend.

## Ràng buộc chung

- Node.js >= 22.13, **không có dependency npm nào** (chỉ module built-in: `node:http`, `node:sqlite`, `node:test`, `node:fs`, `node:path`...).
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
- Lỗi: status 4xx/5xx với body `{ "error": { "code": "VALIDATION|NOT_FOUND|CONFLICT|INTERNAL", "message": "thông báo tiếng Việt", "fields": { "amount": "..." } } }` (`fields` chỉ có khi VALIDATION).
- Tháng: `YYYY-MM`. Ngày: `YYYY-MM-DD`. Body request giới hạn 2 MB, riêng `/api/import` và `/api/restore` là 32 MB (vượt -> 413).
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

Phần này **bổ sung và ghi đè** phần trên khi có khác biệt. Cả hai adapter (server và trình duyệt) phải cho cùng kết quả. Căn cứ: nghiên cứu người dùng — số dư sai và chuyển khoản bị tính thành thu/chi là lý do mất niềm tin hàng đầu; xoá nhầm không hoàn tác được; nhập lặp lại các khoản cố định gây bỏ cuộc.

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
               pending 0|1, recurring_id NULL, occurrence_date NULL
             type: 'income'|'expense'|'transfer'|'adjustment'
recurring(id, uid, type 'income'|'expense'|'transfer', amount > 0, category_id NULL, wallet_id, to_wallet_id NULL,
          note, freq 'daily'|'weekly'|'monthly'|'yearly', interval INTEGER 1..365, start_date,
          end_date NULL, max_count NULL (1..1000), mode 'auto'|'confirm', active 0|1,
          last_generated DATE NULL, generated_count INTEGER, updated_at)
budget_total(monthly_limit INTEGER > 0)   -- tối đa một dòng
```

Quy tắc theo loại giao dịch:

| type | amount | category_id | wallet_id | to_wallet_id |
|---|---|---|---|---|
| income / expense | nguyên > 0 | bắt buộc, cùng type | ví | phải null |
| transfer | nguyên > 0 | phải null | ví đi | ví đến, khác ví đi |
| adjustment | nguyên ≠ 0 (có dấu) | phải null | ví | phải null |

Số dư ví = `initial_balance` + thu − chi + chuyển đến − chuyển đi + tổng adjustment, chỉ tính giao dịch **không** `deleted_at` và **không** `pending`.

Giao dịch đã xoá (trong thùng rác) và giao dịch `pending` bị loại khỏi **mọi** danh sách, tổng, số dư, ngân sách, báo cáo, CSV — trừ các endpoint dành riêng cho chúng.

Đối tượng Transaction v2: `{ id, uid, date, type, amount, category_id, wallet_id, to_wallet_id, note, pending, recurring_id, occurrence_date, created_at, updated_at }` (thêm `deleted_at` khi trả từ thùng rác).
Category v2: `{ id, uid, name, type, color, icon, sort_order, hidden, updated_at }`. `GET /api/categories` sắp theo type, sort_order, name. Danh mục `hidden` vẫn được trả về (giao diện tự ẩn khỏi lưới chọn).

## Endpoint mới / thay đổi

### Ví
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/wallets` | `Wallet[]` theo sort_order, mỗi ví có thêm `balance` |
| POST | `/api/wallets` | `{name,type,icon,color,initial_balance?=0,include_in_total?=true}` -> 201 |
| PUT | `/api/wallets/:id` | như POST + `archived?` . Không được lưu trữ ví cuối cùng còn hoạt động (409) |
| PUT | `/api/wallets/order` | `{ids:[...]}` đủ mọi ví -> `Wallet[]` |
| DELETE | `/api/wallets/:id` | 204; 409 nếu còn giao dịch chưa xoá hoặc quy tắc định kỳ dùng ví, hoặc là ví cuối cùng. Giao dịch của ví đang nằm trong thùng rác thì bị xoá hẳn theo. |

### Giao dịch (thay đổi)
- `POST/PUT` nhận thêm `wallet_id?`, `to_wallet_id?` theo bảng quy tắc trên.
- `GET /api/transactions` thêm lọc `wallet_id` (khớp `wallet_id` hoặc `to_wallet_id`); `type` nhận cả 4 giá trị. `sum_income`/`sum_expense` chỉ cộng income/expense.
- `DELETE /api/transactions/:id` giờ là **xoá mềm** (đặt `deleted_at`) -> 204. Riêng giao dịch `pending` thì xoá hẳn (nghĩa là "bỏ qua kỳ này").
- `POST /api/transactions/bulk` body `{ ids: number[] (1..1000), action: 'delete'|'set_category'|'set_wallet', category_id?, wallet_id? }` -> `{ affected }`. Nguyên tử: một id không tồn tại/đã xoá, hoặc `set_category` gặp giao dịch khác type với danh mục, hoặc `set_wallet` làm transfer có hai ví trùng nhau -> 400, không đổi gì.
- `POST /api/transactions/:id/confirm` body tuỳ chọn `{ amount?, date? }` -> Transaction với `pending: false`. 409 nếu không pending.
- `GET /api/transactions/pending` -> `Transaction[]` theo date tăng dần.

### Thùng rác
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/trash` | `{ items: Transaction[] (có deleted_at), total }` mới xoá trước |
| POST | `/api/trash/:id/restore` | -> Transaction. 409 nếu danh mục/ví của nó không còn |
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
- `PUT /api/budgets/total` `{monthly_limit}` -> `{monthly_limit}`; `DELETE /api/budgets/total` -> 204.

### Báo cáo (thay đổi)
- `summary` và `trend` nhận thêm `wallet_id?` để chỉ tính thu/chi của một ví. Transfer và adjustment không bao giờ xuất hiện trong báo cáo.

### Định kỳ
| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/recurring` | `Recurring[]`, mỗi cái có thêm `next_date` (null nếu đã hết) |
| POST | `/api/recurring` | 201. Validate theo bảng quy tắc loại giao dịch (không có adjustment) |
| PUT | `/api/recurring/:id` | sửa chỉ ảnh hưởng các kỳ chưa sinh; không đổi được `start_date` khi `generated_count > 0` (400) |
| DELETE | `/api/recurring/:id` | 204; giao dịch đã sinh được giữ, `recurring_id` của chúng thành null; giao dịch pending của quy tắc bị xoá |
| POST | `/api/recurring/run` | body `{ today: 'YYYY-MM-DD' }` -> `{ created, pending }` (số giao dịch tạo mới trong lần gọi này, và tổng số đang pending). Idempotent. |
| GET | `/api/recurring/upcoming?from&to` | `[{ recurring_id, date, type, amount, category_id, wallet_id, to_wallet_id, note }]` các kỳ **chưa sinh** trong khoảng (tối đa 366 ngày, 500 phần tử), tăng dần theo ngày |

Quy tắc lịch (phải giống nhau từng ngày ở hai adapter):
- Kỳ thứ n (n = 0, 1, 2…) tính **từ `start_date`**, không cộng dồn từ kỳ trước: daily = start + n·interval ngày; weekly = start + 7·n·interval ngày; monthly = cùng ngày-trong-tháng của start sau n·interval tháng, nếu tháng đó không có ngày ấy thì lấy ngày cuối tháng (31/1 → 28/2 → 31/3); yearly tương tự với 29/2 → 28/2 ở năm không nhuận.
- Hết khi vượt `end_date` (bao gồm) hoặc đủ `max_count` kỳ.
- `run` sinh **mọi** kỳ có ngày ≤ `today` và > `last_generated` (tối đa 1000 kỳ mỗi quy tắc mỗi lần), cập nhật `last_generated`, `generated_count`. Quy tắc `active = 0` không sinh và không tính upcoming. Giao dịch sinh ra có `recurring_id`, `occurrence_date`, `date = occurrence_date`, `pending = (mode === 'confirm')`.
- `next_date` = kỳ đầu tiên chưa sinh.

### CSV & sao lưu (thay đổi)
- Export cột: `date,type,category,amount,note,wallet,to_wallet`. Transfer/adjustment để trống `category`; adjustment có `amount` có dấu.
- Import nhận cả header 5 cột cũ (ví mặc định). Tên ví chưa có thì tự tạo (type `other`, icon 👛, màu `#64748b`, số dư ban đầu 0).
- Backup `version: 2`: `{ version: 2, exported_at, wallets, categories, transactions (kể cả thùng rác và pending, đủ mọi trường), budgets, budget_total: number|null, recurring }`.
- Restore nhận `version` 1 hoặc 2. Bản 1: tạo ví mặc định, gán mọi giao dịch vào đó, sinh `uid`. Trả `{ wallets, categories, transactions, budgets, recurring }` (số lượng).
