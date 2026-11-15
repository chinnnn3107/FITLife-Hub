'use strict';
const service = require('./loyalty.service');
const { ok, created, noContent } = require('../../shared/response');

// Tiers: short list, returned whole without meta (API Contract, Section 2.5)
const listTiers = async (_req, res) => ok(res, await service.listTiers());

async function createTier(req, res) {
  const tier = await service.createTier(req.body);
  created(res, tier, `/api/v1/member-tiers/${tier.tierId}`);
}

const updateTier = async (req, res) => ok(res, await service.updateTier(req.params.tierId, req.body));

async function deleteTier(req, res) {
  await service.deleteTier(req.params.tierId);
  noContent(res);
}

const getMemberLoyalty = async (req, res) => ok(res, await service.getMemberLoyalty(req.user, req.params.memberId));

module.exports = { listTiers, createTier, updateTier, deleteTier, getMemberLoyalty };
