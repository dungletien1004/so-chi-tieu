/** Lỗi chung cho cả hai adapter, cùng nội dung với `error` trong docs/API.md. */
export class ApiError extends Error {
  constructor(message, { status = 0, code = 'NETWORK', fields = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
