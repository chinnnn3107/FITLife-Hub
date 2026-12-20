'use strict';
// Unit tests of src/modules/timeSlot/timeSlot.controller.js.
// The controller calls the service through its exports (timeSlotService.x), so the service functions
// are replaced with useFakes for each test. No database, no network.
const { test, describe, afterEach } = require('node:test');
const { assert, rejectsWith, useFakes, restoreFakes, dbError } = require('../../helpers');

const timeSlotService = require('../../../src/modules/timeSlot/timeSlot.service');
const { AppError, notFound, conflict, validation } = require('../../../src/shared/errors');
const controller = require('../../../src/modules/timeSlot/timeSlot.controller');

// A small fake Express response that records what the handler sent.
function fakeRes() {
  const res = {
    statusCode: undefined,
    body: undefined,
    ended: false,
    headers: {},
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
    end() {
      res.ended = true;
      return res;
    },
    setHeader(name, value) {
      res.headers[name] = value;
    },
  };
  return res;
}

const slot = { timeSlotId: 7, startTime: '08:00', endTime: '09:00', isUsed: false };

afterEach(() => restoreFakes());

describe('createTimeSlot', () => {
  test('UC 2.24: createTimeSlot passes the body to the service and answers 201 with the slot and its Location', async () => {
    const calls = [];
    useFakes(timeSlotService, {
      createTimeSlot: async (data) => {
        calls.push(data);
        return slot;
      },
    });
    const body = { startTime: '08:00', endTime: '09:00' };
    const res = fakeRes();

    await controller.createTimeSlot({ body, params: {} }, res);

    assert.deepEqual(calls, [body]);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: slot });
    assert.equal(res.headers.Location, '/api/v1/time-slots/7');
  });

  test('UC 2.24: createTimeSlot lets a 422 validation error of the service reach the error handler', async () => {
    useFakes(timeSlotService, {
      createTimeSlot: async () => {
        throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE' }]);
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.createTimeSlot({ body: { startTime: '08:00', endTime: '08:30' } }, res), 422, 'VALIDATION_ERROR');
    assert.equal(res.statusCode, undefined);
    assert.equal(res.headers.Location, undefined);
  });

  test('UC 2.24: createTimeSlot lets 409 DUPLICATE_VALUE of a slot with the same start reach the error handler', async () => {
    useFakes(timeSlotService, {
      createTimeSlot: async () => {
        throw new AppError(409, 'DUPLICATE_VALUE', 'Another time slot starts at this time.');
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.createTimeSlot({ body: { startTime: '08:00', endTime: '09:00' } }, res), 409, 'DUPLICATE_VALUE');
    assert.equal(res.statusCode, undefined);
  });

  test('UC 2.24: createTimeSlot lets 409 TIME_SLOT_OVERLAP reach the error handler', async () => {
    useFakes(timeSlotService, {
      createTimeSlot: async () => {
        throw conflict('TIME_SLOT_OVERLAP', 'The time slot overlaps another time slot.');
      },
    });

    await rejectsWith(controller.createTimeSlot({ body: { startTime: '08:30', endTime: '09:30' } }, fakeRes()), 409, 'TIME_SLOT_OVERLAP');
  });

  test('UC 2.24: createTimeSlot does not swallow a database error of the service', async () => {
    const err = dbError(50000);
    useFakes(timeSlotService, {
      createTimeSlot: async () => {
        throw err;
      },
    });

    await assert.rejects(controller.createTimeSlot({ body: {} }, fakeRes()), (e) => e === err);
  });
});

describe('updateTimeSlot', () => {
  test('UC 2.24: updateTimeSlot passes the id of the path and the body, and answers 200 with the slot', async () => {
    const calls = [];
    const updated = { ...slot, startTime: '10:00', endTime: '11:00' };
    useFakes(timeSlotService, {
      updateTimeSlot: async (id, changes) => {
        calls.push([id, changes]);
        return updated;
      },
    });
    const body = { startTime: '10:00', endTime: '11:00' };
    const res = fakeRes();

    await controller.updateTimeSlot({ params: { timeSlotId: '7' }, body }, res);

    assert.deepEqual(calls, [['7', body]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: updated });
  });

  test('UC 2.24: updateTimeSlot answers 200 without meta', async () => {
    useFakes(timeSlotService, { updateTimeSlot: async () => slot });
    const res = fakeRes();

    await controller.updateTimeSlot({ params: { timeSlotId: '7' }, body: {} }, res);

    assert.equal(Object.prototype.hasOwnProperty.call(res.body, 'meta'), false);
  });

  test('UC 2.24: updateTimeSlot lets 404 NOT_FOUND of an unknown slot reach the error handler', async () => {
    useFakes(timeSlotService, {
      updateTimeSlot: async () => {
        throw notFound('time slot');
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.updateTimeSlot({ params: { timeSlotId: '999' }, body: {} }, res), 404, 'NOT_FOUND');
    assert.equal(res.statusCode, undefined);
  });

  test('UC 2.24: updateTimeSlot lets 409 IN_USE of a used slot reach the error handler', async () => {
    useFakes(timeSlotService, {
      updateTimeSlot: async () => {
        throw conflict('IN_USE', 'The time slot is in use and cannot be changed or deleted.');
      },
    });

    await rejectsWith(controller.updateTimeSlot({ params: { timeSlotId: '7' }, body: { startTime: '10:00' } }, fakeRes()), 409, 'IN_USE');
  });

  test('UC 2.24: updateTimeSlot lets a 422 validation error reach the error handler', async () => {
    useFakes(timeSlotService, {
      updateTimeSlot: async () => {
        throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE' }]);
      },
    });

    await rejectsWith(controller.updateTimeSlot({ params: { timeSlotId: '7' }, body: { endTime: '07:00' } }, fakeRes()), 422, 'VALIDATION_ERROR');
  });
});

describe('deleteTimeSlot', () => {
  test('UC 2.24: deleteTimeSlot passes the id of the path and answers 204 with no body', async () => {
    const calls = [];
    useFakes(timeSlotService, {
      deleteTimeSlot: async (id) => {
        calls.push(id);
      },
    });
    const res = fakeRes();

    await controller.deleteTimeSlot({ params: { timeSlotId: '7' } }, res);

    assert.deepEqual(calls, ['7']);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
  });

  test('UC 2.24: deleteTimeSlot lets 404 NOT_FOUND reach the error handler and sends nothing', async () => {
    useFakes(timeSlotService, {
      deleteTimeSlot: async () => {
        throw notFound('time slot');
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.deleteTimeSlot({ params: { timeSlotId: '999' } }, res), 404, 'NOT_FOUND');
    assert.equal(res.statusCode, undefined);
    assert.equal(res.ended, false);
  });

  test('UC 2.24: deleteTimeSlot lets 409 IN_USE of a used slot reach the error handler and sends nothing', async () => {
    useFakes(timeSlotService, {
      deleteTimeSlot: async () => {
        throw conflict('IN_USE', 'The time slot is in use and cannot be changed or deleted.');
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.deleteTimeSlot({ params: { timeSlotId: '7' } }, res), 409, 'IN_USE');
    assert.equal(res.ended, false);
  });
});
