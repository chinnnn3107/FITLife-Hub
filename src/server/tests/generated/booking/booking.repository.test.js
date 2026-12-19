'use strict';
// Unit tests of modules/booking/booking.repository.js (S5-18, SCRUM-149).
// query() of db/unitOfWork is replaced BEFORE the repository loads (it destructures query), so no SQL Server
// is used. The tests check the parameters sent and the mapping of the rows, not the whole SQL text.
const { assert } = require('../../helpers');
const { describe, it, beforeEach } = require('node:test');
const unitOfWork = require('../../../src/db/unitOfWork');

let calls;
let results;
unitOfWork.query = async (executor, text, params) => {
  calls.push({ executor, text, params: params || {} });
  return results.shift() || { recordset: [], rowsAffected: [0] };
};
const repo = require('../../../src/modules/booking/booking.repository');

const TX = { fake: 'tx' };
const value = (call, name) => call.params[name][1];

beforeEach(() => {
  calls = [];
  results = [];
});

// One row of vw_PTAppointment_Detail as SQL Server returns it.
const appointmentRow = (changes = {}) => ({
  AppointmentID: 10, PurchasedPackageID: 17, MemberID: 1, MemberName: 'Hưng', TrainerID: 4, TrainerName: 'Hà',
  WorkScheduleID: 84, WorkDate: new Date(2026, 11, 21), TimeSlotID: 3, StartTime: '08:00:00', EndTime: '09:00:00',
  StartsAt: new Date(2026, 11, 21, 8, 0, 0), EndsAt: new Date(2026, 11, 21, 9, 0, 0), BranchID: 1, BranchName: 'Thảo Điền',
  Status: 'Booked', Rating: null, CancelledBy: null, CancelledAt: null, CommissionAmount: null, Note: null,
  RemainingSessions: 8, HasStarted: false, HasEnded: false, TotalItems: 3,
  ...changes,
});

describe('appointments', () => {
  it('listAppointments: maps the filters to parameters and the rows to API objects', async () => {
    results.push({ recordset: [appointmentRow({ Status: 'Completed', CommissionAmount: '150000.00', CancelledBy: 'Member' })] });
    const page = await repo.listAppointments(null, {
      memberId: 1, trainerId: 4, branchId: 1, purchasedPackageId: 17, status: 'COMPLETED', from: '2026-12-01', to: '2026-12-31',
    }, { offset: 20, limit: 10 });
    const call = calls[0];
    assert.equal(call.executor, null);
    assert.equal(value(call, 'memberId'), 1);
    assert.equal(value(call, 'pp'), 17);
    assert.equal(value(call, 'status'), 'Completed');
    assert.equal(value(call, 'from'), '2026-12-01');
    assert.equal(value(call, 'offset'), 20);
    assert.equal(value(call, 'limit'), 10);
    assert.match(call.text, /ORDER BY d\.StartsAt, d\.AppointmentID/);
    assert.equal(page.totalItems, 3);
    const a = page.items[0];
    assert.equal(a.status, 'COMPLETED');
    assert.equal(a.date, '2026-12-21');
    assert.deepEqual(a.timeSlot, { timeSlotId: 3, startTime: '08:00', endTime: '09:00' });
    assert.equal(a.startsAt.slice(0, 16), '2026-12-21T08:00');
    assert.equal(a.commissionAmount, 150000);
    assert.equal(a.cancelledBy, 'MEMBER');
    assert.equal(a.remainingSessions, 8);
    assert.deepEqual(a.trainer, { trainerId: 4, fullName: 'Hà' });
  });

  it('listAppointments: missing filters are NULL, -date sorts newest first, an empty page has 0 items', async () => {
    const page = await repo.listAppointments(TX, { sort: '-date' }, { offset: 0, limit: 20 });
    const call = calls[0];
    assert.equal(value(call, 'memberId'), null);
    assert.equal(value(call, 'status'), null);
    assert.equal(value(call, 'from'), null);
    assert.match(call.text, /d\.StartsAt DESC/);
    assert.deepEqual(page, { items: [], totalItems: 0 });
  });

  it('findAppointment: with lock, takes an UPDLOCK first; without, reads only; null when missing', async () => {
    results.push({ recordset: [] }, { recordset: [appointmentRow()] });
    const a = await repo.findAppointment(TX, 10, true);
    assert.equal(calls.length, 2);
    assert.match(calls[0].text, /UPDLOCK/);
    assert.equal(calls[0].executor, TX);
    assert.equal(a.appointmentId, 10);
    assert.equal(a.commissionAmount, null);
    calls = [];
    assert.equal(await repo.findAppointment(null, 99, false), null);
    assert.equal(calls.length, 1);
    assert.equal(value(calls[0], 'id'), 99);
  });

  it('findScheduleSlot: sends the schedule and slot ids and returns the row or null', async () => {
    results.push({ recordset: [{ WorkScheduleID: 84, InsideShift: true }] });
    assert.deepEqual(await repo.findScheduleSlot(TX, 84, 3), { WorkScheduleID: 84, InsideShift: true });
    assert.equal(value(calls[0], 'ws'), 84);
    assert.equal(value(calls[0], 'slot'), 3);
    assert.equal(await repo.findScheduleSlot(TX, 84, 3), null);
  });

  it('isSlotTaken and memberHasOverlap: true only when the count is above 0', async () => {
    results.push({ recordset: [{ N: 1 }] }, { recordset: [{ N: 0 }] }, { recordset: [{ N: 2 }] }, { recordset: [{ N: 0 }] });
    assert.equal(await repo.isSlotTaken(TX, 84, 3), true);
    assert.equal(await repo.isSlotTaken(TX, 84, 3), false);
    assert.match(calls[0].text, /HOLDLOCK/);
    assert.equal(await repo.memberHasOverlap(TX, 1, '2026-12-21', 3), true);
    assert.equal(await repo.memberHasOverlap(TX, 1, '2026-12-21', 3), false);
    assert.equal(value(calls[2], 'memberId'), 1);
    assert.equal(value(calls[2], 'workDate'), '2026-12-21');
  });

  it('packageActivity: returns the counts, and 0 when SQL returns NULL for an empty week', async () => {
    results.push({ recordset: [{ WeekCount: 2, DayCount: 1 }] }, { recordset: [{ WeekCount: 0, DayCount: null }] });
    assert.deepEqual(await repo.packageActivity(TX, 17, '2026-12-21'), { weekCount: 2, dayCount: 1 });
    assert.deepEqual(await repo.packageActivity(null, 17, '2026-12-21'), { weekCount: 0, dayCount: 0 });
    assert.equal(value(calls[0], 'pp'), 17);
    assert.equal(value(calls[0], 'd'), '2026-12-21');
  });

  it('PKG-05: insertAppointment inserts a Booked row and returns the new id (the trigger takes the session)', async () => {
    results.push({ recordset: [{ AppointmentID: 55 }] });
    assert.equal(await repo.insertAppointment(TX, { purchasedPackageId: 17, workScheduleId: 84, timeSlotId: 3 }), 55);
    assert.match(calls[0].text, /'Booked'/);
    assert.deepEqual([value(calls[0], 'pp'), value(calls[0], 'ws'), value(calls[0], 'slot')], [17, 84, 3]);
  });

  it('PT-06: cancelAppointment stores who cancelled in the database form and returns the rows changed', async () => {
    results.push({ rowsAffected: [1] }, { rowsAffected: [0] });
    assert.equal(await repo.cancelAppointment(TX, 10, 'RECEPTIONIST'), 1);
    assert.equal(value(calls[0], 'by'), 'Receptionist');
    assert.match(calls[0].text, /Status = 'Booked'/);
    assert.equal(await repo.cancelAppointment(TX, 10, 'MEMBER'), 0);
    assert.equal(value(calls[1], 'by'), 'Member');
  });

  it('PT-06: markNoShow changes only a Booked appointment', async () => {
    results.push({ rowsAffected: [1] });
    assert.equal(await repo.markNoShow(TX, 10), 1);
    assert.match(calls[0].text, /'NoShow'/);
    assert.equal(value(calls[0], 'id'), 10);
  });

  it('PT-07: completeAppointment sends the trainer and the note; an empty note is NULL', async () => {
    results.push({ rowsAffected: [1] }, { rowsAffected: [1] });
    await repo.completeAppointment(TX, 10, 4, 'Good form');
    assert.deepEqual([value(calls[0], 'id'), value(calls[0], 'trainerId'), value(calls[0], 'note')], [10, 4, 'Good form']);
    assert.match(calls[0].text, /SessionCommission IS NOT NULL/);
    await repo.completeAppointment(TX, 10, 4, '');
    assert.equal(value(calls[1], 'note'), null);
  });

  it('PT-09: rateAppointment rates only a completed, unrated appointment', async () => {
    results.push({ rowsAffected: [0] });
    assert.equal(await repo.rateAppointment(TX, 10, 5), 0);
    assert.equal(value(calls[0], 'rating'), 5);
    assert.match(calls[0].text, /Rating IS NULL/);
  });

  it('PT-10: findSessionNotes maps the completed sessions', async () => {
    results.push({ recordset: [{ AppointmentID: 3, WorkDate: new Date(2026, 11, 2), TrainerID: 4, TrainerName: 'Hà', Note: 'Squat' }] });
    assert.deepEqual(await repo.findSessionNotes(null, 17), [
      { appointmentId: 3, date: '2026-12-02', trainer: { trainerId: 4, fullName: 'Hà' }, note: 'Squat' },
    ]);
  });
});

describe('free slots, trainers, time slots', () => {
  it('PT-04: findFreeSlots sends the date and the optional filters and maps each slot', async () => {
    results.push({ recordset: [{ WorkScheduleID: 84, TrainerID: 4, TrainerName: 'Hà', BranchID: 1, BranchName: 'TĐ', TimeSlotID: 3, StartTime: '08:00:00', EndTime: '09:00:00' }] });
    const slots = await repo.findFreeSlots(null, { date: '2026-12-21', branchId: 1 });
    assert.equal(value(calls[0], 'workDate'), '2026-12-21');
    assert.equal(value(calls[0], 'branchId'), 1);
    assert.equal(value(calls[0], 'trainerId'), null);
    assert.deepEqual(slots, [{
      workScheduleId: 84, trainer: { trainerId: 4, fullName: 'Hà' }, branch: { branchId: 1, branchName: 'TĐ' },
      timeSlot: { timeSlotId: 3, startTime: '08:00', endTime: '09:00' },
    }]);
  });

  it('findTrainers: a trainer with no rating has averageRating null and ratingCount 0', async () => {
    results.push({ recordset: [
      { EmployeeID: 4, FullName: 'Hà', BranchID: 1, BranchName: 'TĐ', AverageRating: '4.50', RatingCount: 2 },
      { EmployeeID: 5, FullName: 'Nam', BranchID: 2, BranchName: 'Q7', AverageRating: null, RatingCount: null },
    ] });
    const trainers = await repo.findTrainers(null, undefined);
    assert.equal(value(calls[0], 'branchId'), null);
    assert.equal(trainers[0].averageRating, 4.5);
    assert.equal(trainers[0].ratingCount, 2);
    assert.equal(trainers[1].averageRating, null);
    assert.equal(trainers[1].ratingCount, 0);
  });

  it('findEmployee and findTimeSlot return the row or null', async () => {
    results.push({ recordset: [{ EmployeeID: 4, SessionCommission: 150000 }] }, { recordset: [] }, { recordset: [{ TimeSlotID: 3, HasStarted: true }] });
    assert.equal((await repo.findEmployee(TX, 4)).SessionCommission, 150000);
    assert.equal(await repo.findEmployee(TX, 99), null);
    assert.equal((await repo.findTimeSlot(TX, 3, '2026-12-21')).HasStarted, true);
    assert.equal(value(calls[2], 'd'), '2026-12-21');
  });

  it('listTimeSlots maps isUsed', async () => {
    results.push({ recordset: [{ TimeSlotID: 1, StartTime: '06:00:00', EndTime: '07:00:00', IsUsed: true }] });
    assert.deepEqual(await repo.listTimeSlots(null), [{ timeSlotId: 1, startTime: '06:00', endTime: '07:00', isUsed: true }]);
  });
});

describe('booking requests (REQ-01 to REQ-06)', () => {
  const requestRow = (changes = {}) => ({
    RequestID: 7, PurchasedPackageID: 17, RequestedDate: new Date(2026, 11, 21), TimeSlotID: 3, StartTime: '08:00:00',
    EndTime: '09:00:00', BranchID: 1, BranchName: 'TĐ', CreatedAt: new Date(2026, 11, 18, 10, 0, 0), Status: 'Pending',
    MemberID: 1, MemberName: 'Hưng', IsExpired: false, TotalItems: 1, ...changes,
  });

  it('findRequest maps a request; a request with no branch has branch null; missing is null', async () => {
    results.push({ recordset: [requestRow()] }, { recordset: [requestRow({ BranchID: null, Status: 'Closed' })] });
    const r = await repo.findRequest(TX, 7);
    assert.equal(r.status, 'PENDING');
    assert.equal(r.requestedDate, '2026-12-21');
    assert.deepEqual(r.branch, { branchId: 1, branchName: 'TĐ' });
    assert.deepEqual(r.member, { memberId: 1, fullName: 'Hưng' });
    const closed = await repo.findRequest(TX, 7);
    assert.equal(closed.branch, null);
    assert.equal(closed.status, 'CLOSED');
    assert.equal(await repo.findRequest(TX, 8), null);
  });

  it('listRequests: a single date sets both from and to; the status is sent in the database form', async () => {
    results.push({ recordset: [requestRow()] });
    const page = await repo.listRequests(null, { date: '2026-12-21', status: 'PENDING', branchId: 1 }, { offset: 0, limit: 20 });
    assert.equal(value(calls[0], 'from'), '2026-12-21');
    assert.equal(value(calls[0], 'to'), '2026-12-21');
    assert.equal(value(calls[0], 'status'), 'Pending');
    assert.equal(page.totalItems, 1);
    await repo.listRequests(null, { from: '2026-12-01', to: '2026-12-31' }, { offset: 0, limit: 20 });
    assert.equal(value(calls[1], 'from'), '2026-12-01');
    assert.equal(value(calls[1], 'to'), '2026-12-31');
    assert.equal(value(calls[1], 'status'), null);
  });

  it('insertRequest returns the new id; closeRequest and closeMatchingRequest close only Pending requests', async () => {
    results.push({ recordset: [{ RequestID: 7 }] }, { rowsAffected: [1] }, { recordset: [{ RequestID: 7 }] }, { recordset: [] });
    assert.equal(await repo.insertRequest(TX, { purchasedPackageId: 17, timeSlotId: 3, requestedDate: '2026-12-21' }), 7);
    assert.equal(value(calls[0], 'branchId'), null);
    assert.equal(await repo.closeRequest(TX, 7), 1);
    assert.match(calls[1].text, /Status = 'Pending'/);
    assert.equal(await repo.closeMatchingRequest(TX, 17, '2026-12-21', 3), 7);
    assert.match(calls[2].text, /OUTPUT inserted\.RequestID INTO/);
    assert.equal(await repo.closeMatchingRequest(TX, 17, '2026-12-21', 3), null);
  });

  it('REQ-04: hasPendingRequest is true when a Pending request exists', async () => {
    results.push({ recordset: [{ N: 1 }] }, { recordset: [{ N: 0 }] });
    assert.equal(await repo.hasPendingRequest(TX, 17, '2026-12-21', 3), true);
    assert.equal(await repo.hasPendingRequest(TX, 17, '2026-12-21', 3), false);
  });

  it('REQ-05: findRequestsToNotify sends the freed slot and maps the members to email', async () => {
    results.push({ recordset: [{ RequestID: 7, Email: 'm@example.com', FullName: 'Hưng', RequestedDate: new Date(2026, 11, 21), StartTime: '08:00:00', EndTime: '09:00:00' }] });
    const rows = await repo.findRequestsToNotify(null, { date: '2026-12-21', timeSlotId: 3, branchId: 1 });
    assert.deepEqual([value(calls[0], 'd'), value(calls[0], 'slot'), value(calls[0], 'branchId')], ['2026-12-21', 3, 1]);
    assert.deepEqual(rows, [{ requestId: 7, email: 'm@example.com', fullName: 'Hưng', date: '2026-12-21', startTime: '08:00', endTime: '09:00' }]);
  });
});

describe('ratings and commission (PT-07 to PT-09)', () => {
  it('listRatings maps each rating with the average of the trainer', async () => {
    results.push({ recordset: [{
      AppointmentID: 3, WorkDate: new Date(2026, 11, 2), TimeSlotID: 3, StartTime: '08:00:00', EndTime: '09:00:00',
      TrainerID: 4, TrainerName: 'Hà', MemberID: 1, MemberName: 'Hưng', BranchID: 1, BranchName: 'TĐ', Rating: 5,
      AverageRating: '4.67', TotalItems: 3,
    }] });
    const page = await repo.listRatings(null, { trainerId: 4 }, { offset: 0, limit: 20 });
    assert.equal(value(calls[0], 'trainerId'), 4);
    assert.equal(page.totalItems, 3);
    assert.equal(page.items[0].rating, 5);
    assert.equal(page.items[0].averageRating, 4.67);
    assert.equal(page.items[0].date, '2026-12-02');
  });

  it('PT-08: findCommissionLines sends year and month and turns the amount into a number', async () => {
    results.push({ recordset: [{ AppointmentID: 3, WorkDate: new Date(2026, 11, 2), TrainerID: 4, TrainerName: 'Hà', BranchID: 1, BranchName: 'TĐ', CommissionAmount: '150000.00' }] });
    const lines = await repo.findCommissionLines(null, { year: 2026, month: 12 });
    assert.deepEqual([value(calls[0], 'year'), value(calls[0], 'month'), value(calls[0], 'trainerId')], [2026, 12, null]);
    assert.equal(lines[0].commissionAmount, 150000);
    assert.match(calls[0].text, /Status = 'Completed'/);
  });
});
