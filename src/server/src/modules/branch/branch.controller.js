'use strict';
const service = require('./branch.service');
const { ok, created } = require('../../shared/response');

// Branches: short list, returned whole without meta (API Contract, Section 2.5)
const listBranches = async (_req, res) => ok(res, await service.listBranches());
const getBranch = async (req, res) => ok(res, await service.getBranch(req.params.branchId));

async function createBranch(req, res) {
  const branch = await service.createBranch(req.body);
  created(res, branch, `/api/v1/branches/${branch.branchId}`);
}

const updateBranch = async (req, res) => ok(res, await service.updateBranch(req.params.branchId, req.body));
const setBranchAmenities = async (req, res) =>
  ok(res, await service.setBranchAmenities(req.params.branchId, req.body.amenityIds));

const listAmenities = async (_req, res) => ok(res, await service.listAmenities());

async function createAmenity(req, res) {
  const amenity = await service.createAmenity(req.body);
  created(res, amenity, `/api/v1/amenities/${amenity.amenityId}`);
}

const updateAmenity = async (req, res) => ok(res, await service.updateAmenity(req.params.amenityId, req.body));

module.exports = {
  listBranches,
  getBranch,
  createBranch,
  updateBranch,
  setBranchAmenities,
  listAmenities,
  createAmenity,
  updateAmenity,
};
