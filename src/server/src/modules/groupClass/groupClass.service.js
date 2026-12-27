'use strict';
// Group classes (UC 2.10, 2.42 to 2.46; GRP-01 to GRP-11; API Contract v1.2, Table 25).
//
// The Admin manages the categories and classes. A Branch Manager (or the Admin) creates the sessions of a branch
// with an Instructor, a date, a time slot and a capacity; the branch of a session is the branch of the
// instructor's assignment on that date. A member registers with a GroupClass package valid on the session date;
// there is no quota. Registration locks the session row before counting, so the Registered places never exceed
// the capacity (GRP-09), and a member never has two activities (PT or group) on the same date and time slot.
//
// Every change runs in ONE transaction: the service checks each rule and throws the error code of the contract;
// the triggers of 03-integrity-triggers.sql are the safety net, and their errors are turned into the same codes.
const unitOfWork = require('../../db/unitOfWork');
const { offsetOf, buildMeta } = require('../../shared/pagination');
const { toTime } = require('../../shared/dates');
const logger = require('../../shared/logger');
const { msg, notFound, conflict, forbidden, validation, branchScopeViolation } = require('../../shared/errors');
const membershipRepository = require('../membership/membership.repository');
const mailService = require('../identity/mailService');
const repository = require('./groupClass.repository');

// ---------- Error codes of the API Contract (Table 25) ----------

// Messages of each error code: [Vietnamese, English].
const ERROR_MESSAGES = {
  DUPLICATE_VALUE: ['Tên này đã được sử dụng.', 'The name is already used.'],
  IN_USE: ['Đang được sử dụng nên không xóa được.', 'It is in use and cannot be deleted.'],
  INSTRUCTOR_NOT_ELIGIBLE: [
    'Huấn luyện viên lớp nhóm không làm việc tại chi nhánh vào ngày này.',
    'The instructor is not a working Instructor of the branch on that date.',
  ],
  INSTRUCTOR_SLOT_TAKEN: ['Huấn luyện viên đã có buổi khác trong khung giờ này.', 'The instructor already teaches in this time slot.'],
  SLOT_OUTSIDE_HOURS: ['Khung giờ nằm ngoài giờ mở cửa của chi nhánh.', 'The time slot is outside the opening hours of the branch.'],
  SLOT_ALREADY_STARTED: ['Buổi tập đã bắt đầu.', 'The session has already started.'],
  SESSION_STATE_INVALID: ['Buổi tập không ở trạng thái phù hợp.', 'The session is not in a state that allows this.'],
  SESSION_NOT_ENDED: ['Buổi tập chưa kết thúc.', 'The session has not ended yet.'],
  SESSION_FULL: ['Buổi tập đã đủ chỗ.', 'The session is full.'],
  PACKAGE_NOT_VALID: ['Cần gói lớp nhóm còn hiệu lực vào ngày của buổi tập.', 'A GroupClass package valid on the session date is needed.'],
  MEMBER_SLOT_OVERLAP: ['Bạn đã có một buổi tập khác trong khung giờ này.', 'You already have another session in this time slot.'],
  ALREADY_REGISTERED: ['Bạn đã đăng ký buổi tập này.', 'You are already registered for this session.'],
  MEMBER_ACCOUNT_DISABLED: ['Tài khoản hội viên đã bị khóa.', 'The member account is disabled.'],
  NOT_REGISTERED: ['Bạn chưa đăng ký buổi tập này.', 'You are not registered for this session.'],
};

function groupError(code) {
  const messages = ERROR_MESSAGES[code];
  return conflict(code, msg(messages[0], messages[1]));
}

// UC 2.42 AF3: 409 MEMBER_SLOT_OVERLAP that names the activity the member already has in the slot.
// details: [{ conflict: { type, groupSessionId | appointmentId, className | ptName, date, timeSlot } }]
function overlapError(overlap) {
  const time = overlap.timeSlot.startTime + '-' + overlap.timeSlot.endTime;
  const vi =
    overlap.type === 'PT_APPOINTMENT'
      ? 'Bạn đã có lịch hẹn PT với ' + overlap.ptName + ' vào ' + overlap.date + ' ' + time + '.'
      : 'Bạn đã đăng ký buổi ' + overlap.className + ' vào ' + overlap.date + ' ' + time + '.';
  const en =
    overlap.type === 'PT_APPOINTMENT'
      ? 'You already have a PT appointment with ' + overlap.ptName + ' on ' + overlap.date + ' ' + time + '.'
      : 'You are already registered for ' + overlap.className + ' on ' + overlap.date + ' ' + time + '.';
  const error = conflict('MEMBER_SLOT_OVERLAP', msg(vi, en));
  error.details = [{ conflict: overlap }];
  return error;
}

function capacityError(maxCapacity) {
  const limit = maxCapacity ? ' (' + maxCapacity + ')' : '';
  return validation([
    {
      field: 'capacity',
      code: 'OUT_OF_RANGE',
      message: msg(
        'Sức chứa phải lớn hơn 0, không vượt quá sức chứa tối đa của chi nhánh' + limit + ' và không nhỏ hơn số chỗ đã đăng ký.',
        'The capacity must be above 0, not above the maximum capacity of the branch' + limit + ' and not below the registered places.',
      ),
    },
  ]);
}

// SQL Server error numbers (unique indexes, triggers) -> error codes, per operation:
// a unique violation is the instructor's slot when a session is written, the member's slot on registration.
const SESSION_DB_ERRORS = {
  2601: 'INSTRUCTOR_SLOT_TAKEN',
  2627: 'INSTRUCTOR_SLOT_TAKEN',
  50087: 'INSTRUCTOR_NOT_ELIGIBLE',
  50088: 'SLOT_OUTSIDE_HOURS',
  50090: 'SESSION_STATE_INVALID',
};
const REGISTRATION_DB_ERRORS = {
  2601: 'MEMBER_SLOT_OVERLAP',
  2627: 'ALREADY_REGISTERED',
  50083: 'MEMBER_SLOT_OVERLAP',
  50092: 'PACKAGE_NOT_VALID',
  50093: 'MEMBER_ACCOUNT_DISABLED',
  50094: 'SESSION_STATE_INVALID',
  50095: 'SESSION_FULL',
};
const CATALOGUE_DB_ERRORS = {
  2601: 'DUPLICATE_VALUE',
  2627: 'DUPLICATE_VALUE',
  547: 'IN_USE',
};

// Runs work(tx) in a transaction and turns the database errors listed in dbErrors into contract errors.
async function runInTransaction(work, dbErrors, options) {
  try {
    return await unitOfWork.withTransaction(work, options);
  } catch (err) {
    const code = err ? dbErrors[err.dbNumber] : undefined;
    if (code) throw groupError(code);
    if (err && err.dbNumber === 50089) throw capacityError(null);
    throw err;
  }
}

// ---------- UC 2.46: categories and classes (Admin) ----------

// GET /group-class-categories
async function listCategories() {
  return repository.listCategories(null);
}

// POST /group-class-categories
async function createCategory(body) {
  return runInTransaction(async function (tx) {
    if (await repository.categoryNameTaken(tx, body.categoryName, null)) {
      throw groupError('DUPLICATE_VALUE');
    }
    const id = await repository.insertCategory(tx, body.categoryName);
    return toCategory(await repository.findCategory(tx, id));
  }, CATALOGUE_DB_ERRORS);
}

// PATCH /group-class-categories/{id}
async function renameCategory(categoryId, body) {
  return runInTransaction(async function (tx) {
    if (!(await repository.findCategory(tx, categoryId))) {
      throw notFound('groupClassCategory');
    }
    if (await repository.categoryNameTaken(tx, body.categoryName, categoryId)) {
      throw groupError('DUPLICATE_VALUE');
    }
    await repository.renameCategory(tx, categoryId, body.categoryName);
    return toCategory(await repository.findCategory(tx, categoryId));
  }, CATALOGUE_DB_ERRORS);
}

// DELETE /group-class-categories/{id}: only a category without classes (GRP-02).
async function deleteCategory(categoryId) {
  return runInTransaction(async function (tx) {
    const category = await repository.findCategory(tx, categoryId);
    if (!category) {
      throw notFound('groupClassCategory');
    }
    if (category.classCount > 0 || !(await repository.deleteCategory(tx, categoryId))) {
      throw groupError('IN_USE');
    }
  }, CATALOGUE_DB_ERRORS);
}

function toCategory(category) {
  return { groupClassCategoryId: category.groupClassCategoryId, categoryName: category.categoryName };
}

function toClass(groupClass) {
  return { groupClassId: groupClass.groupClassId, className: groupClass.className, category: groupClass.category };
}

// The category of a class must exist (422, it is a field of the body).
async function checkCategoryExists(tx, categoryId) {
  if (!(await repository.findCategory(tx, categoryId))) {
    throw validation([{ field: 'groupClassCategoryId', code: 'NOT_FOUND', message: msg('Danh mục không tồn tại.', 'The category does not exist.') }]);
  }
}

// POST /group-classes
async function createClass(body) {
  return runInTransaction(async function (tx) {
    await checkCategoryExists(tx, body.groupClassCategoryId);
    if (await repository.classNameTaken(tx, body.className, null)) {
      throw groupError('DUPLICATE_VALUE');
    }
    const id = await repository.insertClass(tx, body);
    return toClass(await repository.findClass(tx, id));
  }, CATALOGUE_DB_ERRORS);
}

// PATCH /group-classes/{id}: the name and / or the category.
async function updateClass(groupClassId, body) {
  return runInTransaction(async function (tx) {
    const current = await repository.findClass(tx, groupClassId);
    if (!current) {
      throw notFound('groupClass');
    }
    const changed = {
      className: body.className === undefined ? current.className : body.className,
      groupClassCategoryId:
        body.groupClassCategoryId === undefined ? current.category.groupClassCategoryId : body.groupClassCategoryId,
    };
    await checkCategoryExists(tx, changed.groupClassCategoryId);
    if (await repository.classNameTaken(tx, changed.className, groupClassId)) {
      throw groupError('DUPLICATE_VALUE');
    }
    await repository.updateClass(tx, groupClassId, changed);
    return toClass(await repository.findClass(tx, groupClassId));
  }, CATALOGUE_DB_ERRORS);
}

// DELETE /group-classes/{id}: only a class without sessions (GRP-02).
async function deleteClass(groupClassId) {
  return runInTransaction(async function (tx) {
    const groupClass = await repository.findClass(tx, groupClassId);
    if (!groupClass) {
      throw notFound('groupClass');
    }
    if (groupClass.sessionCount > 0 || !(await repository.deleteClass(tx, groupClassId))) {
      throw groupError('IN_USE');
    }
  }, CATALOGUE_DB_ERRORS);
}

// ---------- Who may see what ----------

// Members see the whole timetable (any branch, CHK-03); an Instructor only their own sessions (404 otherwise);
// a Receptionist or Branch Manager the sessions of their branch (403); the Admin everything.
function checkCanSee(session, user) {
  if (user.role === 'INSTRUCTOR' && session.instructor.instructorId !== user.personId) {
    throw notFound('groupSession');
  }
  if ((user.role === 'RECEPTIONIST' || user.role === 'BRANCH_MANAGER') && (!session.branch || session.branch.branchId !== user.branchId)) {
    throw branchScopeViolation();
  }
}

// Only members get their own registration status; staff get nothing in these fields.
function shapeFor(session, user) {
  if (user.role === 'MEMBER') return session;
  return { ...session, myRegistrationStatus: undefined, myPurchasedPackageId: undefined };
}

// ---------- UC 2.45: timetable ----------

// GET /group-sessions
async function listSessions(query, user) {
  const filters = { ...query };
  if (user.role === 'MEMBER') {
    filters.memberId = user.personId;
  } else {
    filters.mine = false;
  }
  if (user.role === 'INSTRUCTOR') {
    if (filters.instructorId && filters.instructorId !== user.personId) {
      throw forbidden();
    }
    filters.instructorId = user.personId;
  }
  if (user.role === 'RECEPTIONIST' || user.role === 'BRANCH_MANAGER') {
    if (filters.branchId && filters.branchId !== user.branchId) {
      throw branchScopeViolation();
    }
    filters.branchId = user.branchId;
  }
  const page = await repository.listSessions(null, filters, offsetOf(query));
  return { data: page.items.map((s) => shapeFor(s, user)), meta: buildMeta(query, page.totalItems) };
}

// GET /group-sessions/{id}: staff also get the registrations.
async function getSession(groupSessionId, user) {
  const memberId = user.role === 'MEMBER' ? user.personId : null;
  const session = await repository.findSession(null, groupSessionId, false, memberId);
  if (!session) {
    throw notFound('groupSession');
  }
  checkCanSee(session, user);
  if (user.role === 'MEMBER') {
    return session;
  }
  // UC 2.45, step 5: while the session is Scheduled the staff see only the Registered members;
  // after it is Completed or Cancelled they see every participation with its status (attendance, UC 2.44).
  const registrations = await repository.findRegistrations(null, groupSessionId, session.status === 'SCHEDULED');
  return { ...shapeFor(session, user), registrations: registrations };
}

// ---------- UC 2.10: sessions of a branch (Branch Manager, Admin) ----------

// The instructor must be a working Instructor assigned on the date, to the branch of the Branch Manager
// (GRP-03). Returns the instructor row with the branch, its hours and its maximum capacity.
async function checkInstructor(tx, instructorId, onDate, user, branchId) {
  const instructor = await repository.findInstructorOn(tx, instructorId, onDate);
  if (!instructor || instructor.Role !== 'Instructor' || instructor.Status !== 'Working' || !instructor.BranchID) {
    throw groupError('INSTRUCTOR_NOT_ELIGIBLE');
  }
  if (user.role === 'BRANCH_MANAGER' && instructor.BranchID !== user.branchId) {
    throw groupError('INSTRUCTOR_NOT_ELIGIBLE');
  }
  if (branchId && instructor.BranchID !== branchId) {
    throw groupError('INSTRUCTOR_NOT_ELIGIBLE');
  }
  return instructor;
}

// POST /group-sessions
async function createSession(body, user) {
  return runInTransaction(async function (tx) {
    const groupClass = await repository.findClass(tx, body.groupClassId);
    if (!groupClass) {
      throw validation([{ field: 'groupClassId', code: 'NOT_FOUND', message: msg('Lớp nhóm không tồn tại.', 'The group class does not exist.') }]);
    }
    const timeSlot = await repository.findTimeSlotOn(tx, body.timeSlotId, body.sessionDate);
    if (!timeSlot) {
      throw validation([{ field: 'timeSlotId', code: 'NOT_FOUND', message: msg('Khung giờ không tồn tại.', 'The time slot does not exist.') }]);
    }
    if (timeSlot.HasStarted) {
      throw groupError('SLOT_ALREADY_STARTED');
    }
    const instructor = await checkInstructor(tx, body.instructorId, body.sessionDate, user, null);
    if (toTime(timeSlot.StartTime) < toTime(instructor.OpenTime) || toTime(timeSlot.EndTime) > toTime(instructor.CloseTime)) {
      throw groupError('SLOT_OUTSIDE_HOURS');
    }
    if (body.capacity > instructor.MaxCapacity) {
      throw capacityError(instructor.MaxCapacity);
    }
    if (await repository.instructorSlotTaken(tx, body.instructorId, body.sessionDate, body.timeSlotId, null)) {
      throw groupError('INSTRUCTOR_SLOT_TAKEN');
    }
    const id = await repository.insertSession(tx, body);
    return shapeFor(await repository.findSession(tx, id, false, null), user);
  }, SESSION_DB_ERRORS, { isolation: 'SERIALIZABLE' });
}

// Reads and locks a session before a change by staff, and checks that the user may change it.
async function loadForStaff(tx, groupSessionId, user) {
  const session = await repository.findSession(tx, groupSessionId, true, null);
  if (!session) {
    throw notFound('groupSession');
  }
  checkCanSee(session, user);
  return session;
}

// POST /group-sessions/{id}/reassign: another instructor of the same branch; the registrations are kept.
async function reassign(groupSessionId, body, user) {
  return runInTransaction(async function (tx) {
    const session = await loadForStaff(tx, groupSessionId, user);
    if (session.status !== 'SCHEDULED') {
      throw groupError('SESSION_STATE_INVALID');
    }
    if (session.hasStarted) {
      throw groupError('SLOT_ALREADY_STARTED');
    }
    const branchId = session.branch ? session.branch.branchId : null;
    await checkInstructor(tx, body.instructorId, session.sessionDate, user, branchId);
    if (await repository.instructorSlotTaken(tx, body.instructorId, session.sessionDate, session.timeSlot.timeSlotId, groupSessionId)) {
      throw groupError('INSTRUCTOR_SLOT_TAKEN');
    }
    if (!(await repository.setInstructor(tx, groupSessionId, body.instructorId))) {
      throw groupError('SESSION_STATE_INVALID');
    }
    return shapeFor(await repository.findSession(tx, groupSessionId, false, null), user);
  }, SESSION_DB_ERRORS, { isolation: 'SERIALIZABLE' });
}

// POST /group-sessions/{id}/cancel: the session and all its registrations; the members get an email.
async function cancelSession(groupSessionId, user) {
  const result = await runInTransaction(async function (tx) {
    const session = await loadForStaff(tx, groupSessionId, user);
    if (session.status !== 'SCHEDULED') {
      throw groupError('SESSION_STATE_INVALID');
    }
    if (session.hasStarted) {
      throw groupError('SLOT_ALREADY_STARTED');
    }
    const contacts = await repository.findRegisteredContacts(tx, groupSessionId);
    if (!(await repository.cancelSession(tx, groupSessionId))) {
      throw groupError('SESSION_STATE_INVALID');
    }
    const updated = await repository.findSession(tx, groupSessionId, false, null);
    return { session: updated, contacts: contacts };
  }, SESSION_DB_ERRORS);

  // Sent only after the commit; a failed email does not undo the cancellation (Table 29).
  notifyCancelled(result.session, result.contacts);
  return { ...shapeFor(result.session, user), cancelledRegistrations: result.contacts.length };
}

function notifyCancelled(session, contacts) {
  for (const contact of contacts) {
    mailService
      .sendGroupSessionCancelled({
        to: contact.email,
        fullName: contact.fullName,
        className: session.groupClass.className,
        date: session.sessionDate,
        startTime: session.timeSlot.startTime,
        endTime: session.timeSlot.endTime,
      })
      .catch((err) => logger.error({ err, groupSessionId: session.groupSessionId }, 'Group session cancellation email failed'));
  }
}

// ---------- UC 2.44: completion (Instructor of the session, Branch Manager of the branch) ----------

// POST /group-sessions/{id}/complete
async function completeSession(groupSessionId, user) {
  return runInTransaction(async function (tx) {
    const session = await loadForStaff(tx, groupSessionId, user);
    if (session.status !== 'SCHEDULED') {
      throw groupError('SESSION_STATE_INVALID');
    }
    if (!session.hasEnded) {
      throw groupError('SESSION_NOT_ENDED');
    }
    if (!(await repository.completeSession(tx, groupSessionId))) {
      throw groupError('SESSION_STATE_INVALID');
    }
    return shapeFor(await repository.findSession(tx, groupSessionId, false, null), user);
  }, SESSION_DB_ERRORS);
}

// ---------- UC 2.42, 2.43: registration (Member) ----------

// The member's own package (404 otherwise), of type GroupClass and valid on the session date (GRP-08).
async function checkPackage(tx, purchasedPackageId, user, sessionDate) {
  const pkg = await membershipRepository.findById(tx, purchasedPackageId, null);
  if (!pkg || pkg.member.memberId !== user.personId) {
    throw notFound('purchasedPackage');
  }
  if (pkg.package.packageType !== 'GROUP_CLASS' || sessionDate < pkg.startDate || sessionDate > pkg.endDate) {
    throw groupError('PACKAGE_NOT_VALID');
  }
  return pkg;
}

// POST /group-sessions/{id}/registrations: locks the session row, counts the Registered places, then registers.
async function register(groupSessionId, body, user) {
  return runInTransaction(async function (tx) {
    const session = await repository.findSession(tx, groupSessionId, true, user.personId);
    if (!session) {
      throw notFound('groupSession');
    }
    if (session.status !== 'SCHEDULED') {
      throw groupError('SESSION_STATE_INVALID');
    }
    if (session.hasStarted) {
      throw groupError('SLOT_ALREADY_STARTED');
    }
    await checkPackage(tx, body.purchasedPackageId, user, session.sessionDate);
    if (await repository.memberIsRegistered(tx, groupSessionId, user.personId)) {
      throw groupError('ALREADY_REGISTERED');
    }
    if (session.freePlaces <= 0) {
      throw groupError('SESSION_FULL');
    }
    const overlap = await repository.findMemberOverlap(tx, user.personId, session.sessionDate, session.timeSlot.timeSlotId, groupSessionId);
    if (overlap) {
      throw overlapError(overlap);
    }
    await repository.register(tx, groupSessionId, body.purchasedPackageId);
    const updated = await repository.findSession(tx, groupSessionId, false, user.personId);
    return {
      groupSessionId: groupSessionId,
      purchasedPackageId: body.purchasedPackageId,
      status: 'REGISTERED',
      freePlaces: updated.freePlaces,
    };
  }, REGISTRATION_DB_ERRORS, { isolation: 'SERIALIZABLE' });
}

// POST /group-sessions/{id}/cancel-registration: before the session starts (GRP-11).
async function cancelRegistration(groupSessionId, body, user) {
  return runInTransaction(async function (tx) {
    const session = await repository.findSession(tx, groupSessionId, true, user.personId);
    if (!session) {
      throw notFound('groupSession');
    }
    const pkg = await membershipRepository.findById(tx, body.purchasedPackageId, null);
    if (!pkg || pkg.member.memberId !== user.personId) {
      throw notFound('purchasedPackage');
    }
    if (session.hasStarted) {
      throw groupError('SLOT_ALREADY_STARTED');
    }
    if (!(await repository.cancelRegistration(tx, groupSessionId, body.purchasedPackageId))) {
      throw groupError('NOT_REGISTERED');
    }
    const updated = await repository.findSession(tx, groupSessionId, false, user.personId);
    return {
      groupSessionId: groupSessionId,
      purchasedPackageId: body.purchasedPackageId,
      status: 'CANCELLED',
      freePlaces: updated.freePlaces,
    };
  }, REGISTRATION_DB_ERRORS);
}

module.exports = {
  listCategories,
  createCategory,
  renameCategory,
  deleteCategory,
  createClass,
  updateClass,
  deleteClass,
  listSessions,
  getSession,
  createSession,
  reassign,
  cancelSession,
  completeSession,
  register,
  cancelRegistration,
};
