'use strict';
// Unit tests of src/modules/membership/check-in.service.js (SAD 4.9; UC 2.20, 2.21, 2.22; API Contract 4.4, 5.4).
// The repository, package validity and the clock are replaced with fakes, so no database is used
// and the tests never depend on today's date.
const { describe, it, afterEach } = require('node:test');
const { assert, at, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// Guard: the repositories destructure query() of db/unitOfWork when they load. Replace it before
// anything of src/ that needs it is required, so a forgotten fake fails instead of reaching SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests');
};

const checkInRepository = require('../../../src/modules/membership/check-in.repository');
const packageValidity = require('../../../src/modules/membership/package-validity');
const clock = require('../../../src/shared/clock');
const service = require('../../../src/modules/membership/check-in.service');

const NOW = at('2026-11-15 18:05');

const receptionist = { userId: 7, role: 'RECEPTIONIST', branchId: 2 };
const manager = { userId: 8, role: 'BRANCH_MANAGER', branchId: 2 };
const admin = { userId: 1, role: 'ADMIN' };
const memberUser = { userId: 41, role: 'MEMBER', personId: 41 };

function branchRow(extra) {
  return Object.assign(
    { BranchID: 2, BranchName: 'FITLife Q1', MaxCapacity: 120, OpenTime: '06:00:00', CloseTime: '22:00:00' },
    extra,
  );
}

function memberRow(extra) {
  return Object.assign(
    {
      MemberID: 41,
      FullName: 'Nguyen Van An',
      PhoneNumber: '0901234567',
      TierID: 2,
      TierName: 'Silver',
      TierRank: 2,
      AccountStatus: 'Active',
    },
    extra,
  );
}

const VALID_PACKAGE = { purchasedPackageId: 9, packageName: 'Gym 3 months', state: 'VALID' };

// Installs the fakes of one test and records every call.
// options: now, branch, member, packages, openCheckIn, lastVisit, insert, close, occupancy, list, closedCount
function arrange(options) {
  const o = Object.assign(
    {
      now: NOW,
      branch: branchRow(),
      member: memberRow(),
      packages: [VALID_PACKAGE],
      openCheckIn: null,
      lastVisit: null,
      insert: async (_ex, p) => ({ CheckInID: 500, MemberID: p.memberId, BranchID: p.branchId, CheckInTime: p.checkInTime }),
      close: async (_ex, p) => ({
        CheckInID: p.checkInId,
        MemberID: 41,
        BranchID: 2,
        CheckInTime: at('2026-11-15 16:30'),
        CheckOutTime: p.checkOutTime,
      }),
      occupancy: [],
      list: { rows: [], total: 0 },
      closedCount: 0,
    },
    options,
  );
  const calls = {
    findBranch: [],
    findMember: [],
    findOpenCheckIn: [],
    findLastVisit: [],
    listValidPackages: [],
    insertCheckIn: [],
    closeCheckIn: [],
    listOccupancy: [],
    listCheckIns: [],
    closeOpenCheckInsAtClosing: [],
    now: 0,
  };
  useFakes(clock, {
    now: () => {
      calls.now += 1;
      return o.now;
    },
  });
  useFakes(packageValidity, {
    listValidPackages: async (...args) => {
      calls.listValidPackages.push(args);
      return o.packages;
    },
  });
  useFakes(checkInRepository, {
    findBranch: async (...args) => {
      calls.findBranch.push(args);
      return o.branch;
    },
    findMember: async (...args) => {
      calls.findMember.push(args);
      return o.member;
    },
    findOpenCheckIn: async (...args) => {
      calls.findOpenCheckIn.push(args);
      return o.openCheckIn;
    },
    findLastVisit: async (...args) => {
      calls.findLastVisit.push(args);
      return o.lastVisit;
    },
    insertCheckIn: async (...args) => {
      calls.insertCheckIn.push(args);
      return o.insert(...args);
    },
    closeCheckIn: async (...args) => {
      calls.closeCheckIn.push(args);
      return o.close(...args);
    },
    listOccupancy: async (...args) => {
      calls.listOccupancy.push(args);
      return o.occupancy;
    },
    listCheckIns: async (...args) => {
      calls.listCheckIns.push(args);
      return o.list;
    },
    closeOpenCheckInsAtClosing: async (...args) => {
      calls.closeOpenCheckInsAtClosing.push(args);
      return o.closedCount;
    },
  });
  return calls;
}

afterEach(() => {
  restoreFakes();
});

describe('getEligibility', () => {
  it('UC 2.20: getEligibility reserves nothing', async () => {
    const calls = arrange();
    await service.getEligibility(receptionist, { memberId: 41 });
    assert.equal(calls.insertCheckIn.length, 0);
    assert.equal(calls.closeCheckIn.length, 0);
  });

  it('UC 2.20: getEligibility shows the open check-in and the last visit', async () => {
    arrange({
      openCheckIn: { CheckInID: 77, MemberID: 41, BranchID: 3, BranchName: 'FITLife Q3', CheckInTime: at('2026-11-15 17:00') },
      lastVisit: { CheckInID: 70, BranchID: 2, CheckInTime: at('2026-11-14 07:00'), CheckOutTime: at('2026-11-14 08:30') },
    });
    const result = await service.getEligibility(receptionist, { memberId: 41 });

    assert.equal(result.isCheckedIn, true);
    assert.deepEqual(result.openCheckIn, {
      checkInId: 77,
      branchId: 3,
      branchName: 'FITLife Q3',
      checkInTime: '2026-11-15T17:00:00+07:00',
    });
    assert.deepEqual(result.lastVisit, {
      checkInTime: '2026-11-14T07:00:00+07:00',
      checkOutTime: '2026-11-14T08:30:00+07:00',
    });
    assert.equal(result.canCheckIn, false);
    assert.equal(result.reason, 'ALREADY_CHECKED_IN');
    assert.deepEqual(result.checks[3], { code: 'ALREADY_CHECKED_IN', passed: false });
  });

  it('UC 2.20: getEligibility reports a disabled account', async () => {
    arrange({ member: memberRow({ AccountStatus: 'Disabled' }) });
    const result = await service.getEligibility(receptionist, { memberId: 41 });
    assert.equal(result.accountStatus, 'DISABLED');
    assert.equal(result.canCheckIn, false);
    assert.equal(result.reason, 'ACCOUNT_DISABLED');
    assert.deepEqual(result.checks[1], { code: 'ACCOUNT_DISABLED', passed: false });
  });

  it('UC 2.20: getEligibility reports a member without a valid package', async () => {
    arrange({ packages: [] });
    const result = await service.getEligibility(receptionist, { memberId: 41 });
    assert.deepEqual(result.validPackages, []);
    assert.equal(result.reason, 'NO_VALID_PACKAGE');
    assert.deepEqual(result.checks[2], { code: 'NO_VALID_PACKAGE', passed: false });
  });

  it('UC 2.20: getEligibility treats the closing time as closed (CHK-04, [open, close))', async () => {
    arrange({ now: at('2026-11-15 22:00') });
    const result = await service.getEligibility(receptionist, { memberId: 41 });
    assert.equal(result.branch.isOpen, false);
    assert.equal(result.reason, 'BRANCH_CLOSED');
  });

  it('UC 2.20: getEligibility treats the opening time as open', async () => {
    arrange({ now: at('2026-11-15 06:00') });
    const result = await service.getEligibility(receptionist, { memberId: 41 });
    assert.equal(result.branch.isOpen, true);
    assert.equal(result.canCheckIn, true);
  });

  it('UC 2.20: getEligibility gives the first failed check in screen order as the reason', async () => {
    arrange({
      now: at('2026-11-15 23:00'),
      member: memberRow({ AccountStatus: 'Disabled' }),
      packages: [],
      openCheckIn: { CheckInID: 77, BranchID: 2, BranchName: 'FITLife Q1', CheckInTime: at('2026-11-15 17:00') },
    });
    const result = await service.getEligibility(receptionist, { memberId: 41 });
    assert.equal(result.reason, 'BRANCH_CLOSED');
    assert.deepEqual(
      result.checks.map((c) => c.passed),
      [false, false, false, false],
    );
  });

  it('UC 2.20: getEligibility refuses a Receptionist without a branch with 403 FORBIDDEN', async () => {
    const calls = arrange();
    await rejectsWith(service.getEligibility({ userId: 7, role: 'RECEPTIONIST' }, { memberId: 41 }), 403, 'FORBIDDEN');
    assert.equal(calls.findBranch.length, 0);
  });

  it('UC 2.20: getEligibility returns 404 NOT_FOUND when the desk branch does not exist', async () => {
    arrange({ branch: null });
    await rejectsWith(service.getEligibility(receptionist, { memberId: 41 }), 404, 'NOT_FOUND');
  });

});

describe('checkIn', () => {
  it('UC 2.20: checkIn refuses a Receptionist without a branch with 403 FORBIDDEN', async () => {
    arrange();
    await rejectsWith(service.checkIn({ userId: 7, role: 'RECEPTIONIST' }, { memberId: 41 }), 403, 'FORBIDDEN');
  });

  it('UC 2.20: checkIn returns 404 NOT_FOUND when the desk branch does not exist', async () => {
    arrange({ branch: null });
    await rejectsWith(service.checkIn(receptionist, { memberId: 41 }), 404, 'NOT_FOUND');
  });

  it('UC 2.20: checkIn returns 404 NOT_FOUND for an unknown member', async () => {
    const calls = arrange({ member: null });
    await rejectsWith(service.checkIn(receptionist, { memberId: 999 }), 404, 'NOT_FOUND');
    assert.equal(calls.insertCheckIn.length, 0);
  });

  it('UC 2.20: checkIn reports the first failed check in screen order', async () => {
    arrange({ member: memberRow({ AccountStatus: 'Disabled' }), packages: [] });
    await rejectsWith(service.checkIn(receptionist, { memberId: 41 }), 409, 'MEMBER_ACCOUNT_DISABLED');
  });

  it('UC 2.20: checkIn turns the unique key error 2627 into 409 ALREADY_CHECKED_IN', async () => {
    arrange({
      insert: async () => {
        throw dbError(2627);
      },
    });
    await rejectsWith(service.checkIn(receptionist, { memberId: 41 }), 409, 'ALREADY_CHECKED_IN');
  });

  it('UC 2.20: checkIn passes on any other database error unchanged', async () => {
    arrange({
      insert: async () => {
        throw dbError(547);
      },
    });
    await rejectsWith(service.checkIn(receptionist, { memberId: 41 }), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.20: checkIn passes on an error without a database number unchanged', async () => {
    const failure = new Error('connection lost');
    arrange({
      insert: async () => {
        throw failure;
      },
    });
    await assert.rejects(service.checkIn(receptionist, { memberId: 41 }), (err) => err === failure);
  });
});

describe('checkOut', () => {
  const open = { CheckInID: 77, MemberID: 41, BranchID: 2, BranchName: 'FITLife Q1', CheckInTime: at('2026-11-15 16:30') };

  it('UC 2.20: checkOut returns 422 VALIDATION_ERROR when the Receptionist gives no memberId', async () => {
    const calls = arrange();
    await rejectsWith(service.checkOut(receptionist, {}), 422, 'VALIDATION_ERROR');
    await assert.rejects(service.checkOut(receptionist, {}), (err) => {
      assert.equal(err.details[0].field, 'memberId');
      assert.equal(err.details[0].code, 'REQUIRED');
      return true;
    });
    assert.equal(calls.findOpenCheckIn.length, 0);
  });

  it('UC 2.20: checkOut returns 404 NOT_FOUND to a Receptionist for an unknown QR code', async () => {
    arrange({ openCheckIn: null, member: null });
    await rejectsWith(service.checkOut(receptionist, { memberId: 999 }), 404, 'NOT_FOUND');
  });

  it('UC 2.20: checkOut returns 409 CHECK_OUT_TIME_INVALID when the exit time is before the entry time', async () => {
    arrange({ openCheckIn: Object.assign({}, open, { CheckInTime: at('2026-11-15 18:10') }) });
    await rejectsWith(service.checkOut(receptionist, { memberId: 41 }), 409, 'CHECK_OUT_TIME_INVALID');
  });

  it('UC 2.20: checkOut returns 409 NOT_CHECKED_IN when another desk closed the check-in meanwhile', async () => {
    arrange({ openCheckIn: open, close: async () => null });
    await rejectsWith(service.checkOut(receptionist, { memberId: 41 }), 409, 'NOT_CHECKED_IN');
  });
});

describe('listCheckIns', () => {
  const rows = [
    {
      CheckInID: 1,
      MemberID: 41,
      FullName: 'Nguyen Van An',
      BranchID: 2,
      BranchName: 'FITLife Q1',
      CheckInTime: at('2026-11-15 07:00'),
      CheckOutTime: at('2026-11-15 08:30'),
    },
    {
      CheckInID: 2,
      MemberID: 42,
      FullName: 'Tran Thi Binh',
      BranchID: 2,
      BranchName: 'FITLife Q1',
      CheckInTime: at('2026-11-15 17:45'),
      CheckOutTime: null,
    },
  ];

  it('UC 2.22: listCheckIns maps the rows and builds the page meta', async () => {
    const calls = arrange({ list: { rows: rows, total: 25 } });
    const result = await service.listCheckIns(receptionist, { page: 3, pageSize: 10, date: '2026-11-15' });

    assert.deepEqual(result.data, [
      {
        checkInId: 1,
        member: { memberId: 41, fullName: 'Nguyen Van An' },
        branchId: 2,
        branchName: 'FITLife Q1',
        checkInTime: '2026-11-15T07:00:00+07:00',
        checkOutTime: '2026-11-15T08:30:00+07:00',
        status: 'CHECKED_OUT',
        durationMinutes: 90,
      },
      {
        checkInId: 2,
        member: { memberId: 42, fullName: 'Tran Thi Binh' },
        branchId: 2,
        branchName: 'FITLife Q1',
        checkInTime: '2026-11-15T17:45:00+07:00',
        checkOutTime: null,
        status: 'IN_GYM',
        durationMinutes: null,
      },
    ]);
    assert.deepEqual(result.meta, { page: 3, pageSize: 10, totalItems: 25, totalPages: 3 });
    assert.deepEqual(calls.listCheckIns, [
      [
        null,
        { branchId: 2, memberId: undefined, timeSlotId: undefined, status: undefined, from: '2026-11-15', to: '2026-11-15' },
        { offset: 20, limit: 10 },
      ],
    ]);
  });

  it('UC 2.22: listCheckIns refuses another branch for a Branch Manager with 403 BRANCH_SCOPE_VIOLATION', async () => {
    const calls = arrange();
    await rejectsWith(service.listCheckIns(manager, { branchId: '5', page: 1, pageSize: 20 }), 403, 'BRANCH_SCOPE_VIOLATION');
    assert.equal(calls.listCheckIns.length, 0);
  });

  it('UC 2.22: listCheckIns refuses a Receptionist without a branch with 403 FORBIDDEN', async () => {
    arrange();
    await rejectsWith(service.listCheckIns({ userId: 7, role: 'RECEPTIONIST' }, { page: 1, pageSize: 20 }), 403, 'FORBIDDEN');
  });

  it('UC 2.22: listCheckIns lets an Admin read any branch and a from-to range', async () => {
    const calls = arrange();
    await service.listCheckIns(admin, {
      branchId: '5',
      memberId: 41,
      timeSlotId: 3,
      status: 'IN_GYM',
      from: '2026-11-01',
      to: '2026-11-15',
      page: 1,
      pageSize: 20,
    });
    assert.deepEqual(calls.listCheckIns[0][1], {
      branchId: 5,
      memberId: 41,
      timeSlotId: 3,
      status: 'IN_GYM',
      from: '2026-11-01',
      to: '2026-11-15',
    });
    assert.deepEqual(calls.listCheckIns[0][2], { offset: 0, limit: 20 });
  });

  it('UC 2.22: listCheckIns lets date win over from and to', async () => {
    const calls = arrange();
    await service.listCheckIns(admin, { date: '2026-11-10', from: '2026-11-01', to: '2026-11-30', page: 1, pageSize: 20 });
    assert.equal(calls.listCheckIns[0][1].from, '2026-11-10');
    assert.equal(calls.listCheckIns[0][1].to, '2026-11-10');
  });
});

describe('getLiveOccupancy', () => {
  it('UC 2.22: getLiveOccupancy marks the branch full at MaxCapacity (OCC-03)', async () => {
    arrange({ occupancy: [{ BranchID: 3, BranchName: 'FITLife Q3', MaxCapacity: 120, PresentCount: 120 }] });
    const result = await service.getLiveOccupancy(3);
    assert.equal(result.isFull, true);
    assert.equal(result.crowdLevel, 'FULL');
    assert.equal(result.occupancyRate, 100);
  });

  it('UC 2.22: getLiveOccupancy returns 404 NOT_FOUND for an unknown branch', async () => {
    arrange({ occupancy: [] });
    await rejectsWith(service.getLiveOccupancy(999), 404, 'NOT_FOUND');
  });
});

describe('listLiveOccupancy', () => {
  it('UC 2.22: listLiveOccupancy returns the occupancy of every branch at one time', async () => {
    const calls = arrange({
      occupancy: [
        { BranchID: 1, BranchName: 'FITLife Q1', MaxCapacity: 100, PresentCount: 85 },
        { BranchID: 2, BranchName: 'FITLife Q2', MaxCapacity: 80, PresentCount: 40 },
      ],
    });
    const result = await service.listLiveOccupancy();

    assert.deepEqual(calls.listOccupancy, [[null, null]]);
    assert.equal(calls.now, 1);
    assert.deepEqual(result, [
      {
        branchId: 1,
        branchName: 'FITLife Q1',
        currentCount: 85,
        maxCapacity: 100,
        occupancyRate: 85,
        isFull: false,
        crowdLevel: 'HIGH',
        asOf: '2026-11-15T18:05:00+07:00',
      },
      {
        branchId: 2,
        branchName: 'FITLife Q2',
        currentCount: 40,
        maxCapacity: 80,
        occupancyRate: 50,
        isFull: false,
        crowdLevel: 'MEDIUM',
        asOf: '2026-11-15T18:05:00+07:00',
      },
    ]);
  });

  it('UC 2.22: listLiveOccupancy returns an empty list when there is no branch', async () => {
    arrange({ occupancy: [] });
    assert.deepEqual(await service.listLiveOccupancy(), []);
  });
});

describe('autoCheckOutAtClosing', () => {
  it('UC 2.21: autoCheckOutAtClosing uses the clock when no time is given', async () => {
    const calls = arrange({ closedCount: 0 });
    const count = await service.autoCheckOutAtClosing();

    assert.equal(count, 0);
    assert.deepEqual(calls.closeOpenCheckInsAtClosing, [[null, NOW]]);
  });
});
