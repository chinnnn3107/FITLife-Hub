'use strict';
// Unit tests of src/modules/timeSlot/timeSlot.routes.js (API Contract v1.2, Section 4.2; UC 2.24).
// Each test sends a fake request through the router. The real requireRole, validate and controller code
// runs; the time-slot service is a fake, so no database, mail server or network is used.
// The router does not authenticate by itself: attachUser in app.js sets req.user from the token, so the
// tests set req.user directly (no user = an anonymous caller).
// The router is mounted at /time-slots, so the URLs below are relative to that path.
const { describe, it, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// Many modules destructure query / withTransaction when they load. Replace them before anything else
// of src/ is required, so that nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const { AppError, msg, notFound, conflict, validation } = require('../../../src/shared/errors');
const service = require('../../../src/modules/timeSlot/timeSlot.service');
const router = require('../../../src/modules/timeSlot/timeSlot.routes');

const BASE = '/api/v1/time-slots';
const ROLES = ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'];
const NOT_ADMIN = ROLES.filter((r) => r !== 'ADMIN');

function userOf(role) {
  return { accountId: ROLES.indexOf(role) + 1, role, personId: 100, fullName: 'Test User', branchId: 1, branchName: 'Branch 1' };
}

// ---- sends a fake request through the router ----
// Resolves with the fake response, or with { matched: false } when no route answered.
// Rejects with the error that a middleware or handler passed to next().
function send(method, url, opts = {}) {
  const { role = 'ADMIN', body, lang } = opts;
  const req = { method, url, originalUrl: BASE + url, baseUrl: BASE, headers: {}, body, query: {}, lang };
  if (role) req.user = userOf(role);
  return new Promise((resolve, reject) => {
    const res = {
      matched: true,
      statusCode: 200,
      headers: {},
      body: undefined,
      ended: false,
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(name, value) {
        this.headers[name.toLowerCase()] = value;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
      end() {
        this.ended = true;
        resolve(this);
        return this;
      },
    };
    router.handle(req, res, (err) => (err ? reject(err) : resolve({ matched: false })));
  });
}

/** Replaces one service function and returns its mock (calls, callCount). */
function fakeService(name, impl) {
  useFakes(service, { [name]: impl });
  return service[name].mock;
}

/** Asserts a 422 VALIDATION_ERROR and checks the fields (and codes / messages) in its details. */
async function rejectsWithDetails(promise, expected) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.name, 'AppError');
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    for (const { field, code, message } of expected) {
      const detail = err.details.find((d) => d.field === field);
      assert.ok(detail, `expected a detail for field "${field}", got ${JSON.stringify(err.details)}`);
      if (code) assert.equal(detail.code, code);
      if (message) assert.equal(detail.message, message);
    }
    return true;
  });
}

const slot = (id, startTime = '07:00', endTime = '08:00') => ({ timeSlotId: id, startTime, endTime, isUsed: false });
const overlap = () => conflict('TIME_SLOT_OVERLAP', msg('a', 'The time slot overlaps another time slot.'));
const inUse = () => conflict('IN_USE', msg('a', 'The time slot is in use and cannot be changed or deleted.'));

afterEach(() => {
  restoreFakes();
});

describe('timeSlot.routes exports', () => {
  it('exports one Express router', () => {
    assert.equal(typeof router, 'function');
    assert.equal(typeof router.handle, 'function');
  });

  it('has no GET handler, so GET /time-slots falls through to the booking module', async () => {
    const res = await send('GET', '/', { role: 'MEMBER' });
    assert.equal(res.matched, false);
  });

  it('has no GET handler for one time slot either', async () => {
    const res = await send('GET', '/3');
    assert.equal(res.matched, false);
  });

  it('does not answer a path that no route declares', async () => {
    const res = await send('POST', '/3/unknown', { body: { startTime: '07:00', endTime: '08:00' } });
    assert.equal(res.matched, false);
  });
});

describe('POST /time-slots (createTimeSlot)', () => {
  it('UC 2.24: creates a time slot for the Admin with 201 and a Location header', async () => {
    const calls = fakeService('createTimeSlot', async (b) => ({ timeSlotId: 12, ...b, isUsed: false }));
    const res = await send('POST', '/', { body: { startTime: '07:00', endTime: '08:00' } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, '/api/v1/time-slots/12');
    assert.deepEqual(res.body, { data: slot(12) });
    assert.equal(calls.callCount(), 1);
    assert.deepEqual(calls.calls[0].arguments, [{ startTime: '07:00', endTime: '08:00' }]);
  });

  it('UC 2.24: strips unknown keys before the service sees the body', async () => {
    const calls = fakeService('createTimeSlot', async (b) => ({ timeSlotId: 1, ...b, isUsed: false }));
    await send('POST', '/', { body: { startTime: '09:00', endTime: '10:00', timeSlotId: 99, isUsed: true } });
    assert.deepEqual(calls.calls[0].arguments, [{ startTime: '09:00', endTime: '10:00' }]);
  });

  it('UC 2.24: accepts the edge times 00:00 and 23:59', async () => {
    const calls = fakeService('createTimeSlot', async (b) => ({ timeSlotId: 1, ...b }));
    const res = await send('POST', '/', { body: { startTime: '00:00', endTime: '23:59' } });
    // The one-hour rule (OCC-01) is checked by the service, not by the route schema.
    assert.equal(res.statusCode, 201);
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.24: answers 401 UNAUTHENTICATED to an anonymous caller', async () => {
    const calls = fakeService('createTimeSlot', async () => slot(1));
    await rejectsWith(send('POST', '/', { role: null, body: { startTime: '07:00', endTime: '08:00' } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: only lets the Admin create a time slot, not even a Branch Manager', async () => {
    const calls = fakeService('createTimeSlot', async () => slot(1));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('POST', '/', { role, body: { startTime: '07:00', endTime: '08:00' } }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: checks the role before the body', async () => {
    await rejectsWith(send('POST', '/', { role: 'RECEPTIONIST', body: {} }), 403, 'FORBIDDEN');
    await rejectsWith(send('POST', '/', { role: null, body: {} }), 401, 'UNAUTHENTICATED');
  });

  it('UC 2.24: reports both missing times of an empty body with 422', async () => {
    const calls = fakeService('createTimeSlot', async () => slot(1));
    await rejectsWithDetails(send('POST', '/', { body: {} }), [
      { field: 'startTime', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
      { field: 'endTime', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: treats a missing body as an empty one', async () => {
    await rejectsWithDetails(send('POST', '/', {}), [{ field: 'startTime' }, { field: 'endTime' }]);
  });

  it('UC 2.24: rejects a time that is not a string with 422 INVALID_TYPE', async () => {
    await rejectsWithDetails(send('POST', '/', { body: { startTime: 700, endTime: '08:00' } }), [
      { field: 'startTime', code: 'INVALID_TYPE', message: 'Sai kiểu dữ liệu.' },
    ]);
  });

  it('UC 2.24: rejects a time that is not HH:mm with 422 and the English rule text', async () => {
    const calls = fakeService('createTimeSlot', async () => slot(1));
    for (const bad of ['7:00', '24:00', '23:60', '0700', '07:00:00', ' 07:00', '']) {
      await rejectsWithDetails(send('POST', '/', { body: { startTime: bad, endTime: '08:00' }, lang: 'en' }), [
        { field: 'startTime', code: 'INVALID_FORMAT', message: 'Use the format HH:mm.' },
      ]);
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: gives the Vietnamese text of the time format by default', async () => {
    await rejectsWithDetails(send('POST', '/', { body: { startTime: '07:00', endTime: '25:00' } }), [
      { field: 'endTime', code: 'INVALID_FORMAT', message: 'Giờ phải có dạng HH:mm.' },
    ]);
  });

  it('UC 2.24: OCC-01: passes the 422 of the service for a start after the end on', async () => {
    fakeService('createTimeSlot', async () => {
      throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE', message: msg('a', 'The start time must be before the end time.') }]);
    });
    await rejectsWith(send('POST', '/', { body: { startTime: '09:00', endTime: '08:00' } }), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.24: passes 409 DUPLICATE_VALUE of a used start time on', async () => {
    fakeService('createTimeSlot', async () => {
      throw new AppError(409, 'DUPLICATE_VALUE', msg('a', 'Another time slot starts at this time.'));
    });
    await rejectsWith(send('POST', '/', { body: { startTime: '07:00', endTime: '08:00' } }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.24: OCC-01: passes 409 TIME_SLOT_OVERLAP of the service on', async () => {
    fakeService('createTimeSlot', async () => {
      throw overlap();
    });
    await rejectsWith(send('POST', '/', { body: { startTime: '07:30', endTime: '08:30' } }), 409, 'TIME_SLOT_OVERLAP');
  });

  it('UC 2.24: passes a mapped SQL error of the service on', async () => {
    fakeService('createTimeSlot', async () => {
      throw dbError(2627);
    });
    await rejectsWith(send('POST', '/', { body: { startTime: '07:00', endTime: '08:00' } }), 409, 'DUPLICATE_VALUE');
  });
});

describe('PATCH /time-slots/:timeSlotId (updateTimeSlot)', () => {
  it('UC 2.24: updates both times with the id converted to a number', async () => {
    const calls = fakeService('updateTimeSlot', async (id, b) => ({ timeSlotId: id, ...b, isUsed: false }));
    const res = await send('PATCH', '/4', { body: { startTime: '10:00', endTime: '11:00' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: slot(4, '10:00', '11:00') });
    assert.deepEqual(calls.calls[0].arguments, [4, { startTime: '10:00', endTime: '11:00' }]);
  });

  it('UC 2.24: accepts only the start time; the service keeps the stored end time', async () => {
    const calls = fakeService('updateTimeSlot', async (id, b) => ({ timeSlotId: id, ...b }));
    const res = await send('PATCH', '/4', { body: { startTime: '10:00' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [4, { startTime: '10:00' }]);
  });

  it('UC 2.24: accepts only the end time and strips unknown keys', async () => {
    const calls = fakeService('updateTimeSlot', async (id, b) => ({ timeSlotId: id, ...b }));
    await send('PATCH', '/4', { body: { endTime: '11:00', isUsed: false } });
    assert.deepEqual(calls.calls[0].arguments, [4, { endTime: '11:00' }]);
  });

  it('UC 2.24: rejects an empty body with "Send at least one field."', async () => {
    const calls = fakeService('updateTimeSlot', async () => slot(4));
    await rejectsWithDetails(send('PATCH', '/4', { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one field.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: rejects a body with only unknown keys, because they are stripped', async () => {
    await rejectsWithDetails(send('PATCH', '/4', { body: { isUsed: true } }), [
      { field: '', message: 'Cần gửi ít nhất một thông tin.' },
    ]);
  });

  it('UC 2.24: rejects a missing body like an empty one', async () => {
    await rejectsWithDetails(send('PATCH', '/4', {}), [{ field: '', code: 'INVALID_VALUE' }]);
  });

  it('UC 2.24: applies the HH:mm rule of POST', async () => {
    await rejectsWithDetails(send('PATCH', '/4', { body: { startTime: '7:00', endTime: '24:00' }, lang: 'en' }), [
      { field: 'startTime', code: 'INVALID_FORMAT', message: 'Use the format HH:mm.' },
      { field: 'endTime', code: 'INVALID_FORMAT', message: 'Use the format HH:mm.' },
    ]);
  });

  it('UC 2.24: rejects an id that is not a number with 422', async () => {
    const calls = fakeService('updateTimeSlot', async () => slot(1));
    await rejectsWithDetails(send('PATCH', '/abc', { body: { startTime: '07:00' } }), [{ field: 'timeSlotId', code: 'INVALID_TYPE' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: rejects an id that is not positive or not an integer with 422', async () => {
    await rejectsWithDetails(send('PATCH', '/0', { body: { startTime: '07:00' } }), [{ field: 'timeSlotId', code: 'OUT_OF_RANGE' }]);
    await rejectsWithDetails(send('PATCH', '/-2', { body: { startTime: '07:00' } }), [{ field: 'timeSlotId', code: 'OUT_OF_RANGE' }]);
    await rejectsWithDetails(send('PATCH', '/1.5', { body: { startTime: '07:00' } }), [{ field: 'timeSlotId' }]);
  });

  it('UC 2.24: reports a bad id and a bad body together', async () => {
    await rejectsWithDetails(send('PATCH', '/0', { body: {} }), [{ field: 'timeSlotId' }, { field: '' }]);
  });

  it('UC 2.24: only lets the Admin update a time slot', async () => {
    const calls = fakeService('updateTimeSlot', async () => slot(4));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('PATCH', '/4', { role, body: { startTime: '07:00' } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('PATCH', '/4', { role: null, body: { startTime: '07:00' } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: checks the role before the id and the body', async () => {
    await rejectsWith(send('PATCH', '/abc', { role: 'PT', body: {} }), 403, 'FORBIDDEN');
  });

  it('UC 2.24: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('updateTimeSlot', async () => {
      throw notFound('time slot');
    });
    await rejectsWith(send('PATCH', '/99', { body: { startTime: '07:00' } }), 404, 'NOT_FOUND');
  });

  it('UC 2.24: OCC-01: passes 409 IN_USE of a used time slot on', async () => {
    fakeService('updateTimeSlot', async () => {
      throw inUse();
    });
    await rejectsWith(send('PATCH', '/4', { body: { startTime: '07:00' } }), 409, 'IN_USE');
  });

  it('UC 2.24: OCC-01: passes 409 TIME_SLOT_OVERLAP and the one-hour 422 of the service on', async () => {
    fakeService('updateTimeSlot', async () => {
      throw overlap();
    });
    await rejectsWith(send('PATCH', '/4', { body: { startTime: '07:30' } }), 409, 'TIME_SLOT_OVERLAP');
    restoreFakes();
    fakeService('updateTimeSlot', async () => {
      throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE', message: msg('a', 'A time slot lasts exactly one hour (OCC-01).') }]);
    });
    await rejectsWith(send('PATCH', '/4', { body: { endTime: '09:30' } }), 422, 'VALIDATION_ERROR');
  });
});

describe('DELETE /time-slots/:timeSlotId (deleteTimeSlot)', () => {
  it('UC 2.24: deletes an unused time slot with 204 and no body', async () => {
    const calls = fakeService('deleteTimeSlot', async () => undefined);
    const res = await send('DELETE', '/6');
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
    assert.deepEqual(calls.calls[0].arguments, [6]);
  });

  it('UC 2.24: ignores a body sent with DELETE', async () => {
    const calls = fakeService('deleteTimeSlot', async () => undefined);
    const res = await send('DELETE', '/6', { body: { anything: 1 } });
    assert.equal(res.statusCode, 204);
    assert.deepEqual(calls.calls[0].arguments, [6]);
  });

  it('UC 2.24: rejects a bad id with 422', async () => {
    const calls = fakeService('deleteTimeSlot', async () => undefined);
    await rejectsWithDetails(send('DELETE', '/abc'), [{ field: 'timeSlotId', code: 'INVALID_TYPE' }]);
    await rejectsWithDetails(send('DELETE', '/0'), [{ field: 'timeSlotId', code: 'OUT_OF_RANGE' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: only lets the Admin delete a time slot', async () => {
    const calls = fakeService('deleteTimeSlot', async () => undefined);
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('DELETE', '/6', { role }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('DELETE', '/6', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('deleteTimeSlot', async () => {
      throw notFound('time slot');
    });
    await rejectsWith(send('DELETE', '/99'), 404, 'NOT_FOUND');
  });

  it('UC 2.24: OCC-01: passes 409 IN_USE of a used time slot on', async () => {
    fakeService('deleteTimeSlot', async () => {
      throw inUse();
    });
    await rejectsWith(send('DELETE', '/6'), 409, 'IN_USE');
  });

  it('UC 2.24: passes a mapped SQL error of the service on', async () => {
    fakeService('deleteTimeSlot', async () => {
      throw dbError(547);
    });
    await rejectsWith(send('DELETE', '/6'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});
