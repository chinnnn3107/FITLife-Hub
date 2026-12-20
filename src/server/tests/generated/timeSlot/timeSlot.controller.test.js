'use strict';
// Unit tests of modules/timeSlot/timeSlot.controller.js (S5-18, SCRUM-149).
const { assert, useFakes, restoreFakes, rejectsWith } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');
const timeSlotService = require('../../../src/modules/timeSlot/timeSlot.service');
const controller = require('../../../src/modules/timeSlot/timeSlot.controller');
const { conflict } = require('../../../src/shared/errors');

function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: undefined, ended: false };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.setHeader = (name, value) => { res.headers[name] = value; };
  res.end = () => { res.ended = true; return res; };
  return res;
}

afterEach(() => restoreFakes());

describe('time slot controller (UC 2.24)', () => {
  it('createTimeSlot answers 201 with the Location of the new slot', async () => {
    let body;
    useFakes(timeSlotService, { createTimeSlot: async (b) => { body = b; return { timeSlotId: 9, startTime: '20:00', endTime: '21:00', isUsed: false }; } });
    const res = fakeRes();
    await controller.createTimeSlot({ body: { startTime: '20:00', endTime: '21:00' } }, res);
    assert.deepEqual(body, { startTime: '20:00', endTime: '21:00' });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/time-slots/9');
    assert.equal(res.body.data.timeSlotId, 9);
  });

  it('updateTimeSlot passes the id and the changes and answers 200', async () => {
    let args;
    useFakes(timeSlotService, { updateTimeSlot: async (...a) => { args = a; return { timeSlotId: 9 }; } });
    const res = fakeRes();
    await controller.updateTimeSlot({ params: { timeSlotId: 9 }, body: { endTime: '22:00' } }, res);
    assert.deepEqual(args, [9, { endTime: '22:00' }]);
    assert.deepEqual(res.body, { data: { timeSlotId: 9 } });
  });

  it('deleteTimeSlot answers 204 with no body', async () => {
    let id;
    useFakes(timeSlotService, { deleteTimeSlot: async (i) => { id = i; } });
    const res = fakeRes();
    await controller.deleteTimeSlot({ params: { timeSlotId: 9 } }, res);
    assert.equal(id, 9);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
  });

  it('OCC-01: a service error reaches Express unchanged and nothing is sent', async () => {
    useFakes(timeSlotService, { deleteTimeSlot: async () => { throw conflict('IN_USE', 'in use'); } });
    const res = fakeRes();
    await rejectsWith(controller.deleteTimeSlot({ params: { timeSlotId: 2 } }, res), 409, 'IN_USE');
    assert.equal(res.ended, false);
  });
});
