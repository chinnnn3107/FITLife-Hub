'use strict';
// Unit tests of src/modules/branch/branch.routes.js (API Contract v1.2, Section 4.2; UC 2.6, UC 2.23).
// Each test sends a fake request through the router. The real requireRole, validate and controller code
// runs; the branch service is a fake, so no database, mail server or network is used.
// The router does not authenticate by itself: attachUser in app.js sets req.user from the token, so the
// tests set req.user directly (no user = an anonymous caller).
const { describe, it, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// Many modules destructure query / withTransaction when they load. Replace them before anything else
// of src/ is required, so that nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const { notFound, validation, msg } = require('../../../src/shared/errors');
const service = require('../../../src/modules/branch/branch.service');
const router = require('../../../src/modules/branch/branch.routes');

const BASE = '/api/v1';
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

const validBranch = () => ({
  branchName: 'FITLife District 1',
  phoneNumber: '028 3822 1234',
  address: '12 Le Loi, District 1',
  openTime: '06:00',
  closeTime: '22:00',
  maxCapacity: 200,
});

afterEach(() => {
  restoreFakes();
});

describe('branch.routes exports', () => {
  it('exports one Express router', () => {
    assert.equal(typeof router, 'function');
    assert.equal(typeof router.handle, 'function');
  });

  it('BRA-05: has no route to delete a branch', async () => {
    const res = await send('DELETE', '/branches/1');
    assert.equal(res.matched, false);
  });

  it('does not answer a path that no route declares', async () => {
    const res = await send('GET', '/branches/1/unknown');
    assert.equal(res.matched, false);
  });
});

describe('GET /branches (listBranches)', () => {
  it('UC 2.6: returns the whole list without meta to an anonymous caller', async () => {
    const list = [{ branchId: 1, branchName: 'A' }];
    const calls = fakeService('listBranches', async () => list);
    const res = await send('GET', '/branches', { role: null });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: list });
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.6: lets every role read the branches', async () => {
    fakeService('listBranches', async () => []);
    for (const role of ROLES) {
      const res = await send('GET', '/branches', { role });
      assert.equal(res.statusCode, 200, role);
    }
  });

  it('UC 2.6: passes an error of the service on', async () => {
    fakeService('listBranches', async () => {
      throw dbError(547);
    });
    await rejectsWith(send('GET', '/branches', { role: null }), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('GET /branches/:branchId (getBranch)', () => {
  it('UC 2.6: returns one branch with the id converted to a number', async () => {
    const calls = fakeService('getBranch', async (id) => ({ branchId: id }));
    const res = await send('GET', '/branches/7', { role: null });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { branchId: 7 } });
    assert.deepEqual(calls.calls[0].arguments, [7]);
  });

  it('UC 2.6: rejects an id that is not a number with 422', async () => {
    const calls = fakeService('getBranch', async () => ({}));
    await rejectsWithDetails(send('GET', '/branches/abc', { role: null }), [{ field: 'branchId', code: 'INVALID_TYPE' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.6: rejects an id that is not positive with 422', async () => {
    await rejectsWithDetails(send('GET', '/branches/0', { role: null }), [{ field: 'branchId', code: 'OUT_OF_RANGE' }]);
  });

  it('UC 2.6: rejects an id that is not an integer with 422', async () => {
    await rejectsWithDetails(send('GET', '/branches/1.5', { role: null }), [{ field: 'branchId' }]);
  });

  it('UC 2.6: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('getBranch', async () => {
      throw notFound('branch');
    });
    await rejectsWith(send('GET', '/branches/99', { role: null }), 404, 'NOT_FOUND');
  });
});

describe('POST /branches (createBranch)', () => {
  it('UC 2.23: creates a branch for the Admin with 201 and a Location header', async () => {
    const calls = fakeService('createBranch', async (b) => ({ branchId: 5, ...b }));
    const res = await send('POST', '/branches', {
      body: { ...validBranch(), branchName: '  FITLife District 1  ', maxCapacity: '200', amenityIds: ['3', 4], extra: 'x' },
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, '/api/v1/branches/5');
    const expected = { ...validBranch(), amenityIds: [3, 4] };
    assert.deepEqual(res.body, { data: { branchId: 5, ...expected } });
    // Trimmed, coerced and without unknown keys before the service sees the body.
    assert.deepEqual(calls.calls[0].arguments, [expected]);
  });

  it('UC 2.23: uses an empty amenity list when amenityIds is missing', async () => {
    const calls = fakeService('createBranch', async (b) => ({ branchId: 1, ...b }));
    await send('POST', '/branches', { body: validBranch() });
    assert.deepEqual(calls.calls[0].arguments[0].amenityIds, []);
  });

  it('UC 2.23: answers 401 UNAUTHENTICATED to an anonymous caller', async () => {
    const calls = fakeService('createBranch', async () => ({ branchId: 1 }));
    await rejectsWith(send('POST', '/branches', { role: null, body: validBranch() }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: only lets the Admin create a branch, not even a Branch Manager', async () => {
    const calls = fakeService('createBranch', async () => ({ branchId: 1 }));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('POST', '/branches', { role, body: validBranch() }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: checks the role before the body', async () => {
    await rejectsWith(send('POST', '/branches', { role: 'BRANCH_MANAGER', body: {} }), 403, 'FORBIDDEN');
  });

  it('UC 2.23: reports every missing field of an empty body', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: {} }), [
      { field: 'branchName' },
      { field: 'phoneNumber' },
      { field: 'address' },
      { field: 'openTime' },
      { field: 'closeTime' },
      { field: 'maxCapacity' },
    ]);
  });

  it('UC 2.23: accepts a branch name of 100 characters and rejects 101', async () => {
    fakeService('createBranch', async (b) => ({ branchId: 1, ...b }));
    const ok = await send('POST', '/branches', { body: { ...validBranch(), branchName: 'a'.repeat(100) } });
    assert.equal(ok.statusCode, 201);
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), branchName: 'a'.repeat(101) } }), [
      { field: 'branchName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.23: rejects a blank branch name and a blank address with 422', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), branchName: '   ', address: ' ' } }), [
      { field: 'branchName', code: 'OUT_OF_RANGE' },
      { field: 'address', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.23: rejects an address longer than 255 characters with 422', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), address: 'a'.repeat(256) } }), [
      { field: 'address', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.23: accepts a phone number with spaces, + ( ) . - and trims it', async () => {
    // The 8-15 limit counts every character after trimming (PhoneNumber is VARCHAR(15)),
    // so this value of exactly 15 characters uses every allowed separator.
    const calls = fakeService('createBranch', async (b) => ({ branchId: 1, ...b }));
    const res = await send('POST', '/branches', { body: { ...validBranch(), phoneNumber: '  +84 (28) 38.2-1  ' } });
    assert.equal(res.statusCode, 201);
    assert.equal(calls.calls[0].arguments[0].phoneNumber, '+84 (28) 38.2-1');
  });

  it('UC 2.23: rejects a phone number longer than 15 characters with separators, as it does not fit VARCHAR(15)', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), phoneNumber: '+84 (28) 3822-1234' } }), [
      { field: 'phoneNumber', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.23: rejects a phone number with letters with 422 and the rule text', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), phoneNumber: '0901abc234' }, lang: 'en' }), [
      {
        field: 'phoneNumber',
        code: 'INVALID_FORMAT',
        message: 'Phone number must have 8-15 digits or the characters + ( ) . - and spaces.',
      },
    ]);
  });

  it('UC 2.23: rejects a phone number shorter than 8 or longer than 15 characters', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), phoneNumber: '1234567' } }), [
      { field: 'phoneNumber', code: 'INVALID_FORMAT' },
    ]);
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), phoneNumber: '1234567890123456' } }), [
      { field: 'phoneNumber', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.23: rejects a time that is not HH:mm with 422', async () => {
    for (const bad of ['7:00', '24:00', '23:60', '0600']) {
      await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), openTime: bad }, lang: 'en' }), [
        { field: 'openTime', code: 'INVALID_FORMAT', message: 'Use the format HH:mm.' },
      ]);
    }
  });

  it('UC 2.23: gives the Vietnamese text of the time format by default', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), closeTime: '25:00' } }), [
      { field: 'closeTime', message: 'Giờ phải có dạng HH:mm.' },
    ]);
  });

  it('UC 2.23: accepts 00:00 to 23:59', async () => {
    fakeService('createBranch', async (b) => ({ branchId: 1, ...b }));
    const res = await send('POST', '/branches', { body: { ...validBranch(), openTime: '00:00', closeTime: '23:59' } });
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.23: BRA-02: rejects an opening time after the closing time on closeTime', async () => {
    const calls = fakeService('createBranch', async () => ({ branchId: 1 }));
    await rejectsWithDetails(
      send('POST', '/branches', { body: { ...validBranch(), openTime: '22:00', closeTime: '06:00' }, lang: 'en' }),
      [{ field: 'closeTime', code: 'INVALID_VALUE', message: 'Opening time must be before closing time (BRA-02).' }],
    );
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: BRA-02: rejects an opening time equal to the closing time', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), openTime: '08:00', closeTime: '08:00' } }), [
      { field: 'closeTime', message: 'Giờ mở cửa phải trước giờ đóng cửa (BRA-02).' },
    ]);
  });

  it('UC 2.23: BRA-02: rejects a capacity of 0 and accepts 1', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), maxCapacity: 0 } }), [
      { field: 'maxCapacity', code: 'OUT_OF_RANGE' },
    ]);
    fakeService('createBranch', async (b) => ({ branchId: 1, ...b }));
    const res = await send('POST', '/branches', { body: { ...validBranch(), maxCapacity: 1 } });
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.23: rejects a capacity over 100000 or not an integer with 422', async () => {
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), maxCapacity: 100001 } }), [
      { field: 'maxCapacity', code: 'OUT_OF_RANGE' },
    ]);
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), maxCapacity: 10.5 } }), [
      { field: 'maxCapacity' },
    ]);
  });

  it('UC 2.23: rejects more than 50 amenities and an amenity id that is not positive', async () => {
    await rejectsWithDetails(
      send('POST', '/branches', { body: { ...validBranch(), amenityIds: Array.from({ length: 51 }, (_, i) => i + 1) } }),
      [{ field: 'amenityIds', code: 'OUT_OF_RANGE' }],
    );
    await rejectsWithDetails(send('POST', '/branches', { body: { ...validBranch(), amenityIds: [1, 0] } }), [
      { field: 'amenityIds.1', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.23: BRA-01: passes 409 DUPLICATE_VALUE of the service on', async () => {
    fakeService('createBranch', async () => {
      throw dbError(2627);
    });
    await rejectsWith(send('POST', '/branches', { body: validBranch() }), 409, 'DUPLICATE_VALUE');
  });
});

describe('PATCH /branches/:branchId (updateBranch)', () => {
  it('UC 2.23: updates one field with the id converted to a number', async () => {
    const calls = fakeService('updateBranch', async (id, b) => ({ branchId: id, ...b }));
    const res = await send('PATCH', '/branches/3', { body: { branchName: ' New name ', extra: 1 } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { branchId: 3, branchName: 'New name' } });
    assert.deepEqual(calls.calls[0].arguments, [3, { branchName: 'New name' }]);
  });

  it('UC 2.23: accepts only the amenity list, even an empty one', async () => {
    const calls = fakeService('updateBranch', async (id, b) => ({ branchId: id, ...b }));
    await send('PATCH', '/branches/3', { body: { amenityIds: [] } });
    assert.deepEqual(calls.calls[0].arguments, [3, { amenityIds: [] }]);
  });

  it('UC 2.23: BRA-02: accepts only an opening time; the service compares it with the stored closing time', async () => {
    const calls = fakeService('updateBranch', async (id, b) => ({ branchId: id, ...b }));
    const res = await send('PATCH', '/branches/3', { body: { openTime: '23:00' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [3, { openTime: '23:00' }]);
  });

  it('UC 2.23: BRA-02: rejects an opening time after the closing time when both are sent', async () => {
    await rejectsWithDetails(send('PATCH', '/branches/3', { body: { openTime: '20:00', closeTime: '19:59' } }), [
      { field: 'closeTime', code: 'INVALID_VALUE' },
    ]);
  });

  it('UC 2.23: rejects an empty body with "Send at least one field."', async () => {
    const calls = fakeService('updateBranch', async () => ({}));
    await rejectsWithDetails(send('PATCH', '/branches/3', { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one field.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: rejects a body with only unknown keys, because they are stripped', async () => {
    await rejectsWithDetails(send('PATCH', '/branches/3', { body: { manager: 9 } }), [
      { field: '', message: 'Cần gửi ít nhất một thông tin.' },
    ]);
  });

  it('UC 2.23: applies the field rules of POST', async () => {
    await rejectsWithDetails(send('PATCH', '/branches/3', { body: { maxCapacity: 0, phoneNumber: 'x' } }), [
      { field: 'maxCapacity', code: 'OUT_OF_RANGE' },
      { field: 'phoneNumber', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.23: reports a bad id and a bad body together', async () => {
    await rejectsWithDetails(send('PATCH', '/branches/-1', { body: { branchName: '' } }), [
      { field: 'branchId' },
      { field: 'branchName' },
    ]);
  });

  it('UC 2.23: only lets the Admin update a branch', async () => {
    const calls = fakeService('updateBranch', async () => ({}));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('PATCH', '/branches/3', { role, body: { branchName: 'X' } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('PATCH', '/branches/3', { role: null, body: { branchName: 'X' } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('updateBranch', async () => {
      throw notFound('branch');
    });
    await rejectsWith(send('PATCH', '/branches/99', { body: { branchName: 'X' } }), 404, 'NOT_FOUND');
  });

  it('UC 2.23: BRA-02: passes the 422 of the service for the stored times on', async () => {
    fakeService('updateBranch', async () => {
      throw validation([{ field: 'openTime', code: 'OUT_OF_RANGE', message: msg('a', 'b') }]);
    });
    await rejectsWith(send('PATCH', '/branches/3', { body: { openTime: '23:00' } }), 422, 'VALIDATION_ERROR');
  });
});

describe('PUT /branches/:branchId/amenities (setBranchAmenities)', () => {
  it('UC 2.23: replaces the amenities with the ids converted to numbers', async () => {
    const amenities = [{ amenityId: 2, amenityName: 'Sauna', description: null }];
    const calls = fakeService('setBranchAmenities', async () => amenities);
    const res = await send('PUT', '/branches/4/amenities', { body: { amenityIds: ['2', 5] } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: amenities });
    assert.deepEqual(calls.calls[0].arguments, [4, [2, 5]]);
  });

  it('UC 2.23: accepts an empty list', async () => {
    const calls = fakeService('setBranchAmenities', async () => []);
    const res = await send('PUT', '/branches/4/amenities', { body: { amenityIds: [] } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [4, []]);
  });

  it('UC 2.23: rejects a missing amenity list with 422', async () => {
    const calls = fakeService('setBranchAmenities', async () => []);
    await rejectsWithDetails(send('PUT', '/branches/4/amenities', { body: {} }), [{ field: 'amenityIds', code: 'INVALID_TYPE' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: rejects more than 50 amenities and a bad amenity id with 422', async () => {
    await rejectsWithDetails(
      send('PUT', '/branches/4/amenities', { body: { amenityIds: Array.from({ length: 51 }, (_, i) => i + 1) } }),
      [{ field: 'amenityIds', code: 'OUT_OF_RANGE' }],
    );
    await rejectsWithDetails(send('PUT', '/branches/4/amenities', { body: { amenityIds: ['x'] } }), [
      { field: 'amenityIds.0', code: 'INVALID_TYPE' },
    ]);
  });

  it('UC 2.23: rejects a bad branch id with 422', async () => {
    await rejectsWithDetails(send('PUT', '/branches/abc/amenities', { body: { amenityIds: [] } }), [{ field: 'branchId' }]);
  });

  it('UC 2.23: only lets the Admin replace the amenities', async () => {
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('PUT', '/branches/4/amenities', { role, body: { amenityIds: [] } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('PUT', '/branches/4/amenities', { role: null, body: { amenityIds: [] } }), 401, 'UNAUTHENTICATED');
  });

  it('UC 2.23: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('setBranchAmenities', async () => {
      throw notFound('branch');
    });
    await rejectsWith(send('PUT', '/branches/99/amenities', { body: { amenityIds: [1] } }), 404, 'NOT_FOUND');
  });
});

describe('GET /amenities (listAmenities)', () => {
  it('UC 2.6, 2.23: returns the amenities to an anonymous caller', async () => {
    const list = [{ amenityId: 1, amenityName: 'Pool', description: 'Indoor' }];
    const calls = fakeService('listAmenities', async () => list);
    const res = await send('GET', '/amenities', { role: null });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: list });
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.6, 2.23: lets every role read the amenities', async () => {
    fakeService('listAmenities', async () => []);
    for (const role of ROLES) {
      assert.equal((await send('GET', '/amenities', { role })).statusCode, 200, role);
    }
  });
});

describe('POST /amenities (createAmenity)', () => {
  it('UC 2.23: BRA-04: creates an amenity without a branch with 201 and a Location header', async () => {
    const calls = fakeService('createAmenity', async (b) => ({ amenityId: 8, description: null, ...b }));
    const res = await send('POST', '/amenities', { body: { amenityName: '  Sauna ', description: ' Dry sauna ', branchId: 1 } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, '/api/v1/amenities/8');
    assert.deepEqual(res.body, { data: { amenityId: 8, amenityName: 'Sauna', description: 'Dry sauna' } });
    assert.deepEqual(calls.calls[0].arguments, [{ amenityName: 'Sauna', description: 'Dry sauna' }]);
  });

  it('UC 2.23: accepts a null or missing description', async () => {
    const calls = fakeService('createAmenity', async (b) => ({ amenityId: 1, ...b }));
    await send('POST', '/amenities', { body: { amenityName: 'Pool', description: null } });
    await send('POST', '/amenities', { body: { amenityName: 'Gym' } });
    assert.deepEqual(calls.calls[0].arguments, [{ amenityName: 'Pool', description: null }]);
    assert.deepEqual(calls.calls[1].arguments, [{ amenityName: 'Gym' }]);
  });

  it('UC 2.23: rejects a missing or blank amenity name with 422', async () => {
    const calls = fakeService('createAmenity', async () => ({ amenityId: 1 }));
    await rejectsWithDetails(send('POST', '/amenities', { body: {} }), [
      { field: 'amenityName', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
    ]);
    await rejectsWithDetails(send('POST', '/amenities', { body: { amenityName: '   ' } }), [
      { field: 'amenityName', code: 'OUT_OF_RANGE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: accepts a name of 100 characters and rejects 101', async () => {
    fakeService('createAmenity', async (b) => ({ amenityId: 1, ...b }));
    assert.equal((await send('POST', '/amenities', { body: { amenityName: 'a'.repeat(100) } })).statusCode, 201);
    await rejectsWithDetails(send('POST', '/amenities', { body: { amenityName: 'a'.repeat(101) } }), [
      { field: 'amenityName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.23: rejects a description longer than 255 characters with 422', async () => {
    await rejectsWithDetails(send('POST', '/amenities', { body: { amenityName: 'Pool', description: 'a'.repeat(256) } }), [
      { field: 'description', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.23: only lets the Admin create an amenity', async () => {
    const calls = fakeService('createAmenity', async () => ({ amenityId: 1 }));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('POST', '/amenities', { role, body: { amenityName: 'Pool' } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('POST', '/amenities', { role: null, body: { amenityName: 'Pool' } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: passes 409 DUPLICATE_VALUE of a used name on', async () => {
    fakeService('createAmenity', async () => {
      throw dbError(2627);
    });
    await rejectsWith(send('POST', '/amenities', { body: { amenityName: 'Pool' } }), 409, 'DUPLICATE_VALUE');
  });
});

describe('PATCH /amenities/:amenityId (updateAmenity)', () => {
  it('UC 2.23: updates the name with the id converted to a number', async () => {
    const calls = fakeService('updateAmenity', async (id, b) => ({ amenityId: id, ...b }));
    const res = await send('PATCH', '/amenities/6', { body: { amenityName: ' Steam room ' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { amenityId: 6, amenityName: 'Steam room' } });
    assert.deepEqual(calls.calls[0].arguments, [6, { amenityName: 'Steam room' }]);
  });

  it('UC 2.23: accepts only a null description to clear it', async () => {
    const calls = fakeService('updateAmenity', async (id, b) => ({ amenityId: id, ...b }));
    const res = await send('PATCH', '/amenities/6', { body: { description: null } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [6, { description: null }]);
  });

  it('UC 2.23: rejects an empty body with "Send at least one field."', async () => {
    const calls = fakeService('updateAmenity', async () => ({}));
    await rejectsWithDetails(send('PATCH', '/amenities/6', { body: { other: 1 }, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one field.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.23: rejects a blank name and a bad id with 422', async () => {
    await rejectsWithDetails(send('PATCH', '/amenities/6', { body: { amenityName: ' ' } }), [
      { field: 'amenityName', code: 'OUT_OF_RANGE' },
    ]);
    await rejectsWithDetails(send('PATCH', '/amenities/0', { body: { amenityName: 'Pool' } }), [
      { field: 'amenityId', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.23: only lets the Admin update an amenity', async () => {
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('PATCH', '/amenities/6', { role, body: { amenityName: 'Pool' } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('PATCH', '/amenities/6', { role: null, body: { amenityName: 'Pool' } }), 401, 'UNAUTHENTICATED');
  });

  it('UC 2.23: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('updateAmenity', async () => {
      throw notFound('amenity');
    });
    await rejectsWith(send('PATCH', '/amenities/99', { body: { amenityName: 'Pool' } }), 404, 'NOT_FOUND');
  });
});
