'use strict';
// Unit tests of the reporting module (S5-19, SCRUM-150): one block for each component, with the use case in the test names.
// Order: the repositories (recordQueries() replaces query() before they are loaded), the service (with a fixed day), the routes.
const { describe } = require('node:test');

describe('analytics.repository.js', () => {
  // (UC 2.34, 2.35, 2.36).
  const { assert } = require('../../helpers');
  const { describe, it, beforeEach } = require('node:test');
  const db = require('../support').recordQueries();
  const { today } = require('../../../src/shared/salesUtils');
  const repo = require('../../../src/modules/reporting/analytics.repository');

  const PERIOD = { branchId: 1, from: '2026-06-15', to: '2026-12-15' };
  const PAGE = { page: 2, pageSize: 10, endsWithinDays: 30, inactiveDays: 45 };
  beforeEach(() => db.reset());

  describe('UC 2.34: growth, retention and tiers', () => {
    it('growth joins the months and the branches; a branch without sales has zeros', async () => {
      db.reply(
        [{ Month: null, BranchID: 1, NewMembers: 3, Renewals: 1 }, { Month: '2026-12', BranchID: null, NewMembers: 3, Renewals: 1 }],
        [{ BranchID: 1, BranchName: 'A', ValidPurchasedPackages: 4 }, { BranchID: 2, BranchName: 'B', ValidPurchasedPackages: 2 }],
      );
      assert.deepEqual(await repo.growth({ ...PERIOD, branchId: null }), {
        validPurchasedPackages: 6,
        months: [{ month: '2026-12', newMembers: 3, renewals: 1 }],
        branches: [
          { branchId: 1, branchName: 'A', validPurchasedPackages: 4, newMembers: 3, renewals: 1 },
          { branchId: 2, branchName: 'B', validPurchasedPackages: 2, newMembers: 0, renewals: 0 },
        ],
      });
      assert.deepEqual(db.last().params, { ...PERIOD, branchId: null, today: today() });
    });

    it('retention returns one page of members with the total', async () => {
      db.reply([
        { MemberID: 1, FullName: 'An', PackageEndDate: '2026-12-20', LastCheckIn: new Date(2026, 11, 1, 8, 0), TotalItems: 12 },
        { MemberID: 2, FullName: 'Bình', PackageEndDate: '2026-12-21', LastCheckIn: null, TotalItems: 12 },
      ]);
      const result = await repo.retention(PERIOD, { ...PAGE, kind: 'INACTIVE' });
      assert.equal(result.total, 12);
      assert.deepEqual(result.items[0].member, { memberId: 1, fullName: 'An' });
      assert.equal(result.items[0].lastCheckIn.slice(0, 16), '2026-12-01T08:00');
      assert.equal(result.items[1].lastCheckIn, null);
      assert.deepEqual(db.last().params, { branchId: 1, today: '2026-12-15', kind: 'INACTIVE', endsWithinDays: 30, inactiveDays: 45, offset: 10, pageSize: 10 });
    });

    it('retention keeps the total on a page after the last one, and is 0 for nobody', async () => {
      db.reply([{ MemberID: null, TotalItems: 3 }]);
      assert.deepEqual(await repo.retention(PERIOD, PAGE), { total: 3, items: [] });
      assert.equal(db.value('kind'), 'EXPIRING');
      assert.deepEqual(await repo.retention(PERIOD, PAGE), { total: 0, items: [] });
    });

    it('tiers returns the members and the percentage of each tier', async () => {
      db.reply([{ Tier: 'Gold', MemberCount: 1, Percentage: 25 }]);
      assert.deepEqual(await repo.tiers(), [{ tier: 'Gold', memberCount: 1, percentage: 25 }]);
    });
  });

  describe('UC 2.35: occupancy, PT utilisation, demand and fill rate', () => {
    const SLOT = { TimeSlotID: 3, StartTime: '08:00', EndTime: '09:00' };
    const slot = { timeSlotId: 3, startTime: '08:00', endTime: '09:00' };

    it('occupancy groups the branch and the time slot', async () => {
      db.reply([{ Date: '2026-12-15', ...SLOT, BranchID: 1, BranchName: 'A', CheckInCount: 5, OccupancyRate: 10 }]);
      assert.deepEqual(await repo.occupancy(PERIOD), [{ date: '2026-12-15', checkInCount: 5, occupancyRate: 10, branch: { branchId: 1, branchName: 'A' }, timeSlot: slot }]);
      assert.deepEqual(db.last().params, PERIOD);
    });

    it('utilisation counts the appointments of each trainer', async () => {
      db.reply([{ TrainerID: 4, TrainerName: 'Hà', BookedCount: 1, CompletedCount: 6, NoShowCount: 2 }]);
      assert.deepEqual(await repo.utilisation(PERIOD), [{ bookedCount: 1, completedCount: 6, noShowCount: 2, trainer: { trainerId: 4, fullName: 'Hà' } }]);
    });

    it('demand keeps a request without a branch', async () => {
      db.reply([{ Date: '2026-12-15', ...SLOT, BranchID: 1, BranchName: 'A', RequestCount: 2 }, { Date: '2026-12-15', ...SLOT, BranchID: null, BranchName: null, RequestCount: 1 }]);
      const result = await repo.demand(PERIOD);
      assert.deepEqual(result.map((r) => [r.requestCount, r.branch, r.timeSlot]), [[2, { branchId: 1, branchName: 'A' }, slot], [1, null, slot]]);
    });

    it('groupFill returns the class, the instructor and the fill rate', async () => {
      db.reply([{ GroupClassID: 1, ClassName: 'Yoga', InstructorID: 7, InstructorName: 'An', SessionCount: 2, RegisteredCount: 10, Capacity: 40, FillRate: 25 }]);
      assert.deepEqual(await repo.groupFill(PERIOD), [{ sessionCount: 2, registeredCount: 10, capacity: 40, fillRate: 25, groupClass: { groupClassId: 1, className: 'Yoga' }, instructor: { instructorId: 7, fullName: 'An' } }]);
    });

    it('an empty period is an empty list for every report', async () => {
      for (const name of ['occupancy', 'utilisation', 'demand', 'groupFill', 'ratings']) assert.deepEqual(await repo[name](PERIOD), [], name);
    });
  });

  it('UC 2.36: ratings give the stars of each PT; without a review the average stays null', async () => {
    const stars = (a, b, c, d, e) => ({ Star1: a, Star2: b, Star3: c, Star4: d, Star5: e });
    db.reply([
      { TrainerID: 4, TrainerName: 'Hà', SessionsTaught: 3, AverageRating: 4.5, ...stars(0, 0, 0, 1, 1) },
      { TrainerID: 5, TrainerName: 'Lan', SessionsTaught: 1, AverageRating: null, ...stars(0, 0, 0, 0, 0) },
    ]);
    const [ha, lan] = await repo.ratings(PERIOD);
    assert.deepEqual(ha, { trainer: { trainerId: 4, fullName: 'Hà' }, sessionsTaught: 3, averageRating: 4.5, distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 }, hasReviews: true });
    assert.deepEqual([lan.averageRating, lan.hasReviews], [null, false]);
  });
});

describe('reporting.repository.js', () => {
  // (UC 2.32, 2.33).
  const { assert } = require('../../helpers');
  const { it, beforeEach } = require('node:test');
  const db = require('../support').recordQueries();
  const repo = require('../../../src/modules/reporting/reporting.repository');

  const PERIOD = { branchId: 1, from: '2026-12-01', to: '2026-12-15' };
  beforeEach(() => db.reset());

  it('UC 2.32: daily revenue of one branch; a day without invoices is 0, not empty', async () => {
    db.reply([{ TotalRevenue: '1500000', InvoiceCount: 3 }]);
    assert.deepEqual(await repo.daily({ branchId: 1, from: '2026-12-15', to: '2026-12-15' }), { branchId: 1, date: '2026-12-15', totalRevenue: 1500000, invoiceCount: 3 });
    db.reply([{ TotalRevenue: 0, InvoiceCount: 0 }]);
    assert.equal((await repo.daily(PERIOD)).totalRevenue, 0);
    assert.deepEqual(db.last().params, PERIOD);
  });

  it('UC 2.33: revenue groups by day, month, quarter or year; the default is the day', async () => {
    const sqlOf = async (options) => { await repo.revenue(PERIOD, options); return db.last().text; };
    assert.match(await sqlOf({}), /varchar\(10\), IssuedAt, 23/);
    assert.match(await sqlOf({ granularity: 'MONTH' }), /varchar\(7\), IssuedAt, 23/);
    assert.match(await sqlOf({ granularity: 'QUARTER' }), /DATEPART\(quarter, IssuedAt\)/);
    assert.match(await sqlOf({ granularity: 'YEAR' }), /varchar\(4\), YEAR\(IssuedAt\)/);
    db.reply([{ Period: '2026-12', TotalRevenue: '5000', InvoiceCount: 1 }]);
    assert.deepEqual(await repo.revenue(PERIOD, { granularity: 'MONTH' }), [{ period: '2026-12', totalRevenue: 5000, invoiceCount: 1 }]);
  });

  it('UC 2.33: a period without invoices is an empty list', async () => {
    assert.deepEqual(await repo.revenue(PERIOD, {}), []);
    assert.deepEqual(await repo.bestSellers(PERIOD, {}), []);
  });

  it('UC 2.33: the branch comparison keeps the share of every branch', async () => {
    db.reply([{ BranchID: 1, BranchName: 'A', TotalRevenue: '750', InvoiceCount: 2, Share: 0.75 }, { BranchID: 2, BranchName: 'B', TotalRevenue: 0, InvoiceCount: 0, Share: 0 }]);
    assert.deepEqual(await repo.comparison({ ...PERIOD, branchId: null }), [
      { branchId: 1, branchName: 'A', totalRevenue: 750, invoiceCount: 2, share: 0.75 }, { branchId: 2, branchName: 'B', totalRevenue: 0, invoiceCount: 0, share: 0 },
    ]);
  });

  it('UC 2.33: best sellers cover both types and 10 rows by default; top packages only packages', async () => {
    await repo.bestSellers(PERIOD, {});
    assert.deepEqual(db.last().params, { ...PERIOD, limit: 10, itemType: null });
    db.reply([{ ItemType: 'PACKAGE', ItemID: 4, ItemName: 'PT 10', Quantity: 2, Revenue: '9500000' }]);
    assert.deepEqual(await repo.topPackages(PERIOD, { limit: 5 }), [{ packageId: 4, packageName: 'PT 10', quantity: 2, revenue: 9500000 }]);
    assert.deepEqual([db.value('limit'), db.value('itemType')], [5, 'PACKAGE']);
  });
});

describe('reporting.service.js', () => {
  // (UC 2.32 to 2.36, REV-04): branch, dates and roles.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { describe, it, afterEach } = require('node:test');
  const salesUtils = require('../../../src/shared/salesUtils');
  salesUtils.today = () => '2026-08-31'; // the service destructures today when it loads
  const repo = require('../../../src/modules/reporting/reporting.repository');
  const analytics = require('../../../src/modules/reporting/analytics.repository');
  const service = require('../../../src/modules/reporting/reporting.service');

  const ADMIN = { role: 'ADMIN' };
  const MANAGER = { role: 'BRANCH_MANAGER', branchId: 1 };
  const DESK = { role: 'RECEPTIONIST', branchId: 1 };
  const TODAY = '2026-08-31';
  afterEach(() => restoreFakes());

  describe('REV-04: filters', () => {
    it('without dates the period is today; the Admin gets every branch and staff their own', () => {
      assert.deepEqual(service.filters(ADMIN), { branchId: null, from: TODAY, to: TODAY });
      assert.deepEqual(service.filters(ADMIN, { branchId: 2 }), { branchId: 2, from: TODAY, to: TODAY });
      assert.deepEqual(service.filters(MANAGER, { from: '2026-08-01' }), { branchId: 1, from: '2026-08-01', to: TODAY });
      assert.deepEqual(service.filters(MANAGER, { date: '2026-07-01' }), { branchId: 1, from: '2026-07-01', to: '2026-07-01' });
    });

    it('one day is a valid period; an end before the start, or a date with a range, is 422 (BVA)', () => {
      assert.ok(service.filters(ADMIN, { from: '2026-08-01', to: '2026-08-01' }));
      for (const query of [{ from: '2026-08-02', to: '2026-08-01' }, { date: TODAY, from: TODAY }, { date: TODAY, to: TODAY }]) {
        assert.throws(() => service.filters(ADMIN, query), { status: 422, code: 'VALIDATION_ERROR' });
      }
    });

    it('staff may not read another branch, and need an assignment', () => {
      assert.throws(() => service.filters(MANAGER, { branchId: 2 }), { status: 403, code: 'BRANCH_SCOPE_VIOLATION' });
      assert.throws(() => service.filters({ role: 'BRANCH_MANAGER', branchId: null }, {}), { status: 403, code: 'FORBIDDEN' });
    });

    it('the Receptionist sees today only', () => {
      assert.deepEqual(service.filters(DESK, { date: TODAY }), { branchId: 1, from: TODAY, to: TODAY });
      assert.throws(() => service.filters(DESK, { date: '2026-08-30' }), { status: 403, code: 'FORBIDDEN' });
      assert.throws(() => service.filters(DESK, { from: '2026-08-30' }), { status: 403, code: 'FORBIDDEN' });
    });

    it('analytics cover the last 6 months, to the last day of a shorter month', () => {
      assert.deepEqual(service.analyticsFilters(ADMIN), { branchId: null, from: '2026-02-28', to: TODAY });
      assert.deepEqual(service.analyticsFilters(MANAGER, { from: '2026-01-01', to: '2026-01-31' }), { branchId: 1, from: '2026-01-01', to: '2026-01-31' });
    });
  });

  describe('reports pass the checked filters to the repository', () => {
    it('daily, revenue, comparison, best sellers and retention', async () => {
      const echo = async (filters, options) => [filters, options];
      useFakes(repo, { daily: echo, revenue: echo, comparison: echo, bestSellers: echo });
      useFakes(analytics, { retention: echo });
      const all = { branchId: null, from: TODAY, to: TODAY };
      const own = { branchId: 1, from: TODAY, to: TODAY };
      assert.deepEqual((await service.daily(DESK, 1))[0], own);
      assert.deepEqual(await service.revenue(ADMIN, { granularity: 'YEAR' }), [all, { granularity: 'YEAR' }]);
      assert.deepEqual((await service.comparison(ADMIN, {}))[0], all);
      assert.deepEqual(await service.bestSellers(MANAGER, { limit: 3 }), [own, { limit: 3 }]);
      assert.deepEqual(await service.retention(MANAGER, { kind: 'INACTIVE' }), [own, { kind: 'INACTIVE' }]);
    });

    it('top packages: the Admin only, 6 months by default', async () => {
      useFakes(repo, { topPackages: async (filters) => filters });
      assert.deepEqual(await service.topPackages(ADMIN), { branchId: null, from: '2026-02-28', to: TODAY });
      assert.equal((await service.topPackages(ADMIN, { months: 1 })).from, '2026-07-31');
      assert.throws(() => service.topPackages(MANAGER, {}), { status: 403, code: 'FORBIDDEN' });
    });
  });
});

describe('reporting.routes.js', () => {
  // (UC 2.32 to 2.36): permissions and validation.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
  const { startApp } = require('../support');
  const repo = require('../../../src/modules/reporting/reporting.repository');
  const analytics = require('../../../src/modules/reporting/analytics.repository');
  // The routes keep a reference to these functions when they load, so they are replaced before that and put back after it.
  const real = { ...analytics };
  const seen = {};
  for (const name of ['growth', 'occupancy', 'utilisation', 'demand', 'groupFill', 'ratings']) analytics[name] = async (filters) => { seen[name] = filters; return [name]; };
  const routes = require('../../../src/modules/reporting/reporting.routes');
  Object.assign(analytics, real);

  let api;
  before(async () => { api = await startApp((app) => app.use(routes)); });
  after(() => api.stop());
  beforeEach(() => {
    const echo = async (filters) => [filters];
    useFakes(repo, { daily: echo, revenue: echo, comparison: echo, bestSellers: echo, topPackages: echo });
    useFakes(analytics, { tiers: async () => ['tiers'], retention: async () => ({ items: ['m'], total: 21 }) });
  });
  afterEach(() => restoreFakes());
  const get = (path, role) => api.call('GET', path, { role });

  describe('permissions', () => {
    const BOTH = ['revenue', 'best-sellers', 'membership-growth', 'occupancy', 'pt-utilisation', 'booking-demand', 'group-fill-rate', 'pt-ratings', 'retention'];
    it('reports are for the Branch Manager and the Admin: 401 and 403 for the others', async () => {
      for (const path of BOTH) {
        assert.equal((await get(`/reports/${path}`)).status, 401, path);
        for (const role of ['MEMBER', 'PT', 'RECEPTIONIST']) assert.equal((await get(`/reports/${path}`, role)).status, 403, `${path} ${role}`);
        for (const role of ['BRANCH_MANAGER', 'ADMIN']) assert.equal((await get(`/reports/${path}`, role)).status, 200, `${path} ${role}`);
      }
    });

    it('the branch comparison, top packages and tiers are for the Admin only', async () => {
      for (const path of ['revenue/branch-comparison', 'top-packages', 'tier-distribution']) {
        assert.equal((await get(`/reports/${path}`, 'BRANCH_MANAGER')).status, 403, path);
        assert.equal((await get(`/reports/${path}`, 'ADMIN')).status, 200, path);
      }
    });

    it('UC 2.32: the daily revenue is for staff of the branch; a member is 403', async () => {
      assert.equal((await get('/branches/1/daily-revenue', 'RECEPTIONIST')).status, 200);
      assert.equal((await get('/branches/2/daily-revenue', 'RECEPTIONIST')).code, 'BRANCH_SCOPE_VIOLATION');
      assert.equal((await get('/branches/1/daily-revenue', 'MEMBER')).status, 403);
    });
  });

  describe('filters', () => {
    it('a Branch Manager always gets the own branch; another branch is 403; the Admin chooses', async () => {
      await get('/reports/pt-ratings?from=2026-01-01&to=2026-01-31', 'BRANCH_MANAGER');
      assert.deepEqual(seen.ratings, { branchId: 1, from: '2026-01-01', to: '2026-01-31' });
      assert.equal((await get('/reports/pt-ratings?branchId=2', 'BRANCH_MANAGER')).code, 'BRANCH_SCOPE_VIOLATION');
      await get('/reports/pt-ratings?branchId=2&from=2026-01-01&to=2026-01-31', 'ADMIN');
      assert.equal(seen.ratings.branchId, 2);
    });

    it('a wrong date, a reversed period or an unknown granularity is 422', async () => {
      for (const query of ['from=2026-02-30', 'from=2026-12-02&to=2026-12-01', 'granularity=WEEK', 'limit=0', 'limit=101', 'branchId=0']) {
        assert.equal((await get(`/reports/revenue?${query}`, 'ADMIN')).status, 422, query);
      }
    });

    it('BVA: top packages of 1 to 120 months', async () => {
      for (const [months, status] of [[0, 422], [1, 200], [120, 200], [121, 422]]) assert.equal((await get(`/reports/top-packages?months=${months}`, 'ADMIN')).status, status, months);
    });

    it('UC 2.34: retention answers one page with its meta; an unknown kind is 422', async () => {
      const res = await get('/reports/retention?kind=INACTIVE&pageSize=10', 'ADMIN');
      assert.deepEqual([res.data, res.meta], [['m'], { page: 1, pageSize: 10, totalItems: 21, totalPages: 3 }]);
      assert.equal((await get('/reports/retention?kind=OTHER', 'ADMIN')).status, 422);
    });
  });
});
