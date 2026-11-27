'use strict';
// Express handlers of the time-slot write endpoints: read the request, call the service, send the answer.
const timeSlotService = require('./timeSlot.service');
const { ok, created, noContent } = require('../../shared/response');

// POST /time-slots
async function createTimeSlot(req, res) {
  const slot = await timeSlotService.createTimeSlot(req.body);
  created(res, slot, '/api/v1/time-slots/' + slot.timeSlotId);
}

// PATCH /time-slots/{timeSlotId}
async function updateTimeSlot(req, res) {
  ok(res, await timeSlotService.updateTimeSlot(req.params.timeSlotId, req.body));
}

// DELETE /time-slots/{timeSlotId}
async function deleteTimeSlot(req, res) {
  await timeSlotService.deleteTimeSlot(req.params.timeSlotId);
  noContent(res);
}

module.exports = { createTimeSlot, updateTimeSlot, deleteTimeSlot };
