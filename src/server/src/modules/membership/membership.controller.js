'use strict';
// Express handlers of the purchased packages.
const membershipService = require('./membership.service');
const { ok, created } = require('../../shared/response');
const { forbidden } = require('../../shared/errors');

// GET /members/{memberId}/purchased-packages  ("me" means the member of the token)
async function listMemberPackages(req, res) {
  let memberId = req.params.memberId;
  if (memberId === 'me') {
    if (req.user.role !== 'MEMBER') throw forbidden();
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

async function confirmSpaVisit(req, res) {
  const visit = await membershipService.confirmSpaVisit(req.params.purchasedPackageId);
  created(res, visit);
}

module.exports = { listMemberPackages, getPurchasedPackage, confirmSpaVisit };
