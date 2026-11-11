'use strict';
const express = require('express');
const pinoHttp = require('pino-http');
const logger = require('./shared/logger');
const requestId = require('./middlewares/requestId');
const { corsMiddleware, helmetMiddleware, apiLimiter } = require('./middlewares/security');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');
const routes = require('./routes');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // behind Render's proxy: correct client IP for rate limiting

app.use(requestId);
app.use(
  pinoHttp({
    logger,
    genReqId: (req) => req.id,
    autoLogging: { ignore: (req) => req.url === '/api/v1/health' },
  }),
);
app.use(helmetMiddleware);
app.use(corsMiddleware);
app.use(express.json({ limit: '1mb' }));
app.use('/api/v1', apiLimiter, routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
