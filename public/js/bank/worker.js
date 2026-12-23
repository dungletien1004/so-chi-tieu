// Đọc sao kê ở luồng phụ để file lớn không làm đứng giao diện. Báo 'ready' khi nạp xong mã, rồi mỗi yêu cầu trả vài lần tiến độ và đúng một kết quả.
import { parseStatement } from '../statement/index.js';

addEventListener('message', async ({ data: { bytes, options } }) => {
  try {
    postMessage({ result: await parseStatement(bytes, { ...options, onProgress: (progress) => postMessage({ progress }) }) });
  } catch (e) {
    postMessage({ error: { code: e.code ?? 'INTERNAL', detail: e.detail ?? {}, cause: String(e.cause?.stack ?? e.cause ?? '') } });
  }
});
postMessage({ ready: true });
