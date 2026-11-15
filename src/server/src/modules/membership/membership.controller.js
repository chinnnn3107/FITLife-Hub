'use strict';
const service = require('./membership.service');
const { ok } = require('../../shared/response');

async function listMemberPackages(req, res) {
  const memberId = req.params.memberId === 'me' ? req.user.personId : req.params.memberId;
  const { data, meta } = await service.listForMember(memberId, req.validatedQuery, req.user);
  ok(res, data, meta);
}

async function listPurchasedPackages(req, res) {
  const { data, meta } = await service.list(req.validatedQuery, req.user);
  ok(res, data, meta);
}

async function getPurchasedPackage(req, res) {
  ok(res, await service.get(req.params.purchasedPackageId, req.user));
}

module.exports = { listMemberPackages, listPurchasedPackages, getPurchasedPackage };
