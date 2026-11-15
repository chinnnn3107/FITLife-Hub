'use strict';
const { AppError, msg, unauthenticated, forbidden } = require('../shared/errors');

/**
 * Role checks on `req.user` = { accountId, role, personId, branchId } (API Contract, Table 9).
 * req.user is set by the AuthMiddleware of the Identity & Access module (S3-15); until it is merged,
 * middleware/devAuth.js fills it in development (DEV_AUTH=true).
 *
 * The Admin inherits every Branch Manager use case without a branch limit (API Contract, Section 3.2),
 * so requireRole(BRANCH_MANAGER) also lets ADMIN through.
 */
const ROLES = Object.freeze({
  MEMBER: 'MEMBER',
  RECEPTIONIST: 'RECEPTIONIST',
  PT: 'PT',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  ADMIN: 'ADMIN',
});

/** API role value -> value stored in ACCOUNT.Role / EMPLOYEE.Role (API Contract, Table 7). */
const DB_ROLE = Object.freeze({
  MEMBER: 'Member',
  RECEPTIONIST: 'Receptionist',
  PT: 'PT',
  BRANCH_MANAGER: 'BranchManager',
  ADMIN: 'Admin',
});

/** Any logged-in user. */
function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthenticated());
  next();
}

/** Only the listed roles (plus ADMIN when BRANCH_MANAGER is listed). */
function requireRole(...roles) {
  const allowed = new Set(roles);
  if (allowed.has(ROLES.BRANCH_MANAGER)) allowed.add(ROLES.ADMIN);
  return (req, _res, next) => {
    if (!req.user) return next(unauthenticated());
    if (!allowed.has(req.user.role)) return next(forbidden());
    next();
  };
}

const branchScopeViolation = () =>
  new AppError(
    403,
    'BRANCH_SCOPE_VIOLATION',
    msg('Dữ liệu thuộc chi nhánh khác chi nhánh của bạn.', 'The data belongs to another branch.'),
  );

/** Roles limited to the branch in their token (API Contract, Section 3.2, "Branch scope"). */
const isBranchScoped = (user) => user && (user.role === ROLES.RECEPTIONIST || user.role === ROLES.BRANCH_MANAGER);

/**
 * The branch a caller may read or write.
 *  - RECEPTIONIST / BRANCH_MANAGER: always their own branch; asking for another one is 403 BRANCH_SCOPE_VIOLATION.
 *  - ADMIN (and other roles allowed by the route): the requested branch, or undefined = all branches.
 */
function resolveBranchScope(user, requestedBranchId) {
  if (isBranchScoped(user)) {
    if (!user.branchId) throw forbidden(msg('Bạn chưa được phân công chi nhánh.', 'You have no branch assignment.'));
    if (requestedBranchId != null && Number(requestedBranchId) !== Number(user.branchId)) throw branchScopeViolation();
    return Number(user.branchId);
  }
  return requestedBranchId == null ? undefined : Number(requestedBranchId);
}

module.exports = { ROLES, DB_ROLE, requireAuth, requireRole, resolveBranchScope, branchScopeViolation, isBranchScoped };
