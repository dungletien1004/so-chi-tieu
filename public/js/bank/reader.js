// Gọi thư viện đọc sao kê, ưu tiên luồng phụ; trình duyệt không chạy được Worker kiểu module, hoặc file cần DOMParser, thì đọc ở luồng chính.
import { parseStatement, StatementError } from '../statement/index.js';

const breath = () => new Promise((ok) => setTimeout(ok, 30)); // để chỉ báo "đang đọc" kịp hiện ra

/** Trả `{ done, cancel }`. Huỷ thì `done` bị từ chối bằng AbortError. `onprogress(tỉ lệ 0..1)`. */
export function readStatement(bytes, options, onprogress = () => {}) {
  let worker = null;
  const ctl = new AbortController(); // luồng phụ thì tắt hẳn; luồng chính thì thư viện tự dừng ở nhịp nghỉ kế tiếp
  const cancelled = new Promise((_, bad) => { ctl.signal.addEventListener('abort', () => { worker?.terminate(); bad(ctl.signal.reason); }); });

  const inWorker = () => new Promise((ok, bad) => {
    try { worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch { ok(null); return; }
    let ready = false;
    worker.onerror = (e) => {
      e.preventDefault?.();
      // Chưa nạp được mã: trình duyệt cũ, đọc ở luồng chính. Hỏng giữa chừng (thường do hết bộ nhớ) thì đừng thử lại ở luồng chính.
      if (ready) bad(new StatementError('INTERNAL', {}, e)); else ok(null);
    };
    worker.onmessage = ({ data }) => {
      if (data.ready) { ready = true; worker.postMessage({ bytes, options }); return; }
      if (data.progress !== undefined) { if (!ctl.signal.aborted) onprogress(data.progress); return; }
      if (data.result) { ok(data.result); return; }
      const { code, detail, cause } = data.error;
      if (code === 'NO_HTML_PARSER') ok(null); else bad(new StatementError(code, detail, cause || undefined));
    };
  });
  const read = async () => {
    try {
      const result = await inWorker();
      if (result) return result;
      await breath();
      return await parseStatement(bytes, { ...options, signal: ctl.signal, onProgress: (n) => onprogress(n) });
    } finally { worker?.terminate(); }
  };
  return { done: Promise.race([read(), cancelled]), cancel: () => ctl.abort() };
}
