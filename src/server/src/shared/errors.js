"use strict";
// Errors that are safe to show to the client (API Contract, "Error Handling").
// Throw one of them anywhere; middleware/errorHandler.js turns it into { error: { code, message, ... } }.

// status: HTTP status, code: error code of the API Contract,
// message: a text, or { vi, en } (the error handler picks the language of the request),
// details: optional list, for field errors [{ field, code, message }].
class AppError extends Error {
  constructor(status, code, message, details) {
    let i18n;

    if (typeof message === "string") i18n = { vi: message, en: message };
    else i18n = message;

    super(i18n.en);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.i18n = i18n;
    this.details = details;
  }
}

// A message in both languages.
function msg(vi, en) {
  return { vi: vi, en: en };
}

// 400: the request cannot be read.
function badRequest(message) {
  if (!message)
    message = msg("Yêu cầu không đọc được.", "The request cannot be read.");
  return new AppError(400, "BAD_REQUEST", message);
}

// 422: some fields are wrong. details: [{ field, code, message }]
function validation(details) {
  return new AppError(
    422,
    "VALIDATION_ERROR",
    msg("Một số trường không hợp lệ.", "Some fields are not valid."),
    details,
  );
}

// 401: no valid token.
function unauthenticated(message) {
  if (!message)
    message = msg("Chưa đăng nhập hoặc token không hợp lệ.", "No valid token.");
  return new AppError(401, "UNAUTHENTICATED", message);
}

// 403: the role may not do this.
function forbidden(message) {
  if (!message)
    message = msg(
      "Bạn không có quyền thực hiện thao tác này.",
      "You are not allowed to do this.",
    );
  return new AppError(403, "FORBIDDEN", message);
}

// 404: the resource does not exist. resource names its type, for example 'member'.
function notFound(resource, message) {
  if (!message)
    message = msg("Không tìm thấy dữ liệu.", "The resource does not exist.");
  let details;
  if (resource) {
    details = [{ resource: resource }];
  }
  return new AppError(404, "NOT_FOUND", message, details);
}

// 403: a Receptionist or Branch Manager asked for the data of another branch (API Contract, Section 3.2).
function branchScopeViolation() {
  return new AppError(
    403,
    "BRANCH_SCOPE_VIOLATION",
    msg("Dữ liệu thuộc chi nhánh khác.", "The data belongs to another branch."),
  );
}

// 409: a business rule or the current state rejects the request. Use the code of the API Contract,
// for example conflict('PT_SLOT_TAKEN', msg('...', '...')).
function conflict(code, message) {
  return new AppError(409, code, message);
}

module.exports = {
  AppError,
  msg,
  badRequest,
  validation,
  unauthenticated,
  forbidden,
  branchScopeViolation,
  notFound,
  conflict,
};
