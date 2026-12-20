"use strict";
const {
  assert,
  fakeTransaction,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require("../../helpers");
const { describe, it, afterEach } = require("node:test");

// The repository destructures query from db/unitOfWork when it loads: replace it first so that
// no test can ever reach a real database, even if a repository fake is missing.
const unitOfWork = require("../../../src/db/unitOfWork");
unitOfWork.query = async () => {
  throw new Error("No database in unit tests");
};

const repo = require("../../../src/modules/identity/identity.repository");
const passwordHasher = require("../../../src/modules/identity/passwordHasher");
const tokenService = require("../../../src/modules/identity/tokenService");
const mailService = require("../../../src/modules/identity/mailService");
const freedSlots = require("../../../src/modules/booking/freedSlots");
const env = require("../../../src/config/env");
const service = require("../../../src/modules/identity/identity.service");

afterEach(() => restoreFakes());

// ---------- rows as the repository returns them ----------

function memberRow(overrides) {
  return {
    AccountID: 10,
    Email: "an@example.com",
    PasswordHash: "$hash-old",
    Role: "Member",
    AccountStatus: "Active",
    MemberID: 5,
    EmployeeID: null,
    EmployeeStatus: null,
    FullName: "Nguyen Van An",
    BranchID: null,
    BranchName: null,
    ...overrides,
  };
}

function receptionistRow(overrides) {
  return {
    AccountID: 20,
    Email: "binh@example.com",
    PasswordHash: "$hash-staff",
    Role: "Receptionist",
    AccountStatus: "Active",
    MemberID: null,
    EmployeeID: 7,
    EmployeeStatus: "Working",
    FullName: "Tran Thi Binh",
    BranchID: 2,
    BranchName: "District 1",
    ...overrides,
  };
}

function adminRow(overrides) {
  return {
    AccountID: 1,
    Email: "admin@example.com",
    PasswordHash: "$hash-admin",
    Role: "Admin",
    AccountStatus: "Active",
    MemberID: null,
    EmployeeID: 1,
    EmployeeStatus: "Working",
    FullName: "Le Van Admin",
    BranchID: 3,
    BranchName: "District 3",
    ...overrides,
  };
}

const adminUser = { accountId: 1, role: "ADMIN", personId: 1, branchId: null };

function fakeAccessToken() {
  useFakes(tokenService, {
    signAccessToken: () => ({ accessToken: "access-token", expiresIn: 3600 }),
  });
}

// ---------- toUser ----------

describe("toUser", () => {
  it("UC 2.2: toUser maps a member row and gives a member no branch", () => {
    const user = service.toUser(memberRow({ BranchID: 9, BranchName: "Ignored" }));
    assert.deepEqual(user, {
      accountId: 10,
      role: "MEMBER",
      personId: 5,
      fullName: "Nguyen Van An",
      branchId: null,
      branchName: null,
    });
  });

  it("UC 2.2: toUser keeps the branch of a staff member", () => {
    const user = service.toUser(receptionistRow());
    assert.deepEqual(user, {
      accountId: 20,
      role: "RECEPTIONIST",
      personId: 7,
      fullName: "Tran Thi Binh",
      branchId: 2,
      branchName: "District 1",
    });
  });

  it("UC 2.2: toUser gives the Admin no branch because the Admin works across all branches", () => {
    const user = service.toUser(adminRow());
    assert.equal(user.role, "ADMIN");
    assert.equal(user.personId, 1);
    assert.equal(user.branchId, null);
    assert.equal(user.branchName, null);
  });

  it("UC 2.2: toUser returns null branch fields for staff without a current assignment", () => {
    const user = service.toUser(
      receptionistRow({ Role: "PT", BranchID: undefined, BranchName: undefined }),
    );
    assert.equal(user.role, "PT");
    assert.equal(user.branchId, null);
    assert.equal(user.branchName, null);
  });

  it("UC 2.2: toUser maps BranchManager and Instructor roles to the API values", () => {
    assert.equal(service.toUser(receptionistRow({ Role: "BranchManager" })).role, "BRANCH_MANAGER");
    assert.equal(service.toUser(receptionistRow({ Role: "Instructor" })).role, "INSTRUCTOR");
  });

  it("UC 2.2: toUser returns a null personId for an account without an owner", () => {
    const user = service.toUser(receptionistRow({ EmployeeID: null }));
    assert.equal(user.personId, null);
  });
});

// ---------- isUsable ----------

describe("isUsable", () => {
  it("UC 2.2: isUsable is false for a missing row", () => {
    assert.equal(service.isUsable(null), false);
    assert.equal(service.isUsable(undefined), false);
  });

  it("UC 2.2: isUsable is false for an account without a member or an employee (ACC-02)", () => {
    assert.equal(service.isUsable(memberRow({ MemberID: null })), false);
  });

  it("UC 2.2: isUsable is false for a Disabled account", () => {
    assert.equal(service.isUsable(memberRow({ AccountStatus: "Disabled" })), false);
    assert.equal(service.isUsable(receptionistRow({ AccountStatus: "Disabled" })), false);
  });

  it("UC 2.2: isUsable is false for an employee who has left", () => {
    assert.equal(service.isUsable(receptionistRow({ EmployeeStatus: "Left" })), false);
  });

  it("UC 2.2: isUsable is true for an Active member", () => {
    assert.equal(service.isUsable(memberRow()), true);
  });

  it("UC 2.2: isUsable is true for an Active account of a Working employee", () => {
    assert.equal(service.isUsable(receptionistRow()), true);
  });
});

// ---------- login ----------

describe("login", () => {
  it("UC 2.2: login returns a Bearer token and the user summary", async () => {
    useFakes(repo, { findAccountByEmail: async () => memberRow() });
    useFakes(passwordHasher, { verify: async () => true });
    fakeAccessToken();

    const result = await service.login({ email: "an@example.com", password: "Secret123" });

    const expectedUser = {
      accountId: 10,
      role: "MEMBER",
      personId: 5,
      fullName: "Nguyen Van An",
      branchId: null,
      branchName: null,
    };
    assert.deepEqual(result, {
      accessToken: "access-token",
      tokenType: "Bearer",
      expiresIn: 3600,
      user: expectedUser,
    });
    assert.deepEqual(repo.findAccountByEmail.mock.calls[0].arguments, ["an@example.com"]);
    assert.deepEqual(passwordHasher.verify.mock.calls[0].arguments, ["Secret123", "$hash-old"]);
    assert.deepEqual(tokenService.signAccessToken.mock.calls[0].arguments[0], {
      ...expectedUser,
      passwordHash: "$hash-old",
    });
  });

  it("UC 2.2: login of a Working staff member puts the branch in the user", async () => {
    useFakes(repo, { findAccountByEmail: async () => receptionistRow() });
    useFakes(passwordHasher, { verify: async () => true });
    fakeAccessToken();

    const result = await service.login({ email: "binh@example.com", password: "Secret123" });
    assert.equal(result.user.role, "RECEPTIONIST");
    assert.equal(result.user.branchId, 2);
    assert.equal(result.user.branchName, "District 1");
  });

  it("UC 2.2: login rejects an unknown email with INVALID_CREDENTIALS and still runs bcrypt", async () => {
    useFakes(repo, { findAccountByEmail: async () => null });
    useFakes(passwordHasher, { verify: async () => false });
    fakeAccessToken();

    await rejectsWith(
      service.login({ email: "nobody@example.com", password: "x" }),
      401,
      "INVALID_CREDENTIALS",
    );
    // Same timing for an unknown email: verify is called with no stored hash.
    assert.equal(passwordHasher.verify.mock.callCount(), 1);
    assert.deepEqual(passwordHasher.verify.mock.calls[0].arguments, ["x", null]);
    assert.equal(tokenService.signAccessToken.mock.callCount(), 0);
  });

  it("UC 2.2: login rejects a wrong password with INVALID_CREDENTIALS", async () => {
    useFakes(repo, { findAccountByEmail: async () => memberRow() });
    useFakes(passwordHasher, { verify: async () => false });
    fakeAccessToken();

    await rejectsWith(
      service.login({ email: "an@example.com", password: "wrong" }),
      401,
      "INVALID_CREDENTIALS",
    );
    assert.equal(tokenService.signAccessToken.mock.callCount(), 0);
  });

  it("UC 2.2: login answers INVALID_CREDENTIALS, not ACCOUNT_DISABLED, for a Disabled account with a wrong password", async () => {
    useFakes(repo, { findAccountByEmail: async () => memberRow({ AccountStatus: "Disabled" }) });
    useFakes(passwordHasher, { verify: async () => false });

    await rejectsWith(
      service.login({ email: "an@example.com", password: "wrong" }),
      401,
      "INVALID_CREDENTIALS",
    );
  });

  it("UC 2.2: login rejects an orphan account with INVALID_CREDENTIALS (ACC-02)", async () => {
    useFakes(repo, {
      findAccountByEmail: async () => memberRow({ MemberID: null, EmployeeID: null }),
    });
    useFakes(passwordHasher, { verify: async () => true });
    fakeAccessToken();

    await rejectsWith(
      service.login({ email: "an@example.com", password: "Secret123" }),
      401,
      "INVALID_CREDENTIALS",
    );
    assert.equal(tokenService.signAccessToken.mock.callCount(), 0);
  });

  it("UC 2.2: login rejects a Disabled account with the right password with ACCOUNT_DISABLED", async () => {
    useFakes(repo, { findAccountByEmail: async () => memberRow({ AccountStatus: "Disabled" }) });
    useFakes(passwordHasher, { verify: async () => true });
    fakeAccessToken();

    await rejectsWith(
      service.login({ email: "an@example.com", password: "Secret123" }),
      403,
      "ACCOUNT_DISABLED",
    );
    assert.equal(tokenService.signAccessToken.mock.callCount(), 0);
  });

  it("UC 2.2: login rejects an employee who has left with ACCOUNT_DISABLED", async () => {
    useFakes(repo, { findAccountByEmail: async () => receptionistRow({ EmployeeStatus: "Left" }) });
    useFakes(passwordHasher, { verify: async () => true });
    fakeAccessToken();

    await rejectsWith(
      service.login({ email: "binh@example.com", password: "Secret123" }),
      403,
      "ACCOUNT_DISABLED",
    );
  });

  it("UC 2.2: login passes on a database error of the repository", async () => {
    useFakes(repo, {
      findAccountByEmail: async () => {
        throw dbError(1205);
      },
    });
    useFakes(passwordHasher, { verify: async () => true });

    await rejectsWith(
      service.login({ email: "an@example.com", password: "Secret123" }),
      503,
      "SERVICE_UNAVAILABLE",
    );
  });
});

// ---------- changePassword ----------

describe("changePassword", () => {
  const user = { accountId: 10, role: "MEMBER", personId: 5, branchId: null };

  it("UC 2.4: changePassword stores the new hash and returns a new token signed with it", async () => {
    useFakes(repo, {
      findAccountById: async () => memberRow(),
      updatePasswordHash: async () => true,
    });
    useFakes(passwordHasher, {
      verify: async () => true,
      hash: async () => "$hash-new",
    });
    fakeAccessToken();

    const result = await service.changePassword(user, {
      currentPassword: "Old12345",
      newPassword: "New12345",
    });

    assert.deepEqual(result, { accessToken: "access-token", tokenType: "Bearer", expiresIn: 3600 });
    assert.deepEqual(repo.findAccountById.mock.calls[0].arguments, [10]);
    assert.deepEqual(passwordHasher.verify.mock.calls[0].arguments, ["Old12345", "$hash-old"]);
    assert.deepEqual(passwordHasher.hash.mock.calls[0].arguments, ["New12345"]);
    // Conditional update: only if the hash is still the one that was checked.
    assert.deepEqual(repo.updatePasswordHash.mock.calls[0].arguments, [10, "$hash-old", "$hash-new"]);
    assert.deepEqual(tokenService.signAccessToken.mock.calls[0].arguments[0], {
      ...user,
      passwordHash: "$hash-new",
    });
  });

  it("UC 2.4: changePassword rejects a wrong current password with a field error on currentPassword", async () => {
    useFakes(repo, {
      findAccountById: async () => memberRow(),
      updatePasswordHash: async () => true,
    });
    useFakes(passwordHasher, {
      verify: async () => false,
      hash: async () => "$hash-new",
    });
    fakeAccessToken();

    const promise = service.changePassword(user, {
      currentPassword: "wrong",
      newPassword: "New12345",
    });
    await rejectsWith(promise, 401, "INVALID_CREDENTIALS");
    await assert.rejects(promise, (err) => {
      assert.equal(err.details.length, 1);
      assert.equal(err.details[0].field, "currentPassword");
      assert.equal(err.details[0].code, "INVALID_VALUE");
      return true;
    });
    assert.equal(passwordHasher.hash.mock.callCount(), 0);
    assert.equal(repo.updatePasswordHash.mock.callCount(), 0);
    assert.equal(tokenService.signAccessToken.mock.callCount(), 0);
  });

  it("UC 2.4: changePassword rejects a missing account with INVALID_CREDENTIALS", async () => {
    useFakes(repo, {
      findAccountById: async () => null,
      updatePasswordHash: async () => true,
    });
    useFakes(passwordHasher, {
      verify: async () => false,
      hash: async () => "$hash-new",
    });

    await rejectsWith(
      service.changePassword(user, { currentPassword: "Old12345", newPassword: "New12345" }),
      401,
      "INVALID_CREDENTIALS",
    );
    assert.deepEqual(passwordHasher.verify.mock.calls[0].arguments, ["Old12345", null]);
    assert.equal(repo.updatePasswordHash.mock.callCount(), 0);
  });

  it("UC 2.4: changePassword answers SESSION_REVOKED when the password changed on another device", async () => {
    useFakes(repo, {
      findAccountById: async () => memberRow(),
      updatePasswordHash: async () => false,
    });
    useFakes(passwordHasher, {
      verify: async () => true,
      hash: async () => "$hash-new",
    });
    fakeAccessToken();

    await rejectsWith(
      service.changePassword(user, { currentPassword: "Old12345", newPassword: "New12345" }),
      401,
      "SESSION_REVOKED",
    );
    assert.equal(tokenService.signAccessToken.mock.callCount(), 0);
  });
});

// ---------- requestPasswordReset ----------

describe("requestPasswordReset", () => {
  const log = () => {
    const calls = [];
    return { calls, error: (...args) => calls.push(args) };
  };

  it("UC 2.3: requestPasswordReset answers SERVICE_UNAVAILABLE before looking up the email when mail is down", async () => {
    useFakes(mailService, {
      isAvailable: async () => false,
      sendPasswordReset: async () => {},
    });
    useFakes(repo, { findAccountByEmail: async () => memberRow() });

    await rejectsWith(
      service.requestPasswordReset({ email: "an@example.com" }, "en", log()),
      503,
      "SERVICE_UNAVAILABLE",
    );
    assert.equal(repo.findAccountByEmail.mock.callCount(), 0);
    assert.equal(mailService.sendPasswordReset.mock.callCount(), 0);
  });

  it("UC 2.3: requestPasswordReset sends nothing for an unknown email", async () => {
    useFakes(mailService, {
      isAvailable: async () => true,
      sendPasswordReset: async () => {},
    });
    useFakes(repo, { findAccountByEmail: async () => null });
    useFakes(tokenService, { signResetToken: () => "reset-token" });

    const result = await service.requestPasswordReset({ email: "nobody@example.com" }, "en", log());
    assert.equal(result, undefined);
    assert.deepEqual(repo.findAccountByEmail.mock.calls[0].arguments, ["nobody@example.com"]);
    assert.equal(tokenService.signResetToken.mock.callCount(), 0);
    assert.equal(mailService.sendPasswordReset.mock.callCount(), 0);
  });

  it("UC 2.3: requestPasswordReset sends nothing for a Disabled account", async () => {
    useFakes(mailService, {
      isAvailable: async () => true,
      sendPasswordReset: async () => {},
    });
    useFakes(repo, { findAccountByEmail: async () => memberRow({ AccountStatus: "Disabled" }) });
    useFakes(tokenService, { signResetToken: () => "reset-token" });

    await service.requestPasswordReset({ email: "an@example.com" }, "en", log());
    assert.equal(tokenService.signResetToken.mock.callCount(), 0);
    assert.equal(mailService.sendPasswordReset.mock.callCount(), 0);
  });

  it("UC 2.3: requestPasswordReset sends nothing for an employee who has left", async () => {
    useFakes(mailService, {
      isAvailable: async () => true,
      sendPasswordReset: async () => {},
    });
    useFakes(repo, { findAccountByEmail: async () => receptionistRow({ EmployeeStatus: "Left" }) });
    useFakes(tokenService, { signResetToken: () => "reset-token" });

    await service.requestPasswordReset({ email: "binh@example.com" }, "vi", log());
    assert.equal(mailService.sendPasswordReset.mock.callCount(), 0);
  });

  it("UC 2.3: requestPasswordReset signs a reset token and mails a link with the token in the fragment", async () => {
    useFakes(mailService, {
      isAvailable: async () => true,
      sendPasswordReset: async () => {},
    });
    useFakes(repo, { findAccountByEmail: async () => memberRow() });
    useFakes(tokenService, { signResetToken: () => "a+b/c=" });

    const result = await service.requestPasswordReset({ email: "an@example.com" }, "vi", log());

    assert.equal(result, undefined);
    assert.deepEqual(tokenService.signResetToken.mock.calls[0].arguments, [
      { accountId: 10, passwordHash: "$hash-old" },
    ]);
    assert.equal(mailService.sendPasswordReset.mock.callCount(), 1);
    assert.deepEqual(mailService.sendPasswordReset.mock.calls[0].arguments, [
      {
        to: "an@example.com",
        fullName: "Nguyen Van An",
        link: `${env.clientUrl}/pages/public/reset-password.html#token=a%2Bb%2Fc%3D`,
        lang: "vi",
      },
    ]);
  });

  it("UC 2.3: requestPasswordReset does not wait for the email to be sent", async () => {
    useFakes(mailService, {
      isAvailable: async () => true,
      sendPasswordReset: () => new Promise(() => {}), // never settles
    });
    useFakes(repo, { findAccountByEmail: async () => memberRow() });
    useFakes(tokenService, { signResetToken: () => "reset-token" });

    const result = await service.requestPasswordReset({ email: "an@example.com" }, "en", log());
    assert.equal(result, undefined);
    assert.equal(mailService.sendPasswordReset.mock.callCount(), 1);
  });

  it("UC 2.3: requestPasswordReset logs a failed email instead of failing the request", async () => {
    const failure = new Error("SMTP down");
    useFakes(mailService, {
      isAvailable: async () => true,
      sendPasswordReset: async () => {
        throw failure;
      },
    });
    useFakes(repo, { findAccountByEmail: async () => memberRow() });
    useFakes(tokenService, { signResetToken: () => "reset-token" });
    const logger = log();

    await service.requestPasswordReset({ email: "an@example.com" }, "en", logger);
    // Let the .catch handler of the rejected promise run (microtasks only, no timers).
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(logger.calls.length, 1);
    assert.deepEqual(logger.calls[0][0], { err: failure, accountId: 10 });
    assert.equal(logger.calls[0][1], "Password reset email failed");
  });
});

// ---------- resetPassword ----------

describe("resetPassword", () => {
  function fakeResetToken(claims) {
    useFakes(tokenService, {
      verifyResetToken: () => claims,
      passwordFingerprint: (hash) => `fp(${hash})`,
    });
  }

  it("UC 2.3: resetPassword stores the new hash when the link is valid", async () => {
    fakeResetToken({ accountId: 10, pwdFp: "fp($hash-old)" });
    useFakes(repo, {
      findAccountById: async () => memberRow(),
      updatePasswordHash: async () => true,
    });
    useFakes(passwordHasher, { hash: async () => "$hash-new" });

    const result = await service.resetPassword({ resetToken: "reset-token", newPassword: "New12345" });

    assert.equal(result, undefined);
    assert.deepEqual(tokenService.verifyResetToken.mock.calls[0].arguments, ["reset-token"]);
    assert.deepEqual(repo.findAccountById.mock.calls[0].arguments, [10]);
    assert.deepEqual(tokenService.passwordFingerprint.mock.calls[0].arguments, ["$hash-old"]);
    assert.deepEqual(passwordHasher.hash.mock.calls[0].arguments, ["New12345"]);
    assert.deepEqual(repo.updatePasswordHash.mock.calls[0].arguments, [10, "$hash-old", "$hash-new"]);
  });

  it("UC 2.3: resetPassword rejects an invalid or expired token with TOKEN_EXPIRED", async () => {
    fakeResetToken(null);
    useFakes(repo, {
      findAccountById: async () => memberRow(),
      updatePasswordHash: async () => true,
    });

    await rejectsWith(
      service.resetPassword({ resetToken: "bad", newPassword: "New12345" }),
      401,
      "TOKEN_EXPIRED",
    );
    assert.equal(repo.findAccountById.mock.callCount(), 0);
  });

  it("UC 2.3: resetPassword rejects a token of a deleted account with TOKEN_EXPIRED", async () => {
    fakeResetToken({ accountId: 10, pwdFp: "fp($hash-old)" });
    useFakes(repo, {
      findAccountById: async () => null,
      updatePasswordHash: async () => true,
    });

    await rejectsWith(
      service.resetPassword({ resetToken: "reset-token", newPassword: "New12345" }),
      401,
      "TOKEN_EXPIRED",
    );
    assert.equal(repo.updatePasswordHash.mock.callCount(), 0);
  });

  it("UC 2.3: resetPassword rejects the link of a Disabled account with TOKEN_EXPIRED", async () => {
    fakeResetToken({ accountId: 10, pwdFp: "fp($hash-old)" });
    useFakes(repo, {
      findAccountById: async () => memberRow({ AccountStatus: "Disabled" }),
      updatePasswordHash: async () => true,
    });

    await rejectsWith(
      service.resetPassword({ resetToken: "reset-token", newPassword: "New12345" }),
      401,
      "TOKEN_EXPIRED",
    );
    assert.equal(repo.updatePasswordHash.mock.callCount(), 0);
  });

  it("UC 2.3: resetPassword rejects the link of an employee who has left with TOKEN_EXPIRED", async () => {
    fakeResetToken({ accountId: 20, pwdFp: "fp($hash-staff)" });
    useFakes(repo, {
      findAccountById: async () => receptionistRow({ EmployeeStatus: "Left" }),
      updatePasswordHash: async () => true,
    });

    await rejectsWith(
      service.resetPassword({ resetToken: "reset-token", newPassword: "New12345" }),
      401,
      "TOKEN_EXPIRED",
    );
  });

  it("UC 2.3: resetPassword rejects a link already used because the password fingerprint changed", async () => {
    fakeResetToken({ accountId: 10, pwdFp: "fp($hash-older)" });
    useFakes(repo, {
      findAccountById: async () => memberRow(),
      updatePasswordHash: async () => true,
    });
    useFakes(passwordHasher, { hash: async () => "$hash-new" });

    await rejectsWith(
      service.resetPassword({ resetToken: "reset-token", newPassword: "New12345" }),
      401,
      "TOKEN_EXPIRED",
    );
    assert.equal(passwordHasher.hash.mock.callCount(), 0);
    assert.equal(repo.updatePasswordHash.mock.callCount(), 0);
  });

  it("UC 2.3: resetPassword rejects with TOKEN_EXPIRED when the conditional update changes no row", async () => {
    fakeResetToken({ accountId: 10, pwdFp: "fp($hash-old)" });
    useFakes(repo, {
      findAccountById: async () => memberRow(),
      updatePasswordHash: async () => false,
    });
    useFakes(passwordHasher, { hash: async () => "$hash-new" });

    await rejectsWith(
      service.resetPassword({ resetToken: "reset-token", newPassword: "New12345" }),
      401,
      "TOKEN_EXPIRED",
    );
  });
});

// ---------- setAccountStatus ----------

describe("setAccountStatus", () => {
  function fakeStatusRepo(row, slots) {
    useFakes(repo, {
      findAccountById: async () => row,
      updateAccountStatus: async () => true,
      cancelUpcomingAppointmentsOfMember: async () => slots || [],
    });
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(freedSlots, { queueFreedSlot: () => {} });
  }

  it("UC 2.5, 2.25: setAccountStatus lets an Admin set their own account to ACTIVE", async () => {
    fakeStatusRepo(adminRow());

    const result = await service.setAccountStatus(1, "ACTIVE", adminUser);
    assert.deepEqual(result, { accountId: 1, status: "ACTIVE" });
    assert.deepEqual(repo.updateAccountStatus.mock.calls[0].arguments, [1, "Active"]);
  });

  it("UC 2.5, 2.25: setAccountStatus can still lock the account of an employee who has left", async () => {
    fakeStatusRepo(receptionistRow({ EmployeeStatus: "Left" }));

    const result = await service.setAccountStatus(20, "DISABLED", adminUser);
    assert.deepEqual(result, { accountId: 20, status: "DISABLED" });
    assert.deepEqual(repo.updateAccountStatus.mock.calls[0].arguments, [20, "Disabled"]);
  });

  it("UC 2.5, 2.25: setAccountStatus locking a member with no upcoming appointments reports zero cancelled", async () => {
    fakeStatusRepo(memberRow(), []);

    const result = await service.setAccountStatus(10, "DISABLED", adminUser);
    assert.deepEqual(result, { accountId: 10, status: "DISABLED", cancelledAppointments: 0 });
    assert.equal(freedSlots.queueFreedSlot.mock.callCount(), 0);
  });

  it("UC 2.5, 2.25: setAccountStatus queues no freed slot when the transaction fails", async () => {
    fakeStatusRepo(memberRow());
    useFakes(repo, {
      updateAccountStatus: async () => {
        throw dbError(547);
      },
    });

    await rejectsWith(
      service.setAccountStatus(10, "DISABLED", adminUser),
      409,
      "BUSINESS_RULE_VIOLATION",
    );
    assert.equal(freedSlots.queueFreedSlot.mock.callCount(), 0);
  });
});
