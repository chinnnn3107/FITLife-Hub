'use strict';
/**
 * S3-16 API tests: packages, purchased packages and PT booking against a real FITLifeDB.
 *
 * Needs the database built and seeded by src/database/run-all.ps1 (seed/06-demo-seed.sql) and a
 * working .env. Run:  npm test
 * The tests create their own data (a work schedule, PT packages, one test package), so they can be
 * run again on the same database; every run adds a few rows.
 *
 * Seed facts used (D = the day the seed ran): PT Phạm Đức Huy (EmployeeID 3, branch 2 since D-30, commission
 * 200,000), PT Lê Thu Hà (4, branch 1), Receptionists Trần Bảo Linh (7, branch 2) and Võ Ngọc Lan (2, branch 1),
 * Branch Manager Nguyễn Minh Anh (9, branch 2), Admin Nguyễn Hoàng Nam (6), members Hưng (1), Hương (2), Vy (4).
 * A PT package has no assigned PT (PKG-07). Vy's PT package PP7 is valid, has a training plan and a Booked
 * session with Huy on D+3; Hưng's PP1 is expired.
 * Run it on a test database (DB_NAME=...) when you do not want test rows in your own FITLifeDB.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-with-at-least-32-characters';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { query } = require('../src/db/unitOfWork');
const { closePool } = require('../src/db/pool');
const tokenService = require('../src/modules/identity/tokenService');
const booking = require('../src/modules/booking/booking.service');

// ------------------------------------------------------------------ helpers

let server;
let base;
const tokens = {};

const people = {
  admin: { accountId: 6, role: 'ADMIN', personId: 6, branchId: null },
  bmBranch2: { accountId: 9, role: 'BRANCH_MANAGER', personId: 9, branchId: 2 },
  recBranch2: { accountId: 7, role: 'RECEPTIONIST', personId: 7, branchId: 2 },
  recBranch1: { accountId: 2, role: 'RECEPTIONIST', personId: 2, branchId: 1 },
  james: { accountId: 3, role: 'PT', personId: 3, branchId: 2 },
  olivia: { accountId: 4, role: 'PT', personId: 4, branchId: 1 },
  adam: { accountId: 11, role: 'MEMBER', personId: 1, branchId: null },
  betty: { accountId: 12, role: 'MEMBER', personId: 2, branchId: null },
  mia: { accountId: 14, role: 'MEMBER', personId: 4, branchId: null },
};

/** Today's slots of James that have ENDED and are still free (for the after-start tests). */
async function endedFreeSlots() {
  const r = await query(
    null,
    `SELECT ws.WorkScheduleID, t.TimeSlotID
       FROM dbo.WORK_SCHEDULE ws
       JOIN dbo.WORK_SHIFT s ON s.ShiftID = ws.ShiftID
       JOIN dbo.TIME_SLOT t  ON t.StartTime >= s.StartTime AND t.EndTime <= s.EndTime
      WHERE ws.WorkScheduleID IN (@a, @b) AND CAST(ws.WorkDate AS DATETIME) + CAST(t.EndTime AS DATETIME) <= GETDATE()
        AND NOT EXISTS (SELECT 1 FROM dbo.PT_APPOINTMENT x
                         WHERE x.WorkScheduleID = ws.WorkScheduleID AND x.TimeSlotID = t.TimeSlotID AND x.Status <> 'Cancelled')
      ORDER BY t.StartTime`,
    { a: fx.wsToday, b: fx.wsTodayPm },
  );
  return r.recordset;
}

async function call(who, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'Accept-Language': 'en', ...(who ? { Authorization: `Bearer ${tokens[who]}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json();
  return { status: res.status, body: json, code: json?.error?.code, data: json?.data };
}

const sqlOne = async (text, params) => (await query(null, text, params)).recordset[0];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Work schedules this run inserted: after() deletes them, so the next run finds the same free dates.
const createdSchedules = [];

/** Creates (or reuses) a Scheduled work schedule of a PT on a date and shift. */
async function ensureSchedule(employeeId, date, shiftId) {
  const found = await sqlOne(
    `SELECT WorkScheduleID FROM dbo.WORK_SCHEDULE WHERE EmployeeID = @e AND WorkDate = @d AND ShiftID = @s AND Status = 'Scheduled'`,
    { e: employeeId, d: date, s: shiftId },
  );
  if (found) return found.WorkScheduleID;
  const r = await sqlOne(
    `INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status) VALUES (@e, @s, @d, 'Scheduled');
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS WorkScheduleID;`,
    { e: employeeId, d: date, s: shiftId },
  );
  createdSchedules.push(r.WorkScheduleID);
  return r.WorkScheduleID;
}

/** First future date (from today + offset) where the PT has no schedule in the shift. */
async function freeDate(employeeId, shiftId, offset) {
  for (let i = offset; i < offset + 60; i += 1) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const taken = await sqlOne(`SELECT 1 AS x FROM dbo.WORK_SCHEDULE WHERE EmployeeID = @e AND WorkDate = @d AND ShiftID = @s`, {
      e: employeeId,
      d: iso(d),
      s: shiftId,
    });
    if (!taken) return iso(d);
  }
  throw new Error('no free date');
}

/** Buys packages at the counter of branch 2 (Grace) through the existing invoice procedure. */
async function buyPackages(memberId, packages) {
  const r = await sqlOne(
    `DECLARE @inv INT;
     EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 7, @MemberID = @m, @PaymentMethod = 'Cash',
          @Packages = @p, @InvoiceID = @inv OUTPUT;
     SELECT pp.PurchasedPackageID FROM dbo.PURCHASED_PACKAGE pp WHERE pp.InvoiceID = @inv ORDER BY pp.PurchasedPackageID`,
    { m: memberId, p: JSON.stringify(packages) },
  );
  return r.PurchasedPackageID;
}

const remaining = async (ppId) =>
  (await sqlOne('SELECT RemainingSessions FROM dbo.PURCHASED_PACKAGE WHERE PurchasedPackageID = @id', { id: ppId })).RemainingSessions;

// ------------------------------------------------------------------ fixture

const fx = {};

before(async () => {
  for (const [key, p] of Object.entries(people)) {
    const r = await query(null, 'SELECT PasswordHash FROM dbo.ACCOUNT WHERE AccountID = @id', { id: p.accountId });
    tokens[key] = tokenService.signAccessToken({ ...p, passwordHash: r.recordset[0].PasswordHash }).accessToken;
  }
  await new Promise((done) => {
    server = app.listen(0, done);
  });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;

  // James: an evening shift (17:00-22:00, ShiftID 3) on a free future date, and a morning shift today.
  fx.date = await freeDate(3, 3, 3);
  fx.wsEvening = await ensureSchedule(3, fx.date, 3);
  fx.today = iso(new Date());
  fx.wsToday = await ensureSchedule(3, fx.today, 1); // Morning 06:00-12:00
  fx.wsTodayPm = await ensureSchedule(3, fx.today, 2); // Afternoon 12:00-17:00
  fx.hour = new Date().getHours();

  // Olivia (PT, branch 1) works the same evening, so two PTs have free slots that day.
  fx.wsOlivia = await ensureSchedule(4, fx.date, 3);

  // Adam buys a new PT package (10 sessions, no plan yet: only the assessment session can be Booked).
  fx.adamPP = await buyPackages(1, [{ packageId: 4 }]);
  // Mia buys a new PT package with a training plan, so every run starts with 10 sessions.
  fx.miaPP = await buyPackages(4, [{ packageId: 4 }]);
  await query(null, "UPDATE dbo.PURCHASED_PACKAGE SET PlanURL = N'plans/test.pdf' WHERE PurchasedPackageID = @id", { id: fx.miaPP });
});

after(async () => {
  // Without this, every run kept two evenings of James, and the free date moved past the life of the test package.
  for (const id of createdSchedules) {
    await query(null, 'DELETE FROM dbo.PT_APPOINTMENT WHERE WorkScheduleID = @id', { id });
    await query(null, 'DELETE FROM dbo.WORK_SCHEDULE WHERE WorkScheduleID = @id', { id });
  }
  await new Promise((done) => server.close(done));
  await closePool();
});

// ------------------------------------------------------------------ authentication / RBAC


test('protected endpoints need a token and the right role', async () => {
  assert.equal((await call(null, 'GET', '/pt-appointments')).status, 401);
  assert.equal((await call('mia', 'POST', '/packages', { packageName: 'x', packageType: 'GYM', durationDays: 1, price: 1 })).code, 'FORBIDDEN');
  assert.equal((await call('james', 'POST', '/pt-appointments', { purchasedPackageId: 7, workScheduleId: 1, timeSlotId: 1 })).status, 403);
  assert.equal((await call('mia', 'PUT', '/purchased-packages/7/training-plan')).status, 403, 'only a PT uploads a plan');
});

// ------------------------------------------------------------------ helpers of this flow

/** A free slot of a PT on a date for a package, read through the API like the booking screen. */
async function freeSlotOf(who, ppId, date, trainerId) {
  const r = await call(who, 'GET', `/purchased-packages/${ppId}/available-slots?date=${date}&trainerId=${trainerId}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.data.slots[0];
}

/** A Monday at least `days` days ahead on which James has no evening shift from Monday to Thursday. */
async function freeMondayOfJames(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  for (let week = 0; week < 52; week += 1) {
    const busy = await sqlOne(
      `SELECT COUNT(*) AS N FROM dbo.WORK_SCHEDULE WHERE EmployeeID = 3 AND ShiftID = 3 AND WorkDate BETWEEN @d AND DATEADD(DAY, 3, CAST(@d AS DATE))`,
      { d: iso(d) },
    );
    if (busy.N === 0) return d;
    d.setDate(d.getDate() + 7);
  }
  throw new Error('no free week');
}

/** A future date on which no PT has any work schedule (so no PT is free). */
async function dateWithoutPt(offset) {
  for (let i = offset; i < offset + 120; i += 1) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const busy = await sqlOne(
      `SELECT 1 AS x FROM dbo.WORK_SCHEDULE ws JOIN dbo.EMPLOYEE e ON e.EmployeeID = ws.EmployeeID
        WHERE e.Role = 'PT' AND ws.WorkDate = @d AND ws.Status = 'Scheduled'`,
      { d: iso(d) },
    );
    if (!busy) return iso(d);
  }
  throw new Error('no date without PT');
}

const setPlan = (ppId) => query(null, "UPDATE dbo.PURCHASED_PACKAGE SET PlanURL = N'plans/test.pdf' WHERE PurchasedPackageID = @id", { id: ppId });

// ------------------------------------------------------------------ packages (UC 2.9)

test('Admin manages packages; a sold package keeps its duration and sessions (PKG-03)', async () => {
  const bad = await call('admin', 'POST', '/packages', { packageName: 'PT without sessions', packageType: 'PT', durationDays: 30, price: 500000 });
  assert.equal(bad.status, 422);

  const created = await call('admin', 'POST', '/packages', {
    packageName: `Test PT 1 session ${Date.now()}`,
    packageType: 'PT',
    durationDays: 30,
    totalSessions: 1,
    price: 500000,
  });
  assert.equal(created.status, 201);
  fx.onePkg = created.data.packageId;
  assert.equal(created.data.isSold, false);
  assert.equal((await call('admin', 'PATCH', `/packages/${fx.onePkg}`, { durationDays: 31 })).status, 200);

  const pub = await call(null, 'GET', '/packages?packageType=PT');
  assert.ok(pub.data.some((p) => p.packageId === fx.onePkg));

  fx.bettyPP = await buyPackages(2, [{ packageId: fx.onePkg }]);

  assert.equal((await call('admin', 'PATCH', `/packages/${fx.onePkg}`, { totalSessions: 2 })).code, 'PACKAGE_ALREADY_SOLD');
  const price = await call('admin', 'PATCH', `/packages/${fx.onePkg}`, { price: 550000, isOnSale: false });
  assert.equal(price.data.price, 550000);
  assert.equal((await call(null, 'GET', `/packages/${fx.onePkg}`)).status, 404, 'off-sale package hidden from visitors');
});

// ------------------------------------------------------------------ purchased packages (UC 2.8)

test('purchased packages: derived state, sessions, training plan flag, no assigned PT', async () => {
  const mine = await call('adam', 'GET', '/members/me/purchased-packages?packageType=PT&pageSize=100');
  const pp1 = mine.data.find((p) => p.purchasedPackageId === 1);
  const fresh = mine.data.find((p) => p.purchasedPackageId === fx.adamPP);
  assert.equal(pp1.state, 'EXPIRED');
  assert.equal(fresh.state, 'VALID');
  assert.equal(fresh.remainingSessions, 10);
  assert.equal(fresh.hasTrainingPlan, false);
  assert.equal(fresh.trainer, undefined, 'a PT package has no assigned PT (PKG-07)');

  assert.equal((await call('adam', 'GET', '/members/4/purchased-packages')).status, 404, "another member's packages are hidden");
  assert.equal((await call('adam', 'GET', '/purchased-packages/7')).status, 404);
  assert.equal((await call('james', 'GET', '/purchased-packages/7')).status, 200, 'a PT booked to teach the package sees it (seed PP7)');
  assert.equal((await call('olivia', 'GET', `/purchased-packages/${fx.bettyPP}`)).status, 404, 'a PT who never taught the package');

  // Branch Manager: only the packages sold at their branch (the invoice branch). Seed PP1 was sold at branch 1.
  assert.equal((await call('bmBranch2', 'GET', '/purchased-packages/1')).status, 404, 'sold at another branch');
  assert.equal((await call('bmBranch2', 'GET', `/purchased-packages/${fx.adamPP}`)).status, 200, 'sold at branch 2');
  const bmList = await call('bmBranch2', 'GET', '/members/1/purchased-packages?pageSize=100');
  assert.ok(bmList.data.length > 0);
  assert.ok(bmList.data.every((p) => p.soldAtBranchId === 2), 'only packages sold at branch 2');
});

test('GET /time-slots and /pt-trainers', async () => {
  const slots = await call('mia', 'GET', '/time-slots');
  assert.ok(slots.data.length >= 16 && slots.data[0].startTime === '06:00');
  const branch2 = await call('mia', 'GET', '/pt-trainers?branchId=2');
  assert.deepEqual(branch2.data.map((x) => x.trainerId), [3]);
  const all = await call('recBranch2', 'GET', '/pt-trainers');
  assert.ok(all.data.some((x) => x.trainerId === 4), 'every working PT, from every branch');
});

// ------------------------------------------------------------------ booking (UC 2.11)

test('free slots are those of every working PT, filterable by PT and branch (PT-04)', async () => {
  const r = await call('adam', 'GET', `/purchased-packages/${fx.adamPP}/available-slots?date=${fx.date}`);
  assert.equal(r.status, 200);
  const trainers = new Set(r.data.slots.map((s) => s.trainer.trainerId));
  assert.ok(trainers.has(3) && trainers.has(4), 'James and Olivia both offer slots');
  assert.equal(r.data.weekCount, 0);
  assert.equal(r.data.hasTrainingPlan, false);

  const james = await call('adam', 'GET', `/purchased-packages/${fx.adamPP}/available-slots?date=${fx.date}&trainerId=3`);
  assert.deepEqual(james.data.slots.map((s) => s.timeSlot.startTime), ['17:00', '18:00', '19:00', '20:00', '21:00']);
  const branch1 = await call('adam', 'GET', `/purchased-packages/${fx.adamPP}/available-slots?date=${fx.date}&branchId=1`);
  assert.ok(branch1.data.slots.every((s) => s.branch.branchId === 1 && s.trainer.trainerId === 4));

  assert.equal((await call('adam', 'GET', `/purchased-packages/1/available-slots?date=${fx.date}`)).code, 'PACKAGE_NOT_VALID');
  assert.equal((await call('mia', 'GET', `/purchased-packages/${fx.adamPP}/available-slots?date=${fx.date}`)).status, 404);
});

test('two members booking the same PT slot at the same moment: exactly one wins (PT-03)', async () => {
  const before = { adam: await remaining(fx.adamPP), mia: await remaining(fx.miaPP) };
  const body = (pp) => ({ purchasedPackageId: pp, workScheduleId: fx.wsEvening, timeSlotId: 13 }); // James 18:00
  const [a, m] = await Promise.all([call('adam', 'POST', '/pt-appointments', body(fx.adamPP)), call('mia', 'POST', '/pt-appointments', body(fx.miaPP))]);

  assert.deepEqual([a.status, m.status].sort(), [201, 409]);
  assert.equal((a.status === 409 ? a : m).code, 'PT_SLOT_TAKEN');
  const after = { adam: await remaining(fx.adamPP), mia: await remaining(fx.miaPP) };
  assert.equal(before.adam + before.mia - 1, after.adam + after.mia, 'only the winner used a session');

  // The loser books the same hour with Olivia instead: any working PT (PT-01).
  const loser = a.status === 409 ? { who: 'adam', pp: fx.adamPP } : { who: 'mia', pp: fx.miaPP };
  const other = await call(loser.who, 'POST', '/pt-appointments', { purchasedPackageId: loser.pp, workScheduleId: fx.wsOlivia, timeSlotId: 13 });
  assert.equal(other.status, 201, JSON.stringify(other.body));
  assert.equal(other.data.trainer.trainerId, 4);
  fx.adamFirst = a.status === 201 ? a.data.appointmentId : other.data.appointmentId;
});

test('booking rules: one session a day, assessment first, started, outside shift, not a PT, used up, expired', async () => {
  // Mia already has a session on fx.date: a second one that day is refused (PT-02).
  const mia2 = await call('mia', 'POST', '/pt-appointments', { purchasedPackageId: fx.miaPP, workScheduleId: fx.wsEvening, timeSlotId: 15 });
  assert.equal(mia2.code, 'DAILY_LIMIT_REACHED');

  // Adam has no training plan yet and one Booked session (the assessment): no second booking (PLN-02).
  fx.date2 = await freeDate(3, 3, 10);
  const ws2 = await ensureSchedule(3, fx.date2, 3);
  const adam2 = await call('adam', 'POST', '/pt-appointments', { purchasedPackageId: fx.adamPP, workScheduleId: ws2, timeSlotId: 12 });
  assert.equal(adam2.code, 'TRAINING_PLAN_REQUIRED');

  const started = await call('mia', 'POST', '/pt-appointments', { purchasedPackageId: fx.miaPP, workScheduleId: fx.wsToday, timeSlotId: 1 });
  if (fx.hour >= 6) assert.equal(started.code, 'SLOT_ALREADY_STARTED');

  const outside = await call('mia', 'POST', '/pt-appointments', { purchasedPackageId: fx.miaPP, workScheduleId: ws2, timeSlotId: 1 });
  assert.equal(outside.body.error.details[0].code, 'OUTSIDE_SHIFT');

  const emilyWs = await ensureSchedule(2, fx.date2, 1); // Emily is a receptionist (morning shift)
  const notPt = await call('mia', 'POST', '/pt-appointments', { purchasedPackageId: fx.miaPP, workScheduleId: emilyWs, timeSlotId: 2 });
  assert.equal(notPt.body.error.details[0].code, 'NOT_A_PT');

  const expired = await call('adam', 'POST', '/pt-appointments', { purchasedPackageId: 1, workScheduleId: fx.wsEvening, timeSlotId: 15 });
  assert.equal(expired.code, 'PACKAGE_NOT_VALID');

  // Betty's 1-session package: the first booking uses it up, the second is refused.
  const first = await call('betty', 'POST', '/pt-appointments', { purchasedPackageId: fx.bettyPP, workScheduleId: fx.wsEvening, timeSlotId: 15 });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.data.remainingSessions, 0);
  const second = await call('betty', 'POST', '/pt-appointments', { purchasedPackageId: fx.bettyPP, workScheduleId: ws2, timeSlotId: 13 });
  assert.equal(second.code, 'NO_SESSIONS_LEFT');
  fx.bettyAppt = first.data.appointmentId;
});

test('at most 3 sessions of a package in one week (PT-02)', async () => {
  const pp = await buyPackages(4, [{ packageId: 4 }]);
  await setPlan(pp);
  const monday = await freeMondayOfJames(21);
  const booked = [];
  for (let i = 0; i < 4; i += 1) {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    await ensureSchedule(3, iso(d), 3);
    const slot = await freeSlotOf('mia', pp, iso(d), 3);
    booked.push(await call('mia', 'POST', '/pt-appointments', { purchasedPackageId: pp, workScheduleId: slot.workScheduleId, timeSlotId: slot.timeSlot.timeSlotId }));
  }
  assert.deepEqual(booked.map((r) => r.status), [201, 201, 201, 409]);
  assert.equal(booked[3].code, 'WEEKLY_LIMIT_REACHED');
});

// ------------------------------------------------------------------ booking requests (UC 2.47)

test('booking requests: only when no PT is free, once per slot, counted in the limits, closed by booking (REQ-01..REQ-06)', async () => {
  const empty = await dateWithoutPt(40);
  const req1 = await call('adam', 'POST', '/pt-booking-requests', { purchasedPackageId: fx.adamPP, requestedDate: empty, timeSlotId: 12, branchId: 2 });
  assert.equal(req1.status, 201, JSON.stringify(req1.body));
  assert.equal(req1.data.status, 'PENDING');
  assert.equal(req1.data.branch.branchId, 2);
  assert.equal((await call('adam', 'POST', '/pt-booking-requests', { purchasedPackageId: fx.adamPP, requestedDate: empty, timeSlotId: 12 })).code, 'DUPLICATE_REQUEST');
  assert.equal((await call('adam', 'POST', '/pt-booking-requests', { purchasedPackageId: fx.adamPP, requestedDate: empty, timeSlotId: 13 })).code, 'DAILY_LIMIT_REACHED');

  // A PT is free on fx.date at 21:00 (Olivia): request refused, book instead.
  const free = await call('adam', 'POST', '/pt-booking-requests', { purchasedPackageId: fx.adamPP, requestedDate: fx.date, timeSlotId: 16 });
  assert.equal(free.code, 'PT_SLOT_AVAILABLE');

  // Lists: the member sees their own; the Branch Manager of branch 2 sees it too.
  const mine = await call('adam', 'GET', '/pt-booking-requests?status=PENDING');
  assert.ok(mine.data.some((r) => r.requestId === req1.data.requestId));
  const bm = await call('bmBranch2', 'GET', `/pt-booking-requests?date=${empty}`);
  assert.ok(bm.data.some((r) => r.requestId === req1.data.requestId));
  assert.equal((await call('mia', 'POST', `/pt-booking-requests/${req1.data.requestId}/close`)).status, 404, "another member's request");

  const closed = await call('adam', 'POST', `/pt-booking-requests/${req1.data.requestId}/close`);
  assert.equal(closed.data.status, 'CLOSED');
  assert.equal((await call('adam', 'POST', `/pt-booking-requests/${req1.data.requestId}/close`)).code, 'REQUEST_STATE_INVALID');

  // Mia asks for a day without PT; then James is scheduled; booking that slot closes the request (REQ-05).
  const empty2 = await dateWithoutPt(60);
  const req2 = await call('mia', 'POST', '/pt-booking-requests', { purchasedPackageId: fx.miaPP, requestedDate: empty2, timeSlotId: 12 });
  assert.equal(req2.status, 201, JSON.stringify(req2.body));
  const ws = await ensureSchedule(3, empty2, 3);
  const booked = await call('mia', 'POST', '/pt-appointments', { purchasedPackageId: fx.miaPP, workScheduleId: ws, timeSlotId: 12 });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(booked.data.closedRequestId, req2.data.requestId);
});

// ------------------------------------------------------------------ cancel, absence, complete, plan, rating

test('cancel before the start returns the session; cancel again is refused (PT-06)', async () => {
  const r = await call('betty', 'POST', `/pt-appointments/${fx.bettyAppt}/cancel`);
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'CANCELLED');
  assert.equal(r.data.cancelledBy, 'MEMBER');
  assert.equal(await remaining(fx.bettyPP), 1);
  assert.equal((await call('betty', 'POST', `/pt-appointments/${fx.bettyAppt}/cancel`)).code, 'APPOINTMENT_STATE_INVALID');
  assert.equal((await call('mia', 'POST', `/pt-appointments/${fx.bettyAppt}/cancel`)).status, 404);
});

test('after the start: no-show loses the session, PT absence returns it; completion needs the plan and keeps a note (PT-06, PT-07, PLN-03)', async (t) => {
  const free = await endedFreeSlots();
  if (free.length < 3) {
    t.skip("needs three ended, free slots in James's shifts today (run after 09:00)");
    return;
  }
  // One new package per session: a package has at most one session a day (PT-02).
  const pkgs = [await buyPackages(1, [{ packageId: 4 }]), await buyPackages(1, [{ packageId: 4 }]), await buyPackages(1, [{ packageId: 4 }])];
  // Book as if it were yesterday (the procedure accepts @Now for tests).
  const book = async (pp, { WorkScheduleID: ws, TimeSlotID: slot }) =>
    (
      await sqlOne(
        `DECLARE @id INT, @now DATETIME = DATEADD(DAY, -1, GETDATE());
         EXEC dbo.sp_BookPTAppointment @MemberID = 1, @PurchasedPackageID = @pp, @WorkScheduleID = @ws, @TimeSlotID = @slot,
              @Now = @now, @AppointmentID = @id OUTPUT;
         SELECT @id AS Id`,
        { pp, ws, slot },
      )
    ).Id;
  const noShow = await book(pkgs[0], free[0]);
  const done = await book(pkgs[1], free[1]);
  const ptAbsent = await book(pkgs[2], free[2]);

  assert.equal((await call('adam', 'POST', `/pt-appointments/${noShow}/cancel`)).code, 'CANCEL_WINDOW_PASSED');
  assert.equal((await call('recBranch1', 'POST', `/pt-appointments/${noShow}/absence`, { absentParty: 'MEMBER' })).code, 'BRANCH_SCOPE_VIOLATION');

  // The member did not come: NoShow, the session is lost.
  const before = await remaining(pkgs[0]);
  const ns = await call('recBranch2', 'POST', `/pt-appointments/${noShow}/absence`, { absentParty: 'MEMBER' });
  assert.equal(ns.data.status, 'NO_SHOW');
  assert.equal(await remaining(pkgs[0]), before);

  // The PT did not come: cancelled by the Receptionist, the session is returned.
  const pa = await call('recBranch2', 'POST', `/pt-appointments/${ptAbsent}/absence`, { absentParty: 'PT' });
  assert.equal(pa.data.status, 'CANCELLED');
  assert.equal(pa.data.cancelledBy, 'RECEPTIONIST');
  assert.equal(await remaining(pkgs[2]), 10);

  // The assessment session needs the plan first (PLN-03).
  assert.equal((await call('james', 'POST', `/pt-appointments/${done}/complete`)).code, 'TRAINING_PLAN_REQUIRED');
  assert.equal((await call('olivia', 'POST', `/pt-appointments/${done}/complete`)).status, 404, 'only the PT of the session');

  // James uploads the plan (his session with the package has started), then completes with a note.
  const notPdf = new FormData();
  notPdf.append('file', new Blob(['hello'], { type: 'application/pdf' }), 'plan.pdf');
  const bad = await fetch(`${base}/purchased-packages/${pkgs[1]}/training-plan`, { method: 'PUT', headers: { Authorization: `Bearer ${tokens.james}` }, body: notPdf });
  assert.equal(bad.status, 422);
  const pdf = new FormData();
  pdf.append('file', new Blob(['%PDF-1.4 test plan'], { type: 'application/pdf' }), 'plan.pdf');
  const olivia = await fetch(`${base}/purchased-packages/${pkgs[1]}/training-plan`, { method: 'PUT', headers: { Authorization: `Bearer ${tokens.olivia}` }, body: pdf });
  assert.equal((await olivia.json()).error.code, 'PLAN_UPLOAD_NOT_ALLOWED');
  const up = await fetch(`${base}/purchased-packages/${pkgs[1]}/training-plan`, { method: 'PUT', headers: { Authorization: `Bearer ${tokens.james}` }, body: pdf });
  assert.equal(up.status, 200);

  const completed = await call('james', 'POST', `/pt-appointments/${done}/complete`, { note: 'Assessment done: focus on mobility.' });
  assert.equal(completed.data.status, 'COMPLETED');
  assert.equal(completed.data.commissionAmount, 200000);
  assert.equal(completed.data.note, 'Assessment done: focus on mobility.');
  assert.equal((await call('james', 'POST', `/pt-appointments/${done}/complete`)).code, 'APPOINTMENT_STATE_INVALID');

  // The plan and the notes are read by the member; the file only through the API.
  const plan = await call('adam', 'GET', `/purchased-packages/${pkgs[1]}/training-plan`);
  assert.ok(plan.data.planUrl.endsWith(`/purchased-packages/${pkgs[1]}/training-plan/file`));
  assert.equal(plan.data.sessionNotes[0].note, 'Assessment done: focus on mobility.');
  const file = await fetch(`${base}/purchased-packages/${pkgs[1]}/training-plan/file`, { headers: { Authorization: `Bearer ${tokens.adam}` } });
  assert.equal(file.status, 200);
  assert.equal((await file.text()).slice(0, 5), '%PDF-');
  assert.equal((await call('olivia', 'GET', `/purchased-packages/${pkgs[1]}/training-plan`)).status, 404);
  // The Branch Manager never reads training plans, even of a package sold at their branch.
  assert.equal((await call('bmBranch2', 'GET', `/purchased-packages/${pkgs[1]}/training-plan`)).status, 403);
  assert.equal((await call('bmBranch2', 'GET', `/purchased-packages/${pkgs[1]}/training-plan/file`)).status, 403);

  // Rating once, 1 to 5 (PT-09).
  assert.equal((await call('adam', 'POST', `/pt-appointments/${done}/rating`, { rating: 6 })).status, 422);
  assert.equal((await call('adam', 'POST', `/pt-appointments/${done}/rating`, { rating: 4 })).status, 201);
  assert.equal((await call('adam', 'POST', `/pt-appointments/${done}/rating`, { rating: 5 })).code, 'ALREADY_RATED');

  const commission = await booking.getCommission({ month: fx.today.slice(0, 7), trainerId: 3 });
  assert.equal(commission.lines.find((l) => l.appointmentId === done).commissionAmount, 200000);
});

test('completion before the end is refused (PT-07)', async () => {
  const james = await call('james', 'GET', `/pt-appointments?from=${fx.date}&to=${fx.date}&status=BOOKED`);
  assert.equal((await call('james', 'POST', `/pt-appointments/${james.data[0].appointmentId}/complete`)).code, 'SESSION_NOT_ENDED');
});

// ------------------------------------------------------------------ lists (UC 2.14, 2.15)

test('appointment lists follow the scope of the caller', async () => {
  const mine = await call('adam', 'GET', '/pt-appointments?pageSize=100');
  assert.ok(mine.data.length > 0 && mine.data.every((a) => a.member.memberId === 1));
  assert.ok(mine.data.every((a) => a.commissionAmount === undefined), 'members do not see commission');
  assert.equal((await call('adam', 'GET', '/pt-appointments?memberId=4')).code, 'FORBIDDEN');

  const pt = await call('james', 'GET', `/pt-appointments?from=${fx.date}&to=${fx.date}`);
  assert.ok(pt.data.every((a) => a.trainer.trainerId === 3 && a.date === fx.date));

  const rec = await call('recBranch2', 'GET', `/pt-appointments?from=${fx.date}&to=${fx.date}&status=BOOKED`);
  assert.ok(rec.data.length >= 1 && rec.data.every((a) => a.branch.branchId === 2 && a.status === 'BOOKED'));
  assert.equal((await call('recBranch2', 'GET', '/pt-appointments?branchId=1')).code, 'BRANCH_SCOPE_VIOLATION');
  assert.equal((await call('recBranch1', 'GET', `/pt-appointments/${fx.bettyAppt}`)).status, 404);
});
