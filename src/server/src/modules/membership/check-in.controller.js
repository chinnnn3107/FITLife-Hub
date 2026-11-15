'use strict';
const service = require('./check-in.service');
const { ok, created } = require('../../shared/response');

const getEligibility = async (req, res) => ok(res, await service.getEligibility(req.user, req.validatedQuery));

async function checkIn(req, res) {
  const row = await service.checkIn(req.user, req.body);
  created(res, row, `/api/v1/check-ins/${row.checkInId}`);
}

const checkOut = async (req, res) => ok(res, await service.checkOut(req.user, req.body));

async function listCheckIns(req, res) {
  const { data, meta } = await service.listCheckIns(req.user, req.validatedQuery);
  ok(res, data, meta);
}

const getOccupancy = async (req, res) => ok(res, await service.getLiveOccupancy(req.params.branchId));

module.exports = { getEligibility, checkIn, checkOut, listCheckIns, getOccupancy };
