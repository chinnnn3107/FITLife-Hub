'use strict';
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const repo = require('../modules/identity/identity.repository');
const identityService = require('../modules/identity/identity.service');
const { passwordFingerprint } = require('../modules/identity/tokenService');
const { AppError, msg, unauthenticated, forbidden } = require('../shared/errors');

const tokenExpired = () =>
  new AppError(401, 'TOKEN_EXPIRED', msg('Phiên đăng nhập đã hết hạn.', 'The session has expired.'));
const sessionRevoked = () =>
  new AppError(401, 'SESSION_REVOKED', msg('Phiên đăng nhập không còn hiệu lực.', 'The session is no longer valid.'));

/**
 * AuthMiddleware (SAD 4.8, API Contract 3.1).
 * 1. Reads "Authorization: Bearer <token>" and checks the signature and the expiry.
 * 2. Reads the account again from the database and rejects the token (401 SESSION_REVOKED) when
 *    the account is no longer Active, the employee no longer Working, the password changed (pwdFp)
 *    or the role changed. A locked or terminated user is therefore stopped at the next request.
 * 3. Sets req.user = { accountId, role, personId, fullName, branchId, branchName } from the
 *    database, so the branch is always the current one (for example right after a transfer).
 */
async function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(unauthenticated());

  let claims;
  try {
    claims = jwt.verify(token, env.jwt.secret, { algorithms: ['HS256'] });
  } catch (err) {
    return next(err.name === 'TokenExpiredError' ? tokenExpired() : unauthenticated());
  }

  const accountId = Number(claims.sub);
  if (!Number.isInteger(accountId) || accountId <= 0) return next(unauthenticated());

  const row = await repo.findAccountById(accountId);
  if (!identityService.isUsable(row)) return next(sessionRevoked());
  if (claims.pwdFp !== passwordFingerprint(row.PasswordHash)) return next(sessionRevoked());

  const user = identityService.toUser(row);
  if (claims.role !== user.role) return next(sessionRevoked());

  req.user = user;
  next();
}

/**
 * Mounted once in app.js for every /api/v1 route, so that the feature modules (S3-18 and later), which
 * only call requireRole / requireAuth of middleware/rbac.js, get req.user from the Bearer token.
 * No Authorization header: the request goes on without req.user (public routes, login, and the
 * DEV_AUTH header in development); requireRole then answers 401. A bad or revoked token is 401.
 */
function attachUser(req, res, next) {
  if (!req.headers.authorization) return next();
  return authenticate(req, res, next);
}

/**
 * RbacMiddleware.requireRole (SAD 4.8): only the listed roles may call the endpoint.
 * Roles use the API values: MEMBER, RECEPTIONIST, PT, BRANCH_MANAGER, ADMIN.
 *   router.get('/employees', authenticate, requireRole('BRANCH_MANAGER', 'ADMIN'), controller.list);
 */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthenticated());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}

/**
 * Branch scope (API Contract 3.2): a Receptionist or Branch Manager works only on their own branch.
 * The Admin has no branch limit. Call it in a service when a request names a branch.
 */
function assertBranchScope(user, branchId) {
  if (user.role === 'ADMIN') return;
  if (branchId == null || Number(branchId) !== user.branchId) {
    throw new AppError(
      403,
      'BRANCH_SCOPE_VIOLATION',
      msg('Dữ liệu thuộc chi nhánh khác.', 'The data belongs to another branch.'),
    );
  }
}

// `authorize` is the name used by the S3-16 booking routes; same as requireRole.
module.exports = { authenticate, attachUser, requireRole, authorize: requireRole, optionalAuthenticate: attachUser, assertBranchScope };
