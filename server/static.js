import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Trả về { path, size } của file nằm trong root, hoặc null. */
async function locate(root, urlPath) {
  let path;
  try {
    path = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (path === '/') path = '/index.html';
  // "\" và ":" có nghĩa đặc biệt trên Windows (dấu phân cách, ổ đĩa, alternate data stream).
  if (!path.startsWith('/') || /[\\:\0]/.test(path)) return null;
  if (path.split('/').some((part) => part.startsWith('.'))) return null;
  try {
    const realRoot = await realpath(root);
    // realpath để symlink trỏ ra ngoài public/ cũng bị chặn.
    const file = await realpath(resolve(realRoot, `.${path}`));
    if (!file.startsWith(realRoot + sep)) return null;
    const info = await stat(file);
    return info.isFile() ? { path: file, size: info.size } : null;
  } catch {
    return null;
  }
}

function sendText(res, status, text, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(text);
}

export async function serveStatic(req, res, root, urlPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendText(res, 405, 'Phương thức không được hỗ trợ.', { Allow: 'GET, HEAD' });
  }
  const file = await locate(root, urlPath);
  if (!file) return sendText(res, 404, 'Không tìm thấy trang.');

  res.writeHead(200, {
    'Content-Type': TYPES[extname(file.path).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': file.size,
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file.path).on('error', () => res.destroy()).pipe(res);
}
