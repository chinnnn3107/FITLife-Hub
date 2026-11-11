'use strict';
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { AppError } = require('../shared/errors');

const corsMiddleware = cors({
  origin(origin, cb) {
    // No Origin header = non-browser client (curl, server-to-server): allow.
    if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
    cb(new AppError(403, 'CORS_FORBIDDEN', 'Origin không được phép'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Language', 'X-Request-Id'],
  exposedHeaders: ['X-Request-Id'],
  maxAge: 600,
});

const helmetMiddleware = helmet(); // pure JSON API: the default headers are enough

/** General limiter for the whole API. Stricter limiters (login) are added in the auth task. */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Quá nhiều yêu cầu, vui lòng thử lại sau')),
});

module.exports = { corsMiddleware, helmetMiddleware, apiLimiter };
