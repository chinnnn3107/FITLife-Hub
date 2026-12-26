'use strict';
// Unit tests of src/modules/bodyMeasurement/bodyMeasurement.routes.js
// (API Contract v1.2, Section 4.14; UC 2.50, 2.51; BOD-01 to BOD-05).
// Each test sends a fake request through the router. The real requireRole, validate and controller code
// runs; the body measurement service is a fake, so no database, mail server or network is used.
// The router does not authenticate by itself: attachUser in app.js sets req.user from the token, so the
// tests set req.user directly (no user = an anonymous visitor).
const { describe, it, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// bodyMeasurement.repository destructures query when it loads. Replace it before anything else of src/ is
// required, so that nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const { AppError, msg, notFound, forbidden, validation } = require('../../../src/shared/errors');
const service = require('../../../src/modules/bodyMeasurement/bodyMeasurement.service');
const router = require('../../../src/modules/bodyMeasurement/bodyMeasurement.routes');

const BASE = '/api/v1/members';
const ROLES = ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'];
const READERS = ['MEMBER', 'RECEPTIONIST', 'PT'];
const NOT_READERS = ROLES.filter((r) => !READERS.includes(r));
const NOT_RECEPTIONIST = ROLES.filter((r) => r !== 'RECEPTIONIST');

const DAY = '2026-11-15';

function userOf(role) {
  return { accountId: ROLES.indexOf(role) + 1, role, personId: 100, fullName: 'Test User', branchId: 1, branchName: 'Branch 1' };
}

// ---- sends a fake request through the router ----
// Resolves with the fake response, or with { matched: false } when no route answered.
// Rejects with the error that a middleware or handler passed to next().
function send(method, url, opts = {}) {
  const { role = 'RECEPTIONIST', body, query = {}, lang } = opts;
  const req = { method, url, originalUrl: BASE + url, baseUrl: BASE, headers: {}, body, query, lang };
  if (role) req.user = userOf(role);
  return new Promise((resolve, reject) => {
    const res = {
      matched: true,
      statusCode: 200,
      headers: {},
      body: undefined,
      ended: false,
      req,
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

// BOD-02: the error the service throws for a second measurement on the same day.
function alreadyMeasuredToday(measureDate) {
  return new AppError(
    409,
    'ALREADY_MEASURED_TODAY',
    msg('Hội viên đã được đo hôm nay. Hãy sửa số đo của hôm nay.', 'The member already has a measurement today. Correct the measurement of today.'),
    [{ measureDate }],
  );
}

const fullValues = () => ({ weight: 70.5, height: 172, waistSize: 80, bodyFatPercent: 18.5, muscleMass: 32 });
const requiredValues = () => ({ weight: 70.5, height: 172 });
const measurementOf = (values) => ({ measureDate: DAY, ...values, bmi: 23.8, changeSinceFirst: {} });

afterEach(() => {
  restoreFakes();
});

describe('bodyMeasurement.routes exports', () => {
  it('exports one Express router', () => {
    assert.equal(typeof router, 'function');
    assert.equal(typeof router.handle, 'function');
  });

  it('has no DELETE route for a measurement', async () => {
    const res = await send('DELETE', `/5/body-measurements/${DAY}`);
    assert.equal(res.matched, false);
  });

  it('has no PUT route for a measurement', async () => {
    const res = await send('PUT', `/5/body-measurements/${DAY}`, { body: fullValues() });
    assert.equal(res.matched, false);
  });

  it('has no GET route for one measurement date', async () => {
    const res = await send('GET', `/5/body-measurements/${DAY}`);
    assert.equal(res.matched, false);
  });

  it('does not answer a path that no route declares', async () => {
    const res = await send('GET', '/5/unknown');
    assert.equal(res.matched, false);
  });
});

describe('GET /:memberId/body-measurements (listMeasurements)', () => {
  it('UC 2.51: returns the list with 200 and passes the user, the numeric id and the period', async () => {
    const list = [measurementOf(fullValues())];
    const calls = fakeService('listMeasurements', async () => list);
    const res = await send('GET', '/5/body-measurements', { role: 'RECEPTIONIST' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: list });
    const [user, memberId, period] = calls.calls[0].arguments;
    assert.equal(user.role, 'RECEPTIONIST');
    assert.equal(memberId, 5);
    assert.deepEqual(period, {});
  });

  it('UC 2.51: a Member reads their own measurements with "me", passed on as the text me', async () => {
    const calls = fakeService('listMeasurements', async () => []);
    const res = await send('GET', '/me/body-measurements', { role: 'MEMBER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [] });
    assert.equal(calls.calls[0].arguments[1], 'me');
    assert.equal(calls.calls[0].arguments[0].role, 'MEMBER');
  });

  it('UC 2.51: passes from and to and drops unknown query keys', async () => {
    const calls = fakeService('listMeasurements', async () => []);
    await send('GET', '/5/body-measurements', { query: { from: '2026-10-01', to: '2026-11-30', page: '2' } });
    assert.deepEqual(calls.calls[0].arguments[2], { from: '2026-10-01', to: '2026-11-30' });
  });

  it('UC 2.51: from alone and to alone are accepted', async () => {
    const calls = fakeService('listMeasurements', async () => []);
    await send('GET', '/5/body-measurements', { query: { from: '2026-10-01' } });
    await send('GET', '/5/body-measurements', { query: { to: '2026-10-01' } });
    assert.deepEqual(calls.calls[0].arguments[2], { from: '2026-10-01' });
    assert.deepEqual(calls.calls[1].arguments[2], { to: '2026-10-01' });
  });

  it('UC 2.51: a period of one day (from equal to to) is accepted', async () => {
    const calls = fakeService('listMeasurements', async () => []);
    const res = await send('GET', '/5/body-measurements', { query: { from: DAY, to: DAY } });
    assert.equal(res.statusCode, 200);
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.51: rejects from after to with 422 on the field to', async () => {
    const calls = fakeService('listMeasurements', async () => []);
    await rejectsWithDetails(send('GET', '/5/body-measurements', { query: { from: '2026-11-30', to: '2026-11-01' }, lang: 'en' }), [
      { field: 'to', code: 'INVALID_VALUE', message: 'from must not be after to.' },
    ]);
    await rejectsWithDetails(send('GET', '/5/body-measurements', { query: { from: '2026-11-30', to: '2026-11-01' } }), [
      { field: 'to', message: 'Ngày bắt đầu không được sau ngày kết thúc.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.51: rejects a date that is not yyyy-MM-dd with 422 INVALID_FORMAT', async () => {
    await rejectsWithDetails(send('GET', '/5/body-measurements', { query: { from: '15-11-2026', to: '2026-13-01' } }), [
      { field: 'from', code: 'INVALID_FORMAT' },
      { field: 'to', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.51: rejects a member id that is neither me nor a positive integer with 422', async () => {
    const calls = fakeService('listMeasurements', async () => []);
    for (const bad of ['abc', '0', '-3', '1.5', 'ME']) {
      await rejectsWithDetails(send('GET', `/${bad}/body-measurements`, { role: 'MEMBER' }), [{ field: 'memberId' }]);
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.51: reports a bad member id and a bad period together', async () => {
    await rejectsWithDetails(send('GET', '/abc/body-measurements', { query: { from: 'x' } }), [
      { field: 'memberId' },
      { field: 'from' },
    ]);
  });

  it('UC 2.51: lets the Member, the Receptionist and the PT read', async () => {
    fakeService('listMeasurements', async () => []);
    for (const role of READERS) {
      assert.equal((await send('GET', '/5/body-measurements', { role })).statusCode, 200, role);
    }
  });

  it('UC 2.51: answers 403 FORBIDDEN to the Instructor, the Branch Manager and the Admin', async () => {
    // The Admin is let in only when BRANCH_MANAGER is listed; this route does not list it.
    const calls = fakeService('listMeasurements', async () => []);
    for (const role of NOT_READERS) {
      await rejectsWith(send('GET', '/5/body-measurements', { role }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.51: answers 401 UNAUTHENTICATED to a visitor, before the validation', async () => {
    const calls = fakeService('listMeasurements', async () => []);
    await rejectsWith(send('GET', '/abc/body-measurements', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.51: checks the role before the query', async () => {
    await rejectsWith(send('GET', '/5/body-measurements', { role: 'ADMIN', query: { from: 'x' } }), 403, 'FORBIDDEN');
  });

  it('UC 2.51: passes 403 FORBIDDEN of the service on (a Member reading another member)', async () => {
    fakeService('listMeasurements', async () => {
      throw forbidden();
    });
    await rejectsWith(send('GET', '/9/body-measurements', { role: 'MEMBER' }), 403, 'FORBIDDEN');
  });

  it('UC 2.51: passes 404 NOT_FOUND of the service on (unknown member or PT without appointment)', async () => {
    fakeService('listMeasurements', async () => {
      throw notFound('member');
    });
    await rejectsWith(send('GET', '/9/body-measurements', { role: 'PT' }), 404, 'NOT_FOUND');
  });

  it('UC 2.51: passes a database error of the service on', async () => {
    fakeService('listMeasurements', async () => {
      throw dbError(547);
    });
    await rejectsWith(send('GET', '/5/body-measurements'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('POST /:memberId/body-measurements (recordToday)', () => {
  it('UC 2.50: records the measurement of today with 201 and a Location header naming the date', async () => {
    const calls = fakeService('recordToday', async (_id, b) => measurementOf(b));
    const res = await send('POST', '/5/body-measurements', { body: fullValues() });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, `/api/v1/members/5/body-measurements/${DAY}`);
    assert.deepEqual(res.body, { data: measurementOf(fullValues()) });
    assert.deepEqual(calls.calls[0].arguments, [5, fullValues()]);
  });

  it('UC 2.50: only weight and height are required; the optional values may be left out', async () => {
    const calls = fakeService('recordToday', async (_id, b) => measurementOf(b));
    const res = await send('POST', '/5/body-measurements', { body: requiredValues() });
    assert.equal(res.statusCode, 201);
    assert.deepEqual(calls.calls[0].arguments, [5, requiredValues()]);
  });

  it('UC 2.50: the optional values may be null', async () => {
    const calls = fakeService('recordToday', async (_id, b) => measurementOf(b));
    const body = { ...requiredValues(), waistSize: null, bodyFatPercent: null, muscleMass: null };
    await send('POST', '/5/body-measurements', { body });
    assert.deepEqual(calls.calls[0].arguments, [5, body]);
  });

  it('UC 2.50: BOD-05: a date or a member id in the body is dropped, the date is always today', async () => {
    const calls = fakeService('recordToday', async (_id, b) => measurementOf(b));
    await send('POST', '/5/body-measurements', { body: { ...requiredValues(), measureDate: '2020-01-01', memberId: 9 } });
    assert.deepEqual(calls.calls[0].arguments, [5, requiredValues()]);
  });

  it('UC 2.50: reports a missing weight and height of an empty body', async () => {
    const calls = fakeService('recordToday', async () => measurementOf({}));
    await rejectsWithDetails(send('POST', '/5/body-measurements', { body: {} }), [
      { field: 'weight', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
      { field: 'height', code: 'INVALID_TYPE' },
    ]);
    await rejectsWithDetails(send('POST', '/5/body-measurements', {}), [{ field: 'weight' }, { field: 'height' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.50: BOD-03: weight and height must be above 0', async () => {
    await rejectsWithDetails(send('POST', '/5/body-measurements', { body: { weight: 0, height: -1 } }), [
      { field: 'weight', code: 'OUT_OF_RANGE', message: 'Phải lớn hơn 0.' },
      { field: 'height', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.50: weight and height may not be null', async () => {
    await rejectsWithDetails(send('POST', '/5/body-measurements', { body: { weight: null, height: null } }), [
      { field: 'weight', code: 'INVALID_TYPE' },
      { field: 'height', code: 'INVALID_TYPE' },
    ]);
  });

  it('UC 2.50: a value sent as text is refused, it is not converted', async () => {
    await rejectsWithDetails(send('POST', '/5/body-measurements', { body: { weight: '70', height: 172 } }), [
      { field: 'weight', code: 'INVALID_TYPE', message: 'Sai kiểu dữ liệu.' },
    ]);
  });

  it('UC 2.50: DECIMAL(5,2): accepts 999.99 and rejects 1000 for each size', async () => {
    const calls = fakeService('recordToday', async (_id, b) => measurementOf(b));
    const top = { weight: 999.99, height: 999.99, waistSize: 999.99, muscleMass: 999.99 };
    assert.equal((await send('POST', '/5/body-measurements', { body: top })).statusCode, 201);
    await rejectsWithDetails(
      send('POST', '/5/body-measurements', { body: { weight: 1000, height: 1000, waistSize: 1000, muscleMass: 1000 } }),
      [
        { field: 'weight', code: 'OUT_OF_RANGE' },
        { field: 'height', code: 'OUT_OF_RANGE' },
        { field: 'waistSize', code: 'OUT_OF_RANGE' },
        { field: 'muscleMass', code: 'OUT_OF_RANGE' },
      ],
    );
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.50: BOD-03: the waist size and the muscle mass must be above 0 when given', async () => {
    await rejectsWithDetails(send('POST', '/5/body-measurements', { body: { ...requiredValues(), waistSize: 0, muscleMass: 0 } }), [
      { field: 'waistSize', code: 'OUT_OF_RANGE' },
      { field: 'muscleMass', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.50: BOD-03: the body fat percent accepts 0 and 100', async () => {
    const calls = fakeService('recordToday', async (_id, b) => measurementOf(b));
    await send('POST', '/5/body-measurements', { body: { ...requiredValues(), bodyFatPercent: 0 } });
    await send('POST', '/5/body-measurements', { body: { ...requiredValues(), bodyFatPercent: 100 } });
    assert.equal(calls.callCount(), 2);
    assert.equal(calls.calls[0].arguments[1].bodyFatPercent, 0);
    assert.equal(calls.calls[1].arguments[1].bodyFatPercent, 100);
  });

  it('UC 2.50: BOD-03: the body fat percent rejects below 0 and above 100', async () => {
    await rejectsWithDetails(send('POST', '/5/body-measurements', { body: { ...requiredValues(), bodyFatPercent: -0.1 } }), [
      { field: 'bodyFatPercent', code: 'OUT_OF_RANGE', message: 'Phải lớn hơn hoặc bằng 0.' },
    ]);
    await rejectsWithDetails(send('POST', '/5/body-measurements', { body: { ...requiredValues(), bodyFatPercent: 100.01 } }), [
      { field: 'bodyFatPercent', code: 'OUT_OF_RANGE', message: 'Phải nhỏ hơn hoặc bằng 100.' },
    ]);
  });

  it('UC 2.50: rejects "me" and a member id that is not a positive integer with 422', async () => {
    const calls = fakeService('recordToday', async () => measurementOf({}));
    await rejectsWithDetails(send('POST', '/me/body-measurements', { body: requiredValues() }), [{ field: 'memberId', code: 'INVALID_TYPE' }]);
    await rejectsWithDetails(send('POST', '/0/body-measurements', { body: requiredValues() }), [{ field: 'memberId', code: 'OUT_OF_RANGE' }]);
    await rejectsWithDetails(send('POST', '/1.5/body-measurements', { body: requiredValues() }), [{ field: 'memberId' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.50: only the Receptionist records a measurement', async () => {
    const calls = fakeService('recordToday', async () => measurementOf({}));
    for (const role of NOT_RECEPTIONIST) {
      await rejectsWith(send('POST', '/5/body-measurements', { role, body: requiredValues() }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('POST', '/5/body-measurements', { role: null, body: requiredValues() }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.50: checks the role before the body', async () => {
    await rejectsWith(send('POST', '/5/body-measurements', { role: 'MEMBER', body: {} }), 403, 'FORBIDDEN');
  });

  it('UC 2.50: BOD-02: passes 409 ALREADY_MEASURED_TODAY of the service on', async () => {
    fakeService('recordToday', async () => {
      throw alreadyMeasuredToday(DAY);
    });
    await rejectsWith(send('POST', '/5/body-measurements', { body: requiredValues() }), 409, 'ALREADY_MEASURED_TODAY');
  });

  it('UC 2.50: BOD-03: passes 422 of the muscle mass check of the service on', async () => {
    fakeService('recordToday', async () => {
      throw validation([{ field: 'muscleMass', code: 'OUT_OF_RANGE' }]);
    });
    await rejectsWithDetails(send('POST', '/5/body-measurements', { body: { weight: 60, height: 170, muscleMass: 60 } }), [
      { field: 'muscleMass', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.50: passes 404 NOT_FOUND of an unknown member on', async () => {
    fakeService('recordToday', async () => {
      throw notFound('member');
    });
    await rejectsWith(send('POST', '/99/body-measurements', { body: requiredValues() }), 404, 'NOT_FOUND');
  });
});

describe('PATCH /:memberId/body-measurements/:measureDate (correct)', () => {
  it('UC 2.50: corrects one value with 200 and passes the numeric id, the date and the values', async () => {
    const calls = fakeService('correct', async (_id, _d, b) => measurementOf({ ...fullValues(), ...b }));
    const res = await send('PATCH', `/5/body-measurements/${DAY}`, { body: { weight: 71 } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: measurementOf({ ...fullValues(), weight: 71 }) });
    assert.deepEqual(calls.calls[0].arguments, [5, DAY, { weight: 71 }]);
  });

  it('UC 2.50: corrects every value together', async () => {
    const calls = fakeService('correct', async (_id, _d, b) => measurementOf(b));
    await send('PATCH', `/5/body-measurements/${DAY}`, { body: fullValues() });
    assert.deepEqual(calls.calls[0].arguments, [5, DAY, fullValues()]);
  });

  it('UC 2.50: null clears an optional value', async () => {
    const calls = fakeService('correct', async (_id, _d, b) => measurementOf(b));
    const body = { waistSize: null, bodyFatPercent: null, muscleMass: null };
    const res = await send('PATCH', `/5/body-measurements/${DAY}`, { body });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [5, DAY, body]);
  });

  it('UC 2.50: weight and height cannot be cleared with null', async () => {
    await rejectsWithDetails(send('PATCH', `/5/body-measurements/${DAY}`, { body: { weight: null, height: null } }), [
      { field: 'weight', code: 'INVALID_TYPE' },
      { field: 'height', code: 'INVALID_TYPE' },
    ]);
  });

  it('UC 2.50: rejects an empty body with "Send at least one value."', async () => {
    const calls = fakeService('correct', async () => measurementOf({}));
    await rejectsWithDetails(send('PATCH', `/5/body-measurements/${DAY}`, { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one value.' },
    ]);
    await rejectsWithDetails(send('PATCH', `/5/body-measurements/${DAY}`, { body: {} }), [
      { field: '', message: 'Cần gửi ít nhất một chỉ số.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.50: rejects a missing body as an empty one', async () => {
    await rejectsWithDetails(send('PATCH', `/5/body-measurements/${DAY}`, {}), [{ field: '', code: 'INVALID_VALUE' }]);
  });

  it('UC 2.50: BOD-05: refuses a body that names the date, so a measurement never moves to another date', async () => {
    const calls = fakeService('correct', async () => measurementOf({}));
    await rejectsWithDetails(send('PATCH', `/5/body-measurements/${DAY}`, { body: { weight: 71, measureDate: '2026-11-16' } }), [
      { field: '', code: 'INVALID_VALUE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.50: BOD-05: refuses a body that names the member, so a measurement never moves to another member', async () => {
    const calls = fakeService('correct', async () => measurementOf({}));
    await rejectsWithDetails(send('PATCH', `/5/body-measurements/${DAY}`, { body: { weight: 71, memberId: 9 } }), [
      { field: '', code: 'INVALID_VALUE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.50: BOD-05: refuses any unknown key instead of dropping it', async () => {
    await rejectsWithDetails(send('PATCH', `/5/body-measurements/${DAY}`, { body: { bmi: 22 } }), [{ field: '' }]);
  });

  it('UC 2.50: BOD-03: applies the value rules of POST', async () => {
    await rejectsWithDetails(
      send('PATCH', `/5/body-measurements/${DAY}`, {
        body: { weight: 0, height: 1000, waistSize: -1, bodyFatPercent: 101, muscleMass: 0 },
      }),
      [
        { field: 'weight', code: 'OUT_OF_RANGE' },
        { field: 'height', code: 'OUT_OF_RANGE' },
        { field: 'waistSize', code: 'OUT_OF_RANGE' },
        { field: 'bodyFatPercent', code: 'OUT_OF_RANGE' },
        { field: 'muscleMass', code: 'OUT_OF_RANGE' },
      ],
    );
  });

  it('UC 2.50: rejects a measure date that is not yyyy-MM-dd with 422 INVALID_FORMAT', async () => {
    const calls = fakeService('correct', async () => measurementOf({}));
    for (const bad of ['15-11-2026', '2026-13-01', '2026-11-15T00:00', 'today']) {
      await rejectsWithDetails(send('PATCH', `/5/body-measurements/${bad}`, { body: { weight: 71 } }), [
        { field: 'measureDate', code: 'INVALID_FORMAT' },
      ]);
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.50: rejects "me" and a member id that is not a positive integer with 422', async () => {
    await rejectsWithDetails(send('PATCH', `/me/body-measurements/${DAY}`, { body: { weight: 71 } }), [{ field: 'memberId', code: 'INVALID_TYPE' }]);
    await rejectsWithDetails(send('PATCH', `/-2/body-measurements/${DAY}`, { body: { weight: 71 } }), [{ field: 'memberId', code: 'OUT_OF_RANGE' }]);
  });

  it('UC 2.50: reports a bad id, a bad date and a bad body together', async () => {
    await rejectsWithDetails(send('PATCH', '/abc/body-measurements/x', { body: {} }), [
      { field: 'memberId' },
      { field: 'measureDate' },
      { field: '' },
    ]);
  });

  it('UC 2.50: only the Receptionist corrects a measurement', async () => {
    const calls = fakeService('correct', async () => measurementOf({}));
    for (const role of NOT_RECEPTIONIST) {
      await rejectsWith(send('PATCH', `/5/body-measurements/${DAY}`, { role, body: { weight: 71 } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('PATCH', `/5/body-measurements/${DAY}`, { role: null, body: { weight: 71 } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.50: checks the role before the body', async () => {
    await rejectsWith(send('PATCH', `/5/body-measurements/${DAY}`, { role: 'PT', body: { measureDate: DAY } }), 403, 'FORBIDDEN');
  });

  it('UC 2.50: passes 404 NOT_FOUND of an unknown measurement on', async () => {
    fakeService('correct', async () => {
      throw notFound('bodyMeasurement');
    });
    await rejectsWith(send('PATCH', `/5/body-measurements/${DAY}`, { body: { weight: 71 } }), 404, 'NOT_FOUND');
  });

  it('UC 2.50: BOD-03: passes 422 of the muscle mass check of the service on', async () => {
    fakeService('correct', async () => {
      throw validation([{ field: 'muscleMass', code: 'OUT_OF_RANGE' }]);
    });
    await rejectsWithDetails(send('PATCH', `/5/body-measurements/${DAY}`, { body: { muscleMass: 90 } }), [
      { field: 'muscleMass', code: 'OUT_OF_RANGE' },
    ]);
  });
});
