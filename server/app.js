import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError, invalid, notFound } from './errors.js';
import { serveStatic } from './static.js';
import { walletRoutes } from './routes/wallets.js';
import { categoryRoutes } from './routes/categories.js';
import { transactionRoutes } from './routes/transactions.js';
import { trashRoutes } from './routes/trash.js';
import { recurringRoutes } from './routes/recurring.js';
import { budgetRoutes } from './routes/budgets.js';
import { reportRoutes } from './routes/reports.js';
import { dataRoutes } from './routes/data.js';

export const MAX_BODY = 2 * 1024 * 1024;
// CSV của nhiều năm dữ liệu lớn hơn 2 MB nhiều nên có giới hạn riêng.
export const MAX_BULK_BODY = 32 * 1024 * 1024;
// 100.000 giao dịch có khoá sao kê đã là ~45 MB. Bản sao lưu do chính ứng dụng xuất ra mà không phục hồi được thì coi như mất dữ liệu.
// Một lô sao kê 100.000 dòng có mô tả dài cũng tới cỡ đó, và phải đi trong một yêu cầu thì mới nguyên tử.
export const MAX_RESTORE_BODY = 128 * 1024 * 1024;
const BODY_LIMITS = new Map([
  ...['/api/restore', '/api/transactions/import', '/api/transactions/import/check'].map((path) => [path, MAX_RESTORE_BODY]),
  ['/api/import', MAX_BULK_BODY],
]);
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public');

// Frontend gọi endpoint này để biết đang có máy chủ cục bộ hay chỉ là static host.
const healthRoutes = [['GET', '/api/health', () => ({ json: { ok: true, app: 'sochitieu' } })]];

// Mỗi route: [method, đường dẫn có :id, handler({ db, id, query, body })].
// Handler trả { status?, json?, headers? } hoặc { status?, text, headers }.
const ROUTES = [
  ...healthRoutes, ...walletRoutes, ...categoryRoutes, ...transactionRoutes, ...trashRoutes, ...recurringRoutes,
  ...budgetRoutes, ...reportRoutes, ...dataRoutes,
].map(([method, path, handler]) => ({
  method,
  pattern: new RegExp(`^${path.replaceAll('.', '\\.').replace(':id', '(\\d{1,15})')}$`),
  handler,
}));

export function createApp({ db, publicDir = PUBLIC_DIR }) {
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const [path, search = ''] = splitUrl(req.url);
      assertLocalRequest(req);
      if (path === '/api' || path.startsWith('/api/')) await handleApi(db, req, res, path, search);
      else await serveStatic(req, res, publicDir, path);
    } catch (err) {
      if (res.destroyed) return;
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (err instanceof ApiError) {
        sendJson(res, err.status, err);
        return;
      }
      console.error(err);
      sendJson(res, 500, new ApiError(500, 'INTERNAL', 'Có lỗi xảy ra ở máy chủ.'));
    }
  });
}

function splitUrl(url) {
  const at = url.indexOf('?');
  return at < 0 ? [url] : [url.slice(0, at), url.slice(at + 1)];
}

/**
 * Server không có đăng nhập, nên phải chặn trang web lạ đang mở trong trình duyệt:
 * - Host lạ: DNS rebinding.
 * - Origin khác khi ghi dữ liệu: CSRF.
 */
function assertLocalRequest(req) {
  const { host, origin } = req.headers;
  const denied = () => new ApiError(403, 'VALIDATION', 'Yêu cầu bị từ chối vì không đến từ ứng dụng.');
  if (host !== undefined && !LOCAL_HOSTS.has(host.replace(/:\d+$/, '').toLowerCase())) throw denied();
  const writes = req.method !== 'GET' && req.method !== 'HEAD';
  if (writes && origin !== undefined && origin.toLowerCase() !== `http://${host}`.toLowerCase()) throw denied();
}

async function handleApi(db, req, res, path, search) {
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const match = route.pattern.exec(path);
    if (!match) continue;
    const body = method === 'POST' || method === 'PUT' ? await readJson(req, BODY_LIMITS.get(path) ?? MAX_BODY) : undefined;
    const result = route.handler({
      db,
      id: match[1] === undefined ? undefined : Number(match[1]),
      query: new URLSearchParams(search),
      body,
    });
    sendResult(res, result);
    return;
  }
  throw notFound('Đường dẫn API không tồn tại.');
}

async function readJson(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    // Vượt giới hạn thì đọc bỏ phần còn lại để client nhận được phản hồi 413 thay vì bị ngắt kết nối.
    if (size <= limit) chunks.push(chunk);
    else chunks.length = 0;
  }
  if (size > limit) {
    throw new ApiError(413, 'VALIDATION', `Nội dung gửi lên vượt quá ${limit / 1024 / 1024} MB.`);
  }
  // Vài endpoint (xác nhận, khôi phục) không cần body; endpoint cần body sẽ tự báo lỗi qua requireObject.
  if (size === 0) return undefined;
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw invalid({}, 'Nội dung gửi lên không phải JSON hợp lệ.');
  }
}

function sendResult(res, { status = 200, json, text, headers = {} }) {
  if (text !== undefined) {
    res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
    res.end(text);
  } else if (json !== undefined) sendJson(res, status, json, headers);
  else res.writeHead(status).end();
}

function sendJson(res, status, value, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(value));
}
