'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const memberService = require('../src/modules/member/member.service');
const memberRepository = require('../src/modules/member/member.repository');
const unitOfWork = require('../src/db/unitOfWork');

/** Gives the real member service the in-memory repository and transaction of a test. */
function createMemberService({ repo, withTransaction }) {
  restoreFakes();
  useFakes(memberRepository, repo);
  useFakes(unitOfWork, { withTransaction });
  return memberService;
}

/** In-memory MEMBER joined with its ACCOUNT and tier. */
function createFakeRepo() {
  const base = { Gender: 'Female', DateOfBirth: '1998-05-20', RegisteredDate: '2026-01-10', AccountStatus: 'Active', TierID: 1, TierName: 'Silver', TierRank: 1 };
  const db = {
    members: [
      { ...base, MemberID: 1, AccountID: 11, FullName: 'Nguyen Thi An', PhoneNumber: '0901000001', NationalID: '079300000001', Email: 'an@fitlife.demo' },
      { ...base, MemberID: 2, AccountID: 12, FullName: 'Tran Van Binh', PhoneNumber: '0901000002', NationalID: '079300000002', Email: 'binh@fitlife.demo', Gender: 'Male' },
    ],
  };
  const repo = {
    async findMemberById(_ex, id) {
      return db.members.find((m) => m.MemberID === id) || null;
    },
    async findProfileDuplicates(_ex, v, memberId, accountId) {
      const others = db.members.filter((m) => m.MemberID !== memberId);
      return {
        phone: v.phoneNumber != null && others.some((m) => m.PhoneNumber === v.phoneNumber),
        nationalId: v.nationalId != null && others.some((m) => m.NationalID === v.nationalId),
        email: v.email != null && db.members.some((m) => m.AccountID !== accountId && m.Email === v.email),
      };
    },
    async updateProfile(_ex, memberId, _accountId, c) {
      const row = db.members.find((m) => m.MemberID === memberId);
      const map = { fullName: 'FullName', phoneNumber: 'PhoneNumber', nationalId: 'NationalID', gender: 'Gender', dateOfBirth: 'DateOfBirth', email: 'Email' };
      for (const [key, column] of Object.entries(map)) if (c[key] !== undefined) row[column] = c[key];
    },
  };
  return { db, repo };
}

const member = (personId) => ({ role: 'MEMBER', personId, accountId: 10 + personId });
const receptionist = { role: 'RECEPTIONIST', personId: 7, accountId: 70, branchId: 1 };

describe('Member profile service (UC 2.5)', () => {
  let fake;
  let service;

  beforeEach(() => {
    fake = createFakeRepo();
    service = createMemberService({ repo: fake.repo, withTransaction: fakeTransaction });
  });

  it('TC-MEM-01 a Member sees their own profile with email, tier and account status; me is the member of the token', async () => {
    const p = await service.getMember(member(1), 'me');
    assert.equal(p.memberId, 1);
    assert.equal(p.email, 'an@fitlife.demo');
    assert.equal(p.gender, 'FEMALE');
    assert.deepEqual(p.tier, { tierId: 1, tierName: 'Silver', tierRank: 1 });
    assert.equal(p.accountStatus, 'ACTIVE');
    assert.equal((await service.getMember(member(1), 1)).memberId, 1);
  });

  it('TC-MEM-02 a Member cannot read another member; staff read any member; me is not for an employee', async () => {
    await rejectsWith(service.getMember(member(1), 2), 403, 'FORBIDDEN');
    assert.equal((await service.getMember(receptionist, 2)).fullName, 'Tran Van Binh');
    await rejectsWith(service.getMember(receptionist, 'me'), 404, 'NOT_FOUND');
    await rejectsWith(service.getMember(receptionist, 99), 404, 'NOT_FOUND');
  });

  it('TC-MEM-03 a Member changes the phone number and the email (the email goes to the account)', async () => {
    const p = await service.updateMember(member(1), 'me', { phoneNumber: '0909999999', email: 'an.new@fitlife.demo' });
    assert.deepEqual([p.phoneNumber, p.email], ['0909999999', 'an.new@fitlife.demo']);
    assert.equal(p.fullName, 'Nguyen Thi An', 'a field that is not sent is not changed');
  });

  it('TC-MEM-04 a Member who sends a staff-only field gets 403 and nothing changes', async () => {
    for (const body of [{ fullName: 'Someone Else' }, { nationalId: '079399999999' }, { gender: 'MALE' }, { dateOfBirth: '1990-01-01' }, { phoneNumber: '0909999999', fullName: 'X' }]) {
      await rejectsWith(service.updateMember(member(1), 'me', body), 403, 'FORBIDDEN');
    }
    assert.deepEqual([fake.db.members[0].PhoneNumber, fake.db.members[0].FullName], ['0901000001', 'Nguyen Thi An']);
  });

  it('TC-MEM-05 a Member cannot change another member (403)', async () => {
    await rejectsWith(service.updateMember(member(1), 2, { phoneNumber: '0909999999' }), 403, 'FORBIDDEN');
  });

  it('TC-MEM-06 staff also correct the name, national ID, gender and date of birth', async () => {
    const p = await service.updateMember(receptionist, 2, { fullName: 'Tran Van Binh B', nationalId: '079377777777', gender: 'FEMALE', dateOfBirth: '1999-12-31' });
    assert.deepEqual([p.fullName, p.nationalId, p.gender, p.dateOfBirth], ['Tran Van Binh B', '079377777777', 'FEMALE', '1999-12-31']);
    assert.equal(fake.db.members[1].Gender, 'Female', 'the database value is stored');
  });

  it('TC-MEM-07 a phone number, national ID or email used by another member or account is 409 DUPLICATE_VALUE with the fields', async () => {
    await assert.rejects(service.updateMember(receptionist, 1, { phoneNumber: '0901000002', nationalId: '079300000002', email: 'binh@fitlife.demo' }), (err) => {
      assert.equal(err.status, 409);
      assert.equal(err.code, 'DUPLICATE_VALUE');
      assert.deepEqual(
        err.details.map((d) => d.field),
        ['phoneNumber', 'nationalId', 'email'],
      );
      return true;
    });
    assert.equal(fake.db.members[0].PhoneNumber, '0901000001', 'nothing is saved');
  });

  it('TC-MEM-08 a member may send back their own phone number and email unchanged', async () => {
    const p = await service.updateMember(member(1), 'me', { phoneNumber: '0901000001', email: 'an@fitlife.demo' });
    assert.equal(p.phoneNumber, '0901000001');
  });

  it('TC-MEM-09 an unknown member is 404 for PATCH', async () => {
    await rejectsWith(service.updateMember(receptionist, 99, { phoneNumber: '0909999999' }), 404, 'NOT_FOUND');
  });

  it('TC-MEM-10 a unique violation of two requests at the same time is 409 DUPLICATE_VALUE', async () => {
    const racing = createMemberService({
      repo: fake.repo,
      withTransaction: async () => {
        throw dbError(2627);
      },
    });
    await rejectsWith(racing.updateMember(member(1), 'me', { phoneNumber: '0909999999' }), 409, 'DUPLICATE_VALUE');
  });
});
