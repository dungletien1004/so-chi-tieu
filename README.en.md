# Sổ Chi Tiêu

**Write one line. See where it goes.** A free book for your spending that opens from a link. The name is Vietnamese for “spending book”.

![Overview on a computer in light colours and on a phone in dark: income minus expenses, a calendar of daily spending, and where the money went](docs/screenshots/bia-en.webp)

<!-- dat-link:thu -->
**[Open your book](https://dungletien1004.github.io/so-chi-tieu/)** · [About page](https://dungletien1004.github.io/so-chi-tieu/about.html)
<!-- /dat-link -->

[Tiếng Việt](README.md)

- **As quick as a text message.** Type “coffee 35k” or “yesterday taxi 52k”. The amount and date are picked out, and the category is guessed.
- **No account, no ads.** No email asked, no paid tier.
- **Your book stays on your device.** It lives in your browser and works offline. The source is open for anyone to check.

| Type one line | See the month | Set limits |
|---|---|---|
| ![Typing “yesterday coffee 35k” fills in the amount, date and category](docs/screenshots/nhap-nhanh-en-sang.webp) | ![Month calendar with the amount spent each day](docs/screenshots/lich-en-sang.webp) | ![Budget per category, the one over its limit in red](docs/screenshots/han-muc-en-sang.webp) |

| Money in each wallet | Repeating entries | Statement import |
|---|---|---|
| ![Three wallets written as a sum on lined paper: cash, bank, e-wallet and the total](docs/screenshots/vi-en-sang.webp) | ![Recurring entries: one waiting for confirmation, with the schedules below](docs/screenshots/dinh-ky-en-sang.webp) | ![Statement preview: money in, money out, and every row matched against the balance](docs/screenshots/xem-truoc-sao-ke-en-sang.webp) |

The pictures show the sample book, which you can also open from the first screen. The default currency is Vietnamese đồng, where “35k” means 35,000.

## Before you rely on it

- **Clearing browser data deletes your book.** Nobody holds a copy for you. Go to “Backup and data”, get a backup file regularly, and keep it somewhere else.
- **No automatic sync between devices.** Each browser holds its own book. Move between devices with a backup file.
- **On iPhone, add it to your Home Screen** before you write much. Safari may delete a site's data if you go 7 days of using Safari without opening the site.
- **No bank connection.** You write each entry yourself, or import a statement file you downloaded.
- **Statement import has only been tested with made-up files,** never a real one from any bank. Check the preview carefully. You can still undo a whole import afterwards.
- **Your book is not encrypted.** Anyone who can open the browser on your device can read it.
- **Only tested in Chrome on a computer.** Not yet tried on real phones, Safari or Firefox.
- **Accessibility has only been checked with tools** (contrast, keyboard, names for screen readers, large text). No screen reader user has tried it yet. [Could you?](CONTRIBUTING.md#testing-with-a-screen-reader)

## What it does

- Overview: income − expenses = what is left, a calendar of daily spending, where the money went, and one observation worked out from your entries.
- Several wallets: a balance for each, transfers with fees, and adjustments to match your real money. With one wallet you see nothing extra.
- Recurring entries and instalments, added automatically or after asking you.
- Import from Vietnamese bank statements (Excel or CSV) or balance text messages. Files are read on your device, you preview everything, and entries already imported are skipped.
- A budget per category and for the whole month, with a line showing whether you are spending faster than the month is passing.
- Categories with your own names, colours and icons, which you can reorder and merge.
- Search, filter and edit many entries at once. Undo a delete, or get it back from the trash for 30 days.
- Backup and restore with one file. CSV export and import for Excel or Google Sheets.
- Vietnamese and English, 12 currencies (whole numbers only, no cents), light and dark colours.
- Installs to your home screen.

**You can help:** the statement reader needs real files to get your bank right. [send a statement file with personal details masked](CONTRIBUTING.md#sending-a-sample-statement).

## Run it on your computer

You need [Node.js](https://nodejs.org) 24 or later. There are no packages to install.

1. Get the source: use **Code → Download ZIP** on this page and unzip it, or `git clone`.
2. Open a terminal in that folder and run:

   ```
   npm start
   ```

3. Open <http://127.0.0.1:5173>.

Run this way, your book is the file `data/sochitieu.db` (SQLite) instead of browser storage. The server only accepts connections from the same computer. To back up, use the button in the app, or stop the server and copy that file.

| Environment variable | Default | Purpose |
|---|---|---|
| `PORT` | `5173` | Change the port |
| `DB_PATH` | `data/sochitieu.db` | Change where the data file is kept |

Both ways of running use the same backup format, so you can move a book from one to the other.

## Host your own copy

The `public/` folder is a complete static website with no build step. Put it on any HTTPS host, including under a subpath.

For GitHub Pages: fork the project, set **Settings → Pages → Source** to **GitHub Actions**, then open **Actions** and run “Deploy to GitHub Pages”. After that, every push to `main` is published if the tests pass.

People who use your copy still keep their books in their own browsers. You receive none of their data.

## For developers

Plain HTML, CSS and JavaScript, no dependencies, no build. One interface runs on two kinds of storage: IndexedDB in the browser, or a Node server with SQLite. Tests compare the two, operation by operation.

- [CONTRIBUTING.md](CONTRIBUTING.md#english-summary): how to run, test and contribute (English summary at the end).
- In Vietnamese: [API contract](docs/API.md), [statement reader](docs/STATEMENT.md), [design spec](docs/design/DESIGN.md), [user research](docs/research/nhu-cau-nguoi-dung.md).

## License

[MIT](LICENSE). Figures and headings use Baloo 2, under the [OFL](public/fonts/OFL.txt).
