'use strict';
// Check-in, check-out and live occupancy (SAD 4.9; UC 2.20, 2.21, 2.22; API Contract v1.2, Sections 4.4 and 5.4).
//
// Check-in at the desk is two calls (function A1, the most frequent call of the system):
//   1. getEligibility(): finds the member by QR code (memberId) or phone and runs the four checks of UC 2.20,
//      in the same order as the screen: branch open, account Active, package valid today, no open check-in.
//      It only gives advice (canCheckIn); it reserves nothing.
//   2. checkIn(): runs the same checks again and saves the entry. The database is the last guard:
//      the trigger TR_CheckIn_Rules and the unique index UQ_CheckIn_Open (one open check-in per member).
//      So two desks scanning the same QR code at the same moment give one 201 and one 409.
const checkInRepository = require('./check-in.repository');
const packageValidity = require('./package-validity');
const clock = require('../../shared/clock');
const { msg, notFound, forbidden, conflict, validation } = require('../../shared/errors');
const { ROLES, resolveBranchScope } = require('../../middleware/auth');
const { toDateString, toIsoLocal, isWithinOpeningHours } = require('../../shared/time');
const { offsetOf, buildMeta } = require('../../shared/pagination');

// The four checks, in the order the screen shows them.
const CHECK_ORDER = ['BRANCH_CLOSED', 'ACCOUNT_DISABLED', 'NO_VALID_PACKAGE', 'ALREADY_CHECKED_IN'];

// The 409 error of each failed check (API Contract, Table 16).
function errorFor(reason) {
  if (reason === 'BRANCH_CLOSED') {
    return conflict('BRANCH_CLOSED', msg('Chi nhánh đang ngoài giờ mở cửa.', 'The branch is outside its opening hours.'));
  }
  if (reason === 'ACCOUNT_DISABLED') {
    return conflict('MEMBER_ACCOUNT_DISABLED', msg('Tài khoản hội viên đã bị khóa, không thể check-in.', 'The member account is disabled and cannot check in.'));
  }
  if (reason === 'NO_VALID_PACKAGE') {
    return conflict('NO_VALID_PACKAGE', msg('Hội viên không có gói tập còn hiệu lực hôm nay.', 'The member has no purchased package valid today.'));
  }
  if (reason === 'ALREADY_CHECKED_IN') {
    return conflict('ALREADY_CHECKED_IN', msg('Hội viên đang ở trong phòng tập, hãy check-out trước.', 'The member is already checked in. Check out first.'));
  }
  if (reason === 'NOT_CHECKED_IN') {
    return conflict('NOT_CHECKED_IN', msg('Hội viên không có lượt check-in đang mở.', 'The member has no open check-in.'));
  }
  // reason === 'CHECK_OUT_TOO_EARLY'
  return conflict('CHECK_OUT_TIME_INVALID', msg('Giờ ra phải sau giờ vào, vui lòng thử lại.', 'The exit time must be later than the entry time. Try again.'));
}

// SQL Server error number of the check-in insert -> the reason of the failed check.
const DB_ERROR_REASON = {
  2601: 'ALREADY_CHECKED_IN', // unique index UQ_CheckIn_Open
  2627: 'ALREADY_CHECKED_IN',
  50070: 'ACCOUNT_DISABLED', // trigger TR_CheckIn_Rules
  50071: 'BRANCH_CLOSED',
  50072: 'NO_VALID_PACKAGE',
};

// Crowd level shown to members (UC 2.6, UC 2.22). FULL when the count reaches MaxCapacity (OCC-03).
function crowdLevel(currentCount, maxCapacity) {
  if (currentCount >= maxCapacity) return 'FULL';
  const rate = currentCount / maxCapacity;
  if (rate >= 0.8) return 'HIGH';
  if (rate >= 0.5) return 'MEDIUM';
  return 'LOW';
}

// ---------- Converting database rows to API objects ----------

function toMember(row) {
  return {
    memberId: row.MemberID,
    fullName: row.FullName,
    phoneNumber: row.PhoneNumber,
    tier: { tierId: row.TierID, tierName: row.TierName, tierRank: row.TierRank },
  };
}

function toDeskBranch(row, time) {
  return {
    branchId: row.BranchID,
    branchName: row.BranchName,
    openTime: row.OpenTime.slice(0, 5),
    closeTime: row.CloseTime.slice(0, 5),
    isOpen: isWithinOpeningHours(time, row.OpenTime, row.CloseTime),
  };
}

function toCheckIn(row) {
  const result = {
    checkInId: row.CheckInID,
    memberId: row.MemberID,
    branchId: row.BranchID,
    checkInTime: toIsoLocal(row.CheckInTime),
  };
  if (row.CheckOutTime !== undefined) {
    result.checkOutTime = toIsoLocal(row.CheckOutTime);
  }
  return result;
}

function toOccupancy(row, time) {
  const currentCount = row.PresentCount;
  return {
    branchId: row.BranchID,
    branchName: row.BranchName,
    currentCount: currentCount,
    maxCapacity: row.MaxCapacity,
    occupancyRate: Math.round((currentCount * 1000) / row.MaxCapacity) / 10, // percent with 1 decimal
    isFull: currentCount >= row.MaxCapacity,
    crowdLevel: crowdLevel(currentCount, row.MaxCapacity),
    asOf: toIsoLocal(time),
  };
}

// ---------- Helpers ----------

// The branch of the Receptionist at the desk (taken from the token, never from the client).
async function getDeskBranch(user) {
  if (!user.branchId) {
    throw forbidden(msg('Bạn chưa được phân công chi nhánh.', 'You have no branch assignment.'));
  }
  const branch = await checkInRepository.findBranch(null, user.branchId);
  if (!branch) {
    throw notFound('branch');
  }
  return branch;
}

// lookup: { memberId } or { phone }
async function findMemberOr404(lookup) {
  const member = await checkInRepository.findMember(null, lookup);
  if (!member) {
    throw notFound('member', msg('Không tìm thấy hội viên.', 'No member matches this QR code or phone number.'));
  }
  return member;
}

// Runs the four checks of UC 2.20 for one member at one branch at one time.
// Returns { validPackages, openCheckIn, failed, reason }; reason is the first failed check, or null.
async function evaluate(member, branch, time) {
  const validPackages = await packageValidity.listValidPackages(null, member.MemberID, toDateString(time));
  const openCheckIn = await checkInRepository.findOpenCheckIn(null, member.MemberID);

  const failed = {
    BRANCH_CLOSED: !isWithinOpeningHours(time, branch.OpenTime, branch.CloseTime),
    ACCOUNT_DISABLED: member.AccountStatus !== 'Active',
    NO_VALID_PACKAGE: validPackages.length === 0,
    ALREADY_CHECKED_IN: Boolean(openCheckIn),
  };

  let reason = null;
  for (const check of CHECK_ORDER) {
    if (failed[check]) {
      reason = check;
      break;
    }
  }
  return { validPackages, openCheckIn, failed, reason };
}

// ---------- Endpoints ----------

// GET /check-ins/eligibility?memberId= or ?phone= (Receptionist)
async function getEligibility(user, lookup) {
  const time = clock.now();
  const branch = await getDeskBranch(user);
  const member = await findMemberOr404(lookup);
  const result = await evaluate(member, branch, time);
  const lastVisit = await checkInRepository.findLastVisit(null, member.MemberID);

  let openCheckIn = null;
  if (result.openCheckIn) {
    openCheckIn = {
      checkInId: result.openCheckIn.CheckInID,
      branchId: result.openCheckIn.BranchID,
      branchName: result.openCheckIn.BranchName,
      checkInTime: toIsoLocal(result.openCheckIn.CheckInTime),
    };
  }

  let lastVisitInfo = null;
  if (lastVisit) {
    lastVisitInfo = {
      checkInTime: toIsoLocal(lastVisit.CheckInTime),
      checkOutTime: toIsoLocal(lastVisit.CheckOutTime),
    };
  }

  const checks = CHECK_ORDER.map(function (check) {
    return { code: check, passed: !result.failed[check] };
  });

  return {
    member: toMember(member),
    accountStatus: member.AccountStatus === 'Active' ? 'ACTIVE' : 'DISABLED',
    branch: toDeskBranch(branch, time),
    validPackages: result.validPackages,
    isCheckedIn: Boolean(result.openCheckIn),
    openCheckIn: openCheckIn,
    lastVisit: lastVisitInfo,
    checks: checks,
    canCheckIn: result.reason === null,
    reason: result.reason,
  };
}

// POST /check-ins (Receptionist): records the entry at the Receptionist's branch.
async function checkIn(user, body) {
  const memberId = body.memberId;
  const time = clock.now();
  const branch = await getDeskBranch(user);
  const member = await findMemberOr404({ memberId: memberId });

  const result = await evaluate(member, branch, time);
  if (result.reason) {
    throw errorFor(result.reason);
  }

  try {
    const row = await checkInRepository.insertCheckIn(null, { memberId: memberId, branchId: branch.BranchID, checkInTime: time });
    return toCheckIn(row);
  } catch (err) {
    // Another desk checked the member in between our checks and the insert, or a trigger refused it.
    const reason = err ? DB_ERROR_REASON[err.dbNumber] : undefined;
    if (reason) {
      throw errorFor(reason);
    }
    throw err;
  }
}

// POST /check-ins/check-out (Receptionist or Member).
// A member checks out themselves (memberId from the token); a Receptionist records the exit of a member.
async function checkOut(user, body) {
  let memberId = body.memberId;
  if (user.role === ROLES.MEMBER) {
    memberId = user.personId;
  }
  if (!memberId) {
    throw validation([{ field: 'memberId', code: 'REQUIRED', message: msg('Cần chọn hội viên (memberId).', 'memberId is required.') }]);
  }

  const open = await checkInRepository.findOpenCheckIn(null, memberId);
  if (!open) {
    if (user.role !== ROLES.MEMBER) {
      await findMemberOr404({ memberId: memberId }); // 404 for a wrong QR code
    }
    throw errorFor('NOT_CHECKED_IN');
  }

  const time = clock.now();
  if (time <= open.CheckInTime) {
    throw errorFor('CHECK_OUT_TOO_EARLY');
  }
  const row = await checkInRepository.closeCheckIn(null, { checkInId: open.CheckInID, checkOutTime: time });
  if (!row) {
    throw errorFor('NOT_CHECKED_IN'); // closed meanwhile by another desk or by the Scheduler
  }
  return toCheckIn(row);
}

// GET /check-ins (REC and BM: own branch; ADM: any). Attendance history of UC 2.22.
async function listCheckIns(user, query) {
  const branchId = resolveBranchScope(user, query.branchId);
  const from = query.date || query.from;
  const to = query.date || query.to;
  const page = { page: query.page, pageSize: query.pageSize };

  const filters = {
    branchId: branchId,
    memberId: query.memberId,
    timeSlotId: query.timeSlotId,
    status: query.status,
    from: from,
    to: to,
  };
  const result = await checkInRepository.listCheckIns(null, filters, offsetOf(page));

  const data = result.rows.map(function (row) {
    let durationMinutes = null;
    if (row.CheckOutTime) {
      durationMinutes = Math.round((row.CheckOutTime - row.CheckInTime) / 60000);
    }
    return {
      checkInId: row.CheckInID,
      member: { memberId: row.MemberID, fullName: row.FullName },
      branchId: row.BranchID,
      branchName: row.BranchName,
      checkInTime: toIsoLocal(row.CheckInTime),
      checkOutTime: toIsoLocal(row.CheckOutTime),
      status: row.CheckOutTime ? 'CHECKED_OUT' : 'IN_GYM',
      durationMinutes: durationMinutes,
    };
  });
  return { data: data, meta: buildMeta(page, result.total) };
}

// GET /branches/{id}/occupancy (public): people training now, rate and level (UC 2.22, OCC-02, OCC-03).
async function getLiveOccupancy(branchId) {
  const rows = await checkInRepository.listOccupancy(null, branchId);
  if (rows.length === 0) {
    throw notFound('branch');
  }
  return toOccupancy(rows[0], clock.now());
}

// The occupancy of every branch (branch list of UC 2.6).
async function listLiveOccupancy() {
  const time = clock.now();
  const rows = await checkInRepository.listOccupancy(null, null);
  return rows.map((row) => toOccupancy(row, time));
}

// UC 2.21, called by the Scheduler: closes every open check-in whose branch has closed.
async function autoCheckOutAtClosing(time) {
  if (time === undefined) time = clock.now();
  return checkInRepository.closeOpenCheckInsAtClosing(null, time);
}

module.exports = {
  crowdLevel,
  getEligibility,
  checkIn,
  checkOut,
  listCheckIns,
  getLiveOccupancy,
  listLiveOccupancy,
  autoCheckOutAtClosing,
};
