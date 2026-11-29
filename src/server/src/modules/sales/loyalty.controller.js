"use strict";
// Express handlers of the member tiers and the loyalty view.
const loyaltyService = require("./loyalty.service");
const { ok, created, noContent } = require("../../shared/response");
const { forbidden } = require("../../shared/errors");

// GET /member-tiers. A short list, returned whole without meta (API Contract, Section 2.5).
async function listTiers(req, res) {
  const tiers = await loyaltyService.listTiers();
  ok(res, tiers);
}

// POST /member-tiers
async function createTier(req, res) {
  const tier = await loyaltyService.createTier(req.body);
  created(res, tier, "/api/v1/member-tiers/" + tier.tierId);
}

// PATCH /member-tiers/{tierId}
async function updateTier(req, res) {
  const tier = await loyaltyService.updateTier(req.params.tierId, req.body);
  ok(res, tier);
}

// DELETE /member-tiers/{tierId}
async function deleteTier(req, res) {
  await loyaltyService.deleteTier(req.params.tierId);
  noContent(res);
}

// GET /members/{memberId}/loyalty
async function getMemberLoyalty(req, res) {
  let memberId = req.params.memberId;
  if (memberId === "me") {
    if (req.user.role !== "MEMBER") throw forbidden();
    memberId = req.user.personId;
  }
  const loyalty = await loyaltyService.getMemberLoyalty(req.user, memberId);
  ok(res, loyalty);
}

module.exports = {
  listTiers,
  createTier,
  updateTier,
  deleteTier,
  getMemberLoyalty,
};
