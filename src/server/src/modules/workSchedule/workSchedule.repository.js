'use strict';
// SQL of WORK_SHIFT and WORK_SCHEDULE. No business rule lives here.
// The branch of a work schedule is not stored: it is the branch of the employee's assignment on the work date
// (dbo.vw_WorkSchedule_Detail, ASG-03). Times are read as 'HH:mm' strings, so comparing two strings compares the times.
// WORK_SHIFT and WORK_SCHEDULE have triggers, so new ids are read with SCOPE_IDENTITY() (SQL Server refuses
// OUTPUT INSERTED.x on a table with triggers).
// Every function takes `executor`: the transaction to use, or null to use the connection pool.
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');
const { Role, EmployeeStatus, WorkScheduleStatus } = require('../../shared/enums');
const { toIsoDate } = require('../../shared/dates');

function int(value) {
  return [sql.Int, value === undefined ? null : value];
}
function date(value) {
  return [sql.VarChar(10), value || null];
}
function time(value) {
  return [sql.VarChar(5), value || null];
}

// ---------- Work shifts ----------

const SELECT_SHIFTS = `
  SELECT s.ShiftID, s.ShiftName,
         CONVERT(VARCHAR(5), s.StartTime, 108) AS StartTime,
         CONVERT(VARCHAR(5), s.EndTime, 108)   AS EndTime,
         CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE ws WHERE ws.ShiftID = s.ShiftID)
                   THEN 1 ELSE 0 END AS BIT) AS IsUsed
    FROM dbo.WORK_SHIFT s`;

function toShift(row) {
  return {
    shiftId: row.ShiftID,
    shiftName: row.ShiftName,
    startTime: row.StartTime,
    endTime: row.EndTime,
    isUsed: row.IsUsed,
  };
}

async function listShifts(executor) {
  const result = await query(executor, `${SELECT_SHIFTS} ORDER BY s.StartTime`);
  return result.recordset.map(toShift);
}

// One shift, or null.
async function findShift(executor, shiftId) {
  const result = await query(executor, `${SELECT_SHIFTS} WHERE s.ShiftID = @id`, { id: int(shiftId) });
  if (result.recordset.length === 0) {
    return null;
  }
  return toShift(result.recordset[0]);
}

// The rules of a new or changed shift (ASG-02). excludeShiftId is the shift being changed (null for a new one).
// Returns { nameUsed, overlaps, onSlotBoundaries }.
async function checkShift(executor, shift, excludeShiftId) {
  const result = await query(
    executor,
    `SELECT
       CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.WORK_SHIFT
                               WHERE ShiftName = @name AND (@excludeId IS NULL OR ShiftID <> @excludeId))
                 THEN 1 ELSE 0 END AS BIT) AS NameUsed,
       CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.WORK_SHIFT
                               WHERE (@excludeId IS NULL OR ShiftID <> @excludeId)
                                 AND CAST(@start AS TIME(0)) < EndTime AND StartTime < CAST(@end AS TIME(0)))
                 THEN 1 ELSE 0 END AS BIT) AS Overlaps,
       CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.TIME_SLOT WHERE StartTime = CAST(@start AS TIME(0)))
                  AND EXISTS (SELECT 1 FROM dbo.TIME_SLOT WHERE EndTime = CAST(@end AS TIME(0)))
                 THEN 1 ELSE 0 END AS BIT) AS OnSlotBoundaries`,
    {
      name: [sql.NVarChar(50), shift.shiftName],
      start: time(shift.startTime),
      end: time(shift.endTime),
      excludeId: int(excludeShiftId),
    },
  );
  const row = result.recordset[0];
  return { nameUsed: row.NameUsed, overlaps: row.Overlaps, onSlotBoundaries: row.OnSlotBoundaries };
}

// Returns the new shift id.
async function insertShift(executor, shift) {
  const result = await query(
    executor,
    `INSERT INTO dbo.WORK_SHIFT (ShiftName, StartTime, EndTime)
     VALUES (@name, CAST(@start AS TIME(0)), CAST(@end AS TIME(0)));
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS ShiftID;`,
    { name: [sql.NVarChar(50), shift.shiftName], start: time(shift.startTime), end: time(shift.endTime) },
  );
  return result.recordset[0].ShiftID;
}

// `shift` holds the final values: { shiftName, startTime, endTime }.
async function updateShift(executor, shiftId, shift) {
  await query(
    executor,
    `UPDATE dbo.WORK_SHIFT
        SET ShiftName = @name, StartTime = CAST(@start AS TIME(0)), EndTime = CAST(@end AS TIME(0))
      WHERE ShiftID = @id`,
    { id: int(shiftId), name: [sql.NVarChar(50), shift.shiftName], start: time(shift.startTime), end: time(shift.endTime) },
  );
}

async function deleteShift(executor, shiftId) {
  await query(executor, 'DELETE FROM dbo.WORK_SHIFT WHERE ShiftID = @id', { id: int(shiftId) });
}

// The ids of the time slots that lie inside a shift, for example 17:00-18:00 ... 21:00-22:00 for 17:00-22:00.
async function listTimeSlotIdsInShift(executor, shiftId) {
  const result = await query(
    executor,
    `SELECT t.TimeSlotID
       FROM dbo.TIME_SLOT t
       JOIN dbo.WORK_SHIFT s ON s.ShiftID = @id
      WHERE t.StartTime >= s.StartTime AND t.EndTime <= s.EndTime
      ORDER BY t.StartTime`,
    { id: int(shiftId) },
  );
  const ids = [];
  for (const row of result.recordset) {
    ids.push(row.TimeSlotID);
  }
  return ids;
}

// ---------- Work schedules ----------

const SELECT_SCHEDULES = `
  SELECT d.WorkScheduleID, d.EmployeeID, d.EmployeeName, d.Role, d.WorkDate, d.Status,
         d.ShiftID, d.ShiftName,
         CONVERT(VARCHAR(5), d.StartTime, 108) AS StartTime,
         CONVERT(VARCHAR(5), d.EndTime, 108)   AS EndTime,
         d.BranchID, d.BranchName,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.vw_WorkSchedule_Detail d`;

function toSchedule(row) {
  let branch = null;
  if (row.BranchID) {
    branch = { branchId: row.BranchID, branchName: row.BranchName };
  }
  return {
    workScheduleId: row.WorkScheduleID,
    employee: { employeeId: row.EmployeeID, fullName: row.EmployeeName, role: Role.toApi(row.Role) },
    branch: branch,
    workDate: toIsoDate(row.WorkDate),
    shift: { shiftId: row.ShiftID, shiftName: row.ShiftName, startTime: row.StartTime, endTime: row.EndTime },
    status: WorkScheduleStatus.toApi(row.Status),
  };
}

// GET /work-schedules. filters: { employeeId, branchId, from, to, status (database value) }
async function listSchedules(executor, filters, paging) {
  const result = await query(
    executor,
    `${SELECT_SCHEDULES}
      WHERE (@employeeId IS NULL OR d.EmployeeID = @employeeId)
        AND (@branchId IS NULL OR d.BranchID = @branchId)
        AND (@from IS NULL OR d.WorkDate >= CAST(@from AS DATE))
        AND (@to IS NULL OR d.WorkDate <= CAST(@to AS DATE))
        AND (@status IS NULL OR d.Status = @status)
      ORDER BY d.WorkDate, d.StartTime, d.WorkScheduleID
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    {
      employeeId: int(filters.employeeId),
      branchId: int(filters.branchId),
      from: date(filters.from),
      to: date(filters.to),
      status: [sql.VarChar(20), filters.status || null],
      offset: int(paging.offset),
      limit: int(paging.limit),
    },
  );
  const rows = result.recordset;
  let totalItems = 0;
  if (rows.length > 0) {
    totalItems = rows[0].TotalItems;
  }
  return { items: rows.map(toSchedule), totalItems: totalItems };
}

// One work schedule, or null.
async function findSchedule(executor, workScheduleId) {
  const result = await query(executor, `${SELECT_SCHEDULES} WHERE d.WorkScheduleID = @id`, { id: int(workScheduleId) });
  if (result.recordset.length === 0) {
    return null;
  }
  return toSchedule(result.recordset[0]);
}

// The employee on a work date: role, status, and the branch of the assignment that covers the date with its
// opening hours (ASG-03). Returns { employeeId, fullName, role, status, branchId, openTime, closeTime } or null.
// branchId is null when no assignment covers the date.
async function findEmployeeOn(executor, employeeId, workDate) {
  const result = await query(
    executor,
    `SELECT e.EmployeeID, e.FullName, e.Role, e.Status, ba.BranchID,
            CONVERT(VARCHAR(5), b.OpenTime, 108)  AS OpenTime,
            CONVERT(VARCHAR(5), b.CloseTime, 108) AS CloseTime
       FROM dbo.EMPLOYEE e
       OUTER APPLY (SELECT TOP (1) x.BranchID FROM dbo.BRANCH_ASSIGNMENT x
                     WHERE x.EmployeeID = e.EmployeeID AND x.StartDate <= CAST(@d AS DATE)
                       AND (x.EndDate IS NULL OR CAST(@d AS DATE) < x.EndDate)) ba
       LEFT JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID
      WHERE e.EmployeeID = @id`,
    { id: int(employeeId), d: date(workDate) },
  );
  if (result.recordset.length === 0) {
    return null;
  }
  const row = result.recordset[0];
  return {
    employeeId: row.EmployeeID,
    fullName: row.FullName,
    role: Role.toApi(row.Role),
    status: EmployeeStatus.toApi(row.Status),
    branchId: row.BranchID,
    openTime: row.OpenTime,
    closeTime: row.CloseTime,
  };
}

// true when the employee already has a Scheduled schedule for this shift on this day (ASG-03).
async function hasScheduled(executor, employeeId, workDate, shiftId) {
  const result = await query(
    executor,
    `SELECT CAST(CASE WHEN EXISTS (
              SELECT 1 FROM dbo.WORK_SCHEDULE
               WHERE EmployeeID = @id AND WorkDate = CAST(@d AS DATE) AND ShiftID = @shiftId AND Status = 'Scheduled')
            THEN 1 ELSE 0 END AS BIT) AS Taken`,
    { id: int(employeeId), d: date(workDate), shiftId: int(shiftId) },
  );
  return result.recordset[0].Taken;
}

// Returns the new work schedule id (status Scheduled).
async function insertSchedule(executor, employeeId, shiftId, workDate) {
  const result = await query(
    executor,
    `INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status)
     VALUES (@id, @shiftId, CAST(@d AS DATE), 'Scheduled');
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS WorkScheduleID;`,
    { id: int(employeeId), shiftId: int(shiftId), d: date(workDate) },
  );
  return result.recordset[0].WorkScheduleID;
}

// The Booked PT appointments of a work schedule.
async function countBookedAppointments(executor, workScheduleId) {
  const result = await query(
    executor,
    "SELECT COUNT(*) AS Booked FROM dbo.PT_APPOINTMENT WHERE WorkScheduleID = @id AND Status = 'Booked'",
    { id: int(workScheduleId) },
  );
  return result.recordset[0].Booked;
}

// Scheduled -> Cancelled, only if still Scheduled (conditional update). The trigger TR_WorkSchedule_Rules then
// cancels its Booked appointments (CancelledBy System) and the appointment trigger returns their sessions.
// Returns true when the row was updated.
async function cancelSchedule(executor, workScheduleId) {
  const result = await query(
    executor,
    "UPDATE dbo.WORK_SCHEDULE SET Status = 'Cancelled' WHERE WorkScheduleID = @id AND Status = 'Scheduled'",
    { id: int(workScheduleId) },
  );
  return result.rowsAffected[0] === 1;
}

module.exports = {
  listShifts,
  findShift,
  checkShift,
  insertShift,
  updateShift,
  deleteShift,
  listTimeSlotIdsInShift,
  listSchedules,
  findSchedule,
  findEmployeeOn,
  hasScheduled,
  insertSchedule,
  countBookedAppointments,
  cancelSchedule,
};
