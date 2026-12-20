'use strict';
// Unit tests of src/modules/sales/loyalty.routes.js (API Contract v1.2, Section 4.9; UC 2.8, UC 2.40).
// Each test sends a fake request through the router. The real requireAuth / requireRole, validate and
// controller code runs; the loyalty service is a fake, so no database, mail server or network is used.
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

const { AppError, notFound, forbidden, validation, msg } = require('../../../src/shared/errors');
const service = require('../../../src/modules/sales/loyalty.service');
const router = require('../../../src/modules/sales/loyalty.routes');

const BASE = '/api/v1';
const ROLES = ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'];
const NOT_ADMIN = ROLES.filter((r) => r !== 'ADMIN');
const LOYALTY_READERS = ['MEMBER', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'];
const NOT_LOYALTY_READERS = ['PT', 'INSTRUCTOR'];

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

const validTier = () => ({ tierName: 'Gold', tierRank: 3, minYearlyPoints: 500, discountPercent: 10 });

afterEach(() => {
  restoreFakes();
});

describe('loyalty.routes exports', () => {
  it('exports one Express router', () => {
    assert.equal(typeof router, 'function');
    assert.equal(typeof router.handle, 'function');
  });

  it('has no endpoint that changes the points of a member', async () => {
    // Points are added by the invoice transaction (S3-17) and reset by the year-end job (UC 2.41).
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await send(method, '/members/5/loyalty', { body: { loyaltyPoints: 999 } });
      assert.equal(res.matched, false, method);
    }
  });

  it('has no route to read one tier by id', async () => {
    const res = await send('GET', '/member-tiers/1');
    assert.equal(res.matched, false);
  });

  it('does not answer a path that no route declares', async () => {
    const res = await send('GET', '/members/5/unknown');
    assert.equal(res.matched, false);
  });
});

describe('GET /member-tiers (listTiers)', () => {
  it('UC 2.40: returns the whole list without meta', async () => {
    const list = [{ tierId: 1, tierName: 'Silver', tierRank: 1, minYearlyPoints: 0, discountPercent: 0, memberCount: 4 }];
    const calls = fakeService('listTiers', async () => list);
    const res = await send('GET', '/member-tiers');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: list });
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.40: lets every logged-in role read the tiers', async () => {
    fakeService('listTiers', async () => []);
    for (const role of ROLES) {
      const res = await send('GET', '/member-tiers', { role });
      assert.equal(res.statusCode, 200, role);
    }
  });

  it('UC 2.40: answers 401 UNAUTHENTICATED to an anonymous caller', async () => {
    const calls = fakeService('listTiers', async () => []);
    await rejectsWith(send('GET', '/member-tiers', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.40: passes an error of the service on', async () => {
    fakeService('listTiers', async () => {
      throw dbError(1205);
    });
    await rejectsWith(send('GET', '/member-tiers'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('POST /member-tiers (createTier)', () => {
  it('UC 2.40: creates a tier for the Admin with 201 and a Location header', async () => {
    const calls = fakeService('createTier', async (b) => ({ tierId: 9, ...b }));
    const res = await send('POST', '/member-tiers', {
      body: { tierName: '  Gold  ', tierRank: '3', minYearlyPoints: '500', discountPercent: '10', extra: 'x' },
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, '/api/v1/member-tiers/9');
    assert.deepEqual(res.body, { data: { tierId: 9, ...validTier() } });
    // Trimmed, coerced and without unknown keys before the service sees the body.
    assert.deepEqual(calls.calls[0].arguments, [validTier()]);
  });

  it('UC 2.40: answers 401 UNAUTHENTICATED to an anonymous caller', async () => {
    const calls = fakeService('createTier', async () => ({ tierId: 1 }));
    await rejectsWith(send('POST', '/member-tiers', { role: null, body: validTier() }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.40: only lets the Admin create a tier, not even a Branch Manager', async () => {
    const calls = fakeService('createTier', async () => ({ tierId: 1 }));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('POST', '/member-tiers', { role, body: validTier() }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.40: checks the role before the body', async () => {
    await rejectsWith(send('POST', '/member-tiers', { role: 'MEMBER', body: {} }), 403, 'FORBIDDEN');
  });

  it('UC 2.40: reports every missing field of an empty or missing body', async () => {
    const expected = [
      { field: 'tierName', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
      { field: 'tierRank' },
      { field: 'minYearlyPoints' },
      { field: 'discountPercent' },
    ];
    await rejectsWithDetails(send('POST', '/member-tiers', { body: {} }), expected);
    await rejectsWithDetails(send('POST', '/member-tiers', {}), expected);
  });

  it('UC 2.40: rejects a blank tier name with 422', async () => {
    await rejectsWithDetails(send('POST', '/member-tiers', { body: { ...validTier(), tierName: '   ' } }), [
      { field: 'tierName', code: 'OUT_OF_RANGE', message: 'Không được để trống.' },
    ]);
  });

  it('UC 2.40: accepts a tier name of 50 characters and rejects 51', async () => {
    fakeService('createTier', async (b) => ({ tierId: 1, ...b }));
    const ok = await send('POST', '/member-tiers', { body: { ...validTier(), tierName: 'a'.repeat(50) } });
    assert.equal(ok.statusCode, 201);
    await rejectsWithDetails(send('POST', '/member-tiers', { body: { ...validTier(), tierName: 'a'.repeat(51) } }), [
      { field: 'tierName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.40: accepts a rank from 1 to 100 and rejects 0 and 101', async () => {
    fakeService('createTier', async (b) => ({ tierId: 1, ...b }));
    for (const tierRank of [1, 100]) {
      assert.equal((await send('POST', '/member-tiers', { body: { ...validTier(), tierRank } })).statusCode, 201);
    }
    for (const tierRank of [0, 101]) {
      await rejectsWithDetails(send('POST', '/member-tiers', { body: { ...validTier(), tierRank } }), [
        { field: 'tierRank', code: 'OUT_OF_RANGE' },
      ]);
    }
  });

  it('UC 2.40: accepts a threshold from 0 to 1000000 and rejects -1 and 1000001', async () => {
    fakeService('createTier', async (b) => ({ tierId: 1, ...b }));
    for (const minYearlyPoints of [0, 1000000]) {
      assert.equal((await send('POST', '/member-tiers', { body: { ...validTier(), minYearlyPoints } })).statusCode, 201);
    }
    for (const minYearlyPoints of [-1, 1000001]) {
      await rejectsWithDetails(send('POST', '/member-tiers', { body: { ...validTier(), minYearlyPoints } }), [
        { field: 'minYearlyPoints', code: 'OUT_OF_RANGE' },
      ]);
    }
  });

  it('UC 2.40: CK_MemberTier_Discount: accepts a discount from 0 to 100 and rejects -1 and 101', async () => {
    fakeService('createTier', async (b) => ({ tierId: 1, ...b }));
    for (const discountPercent of [0, 100]) {
      assert.equal((await send('POST', '/member-tiers', { body: { ...validTier(), discountPercent } })).statusCode, 201);
    }
    for (const discountPercent of [-1, 101]) {
      await rejectsWithDetails(send('POST', '/member-tiers', { body: { ...validTier(), discountPercent } }), [
        { field: 'discountPercent', code: 'OUT_OF_RANGE' },
      ]);
    }
  });

  it('UC 2.40: rejects numbers that are not integers with 422', async () => {
    await rejectsWithDetails(
      send('POST', '/member-tiers', { body: { ...validTier(), tierRank: 1.5, minYearlyPoints: 10.5, discountPercent: 12.5 } }),
      [{ field: 'tierRank' }, { field: 'minYearlyPoints' }, { field: 'discountPercent' }],
    );
  });

  it('UC 2.40: rejects a number field that is not a number with 422 INVALID_TYPE', async () => {
    await rejectsWithDetails(send('POST', '/member-tiers', { body: { ...validTier(), tierRank: 'abc' } }), [
      { field: 'tierRank', code: 'INVALID_TYPE' },
    ]);
  });

  it('UC 2.40: LOY-01: passes 409 DUPLICATE_VALUE of the service on', async () => {
    fakeService('createTier', async () => {
      throw new AppError(409, 'DUPLICATE_VALUE', msg('a', 'b'), [{ field: 'tierName', code: 'DUPLICATE_VALUE' }]);
    });
    await rejectsWith(send('POST', '/member-tiers', { body: validTier() }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.40: LOY-01: passes 422 of a wrong tier order on', async () => {
    fakeService('createTier', async () => {
      throw validation([{ field: 'minYearlyPoints', code: 'TIER_ORDER', message: msg('a', 'b') }]);
    });
    await rejectsWith(send('POST', '/member-tiers', { body: validTier() }), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.40: passes 409 DUPLICATE_VALUE of a unique index on', async () => {
    fakeService('createTier', async () => {
      throw dbError(2627);
    });
    await rejectsWith(send('POST', '/member-tiers', { body: validTier() }), 409, 'DUPLICATE_VALUE');
  });
});

describe('PATCH /member-tiers/:tierId (updateTier)', () => {
  it('UC 2.40: updates one field with the id and the value converted to numbers', async () => {
    const calls = fakeService('updateTier', async (id, b) => ({ tierId: id, ...b }));
    const res = await send('PATCH', '/member-tiers/4', { body: { discountPercent: '15', extra: 1 } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { tierId: 4, discountPercent: 15 } });
    assert.deepEqual(calls.calls[0].arguments, [4, { discountPercent: 15 }]);
  });

  it('UC 2.40: trims the new tier name', async () => {
    const calls = fakeService('updateTier', async (id, b) => ({ tierId: id, ...b }));
    await send('PATCH', '/member-tiers/4', { body: { tierName: ' Platinum ' } });
    assert.deepEqual(calls.calls[0].arguments, [4, { tierName: 'Platinum' }]);
  });

  it('UC 2.40: rejects an empty body with "Send at least one field."', async () => {
    const calls = fakeService('updateTier', async () => ({}));
    await rejectsWithDetails(send('PATCH', '/member-tiers/4', { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one field.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.40: rejects a body with only unknown keys, because they are stripped', async () => {
    await rejectsWithDetails(send('PATCH', '/member-tiers/4', { body: { memberCount: 3 } }), [
      { field: '', message: 'Cần gửi ít nhất một thông tin.' },
    ]);
  });

  it('UC 2.40: applies the field rules of POST', async () => {
    await rejectsWithDetails(send('PATCH', '/member-tiers/4', { body: { tierRank: 0, discountPercent: 101, tierName: '' } }), [
      { field: 'tierRank', code: 'OUT_OF_RANGE' },
      { field: 'discountPercent', code: 'OUT_OF_RANGE' },
      { field: 'tierName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.40: rejects a tier id that is not a positive integer with 422', async () => {
    await rejectsWithDetails(send('PATCH', '/member-tiers/abc', { body: { discountPercent: 5 } }), [
      { field: 'tierId', code: 'INVALID_TYPE' },
    ]);
    await rejectsWithDetails(send('PATCH', '/member-tiers/0', { body: { discountPercent: 5 } }), [
      { field: 'tierId', code: 'OUT_OF_RANGE' },
    ]);
    await rejectsWithDetails(send('PATCH', '/member-tiers/1.5', { body: { discountPercent: 5 } }), [{ field: 'tierId' }]);
  });

  it('UC 2.40: reports a bad id and a bad body together', async () => {
    await rejectsWithDetails(send('PATCH', '/member-tiers/-1', { body: { minYearlyPoints: -5 } }), [
      { field: 'tierId' },
      { field: 'minYearlyPoints' },
    ]);
  });

  it('UC 2.40: only lets the Admin update a tier', async () => {
    const calls = fakeService('updateTier', async () => ({}));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('PATCH', '/member-tiers/4', { role, body: { discountPercent: 5 } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('PATCH', '/member-tiers/4', { role: null, body: { discountPercent: 5 } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.40: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('updateTier', async () => {
      throw notFound('memberTier');
    });
    await rejectsWith(send('PATCH', '/member-tiers/99', { body: { discountPercent: 5 } }), 404, 'NOT_FOUND');
  });

  it('UC 2.40: LOY-01: passes 409 DUPLICATE_VALUE and 422 TIER_ORDER of the service on', async () => {
    fakeService('updateTier', async () => {
      throw new AppError(409, 'DUPLICATE_VALUE', msg('a', 'b'));
    });
    await rejectsWith(send('PATCH', '/member-tiers/4', { body: { tierRank: 2 } }), 409, 'DUPLICATE_VALUE');
    restoreFakes();
    fakeService('updateTier', async () => {
      throw validation([{ field: 'minYearlyPoints', code: 'TIER_ORDER', message: msg('a', 'b') }]);
    });
    await rejectsWith(send('PATCH', '/member-tiers/4', { body: { minYearlyPoints: 1 } }), 422, 'VALIDATION_ERROR');
  });
});

describe('DELETE /member-tiers/:tierId (deleteTier)', () => {
  it('UC 2.40: deletes a tier with 204 and the id converted to a number', async () => {
    const calls = fakeService('deleteTier', async () => undefined);
    const res = await send('DELETE', '/member-tiers/6');
    assert.equal(res.statusCode, 204);
    assert.equal(res.body, undefined);
    assert.deepEqual(calls.calls[0].arguments, [6]);
  });

  it('UC 2.40: rejects a bad tier id with 422', async () => {
    const calls = fakeService('deleteTier', async () => undefined);
    await rejectsWithDetails(send('DELETE', '/member-tiers/x'), [{ field: 'tierId', code: 'INVALID_TYPE' }]);
    await rejectsWithDetails(send('DELETE', '/member-tiers/0'), [{ field: 'tierId', code: 'OUT_OF_RANGE' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.40: only lets the Admin delete a tier', async () => {
    const calls = fakeService('deleteTier', async () => undefined);
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('DELETE', '/member-tiers/6', { role }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('DELETE', '/member-tiers/6', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.40 alternative flow 2: passes 409 TIER_HAS_MEMBERS of the service on', async () => {
    fakeService('deleteTier', async () => {
      throw new AppError(409, 'TIER_HAS_MEMBERS', msg('a', 'b'));
    });
    await rejectsWith(send('DELETE', '/member-tiers/6'), 409, 'TIER_HAS_MEMBERS');
  });

  it('UC 2.40: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('deleteTier', async () => {
      throw notFound('memberTier');
    });
    await rejectsWith(send('DELETE', '/member-tiers/99'), 404, 'NOT_FOUND');
  });

  it('UC 2.40: passes 409 BUSINESS_RULE_VIOLATION of a foreign key on', async () => {
    fakeService('deleteTier', async () => {
      throw dbError(547);
    });
    await rejectsWith(send('DELETE', '/member-tiers/6'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('GET /members/:memberId/loyalty (getMemberLoyalty)', () => {
  const loyalty = {
    memberId: 42,
    tier: { tierId: 2, tierName: 'Silver', tierRank: 2 },
    discountPercent: 5,
    loyaltyPoints: 120,
    pointsYear: 2026,
    nextTier: { tierId: 3, tierName: 'Gold', tierRank: 3 },
    pointsToNextTier: 380,
  };

  it('UC 2.8: returns the loyalty of a member with the id converted to a number', async () => {
    const calls = fakeService('getMemberLoyalty', async () => loyalty);
    const res = await send('GET', '/members/42/loyalty', { role: 'RECEPTIONIST' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: loyalty });
    const [user, memberId] = calls.calls[0].arguments;
    assert.equal(user.role, 'RECEPTIONIST');
    assert.equal(memberId, 42);
  });

  it('UC 2.8: "me" means the member of the token', async () => {
    const calls = fakeService('getMemberLoyalty', async () => loyalty);
    const res = await send('GET', '/members/me/loyalty', { role: 'MEMBER' });
    assert.equal(res.statusCode, 200);
    const [user, memberId] = calls.calls[0].arguments;
    assert.equal(user.role, 'MEMBER');
    assert.equal(memberId, 100);
  });

  it('UC 2.8: answers 403 FORBIDDEN to a staff member who asks for "me"', async () => {
    const calls = fakeService('getMemberLoyalty', async () => loyalty);
    for (const role of ['RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN']) {
      await rejectsWith(send('GET', '/members/me/loyalty', { role }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.8: lets the Member, Receptionist, Branch Manager and Admin read the loyalty', async () => {
    fakeService('getMemberLoyalty', async () => loyalty);
    for (const role of LOYALTY_READERS) {
      assert.equal((await send('GET', '/members/100/loyalty', { role })).statusCode, 200, role);
    }
  });

  it('UC 2.8: answers 403 FORBIDDEN to a PT and an Instructor', async () => {
    const calls = fakeService('getMemberLoyalty', async () => loyalty);
    for (const role of NOT_LOYALTY_READERS) {
      await rejectsWith(send('GET', '/members/42/loyalty', { role }), 403, 'FORBIDDEN');
      await rejectsWith(send('GET', '/members/me/loyalty', { role }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.8: answers 401 UNAUTHENTICATED to an anonymous caller', async () => {
    await rejectsWith(send('GET', '/members/42/loyalty', { role: null }), 401, 'UNAUTHENTICATED');
  });

  it('UC 2.8: checks the role before the member id', async () => {
    await rejectsWith(send('GET', '/members/abc/loyalty', { role: 'PT' }), 403, 'FORBIDDEN');
  });

  it('UC 2.8: rejects a member id that is neither "me" nor a positive integer with 422', async () => {
    const calls = fakeService('getMemberLoyalty', async () => loyalty);
    for (const bad of ['abc', '0', '-3', '1.5', 'ME']) {
      await rejectsWithDetails(send('GET', `/members/${bad}/loyalty`, { role: 'ADMIN' }), [{ field: 'memberId' }]);
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.8: passes 403 FORBIDDEN of the service on when a member asks for another member', async () => {
    const calls = fakeService('getMemberLoyalty', async () => {
      throw forbidden();
    });
    await rejectsWith(send('GET', '/members/7/loyalty', { role: 'MEMBER' }), 403, 'FORBIDDEN');
    assert.equal(calls.calls[0].arguments[1], 7);
  });

  it('UC 2.8: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('getMemberLoyalty', async () => {
      throw notFound('member');
    });
    await rejectsWith(send('GET', '/members/999/loyalty'), 404, 'NOT_FOUND');
  });
});
