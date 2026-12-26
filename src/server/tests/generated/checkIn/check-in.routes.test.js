'use strict';
// Unit tests of src/modules/membership/check-in.routes.js (API Contract v1.2, Sections 4.4 and 5.4;
// UC 2.20 check-in, UC 2.22 live occupancy). Each test sends a fake request through the router. The real
// requireRole, validate and controller code runs; the check-in service is a fake, so no database,
// mail server or network is used.
// The router has no authenticate middleware of its own: app.js mounts attachUser for /api/v1, which sets
// req.user from the token. The tests therefore set req.user directly, as attachUser would.
const { describe, it, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// Many modules destructure query / withTransaction when they load. Replace them before anything else
// of src/ is required, so that nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const { notFound, conflict, forbidden, validation, branchScopeViolation, msg } = require('../../../src/shared/errors');
const service = require('../../../src/modules/membership/check-in.service');
const router = require('../../../src/modules/membership/check-in.routes');

const ALL_ROLES = ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'];

function userOf(role) {
  return { accountId: 10, role, personId: 110, fullName: 'Test User', branchId: 1, branchName: 'Branch 1' };
}

// ---- sends a fake request through the router ----
// Resolves with the fake response, or with { matched: false } when no route answered.
// Rejects with the error that a middleware or handler passed to next().
function send(method, url, opts = {}) {
  const { role = 'RECEPTIONIST', body, query = {}, lang } = opts;
  const req = {
    method,
    url,
    originalUrl: '/api/v1' + url,
    baseUrl: '/api/v1',
    headers: {},
    body,
    query,
    lang,
    user: role ? userOf(role) : undefined,
  };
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

afterEach(() => {
  restoreFakes();
});

describe('check-in.routes exports', () => {
  it('exports one Express router', () => {
    assert.equal(typeof router, 'function');
    assert.equal(typeof router.handle, 'function');
  });

  it('does not answer a path that no route declares', async () => {
    const res = await send('GET', '/check-ins/123/unknown');
    assert.equal(res.matched, false);
  });

  it('does not answer a method that no route declares', async () => {
    const res = await send('DELETE', '/check-ins');
    assert.equal(res.matched, false);
  });
});

describe('GET /check-ins/eligibility (getEligibility)', () => {
  it('UC 2.20: checks a member found by QR code (memberId converted to a number)', async () => {
    const result = { eligible: true, member: { memberId: 7 } };
    const calls = fakeService('getEligibility', async () => result);
    const res = await send('GET', '/check-ins/eligibility', { query: { memberId: '7' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
    assert.deepEqual(calls.calls[0].arguments, [userOf('RECEPTIONIST'), { memberId: 7 }]);
  });

  it('UC 2.20: checks a member found by phone number, trimmed', async () => {
    const calls = fakeService('getEligibility', async () => ({ eligible: false }));
    const res = await send('GET', '/check-ins/eligibility', { query: { phone: ' 0901234567 ' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments[1], { phone: '0901234567' });
  });

  it('UC 2.20: passes both memberId and phone when both are sent', async () => {
    const calls = fakeService('getEligibility', async () => ({}));
    await send('GET', '/check-ins/eligibility', { query: { memberId: '7', phone: '0901234567', extra: 'x' } });
    assert.deepEqual(calls.calls[0].arguments[1], { memberId: 7, phone: '0901234567' });
  });

  it('UC 2.20: rejects a lookup with neither memberId nor phone on memberId', async () => {
    const calls = fakeService('getEligibility', async () => ({}));
    await rejectsWithDetails(send('GET', '/check-ins/eligibility', { lang: 'en' }), [
      { field: 'memberId', code: 'INVALID_VALUE', message: 'Send memberId (QR code) or phone.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.20: gives the Vietnamese text of the lookup rule by default', async () => {
    await rejectsWithDetails(send('GET', '/check-ins/eligibility'), [
      { field: 'memberId', message: 'Cần quét mã QR của hội viên hoặc nhập số điện thoại.' },
    ]);
  });

  it('UC 2.20: accepts a phone number of 9 and of 15 digits', async () => {
    const calls = fakeService('getEligibility', async () => ({}));
    await send('GET', '/check-ins/eligibility', { query: { phone: '123456789' } });
    await send('GET', '/check-ins/eligibility', { query: { phone: '123456789012345' } });
    assert.equal(calls.callCount(), 2);
  });

  it('UC 2.20: rejects a phone number of 8 or 16 digits with 422', async () => {
    for (const phone of ['12345678', '1234567890123456']) {
      await rejectsWithDetails(send('GET', '/check-ins/eligibility', { query: { phone }, lang: 'en' }), [
        { field: 'phone', code: 'INVALID_FORMAT', message: 'Phone number must have 9-15 digits.' },
      ]);
    }
  });

  it('UC 2.20: rejects a phone number with letters or a + with 422', async () => {
    await rejectsWithDetails(send('GET', '/check-ins/eligibility', { query: { phone: '+84901234567' } }), [
      { field: 'phone', code: 'INVALID_FORMAT', message: 'Số điện thoại phải có 9-15 chữ số.' },
    ]);
    await rejectsWithDetails(send('GET', '/check-ins/eligibility', { query: { phone: '09012abc67' } }), [
      { field: 'phone', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.20: rejects a memberId that is not a positive integer with 422', async () => {
    await rejectsWithDetails(send('GET', '/check-ins/eligibility', { query: { memberId: 'abc' } }), [
      { field: 'memberId', code: 'INVALID_TYPE' },
    ]);
    await rejectsWithDetails(send('GET', '/check-ins/eligibility', { query: { memberId: '0' } }), [
      { field: 'memberId', code: 'OUT_OF_RANGE' },
    ]);
    await rejectsWithDetails(send('GET', '/check-ins/eligibility', { query: { memberId: '1.5' } }), [
      { field: 'memberId' },
    ]);
  });

  it('UC 2.20: answers 401 UNAUTHENTICATED without a logged-in user', async () => {
    const calls = fakeService('getEligibility', async () => ({}));
    await rejectsWith(send('GET', '/check-ins/eligibility', { role: null, query: { memberId: '7' } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.20: only lets the receptionist check eligibility', async () => {
    const calls = fakeService('getEligibility', async () => ({}));
    for (const role of ALL_ROLES.filter((r) => r !== 'RECEPTIONIST')) {
      await rejectsWith(send('GET', '/check-ins/eligibility', { role, query: { memberId: '7' } }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.20: checks the role before the query', async () => {
    await rejectsWith(send('GET', '/check-ins/eligibility', { role: 'MEMBER' }), 403, 'FORBIDDEN');
  });

  it('UC 2.20: passes 404 NOT_FOUND of an unknown member on', async () => {
    fakeService('getEligibility', async () => {
      throw notFound('member');
    });
    await rejectsWith(send('GET', '/check-ins/eligibility', { query: { phone: '0901234567' } }), 404, 'NOT_FOUND');
  });

  it('UC 2.20: passes 403 FORBIDDEN of a receptionist without a branch on', async () => {
    fakeService('getEligibility', async () => {
      throw forbidden(msg('Bạn chưa được phân công chi nhánh.', 'You have no branch assignment.'));
    });
    await rejectsWith(send('GET', '/check-ins/eligibility', { query: { memberId: '7' } }), 403, 'FORBIDDEN');
  });
});

describe('POST /check-ins (checkIn)', () => {
  it('UC 2.20: checks a member in with 201 and a Location header', async () => {
    const row = { checkInId: 55, memberId: 7, status: 'IN_GYM' };
    const calls = fakeService('checkIn', async () => row);
    const res = await send('POST', '/check-ins', { body: { memberId: 7, extra: true } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, '/api/v1/check-ins/55');
    assert.deepEqual(res.body, { data: row });
    // Unknown keys are stripped before the service sees the body.
    assert.deepEqual(calls.calls[0].arguments, [userOf('RECEPTIONIST'), { memberId: 7 }]);
  });

  it('UC 2.20: converts a memberId sent as text to a number', async () => {
    const calls = fakeService('checkIn', async () => ({ checkInId: 1 }));
    await send('POST', '/check-ins', { body: { memberId: '7' } });
    assert.deepEqual(calls.calls[0].arguments[1], { memberId: 7 });
  });

  it('UC 2.20: rejects a missing memberId with 422', async () => {
    const calls = fakeService('checkIn', async () => ({ checkInId: 1 }));
    await rejectsWithDetails(send('POST', '/check-ins', { body: {} }), [{ field: 'memberId' }]);
    await rejectsWithDetails(send('POST', '/check-ins'), [{ field: 'memberId' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.20: rejects a memberId that is not positive with 422', async () => {
    await rejectsWithDetails(send('POST', '/check-ins', { body: { memberId: -1 } }), [
      { field: 'memberId', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.20: only lets the receptionist check a member in', async () => {
    const calls = fakeService('checkIn', async () => ({ checkInId: 1 }));
    for (const role of ALL_ROLES.filter((r) => r !== 'RECEPTIONIST')) {
      await rejectsWith(send('POST', '/check-ins', { role, body: { memberId: 7 } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('POST', '/check-ins', { role: null, body: { memberId: 7 } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.20: passes every 409 refusal of the service on', async () => {
    for (const code of ['BRANCH_CLOSED', 'MEMBER_ACCOUNT_DISABLED', 'NO_VALID_PACKAGE', 'ALREADY_CHECKED_IN']) {
      restoreFakes();
      fakeService('checkIn', async () => {
        throw conflict(code, msg('Từ chối.', 'Refused.'));
      });
      await rejectsWith(send('POST', '/check-ins', { body: { memberId: 7 } }), 409, code);
    }
  });

  it('UC 2.20: passes 404 NOT_FOUND of an unknown member on', async () => {
    fakeService('checkIn', async () => {
      throw notFound('member');
    });
    await rejectsWith(send('POST', '/check-ins', { body: { memberId: 999 } }), 404, 'NOT_FOUND');
  });

  it('UC 2.20: passes a duplicate key error of the database on as 409 DUPLICATE_VALUE', async () => {
    fakeService('checkIn', async () => {
      throw dbError(2627);
    });
    await rejectsWith(send('POST', '/check-ins', { body: { memberId: 7 } }), 409, 'DUPLICATE_VALUE');
  });
});

describe('POST /check-ins/check-out (checkOut)', () => {
  it('UC 2.20: lets the receptionist check a member out', async () => {
    const row = { checkInId: 55, memberId: 7, status: 'CHECKED_OUT' };
    const calls = fakeService('checkOut', async () => row);
    const res = await send('POST', '/check-ins/check-out', { body: { memberId: '7', extra: 1 } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers.location, undefined);
    assert.deepEqual(res.body, { data: row });
    assert.deepEqual(calls.calls[0].arguments, [userOf('RECEPTIONIST'), { memberId: 7 }]);
  });

  it('UC 2.20: lets a member check out without a memberId', async () => {
    const calls = fakeService('checkOut', async () => ({ checkInId: 55 }));
    const res = await send('POST', '/check-ins/check-out', { role: 'MEMBER', body: {} });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [userOf('MEMBER'), {}]);
  });

  it('UC 2.20: reads a missing body as an empty one', async () => {
    const calls = fakeService('checkOut', async () => ({ checkInId: 55 }));
    await send('POST', '/check-ins/check-out', { role: 'MEMBER' });
    assert.deepEqual(calls.calls[0].arguments[1], {});
  });

  it('UC 2.20: rejects a memberId that is not a positive integer with 422', async () => {
    const calls = fakeService('checkOut', async () => ({}));
    await rejectsWithDetails(send('POST', '/check-ins/check-out', { body: { memberId: 'x' } }), [
      { field: 'memberId', code: 'INVALID_TYPE' },
    ]);
    await rejectsWithDetails(send('POST', '/check-ins/check-out', { body: { memberId: 0 } }), [
      { field: 'memberId', code: 'OUT_OF_RANGE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.20: only lets the receptionist and the member check out', async () => {
    const calls = fakeService('checkOut', async () => ({}));
    // BRANCH_MANAGER is not listed, so ADMIN is not let in either.
    for (const role of ['PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      await rejectsWith(send('POST', '/check-ins/check-out', { role, body: { memberId: 7 } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('POST', '/check-ins/check-out', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.20: passes 422 VALIDATION_ERROR of a receptionist without memberId on', async () => {
    fakeService('checkOut', async () => {
      throw validation([{ field: 'memberId', code: 'REQUIRED', message: msg('Cần chọn hội viên.', 'memberId is required.') }]);
    });
    await rejectsWith(send('POST', '/check-ins/check-out', { body: {} }), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.20: passes 409 NOT_CHECKED_IN and CHECK_OUT_TIME_INVALID of the service on', async () => {
    for (const code of ['NOT_CHECKED_IN', 'CHECK_OUT_TIME_INVALID']) {
      restoreFakes();
      fakeService('checkOut', async () => {
        throw conflict(code, msg('Từ chối.', 'Refused.'));
      });
      await rejectsWith(send('POST', '/check-ins/check-out', { role: 'MEMBER' }), 409, code);
    }
  });
});

describe('GET /check-ins (listCheckIns)', () => {
  it('UC 2.22: uses page 1 and pageSize 20 by default and answers data with meta', async () => {
    const meta = { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 };
    const data = [{ checkInId: 55 }];
    const calls = fakeService('listCheckIns', async () => ({ data, meta }));
    const res = await send('GET', '/check-ins');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data, meta });
    assert.deepEqual(calls.calls[0].arguments, [userOf('RECEPTIONIST'), { page: 1, pageSize: 20 }]);
  });

  it('UC 2.22: converts the filters of the query string', async () => {
    const calls = fakeService('listCheckIns', async () => ({ data: [], meta: {} }));
    await send('GET', '/check-ins', {
      role: 'ADMIN',
      query: {
        page: '2',
        pageSize: '50',
        memberId: '7',
        branchId: '1',
        timeSlotId: '3',
        date: '2026-03-10',
        from: '2026-03-01',
        to: '2026-03-31',
        status: 'IN_GYM',
        extra: 'x',
      },
    });
    assert.deepEqual(calls.calls[0].arguments[1], {
      page: 2,
      pageSize: 50,
      memberId: 7,
      branchId: 1,
      timeSlotId: 3,
      date: '2026-03-10',
      from: '2026-03-01',
      to: '2026-03-31',
      status: 'IN_GYM',
    });
  });

  it('UC 2.22: accepts both check-in statuses of the API', async () => {
    const calls = fakeService('listCheckIns', async () => ({ data: [], meta: {} }));
    for (const status of ['IN_GYM', 'CHECKED_OUT']) await send('GET', '/check-ins', { query: { status } });
    assert.deepEqual(calls.calls.map((c) => c.arguments[1].status), ['IN_GYM', 'CHECKED_OUT']);
  });

  it('UC 2.22: rejects any other status with 422', async () => {
    await rejectsWithDetails(send('GET', '/check-ins', { query: { status: 'In_Gym' } }), [
      { field: 'status', code: 'INVALID_VALUE' },
    ]);
  });

  it('UC 2.22: accepts a range with from equal to to, or with only one end', async () => {
    const calls = fakeService('listCheckIns', async () => ({ data: [], meta: {} }));
    await send('GET', '/check-ins', { query: { from: '2026-03-10', to: '2026-03-10' } });
    await send('GET', '/check-ins', { query: { from: '2026-03-10' } });
    await send('GET', '/check-ins', { query: { to: '2026-03-10' } });
    assert.equal(calls.callCount(), 3);
  });

  it('UC 2.22: rejects "from" after "to" on the field to', async () => {
    const calls = fakeService('listCheckIns', async () => ({ data: [], meta: {} }));
    await rejectsWithDetails(send('GET', '/check-ins', { query: { from: '2026-03-11', to: '2026-03-10' }, lang: 'en' }), [
      { field: 'to', code: 'INVALID_VALUE', message: '"from" must not be after "to".' },
    ]);
    await rejectsWithDetails(send('GET', '/check-ins', { query: { from: '2026-03-11', to: '2026-03-10' } }), [
      { field: 'to', message: 'Ngày bắt đầu không được sau ngày kết thúc.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.22: rejects a date that is not YYYY-MM-DD with 422', async () => {
    for (const field of ['date', 'from', 'to']) {
      await rejectsWithDetails(send('GET', '/check-ins', { query: { [field]: '10/03/2026' }, lang: 'en' }), [
        { field, code: 'INVALID_FORMAT', message: 'Use the format YYYY-MM-DD.' },
      ]);
    }
    await rejectsWithDetails(send('GET', '/check-ins', { query: { date: '2026-3-10' } }), [
      { field: 'date', code: 'INVALID_FORMAT', message: 'Ngày phải có dạng yyyy-MM-dd.' },
    ]);
  });

  it('UC 2.22: rejects bad ids and a page out of range with 422', async () => {
    await rejectsWithDetails(
      send('GET', '/check-ins', { query: { memberId: '0', branchId: 'x', timeSlotId: '-2', page: '0', pageSize: '101' } }),
      [
        { field: 'memberId', code: 'OUT_OF_RANGE' },
        { field: 'branchId', code: 'INVALID_TYPE' },
        { field: 'timeSlotId', code: 'OUT_OF_RANGE' },
        { field: 'page', code: 'OUT_OF_RANGE' },
        { field: 'pageSize', code: 'OUT_OF_RANGE' },
      ],
    );
  });

  it('UC 2.22: lets the receptionist, the Branch Manager and the Admin list check-ins', async () => {
    for (const role of ['RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN']) {
      restoreFakes();
      const calls = fakeService('listCheckIns', async () => ({ data: [], meta: {} }));
      const res = await send('GET', '/check-ins', { role });
      assert.equal(res.statusCode, 200, role);
      assert.deepEqual(calls.calls[0].arguments[0], userOf(role));
    }
  });

  it('UC 2.22: does not let a member, a PT or an instructor list check-ins', async () => {
    const calls = fakeService('listCheckIns', async () => ({ data: [], meta: {} }));
    for (const role of ['MEMBER', 'PT', 'INSTRUCTOR']) {
      await rejectsWith(send('GET', '/check-ins', { role }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('GET', '/check-ins', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.22: passes 403 BRANCH_SCOPE_VIOLATION of the service on', async () => {
    fakeService('listCheckIns', async () => {
      throw branchScopeViolation();
    });
    await rejectsWith(send('GET', '/check-ins', { role: 'BRANCH_MANAGER', query: { branchId: '2' } }), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});

describe('GET /branches/:branchId/occupancy (getOccupancy)', () => {
  it('UC 2.22: is public and passes the branch id as a number', async () => {
    const occupancy = { branchId: 3, currentCount: 12, maxCapacity: 100, occupancyRate: 12, crowdLevel: 'LOW' };
    const calls = fakeService('getLiveOccupancy', async () => occupancy);
    const res = await send('GET', '/branches/3/occupancy', { role: null });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: occupancy });
    assert.deepEqual(calls.calls[0].arguments, [3]);
  });

  it('UC 2.22: answers every logged-in role too', async () => {
    const calls = fakeService('getLiveOccupancy', async () => ({}));
    for (const role of ALL_ROLES) {
      const res = await send('GET', '/branches/3/occupancy', { role });
      assert.equal(res.statusCode, 200, role);
    }
    assert.equal(calls.callCount(), ALL_ROLES.length);
  });

  it('UC 2.22: rejects a branch id that is not a positive integer with 422', async () => {
    const calls = fakeService('getLiveOccupancy', async () => ({}));
    await rejectsWithDetails(send('GET', '/branches/abc/occupancy', { role: null }), [
      { field: 'branchId', code: 'INVALID_TYPE' },
    ]);
    await rejectsWithDetails(send('GET', '/branches/0/occupancy', { role: null }), [
      { field: 'branchId', code: 'OUT_OF_RANGE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.22: passes 404 NOT_FOUND of an unknown branch on', async () => {
    fakeService('getLiveOccupancy', async () => {
      throw notFound('branch');
    });
    await rejectsWith(send('GET', '/branches/99/occupancy', { role: null }), 404, 'NOT_FOUND');
  });
});
