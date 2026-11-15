'use strict';
const service = require('./identity.service');
const { ok } = require('../../shared/response');

async function login(req, res) {
  const result = await service.login(req.body);
  req.log.info({ accountId: result.user.accountId, role: result.user.role }, 'Login');
  ok(res, result);
}

module.exports = { login };
