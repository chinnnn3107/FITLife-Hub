'use strict';
// Unit tests of src/modules/bodyMeasurement/bodyMeasurement.controller.js
// (UC 2.50, UC 2.51, API Contract v1.2 Section 4.14, BOD-01 to BOD-05).
// The body measurement service is replaced with fakes; the handlers are called with fake req / res objects.
// No database, network or AI service is used.
const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');

const bodyService = require('../../../src/modules/bodyMeasurement/bodyMeasurement.service');
const { AppError, msg, notFound, forbidden, validation } = require('../../../src/shared/errors');
const controller = require('../../../src/modules/bodyMeasurement/bodyMeasurement.controller');

// Fake Express response that records what the handler sent.
function fakeRes() {
  const res = {
    statusCode: undefined,
    body: undefined,
    headers: {},
    ended: false,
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
      res.ended = true;
      return res;
    },
  };
  return res;
}

function fakeReq(parts) {
  return { params: {}, body: {}, query: {}, validatedQuery: undefined, user: undefined, ...parts };
}

// Errors as the service builds them.
const alreadyMeasuredToday = (measureDate) =>
  new AppError(409, 'ALREADY_MEASURED_TODAY', msg('x', 'x'), measureDate ? [{ measureDate }] : undefined);
const muscleNotBelowWeight = () =>
  validation([{ field: 'muscleMass', code: 'OUT_OF_RANGE', message: msg('BOD-03', 'BOD-03') }]);

// A measurement as the service returns it (BMI computed on read: 70 / 1.75^2 = 22.9).
const sampleMeasurement = {
  measureDate: '2026-11-15',
  weight: 70,
  height: 175,
  waistSize: 80,
  bodyFatPercent: 18.5,
  muscleMass: 32,
  bmi: 22.9,
  changeSinceFirst: { weight: -2, height: 0, waistSize: -3, bodyFatPercent: -1.5, muscleMass: 1, bmi: -0.6 },
};

const member = { role: 'MEMBER', personId: 12, memberId: 12 };
const receptionist = { role: 'RECEPTIONIST', personId: 40, branchId: 1 };
const pt = { role: 'PT', personId: 55, branchId: 1 };

afterEach(() => restoreFakes());

describe('bodyMeasurement.controller exports', () => {
  it('exports listMeasurements, recordToday and correct', () => {
    for (const name of ['listMeasurements', 'recordToday', 'correct']) {
      assert.equal(typeof controller[name], 'function', name);
    }
  });
});

// ---------- GET /members/{memberId}/body-measurements ----------

describe('listMeasurements', () => {
  it('UC 2.51: passes the user, the member id and the validated period to the service and answers 200 with data', async () => {
    const calls = [];
    useFakes(bodyService, {
      listMeasurements: async (...args) => {
        calls.push(args);
        return [sampleMeasurement];
      },
    });
    const period = { from: '2026-11-01', to: '2026-11-30' };
    const req = fakeReq({ user: receptionist, params: { memberId: 12 }, validatedQuery: period });
    const res = fakeRes();

    await controller.listMeasurements(req, res);

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], receptionist);
    assert.equal(calls[0][1], 12);
    assert.deepEqual(calls[0][2], period);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [sampleMeasurement] });
    assert.equal('meta' in res.body, false);
  });

  it('UC 2.51: passes "me" unchanged so the service resolves the own member id', async () => {
    let seen;
    useFakes(bodyService, {
      listMeasurements: async (user, memberId) => {
        seen = { user, memberId };
        return [];
      },
    });
    const res = fakeRes();

    await controller.listMeasurements(fakeReq({ user: member, params: { memberId: 'me' } }), res);

    assert.deepEqual(seen, { user: member, memberId: 'me' });
  });

  it('UC 2.51: passes an undefined period when the request has no validated query', async () => {
    let period = 'not called';
    useFakes(bodyService, {
      listMeasurements: async (user, memberId, p) => {
        period = p;
        return [];
      },
    });

    await controller.listMeasurements(fakeReq({ user: receptionist, params: { memberId: 12 } }), fakeRes());

    assert.equal(period, undefined);
  });

  it('UC 2.51: answers 200 with an empty list when the member has no measurement', async () => {
    useFakes(bodyService, { listMeasurements: async () => [] });
    const res = fakeRes();

    await controller.listMeasurements(fakeReq({ user: receptionist, params: { memberId: 12 } }), res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [] });
  });

  it('UC 2.51: lets 403 FORBIDDEN through when a member reads another member', async () => {
    useFakes(bodyService, {
      listMeasurements: async () => {
        throw forbidden();
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.listMeasurements(fakeReq({ user: member, params: { memberId: 99 } }), res),
      403,
      'FORBIDDEN',
    );
    assert.equal(res.statusCode, undefined);
    assert.equal(res.body, undefined);
  });

  it('UC 2.51: lets 404 NOT_FOUND through when a PT has no appointment with the member', async () => {
    useFakes(bodyService, {
      listMeasurements: async () => {
        throw notFound('member');
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.listMeasurements(fakeReq({ user: pt, params: { memberId: 12 } }), res),
      404,
      'NOT_FOUND',
    );
    assert.equal(res.statusCode, undefined);
  });
});

// ---------- POST /members/{memberId}/body-measurements ----------

describe('recordToday', () => {
  it('UC 2.50: passes the member id and the body to the service and answers 201 with data', async () => {
    const calls = [];
    useFakes(bodyService, {
      recordToday: async (...args) => {
        calls.push(args);
        return sampleMeasurement;
      },
    });
    const body = { weight: 70, height: 175, waistSize: 80, bodyFatPercent: 18.5, muscleMass: 32 };
    const req = fakeReq({ user: receptionist, params: { memberId: 12 }, body });
    const res = fakeRes();

    await controller.recordToday(req, res);

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 12);
    assert.deepEqual(calls[0][1], body);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: sampleMeasurement });
  });

  it('UC 2.50: sets the Location header to the new measurement, keyed by member and measure date', async () => {
    useFakes(bodyService, { recordToday: async () => ({ ...sampleMeasurement, measureDate: '2026-11-15' }) });
    const res = fakeRes();

    await controller.recordToday(
      fakeReq({ user: receptionist, params: { memberId: 12 }, body: { weight: 70, height: 175 } }),
      res,
    );

    assert.equal(res.headers.Location, '/api/v1/members/12/body-measurements/2026-11-15');
  });

  it('UC 2.50: builds the Location from the date returned by the service, not from the request', async () => {
    useFakes(bodyService, { recordToday: async () => ({ ...sampleMeasurement, measureDate: '2026-01-02' }) });
    const res = fakeRes();

    await controller.recordToday(
      fakeReq({ user: receptionist, params: { memberId: 7 }, body: { weight: 60, height: 160, measureDate: '2025-05-05' } }),
      res,
    );

    assert.equal(res.headers.Location, '/api/v1/members/7/body-measurements/2026-01-02');
  });

  it('UC 2.50: lets 409 ALREADY_MEASURED_TODAY through and sends nothing', async () => {
    useFakes(bodyService, {
      recordToday: async () => {
        throw alreadyMeasuredToday('2026-11-15');
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.recordToday(fakeReq({ user: receptionist, params: { memberId: 12 }, body: { weight: 70, height: 175 } }), res),
      409,
      'ALREADY_MEASURED_TODAY',
    );
    assert.equal(res.statusCode, undefined);
    assert.deepEqual(res.headers, {});
  });

  it('UC 2.50: lets 422 VALIDATION_ERROR through when the muscle mass is not below the weight (BOD-03)', async () => {
    useFakes(bodyService, {
      recordToday: async () => {
        throw muscleNotBelowWeight();
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.recordToday(
        fakeReq({ user: receptionist, params: { memberId: 12 }, body: { weight: 70, height: 175, muscleMass: 70 } }),
        res,
      ),
      422,
      'VALIDATION_ERROR',
    );
    assert.equal(res.statusCode, undefined);
  });

  it('UC 2.50: lets 404 NOT_FOUND through when the member does not exist', async () => {
    useFakes(bodyService, {
      recordToday: async () => {
        throw notFound('member');
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.recordToday(fakeReq({ user: receptionist, params: { memberId: 999 }, body: { weight: 70, height: 175 } }), res),
      404,
      'NOT_FOUND',
    );
    assert.equal(res.statusCode, undefined);
  });
});

// ---------- PATCH /members/{memberId}/body-measurements/{measureDate} ----------

describe('correct', () => {
  it('UC 2.50: passes the member id, the measure date and the changes to the service and answers 200 with data', async () => {
    const calls = [];
    const corrected = { ...sampleMeasurement, weight: 69.5, bmi: 22.7 };
    useFakes(bodyService, {
      correct: async (...args) => {
        calls.push(args);
        return corrected;
      },
    });
    const req = fakeReq({
      user: receptionist,
      params: { memberId: 12, measureDate: '2026-11-15' },
      body: { weight: 69.5 },
    });
    const res = fakeRes();

    await controller.correct(req, res);

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 12);
    assert.equal(calls[0][1], '2026-11-15');
    assert.deepEqual(calls[0][2], { weight: 69.5 });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: corrected });
  });

  it('UC 2.50: passes null in the changes so the service clears an optional value', async () => {
    let changes;
    useFakes(bodyService, {
      correct: async (memberId, measureDate, c) => {
        changes = c;
        return { ...sampleMeasurement, waistSize: null };
      },
    });
    const res = fakeRes();

    await controller.correct(
      fakeReq({ user: receptionist, params: { memberId: 12, measureDate: '2026-11-15' }, body: { waistSize: null } }),
      res,
    );

    assert.deepEqual(changes, { waistSize: null });
    assert.equal(res.body.data.waistSize, null);
  });

  it('UC 2.50: does not set a Location header', async () => {
    useFakes(bodyService, { correct: async () => sampleMeasurement });
    const res = fakeRes();

    await controller.correct(
      fakeReq({ user: receptionist, params: { memberId: 12, measureDate: '2026-11-15' }, body: { height: 176 } }),
      res,
    );

    assert.deepEqual(res.headers, {});
  });

  it('UC 2.50: lets 404 NOT_FOUND through when the measurement does not exist', async () => {
    useFakes(bodyService, {
      correct: async () => {
        throw notFound('bodyMeasurement');
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.correct(
        fakeReq({ user: receptionist, params: { memberId: 12, measureDate: '2026-10-01' }, body: { weight: 70 } }),
        res,
      ),
      404,
      'NOT_FOUND',
    );
    assert.equal(res.statusCode, undefined);
  });

  it('UC 2.50: lets 422 VALIDATION_ERROR through when the corrected muscle mass is not below the weight (BOD-03)', async () => {
    useFakes(bodyService, {
      correct: async () => {
        throw muscleNotBelowWeight();
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.correct(
        fakeReq({ user: receptionist, params: { memberId: 12, measureDate: '2026-11-15' }, body: { muscleMass: 90 } }),
        res,
      ),
      422,
      'VALIDATION_ERROR',
    );
    assert.equal(res.statusCode, undefined);
  });

  it('UC 2.50: lets 409 ALREADY_MEASURED_TODAY through from a concurrent write', async () => {
    useFakes(bodyService, {
      correct: async () => {
        throw alreadyMeasuredToday(null);
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.correct(
        fakeReq({ user: receptionist, params: { memberId: 12, measureDate: '2026-11-15' }, body: { weight: 70 } }),
        res,
      ),
      409,
      'ALREADY_MEASURED_TODAY',
    );
    assert.equal(res.statusCode, undefined);
  });
});
