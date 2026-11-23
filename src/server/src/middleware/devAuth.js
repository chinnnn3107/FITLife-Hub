"use strict";
const { z } = require("zod");
const { badRequest, msg } = require("../shared/errors");

/**
 * DEVELOPMENT ONLY - temporary stand-in for the JWT AuthMiddleware of S3-15 (Identity & Access).
 * Mounted by app.js only when DEV_AUTH=true and NODE_ENV is not production (config/env.js refuses
 * DEV_AUTH=true in production). It reads the caller from one header:
 *
 *   X-Dev-User: {"accountId":2,"role":"RECEPTIONIST","personId":2,"branchId":1}
 *
 * and sets req.user with the same shape as the JWT claims (API Contract, Table 9), so the feature
 * modules and middleware/auth.js (requireRole) do not change when the real AuthMiddleware replaces this file.
 * A real Bearer token is left alone: the real AuthMiddleware will handle it.
 */
const devUser = z.object({
  accountId: z.coerce.number().int().positive().optional(),
  role: z.enum(["MEMBER", "RECEPTIONIST", "PT", "INSTRUCTOR", "BRANCH_MANAGER", "ADMIN"]),
  personId: z.coerce.number().int().positive().nullable().optional(),
  branchId: z.coerce.number().int().positive().nullable().optional(),
});

function devAuth(req, res, next) {
  const raw = req.headers["x-dev-user"];
  if (!raw || req.user) return next();

  let parsed;
  try {
    parsed = devUser.safeParse(JSON.parse(raw));
  } catch (_err) {
    parsed = { success: false };
  }
  if (!parsed.success) {
    return next(
      badRequest(
        msg(
          "Header X-Dev-User không hợp lệ.",
          "The X-Dev-User header is not valid.",
        ),
      ),
    );
  }
  const devData = parsed.data;
  req.user = {
    accountId: devData.accountId || null,
    role: devData.role,
    personId: devData.personId || null,
    branchId: devData.branchId || null,
    dev: true,
  };
  next();
}

module.exports = devAuth;
