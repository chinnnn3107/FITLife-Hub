"use strict";
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const env = require("../../config/env");

/**
 * Short fingerprint of the password hash (claim pwdFp, API Contract Table 9).
 * A new password gives a new hash, so the fingerprint changes and older tokens stop working.
 */
function passwordFingerprint(passwordHash) {
  return crypto
    .createHash("sha256")
    .update(passwordHash)
    .digest("base64url")
    .slice(0, 16);
}

/**
 * Signs the login token. `user` = { accountId, role, personId, branchId, passwordHash }.
 * Returns { accessToken, expiresIn } where expiresIn is the token life in seconds.
 */
function signAccessToken(user) {
  const payload = {
    role: user.role,
    personId: user.personId,
    branchId: user.branchId,
    pwdFp: passwordFingerprint(user.passwordHash),
  };

  const accessToken = jwt.sign(payload, env.jwt.secret, {
    algorithm: "HS256",
    subject: String(user.accountId),
    expiresIn: env.jwt.expiresIn,
  });

  // The token life in seconds: expiry time - issue time.
  const decoded = jwt.decode(accessToken);
  return { accessToken: accessToken, expiresIn: decoded.exp - decoded.iat };
}

// Reset tokens use their own key, derived from JWT_SECRET, so a reset token can never be
// used as a login token and a login token can never be used as a reset token.
const RESET_KEY = crypto
  .createHmac("sha256", env.jwt.secret)
  .update("fitlife-password-reset")
  .digest();

/**
 * Signs the token of the reset link (UC 2.3), valid for RESET_TOKEN_EXPIRES_IN (30 minutes).
 * It carries the fingerprint of the current password: once the password changes, the link is used up.
 */
function signResetToken({ accountId, passwordHash }) {
  return jwt.sign({ pwdFp: passwordFingerprint(passwordHash) }, RESET_KEY, {
    algorithm: "HS256",
    subject: String(accountId),
    expiresIn: env.jwt.resetExpiresIn,
  });
}

/** Returns { accountId, pwdFp }, or null when the token is invalid or expired. */
function verifyResetToken(token) {
  try {
    const claims = jwt.verify(token, RESET_KEY, { algorithms: ["HS256"] });
    const accountId = Number(claims.sub);
    if (!Number.isInteger(accountId) || accountId <= 0) return null;
    return { accountId, pwdFp: claims.pwdFp };
  } catch (_err) {
    return null;
  }
}

module.exports = {
  passwordFingerprint,
  signAccessToken,
  signResetToken,
  verifyResetToken,
};
