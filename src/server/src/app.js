"use strict";
const express = require("express");
const pinoHttp = require("pino-http");
const logger = require("./shared/logger");
const requestId = require("./middleware/requestId");
const language = require("./middleware/language");
const {
  corsMiddleware,
  helmetMiddleware,
  apiLimiter,
} = require("./middleware/security");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");
const env = require("./config/env");
const routes = require("./routes");
const path = require("node:path");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1); // behind Render's proxy: correct client IP for rate limiting

app.use(requestId);
app.use(language);
app.use(
  pinoHttp({
    logger,
    genReqId: (req) => req.id,
    autoLogging: { ignore: (req) => req.url === "/health" },
  }),
);
app.use(helmetMiddleware);
app.use(corsMiddleware);
app.use(express.json({ limit: "1mb" }));

// Public health check used by Render (API Contract, Table 1): GET /health
app.use("/health", require("./modules/health/health.routes"));

// req.user from the Bearer token (S3-15). Feature modules then use requireRole of middleware/auth.js.
app.use("/api/v1", require("./middleware/auth").attachUser);

// DEV ONLY: req.user from the X-Dev-User header when no Bearer token is sent (local testing).
if (env.devAuth) app.use("/api/v1", require("./middleware/devAuth"));
app.use("/api/v1", apiLimiter, routes);

// The web client is served by the API in every environment: same origin, so no CORS or API URL setup.
app.use(express.static(path.resolve(__dirname, "../../client")));

// Never serve an ephemeral default upload directory in production.
if (!env.isProd || process.env.IMAGE_UPLOAD_DIR) {
  const { uploadDir } = require("./modules/catalog/images");
  // Uploaded images may be shown by a frontend on another origin.
  function allowCrossOriginImages(req, res, next) {
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  }
  app.use(
    "/uploads",
    allowCrossOriginImages,
    express.static(uploadDir, { dotfiles: "deny" }),
  );
}

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
