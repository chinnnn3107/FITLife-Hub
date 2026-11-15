'use strict';
const { msg, notFound, forbidden, conflict, validation } = require('../../shared/errors');
const { ROLES, resolveBranchScope, branchScopeViolation } = require('../../middleware/rbac');
const { toDateString, toIsoLocal, isWithinOpeningHours } = require('../../shared/time');
const { offsetOf, buildMeta } = require('../../shared/pagination');

/**
 * CheckInService (SAD 4.9; UC 2.20, 2.21, 2.22; API Contract v1.2, Sections 4.4 and 5.4).
 *
 * Check-in at the desk is two calls (function A1, the most frequent call of the system):
 *   1. eligibility(): finds the member by QR code (memberId) or phone and runs the four checks
 *      of UC 2.20 in the same order as the screen: branch open, account Active, package valid today,
 *      no open check-in. It only advises (canCheckIn), it reserves nothing.
 *   2. checkIn(): runs the same checks again and inserts. The database is the last guard: the trigger
 *      TR_CheckIn_Rules (50070-50072) and the filtered unique index UQ_CheckIn_Open (one open check-in
 *      per member), so two desks scanning the same QR code at the same moment give one 201 and one 409.
 *
 * Built by createCheckInService(deps) so the tests can inject an in-memory repository and a clock.
 */

// Reasons of the eligibility call -> error code of POST /check-ins (API Contract, Table 16)
const CHECK_ORDER = ['BRANCH_CLOSED', 'ACCOUNT_DISABLED', 'NO_VALID_PACKAGE', 'ALREADY_CHECKED_IN'];
const ERRORS = {
  BRANCH_CLOSED: () =>
    conflict('BRANCH_CLOSED', msg('Chi nhánh đang ngoài giờ mở cửa.', 'The branch is outside its opening hours.')),
  ACCOUNT_DISABLED: () =>
    conflict(
      'MEMBER_ACCOUNT_DISABLED',
      msg('Tài khoản hội viên đã bị khóa, không thể check-in.', 'The member account is disabled and cannot check in.'),
    ),
  NO_VALID_PACKAGE: () =>
    conflict(
      'NO_VALID_PACKAGE',
      msg('Hội viên không có gói tập còn hiệu lực hôm nay.', 'The member has no purchased package valid today.'),
    ),
  ALREADY_CHECKED_IN: () =>
    conflict(
      'ALREADY_CHECKED_IN',
      msg(
        'Hội viên đang ở trong phòng tập, hãy check-out trước.',
        'The member is already checked in. Check out first.',
      ),
    ),
  NOT_CHECKED_IN: () =>
    conflict('NOT_CHECKED_IN', msg('Hội viên không có lượt check-in đang mở.', 'The member has no open check-in.')),
  CHECK_OUT_TOO_EARLY: () =>
    conflict(
      'CHECK_OUT_TIME_INVALID',
      msg('Giờ ra phải sau giờ vào, vui lòng thử lại.', 'The exit time must be later than the entry time. Try again.'),
    ),
};

// SQL Server errors of the check-in insert -> the precise contract code
const DB_ERROR_REASON = {
  2601: 'ALREADY_CHECKED_IN', // UQ_CheckIn_Open
  2627: 'ALREADY_CHECKED_IN',
  50070: 'ACCOUNT_DISABLED',
  50071: 'BRANCH_CLOSED',
  50072: 'NO_VALID_PACKAGE',
};

/** Crowd level shown to members (UC 2.6, UC 2.22): FULL when the count reaches MaxCapacity (OCC-03). */
function crowdLevel(currentCount, maxCapacity) {
  if (currentCount >= maxCapacity) return 'FULL';
  const rate = currentCount / maxCapacity;
  if (rate >= 0.8) return 'HIGH';
  if (rate >= 0.5) return 'MEDIUM';
  return 'LOW';
}

function createCheckInService(deps = {}) {
  const repo = deps.repo || require('./check-in.repository');
  const packages = deps.packages || require('./package-validity');
  const now = deps.now || (() => new Date());

  const memberDto = (m) => ({
    memberId: m.MemberID,
    fullName: m.FullName,
    phoneNumber: m.PhoneNumber,
    tier: { tierId: m.TierID, tierName: m.TierName, tierRank: m.TierRank },
  });

  const branchDto = (b, at) => ({
    branchId: b.BranchID,
    branchName: b.BranchName,
    openTime: b.OpenTime.slice(0, 5),
    closeTime: b.CloseTime.slice(0, 5),
    isOpen: isWithinOpeningHours(at, b.OpenTime, b.CloseTime),
  });

  const checkInDto = (c) => ({
    checkInId: c.CheckInID,
    memberId: c.MemberID,
    branchId: c.BranchID,
    checkInTime: toIsoLocal(c.CheckInTime),
    ...(c.CheckOutTime !== undefined ? { checkOutTime: toIsoLocal(c.CheckOutTime) } : {}),
  });

  function occupancyDto(row, at) {
    const currentCount = row.PresentCount;
    return {
      branchId: row.BranchID,
      branchName: row.BranchName,
      currentCount,
      maxCapacity: row.MaxCapacity,
      occupancyRate: Math.round((currentCount * 1000) / row.MaxCapacity) / 10, // percent, 1 decimal
      isFull: currentCount >= row.MaxCapacity,
      crowdLevel: crowdLevel(currentCount, row.MaxCapacity),
      asOf: toIsoLocal(at),
    };
  }

  /** The branch of the Receptionist at the desk (taken from the token, never from the client). */
  async function deskBranch(user) {
    if (!user.branchId) throw forbidden(msg('Bạn chưa được phân công chi nhánh.', 'You have no branch assignment.'));
    const branch = await repo.findBranch(null, user.branchId);
    if (!branch) throw notFound('branch');
    return branch;
  }

  async function findMemberOr404(lookup) {
    const member = await repo.findMember(null, lookup);
    if (!member)
      throw notFound('member', msg('Không tìm thấy hội viên.', 'No member matches this QR code or phone number.'));
    return member;
  }

  /** Runs the four checks of UC 2.20 for one member at one branch. */
  async function evaluate(member, branch, at) {
    const [validPackages, openCheckIn] = await Promise.all([
      packages.listValidPackages(null, member.MemberID, toDateString(at)),
      repo.findOpenCheckIn(null, member.MemberID),
    ]);
    const failed = {
      BRANCH_CLOSED: !isWithinOpeningHours(at, branch.OpenTime, branch.CloseTime),
      ACCOUNT_DISABLED: member.AccountStatus !== 'Active',
      NO_VALID_PACKAGE: validPackages.length === 0,
      ALREADY_CHECKED_IN: !!openCheckIn,
    };
    const reason = CHECK_ORDER.find((code) => failed[code]) || null;
    return { validPackages, openCheckIn, failed, reason };
  }

  /** GET /check-ins/eligibility?memberId= | ?phone= (REC). */
  async function getEligibility(user, lookup) {
    const at = now();
    const [branch, member] = await Promise.all([deskBranch(user), findMemberOr404(lookup)]);
    const [{ validPackages, openCheckIn, failed, reason }, lastVisit] = await Promise.all([
      evaluate(member, branch, at),
      repo.findLastVisit(null, member.MemberID),
    ]);
    return {
      member: memberDto(member),
      accountStatus: member.AccountStatus === 'Active' ? 'ACTIVE' : 'DISABLED',
      branch: branchDto(branch, at),
      validPackages,
      isCheckedIn: !!openCheckIn,
      openCheckIn: openCheckIn
        ? {
            checkInId: openCheckIn.CheckInID,
            branchId: openCheckIn.BranchID,
            branchName: openCheckIn.BranchName,
            checkInTime: toIsoLocal(openCheckIn.CheckInTime),
          }
        : null,
      lastVisit: lastVisit
        ? { checkInTime: toIsoLocal(lastVisit.CheckInTime), checkOutTime: toIsoLocal(lastVisit.CheckOutTime) }
        : null,
      checks: CHECK_ORDER.map((code) => ({ code, passed: !failed[code] })),
      canCheckIn: reason === null,
      reason,
    };
  }

  /** POST /check-ins (REC): records the entry at the Receptionist's branch. */
  async function checkIn(user, { memberId }) {
    const at = now();
    const [branch, member] = await Promise.all([deskBranch(user), findMemberOr404({ memberId })]);
    const { reason } = await evaluate(member, branch, at);
    if (reason) throw ERRORS[reason]();
    try {
      const row = await repo.insertCheckIn(null, { memberId, branchId: branch.BranchID, checkInTime: at });
      return checkInDto(row);
    } catch (err) {
      // A desk checked the same member in between our checks and the insert, or a trigger refused it.
      const dbReason = err && DB_ERROR_REASON[err.dbNumber];
      if (dbReason) throw ERRORS[dbReason]();
      throw err;
    }
  }

  /**
   * POST /check-ins/check-out (REC, MEM). A member checks out themselves (memberId from the token);
   * a Receptionist records the exit of a member whose open check-in is at their branch.
   */
  async function checkOut(user, { memberId }) {
    const targetId = user.role === ROLES.MEMBER ? user.personId : memberId;
    if (!targetId) throw validation([{ field: 'memberId', code: 'REQUIRED', message: 'memberId is required.' }]);
    const open = await repo.findOpenCheckIn(null, targetId);
    if (!open) {
      if (user.role !== ROLES.MEMBER) await findMemberOr404({ memberId: targetId }); // 404 for a wrong QR code
      throw ERRORS.NOT_CHECKED_IN();
    }
    if (user.role === ROLES.RECEPTIONIST && Number(open.BranchID) !== Number(user.branchId))
      throw branchScopeViolation();

    const at = now();
    if (at <= open.CheckInTime) throw ERRORS.CHECK_OUT_TOO_EARLY();
    const row = await repo.closeCheckIn(null, { checkInId: open.CheckInID, checkOutTime: at });
    if (!row) throw ERRORS.NOT_CHECKED_IN(); // closed meanwhile by another desk or by the Scheduler
    return checkInDto(row);
  }

  /** GET /check-ins (REC, BM: own branch; ADM: any). Attendance history of UC 2.22. */
  async function listCheckIns(user, q) {
    const branchId = resolveBranchScope(user, q.branchId);
    const from = q.date || q.from;
    const to = q.date || q.to;
    const page = { page: q.page, pageSize: q.pageSize };
    const { rows, total } = await repo.listCheckIns(
      null,
      { branchId, memberId: q.memberId, timeSlotId: q.timeSlotId, status: q.status, from, to },
      offsetOf(page),
    );
    const data = rows.map((r) => ({
      checkInId: r.CheckInID,
      member: { memberId: r.MemberID, fullName: r.FullName },
      branchId: r.BranchID,
      branchName: r.BranchName,
      checkInTime: toIsoLocal(r.CheckInTime),
      checkOutTime: toIsoLocal(r.CheckOutTime),
      status: r.CheckOutTime ? 'CHECKED_OUT' : 'IN_GYM',
      durationMinutes: r.CheckOutTime ? Math.round((r.CheckOutTime - r.CheckInTime) / 60000) : null,
    }));
    return { data, meta: buildMeta(page, total) };
  }

  /** GET /branches/{id}/occupancy (PUB): people training now, rate and level (UC 2.22, OCC-02, OCC-03). */
  async function getLiveOccupancy(branchId) {
    const rows = await repo.listOccupancy(null, branchId);
    if (!rows.length) throw notFound('branch');
    return occupancyDto(rows[0], now());
  }

  /** Occupancy of every branch (branch list of UC 2.6). */
  async function listLiveOccupancy() {
    const at = now();
    return (await repo.listOccupancy(null, null)).map((row) => occupancyDto(row, at));
  }

  /** UC 2.21, called by the Scheduler: closes every open check-in whose branch has closed. */
  async function autoCheckOutAtClosing(at = now()) {
    return repo.closeOpenCheckInsAtClosing(null, at);
  }

  return {
    getEligibility,
    checkIn,
    checkOut,
    listCheckIns,
    getLiveOccupancy,
    listLiveOccupancy,
    autoCheckOutAtClosing,
  };
}

// The app uses the default instance (real repository); tests call createCheckInService({ repo, ... }).
module.exports = { createCheckInService, crowdLevel, ...createCheckInService() };
