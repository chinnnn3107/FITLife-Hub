'use strict';
const { assert, at, rejectsWith, dbError, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const checkInService = require('../src/modules/membership/check-in.service');
const checkInRepository = require('../src/modules/membership/check-in.repository');
const packageValidity = require('../src/modules/membership/package-validity');
const clockModule = require('../src/shared/clock');
const { crowdLevel } = checkInService;

/** Gives the real check-in service the in-memory repository, package check and clock of a test. */
function createCheckInService({ repo, packages, now }) {
  restoreFakes();
  useFakes(checkInRepository, repo);
  useFakes(packageValidity, packages);
  useFakes(clockModule, { now });
  return checkInService;
}

/**
 * In-memory CHECK_IN with the same guards as the database: one open check-in per member
 * (UQ_CheckIn_Open -> error 2601) and an exit time later than the entry (CK_CheckIn_Time).
 */
function createFakeDb() {
  const db = {
    branches: new Map([
      [
        1,
        {
          BranchID: 1,
          BranchName: 'FITLife District 1',
          OpenTime: '06:00:00',
          CloseTime: '22:00:00',
          MaxCapacity: 300,
        },
      ],
      [2, { BranchID: 2, BranchName: 'FITLife Thu Duc', OpenTime: '06:00:00', CloseTime: '22:00:00', MaxCapacity: 2 }],
    ]),
    members: new Map(),
    validPackages: new Map(), // memberId -> list
    checkIns: [],
    nextId: 1,
  };
  const addMember = (id, { status = 'Active', phone = `09${String(id).padStart(8, '0')}`, packages = 1 } = {}) => {
    db.members.set(id, {
      MemberID: id,
      FullName: `Member ${id}`,
      PhoneNumber: phone,
      AccountStatus: status,
      TierID: 1,
      TierName: 'Silver',
      TierRank: 1,
    });
    db.validPackages.set(
      id,
      Array.from({ length: packages }, (_, i) => ({
        purchasedPackageId: id * 10 + i,
        packageName: 'Gym 3 Months',
        state: 'VALID',
      })),
    );
  };
  const tick = () => new Promise((resolve) => setImmediate(resolve));

  const repo = {
    async findMember(_ex, { memberId, phone }) {
      await tick();
      if (memberId != null) return db.members.get(memberId) || null;
      return [...db.members.values()].find((m) => m.PhoneNumber === phone) || null;
    },
    async findBranch(_ex, id) {
      return db.branches.get(id) || null;
    },
    async findOpenCheckIn(_ex, memberId) {
      await tick();
      const c = db.checkIns.find((x) => x.MemberID === memberId && !x.CheckOutTime);
      return c ? { ...c, BranchName: db.branches.get(c.BranchID).BranchName } : null;
    },
    async findLastVisit(_ex, memberId) {
      return db.checkIns.filter((x) => x.MemberID === memberId && x.CheckOutTime).pop() || null;
    },
    async insertCheckIn(_ex, { memberId, branchId, checkInTime }) {
      await tick();
      if (db.checkIns.some((x) => x.MemberID === memberId && !x.CheckOutTime)) throw dbError(2601);
      const row = {
        CheckInID: db.nextId++,
        MemberID: memberId,
        BranchID: branchId,
        CheckInTime: checkInTime,
        CheckOutTime: null,
      };
      db.checkIns.push(row);
      return { CheckInID: row.CheckInID, MemberID: memberId, BranchID: branchId, CheckInTime: checkInTime };
    },
    async closeCheckIn(_ex, { checkInId, checkOutTime }) {
      await tick();
      const c = db.checkIns.find((x) => x.CheckInID === checkInId && !x.CheckOutTime && x.CheckInTime < checkOutTime);
      if (!c) return null;
      c.CheckOutTime = checkOutTime;
      return { ...c };
    },
    async listOccupancy(_ex, branchId) {
      return [...db.branches.values()]
        .filter((b) => branchId == null || b.BranchID === Number(branchId))
        .map((b) => {
          const present = db.checkIns.filter((c) => c.BranchID === b.BranchID && !c.CheckOutTime).length;
          return { ...b, PresentCount: present, IsFull: present >= b.MaxCapacity ? 1 : 0 };
        });
    },
    async listCheckIns(_ex, f) {
      const rows = db.checkIns
        .filter((c) => f.branchId == null || c.BranchID === f.branchId)
        .map((c) => ({
          ...c,
          FullName: db.members.get(c.MemberID).FullName,
          BranchName: db.branches.get(c.BranchID).BranchName,
        }));
      return { rows, total: rows.length };
    },
    async closeOpenCheckInsAtClosing(_ex, now) {
      let closed = 0;
      for (const c of db.checkIns) {
        const b = db.branches.get(c.BranchID);
        const closesAt = new Date(`${c.CheckInTime.toISOString().slice(0, 10)}T00:00:00`);
        const [h, m] = b.CloseTime.split(':').map(Number);
        closesAt.setHours(h, m, 0, 0);
        if (!c.CheckOutTime && closesAt <= now && closesAt > c.CheckInTime) {
          c.CheckOutTime = closesAt;
          closed += 1;
        }
      }
      return closed;
    },
  };
  const packages = {
    async listValidPackages(_ex, memberId) {
      return db.validPackages.get(memberId) || [];
    },
  };
  return { db, repo, packages, addMember };
}

const RECEPTIONIST = { role: 'RECEPTIONIST', personId: 2, branchId: 1 };
const RECEPTIONIST_B2 = { role: 'RECEPTIONIST', personId: 7, branchId: 2 };

describe('Check-in service (UC 2.20)', () => {
  let fake;
  let clock;
  let service;

  beforeEach(() => {
    fake = createFakeDb();
    clock = at('2026-11-15 18:05:00');
    service = createCheckInService({ repo: fake.repo, packages: fake.packages, now: () => clock });
    fake.addMember(1);
    fake.addMember(2, { status: 'Disabled' });
    fake.addMember(3, { packages: 0 });
  });

  it('TC-CHK-01 eligibility by QR code (memberId): all four checks pass', async () => {
    const e = await service.getEligibility(RECEPTIONIST, { memberId: 1 });
    assert.equal(e.canCheckIn, true);
    assert.equal(e.reason, null);
    assert.deepEqual(
      e.checks.map((c) => c.passed),
      [true, true, true, true],
    );
    assert.equal(e.branch.isOpen, true);
    assert.equal(e.validPackages.length, 1);
  });

  it('TC-CHK-02 eligibility by phone number uses the same validation', async () => {
    const e = await service.getEligibility(RECEPTIONIST, { phone: '0900000001' });
    assert.equal(e.member.memberId, 1);
    assert.equal(e.canCheckIn, true);
  });

  it('TC-CHK-03 unknown QR code or phone gives 404 NOT_FOUND', async () => {
    await rejectsWith(service.getEligibility(RECEPTIONIST, { memberId: 999 }), 404, 'NOT_FOUND');
    await rejectsWith(service.getEligibility(RECEPTIONIST, { phone: '0999999999' }), 404, 'NOT_FOUND');
  });

  it('TC-CHK-04 check-in succeeds and returns the entry at the Receptionist branch', async () => {
    const row = await service.checkIn(RECEPTIONIST, { memberId: 1 });
    assert.equal(row.memberId, 1);
    assert.equal(row.branchId, 1);
    assert.equal(row.checkInTime, '2026-11-15T18:05:00+07:00');
  });

  it('TC-CHK-05 a Disabled account is rejected (409 MEMBER_ACCOUNT_DISABLED)', async () => {
    const e = await service.getEligibility(RECEPTIONIST, { memberId: 2 });
    assert.equal(e.reason, 'ACCOUNT_DISABLED');
    await rejectsWith(service.checkIn(RECEPTIONIST, { memberId: 2 }), 409, 'MEMBER_ACCOUNT_DISABLED');
  });

  it('TC-CHK-06 a member without a package valid today is rejected (409 NO_VALID_PACKAGE)', async () => {
    const e = await service.getEligibility(RECEPTIONIST, { memberId: 3 });
    assert.equal(e.reason, 'NO_VALID_PACKAGE');
    await rejectsWith(service.checkIn(RECEPTIONIST, { memberId: 3 }), 409, 'NO_VALID_PACKAGE');
  });

  it('TC-CHK-07 check-in outside opening hours is rejected (409 BRANCH_CLOSED)', async () => {
    clock = at('2026-11-15 05:59:59');
    await rejectsWith(service.checkIn(RECEPTIONIST, { memberId: 1 }), 409, 'BRANCH_CLOSED');
    clock = at('2026-11-15 22:00:00'); // closing time itself is closed: [OpenTime, CloseTime)
    await rejectsWith(service.checkIn(RECEPTIONIST, { memberId: 1 }), 409, 'BRANCH_CLOSED');
    clock = at('2026-11-15 06:00:00');
    assert.equal((await service.checkIn(RECEPTIONIST, { memberId: 1 })).memberId, 1);
  });

  it('TC-CHK-08 a second check-in while one is open is rejected (409 ALREADY_CHECKED_IN)', async () => {
    await service.checkIn(RECEPTIONIST, { memberId: 1 });
    const e = await service.getEligibility(RECEPTIONIST, { memberId: 1 });
    assert.equal(e.isCheckedIn, true);
    assert.equal(e.reason, 'ALREADY_CHECKED_IN');
    await rejectsWith(service.checkIn(RECEPTIONIST_B2, { memberId: 1 }), 409, 'ALREADY_CHECKED_IN');
  });

  it('TC-CHK-09 two desks scan the same QR code at the same moment: one 201, one 409', async () => {
    const results = await Promise.allSettled([
      service.checkIn(RECEPTIONIST, { memberId: 1 }),
      service.checkIn(RECEPTIONIST_B2, { memberId: 1 }),
    ]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');
    assert.equal(ok.length, 1);
    assert.equal(failed.length, 1);
    assert.equal(failed[0].reason.code, 'ALREADY_CHECKED_IN');
    assert.equal(fake.db.checkIns.filter((c) => !c.CheckOutTime).length, 1);
  });

  it('TC-CHK-10 peak hour: 500 members check in within a few seconds, each exactly once', async () => {
    for (let id = 100; id < 600; id += 1) fake.addMember(id);
    const started = Date.now();
    const results = await Promise.allSettled(
      Array.from({ length: 500 }, (_, i) => service.checkIn(RECEPTIONIST, { memberId: 100 + i })),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 500);
    assert.equal(new Set(fake.db.checkIns.map((c) => c.MemberID)).size, 500);
    assert.ok(Date.now() - started < 5000, 'service overhead must stay small');
  });

  it('TC-CHK-11 database guards are turned into the precise codes', async () => {
    const cases = [
      [50070, 'MEMBER_ACCOUNT_DISABLED'],
      [50071, 'BRANCH_CLOSED'],
      [50072, 'NO_VALID_PACKAGE'],
      [2601, 'ALREADY_CHECKED_IN'],
    ];
    for (const [number, code] of cases) {
      const repo = { ...fake.repo, insertCheckIn: async () => Promise.reject(dbError(number)) };
      const s = createCheckInService({ repo, packages: fake.packages, now: () => clock });
      await rejectsWith(s.checkIn(RECEPTIONIST, { memberId: 1 }), 409, code);
    }
  });
});

describe('Check-out (UC 2.20 steps 6-8)', () => {
  let fake;
  let clock;
  let service;

  beforeEach(async () => {
    fake = createFakeDb();
    clock = at('2026-11-15 18:05:00');
    service = createCheckInService({ repo: fake.repo, packages: fake.packages, now: () => clock });
    fake.addMember(1);
    fake.addMember(4);
    await service.checkIn(RECEPTIONIST, { memberId: 1 });
  });

  it('TC-CHK-12 the Receptionist records the exit, later than the entry', async () => {
    clock = at('2026-11-15 19:20:00');
    const row = await service.checkOut(RECEPTIONIST, { memberId: 1 });
    assert.equal(row.checkOutTime, '2026-11-15T19:20:00+07:00');
    assert.equal(fake.db.checkIns[0].CheckOutTime.getTime(), clock.getTime());
  });

  it('TC-CHK-13 the member checks out with their own QR code (memberId from the token)', async () => {
    clock = at('2026-11-15 19:00:00');
    const row = await service.checkOut({ role: 'MEMBER', personId: 1 }, { memberId: 999 });
    assert.equal(row.memberId, 1);
  });

  it('TC-CHK-14 check-out without an open check-in is rejected (409 NOT_CHECKED_IN)', async () => {
    await rejectsWith(service.checkOut(RECEPTIONIST, { memberId: 4 }), 409, 'NOT_CHECKED_IN');
    clock = at('2026-11-15 19:00:00');
    await service.checkOut(RECEPTIONIST, { memberId: 1 });
    await rejectsWith(service.checkOut(RECEPTIONIST, { memberId: 1 }), 409, 'NOT_CHECKED_IN'); // only once
  });

  it('TC-CHK-15 the exit time must be later than the entry time', async () => {
    await rejectsWith(service.checkOut(RECEPTIONIST, { memberId: 1 }), 409, 'CHECK_OUT_TIME_INVALID');
  });

  it('TC-CHK-16 a member can only check out their own open check-in', async () => {
    clock = at('2026-11-15 19:00:00');
    await rejectsWith(service.checkOut({ role: 'MEMBER', personId: 4 }, { memberId: 1 }), 409, 'NOT_CHECKED_IN');
    assert.equal(fake.db.checkIns[0].CheckOutTime, null); // member 1 is still inside
  });

  it('TC-CHK-17 auto check-out at closing time closes open check-ins with the closing time (UC 2.21)', async () => {
    clock = at('2026-11-15 21:59:00');
    assert.equal(await service.autoCheckOutAtClosing(clock), 0); // branch still open
    clock = at('2026-11-15 22:00:00');
    assert.equal(await service.autoCheckOutAtClosing(clock), 1);
    assert.equal(fake.db.checkIns[0].CheckOutTime.getTime(), at('2026-11-15 22:00:00').getTime());
    assert.equal(await service.autoCheckOutAtClosing(clock), 0); // nothing left open
  });
});

describe('Crowd density and attendance (UC 2.22)', () => {
  it('TC-OCC-01 live count, occupancy rate and "Full" at MaxCapacity (OCC-02, OCC-03)', async () => {
    const fake = createFakeDb();
    const service = createCheckInService({
      repo: fake.repo,
      packages: fake.packages,
      now: () => at('2026-11-15 18:00:00'),
    });
    fake.addMember(1);
    fake.addMember(2);
    let occ = await service.getLiveOccupancy(2);
    assert.deepEqual([occ.currentCount, occ.maxCapacity, occ.occupancyRate, occ.isFull], [0, 2, 0, false]);
    await service.checkIn(RECEPTIONIST_B2, { memberId: 1 });
    occ = await service.getLiveOccupancy(2);
    assert.deepEqual([occ.currentCount, occ.occupancyRate, occ.isFull, occ.crowdLevel], [1, 50, false, 'MEDIUM']);
    await service.checkIn(RECEPTIONIST_B2, { memberId: 2 });
    occ = await service.getLiveOccupancy(2);
    assert.deepEqual([occ.currentCount, occ.occupancyRate, occ.isFull, occ.crowdLevel], [2, 100, true, 'FULL']);
    await rejectsWith(service.getLiveOccupancy(99), 404, 'NOT_FOUND');
  });

  it('TC-OCC-02 crowd levels', () => {
    assert.equal(crowdLevel(0, 100), 'LOW');
    assert.equal(crowdLevel(49, 100), 'LOW');
    assert.equal(crowdLevel(50, 100), 'MEDIUM');
    assert.equal(crowdLevel(80, 100), 'HIGH');
    assert.equal(crowdLevel(100, 100), 'FULL');
    assert.equal(crowdLevel(120, 100), 'FULL');
  });

  it('TC-OCC-03 attendance history is limited to the branch of a Receptionist or Branch Manager', async () => {
    const fake = createFakeDb();
    const service = createCheckInService({
      repo: fake.repo,
      packages: fake.packages,
      now: () => at('2026-11-15 18:00:00'),
    });
    fake.addMember(1);
    fake.addMember(2);
    await service.checkIn(RECEPTIONIST, { memberId: 1 });
    await service.checkIn(RECEPTIONIST_B2, { memberId: 2 });

    const own = await service.listCheckIns(RECEPTIONIST, { page: 1, pageSize: 20 });
    assert.deepEqual(
      own.data.map((r) => r.branchId),
      [1],
    );
    assert.equal(own.data[0].status, 'IN_GYM');
    assert.equal(own.meta.totalItems, 1);
    await rejectsWith(
      service.listCheckIns(RECEPTIONIST, { branchId: 2, page: 1, pageSize: 20 }),
      403,
      'BRANCH_SCOPE_VIOLATION',
    );
    const manager = { role: 'BRANCH_MANAGER', personId: 9, branchId: 2 };
    assert.equal((await service.listCheckIns(manager, { page: 1, pageSize: 20 })).data[0].branchId, 2);
    const admin = { role: 'ADMIN', personId: 6, branchId: null };
    assert.equal((await service.listCheckIns(admin, { page: 1, pageSize: 20 })).data.length, 2);
  });
});
