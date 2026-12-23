export class ApiError extends Error {
  /** `reason`, `detail`: lý do cho máy đọc, xem "Lý do lỗi" trong docs/API.md. */
  constructor(status, code, message, { fields, reason, detail } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    if (code === 'VALIDATION') this.fields = fields ?? {};
    if (reason) this.reason = reason;
    if (detail) this.detail = detail;
  }

  toJSON() {
    const error = { code: this.code, message: this.message };
    for (const key of ['fields', 'reason', 'detail']) if (this[key]) error[key] = this[key];
    return { error };
  }
}

export const invalid = (fields, message = 'Dữ liệu không hợp lệ.', reason, detail) => new ApiError(400, 'VALIDATION', message, { fields, reason, detail });
/** Lỗi ở đúng một trường, có lý do riêng. */
export const invalidField = (name, message, reason) => invalid({ [name]: message }, undefined, reason);
export const notFound = (message = 'Không tìm thấy.') => new ApiError(404, 'NOT_FOUND', message);
export const conflict = (message, reason, detail) => new ApiError(409, 'CONFLICT', message, { reason, detail });
