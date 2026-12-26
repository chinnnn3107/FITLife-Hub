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

// check-in.repository destructures `query` from db/unitOfWork when it loads, so the export must be
// replaced before the repository is required. The replacement delegates to fakeDb.query, which each
// test stubs with useFakes (restoreFakes puts the guard back after each test).
const unitOfWork = require('../../../src/db/unitOfWork');
const { sql } = require('../../../src/db/pool');

const realQuery = unitOfWork.query;
const fakeDb = {
  query: async () => {
    throw new Error('query was called without a fake');
  },
};
unitOfWork.query = (...args) => fakeDb.query(...args);

const repo = require('../../../src/modules/membership/check-in.repository');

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

describe('findMember', () => {
  it('UC 2.20: findMember looks up by MemberID when memberId is given (QR code)', async () => {
    const row = {
      MemberID: 5,
      FullName: 'Test Member',
      PhoneNumber: '0900000001',
      AccountStatus: 'Active',
      TierID: 2,
      TierName: 'Silver',
      TierRank: 2,
    };
    const calls = stubQuery({ recordset: [row] });

    const member = await repo.findMember(TX, { memberId: 5, phone: '0900000001' });

    assert.deepEqual(member, row);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      memberId: [sql.Int, 5],
      phone: [sql.VarChar(15), null],
    });
    assert.match(calls[0].text, /WHERE m\.MemberID = @memberId/);
    assert.doesNotMatch(calls[0].text, /m\.PhoneNumber = @phone/);
  });

  it('UC 2.20: findMember treats memberId 0 as an id, not as missing', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.findMember(null, { memberId: 0 });

    assert.deepEqual(calls[0].params.memberId, [sql.Int, 0]);
    assert.deepEqual(calls[0].params.phone, [sql.VarChar(15), null]);
    assert.match(calls[0].text, /m\.MemberID = @memberId/);
  });

  it('UC 2.20: findMember looks up by phone number when memberId is missing (CHK-02, ACC-06)', async () => {
    const row = { MemberID: 9, PhoneNumber: '0911222333' };
    const calls = stubQuery({ recordset: [row] });

    const member = await repo.findMember(null, { phone: '0911222333' });

    assert.deepEqual(member, row);
    assert.equal(calls[0].executor, null);
    assert.deepEqual(calls[0].params, {
      memberId: [sql.Int, null],
      phone: [sql.VarChar(15), '0911222333'],
    });
    assert.match(calls[0].text, /WHERE m\.PhoneNumber = @phone/);
  });

  it('UC 2.20: findMember uses the phone when memberId is null', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.findMember(null, { memberId: null, phone: '0911222333' });

    assert.deepEqual(calls[0].params.phone, [sql.VarChar(15), '0911222333']);
    assert.deepEqual(calls[0].params.memberId, [sql.Int, null]);
  });

  it('UC 2.20: findMember returns null when no member matches', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.findMember(null, { phone: '0000000000' }), null);
  });

  it('UC 2.20: findMember passes on a SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findMember(null, { memberId: 1 }), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findBranch', () => {
  it('UC 2.20, 2.22: findBranch queries by branchId and returns the branch row', async () => {
    const row = {
      BranchID: 3,
      BranchName: 'District 1',
      MaxCapacity: 120,
      OpenTime: '06:00:00',
      CloseTime: '22:00:00',
    };
    const calls = stubQuery({ recordset: [row] });

    const branch = await repo.findBranch(TX, 3);

    assert.deepEqual(branch, row);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { branchId: [sql.Int, 3] });
  });

  it('UC 2.20, 2.22: findBranch returns null for an unknown branch', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.findBranch(null, 999), null);
  });

  it('UC 2.20, 2.22: findBranch passes on a SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findBranch(null, 1), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findOpenCheckIn', () => {
  it('UC 2.20: findOpenCheckIn returns the open check-in of the member', async () => {
    const row = {
      CheckInID: 11,
      MemberID: 5,
      BranchID: 3,
      BranchName: 'District 1',
      CheckInTime: at('2026-11-15 18:05'),
    };
    const calls = stubQuery({ recordset: [row] });

    const open = await repo.findOpenCheckIn(TX, 5);

    assert.deepEqual(open, row);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { memberId: [sql.Int, 5] });
    assert.match(calls[0].text, /CheckOutTime IS NULL/);
  });

  it('UC 2.20: findOpenCheckIn returns null when the member is not in the gym', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.findOpenCheckIn(null, 5), null);
  });

  it('UC 2.20: findOpenCheckIn passes on a SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findOpenCheckIn(null, 5), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findLastVisit', () => {
  it('UC 2.20: findLastVisit returns the latest finished visit of the member', async () => {
    const row = {
      CheckInID: 10,
      BranchID: 3,
      CheckInTime: at('2026-11-11 18:05'),
      CheckOutTime: at('2026-11-11 19:20'),
    };
    const calls = stubQuery({ recordset: [row] });

    const last = await repo.findLastVisit(null, 5);

    assert.deepEqual(last, row);
    assert.equal(calls[0].executor, null);
    assert.deepEqual(calls[0].params, { memberId: [sql.Int, 5] });
    assert.match(calls[0].text, /CheckOutTime IS NOT NULL/);
    assert.match(calls[0].text, /ORDER BY c\.CheckInTime DESC/);
  });

  it('UC 2.20: findLastVisit returns null for a member who never finished a visit', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.findLastVisit(null, 5), null);
  });

  it('UC 2.20: findLastVisit passes on a SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findLastVisit(null, 5), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('insertCheckIn', () => {
  it('UC 2.20: insertCheckIn sends the member, branch and time and returns the new row', async () => {
    const checkInTime = at('2026-11-15 18:05');
    const row = { CheckInID: 21, MemberID: 5, BranchID: 3, CheckInTime: checkInTime };
    const calls = stubQuery({ recordset: [row] });

    const created = await repo.insertCheckIn(TX, { memberId: 5, branchId: 3, checkInTime });

    assert.deepEqual(created, row);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      memberId: [sql.Int, 5],
      branchId: [sql.Int, 3],
      checkInTime: [sql.DateTime, checkInTime],
    });
    // TR_CheckIn_Rules forbids a plain OUTPUT clause (error 334): the row must come through OUTPUT ... INTO.
    assert.match(calls[0].text, /OUTPUT[\s\S]*INTO @out/);
  });

  it('UC 2.20: insertCheckIn passes on 2601 from UQ_CheckIn_Open with its dbNumber (second open check-in)', async () => {
    failQuery(dbError(2601));

    const p = repo.insertCheckIn(TX, { memberId: 5, branchId: 3, checkInTime: at('2026-11-15 18:05') });
    await rejectsWith(p, 409, 'DUPLICATE_VALUE');
    await assert.rejects(p, (err) => err.dbNumber === 2601);
  });

  it('UC 2.20: insertCheckIn passes on a trigger THROW 50071 with its dbNumber (branch closed)', async () => {
    failQuery(dbError(50071));

    const p = repo.insertCheckIn(TX, { memberId: 5, branchId: 3, checkInTime: at('2026-11-15 23:30') });
    await rejectsWith(p, 409, 'BUSINESS_RULE_VIOLATION');
    await assert.rejects(p, (err) => err.dbNumber === 50071);
  });

  it('UC 2.20: insertCheckIn passes on a trigger THROW 50070 (account) and 50072 (package)', async () => {
    failQuery(dbError(50070));
    await rejectsWith(
      repo.insertCheckIn(TX, { memberId: 5, branchId: 3, checkInTime: at('2026-11-15 18:05') }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
    restoreFakes();
    failQuery(dbError(50072));
    await rejectsWith(
      repo.insertCheckIn(TX, { memberId: 5, branchId: 3, checkInTime: at('2026-11-15 18:05') }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});

describe('closeCheckIn', () => {
  it('UC 2.20: closeCheckIn sends the check-in id and exit time and returns the closed row (CHK-04)', async () => {
    const checkOutTime = at('2026-11-15 19:20');
    const row = {
      CheckInID: 21,
      MemberID: 5,
      BranchID: 3,
      CheckInTime: at('2026-11-15 18:05'),
      CheckOutTime: checkOutTime,
    };
    const calls = stubQuery({ recordset: [row] });

    const closed = await repo.closeCheckIn(TX, { checkInId: 21, checkOutTime });

    assert.deepEqual(closed, row);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      checkInId: [sql.Int, 21],
      checkOutTime: [sql.DateTime, checkOutTime],
    });
    // Conditional update: only an open check-in, and only when the exit is after the entry.
    assert.match(calls[0].text, /CheckOutTime IS NULL/);
    assert.match(calls[0].text, /CheckInTime < @checkOutTime/);
  });

  it('UC 2.20: closeCheckIn returns null when the check-in was already closed or the exit is not after the entry', async () => {
    stubQuery({ recordset: [] });

    const closed = await repo.closeCheckIn(TX, { checkInId: 21, checkOutTime: at('2026-11-15 19:20') });

    assert.equal(closed, null);
  });

  it('UC 2.20: closeCheckIn passes on a CHECK violation 547', async () => {
    failQuery(dbError(547));

    await rejectsWith(
      repo.closeCheckIn(TX, { checkInId: 21, checkOutTime: at('2026-11-15 19:20') }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});

describe('closeOpenCheckInsAtClosing', () => {
  it('UC 2.21: closeOpenCheckInsAtClosing runs sp_CloseOpenCheckIns with now and returns the count (UC 2.21)', async () => {
    const now = at('2026-11-15 22:00');
    const calls = stubQuery({ recordset: [{ ClosedCheckIns: 4 }] });

    const count = await repo.closeOpenCheckInsAtClosing(null, now);

    assert.equal(count, 4);
    assert.equal(calls[0].executor, null);
    assert.deepEqual(calls[0].params, { now: [sql.DateTime, now] });
    assert.match(calls[0].text, /sp_CloseOpenCheckIns/);
  });

  it('UC 2.21: closeOpenCheckInsAtClosing returns 0 when the procedure returns no recordset', async () => {
    stubQuery({});

    assert.equal(await repo.closeOpenCheckInsAtClosing(null, at('2026-11-15 22:00')), 0);
  });

  it('UC 2.21: closeOpenCheckInsAtClosing returns 0 when the recordset is empty', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.closeOpenCheckInsAtClosing(null, at('2026-11-15 22:00')), 0);
  });

  it('UC 2.21: closeOpenCheckInsAtClosing returns 0 when ClosedCheckIns is null', async () => {
    stubQuery({ recordset: [{ ClosedCheckIns: null }] });

    assert.equal(await repo.closeOpenCheckInsAtClosing(null, at('2026-11-15 22:00')), 0);
  });

  it('UC 2.21: closeOpenCheckInsAtClosing passes on a SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(
      repo.closeOpenCheckInsAtClosing(null, at('2026-11-15 22:00')),
      503,
      'SERVICE_UNAVAILABLE',
    );
  });
});

describe('listOccupancy', () => {
  it('UC 2.22: listOccupancy returns every branch row when branchId is omitted (OCC-02)', async () => {
    const rows = [
      { BranchID: 1, BranchName: 'A', MaxCapacity: 100, PresentCount: 30, IsFull: false },
      { BranchID: 2, BranchName: 'B', MaxCapacity: 50, PresentCount: 50, IsFull: true },
    ];
    const calls = stubQuery({ recordset: rows });

    const result = await repo.listOccupancy(null);

    assert.deepEqual(result, rows);
    assert.deepEqual(calls[0].params, { branchId: [sql.Int, null] });
    assert.match(calls[0].text, /vw_Branch_CurrentOccupancy/);
  });

  it('UC 2.22: listOccupancy filters on one branch when branchId is given (OCC-03)', async () => {
    const rows = [{ BranchID: 2, BranchName: 'B', MaxCapacity: 50, PresentCount: 12, IsFull: false }];
    const calls = stubQuery({ recordset: rows });

    const result = await repo.listOccupancy(TX, 2);

    assert.deepEqual(result, rows);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { branchId: [sql.Int, 2] });
  });

  it('UC 2.22: listOccupancy returns an empty list when there are no branches', async () => {
    stubQuery({ recordset: [] });

    assert.deepEqual(await repo.listOccupancy(null), []);
  });

  it('UC 2.22: listOccupancy passes on a SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.listOccupancy(null), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('listCheckIns', () => {
  const isCount = (text) => /COUNT\(\*\) AS Total/.test(text);

  function stubList(rows, total) {
    return stubQuery((_ex, text) => (isCount(text) ? { recordset: [{ Total: total }] } : { recordset: rows }));
  }

  it('UC 2.22: listCheckIns without filters sends only paging and returns rows and total (UC 2.22)', async () => {
    const rows = [
      {
        CheckInID: 2,
        MemberID: 5,
        FullName: 'Test Member',
        BranchID: 3,
        BranchName: 'District 1',
        CheckInTime: at('2026-11-15 18:05'),
        CheckOutTime: null,
      },
    ];
    const calls = stubList(rows, 37);

    const result = await repo.listCheckIns(null, {}, { offset: 20, limit: 10 });

    assert.deepEqual(result, { rows, total: 37 });
    assert.equal(calls.length, 2);
    const list = calls.find((c) => !isCount(c.text));
    const count = calls.find((c) => isCount(c.text));
    assert.equal(list.executor, null);
    assert.equal(count.executor, null);
    assert.deepEqual(list.params, { offset: [sql.Int, 20], limit: [sql.Int, 10] });
    assert.deepEqual(count.params, {});
    assert.doesNotMatch(list.text, /TIME_SLOT/);
    assert.doesNotMatch(list.text, /CheckOutTime IS/);
  });

  it('UC 2.22: listCheckIns sends every filter to both the list and the count query', async () => {
    const calls = stubList([], 0);

    await repo.listCheckIns(
      TX,
      { branchId: 3, memberId: 5, from: '2026-11-01', to: '2026-11-30', timeSlotId: 7 },
      { offset: 0, limit: 25 },
    );

    const expected = {
      branchId: [sql.Int, 3],
      memberId: [sql.Int, 5],
      from: [sql.VarChar(10), '2026-11-01'],
      to: [sql.VarChar(10), '2026-11-30'],
      timeSlotId: [sql.Int, 7],
    };
    const list = calls.find((c) => !isCount(c.text));
    const count = calls.find((c) => isCount(c.text));
    assert.equal(list.executor, TX);
    assert.equal(count.executor, TX);
    assert.deepEqual(count.params, expected);
    assert.deepEqual(list.params, { ...expected, offset: [sql.Int, 0], limit: [sql.Int, 25] });
    assert.match(list.text, /c\.BranchID = @branchId/);
    assert.match(list.text, /c\.MemberID = @memberId/);
    assert.match(count.text, /JOIN dbo\.TIME_SLOT ts ON ts\.TimeSlotID = @timeSlotId/);
    // "to" is included: the upper bound is the start of the next day.
    assert.match(list.text, /DATEADD\(DAY, 1, CAST\(@to AS DATE\)\)/);
  });

  it('UC 2.22: listCheckIns keeps branchId 0 and memberId 0 as filters', async () => {
    const calls = stubList([], 0);

    await repo.listCheckIns(null, { branchId: 0, memberId: 0, timeSlotId: 0 }, { offset: 0, limit: 10 });

    const count = calls.find((c) => isCount(c.text));
    assert.deepEqual(count.params, {
      branchId: [sql.Int, 0],
      memberId: [sql.Int, 0],
      timeSlotId: [sql.Int, 0],
    });
  });

  it('UC 2.22: listCheckIns ignores null filters and empty dates', async () => {
    const calls = stubList([], 0);

    await repo.listCheckIns(
      null,
      { branchId: null, memberId: null, from: '', to: '', timeSlotId: null },
      { offset: 0, limit: 10 },
    );

    const count = calls.find((c) => isCount(c.text));
    assert.deepEqual(count.params, {});
    assert.doesNotMatch(count.text, /TIME_SLOT/);
  });

  it('UC 2.22: listCheckIns with status IN_GYM keeps only open check-ins', async () => {
    const calls = stubList([], 0);

    await repo.listCheckIns(null, { status: 'IN_GYM' }, { offset: 0, limit: 10 });

    for (const c of calls) {
      assert.match(c.text, /c\.CheckOutTime IS NULL/);
      assert.doesNotMatch(c.text, /c\.CheckOutTime IS NOT NULL/);
    }
  });

  it('UC 2.22: listCheckIns with status CHECKED_OUT keeps only finished visits', async () => {
    const calls = stubList([], 0);

    await repo.listCheckIns(null, { status: 'CHECKED_OUT' }, { offset: 0, limit: 10 });

    for (const c of calls) {
      assert.match(c.text, /c\.CheckOutTime IS NOT NULL/);
    }
  });

  it('UC 2.22: listCheckIns ignores an unknown status', async () => {
    const calls = stubList([], 0);

    await repo.listCheckIns(null, { status: 'OTHER' }, { offset: 0, limit: 10 });

    assert.equal(calls.length, 2); // the page query and the count query, so the loop below checks something
    for (const c of calls) {
      assert.doesNotMatch(c.text, /c\.CheckOutTime IS/);
    }
  });

  it('UC 2.22: listCheckIns returns an empty page with total 0', async () => {
    stubList([], 0);

    assert.deepEqual(await repo.listCheckIns(null, {}, { offset: 0, limit: 10 }), { rows: [], total: 0 });
  });

  it('UC 2.22: listCheckIns passes on a SQL error', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.listCheckIns(null, {}, { offset: 0, limit: 10 }), 503, 'SERVICE_UNAVAILABLE');
  });
});
