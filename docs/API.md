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
