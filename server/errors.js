export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    if (code === 'VALIDATION') this.fields = fields ?? {};
  }

  toJSON() {
    const error = { code: this.code, message: this.message };
    if (this.fields) error.fields = this.fields;
    return { error };
  }
}

export const invalid = (fields, message = 'Dữ liệu không hợp lệ.') => new ApiError(400, 'VALIDATION', message, fields);
export const notFound = (message = 'Không tìm thấy.') => new ApiError(404, 'NOT_FOUND', message);
export const conflict = (message) => new ApiError(409, 'CONFLICT', message);
