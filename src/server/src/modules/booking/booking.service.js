'use strict';
// PT booking (UC 2.11-2.15, 2.17-2.19, 2.47-2.49; PT-01 to PT-10, REQ-01 to REQ-06, PLN-01 to PLN-04, PKG-05).
//
// A PT package has no assigned PT: for each session the member books any working PT who has a free slot (PT-01).
// A package holds at most 3 appointments (Booked, Completed, NoShow) plus Pending requests in a week and 1 on a
// day, and only one Booked appointment until its training plan is uploaded (PT-02, REQ-03, PLN-02).
//
// Every change runs in ONE transaction: the service checks each rule and throws the error code of the API
// Contract; the database triggers are the safety net, and translateDbError() turns their errors into the same codes.
const fs = require('node:fs');
const unitOfWork = require('../../db/unitOfWork');
const { offsetOf, buildMeta } = require('../../shared/pagination');
const { toIsoDate } = require('../../shared/dates');
const { msg, notFound, conflict, forbidden, validation, branchScopeViolation } = require('../../shared/errors');
const membershipService = require('../membership/membership.service');
const membershipRepository = require('../membership/membership.repository');
const bookingRepository = require('./booking.repository');
const freedSlots = require('./freedSlots');
const trainingPlans = require('./trainingPlans');

const WEEK_LIMIT = 3;
const DAY_LIMIT = 1;

// ---------- Error codes of the API Contract (Table 17) ----------

// Messages of each error code: [Vietnamese, English].
const ERROR_MESSAGES = {
  PT_SLOT_TAKEN: ['Khung giờ này của PT vừa có người đặt.', 'The trainer is already booked in this time slot.'],
  MEMBER_SLOT_OVERLAP: ['Bạn đã có một buổi tập khác trong khung giờ này.', 'You already have another session in this time slot.'],
  NO_SESSIONS_LEFT: ['Gói PT đã hết buổi.', 'The PT package has no sessions left.'],
  PACKAGE_NOT_VALID: ['Gói PT không còn hiệu lực vào ngày này.', 'The PT package is not valid on this date.'],
  WORK_SCHEDULE_NOT_SCHEDULED: ['Lịch làm của PT đã bị hủy.', 'The work schedule of the trainer is no longer scheduled.'],
  SLOT_ALREADY_STARTED: ['Khung giờ đã bắt đầu.', 'The time slot has already started.'],
  WEEKLY_LIMIT_REACHED: ['Gói đã có 3 buổi hoặc yêu cầu trong tuần này.', 'The package already has 3 sessions or requests this week.'],
  DAILY_LIMIT_REACHED: ['Gói đã có 1 buổi hoặc yêu cầu trong ngày này.', 'The package already has a session or request on this day.'],
  TRAINING_PLAN_REQUIRED: [
    'Gói chưa có giáo án: chỉ được 1 buổi đánh giá cho tới khi PT tải giáo án lên.',
    'The package has no training plan yet: only the assessment session is allowed until the PT uploads the plan.',
  ],
  TRAINER_NOT_WORKING: ['PT này không còn làm việc.', 'This trainer is no longer working.'],
  CANCEL_WINDOW_PASSED: ['Đã qua giờ bắt đầu; lễ tân sẽ ghi nhận vắng mặt.', 'The start time has passed; the receptionist records the absence.'],
  APPOINTMENT_STATE_INVALID: ['Lịch hẹn không ở trạng thái phù hợp.', 'The appointment is not in a state that allows this.'],
  APPOINTMENT_NOT_STARTED: ['Buổi tập chưa bắt đầu.', 'The session has not started yet.'],
  SESSION_NOT_ENDED: ['Buổi tập chưa kết thúc.', 'The session has not ended yet.'],
  NO_SESSION_COMMISSION: ['PT chưa có hoa hồng mỗi buổi.', 'The trainer has no session commission yet.'],
  NOT_COMPLETED: ['Chỉ đánh giá được buổi đã hoàn thành.', 'Only a completed session can be rated.'],
  ALREADY_RATED: ['Buổi tập đã được đánh giá.', 'The session has already been rated.'],
  PT_SLOT_AVAILABLE: ['Đang có PT trống ở khung giờ này, hãy đặt lịch luôn.', 'A trainer is free in this time slot: book it instead.'],
  DUPLICATE_REQUEST: ['Bạn đã gửi yêu cầu cho khung giờ này.', 'You already requested this time slot.'],
  REQUEST_STATE_INVALID: ['Yêu cầu đã được đóng.', 'The request is already closed.'],
  NOT_A_PT_PACKAGE: ['Đây không phải gói PT.', 'This is not a PT package.'],
  PLAN_UPLOAD_NOT_ALLOWED: [
    'Chỉ PT đã dạy gói này, hoặc đang dạy buổi đánh giá, mới tải giáo án lên được.',
    'Only a PT who has taught this package, or is teaching its assessment session, can upload the plan.',
  ],
};

// Makes the 409 error of a code, for example bookingError('PT_SLOT_TAKEN').
function bookingError(code) {
  const messages = ERROR_MESSAGES[code];
  return conflict(code, msg(messages[0], messages[1]));
}

// SQL Server error numbers (unique indexes, triggers of 03-integrity-triggers.sql) -> error codes.
const DB_ERROR_CODES = {
  2601: 'PT_SLOT_TAKEN',
  2627: 'PT_SLOT_TAKEN',
  50041: 'TRAINER_NOT_WORKING',
  50042: 'WORK_SCHEDULE_NOT_SCHEDULED',
  50044: 'PACKAGE_NOT_VALID',
  50045: 'NO_SESSIONS_LEFT',
  50047: 'APPOINTMENT_STATE_INVALID',
  50048: 'ALREADY_RATED',
  50049: 'WEEKLY_LIMIT_REACHED', // the trigger checks the week and the day together; the service tells them apart first
  50081: 'TRAINING_PLAN_REQUIRED',
  50082: 'TRAINING_PLAN_REQUIRED',
  50083: 'MEMBER_SLOT_OVERLAP',
  50085: 'PACKAGE_NOT_VALID',
  50086: 'REQUEST_STATE_INVALID',
};

// Turns a database error into the matching contract error. Other errors are returned unchanged.
function translateDbError(err) {
  const code = err ? DB_ERROR_CODES[err.dbNumber] : undefined;
  if (code) {
    return bookingError(code);
  }
  return err;
}

// Runs work(tx) in a transaction and translates the database errors.
async function runInTransaction(work, options) {
  try {
    return await unitOfWork.withTransaction(work, options);
  } catch (err) {
    throw translateDbError(err);
  }
}

// ---------- Who may see what ----------

// The commission is shown only to the PT of the session and the Admin (salary data, Table 11).
function hideCommissionFor(appointment, user) {
  if (user.role === 'PT' || user.role === 'ADMIN') {
    return appointment;
  }
  return { ...appointment, commissionAmount: undefined };
}

// May the user see this appointment? (Outside the scope the API answers 404.)
function canSee(appointment, user) {
  if (user.role === 'MEMBER') {
    return appointment.member.memberId === user.personId;
  }
  if (user.role === 'PT') {
    return appointment.trainer.trainerId === user.personId;
  }
  if (user.role === 'RECEPTIONIST' || user.role === 'BRANCH_MANAGER') {
    return appointment.branch.branchId === user.branchId;
  }
  return true; // Admin
}

// List filters of one person: they may only ask for their own rows (field = 'memberId' or 'trainerId').
function onlyOwn(filters, field, user) {
  if (filters[field] && filters[field] !== user.personId) {
    throw forbidden();
  }
  filters[field] = user.personId;
}

// List filters of a branch employee: they may only ask for their own branch.
function onlyOwnBranch(filters, user) {
  if (filters.branchId && filters.branchId !== user.branchId) {
    throw branchScopeViolation();
  }
  filters.branchId = user.branchId;
}

// Reads and locks an appointment before a change, and checks that the user may change it.
async function loadForAction(tx, appointmentId, user) {
  const appointment = await bookingRepository.findAppointment(tx, appointmentId, true);
  if (!appointment) {
    throw notFound('ptAppointment');
  }
  // A Receptionist of another branch gets 403; members and PTs never learn that it exists (404).
  if (user.role === 'RECEPTIONIST' && appointment.branch.branchId !== user.branchId) {
    throw branchScopeViolation();
  }
  if (!canSee(appointment, user)) {
    throw notFound('ptAppointment');
  }
  return appointment;
}

// The member's own PT package, valid on the date (PT-02, REQ-02). pkg comes from membershipService.
function checkPackageForDate(pkg, user, onDate) {
  if (!pkg || pkg.member.memberId !== user.personId) {
    throw notFound('purchasedPackage');
  }
  if (pkg.package.packageType !== 'PT') {
    throw bookingError('NOT_A_PT_PACKAGE');
  }
  if (onDate < pkg.startDate || onDate > pkg.endDate) {
    throw bookingError('PACKAGE_NOT_VALID');
  }
  if (pkg.remainingSessions <= 0) {
    throw bookingError('NO_SESSIONS_LEFT');
  }
}

// The weekly and daily limits (PT-02, REQ-03).
function checkLimits(activity) {
  if (activity.weekCount >= WEEK_LIMIT) {
    throw bookingError('WEEKLY_LIMIT_REACHED');
  }
  if (activity.dayCount >= DAY_LIMIT) {
    throw bookingError('DAILY_LIMIT_REACHED');
  }
}

// ---------- UC 2.11: free slots and booking ----------

// GET /purchased-packages/{id}/available-slots?date=&branchId=&trainerId= (the member's own PT package)
// Returns the free slots of every working PT, and the counters of the package for the week and the day.
async function availableSlots(purchasedPackageId, query, user) {
  const pkg = await membershipService.get(purchasedPackageId, user);
  checkPackageForDate(pkg, user, query.date);

  const activity = await bookingRepository.packageActivity(null, purchasedPackageId, query.date);
  const slots = await bookingRepository.findFreeSlots(null, query);
  return {
    weekCount: activity.weekCount,
    dayCount: activity.dayCount,
    isWeekLimitReached: activity.weekCount >= WEEK_LIMIT,
    isDayLimitReached: activity.dayCount >= DAY_LIMIT,
    hasTrainingPlan: pkg.hasTrainingPlan,
    slots: slots,
  };
}

// POST /pt-appointments: books one session with any working PT (PT-01 to PT-03, PLN-02, REQ-05, PKG-05).
async function book(body, user) {
  const purchasedPackageId = body.purchasedPackageId;
  const workScheduleId = body.workScheduleId;
  const timeSlotId = body.timeSlotId;

  return runInTransaction(async function (tx) {
    // Lock the work schedule FIRST: a second booking of the same slot then waits here holding no other lock.
    // With the package read first, its range locks (SERIALIZABLE) block the insert of the first booking: deadlock, 503.
    const slot = await bookingRepository.findScheduleSlot(tx, workScheduleId, timeSlotId);
    const pkg = await membershipService.getForUpdate(tx, purchasedPackageId);
    if (!slot) {
      throw notFound('workSchedule');
    }
    const workDate = toIsoDate(slot.WorkDate);
    checkPackageForDate(pkg, user, workDate);

    // The work schedule must be of a working PT, Scheduled, and the time slot inside its shift (PT-02).
    if (slot.Role !== 'PT') {
      throw validation([{ field: 'workScheduleId', code: 'NOT_A_PT', message: msg('Lịch làm việc này không phải của PT (PT-01).', 'The work schedule is not of a PT (PT-01).') }]);
    }
    if (!slot.InsideShift) {
      throw validation([{ field: 'timeSlotId', code: 'OUTSIDE_SHIFT', message: msg('Khung giờ không nằm trong ca của lịch làm việc (PT-02).', 'The time slot is not inside the shift of the work schedule (PT-02).') }]);
    }
    if (slot.EmployeeStatus !== 'Working') {
      throw bookingError('TRAINER_NOT_WORKING');
    }
    if (slot.Status !== 'Scheduled') {
      throw bookingError('WORK_SCHEDULE_NOT_SCHEDULED');
    }
    if (slot.HasStarted) {
      throw bookingError('SLOT_ALREADY_STARTED');
    }

    // PLN-02: until the plan is uploaded, only the assessment session can be Booked.
    if (!pkg.hasTrainingPlan && pkg.bookedSessions >= 1) {
      throw bookingError('TRAINING_PLAN_REQUIRED');
    }
    if (await bookingRepository.isSlotTaken(tx, workScheduleId, timeSlotId)) {
      throw bookingError('PT_SLOT_TAKEN');
    }
    if (await bookingRepository.memberHasOverlap(tx, user.personId, workDate, timeSlotId)) {
      throw bookingError('MEMBER_SLOT_OVERLAP');
    }

    // Booking closes the member's Pending request for this date and slot (REQ-05). It is closed first,
    // so it is not counted twice in the limits.
    const closedRequestId = await bookingRepository.closeMatchingRequest(tx, purchasedPackageId, workDate, timeSlotId);
    checkLimits(await bookingRepository.packageActivity(tx, purchasedPackageId, workDate));

    const appointmentId = await bookingRepository.insertAppointment(tx, {
      purchasedPackageId: purchasedPackageId,
      workScheduleId: workScheduleId,
      timeSlotId: timeSlotId,
    });
    const appointment = await bookingRepository.findAppointment(tx, appointmentId, false);
    return { ...appointment, closedRequestId: closedRequestId };
  }, { isolation: 'SERIALIZABLE' });
}

// ---------- UC 2.12, 2.13: cancellation and absence ----------

// POST /pt-appointments/{id}/cancel: the Member or the PT, before the start time (PT-06).
// The freed slot is sent to the members with a matching Pending request (REQ-05).
async function cancel(appointmentId, user) {
  const result = await runInTransaction(async function (tx) {
    const appointment = await loadForAction(tx, appointmentId, user);
    if (appointment.status !== 'BOOKED') {
      throw bookingError('APPOINTMENT_STATE_INVALID');
    }
    if (appointment.hasStarted) {
      throw bookingError('CANCEL_WINDOW_PASSED');
    }
    const cancelledBy = user.role === 'PT' ? 'PT' : 'MEMBER';
    const done = await bookingRepository.cancelAppointment(tx, appointmentId, cancelledBy);
    if (!done) {
      throw bookingError('APPOINTMENT_STATE_INVALID');
    }
    return bookingRepository.findAppointment(tx, appointmentId, false);
  });
  // Queued only after the commit: a rolled-back cancellation frees nothing.
  freedSlots.queueFreedSlot({
    date: result.date,
    timeSlotId: result.timeSlot.timeSlotId,
    branchId: result.branch.branchId,
    trainerName: result.trainer.fullName,
    branchName: result.branch.branchName,
  });
  return hideCommissionFor(result, user);
}

// POST /pt-appointments/{id}/absence: the Receptionist of the session's branch, after the start time (PT-06).
//   absentParty MEMBER -> NoShow, the session is lost;  PT -> Cancelled by the Receptionist, the session is returned.
async function recordAbsence(appointmentId, absentParty, user) {
  return runInTransaction(async function (tx) {
    const appointment = await loadForAction(tx, appointmentId, user);
    if (appointment.status !== 'BOOKED') {
      throw bookingError('APPOINTMENT_STATE_INVALID');
    }
    if (!appointment.hasStarted) {
      throw bookingError('APPOINTMENT_NOT_STARTED');
    }
    let done;
    if (absentParty === 'MEMBER') {
      done = await bookingRepository.markNoShow(tx, appointmentId);
    } else {
      done = await bookingRepository.cancelAppointment(tx, appointmentId, 'RECEPTIONIST');
    }
    if (!done) {
      throw bookingError('APPOINTMENT_STATE_INVALID');
    }
    const updated = await bookingRepository.findAppointment(tx, appointmentId, false);
    return hideCommissionFor(updated, user);
  });
}

// ---------- UC 2.17: completion ----------

// POST /pt-appointments/{id}/complete: the PT of the session, after it ends, once, with an optional note (PT-07).
// The assessment session needs the training plan first (PLN-03).
async function complete(appointmentId, note, user) {
  return runInTransaction(async function (tx) {
    const appointment = await loadForAction(tx, appointmentId, user);
    if (appointment.status !== 'BOOKED') {
      throw bookingError('APPOINTMENT_STATE_INVALID');
    }
    if (!appointment.hasEnded) {
      throw bookingError('SESSION_NOT_ENDED');
    }
    const trainer = await bookingRepository.findEmployee(tx, user.personId);
    if (trainer.SessionCommission === null || trainer.SessionCommission === undefined) {
      throw bookingError('NO_SESSION_COMMISSION');
    }
    const planKey = await membershipRepository.findPlanKey(tx, appointment.purchasedPackageId);
    if (!planKey) {
      throw bookingError('TRAINING_PLAN_REQUIRED');
    }
    const done = await bookingRepository.completeAppointment(tx, appointmentId, user.personId, note);
    if (!done) {
      throw bookingError('APPOINTMENT_STATE_INVALID');
    }
    return bookingRepository.findAppointment(tx, appointmentId, false);
  });
}

// ---------- UC 2.49: training plan ----------

// Where the client downloads a plan (the file is served only through the API, after the access check).
function planUrlOf(purchasedPackageId, planKey) {
  if (!planKey) {
    return null;
  }
  return '/api/v1/purchased-packages/' + purchasedPackageId + '/training-plan/file';
}

// Who may read a plan: the member of the package, a PT who taught or is booked to teach it, and the Admin.
// The Branch Manager may not (the route refuses BRANCH_MANAGER).
async function checkPlanReader(purchasedPackageId, user) {
  const pkg = await membershipService.get(purchasedPackageId, user); // checks MEMBER and PT scope (404)
  if (pkg.package.packageType !== 'PT') {
    throw bookingError('NOT_A_PT_PACKAGE');
  }
  return pkg;
}

// GET /purchased-packages/{id}/training-plan: the plan link and the notes of the completed sessions (PT-10).
async function getTrainingPlan(purchasedPackageId, user) {
  await checkPlanReader(purchasedPackageId, user);
  const planKey = await membershipRepository.findPlanKey(null, purchasedPackageId);
  const sessionNotes = await bookingRepository.findSessionNotes(null, purchasedPackageId);
  return { planUrl: planUrlOf(purchasedPackageId, planKey), sessionNotes: sessionNotes };
}

// GET /purchased-packages/{id}/training-plan/file: the path of the PDF to send.
async function getTrainingPlanFile(purchasedPackageId, user) {
  await checkPlanReader(purchasedPackageId, user);
  const planKey = await membershipRepository.findPlanKey(null, purchasedPackageId);
  const filePath = planKey ? trainingPlans.filePath(planKey) : null;
  if (!filePath || !fs.existsSync(filePath)) {
    throw notFound('trainingPlan');
  }
  return filePath;
}

// PUT /purchased-packages/{id}/training-plan: a PT who has taught the package, or whose assessment session
// with it has started, uploads or replaces the plan (PLN-01, PLN-03, PLN-04).
async function uploadTrainingPlan(purchasedPackageId, file, user) {
  const pkg = await membershipRepository.findById(null, purchasedPackageId, null);
  if (!pkg) {
    throw notFound('purchasedPackage');
  }
  if (pkg.package.packageType !== 'PT') {
    throw bookingError('NOT_A_PT_PACKAGE');
  }
  const activity = await membershipRepository.trainerActivity(null, purchasedPackageId, user.personId);
  if (!activity.taught && !activity.started) {
    throw bookingError('PLAN_UPLOAD_NOT_ALLOWED');
  }
  const planKey = await trainingPlans.save(file);
  await membershipRepository.setPlanKey(null, purchasedPackageId, planKey);
  // shortcut: the old file of a replaced plan is kept on disk — upgrade path: delete it after the update.
  return { planUrl: planUrlOf(purchasedPackageId, planKey) };
}

// ---------- UC 2.47: booking requests ----------

// POST /pt-booking-requests: when no PT is free on a date and time slot (REQ-01 to REQ-04).
async function createRequest(body, user) {
  return runInTransaction(async function (tx) {
    const pkg = await membershipService.getForUpdate(tx, body.purchasedPackageId);
    checkPackageForDate(pkg, user, body.requestedDate);

    const timeSlot = await bookingRepository.findTimeSlot(tx, body.timeSlotId, body.requestedDate);
    if (!timeSlot) {
      throw notFound('timeSlot');
    }
    if (timeSlot.HasStarted) {
      throw bookingError('SLOT_ALREADY_STARTED');
    }

    // REQ-01: only when no working PT (at the chosen branch) is free then.
    const freeSlots = await bookingRepository.findFreeSlots(tx, { date: body.requestedDate, branchId: body.branchId });
    const isFree = freeSlots.some((slot) => slot.timeSlot.timeSlotId === body.timeSlotId);
    if (isFree) {
      throw bookingError('PT_SLOT_AVAILABLE');
    }
    if (await bookingRepository.hasPendingRequest(tx, body.purchasedPackageId, body.requestedDate, body.timeSlotId)) {
      throw bookingError('DUPLICATE_REQUEST');
    }
    checkLimits(await bookingRepository.packageActivity(tx, body.purchasedPackageId, body.requestedDate));

    const requestId = await bookingRepository.insertRequest(tx, body);
    return bookingRepository.findRequest(tx, requestId);
  }, { isolation: 'SERIALIZABLE' });
}

// May the user see or close this request? Member: own; Branch Manager: their branch or no branch; Admin: all.
function canSeeRequest(request, user) {
  if (user.role === 'MEMBER') {
    return request.member.memberId === user.personId;
  }
  if (user.role === 'BRANCH_MANAGER') {
    return !request.branch || request.branch.branchId === user.branchId;
  }
  return user.role === 'ADMIN';
}

// POST /pt-booking-requests/{id}/close (REQ-06)
async function closeRequest(requestId, user) {
  return runInTransaction(async function (tx) {
    const request = await bookingRepository.findRequest(tx, requestId);
    if (!request || !canSeeRequest(request, user)) {
      throw notFound('bookingRequest');
    }
    const done = await bookingRepository.closeRequest(tx, requestId);
    if (!done) {
      throw bookingError('REQUEST_STATE_INVALID');
    }
    return bookingRepository.findRequest(tx, requestId);
  });
}

// GET /pt-booking-requests (Member: own; Branch Manager: their branch or no branch; Admin: all)
async function listRequests(query, user) {
  const filters = { ...query };
  if (user.role === 'MEMBER') {
    filters.memberId = user.personId;
  }
  if (user.role === 'BRANCH_MANAGER') {
    onlyOwnBranch(filters, user);
  }
  const page = await bookingRepository.listRequests(null, filters, offsetOf(query));
  return { data: page.items, meta: buildMeta(query, page.totalItems) };
}

// ---------- UC 2.18, 2.19: rating ----------

// POST /pt-appointments/{id}/rating: the member of a completed session, once, 1 to 5 (PT-09).
async function rate(appointmentId, rating, user) {
  return runInTransaction(async function (tx) {
    const appointment = await loadForAction(tx, appointmentId, user);
    if (appointment.status !== 'COMPLETED') {
      throw bookingError('NOT_COMPLETED');
    }
    // The UPDATE changes nothing when the session is already rated.
    const done = await bookingRepository.rateAppointment(tx, appointmentId, rating);
    if (!done) {
      throw bookingError('ALREADY_RATED');
    }
    return { appointmentId: appointmentId, rating: rating };
  });
}

// GET /pt-ratings: PT (own), BM (own branch), Admin (all).
async function listRatings(query, user) {
  const filters = { ...query };
  if (user.role === 'PT') {
    onlyOwn(filters, 'trainerId', user);
  }
  if (user.role === 'BRANCH_MANAGER') {
    onlyOwnBranch(filters, user);
  }
  const page = await bookingRepository.listRatings(null, filters, offsetOf(query));
  return { data: page.items, meta: buildMeta(query, page.totalItems) };
}

// ---------- UC 2.14, 2.15: lists ----------

// GET /pt-appointments: Member own, PT own, REC / BM own branch, Admin all.
async function list(query, user) {
  const filters = { ...query };
  if (user.role === 'MEMBER') {
    onlyOwn(filters, 'memberId', user);
  } else if (user.role === 'PT') {
    onlyOwn(filters, 'trainerId', user);
  } else if (user.role === 'RECEPTIONIST' || user.role === 'BRANCH_MANAGER') {
    onlyOwnBranch(filters, user);
  }
  const page = await bookingRepository.listAppointments(null, filters, offsetOf(query));
  const data = page.items.map((appointment) => hideCommissionFor(appointment, user));
  return { data: data, meta: buildMeta(query, page.totalItems) };
}

// GET /pt-appointments/{id}
async function get(appointmentId, user) {
  const appointment = await bookingRepository.findAppointment(null, appointmentId, false);
  if (!appointment || !canSee(appointment, user)) {
    throw notFound('ptAppointment');
  }
  return hideCommissionFor(appointment, user);
}

// GET /pt-trainers?branchId= : the working PTs, to filter the free slots. Any branch for every role.
async function listTrainers(query) {
  return bookingRepository.findTrainers(null, query.branchId);
}

// GET /time-slots
async function listTimeSlots() {
  return bookingRepository.listTimeSlots(null);
}

// ---------- Commission data (PT-07, PT-08), used by the salary report ----------

// The commission of a month ('yyyy-MM'): one line per completed session with its commission and the branch
// of the session, and the totals of each trainer at each branch.
async function getCommission(filters) {
  const parts = filters.month.split('-');
  const lines = await bookingRepository.findCommissionLines(null, {
    year: Number(parts[0]),
    month: Number(parts[1]),
    trainerId: filters.trainerId,
    branchId: filters.branchId,
  });

  const totalsByBranch = [];
  let total = 0;
  for (const line of lines) {
    let entry = totalsByBranch.find(
      (t) => t.trainer.trainerId === line.trainer.trainerId && t.branch.branchId === line.branch.branchId,
    );
    if (!entry) {
      entry = { trainer: line.trainer, branch: line.branch, sessions: 0, total: 0 };
      totalsByBranch.push(entry);
    }
    entry.sessions = entry.sessions + 1;
    entry.total = entry.total + line.commissionAmount;
    total = total + line.commissionAmount;
  }
  return { month: filters.month, lines: lines, totalsByBranch: totalsByBranch, total: total };
}

module.exports = {
  availableSlots,
  book,
  cancel,
  recordAbsence,
  complete,
  getTrainingPlan,
  getTrainingPlanFile,
  uploadTrainingPlan,
  createRequest,
  closeRequest,
  listRequests,
  rate,
  listRatings,
  list,
  get,
  listTrainers,
  listTimeSlots,
  getCommission,
  translateDbError,
};
