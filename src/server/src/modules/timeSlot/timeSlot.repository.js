'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');

/**
 * SQL for TIME_SLOT (Conceptual and Logical Design v1.2). No business rule lives here.
 * `ex` is a Transaction from withTransaction() or null for the pool.
 * Times are returned as 'HH:mm' strings, so they do not depend on the driver's TIME conversion.
 *
 * TIME_SLOT has the trigger TR_TimeSlot_Guard, and SQL Server does not allow a plain OUTPUT clause on a table
 * with a trigger: the new id is read with SCOPE_IDENTITY() instead.
 */

// IsUsed: used by a PT appointment, a booking request or a group session, so it cannot change (OCC-01).
const SLOT_SELECT = `
  SELECT t.TimeSlotID,
         CONVERT(VARCHAR(5), t.StartTime, 108) AS StartTime,
         CONVERT(VARCHAR(5), t.EndTime, 108)   AS EndTime,
         CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.PT_APPOINTMENT a WHERE a.TimeSlotID = t.TimeSlotID)
                     OR EXISTS (SELECT 1 FROM dbo.BOOKING_REQUEST r WHERE r.TimeSlotID = t.TimeSlotID)
                     OR EXISTS (SELECT 1 FROM dbo.GROUP_SESSION g WHERE g.TimeSlotID = t.TimeSlotID)
                   THEN 1 ELSE 0 END AS BIT) AS IsUsed
    FROM dbo.TIME_SLOT t`;

async function findTimeSlotById(ex, timeSlotId) {
  const r = await query(ex, `${SLOT_SELECT} WHERE t.TimeSlotID = @id`, { id: [sql.Int, timeSlotId] });
  return r.recordset[0] || null;
}

/** Another slot that starts at the same time (a slot is unique by its start time). */
async function findTimeSlotByStart(ex, startTime, excludeId = null) {
  const r = await query(
    ex,
    `${SLOT_SELECT} WHERE t.StartTime = CAST(@start AS TIME(0)) AND t.TimeSlotID <> @excludeId`,
    { start: [sql.VarChar(5), startTime], excludeId: [sql.Int, excludeId ?? 0] },
  );
  return r.recordset[0] || null;
}

/** Another slot whose time range overlaps start-end (OCC-01). Slots that only touch (10:00 and 10:00) do not overlap. */
async function findOverlappingTimeSlot(ex, startTime, endTime, excludeId = null) {
  const r = await query(
    ex,
    `${SLOT_SELECT}
      WHERE t.TimeSlotID <> @excludeId
        AND t.StartTime < CAST(@end AS TIME(0))
        AND CAST(@start AS TIME(0)) < t.EndTime`,
    { start: [sql.VarChar(5), startTime], end: [sql.VarChar(5), endTime], excludeId: [sql.Int, excludeId ?? 0] },
  );
  return r.recordset[0] || null;
}

async function insertTimeSlot(ex, { startTime, endTime }) {
  const r = await query(
    ex,
    `INSERT INTO dbo.TIME_SLOT (StartTime, EndTime) VALUES (CAST(@start AS TIME(0)), CAST(@end AS TIME(0)));
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS TimeSlotID;`,
    { start: [sql.VarChar(5), startTime], end: [sql.VarChar(5), endTime] },
  );
  return r.recordset[0].TimeSlotID;
}

async function updateTimeSlot(ex, timeSlotId, { startTime, endTime }) {
  const r = await query(
    ex,
    `UPDATE dbo.TIME_SLOT SET StartTime = CAST(@start AS TIME(0)), EndTime = CAST(@end AS TIME(0)) WHERE TimeSlotID = @id`,
    { id: [sql.Int, timeSlotId], start: [sql.VarChar(5), startTime], end: [sql.VarChar(5), endTime] },
  );
  return r.rowsAffected[0];
}

async function deleteTimeSlot(ex, timeSlotId) {
  const r = await query(ex, `DELETE FROM dbo.TIME_SLOT WHERE TimeSlotID = @id`, { id: [sql.Int, timeSlotId] });
  return r.rowsAffected[0];
}

module.exports = {
  findTimeSlotById,
  findTimeSlotByStart,
  findOverlappingTimeSlot,
  insertTimeSlot,
  updateTimeSlot,
  deleteTimeSlot,
};
