'use strict';

/** Error that is safe to show to the client. Anything else becomes a generic 500. */
class AppError extends Error {
  constructor(status, code, message, fieldErrors) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

const badRequest = (msg = 'Yêu cầu không hợp lệ', fieldErrors) => new AppError(400, 'BAD_REQUEST', msg, fieldErrors);
const validation = (fieldErrors) => new AppError(422, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', fieldErrors);
const unauthorized = (msg = 'Chưa đăng nhập') => new AppError(401, 'UNAUTHORIZED', msg);
const forbidden = (msg = 'Không có quyền thực hiện') => new AppError(403, 'FORBIDDEN', msg);
const notFound = (msg = 'Không tìm thấy dữ liệu') => new AppError(404, 'NOT_FOUND', msg);
const conflict = (msg = 'Dữ liệu xung đột', code = 'CONFLICT') => new AppError(409, code, msg);

module.exports = { AppError, badRequest, validation, unauthorized, forbidden, notFound, conflict };
