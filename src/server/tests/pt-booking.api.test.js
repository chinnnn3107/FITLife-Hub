'use strict';
/**
 * S3-16 API tests: packages, purchased packages and PT booking against a real FITLifeDB.
 *
 * Needs the database built and seeded by src/database/run-all.ps1 (seed/06-demo-seed.sql) and a
 * working .env. Run:  npm test
 * The tests create their own data (a work schedule, PT packages, one test package), so they can be
 * run again on the same database; every run adds a few rows.
 *
 * Seed facts used: PT James Parker (EmployeeID 3, branch 2 since 2026-10-01, commission 200,000),
 * PT Olivia Bennett (4, branch 1), Receptionist Grace Mitchell (7, branch 2) and Emily Carter (2, branch 1),
 * Branch Manager Hannah Reed (9, branch 2), Admin William Hayes (6), members Adam (1), Betty (2), Mia (4).
 * Mia's PT package PP7 (trainer James) is valid; Adam's PP1 is expired.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-with-at-least-32-characters';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { query, withTransaction } = require('../src/db/unitOfWork');
const { closePool } = require('../src/db/pool');
const tokenService = require('../src/modules/identity/tokenService');
const membership = require('../src/modules/membership/membership.service');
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

  // Adam buys a new PT package with James (10 sessions).
  fx.adamPP = await buyPackages(1, [{ packageId: 4, trainerId: 3 }]);
  fx.miaPP = 7;
});

after(async () => {
  await new Promise((done) => server.close(done));
  await closePool();
});

// ------------------------------------------------------------------ authentication / RBAC

test('protected endpoints need a token and the right role', async () => {
  assert.equal((await call(null, 'GET', '/pt-appointments')).status, 401);
  assert.equal((await call('mia', 'POST', '/packages', { packageName: 'x', packageType: 'GYM', durationDays: 1, price: 1 })).code, 'FORBIDDEN');
  assert.equal((await call('james', 'POST', '/pt-appointments', { purchasedPackageId: 7, workScheduleId: 1, timeSlotId: 1 })).status, 403);
});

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

  // Not sold yet: the terms can change.
  assert.equal((await call('admin', 'PATCH', `/packages/${fx.onePkg}`, { durationDays: 31 })).status, 200);

  // Public list shows it without a token.
  const pub = await call(null, 'GET', '/packages?packageType=PT');
  assert.ok(pub.data.some((p) => p.packageId === fx.onePkg));

  fx.bettyPP = await buyPackages(2, [{ packageId: fx.onePkg, trainerId: 3 }]);

  const sold = await call('admin', 'PATCH', `/packages/${fx.onePkg}`, { totalSessions: 2 });
  assert.equal(sold.code, 'PACKAGE_ALREADY_SOLD');
  const price = await call('admin', 'PATCH', `/packages/${fx.onePkg}`, { price: 550000, isOnSale: false });
  assert.equal(price.status, 200);
  assert.equal(price.data.price, 550000);
  assert.equal((await call(null, 'GET', `/packages/${fx.onePkg}`)).status, 404, 'off-sale package hidden from visitors');
});

// ------------------------------------------------------------------ purchased packages (UC 2.8)

test('purchased packages show the derived state and remaining sessions', async () => {
  const mine = await call('adam', 'GET', '/members/me/purchased-packages?packageType=PT');
  const pp1 = mine.data.find((p) => p.purchasedPackageId === 1);
  const fresh = mine.data.find((p) => p.purchasedPackageId === fx.adamPP);
  assert.equal(pp1.state, 'EXPIRED');
  assert.equal(fresh.state, 'VALID');
  assert.equal(fresh.remainingSessions, 10);
  assert.equal(fresh.trainer.trainerId, 3);
  assert.equal(mine.body.meta.page, 1);

  assert.equal((await call('adam', 'GET', '/members/4/purchased-packages')).status, 404, "another member's packages are hidden");
  assert.equal((await call('adam', 'GET', `/purchased-packages/${fx.miaPP}`)).status, 404);
  assert.equal((await call('james', 'GET', `/purchased-packages/${fx.miaPP}`)).status, 200, 'the PT sees his own package');
  assert.equal((await call('olivia', 'GET', `/purchased-packages/${fx.miaPP}`)).status, 404);

  const bm = await call('bmBranch2', 'GET', '/purchased-packages?packageType=PT&state=VALID');
  assert.ok(bm.data.every((p) => p.trainer.branchId === 2));
  assert.equal((await call('bmBranch2', 'GET', '/purchased-packages?branchId=1')).code, 'BRANCH_SCOPE_VIOLATION');
});

test('validity check used by check-in and booking (CHK-03)', async () => {
  assert.equal(await membership.hasValidPackage(4), true);
  assert.equal(await membership.hasValidPackage(1, '2026-12-01', { packageType: 'PT' }), true);
  assert.equal(await membership.hasValidPackage(3), false, 'Peter has only expired packages');
});

test('createForInvoice validates lines and creates one purchased package per package (PKG-04, PKG-05, PT-01)', async () => {
  const rollback = new Error('rollback');
  await assert.rejects(
    withTransaction(async (tx) => {
      const inv = (
        await query(
          tx,
          `INSERT INTO dbo.INVOICE (BranchID, EmployeeID, MemberID, TierDiscountPercent, TotalAmount, PaymentMethod)
           SELECT 2, 7, 2, t.DiscountPercent, 0, 'Cash' FROM dbo.MEMBER m JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID WHERE m.MemberID = 2;
           SELECT InvoiceID, CAST(IssuedAt AS DATE) AS D FROM dbo.INVOICE WHERE InvoiceID = SCOPE_IDENTITY();`,
        )
      ).recordset[0];
      const invoiceDate = iso(inv.D);

      await assert.rejects(
        membership.createForInvoice(tx, { invoiceId: inv.InvoiceID, invoiceDate, lines: [{ packageId: 4 }] }),
        (e) => e.code === 'VALIDATION_ERROR' && e.details[0].field === 'packages.0.trainerId',
      );
      await assert.rejects(
        membership.createForInvoice(tx, { invoiceId: inv.InvoiceID, invoiceDate, lines: [{ packageId: 6 }] }),
        (e) => e.code === 'ITEM_NOT_FOR_SALE',
      );
      await assert.rejects(
        membership.createForInvoice(tx, { invoiceId: inv.InvoiceID, invoiceDate, lines: [{ packageId: 4, trainerId: 2 }] }),
        (e) => e.code === 'TRAINER_NOT_ELIGIBLE',
      );
      const created = await membership.createForInvoice(tx, {
        invoiceId: inv.InvoiceID,
        invoiceDate,
        lines: [{ packageId: 4, trainerId: 4 }, { packageId: 1 }],
      });
      assert.equal(created.length, 2);
      assert.equal(created[0].remainingSessions, 10);
      assert.equal(created[0].pricePaid, 4000000);
      assert.equal(created[0].trainer.trainerId, 4);
      assert.equal(created[1].remainingSessions, null);
      assert.equal(created[1].trainer, null);
      throw rollback; // leave no invoice behind
    }),
    (e) => e === rollback,
  );
});

// ------------------------------------------------------------------ booking (UC 2.11)

test('free slots are the time slots of the Scheduled shift minus booked ones (PT-04)', async () => {
  const r = await call('adam', 'GET', `/purchased-packages/${fx.adamPP}/available-slots?date=${fx.date}`);
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.data.map((s) => s.timeSlot.startTime),
    ['17:00', '18:00', '19:00', '20:00', '21:00'],
  );
  assert.ok(r.data.every((s) => s.workScheduleId === fx.wsEvening && s.branch.branchId === 2));

  assert.equal((await call('adam', 'GET', `/purchased-packages/1/available-slots?date=${fx.date}`)).code, 'PACKAGE_NOT_VALID');
  assert.equal((await call('mia', 'GET', `/purchased-packages/${fx.adamPP}/available-slots?date=${fx.date}`)).status, 404);
});

test('two members booking the same PT slot at the same moment: exactly one wins (PT-03)', async () => {
  const before = { adam: await remaining(fx.adamPP), mia: await remaining(fx.miaPP) };
  const body = (pp) => ({ purchasedPackageId: pp, workScheduleId: fx.wsEvening, timeSlotId: 13 }); // 18:00
  const [a, m] = await Promise.all([call('adam', 'POST', '/pt-appointments', body(fx.adamPP)), call('mia', 'POST', '/pt-appointments', body(fx.miaPP))]);

  const statuses = [a.status, m.status].sort();
  assert.deepEqual(statuses, [201, 409]);
  const loser = a.status === 409 ? a : m;
  assert.equal(loser.code, 'PT_SLOT_TAKEN');

  const n = await sqlOne(
    `SELECT COUNT(*) AS N FROM dbo.PT_APPOINTMENT WHERE WorkScheduleID = @ws AND TimeSlotID = 13 AND Status <> 'Cancelled'`,
    { ws: fx.wsEvening },
  );
  assert.equal(n.N, 1);
  const after = { adam: await remaining(fx.adamPP), mia: await remaining(fx.miaPP) };
  assert.equal(before.adam + before.mia - 1, after.adam + after.mia, 'only the winner used a session');

  fx.winner = a.status === 201 ? { who: 'adam', pp: fx.adamPP, appt: a.data } : { who: 'mia', pp: fx.miaPP, appt: m.data };
  assert.equal(fx.winner.appt.status, 'BOOKED');
  assert.equal(fx.winner.appt.branch.branchId, 2);
  assert.equal(fx.winner.appt.timeSlot.startTime, '18:00');
});

test('booking rejects started slots, wrong trainer, used-up and expired packages', async () => {
  // Adam books 19:00 for the later tests (cancel, reassignment).
  const ok = await call('adam', 'POST', '/pt-appointments', { purchasedPackageId: fx.adamPP, workScheduleId: fx.wsEvening, timeSlotId: 14 });
  assert.equal(ok.status, 201);
  fx.adam19 = ok.data.appointmentId;
  assert.equal(ok.data.remainingSessions, await remaining(fx.adamPP));

  const taken = await call('mia', 'POST', '/pt-appointments', { purchasedPackageId: fx.miaPP, workScheduleId: fx.wsEvening, timeSlotId: 14 });
  assert.equal(taken.code, 'PT_SLOT_TAKEN');

  const started = await call('adam', 'POST', '/pt-appointments', { purchasedPackageId: fx.adamPP, workScheduleId: fx.wsToday, timeSlotId: 1 });
  if (fx.hour >= 6) assert.equal(started.code, 'SLOT_ALREADY_STARTED');

  const outside = await call('adam', 'POST', '/pt-appointments', { purchasedPackageId: fx.adamPP, workScheduleId: fx.wsEvening, timeSlotId: 1 });
  assert.equal(outside.status, 422);
  assert.equal(outside.body.error.details[0].code, 'OUTSIDE_SHIFT');

  const otherPt = await call('adam', 'POST', '/pt-appointments', { purchasedPackageId: fx.adamPP, workScheduleId: 20, timeSlotId: 2 });
  assert.equal(otherPt.body.error.details[0].code, 'NOT_ASSIGNED_TRAINER');

  const expired = await call('adam', 'POST', '/pt-appointments', { purchasedPackageId: 1, workScheduleId: fx.wsEvening, timeSlotId: 15 });
  assert.equal(expired.code, 'PACKAGE_NOT_VALID');

  // Betty's 1-session package: the first booking uses it up, the second is refused.
  const first = await call('betty', 'POST', '/pt-appointments', { purchasedPackageId: fx.bettyPP, workScheduleId: fx.wsEvening, timeSlotId: 15 });
  assert.equal(first.status, 201);
  assert.equal(first.data.remainingSessions, 0);
  const second = await call('betty', 'POST', '/pt-appointments', { purchasedPackageId: fx.bettyPP, workScheduleId: fx.wsEvening, timeSlotId: 16 });
  assert.equal(second.code, 'NO_SESSIONS_LEFT');
  assert.equal(await remaining(fx.bettyPP), 0, 'RemainingSessions never below 0');
  fx.betty20 = first.data.appointmentId;
});

// ------------------------------------------------------------------ cancel, no-show, complete, rate

test('cancel before the start returns the session; cancel again is refused (PT-06)', async () => {
  const before = await remaining(fx.bettyPP);
  const r = await call('betty', 'POST', `/pt-appointments/${fx.betty20}/cancel`);
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'CANCELLED');
  assert.equal(r.data.cancelledBy, 'MEMBER');
  assert.ok(r.data.cancelledAt);
  assert.equal(await remaining(fx.bettyPP), before + 1);
  assert.equal((await call('betty', 'POST', `/pt-appointments/${fx.betty20}/cancel`)).code, 'APPOINTMENT_STATE_INVALID');
  assert.equal(await remaining(fx.bettyPP), 1, 'RemainingSessions never above TotalSessions');
  assert.equal((await call('mia', 'POST', `/pt-appointments/${fx.betty20}/cancel`)).status, 404);
});

test('after the start: member cannot cancel, receptionist records a no-show, PT completes once (PT-06, PT-07, PT-09)', async (t) => {
  const free = await endedFreeSlots();
  if (free.length < 2) {
    t.skip("needs two ended, free slots in James's shifts today (run after 08:00; at most ~5 runs a day)");
    return;
  }
  // Book two sessions in today's morning slots as if it were yesterday (the procedure accepts @Now for tests).
  const book = async ({ WorkScheduleID: ws, TimeSlotID: slot }) =>
    (
      await sqlOne(
        `DECLARE @id INT, @now DATETIME = DATEADD(DAY, -1, GETDATE());
         EXEC dbo.sp_BookPTAppointment @MemberID = 1, @PurchasedPackageID = @pp, @WorkScheduleID = @ws, @TimeSlotID = @slot,
              @Now = @now, @AppointmentID = @id OUTPUT;
         SELECT @id AS Id`,
        { pp: fx.adamPP, ws, slot },
      )
    ).Id;
  const a1 = await book(free[0]);
  const a2 = await book(free[1]);

  assert.equal((await call('adam', 'POST', `/pt-appointments/${a1}/cancel`)).code, 'CANCEL_WINDOW_PASSED');
  assert.equal((await call('recBranch1', 'POST', `/pt-appointments/${a1}/no-show`, { absentParty: 'MEMBER' })).code, 'BRANCH_SCOPE_VIOLATION');

  const before = await remaining(fx.adamPP);
  const ns = await call('recBranch2', 'POST', `/pt-appointments/${a1}/no-show`, { absentParty: 'MEMBER' });
  assert.equal(ns.status, 200);
  assert.equal(ns.data.cancelledBy, 'RECEPTIONIST');
  assert.equal(await remaining(fx.adamPP), before + 1);

  assert.equal((await call('olivia', 'POST', `/pt-appointments/${a2}/complete`)).status, 404, 'only the PT of the session');
  const done = await call('james', 'POST', `/pt-appointments/${a2}/complete`);
  assert.equal(done.status, 200);
  assert.equal(done.data.status, 'COMPLETED');
  assert.equal(done.data.commissionAmount, 200000);
  assert.equal((await call('james', 'POST', `/pt-appointments/${a2}/complete`)).code, 'APPOINTMENT_STATE_INVALID');

  assert.equal((await call('adam', 'POST', `/pt-appointments/${fx.adam19}/rating`, { rating: 5 })).code, 'NOT_COMPLETED');
  assert.equal((await call('adam', 'POST', `/pt-appointments/${a2}/rating`, { rating: 6 })).status, 422);
  const rated = await call('adam', 'POST', `/pt-appointments/${a2}/rating`, { rating: 4 });
  assert.equal(rated.status, 201);
  assert.equal((await call('adam', 'POST', `/pt-appointments/${a2}/rating`, { rating: 5 })).code, 'ALREADY_RATED');

  const ratings = await call('james', 'GET', '/pt-ratings');
  assert.ok(ratings.data.some((x) => x.appointmentId === a2 && x.rating === 4));

  const month = fx.today.slice(0, 7);
  const commission = await booking.getCommission({ month, trainerId: 3 });
  const line = commission.lines.find((l) => l.appointmentId === a2);
  assert.equal(line.commissionAmount, 200000);
  assert.equal(line.branch.branchId, 2);
  assert.ok(commission.totalsByBranch.some((x) => x.branch.branchId === 2 && x.total >= 200000));
});

test('completion before the end is refused (PT-07)', async () => {
  assert.equal((await call('james', 'POST', `/pt-appointments/${fx.adam19}/complete`)).code, 'SESSION_NOT_ENDED');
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
  assert.ok(rec.data.length >= 2 && rec.data.every((a) => a.branch.branchId === 2 && a.status === 'BOOKED'));
  assert.equal((await call('recBranch2', 'GET', '/pt-appointments?branchId=1')).code, 'BRANCH_SCOPE_VIOLATION');
  assert.equal((await call('recBranch1', 'GET', `/pt-appointments/${fx.adam19}`)).status, 404);

  const trainers = await call('recBranch2', 'GET', '/pt-trainers');
  assert.deepEqual(trainers.data.map((x) => x.trainerId), [3]);
});

// ------------------------------------------------------------------ PT reassignment (UC 2.10, PT-10)

test('PT reassignment cancels the Booked appointments with the old PT and returns the sessions in one transaction', async () => {
  assert.equal((await call('bmBranch2', 'POST', `/purchased-packages/${fx.adamPP}/reassign-trainer`, { trainerId: 4 })).code, 'TRAINER_NOT_ELIGIBLE');
  assert.equal((await call('admin', 'POST', `/purchased-packages/${fx.adamPP}/reassign-trainer`, { trainerId: 2 })).code, 'TRAINER_NOT_ELIGIBLE');
  assert.equal((await call('admin', 'POST', '/purchased-packages/4/reassign-trainer', { trainerId: 4 })).code, 'PACKAGE_NOT_USABLE');

  const booked = (await call('adam', 'GET', `/pt-appointments?purchasedPackageId=${fx.adamPP}&status=BOOKED&pageSize=100`)).data;
  const preview = await call('admin', 'POST', `/purchased-packages/${fx.adamPP}/reassignment-preview`, { trainerId: 4 });
  assert.equal(preview.data.sessionsToReturn, booked.length);

  const before = await remaining(fx.adamPP);
  const r = await call('admin', 'POST', `/purchased-packages/${fx.adamPP}/reassign-trainer`, { trainerId: 4 });
  assert.equal(r.status, 200);
  assert.equal(r.data.cancelledAppointments, booked.length);
  assert.equal(r.data.purchasedPackage.trainer.trainerId, 4);
  assert.equal(r.data.purchasedPackage.remainingSessions, before + booked.length);

  const after = await call('adam', 'GET', `/pt-appointments/${fx.adam19}`);
  assert.equal(after.data.status, 'CANCELLED');
  assert.equal(after.data.cancelledBy, 'SYSTEM');
  // Completed appointments keep their PT.
  const completed = (await call('adam', 'GET', `/pt-appointments?purchasedPackageId=${fx.adamPP}&status=COMPLETED`)).data;
  assert.ok(completed.every((a) => a.trainer.trainerId === 3));
});
