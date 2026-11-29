'use strict';
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const repo = require('../modules/identity/identity.repository');
const identityService = require('../modules/identity/identity.service');
const { passwordFingerprint } = require('../modules/identity/tokenService');
const { AppError, msg, unauthenticated, forbidden, branchScopeViolation } = require('../shared/errors');

/** API role values (API Contract, Table 9), the same strings as the JWT `role` claim. */
const ROLES = Object.freeze({
  MEMBER: 'MEMBER',
  RECEPTIONIST: 'RECEPTIONIST',
  PT: 'PT',
  INSTRUCTOR: 'INSTRUCTOR',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  ADMIN: 'ADMIN',
});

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
 * only call requireRole / requireAuth, get req.user from the Bearer token.
 * No Authorization header: the request goes on without req.user (public routes, login, and the
 * DEV_AUTH header in development); requireRole then answers 401. A bad or revoked token is 401.
 */
function attachUser(req, res, next) {
  if (!req.headers.authorization) return next();
  return authenticate(req, res, next);
}

/**
 * RbacMiddleware.requireRole (SAD 4.8): only the listed roles may call the endpoint.
 * Roles use the API values of ROLES above (MEMBER, RECEPTIONIST, PT, INSTRUCTOR, BRANCH_MANAGER, ADMIN).
 * The Admin may do everything a Branch Manager does (API Contract 3.2): when BRANCH_MANAGER is listed,
 * ADMIN is let in too, even if a route forgets to write it.
 *   router.get('/employees', authenticate, requireRole('BRANCH_MANAGER'), controller.list); // BM and Admin
 */
function requireRole(...roles) {
  if (roles.includes(ROLES.BRANCH_MANAGER)) {
    roles.push(ROLES.ADMIN);
  }
  return (req, _res, next) => {
    if (!req.user) return next(unauthenticated());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}

/** Any logged-in user. */
function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthenticated());
  next();
}

/**
 * Branch scope (API Contract 3.2): the branch a caller may read or write. Call it in a service.
 *  - RECEPTIONIST / BRANCH_MANAGER: always their own branch; asking for another one is 403 BRANCH_SCOPE_VIOLATION.
 *  - ADMIN (and other roles allowed by the route): the requested branch, or undefined = all branches.
 */
function resolveBranchScope(user, requestedBranchId) {
  if (user && (user.role === ROLES.RECEPTIONIST || user.role === ROLES.BRANCH_MANAGER)) {
    if (!user.branchId) throw forbidden(msg('Bạn chưa được phân công chi nhánh.', 'You have no branch assignment.'));
    if (requestedBranchId != null && Number(requestedBranchId) !== Number(user.branchId)) throw branchScopeViolation();
    return Number(user.branchId);
  }
  return requestedBranchId == null ? undefined : Number(requestedBranchId);
}

// `authorize` is the name used by the S3-16 booking routes; same as requireRole.
module.exports = {
  ROLES,
  authenticate,
  attachUser,
  requireAuth,
  requireRole,
  authorize: requireRole,
  optionalAuthenticate: attachUser,
  resolveBranchScope,
};
