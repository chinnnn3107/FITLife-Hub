'use strict';
const service = require('./identity.service');
const { ok, noContent } = require('../../shared/response');

async function login(req, res) {
  const result = await service.login(req.body);
  req.log.info({ accountId: result.user.accountId, role: result.user.role }, 'Login');
  ok(res, result);
}

/** Tokens are not stored, so logout writes nothing: the client deletes its token (API Contract 3.1). */
async function logout(req, res) {
  req.log.info({ accountId: req.user.accountId }, 'Logout');
  noContent(res);
}

/** The user of the token, read again from the database by authenticate. */
async function me(req, res) {
  ok(res, req.user);
}

module.exports = { login, logout, me };
