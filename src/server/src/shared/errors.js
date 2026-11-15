'use strict';

/**
 * Error that is safe to show to the client (API Contract, "Error Handling").
 * `message` is a string or { vi, en }; the error handler picks the language of the request.
 * `details` is an optional array, for validation errors: [{ field, code, message }].
 */
class AppError extends Error {
  constructor(status, code, message, details) {
    super(typeof message === 'string' ? message : message.en);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.i18n = typeof message === 'string' ? { vi: message, en: message } : message;
    this.details = details;
  }
}

const msg = (vi, en) => ({ vi, en });

const badRequest = (m = msg('Yêu cầu không đọc được.', 'The request cannot be read.')) =>
  new AppError(400, 'BAD_REQUEST', m);
const validation = (details) =>
  new AppError(422, 'VALIDATION_ERROR', msg('Một số trường không hợp lệ.', 'Some fields are not valid.'), details);
const unauthenticated = (m = msg('Chưa đăng nhập hoặc token không hợp lệ.', 'No valid token.')) =>
  new AppError(401, 'UNAUTHENTICATED', m);
const forbidden = (m = msg('Bạn không có quyền thực hiện thao tác này.', 'You are not allowed to do this.')) =>
  new AppError(403, 'FORBIDDEN', m);
const notFound = (resource, m = msg('Không tìm thấy dữ liệu.', 'The resource does not exist.')) =>
  new AppError(404, 'NOT_FOUND', m, resource ? [{ resource }] : undefined);
/** REC / BM asked for data of another branch (API Contract, Section 3.2). */
const branchScopeViolation = () =>
  new AppError(403, 'BRANCH_SCOPE_VIOLATION', msg('Dữ liệu thuộc chi nhánh khác.', 'The data belongs to another branch.'));
/** Business rule or state conflict (409). Use a specific code from the API Contract, e.g. PT_SLOT_TAKEN. */
const conflict = (code, m) => new AppError(409, code, m);

module.exports = { AppError, msg, badRequest, validation, unauthenticated, forbidden, branchScopeViolation, notFound, conflict };
