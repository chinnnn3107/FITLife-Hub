'use strict';
const bcrypt = require('bcryptjs');
const env = require('../../config/env');

// A hash of a random value, compared when the email does not exist, so that an unknown email
// takes as long as a wrong password and nobody can tell which emails are registered.
const DUMMY_HASH = bcrypt.hashSync(`dummy-${Date.now()}`, env.bcryptRounds);

/** Returns the bcrypt hash of a password, with a new random salt (only the hash is stored, ACC-01). */
function hash(password) {
  return bcrypt.hash(password, env.bcryptRounds);
}

/** true when the password matches the hash. The cost and the salt are read from the hash itself. */
function verify(password, passwordHash) {
  return bcrypt.compare(password, passwordHash || DUMMY_HASH);
}

module.exports = { hash, verify };
