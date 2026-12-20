'use strict';
// Unit tests of src/modules/workSchedule/workSchedule.routes.js
// (API Contract v1.2, Table 14: work shifts, UC 2.24; Table 18: work schedules, UC 2.16 and 2.26).
// Each test sends a fake request through one of the two routers. The routers only call requireRole:
// req.user is set by attachUser, which app.js mounts once on /api/v1. So send() first runs the real
// attachUser and then the router, like the app does. The real auth, validate and controller code runs;
// the workSchedule service and the account lookup of the auth middleware are fakes, so no database,
// mail server or network is used.
const { describe, it, beforeEach, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// Many modules destructure query / withTransaction when they load. Replace them before anything else
// of src/ is required, so that nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const jwt = require('jsonwebtoken');
const env = require('../../../src/config/env');
const identityRepository = require('../../../src/modules/identity/identity.repository');
const identityService = require('../../../src/modules/identity/identity.service');
const { passwordFingerprint } = require('../../../src/modules/identity/tokenService');
const { attachUser } = require('../../../src/middleware/auth');
const { AppError, msg, notFound, forbidden, branchScopeViolation, validation } = require('../../../src/shared/errors');
const service = require('../../../src/modules/workSchedule/workSchedule.service');
const routes = require('../../../src/modules/workSchedule/workSchedule.routes');

const { shifts, schedules } = routes;

// ---- fake accounts: one account per role ----
const ACCOUNT_OF_ROLE = { MEMBER: 1, RECEPTIONIST: 2, PT: 3, INSTRUCTOR: 4, BRANCH_MANAGER: 5, ADMIN: 6 };
const ROLE_OF_ACCOUNT = Object.fromEntries(Object.entries(ACCOUNT_OF_ROLE).map(([r, id]) => [id, r]));
const hashOf = (accountId) => 'hash-' + accountId;

function userOf(role) {
  const accountId = ACCOUNT_OF_ROLE[role];
  return { accountId, role, personId: 100 + accountId, fullName: 'Test User', branchId: 1, branchName: 'Branch 1' };
}

function tokenFor(role, extraClaims = {}) {
  const accountId = ACCOUNT_OF_ROLE[role];
  return jwt.sign(
    { sub: String(accountId), role, pwdFp: passwordFingerprint(hashOf(accountId)), ...extraClaims },
    env.jwt.secret,
    { algorithm: 'HS256' },
  );
}

let accountUsable = true;

function installAuthFakes() {
  accountUsable = true;
  useFakes(identityRepository, {
    findAccountById: async (accountId) =>
      ROLE_OF_ACCOUNT[accountId]
        ? { AccountID: accountId, PasswordHash: hashOf(accountId), Role: ROLE_OF_ACCOUNT[accountId] }
        : null,
  });
  useFakes(identityService, {
    isUsable: (row) => Boolean(row) && accountUsable,
    toUser: (row) => userOf(row.Role),
  });
}

// ---- sends a fake request through attachUser and then a router (as app.js mounts them) ----
// Resolves with the fake response, or with { matched: false } when no route answered.
// Rejects with the error that a middleware or handler passed to next().
let logLines = [];

function send(router, baseUrl, method, url, opts = {}) {
  const { role = 'ADMIN', body, query = {}, lang, authorization } = opts;
  const headers = {};
  if (authorization !== undefined) headers.authorization = authorization;
  else if (role) headers.authorization = 'Bearer ' + tokenFor(role);

  const log = {
    info: (fields, text) => logLines.push({ fields, text }),
    warn: () => {},
    error: () => {},
    debug: () => {},
  };
  const req = { method, url, originalUrl: baseUrl + url, baseUrl, headers, body, query, lang, log };
  return new Promise((resolve, reject) => {
    const res = {
      matched: true,
      statusCode: 200,
      headers: {},
      body: undefined,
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
        resolve(this);
        return this;
      },
    };
    const routerDone = (err) => (err ? reject(err) : resolve({ matched: false }));
    Promise.resolve(
      attachUser(req, res, (authErr) => {
        if (authErr) return reject(authErr);
        router.handle(req, res, routerDone);
      }),
    ).catch(reject);
  });
}

const SHIFTS_BASE = '/api/v1/work-shifts';
const SCHEDULES_BASE = '/api/v1/work-schedules';
const toShifts = (method, url, opts) => send(shifts, SHIFTS_BASE, method, url, opts);
const toSchedules = (method, url, opts) => send(schedules, SCHEDULES_BASE, method, url, opts);

/** Replaces one service function and returns its mock (calls, callCount). */
function fakeService(name, impl) {
  useFakes(service, { [name]: impl });
  return service[name].mock;
}

/** Contract error of the work schedule module, as the service throws it. */
function contractError(status, code) {
  return new AppError(status, code, msg(code, code));
}

/** Asserts a 422 VALIDATION_ERROR and checks the fields (and codes, messages) in its details. */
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

beforeEach(() => {
  logLines = [];
  installAuthFakes();
});

afterEach(() => {
  restoreFakes();
});

describe('workSchedule.routes exports', () => {
  it('exports the shifts and schedules routers', () => {
    assert.deepEqual(Object.keys(routes).sort(), ['schedules', 'shifts']);
    for (const router of [shifts, schedules]) assert.equal(typeof router.handle, 'function');
  });

  it('does not answer a path or method that no route declares', async () => {
    assert.equal((await toShifts('PUT', '/1')).matched, false);
    assert.equal((await toSchedules('GET', '/5')).matched, false);
    assert.equal((await toSchedules('DELETE', '/5')).matched, false);
  });
});

describe('authentication on the work schedule routes', () => {
  it('answers 401 UNAUTHENTICATED without a Bearer token', async () => {
    const calls = fakeService('listShifts', async () => []);
    await rejectsWith(toShifts('GET', '/', { role: null }), 401, 'UNAUTHENTICATED');
    await rejectsWith(toSchedules('GET', '/', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('answers 401 UNAUTHENTICATED for a token with a bad signature', async () => {
    const forged = jwt.sign({ sub: '6', role: 'ADMIN' }, 'another-secret-with-at-least-32-characters!!');
    await rejectsWith(toShifts('GET', '/', { authorization: 'Bearer ' + forged }), 401, 'UNAUTHENTICATED');
  });

  it('answers 401 TOKEN_EXPIRED for an expired token', async () => {
    const expired = tokenFor('ADMIN', { exp: 1 }); // 1970, always in the past
    await rejectsWith(toShifts('GET', '/', { authorization: 'Bearer ' + expired }), 401, 'TOKEN_EXPIRED');
  });

  it('answers 401 SESSION_REVOKED when the account is no longer usable', async () => {
    accountUsable = false;
    await rejectsWith(toSchedules('GET', '/', { role: 'BRANCH_MANAGER' }), 401, 'SESSION_REVOKED');
  });

  it('checks the role before the request body', async () => {
    // A member with an invalid body gets 403, not 422: requireRole runs before validate.
    await rejectsWith(toShifts('POST', '/', { role: 'MEMBER', body: {} }), 403, 'FORBIDDEN');
  });
});

// ======================= /work-shifts =======================

describe('GET /work-shifts (listShifts)', () => {
  it('UC 2.24: lets every employee role read the shifts, returned without meta', async () => {
    const list = [{ shiftId: 1, shiftName: 'Morning', startTime: '06:00', endTime: '12:00' }];
    for (const role of ['RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      restoreFakes();
      installAuthFakes();
      const calls = fakeService('listShifts', async () => list);
      const res = await toShifts('GET', '/', { role });
      assert.equal(res.statusCode, 200, role);
      assert.deepEqual(res.body, { data: list });
      assert.equal(calls.callCount(), 1);
      assert.deepEqual(calls.calls[0].arguments, []);
    }
  });

  it('UC 2.24: does not let a member read the shifts', async () => {
    const calls = fakeService('listShifts', async () => []);
    await rejectsWith(toShifts('GET', '/', { role: 'MEMBER' }), 403, 'FORBIDDEN');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: listShifts passes an error of the service on', async () => {
    fakeService('listShifts', async () => {
      throw dbError(547);
    });
    await rejectsWith(toShifts('GET', '/', { role: 'PT' }), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('POST /work-shifts (createShift)', () => {
  const body = { shiftName: 'Morning', startTime: '06:00', endTime: '12:00' };

  it('UC 2.24: creates a shift for the Admin with 201 and a Location header', async () => {
    const calls = fakeService('createShift', async (b) => ({ shiftId: 4, ...b }));
    const res = await toShifts('POST', '/', { body: { shiftName: '  Morning  ', startTime: '06:00', endTime: '12:00', extra: 1 } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, SHIFTS_BASE + '/4');
    assert.deepEqual(res.body, { data: { shiftId: 4, ...body } });
    // The name is trimmed and unknown keys are stripped before the service sees the body.
    assert.deepEqual(calls.calls[0].arguments, [body]);
  });

  it('UC 2.24: only lets the Admin create a shift', async () => {
    const calls = fakeService('createShift', async () => ({ shiftId: 1 }));
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toShifts('POST', '/', { role, body }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: reports every missing field of an empty body', async () => {
    const calls = fakeService('createShift', async () => ({ shiftId: 1 }));
    await rejectsWithDetails(toShifts('POST', '/', { body: {} }), [
      { field: 'shiftName', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
      { field: 'startTime', code: 'INVALID_TYPE' },
      { field: 'endTime', code: 'INVALID_TYPE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: rejects a blank shift name with 422', async () => {
    await rejectsWithDetails(toShifts('POST', '/', { body: { ...body, shiftName: '   ' } }), [
      { field: 'shiftName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.24: accepts a shift name of 50 characters and rejects 51', async () => {
    fakeService('createShift', async (b) => ({ shiftId: 1, ...b }));
    const res = await toShifts('POST', '/', { body: { ...body, shiftName: 'a'.repeat(50) } });
    assert.equal(res.statusCode, 201);
    await rejectsWithDetails(toShifts('POST', '/', { body: { ...body, shiftName: 'a'.repeat(51) } }), [
      { field: 'shiftName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.24: rejects times that are not HH:mm with 422', async () => {
    const calls = fakeService('createShift', async () => ({ shiftId: 1 }));
    for (const bad of ['6:00', '24:00', '12:60', '06:00:00', '0600']) {
      await rejectsWithDetails(toShifts('POST', '/', { body: { ...body, startTime: bad }, lang: 'en' }), [
        { field: 'startTime', code: 'INVALID_FORMAT', message: 'Use the format HH:mm.' },
      ]);
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: gives the Vietnamese text of the time format by default', async () => {
    await rejectsWithDetails(toShifts('POST', '/', { body: { ...body, endTime: '25:00' } }), [
      { field: 'endTime', message: 'Giờ phải có dạng HH:mm.' },
    ]);
  });

  it('UC 2.24: accepts the boundary times 00:00 and 23:59', async () => {
    fakeService('createShift', async (b) => ({ shiftId: 2, ...b }));
    const res = await toShifts('POST', '/', { body: { shiftName: 'All day', startTime: '00:00', endTime: '23:59' } });
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.24: startBeforeEnd: rejects a start time after the end time on the endTime field', async () => {
    const calls = fakeService('createShift', async () => ({ shiftId: 1 }));
    await rejectsWithDetails(toShifts('POST', '/', { body: { ...body, startTime: '13:00', endTime: '12:00' }, lang: 'en' }), [
      { field: 'endTime', code: 'INVALID_VALUE', message: 'The start time must be before the end time.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: startBeforeEnd: rejects a start time equal to the end time', async () => {
    await rejectsWithDetails(toShifts('POST', '/', { body: { ...body, startTime: '12:00', endTime: '12:00' } }), [
      { field: 'endTime', message: 'Giờ bắt đầu phải trước giờ kết thúc.' },
    ]);
  });

  it('UC 2.24: ASG-02: passes 409 SHIFT_OVERLAP of the service on', async () => {
    fakeService('createShift', async () => {
      throw contractError(409, 'SHIFT_OVERLAP');
    });
    await rejectsWith(toShifts('POST', '/', { body }), 409, 'SHIFT_OVERLAP');
  });

  it('UC 2.24: ASG-02: passes 422 SHIFT_NOT_ON_SLOT_BOUNDARY of the service on', async () => {
    fakeService('createShift', async () => {
      throw contractError(422, 'SHIFT_NOT_ON_SLOT_BOUNDARY');
    });
    await rejectsWith(toShifts('POST', '/', { body }), 422, 'SHIFT_NOT_ON_SLOT_BOUNDARY');
  });

  it('UC 2.24: ASG-02: passes a duplicate shift name on as 409 DUPLICATE_VALUE', async () => {
    fakeService('createShift', async () => {
      throw dbError(2627);
    });
    await rejectsWith(toShifts('POST', '/', { body }), 409, 'DUPLICATE_VALUE');
  });
});

describe('PATCH /work-shifts/:shiftId (updateShift)', () => {
  it('UC 2.24: updates a shift with the id converted to a number', async () => {
    const calls = fakeService('updateShift', async (id, b) => ({ shiftId: id, ...b }));
    const res = await toShifts('PATCH', '/5', { body: { shiftName: ' Evening ', startTime: '18:00', endTime: '22:00' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { shiftId: 5, shiftName: 'Evening', startTime: '18:00', endTime: '22:00' } });
    assert.deepEqual(calls.calls[0].arguments, [5, { shiftName: 'Evening', startTime: '18:00', endTime: '22:00' }]);
  });

  it('UC 2.24: accepts a body with only one field', async () => {
    const calls = fakeService('updateShift', async (id, b) => ({ shiftId: id, ...b }));
    await toShifts('PATCH', '/5', { body: { shiftName: 'Late' } });
    await toShifts('PATCH', '/5', { body: { endTime: '23:00' } });
    assert.deepEqual(calls.calls[0].arguments, [5, { shiftName: 'Late' }]);
    assert.deepEqual(calls.calls[1].arguments, [5, { endTime: '23:00' }]);
  });

  it('UC 2.24: startBeforeEnd: does not compare a single time; the service checks it against the stored shift', async () => {
    const calls = fakeService('updateShift', async (id, b) => ({ shiftId: id, ...b }));
    const res = await toShifts('PATCH', '/5', { body: { startTime: '23:00' } });
    assert.equal(res.statusCode, 200);
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.24: hasAtLeastOneField: rejects an empty body with 422', async () => {
    const calls = fakeService('updateShift', async () => ({}));
    await rejectsWithDetails(toShifts('PATCH', '/5', { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one field.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: hasAtLeastOneField: counts only known fields, so a body of unknown keys is rejected', async () => {
    await rejectsWithDetails(toShifts('PATCH', '/5', { body: { color: 'red' } }), [
      { field: '', message: 'Cần gửi ít nhất một thông tin.' },
    ]);
  });

  it('UC 2.24: startBeforeEnd: rejects both times sent with the start after the end', async () => {
    await rejectsWithDetails(toShifts('PATCH', '/5', { body: { startTime: '12:00', endTime: '06:00' } }), [
      { field: 'endTime', code: 'INVALID_VALUE' },
    ]);
  });

  it('UC 2.24: rejects a blank name and a bad time with 422', async () => {
    await rejectsWithDetails(toShifts('PATCH', '/5', { body: { shiftName: ' ', startTime: '9:00' } }), [
      { field: 'shiftName', code: 'OUT_OF_RANGE' },
      { field: 'startTime', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.24: rejects a shift id that is not a positive integer with 422', async () => {
    const calls = fakeService('updateShift', async () => ({}));
    await rejectsWithDetails(toShifts('PATCH', '/abc', { body: { shiftName: 'X' } }), [{ field: 'shiftId', code: 'INVALID_TYPE' }]);
    await rejectsWithDetails(toShifts('PATCH', '/0', { body: { shiftName: 'X' } }), [{ field: 'shiftId', code: 'OUT_OF_RANGE' }]);
    await rejectsWithDetails(toShifts('PATCH', '/1.5', { body: { shiftName: 'X' } }), [{ field: 'shiftId' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: reports a bad id and a bad body together', async () => {
    await rejectsWithDetails(toShifts('PATCH', '/-1', { body: {} }), [{ field: 'shiftId' }, { field: '' }]);
  });

  it('UC 2.24: only lets the Admin update a shift', async () => {
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toShifts('PATCH', '/5', { role, body: { shiftName: 'X' } }), 403, 'FORBIDDEN');
    }
  });

  it('UC 2.24: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('updateShift', async () => {
      throw notFound('workShift');
    });
    await rejectsWith(toShifts('PATCH', '/99', { body: { shiftName: 'X' } }), 404, 'NOT_FOUND');
  });

  it('UC 2.24: passes 409 IN_USE of the service on', async () => {
    fakeService('updateShift', async () => {
      throw contractError(409, 'IN_USE');
    });
    await rejectsWith(toShifts('PATCH', '/5', { body: { shiftName: 'X' } }), 409, 'IN_USE');
  });

  it('UC 2.24: passes the 422 of the service for a single time that crosses the stored one', async () => {
    fakeService('updateShift', async () => {
      throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE', message: 'x' }]);
    });
    await rejectsWith(toShifts('PATCH', '/5', { body: { startTime: '23:00' } }), 422, 'VALIDATION_ERROR');
  });
});

describe('DELETE /work-shifts/:shiftId (deleteShift)', () => {
  it('UC 2.24: deletes a shift with 204 and no body', async () => {
    const calls = fakeService('deleteShift', async () => undefined);
    const res = await toShifts('DELETE', '/7');
    assert.equal(res.statusCode, 204);
    assert.equal(res.body, undefined);
    assert.deepEqual(calls.calls[0].arguments, [7]);
  });

  it('UC 2.24: only lets the Admin delete a shift', async () => {
    const calls = fakeService('deleteShift', async () => undefined);
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toShifts('DELETE', '/7', { role }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.24: rejects a bad shift id with 422', async () => {
    await rejectsWithDetails(toShifts('DELETE', '/x'), [{ field: 'shiftId', code: 'INVALID_TYPE' }]);
  });

  it('UC 2.24: passes 404 NOT_FOUND and 409 IN_USE of the service on', async () => {
    fakeService('deleteShift', async (id) => {
      if (id === 99) throw notFound('workShift');
      throw contractError(409, 'IN_USE');
    });
    await rejectsWith(toShifts('DELETE', '/99'), 404, 'NOT_FOUND');
    await rejectsWith(toShifts('DELETE', '/7'), 409, 'IN_USE');
  });
});

// ======================= /work-schedules =======================

describe('GET /work-schedules (listSchedules)', () => {
  it('UC 2.16: uses page 1 and pageSize 20 by default and passes the caller', async () => {
    const meta = { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 };
    const calls = fakeService('listSchedules', async () => ({ data: [], meta }));
    const res = await toSchedules('GET', '/', { role: 'PT' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [], meta });
    assert.deepEqual(calls.calls[0].arguments, [{ page: 1, pageSize: 20 }, userOf('PT')]);
  });

  it('UC 2.16: converts the filters of the query string', async () => {
    const calls = fakeService('listSchedules', async () => ({ data: [{ workScheduleId: 1 }], meta: { page: 2 } }));
    const res = await toSchedules('GET', '/', {
      role: 'BRANCH_MANAGER',
      query: {
        page: '2',
        pageSize: '50',
        employeeId: '7',
        branchId: '1',
        from: '2026-03-01',
        to: '2026-03-31',
        status: 'SCHEDULED',
        unknown: 'x',
      },
    });
    assert.deepEqual(res.body, { data: [{ workScheduleId: 1 }], meta: { page: 2 } });
    assert.deepEqual(calls.calls[0].arguments, [
      { page: 2, pageSize: 50, employeeId: 7, branchId: 1, from: '2026-03-01', to: '2026-03-31', status: 'SCHEDULED' },
      userOf('BRANCH_MANAGER'),
    ]);
  });

  it('UC 2.16: accepts every work schedule status of the API', async () => {
    const calls = fakeService('listSchedules', async () => ({ data: [], meta: {} }));
    for (const status of ['SCHEDULED', 'CANCELLED']) {
      await toSchedules('GET', '/', { query: { status } });
    }
    assert.deepEqual(calls.calls.map((c) => c.arguments[0].status), ['SCHEDULED', 'CANCELLED']);
  });

  it('UC 2.16: rejects the database spelling of a status with 422', async () => {
    await rejectsWithDetails(toSchedules('GET', '/', { query: { status: 'Scheduled' } }), [
      { field: 'status', code: 'INVALID_VALUE' },
    ]);
  });

  it('UC 2.16: rejects a date that is not a real yyyy-MM-dd day with 422', async () => {
    const calls = fakeService('listSchedules', async () => ({ data: [], meta: {} }));
    await rejectsWithDetails(toSchedules('GET', '/', { query: { from: '01/03/2026' } }), [{ field: 'from', code: 'INVALID_FORMAT' }]);
    await rejectsWithDetails(toSchedules('GET', '/', { query: { to: '2026-02-30' } }), [{ field: 'to', code: 'INVALID_FORMAT' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.16: accepts 29 February of a leap year', async () => {
    const calls = fakeService('listSchedules', async () => ({ data: [], meta: {} }));
    await toSchedules('GET', '/', { query: { from: '2028-02-29' } });
    assert.equal(calls.calls[0].arguments[0].from, '2028-02-29');
  });

  it('UC 2.16, 2.26: fromNotAfterTo: rejects "from" after "to" on the to field', async () => {
    const calls = fakeService('listSchedules', async () => ({ data: [], meta: {} }));
    await rejectsWithDetails(toSchedules('GET', '/', { query: { from: '2026-03-02', to: '2026-03-01' }, lang: 'en' }), [
      { field: 'to', code: 'INVALID_VALUE', message: '"from" must not be after "to".' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.16, 2.26: fromNotAfterTo: gives the Vietnamese text by default', async () => {
    await rejectsWithDetails(toSchedules('GET', '/', { query: { from: '2026-12-31', to: '2026-01-01' } }), [
      { field: 'to', message: 'Ngày bắt đầu không được sau ngày kết thúc.' },
    ]);
  });

  it('UC 2.16, 2.26: fromNotAfterTo: accepts the same day for "from" and "to", and only one of them', async () => {
    const calls = fakeService('listSchedules', async () => ({ data: [], meta: {} }));
    await toSchedules('GET', '/', { query: { from: '2026-03-01', to: '2026-03-01' } });
    await toSchedules('GET', '/', { query: { from: '2026-03-01' } });
    await toSchedules('GET', '/', { query: { to: '2026-03-01' } });
    assert.equal(calls.callCount(), 3);
  });

  it('UC 2.16: rejects bad ids and paging values with 422', async () => {
    await rejectsWithDetails(
      toSchedules('GET', '/', { query: { employeeId: '0', branchId: 'abc', page: '0', pageSize: '101' } }),
      [
        { field: 'employeeId', code: 'OUT_OF_RANGE' },
        { field: 'branchId', code: 'INVALID_TYPE' },
        { field: 'page', code: 'OUT_OF_RANGE' },
        { field: 'pageSize', code: 'OUT_OF_RANGE' },
      ],
    );
  });

  it('UC 2.16: lets Receptionists, PTs, the Branch Manager and the Admin list schedules', async () => {
    for (const role of ['RECEPTIONIST', 'PT', 'BRANCH_MANAGER', 'ADMIN']) {
      restoreFakes();
      installAuthFakes();
      const calls = fakeService('listSchedules', async () => ({ data: [], meta: {} }));
      const res = await toSchedules('GET', '/', { role });
      assert.equal(res.statusCode, 200, role);
      assert.deepEqual(calls.calls[0].arguments[1], userOf(role));
    }
  });

  it('UC 2.26: does not let an instructor or a member list schedules', async () => {
    const calls = fakeService('listSchedules', async () => ({ data: [], meta: {} }));
    await rejectsWith(toSchedules('GET', '/', { role: 'INSTRUCTOR' }), 403, 'FORBIDDEN');
    await rejectsWith(toSchedules('GET', '/', { role: 'MEMBER' }), 403, 'FORBIDDEN');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.16: passes 403 FORBIDDEN and BRANCH_SCOPE_VIOLATION of the service on', async () => {
    fakeService('listSchedules', async (query) => {
      if (query.employeeId) throw forbidden();
      throw branchScopeViolation();
    });
    await rejectsWith(toSchedules('GET', '/', { role: 'PT', query: { employeeId: '50' } }), 403, 'FORBIDDEN');
    await rejectsWith(toSchedules('GET', '/', { role: 'BRANCH_MANAGER', query: { branchId: '2' } }), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});

describe('POST /work-schedules (createSchedules)', () => {
  const body = { employeeId: 7, workDate: '2026-03-10', shiftIds: [1, 2] };

  it('UC 2.26: creates the schedules for a Branch Manager with 201 and no Location header', async () => {
    const list = [{ workScheduleId: 31 }, { workScheduleId: 32 }];
    const calls = fakeService('createSchedules', async () => list);
    const res = await toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, extra: true } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, undefined);
    assert.deepEqual(res.body, { data: list });
    assert.deepEqual(calls.calls[0].arguments, [body, userOf('BRANCH_MANAGER')]);
  });

  it('UC 2.26: logs who created the schedules of which employee and day', async () => {
    fakeService('createSchedules', async () => []);
    await toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body });
    assert.equal(logLines.length, 1);
    assert.deepEqual(logLines[0].fields, { employeeId: 7, workDate: '2026-03-10', by: ACCOUNT_OF_ROLE.BRANCH_MANAGER });
  });

  it('UC 2.26: coerces ids sent as text', async () => {
    const calls = fakeService('createSchedules', async () => []);
    await toSchedules('POST', '/', { role: 'ADMIN', body: { employeeId: '7', workDate: '2026-03-10', shiftIds: ['1', '3'] } });
    assert.deepEqual(calls.calls[0].arguments[0], { employeeId: 7, workDate: '2026-03-10', shiftIds: [1, 3] });
  });

  it('UC 2.26: lets the Admin create schedules, because BRANCH_MANAGER lets the Admin in', async () => {
    fakeService('createSchedules', async () => []);
    const res = await toSchedules('POST', '/', { role: 'ADMIN', body });
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.26: does not let other roles create schedules', async () => {
    const calls = fakeService('createSchedules', async () => []);
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR']) {
      await rejectsWith(toSchedules('POST', '/', { role, body }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.26: reports every missing field of an empty body', async () => {
    const calls = fakeService('createSchedules', async () => []);
    await rejectsWithDetails(toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: {} }), [
      { field: 'employeeId', code: 'INVALID_TYPE' },
      { field: 'workDate', code: 'INVALID_TYPE' },
      { field: 'shiftIds', code: 'INVALID_TYPE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.26: rejects a work date that is not a real yyyy-MM-dd day with 422', async () => {
    await rejectsWithDetails(toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, workDate: '2026/03/10' } }), [
      { field: 'workDate', code: 'INVALID_FORMAT' },
    ]);
    await rejectsWithDetails(toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, workDate: '2026-04-31' } }), [
      { field: 'workDate', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.26: needs between 1 and 10 shifts', async () => {
    const calls = fakeService('createSchedules', async () => []);
    await rejectsWithDetails(toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, shiftIds: [] } }), [
      { field: 'shiftIds', code: 'OUT_OF_RANGE', message: 'Phải có ít nhất 1 mục.' },
    ]);
    const eleven = Array.from({ length: 11 }, (_, i) => i + 1);
    await rejectsWithDetails(toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, shiftIds: eleven } }), [
      { field: 'shiftIds', code: 'OUT_OF_RANGE' },
    ]);
    assert.equal(calls.callCount(), 0);
    const res = await toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, shiftIds: eleven.slice(0, 10) } });
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.26: rejects a shift id that is not positive with the index in the field', async () => {
    await rejectsWithDetails(toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, shiftIds: [1, 0] } }), [
      { field: 'shiftIds.1', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.26: rejects an employee id that is not positive with 422', async () => {
    await rejectsWithDetails(toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, employeeId: -1 } }), [
      { field: 'employeeId', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.26: passes the contract errors of the service on', async () => {
    const cases = [
      [404, 'NOT_FOUND'],
      [409, 'EMPLOYEE_LEFT'],
      [422, 'EMPLOYEE_NOT_SCHEDULABLE'],
      [409, 'NO_BRANCH_ASSIGNMENT'],
      [409, 'SHIFT_OUTSIDE_HOURS'],
      [409, 'SCHEDULE_CONFLICT'],
      [403, 'BRANCH_SCOPE_VIOLATION'],
    ];
    for (const [status, code] of cases) {
      restoreFakes();
      installAuthFakes();
      fakeService('createSchedules', async () => {
        throw contractError(status, code);
      });
      await rejectsWith(toSchedules('POST', '/', { role: 'BRANCH_MANAGER', body }), status, code);
    }
    // No log line is written when the service fails.
    assert.equal(logLines.length, 0);
  });
});

describe('POST /work-schedules/:workScheduleId/cancel (cancelSchedule)', () => {
  const result = { workScheduleId: 9, status: 'CANCELLED', cancelledAppointments: 2, returnedSessions: 2 };

  it('UC 2.26: cancels a schedule for a Branch Manager with 200', async () => {
    const calls = fakeService('cancelSchedule', async () => result);
    const res = await toSchedules('POST', '/9/cancel', { role: 'BRANCH_MANAGER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
    assert.deepEqual(calls.calls[0].arguments, [9, userOf('BRANCH_MANAGER')]);
  });

  it('UC 2.26: logs which schedule was cancelled and by whom', async () => {
    fakeService('cancelSchedule', async () => result);
    await toSchedules('POST', '/9/cancel', { role: 'ADMIN' });
    assert.equal(logLines.length, 1);
    assert.deepEqual(logLines[0].fields, { workScheduleId: 9, by: ACCOUNT_OF_ROLE.ADMIN });
  });

  it('UC 2.26: lets the Admin cancel a schedule', async () => {
    fakeService('cancelSchedule', async () => result);
    const res = await toSchedules('POST', '/9/cancel', { role: 'ADMIN' });
    assert.equal(res.statusCode, 200);
  });

  it('UC 2.26: does not let other roles cancel a schedule', async () => {
    const calls = fakeService('cancelSchedule', async () => result);
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR']) {
      await rejectsWith(toSchedules('POST', '/9/cancel', { role }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.26: rejects a bad schedule id with 422', async () => {
    const calls = fakeService('cancelSchedule', async () => result);
    await rejectsWithDetails(toSchedules('POST', '/abc/cancel', { role: 'BRANCH_MANAGER' }), [
      { field: 'workScheduleId', code: 'INVALID_TYPE' },
    ]);
    await rejectsWithDetails(toSchedules('POST', '/0/cancel', { role: 'BRANCH_MANAGER' }), [
      { field: 'workScheduleId', code: 'OUT_OF_RANGE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.26: ASG-03: passes 409 SCHEDULE_STATE_INVALID for a schedule already cancelled', async () => {
    fakeService('cancelSchedule', async () => {
      throw contractError(409, 'SCHEDULE_STATE_INVALID');
    });
    await rejectsWith(toSchedules('POST', '/9/cancel', { role: 'BRANCH_MANAGER' }), 409, 'SCHEDULE_STATE_INVALID');
    assert.equal(logLines.length, 0);
  });

  it('UC 2.26: passes 404 NOT_FOUND and BRANCH_SCOPE_VIOLATION of the service on', async () => {
    fakeService('cancelSchedule', async (id) => {
      if (id === 99) throw notFound('workSchedule');
      throw branchScopeViolation();
    });
    await rejectsWith(toSchedules('POST', '/99/cancel', { role: 'BRANCH_MANAGER' }), 404, 'NOT_FOUND');
    await rejectsWith(toSchedules('POST', '/9/cancel', { role: 'BRANCH_MANAGER' }), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});
