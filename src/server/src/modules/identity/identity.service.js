'use strict';
const repo = require('./identity.repository');
const passwordHasher = require('./passwordHasher');
const tokenService = require('./tokenService');
const { AppError, msg } = require('../../shared/errors');
const { Role } = require('../../shared/enums');

const invalidCredentials = () =>
  new AppError(401, 'INVALID_CREDENTIALS', msg('Email hoặc mật khẩu không đúng.', 'Wrong email or password.'));

const accountDisabled = () =>
  new AppError(403, 'ACCOUNT_DISABLED', msg('Tài khoản đã bị khóa.', 'The account is disabled.'));

/** Turns a database row into the user summary of the API (API Contract, Table 13). */
function toUser(row) {
  const role = Role.toApi(row.Role);
  return {
    accountId: row.AccountID,
    role,
    personId: row.MemberID ?? row.EmployeeID ?? null,
    fullName: row.FullName,
    // The Admin works across all branches and members have no branch (API Contract, Table 9).
    branchId: role === 'ADMIN' || role === 'MEMBER' ? null : row.BranchID ?? null,
    branchName: role === 'ADMIN' || role === 'MEMBER' ? null : row.BranchName ?? null,
  };
}

/**
 * UC 2.2 Log in. The password is checked first, so the answer for a Disabled account
 * is only given to someone who knows the password.
 */
async function login({ email, password }) {
  const row = await repo.findAccountByEmail(email);

  // Always run bcrypt, even for an unknown email, so both cases take the same time.
  const passwordOk = await passwordHasher.verify(password, row?.PasswordHash);
  if (!row || !passwordOk) throw invalidCredentials();

  // ACC-02: every account belongs to one member or one employee. An orphan account cannot log in.
  if (!row.MemberID && !row.EmployeeID) throw invalidCredentials();

  // Only Active accounts, and for staff only Working employees, can log in (ACC-01, UC 2.2).
  if (!isUsable(row)) throw accountDisabled();

  const user = toUser(row);
  const { accessToken, expiresIn } = tokenService.signAccessToken({ ...user, passwordHash: row.PasswordHash });
  return { accessToken, tokenType: 'Bearer', expiresIn, user };
}

/** true when the account may still use the API: Active and, for staff, Working (UC 2.2, alt. flow 4). */
function isUsable(row) {
  if (!row || (!row.MemberID && !row.EmployeeID)) return false;
  if (row.AccountStatus !== 'Active') return false;
  if (row.EmployeeID && row.EmployeeStatus !== 'Working') return false;
  return true;
}

module.exports = { login, toUser, isUsable };
