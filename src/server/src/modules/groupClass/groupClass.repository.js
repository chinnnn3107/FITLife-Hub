"use strict";
// SQL of group classes: GROUP_CLASS_CATEGORY, GROUP_CLASS, GROUP_SESSION, GROUP_PARTICIPATION.
// The branch of a session is not stored: it is the branch of the instructor's assignment on the session date
// (dbo.vw_GroupSession_Detail, GRP-03), and so are the registered count and the free places.
// Every function takes `executor`: the transaction to use, or null to use the connection pool.
const { sql } = require("../../db/pool");
const { query } = require("../../db/unitOfWork");
const {
  GroupSessionStatus,
  GroupParticipationStatus,
} = require("../../shared/enums");
const { toIsoDate, toTime, toIsoDateTime } = require("../../shared/dates");

function int(value) {
  return [sql.Int, value === undefined ? null : value];
}
function date(value) {
  return [sql.VarChar(10), value || null];
}
function name(value) {
  return [sql.NVarChar(100), value];
}

// ---------- Categories and classes (UC 2.46, GRP-01, GRP-02) ----------

// GET /group-class-categories: every category with its classes, by name.
async function listCategories(executor) {
  const result = await query(
    executor,
    `SELECT c.GroupClassCategoryID, c.CategoryName, gc.GroupClassID, gc.ClassName
       FROM dbo.GROUP_CLASS_CATEGORY c
       LEFT JOIN dbo.GROUP_CLASS gc ON gc.GroupClassCategoryID = c.GroupClassCategoryID
      ORDER BY c.CategoryName, gc.ClassName`,
  );

  const categories = [];
  for (const row of result.recordset) {
    let category = categories.find(
      (c) => c.groupClassCategoryId === row.GroupClassCategoryID,
    );

    if (!category) {
      category = {
        groupClassCategoryId: row.GroupClassCategoryID,
        categoryName: row.CategoryName,
        classes: [],
      };
      categories.push(category);
    }

    if (row.GroupClassID)
      category.classes.push({
        groupClassId: row.GroupClassID,
        className: row.ClassName,
      });
  }
  return categories;
}

async function findCategory(executor, categoryId) {
  const result = await query(
    executor,
    `SELECT c.GroupClassCategoryID, c.CategoryName,
            (SELECT COUNT(*) FROM dbo.GROUP_CLASS gc WHERE gc.GroupClassCategoryID = c.GroupClassCategoryID) AS ClassCount
       FROM dbo.GROUP_CLASS_CATEGORY c WHERE c.GroupClassCategoryID = @id`,
    { id: int(categoryId) },
  );

  const row = result.recordset[0];
  if (!row) return null;

  return {
    groupClassCategoryId: row.GroupClassCategoryID,
    categoryName: row.CategoryName,
    classCount: row.ClassCount,
  };
}

// Is the name used by another category? (case-insensitive, like the unique index UQ_GCC_Name)
async function categoryNameTaken(executor, categoryName, exceptId) {
  const result = await query(
    executor,
    `SELECT COUNT(*) AS N FROM dbo.GROUP_CLASS_CATEGORY
      WHERE CategoryName = @name AND (@except IS NULL OR GroupClassCategoryID <> @except)`,
    { name: name(categoryName), except: int(exceptId) },
  );
  return result.recordset[0].N > 0;
}

async function insertCategory(executor, categoryName) {
  const result = await query(
    executor,
    `INSERT INTO dbo.GROUP_CLASS_CATEGORY (CategoryName) VALUES (@name);
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS Id;`,
    { name: name(categoryName) },
  );
  return result.recordset[0].Id;
}

async function renameCategory(executor, categoryId, categoryName) {
  const result = await query(
    executor,
    "UPDATE dbo.GROUP_CLASS_CATEGORY SET CategoryName = @name WHERE GroupClassCategoryID = @id",
    {
      id: int(categoryId),
      name: name(categoryName),
    },
  );
  return result.rowsAffected[0] === 1;
}

// Deletes a category without classes. Returns false when it has classes (GRP-02) or does not exist.
async function deleteCategory(executor, categoryId) {
  const result = await query(
    executor,
    `DELETE FROM dbo.GROUP_CLASS_CATEGORY
      WHERE GroupClassCategoryID = @id
        AND NOT EXISTS (SELECT 1 FROM dbo.GROUP_CLASS gc WHERE gc.GroupClassCategoryID = @id)`,
    { id: int(categoryId) },
  );
  return result.rowsAffected[0] === 1;
}

async function findClass(executor, groupClassId) {
  const result = await query(
    executor,
    `SELECT gc.GroupClassID, gc.ClassName, gc.GroupClassCategoryID, c.CategoryName,
            (SELECT COUNT(*) FROM dbo.GROUP_SESSION gs WHERE gs.GroupClassID = gc.GroupClassID) AS SessionCount
       FROM dbo.GROUP_CLASS gc
       JOIN dbo.GROUP_CLASS_CATEGORY c ON c.GroupClassCategoryID = gc.GroupClassCategoryID
      WHERE gc.GroupClassID = @id`,
    { id: int(groupClassId) },
  );
  const row = result.recordset[0];
  if (!row) return null;
  return {
    groupClassId: row.GroupClassID,
    className: row.ClassName,
    category: {
      groupClassCategoryId: row.GroupClassCategoryID,
      categoryName: row.CategoryName,
    },
    sessionCount: row.SessionCount,
  };
}

async function classNameTaken(executor, className, exceptId) {
  const result = await query(
    executor,
    `SELECT COUNT(*) AS N FROM dbo.GROUP_CLASS
      WHERE ClassName = @name AND (@except IS NULL OR GroupClassID <> @except)`,
    { name: name(className), except: int(exceptId) },
  );
  return result.recordset[0].N > 0;
}

async function insertClass(executor, groupClass) {
  const result = await query(
    executor,
    `INSERT INTO dbo.GROUP_CLASS (ClassName, GroupClassCategoryID) VALUES (@name, @category);
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS Id;`,
    {
      name: name(groupClass.className),
      category: int(groupClass.groupClassCategoryId),
    },
  );
  return result.recordset[0].Id;
}

async function updateClass(executor, groupClassId, groupClass) {
  const result = await query(
    executor,
    "UPDATE dbo.GROUP_CLASS SET ClassName = @name, GroupClassCategoryID = @category WHERE GroupClassID = @id",
    {
      id: int(groupClassId),
      name: name(groupClass.className),
      category: int(groupClass.groupClassCategoryId),
    },
  );
  return result.rowsAffected[0] === 1;
}

// Deletes a class without sessions. Returns false when it has sessions (GRP-02) or does not exist.
async function deleteClass(executor, groupClassId) {
  const result = await query(
    executor,
    `DELETE FROM dbo.GROUP_CLASS
      WHERE GroupClassID = @id
        AND NOT EXISTS (SELECT 1 FROM dbo.GROUP_SESSION gs WHERE gs.GroupClassID = @id)`,
    { id: int(groupClassId) },
  );
  return result.rowsAffected[0] === 1;
}

// ---------- Sessions (UC 2.10, 2.44, 2.45; GRP-03 to GRP-07) ----------

// @memberId (or NULL) adds the registration status of that member to each row.
const SELECT_SESSIONS = `
  SELECT d.GroupSessionID, d.SessionDate, d.TimeSlotID, d.StartTime, d.EndTime, d.StartsAt, d.EndsAt,
         d.GroupClassID, d.ClassName, d.GroupClassCategoryID, d.CategoryName, d.InstructorID, d.InstructorName,
         d.BranchID, d.BranchName, d.Capacity, d.RegisteredCount, d.FreePlaces, d.Status,
         CAST(CASE WHEN d.StartsAt <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END AS BIT) AS HasStarted,
         CAST(CASE WHEN d.EndsAt   <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END AS BIT) AS HasEnded,
         mine.Status AS MyStatus, mine.PurchasedPackageID AS MyPurchasedPackageID,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.vw_GroupSession_Detail d
    OUTER APPLY (SELECT TOP (1) p.Status, p.PurchasedPackageID
                   FROM dbo.vw_GroupParticipation_Detail p
                  WHERE p.GroupSessionID = d.GroupSessionID AND p.MemberID = @memberId
                  ORDER BY CASE WHEN p.Status = 'Registered' THEN 0 ELSE 1 END) mine`;

function toSession(row) {
  return {
    groupSessionId: row.GroupSessionID,
    sessionDate: toIsoDate(row.SessionDate),
    timeSlot: {
      timeSlotId: row.TimeSlotID,
      startTime: toTime(row.StartTime),
      endTime: toTime(row.EndTime),
    },
    startsAt: toIsoDateTime(row.StartsAt),
    endsAt: toIsoDateTime(row.EndsAt),
    hasStarted: row.HasStarted,
    hasEnded: row.HasEnded,
    groupClass: { groupClassId: row.GroupClassID, className: row.ClassName },
    category: {
      groupClassCategoryId: row.GroupClassCategoryID,
      categoryName: row.CategoryName,
    },
    instructor: {
      instructorId: row.InstructorID,
      fullName: row.InstructorName,
    },
    branch: row.BranchID
      ? { branchId: row.BranchID, branchName: row.BranchName }
      : null,
    capacity: row.Capacity,
    registeredCount: row.RegisteredCount,
    freePlaces: row.FreePlaces,
    status: GroupSessionStatus.toApi(row.Status),
    myRegistrationStatus: GroupParticipationStatus.toApi(row.MyStatus),
    myPurchasedPackageId:
      row.MyPurchasedPackageID === undefined ? null : row.MyPurchasedPackageID,
  };
}

// GET /group-sessions. filters: branchId, groupClassCategoryId, groupClassId, instructorId, from, to, status,
// mine (with memberId: only the sessions the member registered for), memberId.
async function listSessions(executor, filters, paging) {
  const result = await query(
    executor,
    `${SELECT_SESSIONS}
      WHERE (@branchId IS NULL OR d.BranchID = @branchId)
        AND (@categoryId IS NULL OR d.GroupClassCategoryID = @categoryId)
        AND (@classId IS NULL OR d.GroupClassID = @classId)
        AND (@instructorId IS NULL OR d.InstructorID = @instructorId)
        AND (@from IS NULL OR d.SessionDate >= CAST(@from AS DATE))
        AND (@to IS NULL OR d.SessionDate <= CAST(@to AS DATE))
        AND (@status IS NULL OR d.Status = @status)
        AND (@mine = 0 OR mine.Status IS NOT NULL)
      ORDER BY d.StartsAt, d.GroupSessionID
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    {
      memberId: int(filters.memberId),
      branchId: int(filters.branchId),
      categoryId: int(filters.groupClassCategoryId),
      classId: int(filters.groupClassId),
      instructorId: int(filters.instructorId),
      from: date(filters.from),
      to: date(filters.to),
      status: [
        sql.VarChar(20),
        GroupSessionStatus.toDb(filters.status) || null,
      ],
      mine: [sql.Bit, filters.mine ? 1 : 0],
      offset: int(paging.offset),
      limit: int(paging.limit),
    },
  );

  const rows = result.recordset;
  return {
    items: rows.map(toSession),
    totalItems: rows.length > 0 ? rows[0].TotalItems : 0,
  };
}

// One session, or null. lock = true locks the GROUP_SESSION row until the transaction ends (UPDLOCK, HOLDLOCK),
// so that two registrations of the last place are counted one after the other (GRP-09).
async function findSession(executor, groupSessionId, lock, memberId) {
  if (lock) {
    await query(
      executor,
      "SELECT GroupSessionID FROM dbo.GROUP_SESSION WITH (UPDLOCK, HOLDLOCK) WHERE GroupSessionID = @id",
      {
        id: int(groupSessionId),
      },
    );
  }

  const result = await query(
    executor,
    `${SELECT_SESSIONS} WHERE d.GroupSessionID = @id`,
    {
      id: int(groupSessionId),
      memberId: int(memberId),
    },
  );
  return result.recordset[0] ? toSession(result.recordset[0]) : null;
}

// The registrations of a session (staff view), Registered first.
// onlyRegistered = true: leave out the Cancelled participations (UC 2.45, step 5).
async function findRegistrations(executor, groupSessionId, onlyRegistered = false) {
  const result = await query(
    executor,
    `SELECT p.PurchasedPackageID, p.MemberID, p.MemberName, p.Status
       FROM dbo.vw_GroupParticipation_Detail p
      WHERE p.GroupSessionID = @id
        AND (@onlyRegistered = 0 OR p.Status = 'Registered')
      ORDER BY CASE WHEN p.Status = 'Registered' THEN 0 ELSE 1 END, p.MemberName`,
    { id: int(groupSessionId), onlyRegistered: [sql.Bit, onlyRegistered ? 1 : 0] },
  );
  return result.recordset.map((row) => ({
    purchasedPackageId: row.PurchasedPackageID,
    member: { memberId: row.MemberID, fullName: row.MemberName },
    status: GroupParticipationStatus.toApi(row.Status),
  }));
}

// The registered members with their email, to tell them that a session is cancelled.
async function findRegisteredContacts(executor, groupSessionId) {
  const result = await query(
    executor,
    `SELECT p.MemberID, p.MemberName, a.Email
       FROM dbo.vw_GroupParticipation_Detail p
       JOIN dbo.MEMBER m  ON m.MemberID = p.MemberID
       JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID
      WHERE p.GroupSessionID = @id AND p.Status = 'Registered'`,
    { id: int(groupSessionId) },
  );
  return result.recordset.map((row) => ({
    memberId: row.MemberID,
    fullName: row.MemberName,
    email: row.Email,
  }));
}

// The employee as an instructor on a date: role, status and the branch of the assignment covering the date,
// with the opening hours and the maximum capacity of that branch (GRP-03, GRP-05). null if not an employee.
async function findInstructorOn(executor, employeeId, onDate) {
  const result = await query(
    executor,
    `SELECT e.EmployeeID, e.FullName, e.Role, e.Status, ba.BranchID, b.BranchName, b.OpenTime, b.CloseTime, b.MaxCapacity
       FROM dbo.EMPLOYEE e
       OUTER APPLY (SELECT TOP (1) x.BranchID FROM dbo.BRANCH_ASSIGNMENT x
                     WHERE x.EmployeeID = e.EmployeeID AND x.StartDate <= CAST(@d AS DATE)
                       AND (x.EndDate IS NULL OR CAST(@d AS DATE) < x.EndDate)
                     ORDER BY x.StartDate DESC) ba
       LEFT JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID
      WHERE e.EmployeeID = @id`,
    { id: int(employeeId), d: date(onDate) },
  );
  return result.recordset[0] || null;
}

// A time slot on a date: its hours and whether it has started.
async function findTimeSlotOn(executor, timeSlotId, onDate) {
  const result = await query(
    executor,
    `SELECT t.TimeSlotID, t.StartTime, t.EndTime,
            CAST(CASE WHEN CAST(CAST(@d AS DATE) AS DATETIME) + CAST(t.StartTime AS DATETIME) <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END AS BIT) AS HasStarted
       FROM dbo.TIME_SLOT t WHERE t.TimeSlotID = @id`,
    { id: int(timeSlotId), d: date(onDate) },
  );
  return result.recordset[0] || null;
}

// Does the instructor already teach another non-cancelled session on this date and time slot? (GRP-04)
// UPDLOCK + HOLDLOCK make a second creation of the same slot wait; UQ_GS_Instructor is the last line of defence.
async function instructorSlotTaken(
  tx,
  employeeId,
  onDate,
  timeSlotId,
  exceptSessionId,
) {
  const result = await query(
    tx,
    `SELECT COUNT(*) AS N FROM dbo.GROUP_SESSION WITH (UPDLOCK, HOLDLOCK)
      WHERE EmployeeID = @e AND SessionDate = CAST(@d AS DATE) AND TimeSlotID = @slot AND Status <> 'Cancelled'
        AND (@except IS NULL OR GroupSessionID <> @except)`,
    {
      e: int(employeeId),
      d: date(onDate),
      slot: int(timeSlotId),
      except: int(exceptSessionId),
    },
  );
  return result.recordset[0].N > 0;
}

async function insertSession(tx, session) {
  const result = await query(
    tx,
    `INSERT INTO dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status)
     VALUES (CAST(@d AS DATE), @classId, @e, @slot, @capacity, 'Scheduled');
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS Id;`,
    {
      d: date(session.sessionDate),
      classId: int(session.groupClassId),
      e: int(session.instructorId),
      slot: int(session.timeSlotId),
      capacity: int(session.capacity),
    },
  );
  return result.recordset[0].Id;
}

// Gives a Scheduled session to another instructor; the registrations are kept (GRP-06).
async function setInstructor(tx, groupSessionId, instructorId) {
  const result = await query(
    tx,
    "UPDATE dbo.GROUP_SESSION SET EmployeeID = @e WHERE GroupSessionID = @id AND Status = 'Scheduled'",
    { id: int(groupSessionId), e: int(instructorId) },
  );
  return result.rowsAffected[0] === 1;
}

// Cancels a Scheduled session; the trigger TR_GroupSession_Rules cancels its registrations (GRP-06).
async function cancelSession(tx, groupSessionId) {
  const result = await query(
    tx,
    "UPDATE dbo.GROUP_SESSION SET Status = 'Cancelled' WHERE GroupSessionID = @id AND Status = 'Scheduled'",
    { id: int(groupSessionId) },
  );
  return result.rowsAffected[0] === 1;
}

// Completes a Scheduled session whose time slot has ended (GRP-07). Returns false otherwise.
async function completeSession(tx, groupSessionId) {
  const result = await query(
    tx,
    `UPDATE gs SET Status = 'Completed'
       FROM dbo.GROUP_SESSION gs
       JOIN dbo.TIME_SLOT t ON t.TimeSlotID = gs.TimeSlotID
      WHERE gs.GroupSessionID = @id AND gs.Status = 'Scheduled'
        AND CAST(gs.SessionDate AS DATETIME) + CAST(t.EndTime AS DATETIME) <= DATEADD(HOUR, 7, GETUTCDATE())`,
    { id: int(groupSessionId) },
  );
  return result.rowsAffected[0] === 1;
}

// ---------- Registrations (UC 2.42, 2.43; GRP-08 to GRP-11) ----------

// Does the member already have a Registered place in this session (with any package)?
async function memberIsRegistered(tx, groupSessionId, memberId) {
  const result = await query(
    tx,
    `SELECT COUNT(*) AS N FROM dbo.vw_GroupParticipation_Detail
      WHERE GroupSessionID = @id AND MemberID = @memberId AND Status = 'Registered'`,
    { id: int(groupSessionId), memberId: int(memberId) },
  );
  return result.recordset[0].N > 0;
}

// The activity the member already has on the date and time slot (UC 2.42 AF3), or null:
// { type: 'PT_APPOINTMENT', appointmentId, ptName } or { type: 'GROUP_SESSION', groupSessionId, className },
// with the date and the time slot. A PT appointment is listed before a group session.
async function findMemberOverlap(
  tx,
  memberId,
  onDate,
  timeSlotId,
  exceptSessionId,
) {
  const result = await query(
    tx,
    `SELECT TOP 1 x.Kind, x.ActivityID, x.Name, t.TimeSlotID, t.StartTime, t.EndTime
       FROM (
         SELECT 1 AS Ord, 'PT_APPOINTMENT' AS Kind, s.AppointmentID AS ActivityID, e.FullName AS Name, s.TimeSlotID
           FROM dbo.vw_Member_PTSlot s WITH (NOEXPAND)
           JOIN dbo.PT_APPOINTMENT a ON a.AppointmentID = s.AppointmentID
           JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
           JOIN dbo.EMPLOYEE e ON e.EmployeeID = ws.EmployeeID
          WHERE s.MemberID = @memberId AND s.WorkDate = CAST(@d AS DATE) AND s.TimeSlotID = @slot
         UNION ALL
         SELECT 2, 'GROUP_SESSION', g.GroupSessionID, c.ClassName, g.TimeSlotID
           FROM dbo.vw_Member_GroupSlot g WITH (NOEXPAND)
           JOIN dbo.GROUP_SESSION gs ON gs.GroupSessionID = g.GroupSessionID
           JOIN dbo.GROUP_CLASS c ON c.GroupClassID = gs.GroupClassID
          WHERE g.MemberID = @memberId AND g.SessionDate = CAST(@d AS DATE) AND g.TimeSlotID = @slot
            AND (@except IS NULL OR g.GroupSessionID <> @except)
       ) x
       JOIN dbo.TIME_SLOT t ON t.TimeSlotID = x.TimeSlotID
      ORDER BY x.Ord`,
    {
      memberId: int(memberId),
      d: date(onDate),
      slot: int(timeSlotId),
      except: int(exceptSessionId),
    },
  );
  const row = result.recordset[0];
  if (!row) return null;
  const when = {
    date: onDate,
    timeSlot: { timeSlotId: row.TimeSlotID, startTime: toTime(row.StartTime), endTime: toTime(row.EndTime) },
  };
  return row.Kind === "PT_APPOINTMENT"
    ? { type: "PT_APPOINTMENT", appointmentId: row.ActivityID, ptName: row.Name, ...when }
    : { type: "GROUP_SESSION", groupSessionId: row.ActivityID, className: row.Name, ...when };
}

// Registers a package for a session: a cancelled registration goes back to Registered (GRP-11), else a new row.
async function register(tx, groupSessionId, purchasedPackageId) {
  const params = { id: int(groupSessionId), pp: int(purchasedPackageId) };
  const updated = await query(
    tx,
    `UPDATE dbo.GROUP_PARTICIPATION SET Status = 'Registered'
      WHERE GroupSessionID = @id AND PurchasedPackageID = @pp AND Status = 'Cancelled'`,
    params,
  );
  if (updated.rowsAffected[0] === 1) return;
  await query(
    tx,
    `INSERT INTO dbo.GROUP_PARTICIPATION (GroupSessionID, PurchasedPackageID, Status) VALUES (@id, @pp, 'Registered')`,
    params,
  );
}

// Cancels the Registered place of a package in a session. Returns false when there is none.
async function cancelRegistration(tx, groupSessionId, purchasedPackageId) {
  const result = await query(
    tx,
    `UPDATE dbo.GROUP_PARTICIPATION SET Status = 'Cancelled'
      WHERE GroupSessionID = @id AND PurchasedPackageID = @pp AND Status = 'Registered'`,
    { id: int(groupSessionId), pp: int(purchasedPackageId) },
  );
  return result.rowsAffected[0] === 1;
}

module.exports = {
  listCategories,
  findCategory,
  categoryNameTaken,
  insertCategory,
  renameCategory,
  deleteCategory,
  findClass,
  classNameTaken,
  insertClass,
  updateClass,
  deleteClass,
  listSessions,
  findSession,
  findRegistrations,
  findRegisteredContacts,
  findInstructorOn,
  findTimeSlotOn,
  instructorSlotTaken,
  insertSession,
  setInstructor,
  cancelSession,
  completeSession,
  memberIsRegistered,
  findMemberOverlap,
  register,
  cancelRegistration,
};
