'use strict';
// Express handlers of the body measurement endpoints: read the request, call the service, send the answer.
const bodyService = require('./bodyMeasurement.service');
const { ok, created } = require('../../shared/response');

// GET /members/{memberId}/body-measurements
async function listMeasurements(req, res) {
  ok(res, await bodyService.listMeasurements(req.user, req.params.memberId, req.validatedQuery));
}

// POST /members/{memberId}/body-measurements
async function recordToday(req, res) {
  const measurement = await bodyService.recordToday(req.params.memberId, req.body);
  created(res, measurement, `/api/v1/members/${req.params.memberId}/body-measurements/${measurement.measureDate}`);
}

// PATCH /members/{memberId}/body-measurements/{measureDate}
async function correct(req, res) {
  ok(res, await bodyService.correct(req.params.memberId, req.params.measureDate, req.body));
}

module.exports = { listMeasurements, recordToday, correct };
