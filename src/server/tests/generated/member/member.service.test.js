'use strict';
const {
  assert,
  fakeTransaction,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require('../../helpers');
const { describe, it, afterEach } = require('node:test');

const memberRepository = require('../../../src/modules/member/member.repository');
const unitOfWork = require('../../../src/db/unitOfWork');
const { ROLES } = require('../../../src/middleware/auth');
const memberService = require('../../../src/modules/member/member.service');

const TX = { fake: 'tx' };

function memberRow(overrides) {
  return {
    MemberID: 7,
    AccountID: 70,
    FullName: 'Nguyen Van A',
    PhoneNumber: '0901234567',
    NationalID: '079123456789',
    Gender: 'Male',
    DateOfBirth: '1990-05-01',
    Email: 'a@example.com',
    RegisteredDate: '2026-01-10',
    TierID: 2,
    TierName: 'Silver',
    TierRank: 2,
    AccountStatus: 'Active',
    ...overrides,
  };
}

const memberUser = { role: ROLES.MEMBER, personId: 7 };
const receptionist = { role: ROLES.RECEPTIONIST, personId: 100, branchId: 1 };
const manager = { role: ROLES.BRANCH_MANAGER, personId: 101, branchId: 1 };
const admin = { role: ROLES.ADMIN, personId: 1 };

// Installs the fakes for an update: the locked read inside the transaction returns `current`,
// the read after the transaction returns `after`.
// Note: pass `current: null` (not undefined) for a missing member, because undefined
// would fall back to the default row.
function fakeUpdate({ current = memberRow(), after = memberRow(), used = {}, updateProfile } = {}) {
  useFakes(unitOfWork, { withTransaction: fakeTransaction });
  useFakes(memberRepository, {
    findMemberById: async (ex) => (ex ? current : after),
    findProfileDuplicates: async () => used,
    updateProfile: updateProfile || (async () => undefined),
  });
}

afterEach(() => {
  restoreFakes();
});

describe('member.service getMember', () => {
  it('UC 2.5: getMember lets a member read their own id given as a number string', async () => {
    useFakes(memberRepository, { findMemberById: async () => memberRow() });

    const result = await memberService.getMember(memberUser, '7');

    assert.equal(result.memberId, 7);
    assert.equal(memberRepository.findMemberById.mock.calls[0].arguments[1], 7);
  });

  it('UC 2.5: getMember maps the female gender and a disabled account to API values', async () => {
    useFakes(memberRepository, {
      findMemberById: async () => memberRow({ Gender: 'Female', AccountStatus: 'Disabled' }),
    });

    const result = await memberService.getMember(admin, 7);

    assert.equal(result.gender, 'FEMALE');
    assert.equal(result.accountStatus, 'DISABLED');
  });

  it('UC 2.5: getMember maps a missing gender to null', async () => {
    useFakes(memberRepository, { findMemberById: async () => memberRow({ Gender: null }) });

    const result = await memberService.getMember(admin, 7);

    assert.equal(result.gender, null);
  });

});

describe('member.service updateMember', () => {
  it('UC 2.5: updateMember ignores staff-only fields that a member leaves undefined', async () => {
    fakeUpdate();

    await memberService.updateMember(memberUser, 'me', {
      phoneNumber: '0909999999',
      fullName: undefined,
    });

    assert.equal(memberRepository.updateProfile.mock.calls.length, 1);
  });

  it('UC 2.5: updateMember answers 404 NOT_FOUND when an employee changes me', async () => {
    fakeUpdate();

    await rejectsWith(
      memberService.updateMember(receptionist, 'me', { phoneNumber: '0909999999' }),
      404,
      'NOT_FOUND',
    );
    assert.equal(unitOfWork.withTransaction.mock.calls.length, 0);
  });

  it('UC 2.5: updateMember stores the male gender as Male', async () => {
    fakeUpdate();

    await memberService.updateMember(admin, 7, { gender: 'MALE' });

    assert.equal(memberRepository.updateProfile.mock.calls[0].arguments[3].gender, 'Male');
  });

  it('UC 2.5: updateMember rejects a phone number of another member with 409 DUPLICATE_VALUE', async () => {
    fakeUpdate({ used: { phone: true } });

    await assert.rejects(
      memberService.updateMember(memberUser, 'me', { phoneNumber: '0908888888' }),
      (err) => {
        assert.equal(err.status, 409);
        assert.equal(err.code, 'DUPLICATE_VALUE');
        assert.deepEqual(err.details, [{ field: 'phoneNumber', code: 'DUPLICATE_VALUE' }]);
        return true;
      },
    );
    assert.equal(memberRepository.updateProfile.mock.calls.length, 0);
  });

  it('UC 2.5: updateMember does not compare an unchanged phone, national ID or email sent by staff', async () => {
    let checked;
    fakeUpdate();
    useFakes(memberRepository, {
      findProfileDuplicates: async (ex, values) => {
        checked = values;
        return {};
      },
    });

    await memberService.updateMember(receptionist, 7, {
      phoneNumber: '0901234567',
      nationalId: '079123456789',
      email: 'a@example.com',
    });

    assert.deepEqual(checked, { phoneNumber: undefined, nationalId: undefined, email: undefined });
  });

  it('UC 2.5: updateMember rejects a national ID of another member with 409 DUPLICATE_VALUE', async () => {
    fakeUpdate({ used: { nationalId: true } });

    await assert.rejects(
      memberService.updateMember(admin, 7, { nationalId: '079000000002' }),
      (err) => {
        assert.equal(err.status, 409);
        assert.equal(err.code, 'DUPLICATE_VALUE');
        assert.deepEqual(err.details, [{ field: 'nationalId', code: 'DUPLICATE_VALUE' }]);
        return true;
      },
    );
    assert.equal(memberRepository.updateProfile.mock.calls.length, 0);
  });

  it('UC 2.5: updateMember rejects an email of another account with 409 DUPLICATE_VALUE', async () => {
    fakeUpdate({ used: { email: true } });

    await assert.rejects(
      memberService.updateMember(memberUser, 'me', { email: 'taken@example.com' }),
      (err) => {
        assert.equal(err.status, 409);
        assert.equal(err.code, 'DUPLICATE_VALUE');
        assert.deepEqual(err.details, [{ field: 'email', code: 'DUPLICATE_VALUE' }]);
        return true;
      },
    );
    assert.equal(memberRepository.updateProfile.mock.calls.length, 0);
  });

  it('UC 2.5: updateMember turns a unique index violation 2601 into 409 DUPLICATE_VALUE', async () => {
    useFakes(unitOfWork, {
      withTransaction: async () => {
        throw dbError(2601);
      },
    });
    useFakes(memberRepository, { findMemberById: async () => memberRow() });

    await rejectsWith(
      memberService.updateMember(admin, 7, { email: 'new@example.com' }),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('UC 2.5: updateMember passes other database errors through unchanged', async () => {
    const original = dbError(547);
    fakeUpdate({
      updateProfile: async () => {
        throw original;
      },
    });

    await assert.rejects(
      memberService.updateMember(admin, 7, { phoneNumber: '0909999999' }),
      (err) => {
        assert.equal(err, original);
        assert.equal(err.status, 409);
        assert.equal(err.code, 'BUSINESS_RULE_VIOLATION');
        return true;
      },
    );
  });

  it('UC 2.5: updateMember passes a deadlock 503 SERVICE_UNAVAILABLE through', async () => {
    useFakes(unitOfWork, {
      withTransaction: async () => {
        throw dbError(1205);
      },
    });

    await rejectsWith(
      memberService.updateMember(admin, 7, { phoneNumber: '0909999999' }),
      503,
      'SERVICE_UNAVAILABLE',
    );
  });

  it('UC 2.5: updateMember passes an error that is not an AppError through unchanged', async () => {
    const boom = new Error('boom');
    useFakes(unitOfWork, {
      withTransaction: async () => {
        throw boom;
      },
    });

    await assert.rejects(
      memberService.updateMember(admin, 7, { phoneNumber: '0909999999' }),
      (err) => err === boom,
    );
  });
});
