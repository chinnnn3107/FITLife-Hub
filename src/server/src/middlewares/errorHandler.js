'use strict';
const { AppError } = require('../shared/errors');
const { mapDbError } = require('../shared/dbErrors');
const env = require('../config/env');

function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `Không tìm thấy ${req.method} ${req.originalUrl}`));
}

// Express recognises an error handler by its 4 parameters.
function errorHandler(err, req, res, _next) {
  let e = err;
  if (!(e instanceof AppError)) {
    if (e && e.type === 'entity.parse.failed') e = new AppError(400, 'INVALID_JSON', 'JSON không hợp lệ');
    else if (e && e.type === 'entity.too.large') e = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Dữ liệu quá lớn');
    else e = mapDbError(e) || e;
  }

  const known = e instanceof AppError;
  const status = known ? e.status : 500;
  const log = req.log || console;
  if (status >= 500) log.error({ err }, 'Unhandled error');
  else log.warn({ code: e.code, status }, e.message);

  res.status(status).json({
    error: {
      code: known ? e.code : 'INTERNAL_ERROR',
      message: known ? e.message : 'Lỗi hệ thống, vui lòng thử lại sau',
      ...(known && e.fieldErrors ? { fieldErrors: e.fieldErrors } : {}),
      requestId: req.id,
      ...(!env.isProd && !known ? { debug: String(err && err.stack) } : {}),
    },
  });
}

module.exports = { notFoundHandler, errorHandler };
