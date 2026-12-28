'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');

/**
 * SQL for BODY_MEASUREMENT (Conceptual and Logical Design v1.2). No business rule lives here.
 * `ex` is a Transaction from withTransaction() or null for the pool.
 * The primary key is (MemberID, MeasureDate): a member has at most one measurement a day (BOD-01).
 * Dates are returned as 'yyyy-MM-dd' strings and the numbers as JavaScript numbers.
 * "Today" is always the Vietnam date of the database clock, the same date as the check CK_BM_Date (BOD-02).
 */

const SELECT = `
  SELECT CONVERT(VARCHAR(10), b.MeasureDate, 23) AS MeasureDate,
         b.Weight, b.Height, b.WaistSize, b.BodyFatPercent, b.MuscleMass
    FROM dbo.BODY_MEASUREMENT b`;

const decimal = (value) => [sql.Decimal(5, 2), value ?? null];

async function memberExists(ex, memberId) {
  const r = await query(ex, `SELECT 1 AS Found FROM dbo.MEMBER WHERE MemberID = @id`, { id: [sql.Int, memberId] });
  return r.recordset.length > 0;
}

/**
 * true when the PT has an appointment with the member that is not cancelled (Booked, Completed or NoShow).
 * Only such a PT may read the measurements of the member.
 */
async function ptHasAppointmentWith(ex, memberId, trainerId) {
  const r = await query(
    ex,
    `SELECT TOP 1 1 AS Found
       FROM dbo.vw_PTAppointment_Detail
      WHERE MemberID = @memberId AND TrainerID = @trainerId AND Status <> 'Cancelled'`,
    { memberId: [sql.Int, memberId], trainerId: [sql.Int, trainerId] },
  );
  return r.recordset.length > 0;
}

/** The measurements of a member by date, oldest first. from / to ('yyyy-MM-dd') are both optional and inclusive. */
async function listMeasurements(ex, memberId, { from = null, to = null } = {}) {
  const r = await query(
    ex,
    `${SELECT}
      WHERE b.MemberID = @id
        AND (@from IS NULL OR b.MeasureDate >= CAST(@from AS DATE))
        AND (@to IS NULL OR b.MeasureDate <= CAST(@to AS DATE))
      ORDER BY b.MeasureDate`,
    { id: [sql.Int, memberId], from: [sql.VarChar(10), from], to: [sql.VarChar(10), to] },
  );
  return r.recordset;
}

/** The first measurement of the member, whatever the period shown (the change is measured from it). */
async function findFirstMeasurement(ex, memberId) {
  const r = await query(ex, `SELECT TOP (1) * FROM (${SELECT} WHERE b.MemberID = @id) x ORDER BY x.MeasureDate`, {
    id: [sql.Int, memberId],
  });
  return r.recordset[0] || null;
}

async function findMeasurement(ex, memberId, measureDate) {
  const r = await query(ex, `${SELECT} WHERE b.MemberID = @id AND b.MeasureDate = CAST(@date AS DATE)`, {
    id: [sql.Int, memberId],
    date: [sql.VarChar(10), measureDate],
  });
  return r.recordset[0] || null;
}

async function findTodayMeasurement(ex, memberId) {
  const r = await query(ex, `${SELECT} WHERE b.MemberID = @id AND b.MeasureDate = CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)`, {
    id: [sql.Int, memberId],
  });
  return r.recordset[0] || null;
}

/** Inserts the measurement of today and returns it. A second one the same day is a primary key violation (2627). */
async function insertTodayMeasurement(ex, memberId, v) {
  const r = await query(
    ex,
    `INSERT INTO dbo.BODY_MEASUREMENT (MemberID, MeasureDate, Weight, Height, WaistSize, BodyFatPercent, MuscleMass)
     VALUES (@id, CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE), @weight, @height, @waist, @fat, @muscle);
     ${SELECT} WHERE b.MemberID = @id AND b.MeasureDate = CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE);`,
    {
      id: [sql.Int, memberId],
      weight: decimal(v.weight),
      height: decimal(v.height),
      waist: decimal(v.waistSize),
      fat: decimal(v.bodyFatPercent),
      muscle: decimal(v.muscleMass),
    },
  );
  return r.recordset[0];
}

/** Writes all five values of one measurement; the member and the date are the key and never change (BOD-05). */
async function updateMeasurement(ex, memberId, measureDate, v) {
  const r = await query(
    ex,
    `UPDATE dbo.BODY_MEASUREMENT
        SET Weight = @weight, Height = @height, WaistSize = @waist, BodyFatPercent = @fat, MuscleMass = @muscle
      WHERE MemberID = @id AND MeasureDate = CAST(@date AS DATE)`,
    {
      id: [sql.Int, memberId],
      date: [sql.VarChar(10), measureDate],
      weight: decimal(v.weight),
      height: decimal(v.height),
      waist: decimal(v.waistSize),
      fat: decimal(v.bodyFatPercent),
      muscle: decimal(v.muscleMass),
    },
  );
  return r.rowsAffected[0];
}

module.exports = {
  memberExists,
  listMeasurements,
  findFirstMeasurement,
  findMeasurement,
  findTodayMeasurement,
  insertTodayMeasurement,
  updateMeasurement,
  ptHasAppointmentWith,
};
