'use strict';
const { AppError, msg } = require('../shared/errors');
const { mapDbError } = require('../shared/dbErrors');

function notFoundHandler(req, _res, next) {
  next(
    new AppError(404, 'NOT_FOUND', msg(`Không tìm thấy ${req.method} ${req.originalUrl}.`, `No route ${req.method} ${req.originalUrl}.`), [
      { resource: 'route' },
    ]),
  );
}

// A detail message is a text or, like the main message, { vi, en }: keep the language of the request.
function detailsIn(details, lang) {
  const result = [];
  for (const detail of details) {
    if (detail.message && typeof detail.message === 'object') {
      result.push({ ...detail, message: detail.message[lang] });
    } else {
      result.push(detail);
    }
  }
  return result;
}

// Express recognises an error handler by its 4 parameters.
function errorHandler(err, req, res, _next) {
  let e = err;
  if (!(e instanceof AppError)) {
    if (e && e.type === 'entity.parse.failed') {
      e = new AppError(400, 'BAD_REQUEST', msg('JSON không hợp lệ.', 'The JSON body cannot be read.'));
    } else if (e && e.type === 'entity.too.large') {
      e = new AppError(400, 'BAD_REQUEST', msg('Nội dung yêu cầu quá lớn.', 'The request body is too large.'));
    } else {
      e = mapDbError(e) || e;
    }
  }

  const known = e instanceof AppError;
  const status = known ? e.status : 500;
  const log = req.log || console;
  // The original error (SQL text, stack) is only logged, never sent to the client.
  if (status >= 500 || !known || err !== e) log.error({ err }, 'Request failed');
  else log.warn({ code: e.code, status }, e.message);

  // API Contract, Table 6: Retry-After on 429 (set by the rate limiter) and 503.
  if (status === 503 && !res.get('Retry-After')) res.set('Retry-After', '5');

  const lang = req.lang || 'vi';
  const i18n = known ? e.i18n : msg('Lỗi hệ thống, vui lòng thử lại sau.', 'Unexpected error.');
  res.status(status).json({
    error: {
      code: known ? e.code : 'INTERNAL_ERROR',
      message: i18n[lang],
      ...(known && e.details ? { details: detailsIn(e.details, lang) } : {}),
      requestId: req.id,
    },
  });
}

module.exports = { notFoundHandler, errorHandler };
