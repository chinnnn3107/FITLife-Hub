'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');

/**
 * SQL for CHECK_IN and the reads it needs (MEMBER, ACCOUNT, MEMBER_TIER, BRANCH, TIME_SLOT).
 * Every lookup of the check-in desk (function A1) uses an index: MEMBER primary key or UQ_Member_Phone,
 * UQ_CheckIn_Open (one open check-in per member) and IX_CheckIn_Member_Time.
 */

const MEMBER_SELECT = `
  SELECT m.MemberID, m.FullName, m.PhoneNumber, a.Status AS AccountStatus,
         t.TierID, t.TierName, t.TierRank
  FROM dbo.MEMBER m
  JOIN dbo.ACCOUNT a     ON a.AccountID = m.AccountID
  JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID`;

/** Finds a member by MemberID (from the QR code) or by phone number (CHK-02, ACC-06). */
async function findMember(ex, { memberId, phone }) {
  const byId = memberId != null;
  const r = await query(ex, `${MEMBER_SELECT} WHERE ${byId ? 'm.MemberID = @memberId' : 'm.PhoneNumber = @phone'}`, {
    memberId: [sql.Int, byId ? memberId : null],
    phone: [sql.VarChar(15), byId ? null : phone],
  });
  return r.recordset[0] || null;
}

async function findBranch(ex, branchId) {
  const r = await query(
    ex,
    `SELECT BranchID, BranchName, MaxCapacity,
            CONVERT(VARCHAR(8), OpenTime, 108)  AS OpenTime,
            CONVERT(VARCHAR(8), CloseTime, 108) AS CloseTime
     FROM dbo.BRANCH WHERE BranchID = @branchId`,
    { branchId: [sql.Int, branchId] },
  );
  return r.recordset[0] || null;
}

/** The open check-in of a member (at most one: UQ_CheckIn_Open). */
async function findOpenCheckIn(ex, memberId) {
  const r = await query(
    ex,
    `SELECT c.CheckInID, c.MemberID, c.BranchID, b.BranchName, c.CheckInTime
     FROM dbo.CHECK_IN c
     JOIN dbo.BRANCH b ON b.BranchID = c.BranchID
     WHERE c.MemberID = @memberId AND c.CheckOutTime IS NULL`,
    { memberId: [sql.Int, memberId] },
  );
  return r.recordset[0] || null;
}

/** The last finished visit, shown at the desk ("Last visit 11/11 18:05 - 19:20"). */
async function findLastVisit(ex, memberId) {
  const r = await query(
    ex,
    `SELECT TOP (1) c.CheckInID, c.BranchID, c.CheckInTime, c.CheckOutTime
     FROM dbo.CHECK_IN c
     WHERE c.MemberID = @memberId AND c.CheckOutTime IS NOT NULL
     ORDER BY c.CheckInTime DESC`,
    { memberId: [sql.Int, memberId] },
  );
  return r.recordset[0] || null;
}

/**
 * CHECK_IN has the trigger TR_CheckIn_Rules, and SQL Server refuses a plain OUTPUT clause on a table with
 * triggers (error 334), so the new row is returned through OUTPUT ... INTO a table variable.
 *
 * Inserts the check-in. The trigger TR_CheckIn_Rules checks again the account, the opening hours and the
 * package (THROW 50070-50072) and UQ_CheckIn_Open rejects a second open check-in (error 2601).
 */
async function insertCheckIn(ex, { memberId, branchId, checkInTime }) {
  const r = await query(
    ex,
    `DECLARE @out TABLE (CheckInID INT, MemberID INT, BranchID INT, CheckInTime DATETIME);
     INSERT INTO dbo.CHECK_IN (MemberID, BranchID, CheckInTime)
     OUTPUT INSERTED.CheckInID, INSERTED.MemberID, INSERTED.BranchID, INSERTED.CheckInTime INTO @out
     VALUES (@memberId, @branchId, @checkInTime);
     SELECT CheckInID, MemberID, BranchID, CheckInTime FROM @out;`,
    {
      memberId: [sql.Int, memberId],
      branchId: [sql.Int, branchId],
      checkInTime: [sql.DateTime, checkInTime],
    },
  );
  return r.recordset[0];
}

/**
 * Sets the exit time once (CHK-04): a conditional update, so two desks closing the same check-in at the
 * same moment cannot both succeed, and the exit is always later than the entry (CK_CheckIn_Time).
 */
async function closeCheckIn(ex, { checkInId, checkOutTime }) {
  const r = await query(
    ex,
    `DECLARE @out TABLE (CheckInID INT, MemberID INT, BranchID INT, CheckInTime DATETIME, CheckOutTime DATETIME);
     UPDATE dbo.CHECK_IN
        SET CheckOutTime = @checkOutTime
     OUTPUT INSERTED.CheckInID, INSERTED.MemberID, INSERTED.BranchID, INSERTED.CheckInTime, INSERTED.CheckOutTime
       INTO @out
     WHERE CheckInID = @checkInId AND CheckOutTime IS NULL AND CheckInTime < @checkOutTime;
     SELECT CheckInID, MemberID, BranchID, CheckInTime, CheckOutTime FROM @out;`,
    { checkInId: [sql.Int, checkInId], checkOutTime: [sql.DateTime, checkOutTime] },
  );
  return r.recordset[0] || null;
}

/** UC 2.21: closes the open check-ins whose branch has closed (sp_CloseOpenCheckIns). Returns the count. */
async function closeOpenCheckInsAtClosing(ex, now) {
  const r = await query(ex, 'EXEC dbo.sp_CloseOpenCheckIns @Now = @now', { now: [sql.DateTime, now] });
  return (r.recordset && r.recordset[0] && r.recordset[0].ClosedCheckIns) || 0;
}

/** Live occupancy from open check-ins (vw_Branch_CurrentOccupancy, OCC-02, OCC-03). All branches when branchId is null. */
async function listOccupancy(ex, branchId = null) {
  const r = await query(
    ex,
    `SELECT BranchID, BranchName, MaxCapacity, PresentCount, IsFull
     FROM dbo.vw_Branch_CurrentOccupancy
     WHERE @branchId IS NULL OR BranchID = @branchId
     ORDER BY BranchID`,
    { branchId: [sql.Int, branchId] },
  );
  return r.recordset;
}

/**
 * Attendance history (UC 2.22, D3, D9): filters are optional, `branchId` undefined = all branches.
 * from / to are dates (both included); timeSlotId keeps the check-ins that started inside that slot.
 */
async function listCheckIns(ex, f, { offset, limit }) {
  const where = ['1 = 1'];
  const params = {};
  if (f.branchId != null) {
    where.push('c.BranchID = @branchId');
    params.branchId = [sql.Int, f.branchId];
  }
  if (f.memberId != null) {
    where.push('c.MemberID = @memberId');
    params.memberId = [sql.Int, f.memberId];
  }
  if (f.from) {
    where.push('c.CheckInTime >= CAST(@from AS DATE)');
    params.from = [sql.VarChar(10), f.from];
  }
  if (f.to) {
    where.push('c.CheckInTime < DATEADD(DAY, 1, CAST(@to AS DATE))');
    params.to = [sql.VarChar(10), f.to];
  }
  if (f.status === 'IN_GYM') where.push('c.CheckOutTime IS NULL');
  if (f.status === 'CHECKED_OUT') where.push('c.CheckOutTime IS NOT NULL');
  let join = '';
  if (f.timeSlotId != null) {
    join = `JOIN dbo.TIME_SLOT ts ON ts.TimeSlotID = @timeSlotId
            AND CAST(c.CheckInTime AS TIME(0)) >= ts.StartTime AND CAST(c.CheckInTime AS TIME(0)) < ts.EndTime`;
    params.timeSlotId = [sql.Int, f.timeSlotId];
  }
  const from = `FROM dbo.CHECK_IN c
     JOIN dbo.MEMBER m ON m.MemberID = c.MemberID
     JOIN dbo.BRANCH b ON b.BranchID = c.BranchID
     ${join}
     WHERE ${where.join(' AND ')}`;

  const [rows, count] = await Promise.all([
    query(
      ex,
      `SELECT c.CheckInID, c.MemberID, m.FullName, c.BranchID, b.BranchName, c.CheckInTime, c.CheckOutTime
       ${from}
       ORDER BY c.CheckInTime DESC, c.CheckInID DESC
       OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
      { ...params, offset: [sql.Int, offset], limit: [sql.Int, limit] },
    ),
    query(ex, `SELECT COUNT(*) AS Total ${from}`, params),
  ]);
  return { rows: rows.recordset, total: count.recordset[0].Total };
}

module.exports = {
  findMember,
  findBranch,
  findOpenCheckIn,
  findLastVisit,
  insertCheckIn,
  closeCheckIn,
  closeOpenCheckInsAtClosing,
  listOccupancy,
  listCheckIns,
};
