'use strict';
/**
 * S4-02 API tests: group class categories, classes, sessions and registrations against a real FITLifeDB
 * (UC 2.10, 2.42 to 2.46; GRP-01 to GRP-11; API Contract v1.2, Table 25).
 *
 * Needs the database built and seeded by src/database/run-all.ps1 and a working .env. Run:  npm test
 * The tests create their own data (a second instructor, GroupClass packages, sessions on free dates), so they
 * can be run again on the same database; every run adds a few rows.
 *
 * Seed facts used: Instructor Sophia Ramirez (EmployeeID 11, account 15, branch 1), Branch Managers Michael
 * Turner (1, branch 1) and Hannah Reed (9, branch 2), Receptionists Emily Carter (2, branch 1) and Grace
 * Mitchell (7, branch 2), PT James Parker (3), Admin William Hayes (6), members Adam (1), Peter (3), Mia (4).
 * Package 3 is "Group Class 6 Months"; Mia's PP7 is a PT package. Class 2 (Evening Vinyasa Flow) has sessions.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-with-at-least-32-characters';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'silent';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { query } = require('../src/db/unitOfWork');
const { closePool } = require('../src/db/pool');
const tokenService = require('../src/modules/identity/tokenService');

let server;
let base;
const tokens = {};

const people = {
  admin: { accountId: 6, role: 'ADMIN', personId: 6, branchId: null },
  bm1: { accountId: 1, role: 'BRANCH_MANAGER', personId: 1, branchId: 1 },
  bm2: { accountId: 9, role: 'BRANCH_MANAGER', personId: 9, branchId: 2 },
  rec1: { accountId: 2, role: 'RECEPTIONIST', personId: 2, branchId: 1 },
  rec2: { accountId: 7, role: 'RECEPTIONIST', personId: 7, branchId: 2 },
  james: { accountId: 3, role: 'PT', personId: 3, branchId: 1 },
  sophia: { accountId: 15, role: 'INSTRUCTOR', personId: 11, branchId: 1 },
  adam: { accountId: 11, role: 'MEMBER', personId: 1, branchId: null },
  peter: { accountId: 13, role: 'MEMBER', personId: 3, branchId: null },
  mia: { accountId: 14, role: 'MEMBER', personId: 4, branchId: null },
};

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
const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

const SLOT = 2; // 07:00 - 08:00, a morning slot the PT booking tests do not use
const usedDates = new Set();

/** A future date on which both instructors and the test members are free at SLOT. */
async function freeDate() {
  for (let i = 5; i < 160; i += 1) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const day = iso(d);
    if (usedDates.has(day)) continue;
    const busy = await sqlOne(
      `SELECT (SELECT COUNT(*) FROM dbo.GROUP_SESSION WHERE SessionDate = @d AND TimeSlotID = @s AND Status <> 'Cancelled'
                 AND EmployeeID IN (11, @e))
            + (SELECT COUNT(*) FROM dbo.vw_Member_PTSlot WITH (NOEXPAND) WHERE WorkDate = @d AND TimeSlotID = @s
                 AND MemberID IN (1, 3, 4))
            + (SELECT COUNT(*) FROM dbo.vw_Member_GroupSlot WITH (NOEXPAND) WHERE SessionDate = @d AND TimeSlotID = @s
                 AND MemberID IN (1, 3, 4)) AS N`,
      { d: day, s: SLOT, e: fx.instructor2 },
    );
    if (busy.N === 0) {
      usedDates.add(day);
      return day;
    }
  }
  throw new Error('no free date');
}

/** Buys a package at the counter of branch 2 (Grace) through the invoice procedure. */
async function buyPackage(memberId, packageId) {
  const r = await sqlOne(
    `DECLARE @inv INT;
     EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 7, @MemberID = @m, @PaymentMethod = 'Cash',
          @Packages = @p, @InvoiceID = @inv OUTPUT;
     SELECT pp.PurchasedPackageID FROM dbo.PURCHASED_PACKAGE pp WHERE pp.InvoiceID = @inv`,
    { m: memberId, p: JSON.stringify([{ packageId }]) },
  );
  return r.PurchasedPackageID;
}

/** A second working Instructor of branch 1, created once and reused by later runs. */
async function ensureSecondInstructor() {
  const email = 'instructor.test@fitlife.test';
  let row = await sqlOne('SELECT e.EmployeeID, a.AccountID FROM dbo.ACCOUNT a JOIN dbo.EMPLOYEE e ON e.AccountID = a.AccountID WHERE a.Email = @email', { email });
  if (!row) {
    row = await sqlOne(
      `DECLARE @acc INT, @emp INT;
       INSERT INTO dbo.ACCOUNT (Email, PasswordHash, Role, Status)
       SELECT @email, PasswordHash, 'Instructor', 'Active' FROM dbo.ACCOUNT WHERE AccountID = 15;
       SET @acc = CAST(SCOPE_IDENTITY() AS INT);
       INSERT INTO dbo.EMPLOYEE (FullName, PhoneNumber, Role, BaseSalary, SessionCommission, HireDate, Status, AccountID)
       VALUES (N'Test Instructor', '0999000111', 'Instructor', 7000000, NULL, '2025-01-01', 'Working', @acc);
       SET @emp = CAST(SCOPE_IDENTITY() AS INT);
       INSERT INTO dbo.BRANCH_ASSIGNMENT (EmployeeID, BranchID, StartDate) VALUES (@emp, 1, '2025-01-01');
       SELECT @emp AS EmployeeID, @acc AS AccountID;`,
      { email },
    );
  }
  return row;
}

/** Creates a session through the API as the Branch Manager of branch 1. */
async function createSession(fields) {
  const r = await call('bm1', 'POST', '/group-sessions', {
    groupClassId: 1,
    timeSlotId: SLOT,
    instructorId: 11,
    capacity: 10,
    ...fields,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.data;
}

const fx = {};

before(async () => {
  const second = await ensureSecondInstructor();
  fx.instructor2 = second.EmployeeID;
  people.instructor2 = { accountId: second.AccountID, role: 'INSTRUCTOR', personId: second.EmployeeID, branchId: 1 };

  for (const [key, p] of Object.entries(people)) {
    const r = await sqlOne('SELECT PasswordHash FROM dbo.ACCOUNT WHERE AccountID = @id', { id: p.accountId });
    tokens[key] = tokenService.signAccessToken({ ...p, passwordHash: r.PasswordHash }).accessToken;
  }
  await new Promise((done) => {
    server = app.listen(0, done);
  });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;

  // Fresh GroupClass packages (valid 180 days from today) for Mia and Peter.
  fx.miaPP = await buyPackage(4, 3);
  fx.peterPP = await buyPackage(3, 3);
});

after(async () => {
  await new Promise((done) => server.close(done));
  await closePool();
});

// ------------------------------------------------------------------ roles

test('group class endpoints need a token and the right role', async () => {
  assert.equal((await call(null, 'GET', '/group-sessions')).status, 401);
  assert.equal((await call('mia', 'POST', '/group-class-categories', { categoryName: 'x' })).code, 'FORBIDDEN');
  assert.equal((await call('james', 'GET', '/group-sessions')).status, 403, 'a PT has no access to group sessions');
  assert.equal((await call('sophia', 'POST', '/group-sessions/2/registrations', { purchasedPackageId: 5 })).status, 403);
  assert.equal((await call('rec1', 'POST', '/group-sessions/2/complete')).status, 403, 'a Receptionist only reads');
});

// ------------------------------------------------------------------ UC 2.46 categories and classes

test('Admin manages categories and classes; names are unique and used ones are not deleted (GRP-01, GRP-02)', async () => {
  const name = `Pilates ${unique()}`;
  const created = await call('admin', 'POST', '/group-class-categories', { categoryName: name });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const categoryId = created.data.groupClassCategoryId;

  assert.equal((await call('admin', 'POST', '/group-class-categories', { categoryName: name })).code, 'DUPLICATE_VALUE');
  assert.equal((await call('admin', 'PATCH', `/group-class-categories/${categoryId}`, { categoryName: 'Yoga' })).code, 'DUPLICATE_VALUE');

  const renamed = await call('admin', 'PATCH', `/group-class-categories/${categoryId}`, { categoryName: `${name} 2` });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.categoryName, `${name} 2`);

  const cls = await call('admin', 'POST', '/group-classes', { className: `Mat ${unique()}`, groupClassCategoryId: categoryId });
  assert.equal(cls.status, 201, JSON.stringify(cls.body));
  assert.equal(cls.data.category.groupClassCategoryId, categoryId);
  assert.equal((await call('admin', 'POST', '/group-classes', { className: 'Zumba Party', groupClassCategoryId: categoryId })).code, 'DUPLICATE_VALUE');
  assert.equal((await call('admin', 'POST', '/group-classes', { className: `X ${unique()}`, groupClassCategoryId: 999999 })).status, 422);

  const moved = await call('admin', 'PATCH', `/group-classes/${cls.data.groupClassId}`, { className: `Reformer ${unique()}` });
  assert.equal(moved.status, 200);

  const list = await call('mia', 'GET', '/group-class-categories');
  assert.equal(list.status, 200);
  const mine = list.data.find((c) => c.groupClassCategoryId === categoryId);
  assert.equal(mine.classes.length, 1);
  assert.ok(list.data.find((c) => c.categoryName === 'Yoga').classes.length >= 2);

  assert.equal((await call('admin', 'DELETE', `/group-class-categories/${categoryId}`)).code, 'IN_USE', 'it still has a class');
  assert.equal((await call('admin', 'DELETE', '/group-classes/2')).code, 'IN_USE', 'class 2 has sessions');
  assert.equal((await call('admin', 'DELETE', `/group-classes/${cls.data.groupClassId}`)).status, 204);
  assert.equal((await call('admin', 'DELETE', `/group-class-categories/${categoryId}`)).status, 204);
  assert.equal((await call('admin', 'DELETE', `/group-class-categories/${categoryId}`)).status, 404);
});

// ------------------------------------------------------------------ UC 2.10 sessions of a branch

test('a Branch Manager creates sessions of the branch with a working Instructor (GRP-03 to GRP-05)', async () => {
  const day = await freeDate();
  const session = await createSession({ sessionDate: day, capacity: 12 });
  assert.equal(session.status, 'SCHEDULED');
  assert.equal(session.branch.branchId, 1);
  assert.equal(session.freePlaces, 12);
  assert.equal(session.instructor.instructorId, 11);

  const body = { groupClassId: 1, sessionDate: day, timeSlotId: SLOT, instructorId: 11, capacity: 10 };
  assert.equal((await call('bm1', 'POST', '/group-sessions', body)).code, 'INSTRUCTOR_SLOT_TAKEN');
  assert.equal((await call('bm2', 'POST', '/group-sessions', { ...body, timeSlotId: 3 })).code, 'INSTRUCTOR_NOT_ELIGIBLE', 'Sophia is not of branch 2');
  assert.equal((await call('bm1', 'POST', '/group-sessions', { ...body, instructorId: 3, timeSlotId: 3 })).code, 'INSTRUCTOR_NOT_ELIGIBLE', 'a PT is not an Instructor');
  assert.equal((await call('bm1', 'POST', '/group-sessions', { ...body, timeSlotId: 3, capacity: 301 })).status, 422, 'above MaxCapacity 300');
  assert.equal((await call('bm1', 'POST', '/group-sessions', { ...body, sessionDate: '2026-01-05', timeSlotId: 3 })).code, 'SLOT_ALREADY_STARTED');
});

// ------------------------------------------------------------------ UC 2.42, 2.43 registration

test('a member registers with a valid GroupClass package, once, and can cancel and register again (GRP-08, GRP-11)', async () => {
  const day = await freeDate();
  const session = await createSession({ sessionDate: day, capacity: 5 });
  const path = `/group-sessions/${session.groupSessionId}`;

  const reg = await call('mia', 'POST', `${path}/registrations`, { purchasedPackageId: fx.miaPP });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  assert.deepEqual(reg.data, { groupSessionId: session.groupSessionId, purchasedPackageId: fx.miaPP, status: 'REGISTERED', freePlaces: 4 });

  assert.equal((await call('mia', 'POST', `${path}/registrations`, { purchasedPackageId: fx.miaPP })).code, 'ALREADY_REGISTERED');
  assert.equal((await call('peter', 'POST', `${path}/registrations`, { purchasedPackageId: fx.miaPP })).status, 404, 'not his package');
  assert.equal((await call('adam', 'POST', `${path}/registrations`, { purchasedPackageId: 1 })).code, 'PACKAGE_NOT_VALID', 'a PT package');

  const seen = await call('mia', 'GET', path);
  assert.equal(seen.data.myRegistrationStatus, 'REGISTERED');
  assert.equal(seen.data.registrations, undefined, 'members do not see the other members');

  const cancelled = await call('mia', 'POST', `${path}/cancel-registration`, { purchasedPackageId: fx.miaPP });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.status, 'CANCELLED');
  assert.equal(cancelled.data.freePlaces, 5);
  assert.equal((await call('mia', 'POST', `${path}/cancel-registration`, { purchasedPackageId: fx.miaPP })).code, 'NOT_REGISTERED');

  const staffView = await call('rec1', 'GET', path);
  assert.equal(staffView.status, 200);
  assert.deepEqual(staffView.data.registrations, [], 'a Scheduled session lists only the Registered members (UC 2.45)');

  const again = await call('mia', 'POST', `${path}/registrations`, { purchasedPackageId: fx.miaPP });
  assert.equal(again.status, 201);
  const rows = await sqlOne('SELECT COUNT(*) AS N FROM dbo.GROUP_PARTICIPATION WHERE GroupSessionID = @id', { id: session.groupSessionId });
  assert.equal(rows.N, 1, 'registering again reuses the same row (GRP-11)');
});

test('no two activities at the same time: another group session in the same slot is refused (GRP-10)', async () => {
  const day = await freeDate();
  const first = await createSession({ sessionDate: day });
  const second = await createSession({ sessionDate: day, instructorId: fx.instructor2, groupClassId: 3 });

  assert.equal((await call('peter', 'POST', `/group-sessions/${first.groupSessionId}/registrations`, { purchasedPackageId: fx.peterPP })).status, 201);
  const overlap = await call('peter', 'POST', `/group-sessions/${second.groupSessionId}/registrations`, { purchasedPackageId: fx.peterPP });
  assert.equal(overlap.code, 'MEMBER_SLOT_OVERLAP');
  // UC 2.42 AF3 (B007): the answer names the session the member already has in the slot.
  const conflict = overlap.body.error.details[0].conflict;
  assert.equal(conflict.type, 'GROUP_SESSION');
  assert.equal(conflict.groupSessionId, first.groupSessionId);
  assert.equal(conflict.timeSlot.timeSlotId, SLOT);
  assert.ok(overlap.body.error.message.includes(conflict.className), overlap.body.error.message);
});

test('two members registering for the last place at the same moment: exactly one wins (GRP-09)', async () => {
  const day = await freeDate();
  const session = await createSession({ sessionDate: day, capacity: 1 });
  const path = `/group-sessions/${session.groupSessionId}/registrations`;

  const results = await Promise.all([
    call('mia', 'POST', path, { purchasedPackageId: fx.miaPP }),
    call('peter', 'POST', path, { purchasedPackageId: fx.peterPP }),
  ]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409], JSON.stringify(results.map((r) => r.body)));
  assert.equal(results.find((r) => r.status === 409).code, 'SESSION_FULL');

  const count = await sqlOne(
    "SELECT COUNT(*) AS N FROM dbo.GROUP_PARTICIPATION WHERE GroupSessionID = @id AND Status = 'Registered'",
    { id: session.groupSessionId },
  );
  assert.equal(count.N, 1, 'never more Registered places than the capacity');
});

// ------------------------------------------------------------------ UC 2.45 timetable and scopes

test('the timetable follows the scope of the caller', async () => {
  const day = await freeDate();
  const session = await createSession({ sessionDate: day });
  await call('mia', 'POST', `/group-sessions/${session.groupSessionId}/registrations`, { purchasedPackageId: fx.miaPP });

  const mine = await call('mia', 'GET', `/group-sessions?mine=true&from=${day}&to=${day}`);
  assert.equal(mine.status, 200);
  assert.ok(mine.data.some((s) => s.groupSessionId === session.groupSessionId && s.myRegistrationStatus === 'REGISTERED'));
  assert.ok(mine.body.meta.totalItems >= 1);

  const sophia = await call('sophia', 'GET', '/group-sessions?pageSize=100');
  assert.ok(sophia.data.every((s) => s.instructor.instructorId === 11));
  assert.equal(sophia.data[0].myRegistrationStatus, undefined);
  assert.equal((await call('instructor2', 'GET', `/group-sessions/${session.groupSessionId}`)).status, 404, 'not her session');

  const staff = await call('rec1', 'GET', `/group-sessions/${session.groupSessionId}`);
  assert.equal(staff.status, 200);
  assert.equal(staff.data.registrations[0].member.memberId, 4);
  assert.equal((await call('rec2', 'GET', `/group-sessions/${session.groupSessionId}`)).code, 'BRANCH_SCOPE_VIOLATION');
  assert.equal((await call('bm2', 'GET', '/group-sessions?branchId=1')).code, 'BRANCH_SCOPE_VIOLATION');
  const bm2 = await call('bm2', 'GET', '/group-sessions');
  assert.ok(bm2.data.every((s) => s.branch.branchId === 2));
});

// ------------------------------------------------------------------ reassign, cancel, complete

test('a session is given to another instructor with its registrations, then cancelled with them (GRP-06)', async () => {
  const day = await freeDate();
  const session = await createSession({ sessionDate: day });
  const path = `/group-sessions/${session.groupSessionId}`;
  await call('mia', 'POST', `${path}/registrations`, { purchasedPackageId: fx.miaPP });

  assert.equal((await call('bm2', 'POST', `${path}/reassign`, { instructorId: fx.instructor2 })).code, 'BRANCH_SCOPE_VIOLATION');
  const moved = await call('bm1', 'POST', `${path}/reassign`, { instructorId: fx.instructor2 });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.data.instructor.instructorId, fx.instructor2);
  assert.equal(moved.data.registeredCount, 1, 'the registrations are kept');

  const cancelled = await call('bm1', 'POST', `${path}/cancel`);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.status, 'CANCELLED');
  assert.equal(cancelled.data.cancelledRegistrations, 1);
  assert.equal(cancelled.data.freePlaces, cancelled.data.capacity);

  assert.equal((await call('bm1', 'POST', `${path}/cancel`)).code, 'SESSION_STATE_INVALID');
  assert.equal((await call('bm1', 'POST', `${path}/reassign`, { instructorId: 11 })).code, 'SESSION_STATE_INVALID');
  assert.equal((await call('peter', 'POST', `${path}/registrations`, { purchasedPackageId: fx.peterPP })).code, 'SESSION_STATE_INVALID');
});

test('the instructor completes a session only after it ends, once (GRP-07)', async () => {
  const future = await createSession({ sessionDate: await freeDate() });
  assert.equal((await call('sophia', 'POST', `/group-sessions/${future.groupSessionId}/complete`)).code, 'SESSION_NOT_ENDED');

  // A session of yesterday at a free slot, written directly (the API refuses a slot that has started).
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const past = await sqlOne(
    `DECLARE @slot INT = (SELECT TOP (1) t.TimeSlotID FROM dbo.TIME_SLOT t
                           WHERE NOT EXISTS (SELECT 1 FROM dbo.GROUP_SESSION g WHERE g.EmployeeID = 11 AND g.SessionDate = @d
                                               AND g.TimeSlotID = t.TimeSlotID AND g.Status <> 'Cancelled')
                           ORDER BY t.StartTime);
     INSERT INTO dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity) VALUES (@d, 1, 11, @slot, 10);
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS Id;`,
    { d: iso(yesterday) },
  );
  const path = `/group-sessions/${past.Id}`;
  assert.equal((await call('mia', 'POST', `${path}/registrations`, { purchasedPackageId: fx.miaPP })).code, 'SLOT_ALREADY_STARTED');
  assert.equal((await call('instructor2', 'POST', `${path}/complete`)).status, 404, 'not her session');
  assert.equal((await call('bm2', 'POST', `${path}/complete`)).code, 'BRANCH_SCOPE_VIOLATION');

  const done = await call('sophia', 'POST', `${path}/complete`);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.data.status, 'COMPLETED');
  assert.equal((await call('sophia', 'POST', `${path}/complete`)).code, 'SESSION_STATE_INVALID');
});
