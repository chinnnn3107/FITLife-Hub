'use strict';
// Express handlers of the branch endpoints: read the request, call the service, send the answer.
const branchService = require('./branch.service');
const { ok, created } = require('../../shared/response');

// GET /branches. A short list, returned whole without meta (API Contract, Section 2.5).
async function listBranches(req, res) {
  const branches = await branchService.listBranches();
  ok(res, branches);
}

// GET /branches/{branchId}
async function getBranch(req, res) {
  const branch = await branchService.getBranch(req.params.branchId);
  ok(res, branch);
}

// POST /branches
async function createBranch(req, res) {
  const branch = await branchService.createBranch(req.body);
  created(res, branch, '/api/v1/branches/' + branch.branchId);
}

// PATCH /branches/{branchId}
async function updateBranch(req, res) {
  const branch = await branchService.updateBranch(req.params.branchId, req.body);
  ok(res, branch);
}

// PUT /branches/{branchId}/amenities
async function setBranchAmenities(req, res) {
  const amenities = await branchService.setBranchAmenities(req.params.branchId, req.body.amenityIds);
  ok(res, amenities);
}

// GET /amenities
async function listAmenities(req, res) {
  const amenities = await branchService.listAmenities();
  ok(res, amenities);
}

// POST /amenities
async function createAmenity(req, res) {
  const amenity = await branchService.createAmenity(req.body);
  created(res, amenity, '/api/v1/amenities/' + amenity.amenityId);
}

// PATCH /amenities/{amenityId}
async function updateAmenity(req, res) {
  const amenity = await branchService.updateAmenity(req.params.amenityId, req.body);
  ok(res, amenity);
}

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
