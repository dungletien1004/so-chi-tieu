// Adapter HTTP: gọi server cục bộ theo docs/API.md.
import { ApiError } from './errors.js';
import { known, t } from './i18n.js';
import { fieldText, reasonText } from './reasons.js';

const FALLBACK = {
  VALIDATION: 'Dữ liệu chưa hợp lệ. Kiểm tra lại các ô đã nhập.',
  NOT_FOUND: 'Mục này không còn nữa. Tải lại trang để xem dữ liệu mới nhất.',
  CONFLICT: 'Dữ liệu bị trùng hoặc đang được dùng ở nơi khác.',
};
// Server chỉ trả tiếng Việt; ngôn ngữ khác dùng bản dịch nếu có, không thì câu chung theo mã lỗi.
const localized = (message, fallback) => t(message && known(message) ? message : fallback);

async function request(method, path, { body, signal, timeout = 15000, as = 'json' } = {}) {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeout);
  const relay = () => ctl.abort();
  if (signal?.aborted) ctl.abort();
  signal?.addEventListener('abort', relay);
  try {
    const res = await fetch('api' + path, {
      method,
      signal: ctl.signal,
      cache: 'no-store',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null))?.error;
      const code = err?.code || 'INTERNAL';
      const { reason, detail } = err ?? {};
      const fields = err?.fields
        ? Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, fieldText(reason) ?? localized(v, 'Giá trị chưa hợp lệ.')]))
        : null;
      throw new ApiError(
        res.status === 413 ? t('Dữ liệu gửi lên quá lớn.') : reasonText(reason, detail) ?? localized(err?.message, FALLBACK[code] || 'Ứng dụng gặp lỗi. Hãy thử lại.'),
        { status: res.status, code, fields, reason, detail },
      );
    }
    if (as === 'blob') return await res.blob();
    return res.status === 204 ? null : await res.json();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    if (timedOut) {
      throw new ApiError(method === 'GET'
        ? t('Ứng dụng phản hồi quá lâu. Hãy thử lại.')
        : t('Ứng dụng phản hồi quá lâu nên chưa chắc thay đổi đã được lưu. Kiểm tra lại dữ liệu trước khi thử lần nữa.'));
    }
    if (e instanceof SyntaxError) throw new ApiError(t('Ứng dụng trả về dữ liệu không đọc được.'), { code: 'INTERNAL' });
    throw new ApiError(t('Không kết nối được với máy chủ. Kiểm tra cửa sổ đang chạy Sổ Chi Tiêu còn mở không, rồi thử lại.'));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', relay);
  }
}

function qs(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v !== null && v !== undefined) p.set(k, v);
  const text = p.toString();
  return text ? '?' + text : '';
}

const LONG = 120000;
export const httpApi = {
  mode: 'server',
  wallets: (signal) => request('GET', '/wallets', { signal }),
  createWallet: (body) => request('POST', '/wallets', { body }),
  updateWallet: (id, body) => request('PUT', `/wallets/${id}`, { body }),
  orderWallets: (ids) => request('PUT', '/wallets/order', { body: { ids } }),
  deleteWallet: (id) => request('DELETE', `/wallets/${id}`),

  categories: (signal) => request('GET', '/categories', { signal }),
  createCategory: (body) => request('POST', '/categories', { body }),
  updateCategory: (id, body) => request('PUT', `/categories/${id}`, { body }),
  orderCategories: (type, ids) => request('PUT', '/categories/order', { body: { type, ids } }),
  mergeCategory: (id, into_id) => request('POST', `/categories/${id}/merge`, { body: { into_id }, timeout: LONG }),
  deleteCategory: (id) => request('DELETE', `/categories/${id}`),

  transactions: (filter = {}, signal) => request('GET', '/transactions' + qs(filter), { signal }),
  createTransaction: (body) => request('POST', '/transactions', { body }),
  updateTransaction: (id, body) => request('PUT', `/transactions/${id}`, { body }),
  deleteTransaction: (id) => request('DELETE', `/transactions/${id}`),
  bulkTransactions: (body) => request('POST', '/transactions/bulk', { body, timeout: LONG }),
  pendingTransactions: (signal) => request('GET', '/transactions/pending', { signal }),
  confirmTransaction: (id, body) => request('POST', `/transactions/${id}/confirm`, { body }),

  checkImport: (keys) => request('POST', '/transactions/import/check', { body: { keys }, timeout: LONG }),
  importTransactions: (items, { force } = {}) => request('POST', '/transactions/import', { body: { items, force }, timeout: LONG }),

  trash: (signal) => request('GET', '/trash', { signal }),
  restoreTransaction: (id) => request('POST', `/trash/${id}/restore`),
  purgeTransaction: (id) => request('DELETE', `/trash/${id}`),
  emptyTrash: () => request('DELETE', '/trash'),

  budgets: (month, signal) => request('GET', '/budgets' + qs({ month }), { signal }),
  setBudget: (id, body) => request('PUT', `/budgets/${id}`, { body }),
  deleteBudget: (id) => request('DELETE', `/budgets/${id}`),
  budgetTotal: (month, signal) => request('GET', '/budgets/total' + qs({ month }), { signal }),
  setBudgetTotal: (body) => request('PUT', '/budgets/total', { body }),
  deleteBudgetTotal: () => request('DELETE', '/budgets/total'),

  summary: (month, signal, wallet_id) => request('GET', '/reports/summary' + qs({ month, wallet_id }), { signal }),
  trend: (months, end, signal, wallet_id) => request('GET', '/reports/trend' + qs({ months, end, wallet_id }), { signal }),

  recurring: (signal) => request('GET', '/recurring', { signal }),
  createRecurring: (body) => request('POST', '/recurring', { body }),
  updateRecurring: (id, body) => request('PUT', `/recurring/${id}`, { body }),
  deleteRecurring: (id) => request('DELETE', `/recurring/${id}`),
  runRecurring: (today) => request('POST', '/recurring/run', { body: { today }, timeout: LONG }),
  upcoming: (from, to, signal) => request('GET', '/recurring/upcoming' + qs({ from, to }), { signal }),

  exportCsv: (from, to) => request('GET', '/export.csv' + qs({ from, to }), { as: 'blob', timeout: LONG }),
  importCsv: (csv) => request('POST', '/import', { body: { csv }, timeout: LONG }),
  backup: () => request('GET', '/backup', { as: 'blob', timeout: LONG }),
  restore: (jsonText) => request('POST', '/restore', { body: jsonText, timeout: LONG }),
};

export async function serverAlive(timeout = 2500) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch('api/health', { signal: ctl.signal, cache: 'no-store' });
    const body = res.ok ? await res.json() : null;
    return body?.ok === true && body.app === 'sochitieu';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
