'use strict';
// Unit tests of src/modules/branch/branch.controller.js (SAD 4.13, UC 2.6, UC 2.23).
// The branch service is replaced with fakes; the handlers are called with fake req / res objects.
// No database, network or AI service is used.
const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');

const branchService = require('../../../src/modules/branch/branch.service');
const { AppError, msg, notFound, validation } = require('../../../src/shared/errors');
const controller = require('../../../src/modules/branch/branch.controller');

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
  return { params: {}, body: {}, query: {}, user: undefined, ...parts };
}

// Errors as the service builds them (BRA-01, BRA-02, unknown amenity, missing resource).
const duplicateBranch = (fields) =>
  new AppError(409, 'DUPLICATE_VALUE', msg('dup', 'dup'), fields.map((field) => ({ field, code: 'DUPLICATE_VALUE' })));
const duplicateAmenity = () =>
  new AppError(409, 'DUPLICATE_VALUE', msg('dup', 'dup'), [{ field: 'amenityName', code: 'DUPLICATE_VALUE' }]);
const openAfterClose = (field) =>
  validation([{ field, code: 'OUT_OF_RANGE', message: msg('BRA-02', 'BRA-02') }]);
const unknownAmenity = () =>
  validation([{ field: 'amenityIds', code: 'INVALID_VALUE', message: msg('x', 'x') }]);

const sampleBranch = {
  branchId: 3,
  branchName: 'FITLife Quan 1',
  phoneNumber: '0281234567',
  address: '1 Le Loi',
  openTime: '06:00',
  closeTime: '22:00',
  maxCapacity: 120,
  amenities: [{ amenityId: 1, amenityName: 'Sauna', description: null }],
  manager: { employeeId: 7, fullName: 'Tran B' },
  managerName: 'Tran B',
  occupancy: null,
};
const sampleAmenity = { amenityId: 5, amenityName: 'Pool', description: 'Indoor pool' };

afterEach(() => restoreFakes());

describe('branch.controller exports', () => {
  it('exports every handler of the branch and amenity endpoints', () => {
    const names = [
      'listBranches', 'getBranch', 'createBranch', 'updateBranch',
      'setBranchAmenities', 'listAmenities', 'createAmenity', 'updateAmenity',
    ];
    for (const name of names) assert.equal(typeof controller[name], 'function', name);
  });
});

// ---------- /branches ----------

describe('listBranches', () => {
  it('UC 2.6: answers 200 with the whole list in data and no meta', async () => {
    const branches = [sampleBranch, { ...sampleBranch, branchId: 4, branchName: 'FITLife Quan 3' }];
    let calls = 0;
    useFakes(branchService, {
      listBranches: async (...args) => { calls++; assert.equal(args.length, 0); return branches; },
    });
    const res = fakeRes();
    await controller.listBranches(fakeReq(), res);
    assert.equal(calls, 1);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: branches });
    assert.equal('meta' in res.body, false);
  });

  it('UC 2.6: answers 200 with an empty list when there is no branch', async () => {
    useFakes(branchService, { listBranches: async () => [] });
    const res = fakeRes();
    await controller.listBranches(fakeReq(), res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [] });
  });

  it('UC 2.6: passes a service error on to the error handler', async () => {
    const err = new Error('boom');
    useFakes(branchService, { listBranches: async () => { throw err; } });
    const res = fakeRes();
    await assert.rejects(controller.listBranches(fakeReq(), res), err);
    assert.equal(res.statusCode, undefined);
  });
});

describe('getBranch', () => {
  it('UC 2.6: passes the branchId of the path and answers 200 with the branch', async () => {
    let seen;
    useFakes(branchService, {
      getBranch: async (...args) => { seen = args; return sampleBranch; },
    });
    const res = fakeRes();
    await controller.getBranch(fakeReq({ params: { branchId: '3' } }), res);
    // Only the id is passed, so the service reads the live occupancy (no transaction).
    assert.deepEqual(seen, ['3']);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: sampleBranch });
  });

  it('UC 2.6: rejects with 404 NOT_FOUND when the branch does not exist', async () => {
    useFakes(branchService, { getBranch: async () => { throw notFound('branch'); } });
    const res = fakeRes();
    await rejectsWith(controller.getBranch(fakeReq({ params: { branchId: '99' } }), res), 404, 'NOT_FOUND');
    assert.equal(res.statusCode, undefined);
  });
});

describe('createBranch', () => {
  it('UC 2.23: passes the body and answers 201 with the branch and its Location', async () => {
    const body = {
      branchName: 'FITLife Quan 1', phoneNumber: '0281234567', address: '1 Le Loi',
      openTime: '06:00', closeTime: '22:00', maxCapacity: 120, amenityIds: [1],
    };
    let seen;
    useFakes(branchService, { createBranch: async (...args) => { seen = args; return sampleBranch; } });
    const res = fakeRes();
    await controller.createBranch(fakeReq({ body }), res);
    assert.deepEqual(seen, [body]);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/branches/3');
    assert.deepEqual(res.body, { data: sampleBranch });
  });

  it('UC 2.23: BRA-01: rejects with 409 DUPLICATE_VALUE when name, phone or address is used', async () => {
    useFakes(branchService, {
      createBranch: async () => { throw duplicateBranch(['branchName', 'phoneNumber']); },
    });
    const res = fakeRes();
    await rejectsWith(controller.createBranch(fakeReq({ body: { branchName: 'x' } }), res), 409, 'DUPLICATE_VALUE');
    assert.equal(res.statusCode, undefined);
    assert.deepEqual(res.headers, {});
  });

  it('UC 2.23: BRA-02: rejects with 422 VALIDATION_ERROR when opening is not before closing', async () => {
    useFakes(branchService, { createBranch: async () => { throw openAfterClose('closeTime'); } });
    await rejectsWith(
      controller.createBranch(fakeReq({ body: { openTime: '22:00', closeTime: '06:00' } }), fakeRes()),
      422, 'VALIDATION_ERROR',
    );
  });

  it('UC 2.23: rejects with 422 VALIDATION_ERROR when an amenity id is unknown', async () => {
    useFakes(branchService, { createBranch: async () => { throw unknownAmenity(); } });
    await rejectsWith(controller.createBranch(fakeReq({ body: { amenityIds: [404] } }), fakeRes()), 422, 'VALIDATION_ERROR');
  });
});

describe('updateBranch', () => {
  it('UC 2.23: passes the branchId and the changes and answers 200 with the branch', async () => {
    const changes = { maxCapacity: 150 };
    const updated = { ...sampleBranch, maxCapacity: 150 };
    let seen;
    useFakes(branchService, { updateBranch: async (...args) => { seen = args; return updated; } });
    const res = fakeRes();
    await controller.updateBranch(fakeReq({ params: { branchId: '3' }, body: changes }), res);
    assert.deepEqual(seen, ['3', changes]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: updated });
    assert.deepEqual(res.headers, {});
  });

  it('UC 2.23: rejects with 404 NOT_FOUND when the branch does not exist', async () => {
    useFakes(branchService, { updateBranch: async () => { throw notFound('branch'); } });
    await rejectsWith(controller.updateBranch(fakeReq({ params: { branchId: '99' }, body: {} }), fakeRes()), 404, 'NOT_FOUND');
  });

  it('UC 2.23: BRA-02: rejects with 422 VALIDATION_ERROR when the new times are not in order', async () => {
    useFakes(branchService, { updateBranch: async () => { throw openAfterClose('openTime'); } });
    await rejectsWith(
      controller.updateBranch(fakeReq({ params: { branchId: '3' }, body: { openTime: '23:00' } }), fakeRes()),
      422, 'VALIDATION_ERROR',
    );
  });

  it('UC 2.23: BRA-01: rejects with 409 DUPLICATE_VALUE when the new address is used', async () => {
    useFakes(branchService, { updateBranch: async () => { throw duplicateBranch(['address']); } });
    await rejectsWith(
      controller.updateBranch(fakeReq({ params: { branchId: '3' }, body: { address: '2 Le Loi' } }), fakeRes()),
      409, 'DUPLICATE_VALUE',
    );
  });
});

describe('setBranchAmenities', () => {
  it('UC 2.23: passes the branchId and amenityIds and answers 200 with the amenities', async () => {
    const amenities = [{ amenityId: 1, amenityName: 'Sauna', description: null }, sampleAmenity];
    let seen;
    useFakes(branchService, { setBranchAmenities: async (...args) => { seen = args; return amenities; } });
    const res = fakeRes();
    await controller.setBranchAmenities(fakeReq({ params: { branchId: '3' }, body: { amenityIds: [1, 5] } }), res);
    assert.deepEqual(seen, ['3', [1, 5]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: amenities });
  });

  it('UC 2.23: accepts an empty list and answers 200 with no amenities', async () => {
    let seen;
    useFakes(branchService, { setBranchAmenities: async (...args) => { seen = args; return []; } });
    const res = fakeRes();
    await controller.setBranchAmenities(fakeReq({ params: { branchId: '3' }, body: { amenityIds: [] } }), res);
    assert.deepEqual(seen, ['3', []]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [] });
  });

  it('UC 2.23: rejects with 404 NOT_FOUND when the branch does not exist', async () => {
    useFakes(branchService, { setBranchAmenities: async () => { throw notFound('branch'); } });
    await rejectsWith(
      controller.setBranchAmenities(fakeReq({ params: { branchId: '99' }, body: { amenityIds: [1] } }), fakeRes()),
      404, 'NOT_FOUND',
    );
  });

  it('UC 2.23: rejects with 422 VALIDATION_ERROR when an amenity id is unknown', async () => {
    useFakes(branchService, { setBranchAmenities: async () => { throw unknownAmenity(); } });
    await rejectsWith(
      controller.setBranchAmenities(fakeReq({ params: { branchId: '3' }, body: { amenityIds: [404] } }), fakeRes()),
      422, 'VALIDATION_ERROR',
    );
  });
});

// ---------- /amenities ----------

describe('listAmenities', () => {
  it('UC 2.6, 2.23: answers 200 with the amenities in data and no meta', async () => {
    const amenities = [sampleAmenity];
    let calls = 0;
    useFakes(branchService, {
      listAmenities: async (...args) => { calls++; assert.equal(args.length, 0); return amenities; },
    });
    const res = fakeRes();
    await controller.listAmenities(fakeReq(), res);
    assert.equal(calls, 1);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: amenities });
  });

  it('UC 2.6, 2.23: passes a service error on to the error handler', async () => {
    const err = new Error('boom');
    useFakes(branchService, { listAmenities: async () => { throw err; } });
    await assert.rejects(controller.listAmenities(fakeReq(), fakeRes()), err);
  });
});

describe('createAmenity', () => {
  it('UC 2.23: BRA-04: creates an amenity without a branch and answers 201 with its Location', async () => {
    const body = { amenityName: 'Pool', description: 'Indoor pool' };
    let seen;
    useFakes(branchService, { createAmenity: async (...args) => { seen = args; return sampleAmenity; } });
    const res = fakeRes();
    await controller.createAmenity(fakeReq({ body }), res);
    assert.deepEqual(seen, [body]);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/amenities/5');
    assert.deepEqual(res.body, { data: sampleAmenity });
  });

  it('UC 2.23: rejects with 409 DUPLICATE_VALUE when the amenity name is used', async () => {
    useFakes(branchService, { createAmenity: async () => { throw duplicateAmenity(); } });
    const res = fakeRes();
    await rejectsWith(controller.createAmenity(fakeReq({ body: { amenityName: 'Pool' } }), res), 409, 'DUPLICATE_VALUE');
    assert.equal(res.statusCode, undefined);
    assert.deepEqual(res.headers, {});
  });
});

describe('updateAmenity', () => {
  it('UC 2.23: passes the amenityId and the changes and answers 200 with the amenity', async () => {
    const changes = { description: 'Heated pool' };
    const updated = { ...sampleAmenity, description: 'Heated pool' };
    let seen;
    useFakes(branchService, { updateAmenity: async (...args) => { seen = args; return updated; } });
    const res = fakeRes();
    await controller.updateAmenity(fakeReq({ params: { amenityId: '5' }, body: changes }), res);
    assert.deepEqual(seen, ['5', changes]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: updated });
  });

  it('UC 2.23: rejects with 404 NOT_FOUND when the amenity does not exist', async () => {
    useFakes(branchService, { updateAmenity: async () => { throw notFound('amenity'); } });
    await rejectsWith(
      controller.updateAmenity(fakeReq({ params: { amenityId: '99' }, body: { description: 'x' } }), fakeRes()),
      404, 'NOT_FOUND',
    );
  });

  it('UC 2.23: rejects with 409 DUPLICATE_VALUE when the new name is used by another amenity', async () => {
    useFakes(branchService, { updateAmenity: async () => { throw duplicateAmenity(); } });
    await rejectsWith(
      controller.updateAmenity(fakeReq({ params: { amenityId: '5' }, body: { amenityName: 'Sauna' } }), fakeRes()),
      409, 'DUPLICATE_VALUE',
    );
  });
});
