'use strict';
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');

/**
 * Short fingerprint of the password hash (claim pwdFp, API Contract Table 9).
 * A new password gives a new hash, so the fingerprint changes and older tokens stop working.
 */
function passwordFingerprint(passwordHash) {
  return crypto.createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16);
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
    algorithm: 'HS256',
    subject: String(user.accountId),
    expiresIn: env.jwt.expiresIn,
  });
  const { iat, exp } = jwt.decode(accessToken);
  return { accessToken, expiresIn: exp - iat };
}

module.exports = { passwordFingerprint, signAccessToken };
