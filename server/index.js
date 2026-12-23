import { createApp } from './app.js';
import { defaultDbPath, openDb } from './db.js';

const HOST = '127.0.0.1';
const port = Number(process.env.PORT || 5173);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`PORT không hợp lệ: ${process.env.PORT}`);
  process.exit(1);
}

let db;
try {
  db = openDb();
} catch (err) {
  // errcode của SQLite: 5/6 = đang bị khoá, 11/26 = file hỏng hoặc không phải SQLite.
  const reason = [5, 6].includes(err.errcode) ? 'File đang bị chương trình khác khoá. Hãy đóng chương trình đó rồi chạy lại.'
    : [11, 26].includes(err.errcode) ? 'File đã hỏng hoặc không phải dữ liệu của Sổ Chi Tiêu. File được giữ nguyên, chưa bị thay đổi.'
      : err.message;
  console.error(`Không mở được dữ liệu: ${defaultDbPath()}\n${reason}`);
  process.exit(1);
}
const server = createApp({ db });

server.on('error', (err) => {
  // EACCES: Windows giữ riêng một số dải cổng (Hyper-V, WSL).
  console.error(['EADDRINUSE', 'EACCES'].includes(err.code)
    ? `Cổng ${port} đang được dùng hoặc bị hệ thống giữ. Hãy đặt biến môi trường PORT sang cổng khác.`
    : err);
  db.close();
  process.exit(1);
});

server.listen(port, HOST, () => {
  console.log(`Sổ Chi Tiêu: http://${HOST}:${server.address().port}`);
  console.log(`Dữ liệu: ${defaultDbPath()}`);
});

// SIGHUP: Windows gửi khi người dùng đóng cửa sổ dòng lệnh.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
    server.closeAllConnections();
  });
}
