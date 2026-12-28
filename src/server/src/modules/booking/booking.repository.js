'use strict';
// SQL of PT booking: PT_APPOINTMENT, BOOKING_REQUEST, WORK_SCHEDULE, TIME_SLOT, EMPLOYEE.
// The date, time and branch of a session are not stored: they come from the work schedule and the time slot
// (dbo.vw_PTAppointment_Detail, PT-08). RemainingSessions is changed only by the trigger TR_PTAppointment_Rules.
// Every function takes `executor`: the transaction to use, or null to use the connection pool.
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');
const { AppointmentStatus, BookingRequestStatus, CancelledBy } = require('../../shared/enums');
const { toIsoDate, toTime, toIsoDateTime } = require('../../shared/dates');

function int(value) {
  return [sql.Int, value === undefined ? null : value];
}
function date(value) {
  return [sql.VarChar(10), value || null];
}
// { items, totalItems } of a paged list; every row carries TotalItems (COUNT(*) OVER ()).
function pageOf(result, toItem) {
  const rows = result.recordset;
  return { items: rows.map(toItem), totalItems: rows.length > 0 ? rows[0].TotalItems : 0 };
}
function timeSlotOf(row) {
  return { timeSlotId: row.TimeSlotID, startTime: toTime(row.StartTime), endTime: toTime(row.EndTime) };
}

// ---------- Appointments ----------

const SELECT_APPOINTMENTS = `
  SELECT d.AppointmentID, d.PurchasedPackageID, d.MemberID, d.MemberName, d.TrainerID, d.TrainerName,
         d.WorkScheduleID, d.WorkDate, d.TimeSlotID, d.StartTime, d.EndTime, d.StartsAt, d.EndsAt,
         d.BranchID, d.BranchName, d.Status, d.Rating, d.CancelledBy, d.CancelledAt, d.CommissionAmount, d.Note,
         pp.RemainingSessions,
         CAST(CASE WHEN d.StartsAt <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END AS BIT) AS HasStarted,
         CAST(CASE WHEN d.EndsAt   <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END AS BIT) AS HasEnded,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.vw_PTAppointment_Detail d
    JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = d.PurchasedPackageID`;

function toAppointment(row) {
  return {
    appointmentId: row.AppointmentID,
    purchasedPackageId: row.PurchasedPackageID,
    status: AppointmentStatus.toApi(row.Status),
    date: toIsoDate(row.WorkDate),
    timeSlot: timeSlotOf(row),
    startsAt: toIsoDateTime(row.StartsAt),
    endsAt: toIsoDateTime(row.EndsAt),
    hasStarted: row.HasStarted,
    hasEnded: row.HasEnded,
    member: { memberId: row.MemberID, fullName: row.MemberName },
    trainer: { trainerId: row.TrainerID, fullName: row.TrainerName },
    branch: { branchId: row.BranchID, branchName: row.BranchName },
    workScheduleId: row.WorkScheduleID,
    cancelledBy: CancelledBy.toApi(row.CancelledBy),
    cancelledAt: toIsoDateTime(row.CancelledAt),
    rating: row.Rating,
    commissionAmount: row.CommissionAmount === null ? null : Number(row.CommissionAmount),
    note: row.Note,
    remainingSessions: row.RemainingSessions,
  };
}

// GET /pt-appointments. filters: memberId, trainerId, branchId, purchasedPackageId, status, from, to, sort
async function listAppointments(executor, filters, paging) {
  const order = filters.sort === '-date' ? 'd.StartsAt DESC, d.AppointmentID DESC' : 'd.StartsAt, d.AppointmentID';
  const result = await query(
    executor,
    `${SELECT_APPOINTMENTS}
      WHERE (@memberId IS NULL OR d.MemberID = @memberId)
        AND (@trainerId IS NULL OR d.TrainerID = @trainerId)
        AND (@branchId IS NULL OR d.BranchID = @branchId)
        AND (@pp IS NULL OR d.PurchasedPackageID = @pp)
        AND (@status IS NULL OR d.Status = @status)
        AND (@from IS NULL OR d.WorkDate >= CAST(@from AS DATE))
        AND (@to IS NULL OR d.WorkDate <= CAST(@to AS DATE))
      ORDER BY ${order}
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    {
      memberId: int(filters.memberId),
      trainerId: int(filters.trainerId),
      branchId: int(filters.branchId),
      pp: int(filters.purchasedPackageId),
      status: [sql.VarChar(20), AppointmentStatus.toDb(filters.status) || null],
      from: date(filters.from),
      to: date(filters.to),
      offset: int(paging.offset),
      limit: int(paging.limit),
    },
  );
  return pageOf(result, toAppointment);
}

// One appointment, or null. lock = true keeps the row locked until the transaction ends.
async function findAppointment(executor, appointmentId, lock) {
  if (lock) {
    await query(executor, 'SELECT AppointmentID FROM dbo.PT_APPOINTMENT WITH (UPDLOCK, ROWLOCK) WHERE AppointmentID = @id', {
      id: int(appointmentId),
    });
  }
  const result = await query(executor, `${SELECT_APPOINTMENTS} WHERE d.AppointmentID = @id`, { id: int(appointmentId) });
  return result.recordset[0] ? toAppointment(result.recordset[0]) : null;
}

// The work schedule and time slot chosen for a booking, with the facts the service checks (PT-02).
async function findScheduleSlot(executor, workScheduleId, timeSlotId) {
  const result = await query(
    executor,
    `SELECT ws.WorkScheduleID, ws.EmployeeID, e.Role, e.Status AS EmployeeStatus, ws.WorkDate, ws.Status,
            wd.BranchID, wd.BranchName, t.TimeSlotID, t.StartTime, t.EndTime,
            CAST(CASE WHEN t.StartTime >= s.StartTime AND t.EndTime <= s.EndTime THEN 1 ELSE 0 END AS BIT) AS InsideShift,
            CAST(CASE WHEN CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME) <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END AS BIT) AS HasStarted
       FROM dbo.WORK_SCHEDULE ws WITH (UPDLOCK, ROWLOCK)
       JOIN dbo.EMPLOYEE e                ON e.EmployeeID = ws.EmployeeID
       JOIN dbo.WORK_SHIFT s              ON s.ShiftID = ws.ShiftID
       JOIN dbo.vw_WorkSchedule_Detail wd ON wd.WorkScheduleID = ws.WorkScheduleID
       CROSS JOIN dbo.TIME_SLOT t
      WHERE ws.WorkScheduleID = @ws AND t.TimeSlotID = @slot`,
    { ws: int(workScheduleId), slot: int(timeSlotId) },
  );
  return result.recordset[0] || null;
}

// Is there a non-cancelled appointment in this work schedule and time slot? UPDLOCK + HOLDLOCK make a second
// booking of the same slot wait for the first one and then see it (PT-03). The unique index UQ_PTAP_Slot is
// the last line of defence.
async function isSlotTaken(tx, workScheduleId, timeSlotId) {
  const result = await query(
    tx,
    `SELECT COUNT(*) AS N FROM dbo.PT_APPOINTMENT WITH (UPDLOCK, HOLDLOCK)
      WHERE WorkScheduleID = @ws AND TimeSlotID = @slot AND Status <> 'Cancelled'`,
    { ws: int(workScheduleId), slot: int(timeSlotId) },
  );
  return result.recordset[0].N > 0;
}

// Another activity of the member on the same date and time slot: a non-cancelled appointment (any package,
// any PT) or a Registered group session (PT-03, GRP-10).
async function memberHasOverlap(tx, memberId, workDate, timeSlotId) {
  const result = await query(
    tx,
    `SELECT (SELECT COUNT(*)
               FROM dbo.PT_APPOINTMENT a WITH (HOLDLOCK)
               JOIN dbo.WORK_SCHEDULE ws     ON ws.WorkScheduleID = a.WorkScheduleID
               JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = a.PurchasedPackageID
               JOIN dbo.INVOICE v            ON v.InvoiceID = pp.InvoiceID
              WHERE v.MemberID = @memberId AND ws.WorkDate = CAST(@workDate AS DATE)
                AND a.TimeSlotID = @slot AND a.Status <> 'Cancelled')
          + (SELECT COUNT(*) FROM dbo.vw_Member_GroupSlot g WITH (NOEXPAND)
              WHERE g.MemberID = @memberId AND g.SessionDate = CAST(@workDate AS DATE) AND g.TimeSlotID = @slot) AS N`,
    { memberId: int(memberId), workDate: date(workDate), slot: int(timeSlotId) },
  );
  return result.recordset[0].N > 0;
}

// Appointments (Booked, Completed, NoShow) plus Pending requests of a package in the week (Monday to Sunday)
// of a date and on that date (PT-02, REQ-03). The week is DATEDIFF(DAY, 0, d) / 7: day 0 (1 Jan 1900) is a Monday.
// Same count as the trigger TR_PTAppointment_Rules (error 50049).
async function packageActivity(executor, purchasedPackageId, activityDate) {
  const result = await query(
    executor,
    `SELECT COUNT(*) AS WeekCount,
            SUM(CASE WHEN x.d = CAST(@d AS DATE) THEN 1 ELSE 0 END) AS DayCount
       FROM (SELECT ws.WorkDate AS d
               FROM dbo.PT_APPOINTMENT a
               JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
              WHERE a.PurchasedPackageID = @pp AND a.Status <> 'Cancelled'
             UNION ALL
             SELECT r.RequestedDate
               FROM dbo.BOOKING_REQUEST r
              WHERE r.PurchasedPackageID = @pp AND r.Status = 'Pending') x
      WHERE DATEDIFF(DAY, 0, x.d) / 7 = DATEDIFF(DAY, 0, CAST(@d AS DATE)) / 7`,
    { pp: int(purchasedPackageId), d: date(activityDate) },
  );
  const row = result.recordset[0];
  return { weekCount: row.WeekCount || 0, dayCount: row.DayCount || 0 };
}

// Inserts a Booked appointment; the trigger takes one session from the package (PKG-05).
async function insertAppointment(tx, appointment) {
  const result = await query(
    tx,
    `INSERT INTO dbo.PT_APPOINTMENT (PurchasedPackageID, WorkScheduleID, TimeSlotID, Status)
     VALUES (@pp, @ws, @slot, 'Booked');
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS AppointmentID;`,
    { pp: int(appointment.purchasedPackageId), ws: int(appointment.workScheduleId), slot: int(appointment.timeSlotId) },
  );
  return result.recordset[0].AppointmentID;
}

// Booked -> Cancelled; the trigger returns the session. Returns the number of rows changed (0 or 1).
async function cancelAppointment(tx, appointmentId, cancelledBy) {
  const result = await query(
    tx,
    `UPDATE dbo.PT_APPOINTMENT SET Status = 'Cancelled', CancelledBy = @by, CancelledAt = DATEADD(HOUR, 7, GETUTCDATE())
      WHERE AppointmentID = @id AND Status = 'Booked'`,
    { id: int(appointmentId), by: [sql.VarChar(20), CancelledBy.toDb(cancelledBy)] },
  );
  return result.rowsAffected[0];
}

// Booked -> NoShow: the member did not come, the session is lost (PT-06).
async function markNoShow(tx, appointmentId) {
  const result = await query(tx, "UPDATE dbo.PT_APPOINTMENT SET Status = 'NoShow' WHERE AppointmentID = @id AND Status = 'Booked'", {
    id: int(appointmentId),
  });
  return result.rowsAffected[0];
}

// Booked -> Completed, copying the PT's current SessionCommission and storing the optional note (PT-07).
async function completeAppointment(tx, appointmentId, trainerId, note) {
  const result = await query(
    tx,
    `UPDATE a SET Status = 'Completed', CommissionAmount = e.SessionCommission, Note = @note
       FROM dbo.PT_APPOINTMENT a
       JOIN dbo.EMPLOYEE e ON e.EmployeeID = @trainerId
      WHERE a.AppointmentID = @id AND a.Status = 'Booked' AND e.SessionCommission IS NOT NULL`,
    { id: int(appointmentId), trainerId: int(trainerId), note: [sql.NVarChar(1000), note || null] },
  );
  return result.rowsAffected[0];
}

// Sets the rating of a completed, not yet rated appointment (PT-09).
async function rateAppointment(tx, appointmentId, rating) {
  const result = await query(
    tx,
    `UPDATE dbo.PT_APPOINTMENT SET Rating = @rating
      WHERE AppointmentID = @id AND Status = 'Completed' AND Rating IS NULL`,
    { id: int(appointmentId), rating: [sql.TinyInt, rating] },
  );
  return result.rowsAffected[0];
}

// Notes of the completed sessions of a package, oldest first (PT-10).
async function findSessionNotes(executor, purchasedPackageId) {
  const result = await query(
    executor,
    `SELECT d.AppointmentID, d.WorkDate, d.TrainerID, d.TrainerName, d.Note
       FROM dbo.vw_PTAppointment_Detail d
      WHERE d.PurchasedPackageID = @pp AND d.Status = 'Completed'
      ORDER BY d.StartsAt`,
    { pp: int(purchasedPackageId) },
  );
  return result.recordset.map(function (row) {
    return {
      appointmentId: row.AppointmentID,
      date: toIsoDate(row.WorkDate),
      trainer: { trainerId: row.TrainerID, fullName: row.TrainerName },
      note: row.Note,
    };
  });
}

// ---------- Free slots, trainers, time slots ----------

// Free slots of every working PT on a date (PT-04): inside a Scheduled shift, no non-cancelled appointment,
// not started. filters: { date, branchId?, trainerId? }
async function findFreeSlots(executor, filters) {
  const result = await query(
    executor,
    `SELECT f.WorkScheduleID, f.TrainerID, e.FullName AS TrainerName, f.BranchID, b.BranchName,
            f.TimeSlotID, f.StartTime, f.EndTime
       FROM dbo.vw_PT_FreeSlot f
       JOIN dbo.EMPLOYEE e    ON e.EmployeeID = f.TrainerID
       LEFT JOIN dbo.BRANCH b ON b.BranchID = f.BranchID
      WHERE f.WorkDate = CAST(@workDate AS DATE) AND f.StartsAt > DATEADD(HOUR, 7, GETUTCDATE())
        AND (@branchId IS NULL OR f.BranchID = @branchId)
        AND (@trainerId IS NULL OR f.TrainerID = @trainerId)
      ORDER BY f.StartTime, e.FullName`,
    { workDate: date(filters.date), branchId: int(filters.branchId), trainerId: int(filters.trainerId) },
  );
  return result.recordset.map(function (row) {
    return {
      workScheduleId: row.WorkScheduleID,
      trainer: { trainerId: row.TrainerID, fullName: row.TrainerName },
      branch: { branchId: row.BranchID, branchName: row.BranchName },
      timeSlot: timeSlotOf(row),
    };
  });
}

// Working PTs (optionally of one branch) with their average rating.
async function findTrainers(executor, branchId) {
  const result = await query(
    executor,
    `SELECT e.EmployeeID, e.FullName, cb.BranchID, cb.BranchName, p.AverageRating, p.RatingCount
       FROM dbo.EMPLOYEE e
       JOIN dbo.vw_Employee_CurrentBranch cb ON cb.EmployeeID = e.EmployeeID
       LEFT JOIN dbo.vw_PT_Performance p     ON p.TrainerID = e.EmployeeID
      WHERE e.Role = 'PT' AND e.Status = 'Working' AND (@branchId IS NULL OR cb.BranchID = @branchId)
      ORDER BY e.FullName`,
    { branchId: int(branchId) },
  );
  return result.recordset.map(function (row) {
    return {
      trainerId: row.EmployeeID,
      fullName: row.FullName,
      branch: { branchId: row.BranchID, branchName: row.BranchName },
      averageRating: row.AverageRating === null ? null : Number(row.AverageRating),
      ratingCount: row.RatingCount || 0,
    };
  });
}

// One employee: role, status and session commission.
async function findEmployee(executor, employeeId) {
  const result = await query(executor, 'SELECT EmployeeID, FullName, Role, Status, SessionCommission FROM dbo.EMPLOYEE WHERE EmployeeID = @id', {
    id: int(employeeId),
  });
  return result.recordset[0] || null;
}

// GET /time-slots: the one-hour slots, with isUsed (used by an appointment, a request or a group session: it cannot change).
async function listTimeSlots(executor) {
  const result = await query(
    executor,
    `SELECT t.TimeSlotID, t.StartTime, t.EndTime,
            CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.PT_APPOINTMENT a WHERE a.TimeSlotID = t.TimeSlotID)
                        OR EXISTS (SELECT 1 FROM dbo.BOOKING_REQUEST r WHERE r.TimeSlotID = t.TimeSlotID)
                        OR EXISTS (SELECT 1 FROM dbo.GROUP_SESSION g WHERE g.TimeSlotID = t.TimeSlotID)
                      THEN 1 ELSE 0 END AS BIT) AS IsUsed
       FROM dbo.TIME_SLOT t ORDER BY t.StartTime`,
  );
  return result.recordset.map(function (row) {
    return { ...timeSlotOf(row), isUsed: row.IsUsed };
  });
}

// One time slot, with HasStarted on a date.
async function findTimeSlot(executor, timeSlotId, onDate) {
  const result = await query(
    executor,
    `SELECT t.TimeSlotID, t.StartTime, t.EndTime,
            CAST(CASE WHEN CAST(CAST(@d AS DATE) AS DATETIME) + CAST(t.StartTime AS DATETIME) <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END AS BIT) AS HasStarted
       FROM dbo.TIME_SLOT t WHERE t.TimeSlotID = @id`,
    { id: int(timeSlotId), d: date(onDate) },
  );
  return result.recordset[0] || null;
}

// ---------- Booking requests (REQ-01..REQ-06) ----------

const SELECT_REQUESTS = `
  SELECT r.RequestID, r.PurchasedPackageID, r.RequestedDate, r.TimeSlotID, t.StartTime, t.EndTime,
         r.BranchID, b.BranchName, r.CreatedAt, r.Status, v.MemberID, m.FullName AS MemberName,
         CAST(CASE WHEN CAST(r.RequestedDate AS DATETIME) + CAST(t.StartTime AS DATETIME) <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END AS BIT) AS IsExpired,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.BOOKING_REQUEST r
    JOIN dbo.TIME_SLOT t          ON t.TimeSlotID = r.TimeSlotID
    LEFT JOIN dbo.BRANCH b        ON b.BranchID = r.BranchID
    JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = r.PurchasedPackageID
    JOIN dbo.INVOICE v            ON v.InvoiceID = pp.InvoiceID
    JOIN dbo.MEMBER m             ON m.MemberID = v.MemberID`;

function toRequest(row) {
  return {
    requestId: row.RequestID,
    purchasedPackageId: row.PurchasedPackageID,
    member: { memberId: row.MemberID, fullName: row.MemberName },
    requestedDate: toIsoDate(row.RequestedDate),
    timeSlot: timeSlotOf(row),
    branch: row.BranchID ? { branchId: row.BranchID, branchName: row.BranchName } : null,
    createdAt: toIsoDateTime(row.CreatedAt),
    status: BookingRequestStatus.toApi(row.Status),
    isExpired: row.IsExpired, // a Pending request whose slot has started (derived, REQ-06)
  };
}

async function findRequest(executor, requestId) {
  const result = await query(executor, `${SELECT_REQUESTS} WHERE r.RequestID = @id`, { id: int(requestId) });
  return result.recordset[0] ? toRequest(result.recordset[0]) : null;
}

// filters: memberId, branchId (the request names this branch or no branch), purchasedPackageId, date, from, to, status
async function listRequests(executor, filters, paging) {
  const result = await query(
    executor,
    `${SELECT_REQUESTS}
      WHERE (@memberId IS NULL OR v.MemberID = @memberId)
        AND (@branchId IS NULL OR r.BranchID = @branchId OR r.BranchID IS NULL)
        AND (@pp IS NULL OR r.PurchasedPackageID = @pp)
        AND (@from IS NULL OR r.RequestedDate >= CAST(@from AS DATE))
        AND (@to IS NULL OR r.RequestedDate <= CAST(@to AS DATE))
        AND (@status IS NULL OR r.Status = @status)
      ORDER BY r.RequestedDate, t.StartTime, r.RequestID
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    {
      memberId: int(filters.memberId),
      branchId: int(filters.branchId),
      pp: int(filters.purchasedPackageId),
      from: date(filters.date || filters.from),
      to: date(filters.date || filters.to),
      status: [sql.VarChar(10), BookingRequestStatus.toDb(filters.status) || null],
      offset: int(paging.offset),
      limit: int(paging.limit),
    },
  );
  return pageOf(result, toRequest);
}

async function insertRequest(tx, request) {
  const result = await query(
    tx,
    `INSERT INTO dbo.BOOKING_REQUEST (PurchasedPackageID, TimeSlotID, BranchID, RequestedDate)
     VALUES (@pp, @slot, @branchId, CAST(@d AS DATE));
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS RequestID;`,
    {
      pp: int(request.purchasedPackageId),
      slot: int(request.timeSlotId),
      branchId: int(request.branchId),
      d: date(request.requestedDate),
    },
  );
  return result.recordset[0].RequestID;
}

// Pending -> Closed. Returns the number of rows changed (0 or 1).
async function closeRequest(tx, requestId) {
  const result = await query(tx, "UPDATE dbo.BOOKING_REQUEST SET Status = 'Closed' WHERE RequestID = @id AND Status = 'Pending'", {
    id: int(requestId),
  });
  return result.rowsAffected[0];
}

// Closes the Pending request of a package for a date and time slot (booking it closes it, REQ-05).
// Returns the id of the closed request, or null.
async function closeMatchingRequest(tx, purchasedPackageId, requestedDate, timeSlotId) {
  const result = await query(
    tx,
    // OUTPUT ... INTO: BOOKING_REQUEST has a trigger, and SQL Server refuses a plain OUTPUT on such a table.
    `DECLARE @closed TABLE (RequestID INT);
     UPDATE dbo.BOOKING_REQUEST SET Status = 'Closed'
     OUTPUT inserted.RequestID INTO @closed
      WHERE PurchasedPackageID = @pp AND RequestedDate = CAST(@d AS DATE) AND TimeSlotID = @slot AND Status = 'Pending';
     SELECT RequestID FROM @closed;`,
    { pp: int(purchasedPackageId), d: date(requestedDate), slot: int(timeSlotId) },
  );
  return result.recordset[0] ? result.recordset[0].RequestID : null;
}

// Is there a Pending request of this package for this date and time slot (REQ-04)?
async function hasPendingRequest(tx, purchasedPackageId, requestedDate, timeSlotId) {
  const result = await query(
    tx,
    `SELECT COUNT(*) AS N FROM dbo.BOOKING_REQUEST WITH (UPDLOCK, HOLDLOCK)
      WHERE PurchasedPackageID = @pp AND RequestedDate = CAST(@d AS DATE) AND TimeSlotID = @slot AND Status = 'Pending'`,
    { pp: int(purchasedPackageId), d: date(requestedDate), slot: int(timeSlotId) },
  );
  return result.recordset[0].N > 0;
}

// Members to notify when a PT slot becomes free (REQ-05): Pending requests for that date and time slot that
// name the branch of the slot or no branch, and whose slot has not started.
async function findRequestsToNotify(executor, freedSlot) {
  const result = await query(
    executor,
    `SELECT r.RequestID, a.Email, m.FullName, r.RequestedDate, t.StartTime, t.EndTime
       FROM dbo.BOOKING_REQUEST r
       JOIN dbo.TIME_SLOT t          ON t.TimeSlotID = r.TimeSlotID
       JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = r.PurchasedPackageID
       JOIN dbo.INVOICE v            ON v.InvoiceID = pp.InvoiceID
       JOIN dbo.MEMBER m             ON m.MemberID = v.MemberID
       JOIN dbo.ACCOUNT a            ON a.AccountID = m.AccountID
      WHERE r.Status = 'Pending' AND r.RequestedDate = CAST(@d AS DATE) AND r.TimeSlotID = @slot
        AND (r.BranchID IS NULL OR r.BranchID = @branchId)
        AND CAST(r.RequestedDate AS DATETIME) + CAST(t.StartTime AS DATETIME) > DATEADD(HOUR, 7, GETUTCDATE())`,
    { d: date(freedSlot.date), slot: int(freedSlot.timeSlotId), branchId: int(freedSlot.branchId) },
  );
  return result.recordset.map(function (row) {
    return {
      requestId: row.RequestID,
      email: row.Email,
      fullName: row.FullName,
      date: toIsoDate(row.RequestedDate),
      startTime: toTime(row.StartTime),
      endTime: toTime(row.EndTime),
    };
  });
}

// ---------- Ratings and commission ----------

async function listRatings(executor, filters, paging) {
  const result = await query(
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
      trainerId: int(filters.trainerId),
      branchId: int(filters.branchId),
      from: date(filters.from),
      to: date(filters.to),
      offset: int(paging.offset),
      limit: int(paging.limit),
    },
  );
  return pageOf(result, function (row) {
    return {
      appointmentId: row.AppointmentID,
      date: toIsoDate(row.WorkDate),
      timeSlot: timeSlotOf(row),
      trainer: { trainerId: row.TrainerID, fullName: row.TrainerName },
      member: { memberId: row.MemberID, fullName: row.MemberName },
      branch: { branchId: row.BranchID, branchName: row.BranchName },
      rating: row.Rating,
      averageRating: Number(row.AverageRating),
    };
  });
}

// Completed sessions of a month with their stored commission and the branch of the session (PT-07, PT-08, SAL-03).
async function findCommissionLines(executor, filters) {
  const result = await query(
    executor,
    `SELECT d.AppointmentID, d.WorkDate, d.TrainerID, d.TrainerName, d.BranchID, d.BranchName, d.CommissionAmount
       FROM dbo.vw_PTAppointment_Detail d
      WHERE d.Status = 'Completed' AND YEAR(d.WorkDate) = @year AND MONTH(d.WorkDate) = @month
        AND (@trainerId IS NULL OR d.TrainerID = @trainerId)
        AND (@branchId IS NULL OR d.BranchID = @branchId)
      ORDER BY d.TrainerID, d.WorkDate, d.StartTime`,
    { year: int(filters.year), month: int(filters.month), trainerId: int(filters.trainerId), branchId: int(filters.branchId) },
  );
  return result.recordset.map(function (row) {
    return {
      appointmentId: row.AppointmentID,
      date: toIsoDate(row.WorkDate),
      trainer: { trainerId: row.TrainerID, fullName: row.TrainerName },
      branch: { branchId: row.BranchID, branchName: row.BranchName },
      commissionAmount: Number(row.CommissionAmount),
    };
  });
}

module.exports = {
  listAppointments,
  findAppointment,
  findScheduleSlot,
  isSlotTaken,
  memberHasOverlap,
  packageActivity,
  insertAppointment,
  cancelAppointment,
  markNoShow,
  completeAppointment,
  rateAppointment,
  findSessionNotes,
  findFreeSlots,
  findTrainers,
  findEmployee,
  listTimeSlots,
  findTimeSlot,
  findRequest,
  listRequests,
  insertRequest,
  closeRequest,
  closeMatchingRequest,
  hasPendingRequest,
  findRequestsToNotify,
  listRatings,
  findCommissionLines,
};
