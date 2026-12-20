'use strict';
// Unit tests for src/modules/member/memberAccess.js (API Contract v1.2, Section 3.2).
// The component only depends on ROLES and the error factories; nothing touches a database or the network.
const { assert, rejectsWith, restoreFakes } = require('../../helpers');

const { describe, it, afterEach } = require('node:test');
const { ROLES } = require('../../../src/middleware/auth');
const { resolveMemberId, assertMayReachMember } = require('../../../src/modules/member/memberAccess');

// The functions are synchronous; wrap them so rejectsWith can check the AppError status and code.
const run = (fn) => (async () => fn())();

const member = (personId) => ({ role: ROLES.MEMBER, personId });
const STAFF_ROLES = [ROLES.RECEPTIONIST, ROLES.PT, ROLES.INSTRUCTOR, ROLES.BRANCH_MANAGER, ROLES.ADMIN];

afterEach(() => restoreFakes());

describe('resolveMemberId', () => {
  it('UC 2.5: resolves me to the person id of a Member token', () => {
    assert.equal(resolveMemberId(member(42), 'me'), 42);
  });

  it('UC 2.5: returns the member id of me as a number when the token holds a string', () => {
    const id = resolveMemberId(member('42'), 'me');
    assert.equal(id, 42);
    assert.equal(typeof id, 'number');
  });

  for (const role of STAFF_ROLES) {
    it(`UC 2.5: rejects me with 404 NOT_FOUND for the employee role ${role}`, async () => {
      await rejectsWith(run(() => resolveMemberId({ role, personId: 7 }, 'me')), 404, 'NOT_FOUND');
    });
  }

  it('UC 2.5: names the member resource in the 404 of me for an employee', () => {
    assert.throws(
      () => resolveMemberId({ role: ROLES.ADMIN, personId: 7 }, 'me'),
      (err) => {
        assert.equal(err.name, 'AppError');
        assert.deepEqual(err.details, [{ resource: 'member' }]);
        return true;
      },
    );
  });

  it('UC 2.5: converts a numeric path id to a number for a Member', () => {
    const id = resolveMemberId(member(42), '15');
    assert.equal(id, 15);
    assert.equal(typeof id, 'number');
  });

  it('UC 2.5: converts a numeric path id to a number for staff', () => {
    assert.equal(resolveMemberId({ role: ROLES.RECEPTIONIST, personId: 3 }, '99'), 99);
  });

  it('UC 2.5: does not check access itself when a Member gives another member id', () => {
    // Access is checked by assertMayReachMember, resolveMemberId only reads the path.
    assert.equal(resolveMemberId(member(42), '15'), 15);
  });

  it('UC 2.5: treats only the exact text me as the own member', () => {
    // 'ME' is not 'me', so it is read as a number (NaN); the route validation rejects it before.
    assert.ok(Number.isNaN(resolveMemberId(member(42), 'ME')));
  });
});

describe('assertMayReachMember', () => {
  it('UC 2.5: lets a Member reach their own data', () => {
    assert.doesNotThrow(() => assertMayReachMember(member(42), 42));
  });

  it('UC 2.5: compares the ids of a Member as numbers', () => {
    assert.doesNotThrow(() => assertMayReachMember(member('42'), 42));
    assert.doesNotThrow(() => assertMayReachMember(member(42), '42'));
  });

  it('UC 2.5: returns nothing when access is allowed', () => {
    assert.equal(assertMayReachMember(member(42), 42), undefined);
  });

  it('UC 2.5: rejects a Member who asks for another member with 403 FORBIDDEN', async () => {
    await rejectsWith(run(() => assertMayReachMember(member(42), 15)), 403, 'FORBIDDEN');
  });

  it('UC 2.5: rejects a Member who asks for another member given as a string with 403 FORBIDDEN', async () => {
    await rejectsWith(run(() => assertMayReachMember(member('42'), '15')), 403, 'FORBIDDEN');
  });

  for (const role of STAFF_ROLES) {
    it(`UC 2.5: lets the staff role ${role} reach any member`, () => {
      assert.doesNotThrow(() => assertMayReachMember({ role, personId: 7 }, 15));
    });
  }
});

describe('member access rule', () => {
  it('UC 2.5: lets a Member reach the id that me resolves to', () => {
    const user = member(42);
    const id = resolveMemberId(user, 'me');
    assert.doesNotThrow(() => assertMayReachMember(user, id));
  });

  it('UC 2.5: rejects a Member for the path id of another member after resolving it', async () => {
    const user = member(42);
    const id = resolveMemberId(user, '15');
    await rejectsWith(run(() => assertMayReachMember(user, id)), 403, 'FORBIDDEN');
  });
});
