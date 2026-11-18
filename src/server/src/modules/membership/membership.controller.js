'use strict';
// Express handlers of the purchased packages.
const membershipService = require('./membership.service');
const { ok } = require('../../shared/response');

// GET /members/{memberId}/purchased-packages  ("me" means the member of the token)
async function listMemberPackages(req, res) {
  let memberId = req.params.memberId;
  if (memberId === 'me') {
    memberId = req.user.personId;
  }
  const result = await membershipService.listForMember(memberId, req.validatedQuery, req.user);
  ok(res, result.data, result.meta);
}

// GET /purchased-packages/{purchasedPackageId}
async function getPurchasedPackage(req, res) {
  const pkg = await membershipService.get(req.params.purchasedPackageId, req.user);
  ok(res, pkg);
}

module.exports = { listMemberPackages, getPurchasedPackage };
