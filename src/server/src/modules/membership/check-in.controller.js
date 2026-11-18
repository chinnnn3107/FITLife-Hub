'use strict';
// Express handlers of check-in, check-out and live occupancy.
const checkInService = require('./check-in.service');
const { ok, created } = require('../../shared/response');

// GET /check-ins/eligibility
async function getEligibility(req, res) {
  const result = await checkInService.getEligibility(req.user, req.validatedQuery);
  ok(res, result);
}

// POST /check-ins
async function checkIn(req, res) {
  const row = await checkInService.checkIn(req.user, req.body);
  created(res, row, '/api/v1/check-ins/' + row.checkInId);
}

// POST /check-ins/check-out
async function checkOut(req, res) {
  const row = await checkInService.checkOut(req.user, req.body);
  ok(res, row);
}

// GET /check-ins
async function listCheckIns(req, res) {
  const result = await checkInService.listCheckIns(req.user, req.validatedQuery);
  ok(res, result.data, result.meta);
}

// GET /branches/{branchId}/occupancy
async function getOccupancy(req, res) {
  const occupancy = await checkInService.getLiveOccupancy(req.params.branchId);
  ok(res, occupancy);
}

module.exports = { getEligibility, checkIn, checkOut, listCheckIns, getOccupancy };
