'use strict';
// Unit tests of src/modules/membership/check-in.controller.js.
// The controller only forwards the request to check-in.service and sends the answer with
// shared/response (API Contract, Section 2.5). The service is replaced with fakes, so no database is used.
const { describe, it, afterEach } = require('node:test');
const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');

const checkInService = require('../../../src/modules/membership/check-in.service');
const { conflict, notFound, forbidden, validation, msg } = require('../../../src/shared/errors');
const controller = require('../../../src/modules/membership/check-in.controller');

// A small fake of the Express response that records what the handler sent.
function fakeRes() {
  const res = {
    statusCode: undefined,
    body: undefined,
    headers: {},
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
    setHeader(name, value) {
      res.headers[name] = value;
    },
    end() {
      return res;
    },
  };
  return res;
}

const receptionist = { userId: 7, role: 'RECEPTIONIST', branchId: 2 };
const member = { userId: 41, role: 'MEMBER', memberId: 41 };

afterEach(() => {
  restoreFakes();
});

describe('module exports', () => {
  it('exports the five check-in handlers', () => {
    assert.deepEqual(Object.keys(controller).sort(), [
      'checkIn',
      'checkOut',
      'getEligibility',
      'getOccupancy',
      'listCheckIns',
    ]);
    for (const name of Object.keys(controller)) {
      assert.equal(typeof controller[name], 'function');
    }
  });
});

describe('getEligibility', () => {
  it('UC 2.20: getEligibility passes the user and the validated query to the service and answers 200 with data', async () => {
    const result = {
      member: { memberId: 41, fullName: 'Nguyen Van A' },
      eligible: true,
      checks: [
        { check: 'BRANCH_CLOSED', passed: true },
        { check: 'ACCOUNT_DISABLED', passed: true },
        { check: 'NO_VALID_PACKAGE', passed: true },
        { check: 'ALREADY_CHECKED_IN', passed: true },
      ],
    };
    let seen;
    useFakes(checkInService, {
      getEligibility: async (user, lookup) => {
        seen = { user, lookup };
        return result;
      },
    });
    const req = { user: receptionist, validatedQuery: { phone: '0901234567' }, query: { ignored: 'x' } };
    const res = fakeRes();

    await controller.getEligibility(req, res);

    assert.deepEqual(seen, { user: receptionist, lookup: { phone: '0901234567' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
    assert.equal('meta' in res.body, false);
  });

  it('UC 2.20: getEligibility answers 200 with the failed checks when the member is not eligible', async () => {
    const result = {
      eligible: false,
      reasons: ['NO_VALID_PACKAGE'],
    };
    useFakes(checkInService, { getEligibility: async () => result });
    const res = fakeRes();

    await controller.getEligibility({ user: receptionist, validatedQuery: { memberId: 41 } }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
  });

  it('UC 2.20: getEligibility lets a 404 NOT_FOUND of the service reach the error handler and sends nothing', async () => {
    useFakes(checkInService, {
      getEligibility: async () => {
        throw notFound('member');
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.getEligibility({ user: receptionist, validatedQuery: { memberId: 999 } }, res),
      404,
      'NOT_FOUND',
    );
    assert.equal(res.statusCode, undefined);
    assert.equal(res.body, undefined);
  });

  it('UC 2.20: getEligibility lets a 403 FORBIDDEN of the service reach the error handler', async () => {
    useFakes(checkInService, {
      getEligibility: async () => {
        throw forbidden();
      },
    });

    await rejectsWith(
      controller.getEligibility({ user: member, validatedQuery: {} }, fakeRes()),
      403,
      'FORBIDDEN',
    );
  });
});

describe('checkIn', () => {
  it('UC 2.20: checkIn passes the user and the body to the service and answers 201 with a Location header', async () => {
    const row = { checkInId: 123, memberId: 41, branchId: 2, checkInTime: '2026-11-15T18:05:00' };
    let seen;
    useFakes(checkInService, {
      checkIn: async (user, body) => {
        seen = { user, body };
        return row;
      },
    });
    const req = { user: receptionist, body: { memberId: 41 } };
    const res = fakeRes();

    await controller.checkIn(req, res);

    assert.deepEqual(seen, { user: receptionist, body: { memberId: 41 } });
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: row });
    assert.equal(res.headers.Location, '/api/v1/check-ins/123');
  });

  for (const code of ['BRANCH_CLOSED', 'MEMBER_ACCOUNT_DISABLED', 'NO_VALID_PACKAGE', 'ALREADY_CHECKED_IN']) {
    it(`UC 2.20: checkIn lets the 409 ${code} of the service reach the error handler and sends nothing`, async () => {
      useFakes(checkInService, {
        checkIn: async () => {
          throw conflict(code, msg('vi', 'en'));
        },
      });
      const res = fakeRes();

      await rejectsWith(controller.checkIn({ user: receptionist, body: { memberId: 41 } }, res), 409, code);
      assert.equal(res.statusCode, undefined);
      assert.equal(res.body, undefined);
      assert.deepEqual(res.headers, {});
    });
  }

  it('UC 2.20: checkIn lets a 404 NOT_FOUND for an unknown member reach the error handler', async () => {
    useFakes(checkInService, {
      checkIn: async () => {
        throw notFound('member');
      },
    });

    await rejectsWith(controller.checkIn({ user: receptionist, body: { memberId: 999 } }, fakeRes()), 404, 'NOT_FOUND');
  });
});

describe('checkOut', () => {
  it('UC 2.20: checkOut passes the user and the body to the service and answers 200 with the closed check-in', async () => {
    const row = {
      checkInId: 123,
      memberId: 41,
      checkInTime: '2026-11-15T18:05:00',
      checkOutTime: '2026-11-15T19:30:00',
    };
    let seen;
    useFakes(checkInService, {
      checkOut: async (user, body) => {
        seen = { user, body };
        return row;
      },
    });
    const res = fakeRes();

    await controller.checkOut({ user: receptionist, body: { memberId: 41 } }, res);

    assert.deepEqual(seen, { user: receptionist, body: { memberId: 41 } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: row });
    assert.deepEqual(res.headers, {});
  });

  it('UC 2.20: checkOut lets the 409 NOT_CHECKED_IN of the service reach the error handler', async () => {
    useFakes(checkInService, {
      checkOut: async () => {
        throw conflict('NOT_CHECKED_IN', msg('vi', 'en'));
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.checkOut({ user: receptionist, body: { memberId: 41 } }, res), 409, 'NOT_CHECKED_IN');
    assert.equal(res.statusCode, undefined);
  });

  it('UC 2.20: checkOut lets the 409 CHECK_OUT_TIME_INVALID of the service reach the error handler', async () => {
    useFakes(checkInService, {
      checkOut: async () => {
        throw conflict('CHECK_OUT_TIME_INVALID', msg('vi', 'en'));
      },
    });

    await rejectsWith(
      controller.checkOut({ user: receptionist, body: { memberId: 41 } }, fakeRes()),
      409,
      'CHECK_OUT_TIME_INVALID',
    );
  });
});

describe('listCheckIns', () => {
  it('UC 2.22: listCheckIns passes the validated query to the service and answers 200 with data and meta', async () => {
    const result = {
      data: [{ checkInId: 1 }, { checkInId: 2 }],
      meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
    };
    let seen;
    useFakes(checkInService, {
      listCheckIns: async (user, query) => {
        seen = { user, query };
        return result;
      },
    });
    const query = { page: 1, pageSize: 20, branchId: 2 };
    const res = fakeRes();

    await controller.listCheckIns({ user: receptionist, validatedQuery: query }, res);

    assert.deepEqual(seen, { user: receptionist, query });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result.data, meta: result.meta });
  });

  it('UC 2.22: listCheckIns answers 200 with an empty page', async () => {
    const result = { data: [], meta: { page: 3, pageSize: 20, totalItems: 0, totalPages: 0 } };
    useFakes(checkInService, { listCheckIns: async () => result });
    const res = fakeRes();

    await controller.listCheckIns({ user: member, validatedQuery: { page: 3, pageSize: 20 } }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [], meta: result.meta });
  });

  it('UC 2.22: listCheckIns lets a 403 BRANCH_SCOPE_VIOLATION of the service reach the error handler', async () => {
    const { branchScopeViolation } = require('../../../src/shared/errors');
    useFakes(checkInService, {
      listCheckIns: async () => {
        throw branchScopeViolation();
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.listCheckIns({ user: receptionist, validatedQuery: { branchId: 5 } }, res),
      403,
      'BRANCH_SCOPE_VIOLATION',
    );
    assert.equal(res.body, undefined);
  });

  it('UC 2.22: listCheckIns lets a 422 VALIDATION_ERROR of the service reach the error handler', async () => {
    useFakes(checkInService, {
      listCheckIns: async () => {
        throw validation([{ field: 'to', code: 'INVALID_RANGE', message: 'to < from' }]);
      },
    });

    await rejectsWith(
      controller.listCheckIns({ user: receptionist, validatedQuery: {} }, fakeRes()),
      422,
      'VALIDATION_ERROR',
    );
  });
});

describe('getOccupancy', () => {
  it('UC 2.22: getOccupancy asks the service for the live occupancy of the branch in the path and answers 200', async () => {
    const occupancy = { branchId: 2, currentCount: 40, maxCapacity: 50, crowdLevel: 'HIGH' };
    const seen = [];
    useFakes(checkInService, {
      getLiveOccupancy: async (...args) => {
        seen.push(args);
        return occupancy;
      },
    });
    const res = fakeRes();

    await controller.getOccupancy({ user: member, params: { branchId: 2 } }, res);

    // Only the branchId is passed: occupancy is public to every role (UC 2.6, UC 2.22).
    assert.deepEqual(seen, [[2]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: occupancy });
  });

  it('UC 2.22: getOccupancy lets a 404 NOT_FOUND for an unknown branch reach the error handler', async () => {
    useFakes(checkInService, {
      getLiveOccupancy: async () => {
        throw notFound('branch');
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.getOccupancy({ params: { branchId: 999 } }, res), 404, 'NOT_FOUND');
    assert.equal(res.statusCode, undefined);
  });
});
