'use strict';
const {
  assert,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require('../../helpers');
const { describe, it, afterEach, after } = require('node:test');

// member.repository destructures `query` from db/unitOfWork when it loads, so the export is replaced
// before the repository is required. The replacement delegates to fakeDb.query, which each test stubs
// with useFakes (restoreFakes puts the guard back after each test). No real database is ever used.
const unitOfWork = require('../../../src/db/unitOfWork');
const { sql } = require('../../../src/db/pool');

const realQuery = unitOfWork.query;
const fakeDb = {
  query: async () => {
    throw new Error('query was called without a fake');
  },
};
unitOfWork.query = (...args) => fakeDb.query(...args);

const repo = require('../../../src/modules/member/member.repository');

const TX = { fake: 'tx' };

/** Stubs query with `result` (or a function of the call) and records every call. */
function stubQuery(result) {
  const calls = [];
  useFakes(fakeDb, {
    query: async (executor, text, params) => {
      calls.push({ executor, text, params });
      return typeof result === 'function' ? result(executor, text, params) : result;
    },
  });
  return calls;
}

/** Stubs query so that it rejects with `err`. */
function failQuery(err) {
  useFakes(fakeDb, {
    query: async () => {
      throw err;
    },
  });
}

afterEach(() => {
  restoreFakes();
});

after(() => {
  unitOfWork.query = realQuery;
});

describe('findMemberById', () => {
  it('UC 2.5: findMemberById returns the member row with account and tier (UC 2.5)', async () => {
    const row = {
      MemberID: 7,
      FullName: 'Test Member',
      PhoneNumber: '0900000001',
      NationalID: '079000000001',
      Gender: 'Female',
      DateOfBirth: '1999-04-01',
      RegisteredDate: '2026-01-10',
      AccountID: 12,
      Email: 'member@example.test',
      AccountStatus: 'Active',
      TierID: 2,
      TierName: 'Silver',
      TierRank: 2,
    };
    const calls = stubQuery({ recordset: [row] });

    const member = await repo.findMemberById(TX, 7);

    assert.deepEqual(member, row);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 7] });
  });

  it('UC 2.5: findMemberById returns dates as yyyy-MM-dd strings from SQL', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.findMemberById(null, 7);

    assert.match(calls[0].text, /CONVERT\(VARCHAR\(10\), m\.DateOfBirth, 23\)/);
    assert.match(calls[0].text, /CONVERT\(VARCHAR\(10\), m\.RegisteredDate, 23\)/);
  });

  it('UC 2.5: findMemberById returns null when no member has this id', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.findMemberById(TX, 999), null);
  });

  it('UC 2.5: findMemberById uses the pool when the executor is null', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.findMemberById(null, 3);

    assert.equal(calls[0].executor, null);
  });

  it('UC 2.5: findMemberById does not lock the row by default', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.findMemberById(TX, 7);

    assert.ok(!calls[0].text.includes('UPDLOCK'));
  });

  it('UC 2.5: findMemberById locks the row with UPDLOCK when lock is true', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.findMemberById(TX, 7, { lock: true });

    assert.ok(calls[0].text.includes('WITH (UPDLOCK, ROWLOCK)'));
    assert.deepEqual(calls[0].params, { id: [sql.Int, 7] });
  });

  it('UC 2.5: findMemberById passes on a mapped SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findMemberById(TX, 7), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findProfileDuplicates', () => {
  it('UC 2.5: findProfileDuplicates sends phone, national ID, email, member and account ids', async () => {
    const calls = stubQuery({ recordset: [{ PhoneUsed: 0, NationalIdUsed: 0, EmailUsed: 0 }] });

    await repo.findProfileDuplicates(
      TX,
      { phoneNumber: '0900000002', nationalId: '079000000002', email: 'new@example.test' },
      7,
      12,
    );

    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      accountId: [sql.Int, 12],
      phone: [sql.VarChar(15), '0900000002'],
      nid: [sql.VarChar(20), '079000000002'],
      email: [sql.VarChar(100), 'new@example.test'],
    });
  });

  it('UC 2.5: findProfileDuplicates sends null for fields that are not given', async () => {
    const calls = stubQuery({ recordset: [{ PhoneUsed: 0, NationalIdUsed: 0, EmailUsed: 0 }] });

    await repo.findProfileDuplicates(TX, {}, 7, 12);

    assert.deepEqual(calls[0].params.phone, [sql.VarChar(15), null]);
    assert.deepEqual(calls[0].params.nid, [sql.VarChar(20), null]);
    assert.deepEqual(calls[0].params.email, [sql.VarChar(100), null]);
  });

  it('UC 2.5: findProfileDuplicates keeps an explicit null as null', async () => {
    const calls = stubQuery({ recordset: [{ PhoneUsed: 0, NationalIdUsed: 0, EmailUsed: 0 }] });

    await repo.findProfileDuplicates(TX, { phoneNumber: null, nationalId: null, email: null }, 7, 12);

    assert.equal(calls[0].params.phone[1], null);
    assert.equal(calls[0].params.nid[1], null);
    assert.equal(calls[0].params.email[1], null);
  });

  it('UC 2.5: findProfileDuplicates excludes the member itself and its own account (ACC-01, ACC-05)', async () => {
    const calls = stubQuery({ recordset: [{ PhoneUsed: 0, NationalIdUsed: 0, EmailUsed: 0 }] });

    await repo.findProfileDuplicates(TX, { phoneNumber: '0900000002' }, 7, 12);

    assert.ok(calls[0].text.includes('MemberID <> @id'));
    assert.ok(calls[0].text.includes('AccountID <> @accountId'));
  });

  it('UC 2.5: findProfileDuplicates maps all flags to false when nothing is used', async () => {
    stubQuery({ recordset: [{ PhoneUsed: 0, NationalIdUsed: 0, EmailUsed: 0 }] });

    const result = await repo.findProfileDuplicates(TX, { phoneNumber: '0900000002' }, 7, 12);

    assert.deepEqual(result, { phone: false, nationalId: false, email: false });
  });

  it('UC 2.5: findProfileDuplicates maps all flags to true when everything is used', async () => {
    stubQuery({ recordset: [{ PhoneUsed: 1, NationalIdUsed: 1, EmailUsed: 1 }] });

    const result = await repo.findProfileDuplicates(
      TX,
      { phoneNumber: '0900000002', nationalId: '079000000002', email: 'used@example.test' },
      7,
      12,
    );

    assert.deepEqual(result, { phone: true, nationalId: true, email: true });
  });

  it('UC 2.5: findProfileDuplicates maps each flag on its own', async () => {
    stubQuery({ recordset: [{ PhoneUsed: 1, NationalIdUsed: 0, EmailUsed: 0 }] });
    assert.deepEqual(await repo.findProfileDuplicates(TX, {}, 7, 12), {
      phone: true,
      nationalId: false,
      email: false,
    });
    restoreFakes();

    stubQuery({ recordset: [{ PhoneUsed: 0, NationalIdUsed: 1, EmailUsed: 0 }] });
    assert.deepEqual(await repo.findProfileDuplicates(TX, {}, 7, 12), {
      phone: false,
      nationalId: true,
      email: false,
    });
    restoreFakes();

    stubQuery({ recordset: [{ PhoneUsed: 0, NationalIdUsed: 0, EmailUsed: 1 }] });
    assert.deepEqual(await repo.findProfileDuplicates(TX, {}, 7, 12), {
      phone: false,
      nationalId: false,
      email: true,
    });
  });

  it('UC 2.5: findProfileDuplicates passes on a mapped SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(
      repo.findProfileDuplicates(TX, { phoneNumber: '0900000002' }, 7, 12),
      503,
      'SERVICE_UNAVAILABLE',
    );
  });
});

describe('updateProfile', () => {
  it('UC 2.5: updateProfile runs no query when there are no changes', async () => {
    const calls = stubQuery({ rowsAffected: [0] });

    await repo.updateProfile(TX, 7, 12, {});

    assert.equal(calls.length, 0);
  });

  it('UC 2.5: updateProfile updates only the full name when only it is given', async () => {
    const calls = stubQuery({ rowsAffected: [1] });

    await repo.updateProfile(TX, 7, 12, { fullName: 'Nguyễn Văn A' });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, TX);
    assert.ok(calls[0].text.includes('dbo.MEMBER'));
    assert.ok(calls[0].text.includes('FullName = @fullName'));
    assert.ok(!calls[0].text.includes('PhoneNumber'));
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      accountId: [sql.Int, 12],
      fullName: [sql.NVarChar(100), 'Nguyễn Văn A'],
    });
  });

  it('UC 2.5: updateProfile writes every member field with its type', async () => {
    const calls = stubQuery({ rowsAffected: [1] });

    await repo.updateProfile(TX, 7, 12, {
      fullName: 'Test Member',
      phoneNumber: '0900000003',
      nationalId: '079000000003',
      gender: 'Male',
      dateOfBirth: '2000-02-29',
    });

    assert.equal(calls.length, 1);
    const { text, params } = calls[0];
    for (const fragment of [
      'FullName = @fullName',
      'PhoneNumber = @phone',
      'NationalID = @nid',
      'Gender = @gender',
      'DateOfBirth = CAST(@dob AS DATE)',
      'MemberID = @id',
    ]) {
      assert.ok(text.includes(fragment), fragment);
    }
    assert.deepEqual(params, {
      id: [sql.Int, 7],
      accountId: [sql.Int, 12],
      fullName: [sql.NVarChar(100), 'Test Member'],
      phone: [sql.VarChar(15), '0900000003'],
      nid: [sql.VarChar(20), '079000000003'],
      gender: [sql.VarChar(10), 'Male'],
      dob: [sql.VarChar(10), '2000-02-29'],
    });
  });

  it('UC 2.5: updateProfile writes a null value to clear a field', async () => {
    const calls = stubQuery({ rowsAffected: [1] });

    await repo.updateProfile(TX, 7, 12, { nationalId: null });

    assert.equal(calls.length, 1);
    assert.ok(calls[0].text.includes('NationalID = @nid'));
    assert.deepEqual(calls[0].params.nid, [sql.VarChar(20), null]);
  });

  it('UC 2.5: updateProfile stores the email in the ACCOUNT only', async () => {
    const calls = stubQuery({ rowsAffected: [1] });

    await repo.updateProfile(TX, 7, 12, { email: 'new@example.test' });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, TX);
    assert.ok(calls[0].text.includes('dbo.ACCOUNT'));
    assert.ok(!calls[0].text.includes('dbo.MEMBER'));
    assert.deepEqual(calls[0].params, {
      accountId: [sql.Int, 12],
      email: [sql.VarChar(100), 'new@example.test'],
    });
  });

  it('UC 2.5: updateProfile updates MEMBER first and then ACCOUNT when both change', async () => {
    const calls = stubQuery({ rowsAffected: [1] });

    await repo.updateProfile(TX, 7, 12, { phoneNumber: '0900000004', email: 'both@example.test' });

    assert.equal(calls.length, 2);
    assert.ok(calls[0].text.includes('dbo.MEMBER'));
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      accountId: [sql.Int, 12],
      phone: [sql.VarChar(15), '0900000004'],
    });
    assert.ok(calls[1].text.includes('dbo.ACCOUNT'));
    assert.deepEqual(calls[1].params, {
      accountId: [sql.Int, 12],
      email: [sql.VarChar(100), 'both@example.test'],
    });
    assert.equal(calls[0].executor, TX);
    assert.equal(calls[1].executor, TX);
  });

  it('UC 2.5: updateProfile ignores unknown fields', async () => {
    const calls = stubQuery({ rowsAffected: [1] });

    await repo.updateProfile(TX, 7, 12, { tierId: 3, accountStatus: 'Disabled' });

    assert.equal(calls.length, 0);
  });

  it('UC 2.5: updateProfile returns 409 DUPLICATE_VALUE when a unique index is violated', async () => {
    failQuery(dbError(2627));

    await rejectsWith(
      repo.updateProfile(TX, 7, 12, { phoneNumber: '0900000005' }),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('UC 2.5: updateProfile returns 409 DUPLICATE_VALUE when the email is already used', async () => {
    failQuery(dbError(2601));

    await rejectsWith(
      repo.updateProfile(TX, 7, 12, { email: 'used@example.test' }),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('UC 2.5: updateProfile returns 409 BUSINESS_RULE_VIOLATION on a CHECK violation', async () => {
    failQuery(dbError(547));

    await rejectsWith(
      repo.updateProfile(TX, 7, 12, { gender: 'Unknown' }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });

  it('UC 2.5: updateProfile does not update the email when the member update fails', async () => {
    const calls = [];
    useFakes(fakeDb, {
      query: async (executor, text, params) => {
        calls.push({ executor, text, params });
        throw dbError(2627);
      },
    });

    await rejectsWith(
      repo.updateProfile(TX, 7, 12, { phoneNumber: '0900000006', email: 'x@example.test' }),
      409,
      'DUPLICATE_VALUE',
    );
    assert.equal(calls.length, 1);
    assert.ok(calls[0].text.includes('dbo.MEMBER'));
  });
});
