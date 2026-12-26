'use strict';
const { describe, it, afterEach } = require('node:test');
const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');

const memberService = require('../../../src/modules/member/member.service');
const { AppError, notFound, forbidden } = require('../../../src/shared/errors');
const controller = require('../../../src/modules/member/member.controller');

// A small stand-in for the Express response that records what the handler sends.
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

const MEMBER_USER = { accountId: 7, role: 'MEMBER', memberId: 12 };
const STAFF_USER = { accountId: 2, role: 'RECEPTIONIST', branchId: 1 };

const SAMPLE_MEMBER = {
  memberId: 12,
  fullName: 'Nguyen Van A',
  phoneNumber: '0901234567',
  nationalId: '012345678901',
  gender: 'MALE',
  dateOfBirth: '1995-04-01',
  email: 'a@example.com',
  registeredDate: '2026-01-10',
  tier: { tierId: 1, tierName: 'Silver', tierRank: 1 },
  accountStatus: 'ACTIVE',
};

afterEach(() => restoreFakes());

describe('member.controller getMember', () => {
  it('UC 2.5: getMember sends 200 with the member from the service in data', async () => {
    const calls = [];
    useFakes(memberService, {
      getMember: async (...args) => {
        calls.push(args);
        return SAMPLE_MEMBER;
      },
    });
    const res = fakeRes();
    await controller.getMember({ user: STAFF_USER, params: { memberId: '12' } }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: SAMPLE_MEMBER });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], [STAFF_USER, '12']);
  });

  it('UC 2.5: getMember passes the raw "me" id to the service unchanged', async () => {
    let seen;
    useFakes(memberService, {
      getMember: async (user, rawId) => {
        seen = { user, rawId };
        return SAMPLE_MEMBER;
      },
    });
    const res = fakeRes();
    await controller.getMember({ user: MEMBER_USER, params: { memberId: 'me' } }, res);

    assert.equal(seen.user, MEMBER_USER);
    assert.equal(seen.rawId, 'me');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: SAMPLE_MEMBER });
  });

  it('UC 2.5: getMember sends no meta in the answer', async () => {
    useFakes(memberService, { getMember: async () => SAMPLE_MEMBER });
    const res = fakeRes();
    await controller.getMember({ user: STAFF_USER, params: { memberId: '12' } }, res);
    assert.equal(Object.prototype.hasOwnProperty.call(res.body, 'meta'), false);
  });

  it('UC 2.5: getMember lets a 404 NOT_FOUND of the service reach the error handler', async () => {
    useFakes(memberService, {
      getMember: async () => {
        throw notFound('member');
      },
    });
    const res = fakeRes();
    await rejectsWith(
      controller.getMember({ user: STAFF_USER, params: { memberId: '999' } }, res),
      404,
      'NOT_FOUND',
    );
    assert.equal(res.statusCode, undefined);
    assert.equal(res.body, undefined);
  });

  it('UC 2.5: getMember lets a 403 FORBIDDEN of the service reach the error handler', async () => {
    useFakes(memberService, {
      getMember: async () => {
        throw forbidden();
      },
    });
    const res = fakeRes();
    await rejectsWith(
      controller.getMember({ user: MEMBER_USER, params: { memberId: '13' } }, res),
      403,
      'FORBIDDEN',
    );
    assert.equal(res.body, undefined);
  });
});

describe('member.controller updateMember', () => {
  it('UC 2.5: updateMember sends 200 with the updated member in data', async () => {
    const calls = [];
    const updated = { ...SAMPLE_MEMBER, phoneNumber: '0909999999' };
    useFakes(memberService, {
      updateMember: async (...args) => {
        calls.push(args);
        return updated;
      },
    });
    const body = { phoneNumber: '0909999999' };
    const res = fakeRes();
    await controller.updateMember({ user: MEMBER_USER, params: { memberId: 'me' }, body }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: updated });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], MEMBER_USER);
    assert.equal(calls[0][1], 'me');
    assert.equal(calls[0][2], body);
  });

  it('UC 2.5: updateMember passes the staff user, the id and the whole body to the service', async () => {
    let seen;
    useFakes(memberService, {
      updateMember: async (user, rawId, changes) => {
        seen = { user, rawId, changes };
        return SAMPLE_MEMBER;
      },
    });
    const body = { fullName: 'Nguyen Van B', nationalId: '012345678902', gender: 'FEMALE' };
    const res = fakeRes();
    await controller.updateMember({ user: STAFF_USER, params: { memberId: '12' }, body }, res);

    assert.equal(seen.user, STAFF_USER);
    assert.equal(seen.rawId, '12');
    assert.deepEqual(seen.changes, body);
    assert.equal(res.statusCode, 200);
  });

  it('UC 2.5: updateMember lets a 403 FORBIDDEN for a member changing a staff-only field reach the error handler', async () => {
    useFakes(memberService, {
      updateMember: async () => {
        throw forbidden();
      },
    });
    const res = fakeRes();
    await rejectsWith(
      controller.updateMember(
        { user: MEMBER_USER, params: { memberId: 'me' }, body: { fullName: 'X' } },
        res,
      ),
      403,
      'FORBIDDEN',
    );
    assert.equal(res.statusCode, undefined);
    assert.equal(res.body, undefined);
  });

  it('UC 2.5: updateMember lets a 409 DUPLICATE_VALUE with the fields reach the error handler', async () => {
    const details = [{ field: 'phoneNumber', code: 'DUPLICATE_VALUE' }];
    useFakes(memberService, {
      updateMember: async () => {
        throw new AppError(409, 'DUPLICATE_VALUE', 'duplicate', details);
      },
    });
    const res = fakeRes();
    const promise = controller.updateMember(
      { user: STAFF_USER, params: { memberId: '12' }, body: { phoneNumber: '0900000000' } },
      res,
    );
    await rejectsWith(promise, 409, 'DUPLICATE_VALUE');
    await assert.rejects(promise, (err) => {
      assert.deepEqual(err.details, details);
      return true;
    });
    assert.equal(res.body, undefined);
  });

  it('UC 2.5: updateMember lets a 404 NOT_FOUND of the service reach the error handler', async () => {
    useFakes(memberService, {
      updateMember: async () => {
        throw notFound('member');
      },
    });
    const res = fakeRes();
    await rejectsWith(
      controller.updateMember(
        { user: STAFF_USER, params: { memberId: '999' }, body: { email: 'b@example.com' } },
        res,
      ),
      404,
      'NOT_FOUND',
    );
    assert.equal(res.body, undefined);
  });
});
