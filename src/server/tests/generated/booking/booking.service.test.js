'use strict';
// Unit tests of modules/booking/booking.service.js (S5-18, SCRUM-149).
// No database: the repositories, the membership service and the transaction are replaced with fakes.
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, beforeEach, afterEach } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const unitOfWork = require('../../../src/db/unitOfWork');
const membershipService = require('../../../src/modules/membership/membership.service');
const membershipRepository = require('../../../src/modules/membership/membership.repository');
const bookingRepository = require('../../../src/modules/booking/booking.repository');
const freedSlots = require('../../../src/modules/booking/freedSlots');
const trainingPlans = require('../../../src/modules/booking/trainingPlans');
const service = require('../../../src/modules/booking/booking.service');

// ---------- Users ----------
const MEMBER = { role: 'MEMBER', personId: 1 };
const OTHER_MEMBER = { role: 'MEMBER', personId: 2 };
const PT = { role: 'PT', personId: 4 };
const OTHER_PT = { role: 'PT', personId: 5 };
const RECEPTIONIST = { role: 'RECEPTIONIST', personId: 9, branchId: 1 };
const OTHER_RECEPTIONIST = { role: 'RECEPTIONIST', personId: 10, branchId: 2 };
const MANAGER = { role: 'BRANCH_MANAGER', personId: 11, branchId: 1 };
const ADMIN = { role: 'ADMIN', personId: 12 };

// ---------- Fixtures ----------
// A PT package of member 1, valid from 01/12/2026 to 29/05/2027, with a training plan.
const pkgOf = (changes = {}) => ({
  purchasedPackageId: 17,
  member: { memberId: 1 },
  package: { packageType: 'PT' },
  startDate: '2026-12-01',
  endDate: '2027-05-29',
  remainingSessions: 5,
  bookedSessions: 0,
  hasTrainingPlan: true,
  ...changes,
});

// Work schedule 84 of a working PT on 21/12/2026, time slot inside the shift, not started.
const slotOf = (changes = {}) => ({
  WorkScheduleID: 84,
  WorkDate: new Date(2026, 11, 21),
  Role: 'PT',
  InsideShift: true,
  EmployeeStatus: 'Working',
  Status: 'Scheduled',
  HasStarted: false,
  ...changes,
});

// Appointment 10 of member 1 with PT 4 at branch 1.
const appointmentOf = (changes = {}) => ({
  appointmentId: 10,
  purchasedPackageId: 17,
  status: 'BOOKED',
  date: '2026-12-21',
  timeSlot: { timeSlotId: 3, startTime: '08:00', endTime: '09:00' },
  hasStarted: false,
  hasEnded: false,
  member: { memberId: 1, fullName: 'Hoàng Gia Hưng' },
  trainer: { trainerId: 4, fullName: 'Lê Thu Hà' },
  branch: { branchId: 1, branchName: 'FITLife Thảo Điền' },
  commissionAmount: 150000,
  ...changes,
});

const BOOK_BODY = { purchasedPackageId: 17, workScheduleId: 84, timeSlotId: 3 };

/** Installs the default fakes; `changes` replaces some of them. Returns the log of calls. */
function setup(changes = {}) {
  const calls = { tx: [], insert: [], cancel: [], noShow: [], complete: [], queue: [], closeMatching: [], order: [] };
  const log = (name) => calls.order.push(name);
  useFakes(unitOfWork, {
    withTransaction: async (work, options) => {
      calls.tx.push(options);
      return fakeTransaction(work);
    },
  });
  useFakes(membershipService, {
    get: async () => pkgOf(),
    getForUpdate: async () => pkgOf(),
    ...changes.membershipService,
  });
  useFakes(membershipRepository, {
    findPlanKey: async () => 'plans/abc.pdf',
    findById: async () => pkgOf(),
    trainerActivity: async () => ({ taught: true, started: false }),
    setPlanKey: async () => 1,
    ...changes.membershipRepository,
  });
  useFakes(bookingRepository, {
    findScheduleSlot: async () => slotOf(),
    isSlotTaken: async () => false,
    memberHasOverlap: async () => false,
    closeMatchingRequest: async (...args) => {
      log('closeMatchingRequest');
      calls.closeMatching.push(args.slice(1));
      return null;
    },
    packageActivity: async () => {
      log('packageActivity');
      return { weekCount: 0, dayCount: 0 };
    },
    insertAppointment: async (_tx, data) => {
      calls.insert.push(data);
      return 10;
    },
    findAppointment: async () => appointmentOf(),
    cancelAppointment: async (_tx, id, by) => {
      calls.cancel.push([id, by]);
      return 1;
    },
    markNoShow: async (_tx, id) => {
      calls.noShow.push(id);
      return 1;
    },
    findEmployee: async () => ({ EmployeeID: 4, SessionCommission: 150000 }),
    completeAppointment: async (_tx, id, trainerId, note) => {
      calls.complete.push([id, trainerId, note]);
      return 1;
    },
    rateAppointment: async () => 1,
    findSessionNotes: async () => [{ appointmentId: 3, note: 'Squat 3x10' }],
    findFreeSlots: async () => [],
    findTimeSlot: async () => ({ TimeSlotID: 3, HasStarted: false }),
    hasPendingRequest: async () => false,
    insertRequest: async () => 7,
    findRequest: async () => ({ requestId: 7, member: { memberId: 1 }, branch: { branchId: 1 }, status: 'PENDING' }),
    closeRequest: async () => 1,
    listRequests: async () => ({ items: [], totalItems: 0 }),
    listRatings: async () => ({ items: [], totalItems: 0 }),
    listAppointments: async () => ({ items: [appointmentOf()], totalItems: 1 }),
    findTrainers: async () => [{ trainerId: 4 }],
    listTimeSlots: async () => [{ timeSlotId: 1 }],
    findCommissionLines: async () => [],
    ...changes.bookingRepository,
  });
  useFakes(freedSlots, {
    queueFreedSlot: (slot) => calls.queue.push(slot),
  });
  useFakes(trainingPlans, { ...changes.trainingPlans });
  return calls;
}

afterEach(() => restoreFakes());

// ====================================================================== UC 2.11 booking
describe('book (UC 2.11, PT-01 to PT-03, PKG-05)', () => {
  it('UC 2.11: books a free slot in a SERIALIZABLE transaction and returns the appointment', async () => {
    const calls = setup();
    const result = await service.book(BOOK_BODY, MEMBER);
    assert.equal(result.appointmentId, 10);
    assert.equal(result.status, 'BOOKED');
    assert.equal(result.closedRequestId, null);
    assert.deepEqual(calls.insert, [{ purchasedPackageId: 17, workScheduleId: 84, timeSlotId: 3 }]);
    assert.deepEqual(calls.tx, [{ isolation: 'SERIALIZABLE' }]);
  });

  it('REQ-05: booking closes the matching Pending request before the limits are counted', async () => {
    const calls = setup({ bookingRepository: {
      closeMatchingRequest: async (...args) => {
        calls.order.push('closeMatchingRequest');
        calls.closeMatching.push(args.slice(1));
        return 42;
      },
    } });
    const result = await service.book(BOOK_BODY, MEMBER);
    assert.equal(result.closedRequestId, 42);
    assert.deepEqual(calls.closeMatching, [[17, '2026-12-21', 3]]);
    assert.deepEqual(calls.order, ['closeMatchingRequest', 'packageActivity']);
  });

  it('PT-02: an unknown work schedule is 404 NOT_FOUND', async () => {
    setup({ bookingRepository: { findScheduleSlot: async () => null } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 404, 'NOT_FOUND');
  });

  it('PT-02: a package of another member is 404, so its existence is not disclosed', async () => {
    const calls = setup();
    await rejectsWith(service.book(BOOK_BODY, OTHER_MEMBER), 404, 'NOT_FOUND');
    assert.equal(calls.insert.length, 0);
  });

  it('PT-02: an unknown package is 404 NOT_FOUND', async () => {
    setup({ membershipService: { getForUpdate: async () => null } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 404, 'NOT_FOUND');
  });

  it('PT-01: a package that is not a PT package is 409 NOT_A_PT_PACKAGE', async () => {
    setup({ membershipService: { getForUpdate: async () => pkgOf({ package: { packageType: 'SPA' } }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'NOT_A_PT_PACKAGE');
  });

  it('PT-02 (BVA): the first and the last day of the package can be booked', async () => {
    setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ WorkDate: new Date(2026, 11, 1) }) } });
    assert.equal((await service.book(BOOK_BODY, MEMBER)).appointmentId, 10);
    restoreFakes();
    setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ WorkDate: new Date(2027, 4, 29) }) } });
    assert.equal((await service.book(BOOK_BODY, MEMBER)).appointmentId, 10);
  });

  it('PT-02 (BVA): the day before the start and the day after the end are 409 PACKAGE_NOT_VALID', async () => {
    setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ WorkDate: new Date(2026, 10, 30) }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'PACKAGE_NOT_VALID');
    restoreFakes();
    setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ WorkDate: new Date(2027, 4, 30) }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'PACKAGE_NOT_VALID');
  });

  it('PKG-05 (BVA): one remaining session can be booked', async () => {
    const calls = setup({ membershipService: { getForUpdate: async () => pkgOf({ remainingSessions: 1 }) } });
    await service.book(BOOK_BODY, MEMBER);
    assert.equal(calls.insert.length, 1);
  });

  it('PKG-05 (BVA): no remaining PT session is 409 NO_SESSIONS_LEFT and nothing is inserted', async () => {
    const calls = setup({ membershipService: { getForUpdate: async () => pkgOf({ remainingSessions: 0 }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'NO_SESSIONS_LEFT');
    assert.equal(calls.insert.length, 0);
  });

  it('PT-01: a work schedule of an employee who is not a PT is 422 NOT_A_PT on workScheduleId', async () => {
    setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ Role: 'RECEPTIONIST' }) } });
    await assert.rejects(service.book(BOOK_BODY, MEMBER), (err) => {
      assert.equal(err.status, 422);
      assert.equal(err.details[0].field, 'workScheduleId');
      assert.equal(err.details[0].code, 'NOT_A_PT');
      return true;
    });
  });

  it('PT-02: a time slot outside the shift is 422 OUTSIDE_SHIFT on timeSlotId', async () => {
    setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ InsideShift: false }) } });
    await assert.rejects(service.book(BOOK_BODY, MEMBER), (err) => {
      assert.equal(err.status, 422);
      assert.equal(err.details[0].field, 'timeSlotId');
      assert.equal(err.details[0].code, 'OUTSIDE_SHIFT');
      return true;
    });
  });

  it('PT-02: a PT who has left is 409 TRAINER_NOT_WORKING', async () => {
    setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ EmployeeStatus: 'Resigned' }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'TRAINER_NOT_WORKING');
  });

  it('PT-02: a cancelled work schedule is 409 WORK_SCHEDULE_NOT_SCHEDULED', async () => {
    setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ Status: 'Cancelled' }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'WORK_SCHEDULE_NOT_SCHEDULED');
  });

  it('PT-02: a slot in the past (already started) is 409 SLOT_ALREADY_STARTED', async () => {
    const calls = setup({ bookingRepository: { findScheduleSlot: async () => slotOf({ HasStarted: true }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'SLOT_ALREADY_STARTED');
    assert.equal(calls.insert.length, 0);
  });

  it('PLN-02: without a training plan the first (assessment) session can be booked', async () => {
    const calls = setup({ membershipService: { getForUpdate: async () => pkgOf({ hasTrainingPlan: false, bookedSessions: 0 }) } });
    await service.book(BOOK_BODY, MEMBER);
    assert.equal(calls.insert.length, 1);
  });

  it('PLN-02: without a training plan a second Booked session is 409 TRAINING_PLAN_REQUIRED', async () => {
    setup({ membershipService: { getForUpdate: async () => pkgOf({ hasTrainingPlan: false, bookedSessions: 1 }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'TRAINING_PLAN_REQUIRED');
  });

  it('UC 2.11: rejects a second booking on the same PT slot (409 PT_SLOT_TAKEN)', async () => {
    const calls = setup({ bookingRepository: { isSlotTaken: async () => true } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'PT_SLOT_TAKEN');
    assert.equal(calls.insert.length, 0);
  });

  it('PT-03: a member with another activity in the same slot is 409 MEMBER_SLOT_OVERLAP', async () => {
    setup({ bookingRepository: { memberHasOverlap: async () => true } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'MEMBER_SLOT_OVERLAP');
  });

  it('PT-02 (BVA): 2 sessions in the week can still book a third', async () => {
    const calls = setup({ bookingRepository: { packageActivity: async () => ({ weekCount: 2, dayCount: 0 }) } });
    await service.book(BOOK_BODY, MEMBER);
    assert.equal(calls.insert.length, 1);
  });

  it('PT-02 (BVA): 3 sessions in the week is 409 WEEKLY_LIMIT_REACHED', async () => {
    setup({ bookingRepository: { packageActivity: async () => ({ weekCount: 3, dayCount: 0 }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'WEEKLY_LIMIT_REACHED');
  });

  it('PT-02 (BVA): 1 session on the day is 409 DAILY_LIMIT_REACHED', async () => {
    setup({ bookingRepository: { packageActivity: async () => ({ weekCount: 1, dayCount: 1 }) } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'DAILY_LIMIT_REACHED');
  });

  it('PKG-05: the trigger error 50045 (no session left at insert time) becomes 409 NO_SESSIONS_LEFT', async () => {
    setup({ bookingRepository: { insertAppointment: async () => { throw dbError(50045); } } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'NO_SESSIONS_LEFT');
  });

  it('PT-03: a duplicate key from the unique index (two bookings at once) becomes 409 PT_SLOT_TAKEN', async () => {
    setup({ bookingRepository: { insertAppointment: async () => { throw dbError(2627); } } });
    await rejectsWith(service.book(BOOK_BODY, MEMBER), 409, 'PT_SLOT_TAKEN');
  });
});

// ====================================================================== translateDbError
describe('translateDbError', () => {
  const cases = [
    [2601, 'PT_SLOT_TAKEN'], [50041, 'TRAINER_NOT_WORKING'], [50042, 'WORK_SCHEDULE_NOT_SCHEDULED'],
    [50044, 'PACKAGE_NOT_VALID'], [50047, 'APPOINTMENT_STATE_INVALID'], [50048, 'ALREADY_RATED'],
    [50049, 'WEEKLY_LIMIT_REACHED'], [50081, 'TRAINING_PLAN_REQUIRED'], [50082, 'TRAINING_PLAN_REQUIRED'],
    [50083, 'MEMBER_SLOT_OVERLAP'], [50085, 'PACKAGE_NOT_VALID'], [50086, 'REQUEST_STATE_INVALID'],
  ];
  for (const [number, code] of cases) {
    it(`maps SQL error ${number} to 409 ${code}`, () => {
      const err = service.translateDbError(dbError(number));
      assert.equal(err.status, 409);
      assert.equal(err.code, code);
    });
  }

  it('returns an unknown error unchanged, and accepts no error', () => {
    const other = new Error('network');
    assert.equal(service.translateDbError(other), other);
    const unmapped = dbError(50999);
    assert.equal(service.translateDbError(unmapped), unmapped);
    assert.equal(service.translateDbError(undefined), undefined);
  });
});

// ====================================================================== available slots
describe('availableSlots (UC 2.11, PT-04)', () => {
  it('returns the free slots and the counters of the package', async () => {
    setup({ bookingRepository: {
      packageActivity: async () => ({ weekCount: 2, dayCount: 0 }),
      findFreeSlots: async () => [{ workScheduleId: 84 }],
    } });
    const result = await service.availableSlots(17, { date: '2026-12-21' }, MEMBER);
    assert.deepEqual(result, {
      weekCount: 2, dayCount: 0, isWeekLimitReached: false, isDayLimitReached: false,
      hasTrainingPlan: true, slots: [{ workScheduleId: 84 }],
    });
  });

  it('PT-02 (BVA): 3 in the week and 1 on the day set both limit flags', async () => {
    setup({ bookingRepository: { packageActivity: async () => ({ weekCount: 3, dayCount: 1 }) } });
    const result = await service.availableSlots(17, { date: '2026-12-21' }, MEMBER);
    assert.equal(result.isWeekLimitReached, true);
    assert.equal(result.isDayLimitReached, true);
  });

  it('a date outside the package is 409 PACKAGE_NOT_VALID', async () => {
    setup();
    await rejectsWith(service.availableSlots(17, { date: '2027-06-01' }, MEMBER), 409, 'PACKAGE_NOT_VALID');
  });
});

// ====================================================================== UC 2.12 cancel
describe('cancel (UC 2.12, PT-06, REQ-05)', () => {
  it('PT-06: the member cancels before the start; CancelledBy MEMBER, the slot is queued, commission hidden', async () => {
    const calls = setup({ bookingRepository: {
      findAppointment: async (_tx, _id, lock) => (lock ? appointmentOf() : appointmentOf({ status: 'CANCELLED' })),
    } });
    const result = await service.cancel(10, MEMBER);
    assert.deepEqual(calls.cancel, [[10, 'MEMBER']]);
    assert.equal(result.status, 'CANCELLED');
    assert.equal(result.commissionAmount, undefined);
    assert.deepEqual(calls.queue, [{
      date: '2026-12-21', timeSlotId: 3, branchId: 1, trainerName: 'Lê Thu Hà', branchName: 'FITLife Thảo Điền',
    }]);
  });

  it('PT-06: the PT of the session cancels; CancelledBy PT and the PT sees the commission', async () => {
    const calls = setup();
    const result = await service.cancel(10, PT);
    assert.deepEqual(calls.cancel, [[10, 'PT']]);
    assert.equal(result.commissionAmount, 150000);
  });

  it('PT-06: after the start time the cancel deadline has passed (409 CANCEL_WINDOW_PASSED), nothing is queued', async () => {
    const calls = setup({ bookingRepository: { findAppointment: async () => appointmentOf({ hasStarted: true }) } });
    await rejectsWith(service.cancel(10, MEMBER), 409, 'CANCEL_WINDOW_PASSED');
    assert.equal(calls.cancel.length, 0);
    assert.equal(calls.queue.length, 0);
  });

  it('PT-05: an appointment that is not Booked cannot be cancelled (409 APPOINTMENT_STATE_INVALID)', async () => {
    setup({ bookingRepository: { findAppointment: async () => appointmentOf({ status: 'COMPLETED' }) } });
    await rejectsWith(service.cancel(10, MEMBER), 409, 'APPOINTMENT_STATE_INVALID');
  });

  it('PT-05: a cancel that changes no row (changed meanwhile) is 409 APPOINTMENT_STATE_INVALID', async () => {
    const calls = setup({ bookingRepository: { cancelAppointment: async () => 0 } });
    await rejectsWith(service.cancel(10, MEMBER), 409, 'APPOINTMENT_STATE_INVALID');
    assert.equal(calls.queue.length, 0);
  });

  it('an unknown appointment is 404, and one of another member or PT is 404 too', async () => {
    setup({ bookingRepository: { findAppointment: async () => null } });
    await rejectsWith(service.cancel(10, MEMBER), 404, 'NOT_FOUND');
    restoreFakes();
    setup();
    await rejectsWith(service.cancel(10, OTHER_MEMBER), 404, 'NOT_FOUND');
    await rejectsWith(service.cancel(10, OTHER_PT), 404, 'NOT_FOUND');
  });
});

// ====================================================================== UC 2.13 absence
describe('recordAbsence (UC 2.13, PT-06)', () => {
  const started = { findAppointment: async () => appointmentOf({ hasStarted: true }) };

  it('PT-06: the member did not come -> NoShow, the session is lost (no cancellation)', async () => {
    const calls = setup({ bookingRepository: started });
    const result = await service.recordAbsence(10, 'MEMBER', RECEPTIONIST);
    assert.deepEqual(calls.noShow, [10]);
    assert.equal(calls.cancel.length, 0);
    assert.equal(result.commissionAmount, undefined);
  });

  it('PT-06: the PT did not come -> Cancelled by the Receptionist, the session is returned', async () => {
    const calls = setup({ bookingRepository: started });
    await service.recordAbsence(10, 'PT', RECEPTIONIST);
    assert.deepEqual(calls.cancel, [[10, 'RECEPTIONIST']]);
    assert.equal(calls.noShow.length, 0);
  });

  it('an absence before the start is 409 APPOINTMENT_NOT_STARTED', async () => {
    setup();
    await rejectsWith(service.recordAbsence(10, 'MEMBER', RECEPTIONIST), 409, 'APPOINTMENT_NOT_STARTED');
  });

  it('an appointment that is not Booked is 409 APPOINTMENT_STATE_INVALID', async () => {
    setup({ bookingRepository: { findAppointment: async () => appointmentOf({ hasStarted: true, status: 'NO_SHOW' }) } });
    await rejectsWith(service.recordAbsence(10, 'MEMBER', RECEPTIONIST), 409, 'APPOINTMENT_STATE_INVALID');
  });

  it('a NoShow update that changes no row is 409 APPOINTMENT_STATE_INVALID', async () => {
    setup({ bookingRepository: { ...started, markNoShow: async () => 0 } });
    await rejectsWith(service.recordAbsence(10, 'MEMBER', RECEPTIONIST), 409, 'APPOINTMENT_STATE_INVALID');
  });

  it('a Receptionist of another branch gets 403 BRANCH_SCOPE_VIOLATION', async () => {
    setup({ bookingRepository: started });
    await rejectsWith(service.recordAbsence(10, 'MEMBER', OTHER_RECEPTIONIST), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});

// ====================================================================== UC 2.17 completion
describe('complete (UC 2.17, PT-07, PLN-03)', () => {
  const ended = { findAppointment: async () => appointmentOf({ hasStarted: true, hasEnded: true }) };

  it('PT-07: the PT completes an ended session with a note', async () => {
    const calls = setup({ bookingRepository: ended });
    const result = await service.complete(10, 'Good form', PT);
    assert.deepEqual(calls.complete, [[10, 4, 'Good form']]);
    assert.equal(result.appointmentId, 10);
  });

  it('PT-07: a session that has not ended is 409 SESSION_NOT_ENDED', async () => {
    setup();
    await rejectsWith(service.complete(10, null, PT), 409, 'SESSION_NOT_ENDED');
  });

  it('PT-05: a session that is not Booked is 409 APPOINTMENT_STATE_INVALID', async () => {
    setup({ bookingRepository: { findAppointment: async () => appointmentOf({ hasEnded: true, status: 'COMPLETED' }) } });
    await rejectsWith(service.complete(10, null, PT), 409, 'APPOINTMENT_STATE_INVALID');
  });

  it('PT-07: a PT with no session commission (undefined) is 409 NO_SESSION_COMMISSION', async () => {
    const calls = setup({ bookingRepository: { ...ended, findEmployee: async () => ({ EmployeeID: 4 }) } });
    await rejectsWith(service.complete(10, null, PT), 409, 'NO_SESSION_COMMISSION');
    assert.equal(calls.complete.length, 0);
  });

  it('PLN-03: the assessment session cannot be completed before the plan is uploaded (TRAINING_PLAN_REQUIRED)', async () => {
    setup({ bookingRepository: ended, membershipRepository: { findPlanKey: async () => null } });
    await rejectsWith(service.complete(10, null, PT), 409, 'TRAINING_PLAN_REQUIRED');
  });

  it('a completion that changes no row is 409 APPOINTMENT_STATE_INVALID', async () => {
    setup({ bookingRepository: { ...ended, completeAppointment: async () => 0 } });
    await rejectsWith(service.complete(10, null, PT), 409, 'APPOINTMENT_STATE_INVALID');
  });

  it('another PT cannot complete the session (404)', async () => {
    setup({ bookingRepository: ended });
    await rejectsWith(service.complete(10, null, OTHER_PT), 404, 'NOT_FOUND');
  });
});

// ====================================================================== UC 2.18 rating
describe('rate (UC 2.18, PT-09)', () => {
  const completed = { findAppointment: async () => appointmentOf({ status: 'COMPLETED' }) };

  it('PT-09: the member rates a completed session', async () => {
    setup({ bookingRepository: completed });
    assert.deepEqual(await service.rate(10, 5, MEMBER), { appointmentId: 10, rating: 5 });
  });

  it('PT-09: a session that is not completed cannot be rated (409 NOT_COMPLETED)', async () => {
    setup();
    await rejectsWith(service.rate(10, 4, MEMBER), 409, 'NOT_COMPLETED');
  });

  it('PT-09: a session can be rated only once (409 ALREADY_RATED)', async () => {
    setup({ bookingRepository: { ...completed, rateAppointment: async () => 0 } });
    await rejectsWith(service.rate(10, 4, MEMBER), 409, 'ALREADY_RATED');
  });

  it('PT-09: the trigger error 50048 also becomes ALREADY_RATED', async () => {
    setup({ bookingRepository: { ...completed, rateAppointment: async () => { throw dbError(50048); } } });
    await rejectsWith(service.rate(10, 4, MEMBER), 409, 'ALREADY_RATED');
  });

  it('another member cannot rate the session (404)', async () => {
    setup({ bookingRepository: completed });
    await rejectsWith(service.rate(10, 4, OTHER_MEMBER), 404, 'NOT_FOUND');
  });
});

// ====================================================================== UC 2.47 booking requests
describe('createRequest (UC 2.47, REQ-01 to REQ-04)', () => {
  const body = { purchasedPackageId: 17, requestedDate: '2026-12-21', timeSlotId: 3, branchId: 1 };

  it('REQ-01: creates a Pending request when no PT is free in the slot', async () => {
    let inserted;
    setup({ bookingRepository: {
      findFreeSlots: async () => [{ timeSlot: { timeSlotId: 4 } }],
      insertRequest: async (_tx, data) => { inserted = data; return 7; },
    } });
    const result = await service.createRequest(body, MEMBER);
    assert.equal(result.requestId, 7);
    assert.deepEqual(inserted, body);
  });

  it('REQ-01: a PT free in the same slot is 409 PT_SLOT_AVAILABLE', async () => {
    setup({ bookingRepository: { findFreeSlots: async () => [{ timeSlot: { timeSlotId: 3 } }] } });
    await rejectsWith(service.createRequest(body, MEMBER), 409, 'PT_SLOT_AVAILABLE');
  });

  it('REQ-02: an unknown time slot is 404 and a started one is 409 SLOT_ALREADY_STARTED', async () => {
    setup({ bookingRepository: { findTimeSlot: async () => null } });
    await rejectsWith(service.createRequest(body, MEMBER), 404, 'NOT_FOUND');
    restoreFakes();
    setup({ bookingRepository: { findTimeSlot: async () => ({ TimeSlotID: 3, HasStarted: true }) } });
    await rejectsWith(service.createRequest(body, MEMBER), 409, 'SLOT_ALREADY_STARTED');
  });

  it('REQ-02: a package with no session left is 409 NO_SESSIONS_LEFT', async () => {
    setup({ membershipService: { getForUpdate: async () => pkgOf({ remainingSessions: 0 }) } });
    await rejectsWith(service.createRequest(body, MEMBER), 409, 'NO_SESSIONS_LEFT');
  });

  it('REQ-04: a second Pending request for the same slot is 409 DUPLICATE_REQUEST', async () => {
    setup({ bookingRepository: { hasPendingRequest: async () => true } });
    await rejectsWith(service.createRequest(body, MEMBER), 409, 'DUPLICATE_REQUEST');
  });

  it('REQ-03: requests count towards the weekly limit (409 WEEKLY_LIMIT_REACHED)', async () => {
    setup({ bookingRepository: { packageActivity: async () => ({ weekCount: 3, dayCount: 0 }) } });
    await rejectsWith(service.createRequest(body, MEMBER), 409, 'WEEKLY_LIMIT_REACHED');
  });

  it('REQ-06: the trigger error 50086 becomes 409 REQUEST_STATE_INVALID', async () => {
    setup({ bookingRepository: { insertRequest: async () => { throw dbError(50086); } } });
    await rejectsWith(service.createRequest(body, MEMBER), 409, 'REQUEST_STATE_INVALID');
  });
});

describe('closeRequest (UC 2.47, REQ-06)', () => {
  const request = (changes = {}) => ({ requestId: 7, member: { memberId: 1 }, branch: { branchId: 1 }, ...changes });

  it('REQ-06: the member closes their own request', async () => {
    let closed;
    setup({ bookingRepository: { closeRequest: async (_tx, id) => { closed = id; return 1; } } });
    assert.equal((await service.closeRequest(7, MEMBER)).requestId, 7);
    assert.equal(closed, 7);
  });

  it('REQ-06: the Branch Manager closes a request of their branch or with no branch; the Admin any', async () => {
    setup({ bookingRepository: { findRequest: async () => request({ branch: null }) } });
    await service.closeRequest(7, MANAGER);
    await service.closeRequest(7, ADMIN);
  });

  it('a request of another member, another branch or for a PT is 404', async () => {
    setup({ bookingRepository: { findRequest: async () => request({ branch: { branchId: 2 } }) } });
    await rejectsWith(service.closeRequest(7, OTHER_MEMBER), 404, 'NOT_FOUND');
    await rejectsWith(service.closeRequest(7, MANAGER), 404, 'NOT_FOUND');
    await rejectsWith(service.closeRequest(7, PT), 404, 'NOT_FOUND');
  });

  it('an unknown request is 404 and a closed one is 409 REQUEST_STATE_INVALID', async () => {
    setup({ bookingRepository: { findRequest: async () => null } });
    await rejectsWith(service.closeRequest(7, MEMBER), 404, 'NOT_FOUND');
    restoreFakes();
    setup({ bookingRepository: { closeRequest: async () => 0 } });
    await rejectsWith(service.closeRequest(7, MEMBER), 409, 'REQUEST_STATE_INVALID');
  });
});

// ====================================================================== lists (UC 2.14, 2.15, 2.19, 2.47)
describe('lists and their scope', () => {
  const PAGE = { page: 2, pageSize: 10 };

  function captureFilters(name) {
    const seen = [];
    setup({ bookingRepository: {
      [name]: async (_ex, filters, paging) => {
        seen.push({ filters, paging });
        return { items: [appointmentOf()], totalItems: 11 };
      },
    } });
    return seen;
  }

  it('list: a member sees only their own appointments, without the commission, with page meta', async () => {
    const seen = captureFilters('listAppointments');
    const result = await service.list({ ...PAGE }, MEMBER);
    assert.equal(seen[0].filters.memberId, 1);
    assert.deepEqual(seen[0].paging, { offset: 10, limit: 10 });
    assert.deepEqual(result.meta, { page: 2, pageSize: 10, totalItems: 11, totalPages: 2 });
    assert.equal(result.data[0].commissionAmount, undefined);
  });

  it('list: asking for another member is 403 FORBIDDEN', async () => {
    captureFilters('listAppointments');
    await rejectsWith(service.list({ ...PAGE, memberId: 2 }, MEMBER), 403, 'FORBIDDEN');
  });

  it('list: a PT sees their own sessions with the commission; the Admin sees all', async () => {
    const seen = captureFilters('listAppointments');
    const own = await service.list({ ...PAGE }, PT);
    assert.equal(seen[0].filters.trainerId, 4);
    assert.equal(own.data[0].commissionAmount, 150000);
    await service.list({ ...PAGE }, ADMIN);
    assert.equal(seen[1].filters.trainerId, undefined);
    assert.equal(seen[1].filters.branchId, undefined);
  });

  it('list: a Receptionist or Branch Manager is limited to their branch; another branch is 403', async () => {
    const seen = captureFilters('listAppointments');
    await service.list({ ...PAGE }, RECEPTIONIST);
    assert.equal(seen[0].filters.branchId, 1);
    await rejectsWith(service.list({ ...PAGE, branchId: 2 }, MANAGER), 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('listRequests: a member gets their own; a Branch Manager their branch; another branch is 403', async () => {
    const seen = captureFilters('listRequests');
    await service.listRequests({ ...PAGE, memberId: 99 }, MEMBER);
    assert.equal(seen[0].filters.memberId, 1);
    await service.listRequests({ ...PAGE }, MANAGER);
    assert.equal(seen[1].filters.branchId, 1);
    await rejectsWith(service.listRequests({ ...PAGE, branchId: 2 }, MANAGER), 403, 'BRANCH_SCOPE_VIOLATION');
    await service.listRequests({ ...PAGE }, ADMIN);
    assert.equal(seen[2].filters.memberId, undefined);
  });

  it('listRatings: a PT sees their own ratings, another PT is 403; a Branch Manager their branch', async () => {
    const seen = captureFilters('listRatings');
    await service.listRatings({ ...PAGE }, PT);
    assert.equal(seen[0].filters.trainerId, 4);
    await rejectsWith(service.listRatings({ ...PAGE, trainerId: 5 }, PT), 403, 'FORBIDDEN');
    const result = await service.listRatings({ ...PAGE }, MANAGER);
    assert.equal(seen[1].filters.branchId, 1);
    assert.equal(result.meta.totalItems, 11);
  });

  it('get: returns a visible appointment; an unknown or hidden one is 404', async () => {
    setup();
    assert.equal((await service.get(10, ADMIN)).commissionAmount, 150000);
    assert.equal((await service.get(10, RECEPTIONIST)).commissionAmount, undefined);
    await rejectsWith(service.get(10, OTHER_RECEPTIONIST), 404, 'NOT_FOUND');
    restoreFakes();
    setup({ bookingRepository: { findAppointment: async () => null } });
    await rejectsWith(service.get(10, ADMIN), 404, 'NOT_FOUND');
  });

  it('listTrainers and listTimeSlots return the repository rows', async () => {
    let branch;
    setup({ bookingRepository: { findTrainers: async (_ex, b) => { branch = b; return [{ trainerId: 4 }]; } } });
    assert.deepEqual(await service.listTrainers({ branchId: 2 }), [{ trainerId: 4 }]);
    assert.equal(branch, 2);
    assert.deepEqual(await service.listTimeSlots(), [{ timeSlotId: 1 }]);
  });
});

// ====================================================================== commission (PT-07, PT-08)
describe('getCommission (PT-07, PT-08, SAL-03)', () => {
  it('PT-08: totals the commission of completed sessions per trainer and per branch', async () => {
    let asked;
    const line = (trainerId, branchId, amount) => ({ trainer: { trainerId }, branch: { branchId }, commissionAmount: amount });
    setup({ bookingRepository: { findCommissionLines: async (_ex, filters) => {
      asked = filters;
      return [line(4, 1, 150000), line(4, 1, 150000), line(4, 2, 200000), line(5, 1, 100000)];
    } } });
    const result = await service.getCommission({ month: '2026-12', trainerId: 4 });
    assert.deepEqual(asked, { year: 2026, month: 12, trainerId: 4, branchId: undefined });
    assert.equal(result.total, 600000);
    assert.deepEqual(result.totalsByBranch.map((t) => [t.trainer.trainerId, t.branch.branchId, t.sessions, t.total]), [
      [4, 1, 2, 300000], [4, 2, 1, 200000], [5, 1, 1, 100000],
    ]);
  });

  it('a month without completed sessions totals 0', async () => {
    setup();
    assert.deepEqual(await service.getCommission({ month: '2027-01' }), { month: '2027-01', lines: [], totalsByBranch: [], total: 0 });
  });
});

// ====================================================================== UC 2.49 training plan
describe('training plan (UC 2.49, PLN-01 to PLN-04, PT-10)', () => {
  let tmp;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-'));
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('PT-10: returns the download link of the plan and the notes of completed sessions', async () => {
    setup();
    assert.deepEqual(await service.getTrainingPlan(17, MEMBER), {
      planUrl: '/api/v1/purchased-packages/17/training-plan/file',
      sessionNotes: [{ appointmentId: 3, note: 'Squat 3x10' }],
    });
  });

  it('PT-10: a package without a plan has planUrl null', async () => {
    setup({ membershipRepository: { findPlanKey: async () => null } });
    assert.equal((await service.getTrainingPlan(17, MEMBER)).planUrl, null);
  });

  it('PLN-01: a package that is not a PT package has no plan (409 NOT_A_PT_PACKAGE)', async () => {
    setup({ membershipService: { get: async () => pkgOf({ package: { packageType: 'MEMBERSHIP' } }) } });
    await rejectsWith(service.getTrainingPlan(17, MEMBER), 409, 'NOT_A_PT_PACKAGE');
  });

  it('access permission: the membership scope check (404) is applied before the plan is read', async () => {
    const { notFound } = require('../../../src/shared/errors');
    setup({ membershipService: { get: async () => { throw notFound('purchasedPackage'); } } });
    await rejectsWith(service.getTrainingPlan(17, OTHER_MEMBER), 404, 'NOT_FOUND');
    await rejectsWith(service.getTrainingPlanFile(17, OTHER_MEMBER), 404, 'NOT_FOUND');
  });

  it('getTrainingPlanFile: returns the path of a stored PDF', async () => {
    const file = path.join(tmp, 'abc.pdf');
    fs.writeFileSync(file, '%PDF-1.4');
    setup({ trainingPlans: { filePath: () => file } });
    assert.equal(await service.getTrainingPlanFile(17, MEMBER), file);
  });

  it('getTrainingPlanFile: no plan, or a plan whose file is missing, is 404', async () => {
    setup({ membershipRepository: { findPlanKey: async () => null } });
    await rejectsWith(service.getTrainingPlanFile(17, MEMBER), 404, 'NOT_FOUND');
    restoreFakes();
    setup({ trainingPlans: { filePath: () => path.join(tmp, 'missing.pdf') } });
    await rejectsWith(service.getTrainingPlanFile(17, MEMBER), 404, 'NOT_FOUND');
  });

  it('PLN-04: a PT who taught the package uploads the plan; the new key is stored', async () => {
    let stored;
    setup({
      trainingPlans: { save: async () => 'plans/new.pdf' },
      membershipRepository: { setPlanKey: async (_ex, id, key) => { stored = [id, key]; return 1; } },
    });
    const result = await service.uploadTrainingPlan(17, { buffer: Buffer.from('%PDF-') }, PT);
    assert.deepEqual(stored, [17, 'plans/new.pdf']);
    assert.equal(result.planUrl, '/api/v1/purchased-packages/17/training-plan/file');
  });

  it('PLN-03: the PT whose assessment session has started may upload', async () => {
    setup({
      trainingPlans: { save: async () => 'plans/new.pdf' },
      membershipRepository: { trainerActivity: async () => ({ taught: false, started: true }) },
    });
    assert.ok((await service.uploadTrainingPlan(17, {}, PT)).planUrl);
  });

  it('access permission: a PT who never taught the package is 409 PLAN_UPLOAD_NOT_ALLOWED and nothing is saved', async () => {
    let saved = false;
    setup({
      trainingPlans: { save: async () => { saved = true; return 'x'; } },
      membershipRepository: { trainerActivity: async () => ({ taught: false, started: false }) },
    });
    await rejectsWith(service.uploadTrainingPlan(17, {}, OTHER_PT), 409, 'PLAN_UPLOAD_NOT_ALLOWED');
    assert.equal(saved, false);
  });

  it('upload: an unknown package is 404 and a non-PT package is 409 NOT_A_PT_PACKAGE', async () => {
    setup({ membershipRepository: { findById: async () => null } });
    await rejectsWith(service.uploadTrainingPlan(17, {}, PT), 404, 'NOT_FOUND');
    restoreFakes();
    setup({ membershipRepository: { findById: async () => pkgOf({ package: { packageType: 'SPA' } }) } });
    await rejectsWith(service.uploadTrainingPlan(17, {}, PT), 409, 'NOT_A_PT_PACKAGE');
  });
});
