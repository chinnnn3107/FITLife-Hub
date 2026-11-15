'use strict';
/**
 * BookingService - PT booking (UC 2.10-2.15, 2.17-2.19; PT-01..PT-10, PKG-05).
 *
 * Every state change runs in ONE transaction: the service rechecks each rule and throws the specific
 * contract code (PT_SLOT_TAKEN, NO_SESSIONS_LEFT, ...), then writes with a conditional statement.
 * The database is the safety net: TR_PTAppointment_Rules takes / returns sessions with a conditional
 * update (never below 0 or above TotalSessions), and the filtered unique index UQ_PTAP_Slot allows only
 * one non-cancelled appointment per work schedule + time slot (PT-03). If one of them still fires
 * (a race the checks could not see), translateDbError() turns it into the same contract code.
 *
 * Other modules use: getCommission() (salary report, PT commission view - S3-15).
 */
const { withTransaction } = require('../../db/unitOfWork');
const { offsetOf, buildMeta } = require('../../shared/pagination');
const { toIsoDate } = require('../../shared/dates');
const { msg, notFound, conflict, forbidden, validation, branchScopeViolation } = require('../../shared/errors');
const membership = require('../membership/membership.service');
const repo = require('./booking.repository');

// ---------------------------------------------------------------- contract error codes (Table 17)

const E = {
  PT_SLOT_TAKEN: () => conflict('PT_SLOT_TAKEN', msg('Khung giờ này của PT vừa có người đặt.', 'The trainer is already booked in this time slot.')),
  MEMBER_SLOT_OVERLAP: () =>
    conflict('MEMBER_SLOT_OVERLAP', msg('Bạn đã có một buổi tập khác trong khung giờ này.', 'You already have another session in this time slot.')),
  NO_SESSIONS_LEFT: () => conflict('NO_SESSIONS_LEFT', msg('Gói PT đã hết buổi.', 'The PT package has no sessions left.')),
  PACKAGE_NOT_VALID: () =>
    conflict('PACKAGE_NOT_VALID', msg('Gói PT không còn hiệu lực vào ngày này.', 'The PT package is not valid on this date.')),
  WORK_SCHEDULE_NOT_SCHEDULED: () =>
    conflict('WORK_SCHEDULE_NOT_SCHEDULED', msg('Lịch làm của PT đã bị hủy.', 'The work schedule of the trainer is no longer scheduled.')),
  SLOT_ALREADY_STARTED: () => conflict('SLOT_ALREADY_STARTED', msg('Khung giờ đã bắt đầu.', 'The time slot has already started.')),
  CANCEL_WINDOW_PASSED: () =>
    conflict(
      'CANCEL_WINDOW_PASSED',
      msg('Đã qua giờ bắt đầu; lễ tân sẽ ghi nhận vắng mặt.', 'The start time has passed; the receptionist records the absence.'),
    ),
  APPOINTMENT_STATE_INVALID: () =>
    conflict('APPOINTMENT_STATE_INVALID', msg('Lịch hẹn không ở trạng thái phù hợp.', 'The appointment is not in a state that allows this.')),
  APPOINTMENT_NOT_STARTED: () =>
    conflict('APPOINTMENT_NOT_STARTED', msg('Buổi tập chưa bắt đầu.', 'The session has not started yet.')),
  SESSION_NOT_ENDED: () => conflict('SESSION_NOT_ENDED', msg('Buổi tập chưa kết thúc.', 'The session has not ended yet.')),
  NO_SESSION_COMMISSION: () =>
    conflict('NO_SESSION_COMMISSION', msg('PT chưa có hoa hồng mỗi buổi.', 'The trainer has no session commission yet.')),
  NOT_COMPLETED: () => conflict('NOT_COMPLETED', msg('Chỉ đánh giá được buổi đã hoàn thành.', 'Only a completed session can be rated.')),
  ALREADY_RATED: () => conflict('ALREADY_RATED', msg('Buổi tập đã được đánh giá.', 'The session has already been rated.')),
  TRAINER_NOT_ELIGIBLE: () =>
    conflict('TRAINER_NOT_ELIGIBLE', msg('PT được chọn không hợp lệ.', 'The chosen trainer cannot take this package.')),
  PACKAGE_NOT_USABLE: () =>
    conflict('PACKAGE_NOT_USABLE', msg('Gói không phải gói PT còn hạn.', 'The package is not a PT package that can still be used.')),
};

/** SQL error numbers (unique index, triggers 03-integrity-triggers.sql) -> contract codes. */
function translateDbError(err, extra = {}) {
  const map = {
    2601: E.PT_SLOT_TAKEN,
    2627: E.PT_SLOT_TAKEN,
    50042: E.WORK_SCHEDULE_NOT_SCHEDULED,
    50044: E.PACKAGE_NOT_VALID,
    50045: E.NO_SESSIONS_LEFT,
    50047: E.APPOINTMENT_STATE_INVALID,
    50048: E.ALREADY_RATED,
    50053: E.TRAINER_NOT_ELIGIBLE,
    ...extra,
  };
  const make = err && map[err.dbNumber];
  return make ? make() : err;
}

async function run(work, opts) {
  try {
    return await withTransaction(work, opts);
  } catch (err) {
    throw translateDbError(err);
  }
}

// ---------------------------------------------------------------- scope helpers

/** Commission is shown only to the PT of the session and the Admin (salary data, Table 11). */
function forViewer(appointment, user) {
  if (user.role === 'PT' || user.role === 'ADMIN') return appointment;
  return { ...appointment, commissionAmount: undefined };
}

/** Can the caller see this appointment? Outside the scope -> 404 (API Contract, GET /pt-appointments/{id}). */
function canSee(a, user) {
  switch (user.role) {
    case 'MEMBER':
      return a.member.memberId === user.personId;
    case 'PT':
      return a.trainer.trainerId === user.personId;
    case 'RECEPTIONIST':
    case 'BRANCH_MANAGER':
      return a.branch.branchId === user.branchId;
    default:
      return true;
  }
}

async function loadForAction(tx, appointmentId, user) {
  const a = await repo.findAppointment(tx, appointmentId, { lock: true });
  if (!a) throw notFound('ptAppointment');
  // A receptionist from another branch gets 403 (branch scope); members and PTs never learn it exists.
  if (user.role === 'RECEPTIONIST' && a.branch.branchId !== user.branchId) throw branchScopeViolation();
  if (!canSee(a, user)) throw notFound('ptAppointment');
  return a;
}

// ---------------------------------------------------------------- UC 2.11: free slots + booking

/** GET /purchased-packages/{id}/available-slots?date - the member's own PT package. */
async function availableSlots(purchasedPackageId, date, user) {
  const pp = await membership.get(purchasedPackageId, user);
  if (pp.package.packageType !== 'PT' || !pp.trainer) throw E.PACKAGE_NOT_VALID();
  if (date < pp.startDate || date > pp.endDate) throw E.PACKAGE_NOT_VALID();
  if (pp.remainingSessions <= 0) throw E.NO_SESSIONS_LEFT();
  return repo.findFreeSlots(null, pp.trainer.trainerId, date);
}

/** POST /pt-appointments - book one session with the assigned PT (PT-02, PT-03, PKG-05). */
async function book({ purchasedPackageId, workScheduleId, timeSlotId }, user) {
  return run(
    async (tx) => {
      const pp = await membership.getForUpdate(tx, purchasedPackageId);
      if (!pp || pp.member.memberId !== user.personId) throw notFound('purchasedPackage');
      if (pp.package.packageType !== 'PT' || !pp.trainer) throw E.PACKAGE_NOT_VALID();

      const slot = await repo.findScheduleSlot(tx, workScheduleId, timeSlotId);
      if (!slot) throw notFound('workSchedule');
      const details = [];
      if (slot.EmployeeID !== pp.trainer.trainerId) {
        details.push({ field: 'workScheduleId', code: 'NOT_ASSIGNED_TRAINER', message: 'The work schedule belongs to another trainer (PT-02).' });
      }
      if (!slot.InsideShift) {
        details.push({ field: 'timeSlotId', code: 'OUTSIDE_SHIFT', message: 'The time slot is not inside the shift of the work schedule (PT-02).' });
      }
      if (details.length) throw validation(details);
      if (slot.Status !== 'Scheduled') throw E.WORK_SCHEDULE_NOT_SCHEDULED();
      if (slot.HasStarted) throw E.SLOT_ALREADY_STARTED();

      const workDate = toIsoDate(slot.WorkDate);
      if (workDate < pp.startDate || workDate > pp.endDate) throw E.PACKAGE_NOT_VALID();
      if (pp.remainingSessions <= 0) throw E.NO_SESSIONS_LEFT();
      if (await repo.isSlotTaken(tx, workScheduleId, timeSlotId)) throw E.PT_SLOT_TAKEN();
      if (await repo.memberHasOverlap(tx, user.personId, workDate, timeSlotId)) throw E.MEMBER_SLOT_OVERLAP();

      const appointmentId = await repo.insertAppointment(tx, { purchasedPackageId, workScheduleId, timeSlotId });
      return repo.findAppointment(tx, appointmentId);
    },
    { isolation: 'SERIALIZABLE' },
  );
}

// ---------------------------------------------------------------- UC 2.12, 2.13: cancellation

/** POST /pt-appointments/{id}/cancel - Member or PT, before the start time (PT-06). */
async function cancel(appointmentId, user) {
  return run(async (tx) => {
    const a = await loadForAction(tx, appointmentId, user);
    if (a.status !== 'BOOKED') throw E.APPOINTMENT_STATE_INVALID();
    if (a.hasStarted) throw E.CANCEL_WINDOW_PASSED();
    if (!(await repo.cancelAppointment(tx, appointmentId, user.role === 'PT' ? 'PT' : 'MEMBER'))) throw E.APPOINTMENT_STATE_INVALID();
    return forViewer(await repo.findAppointment(tx, appointmentId), user);
  });
}

/** POST /pt-appointments/{id}/no-show - Receptionist of the session's branch, after the start time (PT-06). */
async function noShow(appointmentId, absentParty, user) {
  return run(async (tx) => {
    const a = await loadForAction(tx, appointmentId, user);
    if (a.status !== 'BOOKED') throw E.APPOINTMENT_STATE_INVALID();
    if (!a.hasStarted) throw E.APPOINTMENT_NOT_STARTED();
    if (!(await repo.cancelAppointment(tx, appointmentId, 'RECEPTIONIST'))) throw E.APPOINTMENT_STATE_INVALID();
    // absentParty is only echoed: the design stores who cancelled, not who was absent.
    return { ...forViewer(await repo.findAppointment(tx, appointmentId), user), absentParty };
  });
}

// ---------------------------------------------------------------- UC 2.17: completion

/** POST /pt-appointments/{id}/complete - the PT of the session, after it ends, once (PT-07). */
async function complete(appointmentId, user) {
  return run(async (tx) => {
    const a = await loadForAction(tx, appointmentId, user);
    if (a.status !== 'BOOKED') throw E.APPOINTMENT_STATE_INVALID();
    if (!a.hasEnded) throw E.SESSION_NOT_ENDED();
    const pt = await repo.findEmployee(tx, user.personId);
    if (pt.SessionCommission == null) throw E.NO_SESSION_COMMISSION();
    if (!(await repo.completeAppointment(tx, appointmentId, user.personId))) throw E.APPOINTMENT_STATE_INVALID();
    return repo.findAppointment(tx, appointmentId);
  });
}

// ---------------------------------------------------------------- UC 2.18, 2.19: rating

/** POST /pt-appointments/{id}/rating - the member of a completed session, once, 1-5 (PT-09). */
async function rate(appointmentId, rating, user) {
  return run(async (tx) => {
    const a = await loadForAction(tx, appointmentId, user);
    if (a.status !== 'COMPLETED') throw E.NOT_COMPLETED();
    if (a.rating != null) throw E.ALREADY_RATED();
    if (!(await repo.rateAppointment(tx, appointmentId, rating))) throw E.ALREADY_RATED();
    return { appointmentId, rating };
  });
}

/** GET /pt-ratings - PT (own), BM (branch), ADM. */
async function listRatings(q, user) {
  const f = { ...q };
  if (user.role === 'PT') {
    if (f.trainerId && f.trainerId !== user.personId) throw forbidden();
    f.trainerId = user.personId;
  }
  if (user.role === 'BRANCH_MANAGER') {
    if (f.branchId && f.branchId !== user.branchId) throw branchScopeViolation();
    f.branchId = user.branchId;
  }
  const page = await repo.listRatings(null, f, offsetOf(q));
  return { data: page.items, meta: buildMeta(q, page.totalItems) };
}

// ---------------------------------------------------------------- UC 2.14, 2.15: lists

/** GET /pt-appointments - MEM own, PT own, REC / BM own branch, ADM all. */
async function list(q, user) {
  const f = { ...q };
  if (user.role === 'MEMBER') {
    if (f.memberId && f.memberId !== user.personId) throw forbidden();
    f.memberId = user.personId;
  } else if (user.role === 'PT') {
    if (f.trainerId && f.trainerId !== user.personId) throw forbidden();
    f.trainerId = user.personId;
  } else if (user.role === 'RECEPTIONIST' || user.role === 'BRANCH_MANAGER') {
    if (f.branchId && f.branchId !== user.branchId) throw branchScopeViolation();
    f.branchId = user.branchId;
  }
  const page = await repo.listAppointments(null, f, offsetOf(q));
  return { data: page.items.map((a) => forViewer(a, user)), meta: buildMeta(q, page.totalItems) };
}

async function get(appointmentId, user) {
  const a = await repo.findAppointment(null, appointmentId);
  if (!a || !canSee(a, user)) throw notFound('ptAppointment');
  return forViewer(a, user);
}

/** GET /pt-trainers?branchId - REC / BM: own branch; ADM: any branch or all. */
async function listTrainers({ branchId }, user) {
  let b = branchId;
  if (user.role === 'RECEPTIONIST' || user.role === 'BRANCH_MANAGER') {
    if (b && b !== user.branchId) throw branchScopeViolation();
    b = user.branchId;
  }
  return repo.findTrainers(null, b);
}

// ---------------------------------------------------------------- UC 2.10: PT reassignment (PT-10)

/** Rules shared by the preview and the reassignment. Returns the purchased package. */
async function checkReassignment(executor, pp, trainerId, user) {
  if (!pp) throw notFound('purchasedPackage');
  if (pp.package.packageType !== 'PT' || pp.state === 'EXPIRED') throw E.PACKAGE_NOT_USABLE();
  // A Branch Manager handles the packages whose current PT works at their branch.
  if (user.role === 'BRANCH_MANAGER' && pp.trainer?.branchId !== user.branchId) throw branchScopeViolation();

  const pt = await repo.findEmployee(executor, trainerId);
  const eligible =
    pt &&
    pt.Role === 'PT' &&
    pt.Status === 'Working' &&
    pt.EmployeeID !== pp.trainer?.trainerId &&
    (user.role !== 'BRANCH_MANAGER' || pt.BranchID === user.branchId);
  if (!eligible) throw E.TRAINER_NOT_ELIGIBLE();
  return pp;
}

/** POST /purchased-packages/{id}/reassignment-preview - what the change would cancel. */
async function previewReassignment(purchasedPackageId, trainerId, user) {
  const pp = await membership.get(purchasedPackageId, user);
  await checkReassignment(null, pp, trainerId, user);
  const booked = await repo.findBookedWithOtherTrainer(null, purchasedPackageId, trainerId);
  return { purchasedPackageId, newTrainerId: trainerId, bookedAppointments: booked, sessionsToReturn: booked.length };
}

/** POST /purchased-packages/{id}/reassign-trainer - one transaction (PT-10). */
async function reassignTrainer(purchasedPackageId, trainerId, user) {
  return run(async (tx) => {
    const pp = await membership.getForUpdate(tx, purchasedPackageId);
    await checkReassignment(tx, pp, trainerId, user);
    const cancelled = await repo.reassignTrainer(tx, purchasedPackageId, trainerId);
    const updated = await membership.getForUpdate(tx, purchasedPackageId);
    return { purchasedPackage: updated, cancelledAppointments: cancelled, returnedSessions: cancelled };
  });
}

// ---------------------------------------------------------------- commission data (PT-07, PT-08) for S3-15

/**
 * Commission of a month ('yyyy-MM'), one line per completed session with the stored commission amount
 * and the branch of the session, plus totals by branch. Used by GET /pt-commissions and GET /salary-report.
 */
async function getCommission({ month, trainerId, branchId }) {
  const [year, m] = month.split('-').map(Number);
  const lines = await repo.findCommissionLines(null, { year, month: m, trainerId, branchId });
  const byBranch = new Map();
  for (const l of lines) {
    const key = `${l.trainer.trainerId}:${l.branch.branchId}`;
    const t = byBranch.get(key) || { trainer: l.trainer, branch: l.branch, sessions: 0, total: 0 };
    t.sessions += 1;
    t.total += l.commissionAmount;
    byBranch.set(key, t);
  }
  return { month, lines, totalsByBranch: [...byBranch.values()], total: lines.reduce((s, l) => s + l.commissionAmount, 0) };
}

module.exports = {
  availableSlots,
  book,
  cancel,
  noShow,
  complete,
  rate,
  listRatings,
  list,
  get,
  listTrainers,
  previewReassignment,
  reassignTrainer,
  getCommission,
  translateDbError,
};
