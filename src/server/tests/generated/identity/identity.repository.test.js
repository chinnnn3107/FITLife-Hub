'use strict';
const {
  assert,
  at,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require('../../helpers');
const { describe, it, afterEach, after } = require('node:test');

// identity.repository destructures `query` when it loads, so the export of db/unitOfWork must be
// replaced before the repository is required. The replacement delegates to fakeDb.query, which each
// test stubs with useFakes (restoreFakes puts the guard back after each test).
const unitOfWork = require('../../../src/db/unitOfWork');
const realQuery = unitOfWork.query;
const fakeDb = {
  query: async () => {
    throw new Error('query was called without a fake');
  },
};
unitOfWork.query = (...args) => fakeDb.query(...args);

const repo = require('../../../src/modules/identity/identity.repository');

/** Stubs query with `result` and records every call. */
function stubQuery(result) {
  const calls = [];
  useFakes(fakeDb, {
    query: async (executor, text, params) => {
      calls.push({ executor, text, params });
      return result;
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

describe('findAccountByEmail', () => {
  it('UC 2.2: findAccountByEmail queries the pool with the email parameter and returns the first row', async () => {
    const row = {
      AccountID: 7,
      Email: 'member@example.test',
      PasswordHash: 'hash',
      Role: 'Member',
      AccountStatus: 'Active',
      MemberID: 3,
      EmployeeID: null,
      EmployeeStatus: null,
      FullName: 'Test Member',
      BranchID: null,
      BranchName: null,
    };
    const calls = stubQuery({ recordset: [row], rowsAffected: [1] });

    const account = await repo.findAccountByEmail('member@example.test');

    assert.deepEqual(account, row);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, null);
    assert.deepEqual(calls[0].params, { email: 'member@example.test' });
    assert.match(calls[0].text, /WHERE a\.Email = @email/);
  });

  it('UC 2.2: findAccountByEmail returns null when no account has this email', async () => {
    stubQuery({ recordset: [], rowsAffected: [0] });

    assert.equal(await repo.findAccountByEmail('nobody@example.test'), null);
  });

  it('UC 2.2: findAccountByEmail reads the branch of the assignment that covers today, end date excluded (ASG-01)', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [0] });

    await repo.findAccountByEmail('staff@example.test');

    // Half-open interval [StartDate, EndDate): today must be strictly before EndDate.
    assert.match(calls[0].text, /x\.StartDate <= CAST\(DATEADD\(HOUR, 7, GETUTCDATE\(\)\) AS DATE\)/);
    assert.match(calls[0].text, /x\.EndDate IS NULL OR CAST\(DATEADD\(HOUR, 7, GETUTCDATE\(\)\) AS DATE\) < x\.EndDate/);
  });

  it('UC 2.2: findAccountByEmail passes a SQL error on unchanged', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findAccountByEmail('member@example.test'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findAccountById', () => {
  it('UC 2.2: findAccountById queries the pool with the accountId parameter and returns the first row', async () => {
    const row = {
      AccountID: 12,
      Email: 'pt@example.test',
      Role: 'PT',
      AccountStatus: 'Active',
      MemberID: null,
      EmployeeID: 4,
      EmployeeStatus: 'Working',
      FullName: 'Test Trainer',
      BranchID: 2,
      BranchName: 'Branch Two',
    };
    const calls = stubQuery({ recordset: [row], rowsAffected: [1] });

    const account = await repo.findAccountById(12);

    assert.deepEqual(account, row);
    assert.equal(calls[0].executor, null);
    assert.deepEqual(calls[0].params, { accountId: 12 });
    assert.match(calls[0].text, /WHERE a\.AccountID = @accountId/);
  });

  it('UC 2.2: findAccountById returns null when the account does not exist', async () => {
    stubQuery({ recordset: [], rowsAffected: [0] });

    assert.equal(await repo.findAccountById(999), null);
  });

  it('UC 2.2: findAccountById passes a SQL error on unchanged', async () => {
    failQuery(dbError(547));

    await rejectsWith(repo.findAccountById(1), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('updatePasswordHash', () => {
  it('UC 2.3, 2.4: updatePasswordHash sends the account, the checked hash and the new hash and returns true for one row', async () => {
    const calls = stubQuery({ recordset: undefined, rowsAffected: [1] });

    const updated = await repo.updatePasswordHash(7, 'old-hash', 'new-hash');

    assert.equal(updated, true);
    assert.equal(calls[0].executor, null);
    assert.deepEqual(calls[0].params, { accountId: 7, oldHash: 'old-hash', newHash: 'new-hash' });
    // Conditional update: the row changes only while the stored hash is still the checked one.
    assert.match(calls[0].text, /PasswordHash = @oldHash/);
  });

  it('UC 2.3, 2.4: updatePasswordHash returns false when the hash was already changed by another request', async () => {
    stubQuery({ recordset: undefined, rowsAffected: [0] });

    assert.equal(await repo.updatePasswordHash(7, 'old-hash', 'new-hash'), false);
  });

  it('UC 2.3, 2.4: updatePasswordHash passes a SQL error on unchanged', async () => {
    failQuery(dbError(50000));

    await rejectsWith(repo.updatePasswordHash(7, 'a', 'b'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('updateAccountStatus', () => {
  it('UC 2.5, 2.25: updateAccountStatus uses the pool when no transaction is given and returns true for one row', async () => {
    const calls = stubQuery({ recordset: undefined, rowsAffected: [1] });

    const updated = await repo.updateAccountStatus(7, 'Disabled');

    assert.equal(updated, true);
    assert.equal(calls[0].executor, null);
    assert.deepEqual(calls[0].params, { accountId: 7, status: 'Disabled' });
  });

  it('UC 2.5, 2.25: updateAccountStatus runs inside the given transaction', async () => {
    const tx = { fake: 'tx' };
    const calls = stubQuery({ recordset: undefined, rowsAffected: [1] });

    const updated = await repo.updateAccountStatus(7, 'Active', tx);

    assert.equal(updated, true);
    assert.equal(calls[0].executor, tx);
    assert.deepEqual(calls[0].params, { accountId: 7, status: 'Active' });
  });

  it('UC 2.5, 2.25: updateAccountStatus returns false when the account does not exist', async () => {
    stubQuery({ recordset: undefined, rowsAffected: [0] });

    assert.equal(await repo.updateAccountStatus(999, 'Active'), false);
  });

  it('UC 2.5, 2.25: updateAccountStatus passes on the trigger refusal to unlock the account of an employee who has left (50003)', async () => {
    failQuery(dbError(50003));

    await assert.rejects(repo.updateAccountStatus(12, 'Active'), (err) => {
      assert.equal(err.dbNumber, 50003);
      return true;
    });
    failQuery(dbError(50003));
    await rejectsWith(repo.updateAccountStatus(12, 'Active'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('cancelUpcomingAppointmentsOfMember', () => {
  it('UC 2.5, 2.25: cancelUpcomingAppointmentsOfMember runs in the transaction with the memberId and maps each freed slot', async () => {
    const tx = { fake: 'tx' };
    const calls = stubQuery({
      recordset: [
        {
          WorkDate: at('2026-12-20 00:00'),
          TimeSlotID: 3,
          BranchID: 1,
          TrainerName: 'Trainer A',
          BranchName: 'Branch One',
        },
        {
          WorkDate: at('2027-01-05 00:00'),
          TimeSlotID: 8,
          BranchID: 2,
          TrainerName: 'Trainer B',
          BranchName: 'Branch Two',
        },
      ],
      rowsAffected: [2, 2],
    });

    const freed = await repo.cancelUpcomingAppointmentsOfMember(tx, 3);

    assert.equal(calls[0].executor, tx);
    assert.deepEqual(calls[0].params, { memberId: 3 });
    assert.deepEqual(freed, [
      { date: '2026-12-20', timeSlotId: 3, branchId: 1, trainerName: 'Trainer A', branchName: 'Branch One' },
      { date: '2027-01-05', timeSlotId: 8, branchId: 2, trainerName: 'Trainer B', branchName: 'Branch Two' },
    ]);
  });

  it('UC 2.5, 2.25: cancelUpcomingAppointmentsOfMember cancels only Booked appointments not started yet, by System', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [0, 0] });

    await repo.cancelUpcomingAppointmentsOfMember({ fake: 'tx' }, 3);

    const text = calls[0].text;
    assert.match(text, /CancelledBy = 'System'/);
    assert.match(text, /a\.Status = 'Booked'/);
    assert.match(text, /v\.MemberID = @memberId/);
    // Appointments that have already started stay Booked: start must be strictly in the future.
    assert.match(text, /CAST\(t\.StartTime AS DATETIME\) > DATEADD\(HOUR, 7, GETUTCDATE\(\)\)/);
  });

  it('UC 2.5, 2.25: cancelUpcomingAppointmentsOfMember returns an empty list when nothing was cancelled', async () => {
    stubQuery({ recordset: [], rowsAffected: [0, 0] });

    assert.deepEqual(await repo.cancelUpcomingAppointmentsOfMember({ fake: 'tx' }, 3), []);
  });

  it('UC 2.5, 2.25: cancelUpcomingAppointmentsOfMember maps a missing work date to null', async () => {
    stubQuery({
      recordset: [{ WorkDate: null, TimeSlotID: 1, BranchID: 1, TrainerName: 'T', BranchName: 'B' }],
      rowsAffected: [1, 1],
    });

    const freed = await repo.cancelUpcomingAppointmentsOfMember({ fake: 'tx' }, 3);

    assert.equal(freed[0].date, null);
  });

  it('UC 2.5, 2.25: cancelUpcomingAppointmentsOfMember passes a trigger error on unchanged', async () => {
    failQuery(dbError(50020));

    await rejectsWith(
      repo.cancelUpcomingAppointmentsOfMember({ fake: 'tx' }, 3),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});
