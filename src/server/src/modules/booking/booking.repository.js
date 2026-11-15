'use strict';
/**
 * PT booking data access (PT_APPOINTMENT, WORK_SCHEDULE, TIME_SLOT, EMPLOYEE).
 * The date, time and branch of a session are not stored: they come from the work schedule and the
 * time slot (dbo.vw_PTAppointment_Detail, PT-08). RemainingSessions is changed only by the trigger
 * TR_PTAppointment_Rules (conditional update, never below 0 or above TotalSessions, PKG-05).
 */
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');
const { AppointmentStatus, CancelledBy } = require('../../shared/enums');
const { toIsoDate, toTime, toIsoDateTime } = require('../../shared/dates');

const int = (v) => [sql.Int, v];
const date = (v) => [sql.VarChar(10), v ?? null];

// ---------------------------------------------------------------- appointments

const SELECT_APPOINTMENTS = `
  SELECT d.AppointmentID, d.PurchasedPackageID, d.MemberID, d.MemberName, d.TrainerID, d.TrainerName,
         d.WorkScheduleID, d.WorkDate, d.TimeSlotID, d.StartTime, d.EndTime, d.StartsAt, d.EndsAt,
         d.BranchID, d.BranchName, d.Status, d.Rating, d.CancelledBy, d.CancelledAt, d.CommissionAmount,
         pp.RemainingSessions,
         CAST(CASE WHEN d.StartsAt <= GETDATE() THEN 1 ELSE 0 END AS BIT) AS HasStarted,
         CAST(CASE WHEN d.EndsAt   <= GETDATE() THEN 1 ELSE 0 END AS BIT) AS HasEnded,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.vw_PTAppointment_Detail d
    JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = d.PurchasedPackageID`;

function toAppointment(r) {
  return {
    appointmentId: r.AppointmentID,
    purchasedPackageId: r.PurchasedPackageID,
    status: AppointmentStatus.toApi(r.Status),
    date: toIsoDate(r.WorkDate),
    timeSlot: { timeSlotId: r.TimeSlotID, startTime: toTime(r.StartTime), endTime: toTime(r.EndTime) },
    startsAt: toIsoDateTime(r.StartsAt),
    endsAt: toIsoDateTime(r.EndsAt),
    hasStarted: r.HasStarted,
    hasEnded: r.HasEnded,
    member: { memberId: r.MemberID, fullName: r.MemberName },
    trainer: { trainerId: r.TrainerID, fullName: r.TrainerName },
    branch: { branchId: r.BranchID, branchName: r.BranchName },
    workScheduleId: r.WorkScheduleID,
    cancelledBy: CancelledBy.toApi(r.CancelledBy),
    cancelledAt: toIsoDateTime(r.CancelledAt),
    rating: r.Rating,
    commissionAmount: r.CommissionAmount == null ? null : Number(r.CommissionAmount),
    remainingSessions: r.RemainingSessions,
  };
}

const SORTS = {
  date: 'd.StartsAt, d.AppointmentID',
  '-date': 'd.StartsAt DESC, d.AppointmentID DESC',
};

async function listAppointments(executor, f, { offset, limit }) {
  const where = ['1 = 1'];
  const params = { offset: int(offset), limit: int(limit) };
  for (const [key, column] of [
    ['memberId', 'd.MemberID'],
    ['trainerId', 'd.TrainerID'],
    ['branchId', 'd.BranchID'],
    ['purchasedPackageId', 'd.PurchasedPackageID'],
  ]) {
    if (f[key]) {
      where.push(`${column} = @${key}`);
      params[key] = int(f[key]);
    }
  }
  if (f.status) {
    where.push('d.Status = @status');
    params.status = [sql.VarChar(20), AppointmentStatus.toDb(f.status)];
  }
  if (f.from) {
    where.push('d.WorkDate >= CAST(@from AS DATE)');
    params.from = date(f.from);
  }
  if (f.to) {
    where.push('d.WorkDate <= CAST(@to AS DATE)');
    params.to = date(f.to);
  }
  const r = await query(
    executor,
    `${SELECT_APPOINTMENTS} WHERE ${where.join(' AND ')}
      ORDER BY ${SORTS[f.sort] || SORTS.date}
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    params,
  );
  return { items: r.recordset.map(toAppointment), totalItems: r.recordset[0]?.TotalItems ?? 0 };
}

/** One appointment. With lock, the PT_APPOINTMENT row is U-locked until the transaction ends. */
async function findAppointment(executor, appointmentId, { lock = false } = {}) {
  if (lock) {
    await query(executor, 'SELECT AppointmentID FROM dbo.PT_APPOINTMENT WITH (UPDLOCK, ROWLOCK) WHERE AppointmentID = @id', {
      id: int(appointmentId),
    });
  }
  const r = await query(executor, `${SELECT_APPOINTMENTS} WHERE d.AppointmentID = @id`, { id: int(appointmentId) });
  return r.recordset[0] ? toAppointment(r.recordset[0]) : null;
}

// ---------------------------------------------------------------- booking checks

/**
 * The work schedule and time slot chosen for a booking, with the facts BookingService checks:
 * owner PT, status, whether the slot lies inside the shift, whether it has started, branch of the session.
 */
async function findScheduleSlot(executor, workScheduleId, timeSlotId) {
  const r = await query(
    executor,
    `SELECT ws.WorkScheduleID, ws.EmployeeID, ws.WorkDate, ws.Status, wd.BranchID, wd.BranchName,
            s.ShiftName, t.TimeSlotID, t.StartTime, t.EndTime,
            CAST(CASE WHEN t.StartTime >= s.StartTime AND t.EndTime <= s.EndTime THEN 1 ELSE 0 END AS BIT) AS InsideShift,
            CAST(CASE WHEN CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME) <= GETDATE() THEN 1 ELSE 0 END AS BIT) AS HasStarted
       FROM dbo.WORK_SCHEDULE ws WITH (UPDLOCK, ROWLOCK)
       JOIN dbo.WORK_SHIFT s ON s.ShiftID = ws.ShiftID
       JOIN dbo.vw_WorkSchedule_Detail wd ON wd.WorkScheduleID = ws.WorkScheduleID
       CROSS JOIN dbo.TIME_SLOT t
      WHERE ws.WorkScheduleID = @ws AND t.TimeSlotID = @slot`,
    { ws: int(workScheduleId), slot: int(timeSlotId) },
  );
  return r.recordset[0] || null;
}

/**
 * Is there a non-cancelled appointment in this work schedule + time slot? UPDLOCK + HOLDLOCK take a
 * key-range lock on UQ_PTAP_Slot, so a second booking of the same slot waits for the first to finish
 * and then sees its row (PT-03). The filtered unique index is the last line of defence.
 */
async function isSlotTaken(tx, workScheduleId, timeSlotId) {
  const r = await query(
    tx,
    `SELECT COUNT(*) AS N FROM dbo.PT_APPOINTMENT WITH (UPDLOCK, HOLDLOCK)
      WHERE WorkScheduleID = @ws AND TimeSlotID = @slot AND Status <> 'Cancelled'`,
    { ws: int(workScheduleId), slot: int(timeSlotId) },
  );
  return r.recordset[0].N > 0;
}

/** Another non-cancelled appointment of the member on the same date and time slot (any package, any PT). */
async function memberHasOverlap(tx, memberId, workDate, timeSlotId) {
  const r = await query(
    tx,
    `SELECT COUNT(*) AS N
       FROM dbo.PT_APPOINTMENT a WITH (HOLDLOCK)
       JOIN dbo.WORK_SCHEDULE ws     ON ws.WorkScheduleID = a.WorkScheduleID
       JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = a.PurchasedPackageID
       JOIN dbo.INVOICE v            ON v.InvoiceID = pp.InvoiceID
      WHERE v.MemberID = @memberId AND ws.WorkDate = CAST(@workDate AS DATE)
        AND a.TimeSlotID = @slot AND a.Status <> 'Cancelled'`,
    { memberId: int(memberId), workDate: date(workDate), slot: int(timeSlotId) },
  );
  return r.recordset[0].N > 0;
}

/** Inserts a Booked appointment; the trigger takes one session from the package (PKG-05). */
async function insertAppointment(tx, { purchasedPackageId, workScheduleId, timeSlotId }) {
  const r = await query(
    tx,
    `INSERT INTO dbo.PT_APPOINTMENT (PurchasedPackageID, WorkScheduleID, TimeSlotID, Status)
     VALUES (@pp, @ws, @slot, 'Booked');
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS AppointmentID;`,
    { pp: int(purchasedPackageId), ws: int(workScheduleId), slot: int(timeSlotId) },
  );
  return r.recordset[0].AppointmentID;
}

/** Booked -> Cancelled; the trigger returns the session. Returns the number of rows changed (0 or 1). */
async function cancelAppointment(tx, appointmentId, cancelledBy) {
  const r = await query(
    tx,
    `UPDATE dbo.PT_APPOINTMENT SET Status = 'Cancelled', CancelledBy = @by, CancelledAt = GETDATE()
      WHERE AppointmentID = @id AND Status = 'Booked'`,
    { id: int(appointmentId), by: [sql.VarChar(20), CancelledBy.toDb(cancelledBy)] },
  );
  return r.rowsAffected[0];
}

/** Booked -> Completed, copying the PT's current SessionCommission (PT-07). */
async function completeAppointment(tx, appointmentId, trainerId) {
  const r = await query(
    tx,
    `UPDATE a SET Status = 'Completed', CommissionAmount = e.SessionCommission
       FROM dbo.PT_APPOINTMENT a
       JOIN dbo.EMPLOYEE e ON e.EmployeeID = @trainerId
      WHERE a.AppointmentID = @id AND a.Status = 'Booked' AND e.SessionCommission IS NOT NULL`,
    { id: int(appointmentId), trainerId: int(trainerId) },
  );
  return r.rowsAffected[0];
}

/** Sets the rating of a completed, not yet rated appointment (PT-09). */
async function rateAppointment(tx, appointmentId, rating) {
  const r = await query(
    tx,
    `UPDATE dbo.PT_APPOINTMENT SET Rating = @rating
      WHERE AppointmentID = @id AND Status = 'Completed' AND Rating IS NULL`,
    { id: int(appointmentId), rating: [sql.TinyInt, rating] },
  );
  return r.rowsAffected[0];
}

// ---------------------------------------------------------------- free slots, trainers

/** Free slots of a PT on a date (PT-04): inside a Scheduled shift, no non-cancelled appointment, not started. */
async function findFreeSlots(executor, trainerId, workDate) {
  const r = await query(
    executor,
    `SELECT f.WorkScheduleID, f.BranchID, b.BranchName, s.ShiftName, s.StartTime AS ShiftStart, s.EndTime AS ShiftEnd,
            f.TimeSlotID, f.StartTime, f.EndTime
       FROM dbo.vw_PT_FreeSlot f
       JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = f.WorkScheduleID
       JOIN dbo.WORK_SHIFT s     ON s.ShiftID = ws.ShiftID
       LEFT JOIN dbo.BRANCH b    ON b.BranchID = f.BranchID
      WHERE f.TrainerID = @trainerId AND f.WorkDate = CAST(@workDate AS DATE) AND f.StartsAt > GETDATE()
      ORDER BY f.StartTime`,
    { trainerId: int(trainerId), workDate: date(workDate) },
  );
  return r.recordset.map((x) => ({
    workScheduleId: x.WorkScheduleID,
    branch: { branchId: x.BranchID, branchName: x.BranchName },
    shift: { shiftName: x.ShiftName, startTime: toTime(x.ShiftStart), endTime: toTime(x.ShiftEnd) },
    timeSlot: { timeSlotId: x.TimeSlotID, startTime: toTime(x.StartTime), endTime: toTime(x.EndTime) },
  }));
}

/** Working PTs whose current branch assignment is the branch, with their average rating. */
async function findTrainers(executor, branchId) {
  const r = await query(
    executor,
    `SELECT e.EmployeeID, e.FullName, cb.BranchID, cb.BranchName, p.AverageRating, p.RatingCount
       FROM dbo.EMPLOYEE e
       JOIN dbo.vw_Employee_CurrentBranch cb ON cb.EmployeeID = e.EmployeeID
       LEFT JOIN dbo.vw_PT_Performance p     ON p.TrainerID = e.EmployeeID
      WHERE e.Role = 'PT' AND e.Status = 'Working' AND (@branchId IS NULL OR cb.BranchID = @branchId)
      ORDER BY e.FullName`,
    { branchId: int(branchId ?? null) },
  );
  return r.recordset.map((x) => ({
    trainerId: x.EmployeeID,
    fullName: x.FullName,
    branch: { branchId: x.BranchID, branchName: x.BranchName },
    averageRating: x.AverageRating == null ? null : Number(x.AverageRating),
    ratingCount: x.RatingCount ?? 0,
  }));
}

/** One employee as a possible PT: role, status, current branch, session commission. */
async function findEmployee(executor, employeeId) {
  const r = await query(
    executor,
    `SELECT e.EmployeeID, e.FullName, e.Role, e.Status, e.SessionCommission, cb.BranchID
       FROM dbo.EMPLOYEE e
       LEFT JOIN dbo.vw_Employee_CurrentBranch cb ON cb.EmployeeID = e.EmployeeID
      WHERE e.EmployeeID = @id`,
    { id: int(employeeId) },
  );
  return r.recordset[0] || null;
}

// ---------------------------------------------------------------- reassignment (PT-10)

/** Booked appointments of the package with a PT other than the new one: these are cancelled by System. */
async function findBookedWithOtherTrainer(executor, purchasedPackageId, newTrainerId) {
  const r = await query(
    executor,
    `${SELECT_APPOINTMENTS}
      WHERE d.PurchasedPackageID = @pp AND d.Status = 'Booked' AND d.TrainerID <> @trainerId
      ORDER BY d.StartsAt`,
    { pp: int(purchasedPackageId), trainerId: int(newTrainerId) },
  );
  return r.recordset.map(toAppointment);
}

/** Cancels those appointments (System) and sets the new PT, in the caller's transaction. */
async function reassignTrainer(tx, purchasedPackageId, newTrainerId) {
  const cancelled = await query(
    tx,
    `UPDATE a SET Status = 'Cancelled', CancelledBy = 'System', CancelledAt = GETDATE()
       FROM dbo.PT_APPOINTMENT a
       JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
      WHERE a.PurchasedPackageID = @pp AND a.Status = 'Booked' AND ws.EmployeeID <> @trainerId`,
    { pp: int(purchasedPackageId), trainerId: int(newTrainerId) },
  );
  await query(tx, 'UPDATE dbo.PURCHASED_PACKAGE SET TrainerID = @trainerId WHERE PurchasedPackageID = @pp', {
    pp: int(purchasedPackageId),
    trainerId: int(newTrainerId),
  });
  return cancelled.rowsAffected[0];
}

// ---------------------------------------------------------------- ratings, commission

async function listRatings(executor, f, { offset, limit }) {
  const r = await query(
    executor,
    `SELECT d.AppointmentID, d.WorkDate, d.TimeSlotID, d.StartTime, d.EndTime, d.TrainerID, d.TrainerName,
            d.MemberID, d.MemberName, d.BranchID, d.BranchName, d.Rating,
            CAST(AVG(CAST(d.Rating AS DECIMAL(5,2))) OVER (PARTITION BY d.TrainerID) AS DECIMAL(3,2)) AS AverageRating,
            COUNT(*) OVER () AS TotalItems
       FROM dbo.vw_PTAppointment_Detail d
      WHERE d.Rating IS NOT NULL
        AND (@trainerId IS NULL OR d.TrainerID = @trainerId)
        AND (@branchId IS NULL OR d.BranchID = @branchId)
        AND (@from IS NULL OR d.WorkDate >= CAST(@from AS DATE))
        AND (@to IS NULL OR d.WorkDate <= CAST(@to AS DATE))
      ORDER BY d.WorkDate DESC, d.AppointmentID DESC
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    {
      trainerId: int(f.trainerId ?? null),
      branchId: int(f.branchId ?? null),
      from: date(f.from),
      to: date(f.to),
      offset: int(offset),
      limit: int(limit),
    },
  );
  const items = r.recordset.map((x) => ({
    appointmentId: x.AppointmentID,
    date: toIsoDate(x.WorkDate),
    timeSlot: { timeSlotId: x.TimeSlotID, startTime: toTime(x.StartTime), endTime: toTime(x.EndTime) },
    trainer: { trainerId: x.TrainerID, fullName: x.TrainerName },
    member: { memberId: x.MemberID, fullName: x.MemberName },
    branch: { branchId: x.BranchID, branchName: x.BranchName },
    rating: x.Rating,
    averageRating: Number(x.AverageRating),
  }));
  return { items, totalItems: r.recordset[0]?.TotalItems ?? 0 };
}

/**
 * Completed sessions of a month with their stored commission and the branch of the session
 * (PT-07, PT-08, SAL-03). Used by the PT commission view and the salary report (S3-15).
 */
async function findCommissionLines(executor, { year, month, trainerId, branchId }) {
  const r = await query(
    executor,
    `SELECT d.AppointmentID, d.WorkDate, d.TrainerID, d.TrainerName, d.BranchID, d.BranchName, d.CommissionAmount
       FROM dbo.vw_PTAppointment_Detail d
      WHERE d.Status = 'Completed' AND YEAR(d.WorkDate) = @year AND MONTH(d.WorkDate) = @month
        AND (@trainerId IS NULL OR d.TrainerID = @trainerId)
        AND (@branchId IS NULL OR d.BranchID = @branchId)
      ORDER BY d.TrainerID, d.WorkDate, d.StartTime`,
    { year: int(year), month: int(month), trainerId: int(trainerId ?? null), branchId: int(branchId ?? null) },
  );
  return r.recordset.map((x) => ({
    appointmentId: x.AppointmentID,
    date: toIsoDate(x.WorkDate),
    trainer: { trainerId: x.TrainerID, fullName: x.TrainerName },
    branch: { branchId: x.BranchID, branchName: x.BranchName },
    commissionAmount: Number(x.CommissionAmount),
  }));
}

module.exports = {
  listAppointments,
  findAppointment,
  findScheduleSlot,
  isSlotTaken,
  memberHasOverlap,
  insertAppointment,
  cancelAppointment,
  completeAppointment,
  rateAppointment,
  findFreeSlots,
  findTrainers,
  findEmployee,
  findBookedWithOtherTrainer,
  reassignTrainer,
  listRatings,
  findCommissionLines,
};
