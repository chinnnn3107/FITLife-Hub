'use strict';
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { AppError, msg } = require('../shared/errors');

const corsMiddleware = cors({
  origin(origin, cb) {
    // No Origin header = non-browser client (curl, server-to-server): allow.
    if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
    cb(new AppError(403, 'FORBIDDEN', msg('Origin không được phép.', 'Origin not allowed.')));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'Accept-Language',
    'Idempotency-Key',
    'X-Request-Id',
    ...(env.devAuth ? ['X-Dev-User'] : []), // DEV ONLY, see middleware/devAuth.js
  ],
  exposedHeaders: ['X-Request-Id', 'Location', 'Retry-After'],
  maxAge: 600,
});

const helmetMiddleware = helmet(); // pure JSON API: the default headers are enough

/** General limiter for the API (sends Retry-After). A stricter login limiter is added in the identity module. */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(new AppError(429, 'RATE_LIMITED', msg('Quá nhiều yêu cầu, vui lòng thử lại sau.', 'Too many requests, try again later.'))),
});

/** Login and password recovery: 10 requests per minute per IP address (API Contract, Section 2.9). */
const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(new AppError(429, 'RATE_LIMITED', msg('Thử quá nhiều lần, vui lòng đợi một phút.', 'Too many attempts, wait one minute.'))),
});

module.exports = { corsMiddleware, helmetMiddleware, apiLimiter, loginLimiter };
