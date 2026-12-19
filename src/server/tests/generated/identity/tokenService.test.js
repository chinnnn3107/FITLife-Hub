"use strict";
const { assert, useFakes, restoreFakes } = require("../../helpers");

// Token lives from the API Contract (Table 8: 8 hours) and UC 2.3 (reset link: 30 minutes).
process.env.JWT_EXPIRES_IN = "8h";
process.env.RESET_TOKEN_EXPIRES_IN = "30m";

const { describe, it, afterEach } = require("node:test");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const env = require("../../../src/config/env");
const tokenService = require("../../../src/modules/identity/tokenService");

const EIGHT_HOURS = 8 * 60 * 60;
const THIRTY_MINUTES = 30 * 60;

// The reset key is derived from JWT_SECRET as described in the component.
const RESET_KEY = crypto
  .createHmac("sha256", env.jwt.secret)
  .update("fitlife-password-reset")
  .digest();

const user = {
  accountId: 42,
  role: "Receptionist",
  personId: 7,
  branchId: 3,
  passwordHash: "$2b$10$abcdefghijklmnopqrstuvABCDEFGHIJKLMNOPQRSTUVWXYZ012",
};

function expectedFingerprint(hash) {
  return crypto.createHash("sha256").update(hash).digest("base64url").slice(0, 16);
}

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}

afterEach(() => {
  restoreFakes();
});

describe("passwordFingerprint", () => {
  it("UC 2.3: passwordFingerprint returns the first 16 characters of the base64url SHA-256 of the hash", () => {
    const fp = tokenService.passwordFingerprint(user.passwordHash);
    assert.equal(fp, expectedFingerprint(user.passwordHash));
    assert.equal(fp.length, 16);
    assert.match(fp, /^[A-Za-z0-9_-]{16}$/);
  });

  it("UC 2.3: passwordFingerprint gives the same value for the same hash", () => {
    assert.equal(
      tokenService.passwordFingerprint("hash-1"),
      tokenService.passwordFingerprint("hash-1"),
    );
  });

  it("UC 2.3: a new password hash gives a new fingerprint", () => {
    assert.notEqual(
      tokenService.passwordFingerprint("hash-1"),
      tokenService.passwordFingerprint("hash-2"),
    );
  });
});

describe("signAccessToken", () => {
  it("UC 2.2: signAccessToken signs an HS256 token with the login secret", () => {
    const { accessToken } = tokenService.signAccessToken(user);
    const decoded = jwt.decode(accessToken, { complete: true });
    assert.equal(decoded.header.alg, "HS256");
    assert.doesNotThrow(() =>
      jwt.verify(accessToken, env.jwt.secret, { algorithms: ["HS256"] }),
    );
  });

  it("UC 2.2: signAccessToken puts the account id in sub as a string and the role, person, branch and pwdFp claims", () => {
    const { accessToken } = tokenService.signAccessToken(user);
    const claims = jwt.verify(accessToken, env.jwt.secret, { algorithms: ["HS256"] });
    assert.equal(claims.sub, "42");
    assert.equal(claims.role, "Receptionist");
    assert.equal(claims.personId, 7);
    assert.equal(claims.branchId, 3);
    assert.equal(claims.pwdFp, expectedFingerprint(user.passwordHash));
  });

  it("UC 2.2: signAccessToken never puts the password hash in the token", () => {
    const { accessToken } = tokenService.signAccessToken(user);
    const claims = jwt.decode(accessToken);
    assert.equal(claims.passwordHash, undefined);
    assert.ok(!JSON.stringify(claims).includes(user.passwordHash));
  });

  it("UC 2.2: signAccessToken returns expiresIn of 8 hours in seconds", () => {
    const result = tokenService.signAccessToken(user);
    assert.equal(result.expiresIn, EIGHT_HOURS);
    const claims = jwt.decode(result.accessToken);
    assert.equal(claims.exp - claims.iat, EIGHT_HOURS);
  });

  it("UC 2.2: signAccessToken keeps a null branch for an account without a branch", () => {
    const { accessToken } = tokenService.signAccessToken({ ...user, role: "Admin", branchId: null });
    const claims = jwt.decode(accessToken);
    assert.equal(claims.branchId, null);
    assert.equal(claims.role, "Admin");
  });
});

describe("signResetToken", () => {
  it("UC 2.3: signResetToken signs an HS256 token with the derived reset key", () => {
    const token = tokenService.signResetToken(user);
    assert.equal(jwt.decode(token, { complete: true }).header.alg, "HS256");
    const claims = jwt.verify(token, RESET_KEY, { algorithms: ["HS256"] });
    assert.equal(claims.sub, "42");
    assert.equal(claims.pwdFp, expectedFingerprint(user.passwordHash));
  });

  it("UC 2.3: signResetToken carries only the password fingerprint, not the role or the hash", () => {
    const claims = jwt.decode(tokenService.signResetToken(user));
    assert.equal(claims.role, undefined);
    assert.equal(claims.passwordHash, undefined);
  });

  it("UC 2.3: a reset token is valid for 30 minutes", () => {
    const claims = jwt.decode(tokenService.signResetToken(user));
    assert.equal(claims.exp - claims.iat, THIRTY_MINUTES);
  });

  it("UC 2.3: a reset token cannot be used as a login token", () => {
    const token = tokenService.signResetToken(user);
    assert.throws(() => jwt.verify(token, env.jwt.secret, { algorithms: ["HS256"] }));
  });
});

describe("verifyResetToken", () => {
  it("UC 2.3: verifyResetToken returns the numeric account id and pwdFp of a valid token", () => {
    const token = tokenService.signResetToken(user);
    assert.deepEqual(tokenService.verifyResetToken(token), {
      accountId: 42,
      pwdFp: expectedFingerprint(user.passwordHash),
    });
  });

  it("UC 2.3: verifyResetToken rejects a login token", () => {
    const { accessToken } = tokenService.signAccessToken(user);
    assert.equal(tokenService.verifyResetToken(accessToken), null);
  });

  it("UC 2.3: verifyResetToken rejects an expired token", () => {
    // Issued and expired in 1970, so it is expired whatever today's date is.
    const token = jwt.sign({ pwdFp: "x", iat: 1000 }, RESET_KEY, {
      algorithm: "HS256",
      subject: "42",
      expiresIn: 60,
    });
    assert.equal(tokenService.verifyResetToken(token), null);
  });

  // The link is created at 10:00:00; Date.now is faked so the test never depends on today's date.
  const LINK_CREATED = Date.parse("2026-12-19T10:00:00Z");

  it("UC 2.3: a reset link opened at 29 minutes 59 seconds is still accepted (boundary)", () => {
    useFakes(Date, { now: () => LINK_CREATED });
    const token = tokenService.signResetToken(user);
    useFakes(Date, { now: () => LINK_CREATED + (THIRTY_MINUTES - 1) * 1000 });
    assert.equal(tokenService.verifyResetToken(token).accountId, 42);
  });

  it("UC 2.3: a reset link opened at exactly 30 minutes is refused (boundary)", () => {
    useFakes(Date, { now: () => LINK_CREATED });
    const token = tokenService.signResetToken(user);
    useFakes(Date, { now: () => LINK_CREATED + THIRTY_MINUTES * 1000 });
    assert.equal(tokenService.verifyResetToken(token), null);
  });

  it("UC 2.3: verifyResetToken rejects a token whose payload was changed", () => {
    const token = tokenService.signResetToken(user);
    const [header, , signature] = token.split(".");
    const claims = jwt.decode(token);
    const forged = `${header}.${b64url({ ...claims, sub: "1" })}.${signature}`;
    assert.equal(tokenService.verifyResetToken(forged), null);
  });

  it("UC 2.3: verifyResetToken rejects a token signed with another key", () => {
    const token = jwt.sign({ pwdFp: "x" }, "another-secret-with-at-least-32-characters!", {
      algorithm: "HS256",
      subject: "42",
      expiresIn: "30m",
    });
    assert.equal(tokenService.verifyResetToken(token), null);
  });

  it("UC 2.3: verifyResetToken rejects an unsigned token with alg none", () => {
    const token = `${b64url({ alg: "none", typ: "JWT" })}.${b64url({ sub: "42", pwdFp: "x" })}.`;
    assert.equal(tokenService.verifyResetToken(token), null);
  });

  it("UC 2.3: verifyResetToken rejects a token signed with a different algorithm", () => {
    const token = jwt.sign({ pwdFp: "x" }, RESET_KEY, {
      algorithm: "HS512",
      subject: "42",
      expiresIn: "30m",
    });
    assert.equal(tokenService.verifyResetToken(token), null);
  });

  it("UC 2.3: verifyResetToken returns null for text that is not a token", () => {
    assert.equal(tokenService.verifyResetToken("not-a-token"), null);
    assert.equal(tokenService.verifyResetToken(""), null);
    assert.equal(tokenService.verifyResetToken(undefined), null);
  });

  for (const [name, sub] of [
    ["a non-numeric", "abc"],
    ["a decimal", "1.5"],
    ["a zero", "0"],
    ["a negative", "-5"],
  ]) {
    it(`UC 2.3: verifyResetToken returns null for ${name} account id`, () => {
      const token = jwt.sign({ pwdFp: "x" }, RESET_KEY, {
        algorithm: "HS256",
        subject: sub,
        expiresIn: "30m",
      });
      assert.equal(tokenService.verifyResetToken(token), null);
    });
  }

  it("UC 2.3: verifyResetToken returns null for a token without a subject", () => {
    const token = jwt.sign({ pwdFp: "x" }, RESET_KEY, { algorithm: "HS256", expiresIn: "30m" });
    assert.equal(tokenService.verifyResetToken(token), null);
  });

  it("UC 2.3: a reset link is used up once the password changes", () => {
    const token = tokenService.signResetToken(user);
    const result = tokenService.verifyResetToken(token);
    assert.notEqual(result.pwdFp, tokenService.passwordFingerprint("new-password-hash"));
    assert.equal(result.pwdFp, tokenService.passwordFingerprint(user.passwordHash));
  });
});
