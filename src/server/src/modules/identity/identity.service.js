"use strict";
const repo = require("./identity.repository");
const unitOfWork = require("../../db/unitOfWork");
const passwordHasher = require("./passwordHasher");
const tokenService = require("./tokenService");
const mailService = require("./mailService");
const freedSlots = require("../booking/freedSlots");
const env = require("../../config/env");
const { AppError, msg, notFound, conflict } = require("../../shared/errors");
const { Role, AccountStatus } = require("../../shared/enums");

const invalidCredentials = () =>
  new AppError(
    401,
    "INVALID_CREDENTIALS",
    msg("Email hoặc mật khẩu không đúng.", "Wrong email or password."),
  );

const accountDisabled = () =>
  new AppError(
    403,
    "ACCOUNT_DISABLED",
    msg("Tài khoản đã bị khóa.", "The account is disabled."),
  );

/** Turns a database row into the user summary of the API (API Contract, Table 13). */
function toUser(row) {
  const role = Role.toApi(row.Role);

  // The person who owns the account: a member or an employee.
  let personId = null;
  if (row.MemberID) personId = row.MemberID;
  else if (row.EmployeeID) personId = row.EmployeeID;

  // The Admin works across all branches and members have no branch (API Contract, Table 9).
  let branchId = null;
  let branchName = null;
  if (role !== "ADMIN" && role !== "MEMBER") {
    branchId = row.BranchID || null;
    branchName = row.BranchName || null;
  }

  return {
    accountId: row.AccountID,
    role: role,
    personId: personId,
    fullName: row.FullName,
    branchId: branchId,
    branchName: branchName,
  };
}

/**
 * UC 2.2 Log in. The password is checked first, so the answer for a Disabled account
 * is only given to someone who knows the password.
 */
async function login({ email, password }) {
  const row = await repo.findAccountByEmail(email);

  // Always run bcrypt, even for an unknown email, so both cases take the same time.
  const storedHash = row ? row.PasswordHash : null;
  const passwordOk = await passwordHasher.verify(password, storedHash);
  if (!row || !passwordOk) throw invalidCredentials();

  // ACC-02: every account belongs to one member or one employee. An orphan account cannot log in.
  if (!row.MemberID && !row.EmployeeID) throw invalidCredentials();

  // Only Active accounts, and for staff only Working employees, can log in (ACC-01, UC 2.2).
  if (!isUsable(row)) throw accountDisabled();

  const user = toUser(row);
  const { accessToken, expiresIn } = tokenService.signAccessToken({
    ...user,
    passwordHash: row.PasswordHash,
  });
  return { accessToken, tokenType: "Bearer", expiresIn, user };
}

const resetLinkInvalid = () =>
  new AppError(
    401,
    "TOKEN_EXPIRED",
    msg(
      "Liên kết đặt lại mật khẩu đã hết hạn hoặc đã được dùng.",
      "The reset link has expired or was already used.",
    ),
  );

/**
 * UC 2.4 Change password. Checks the current password, stores the new hash and returns a new token
 * for this device. The old tokens (other devices) stop working because pwdFp changes.
 */
async function changePassword(user, { currentPassword, newPassword }) {
  const row = await repo.findAccountById(user.accountId);
  const storedHash = row ? row.PasswordHash : null;
  const currentPasswordOk = await passwordHasher.verify(
    currentPassword,
    storedHash,
  );
  if (!currentPasswordOk) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      msg("Mật khẩu hiện tại không đúng.", "The current password is wrong."),
      [
        {
          field: "currentPassword",
          code: "INVALID_VALUE",
          message: msg("Mật khẩu hiện tại không đúng.", "The current password is wrong."),
        },
      ],
    );
  }
  const newHash = await passwordHasher.hash(newPassword);
  // Fails only if the password was changed in the meantime on another device: this session has ended.
  if (
    !(await repo.updatePasswordHash(row.AccountID, row.PasswordHash, newHash))
  ) {
    throw new AppError(
      401,
      "SESSION_REVOKED",
      msg(
        "Phiên đăng nhập không còn hiệu lực.",
        "The session is no longer valid.",
      ),
    );
  }

  const { accessToken, expiresIn } = tokenService.signAccessToken({
    ...user,
    passwordHash: newHash,
  });
  return { accessToken, tokenType: "Bearer", expiresIn };
}

/**
 * UC 2.3 step 3. Always ends the same way for every email (the controller answers 202 with one message).
 * Only for an active account a reset token is signed and the link is sent.
 */
async function requestPasswordReset({ email }, lang, log) {
  // Alternative flow 4: the mail server is checked before the email is looked up, so the answer
  // "try again later" is also the same for every email.
  if (!(await mailService.isAvailable())) {
    throw new AppError(
      503,
      "SERVICE_UNAVAILABLE",
      msg(
        "Không gửi được email lúc này, vui lòng thử lại sau.",
        "The email cannot be sent now, try again later.",
      ),
    );
  }

  const row = await repo.findAccountByEmail(email);
  if (!isUsable(row)) return; // alternative flow 1: unknown or inactive email, nothing is sent

  const token = tokenService.signResetToken({
    accountId: row.AccountID,
    passwordHash: row.PasswordHash,
  });
  // The token is in the fragment (#), which the browser never sends to a server or writes to a log.
  const link = `${env.clientUrl}/pages/public/reset-password.html#token=${encodeURIComponent(token)}`;

  // Not awaited: the answer must not take longer for a registered email than for an unknown one.
  mailService
    .sendPasswordReset({ to: row.Email, fullName: row.FullName, link, lang })
    .catch((err) =>
      log.error(
        { err, accountId: row.AccountID },
        "Password reset email failed",
      ),
    );
}

/** UC 2.3 step 5. The link works once: after the change the fingerprint no longer matches. */
async function resetPassword({ resetToken, newPassword }) {
  const claims = tokenService.verifyResetToken(resetToken);
  if (!claims) throw resetLinkInvalid();

  const row = await repo.findAccountById(claims.accountId);
  if (!isUsable(row)) throw resetLinkInvalid();
  if (claims.pwdFp !== tokenService.passwordFingerprint(row.PasswordHash))
    throw resetLinkInvalid();

  const newHash = await passwordHasher.hash(newPassword);
  if (
    !(await repo.updatePasswordHash(row.AccountID, row.PasswordHash, newHash))
  )
    throw resetLinkInvalid();
}

/**
 * UC 2.5 alt. flow 4, UC 2.25 alt. flow 4: the Admin locks (DISABLED) or unlocks (ACTIVE) an account.
 * Nothing else is needed to end the sessions of a locked account: authenticate reads the account
 * on every request and answers 401 SESSION_REVOKED once it is Disabled.
 * Locking a member also cancels their PT appointments that have not started (the sessions are returned);
 * the purchased packages themselves are not changed. Unlocking does not bring the appointments back.
 * `admin` is the user of the request (req.user).
 */
async function setAccountStatus(accountId, status, admin) {
  // An Admin cannot lock their own account: nobody could unlock it without editing the database.
  // The caller is always an active Admin, so this rule also keeps at least one active Admin.
  // shortcut: two Admins who lock each other at the very same moment could both succeed;
  // add a check in the SQL update if this ever happens.
  if (status === "DISABLED" && accountId === admin.accountId) {
    throw conflict(
      "CANNOT_DISABLE_OWN_ACCOUNT",
      msg(
        "Bạn không thể tự khóa tài khoản của mình.",
        "You cannot lock your own account.",
      ),
    );
  }

  const row = await repo.findAccountById(accountId);
  if (!row) throw notFound("account");

  // EMP-04: the account of an employee who has left can never be unlocked.
  if (status === "ACTIVE" && row.EmployeeID && row.EmployeeStatus === "Left") {
    throw conflict(
      "ACCOUNT_PERMANENTLY_DISABLED",
      msg(
        "Nhân viên đã nghỉ việc, không thể mở khóa tài khoản.",
        "The employee has left, the account cannot be unlocked.",
      ),
    );
  }

  // A locked member cannot log in to cancel, so their upcoming PT appointments are cancelled first
  // and the sessions go back to the packages. Both changes are in one transaction.
  if (status === "DISABLED" && row.MemberID) {
    const freed = await unitOfWork.withTransaction(async function (tx) {
      const slots = await repo.cancelUpcomingAppointmentsOfMember(tx, row.MemberID);
      await repo.updateAccountStatus(accountId, AccountStatus.toDb(status), tx);
      return slots;
    });
    // Queued only after the commit: the freed slots go to the members who requested them (UC 2.48).
    freed.forEach(freedSlots.queueFreedSlot);
    return { accountId: accountId, status: status, cancelledAppointments: freed.length };
  }

  await repo.updateAccountStatus(accountId, AccountStatus.toDb(status));
  return { accountId: accountId, status: status };
}

/** true when the account may still use the API: Active and, for staff, Working (UC 2.2, alt. flow 4). */
function isUsable(row) {
  if (!row || (!row.MemberID && !row.EmployeeID)) return false;
  if (row.AccountStatus !== "Active") return false;
  if (row.EmployeeID && row.EmployeeStatus !== "Working") return false;
  return true;
}

module.exports = {
  login,
  changePassword,
  requestPasswordReset,
  resetPassword,
  setAccountStatus,
  toUser,
  isUsable,
};
