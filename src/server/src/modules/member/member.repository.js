'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');

/**
 * SQL for the member profile: MEMBER with its ACCOUNT (email, status) and MEMBER_TIER (UC 2.5).
 * `ex` is a Transaction from withTransaction() or null for the pool. No business rule lives here.
 * Dates are returned as 'yyyy-MM-dd' strings, so they do not depend on the driver's DATE conversion.
 */

const memberSelect = (lock) => `
  SELECT m.MemberID, m.FullName, m.PhoneNumber, m.NationalID, m.Gender,
         CONVERT(VARCHAR(10), m.DateOfBirth, 23)    AS DateOfBirth,
         CONVERT(VARCHAR(10), m.RegisteredDate, 23) AS RegisteredDate,
         m.AccountID, a.Email, a.Status AS AccountStatus,
         t.TierID, t.TierName, t.TierRank
    FROM dbo.MEMBER m ${lock ? 'WITH (UPDLOCK, ROWLOCK)' : ''}
    JOIN dbo.ACCOUNT a     ON a.AccountID = m.AccountID
    JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
   WHERE m.MemberID = @id`;

async function findMemberById(ex, memberId, { lock = false } = {}) {
  const r = await query(ex, memberSelect(lock), { id: [sql.Int, memberId] });
  return r.recordset[0] || null;
}

/** Which of phone number, national ID and email belong to another member or account (ACC-01, ACC-05). */
async function findProfileDuplicates(ex, { phoneNumber, nationalId, email }, memberId, accountId) {
  const r = await query(
    ex,
    `SELECT
       CASE WHEN @phone IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.MEMBER WHERE PhoneNumber = @phone AND MemberID <> @id) THEN 1 ELSE 0 END AS PhoneUsed,
       CASE WHEN @nid   IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.MEMBER WHERE NationalID = @nid AND MemberID <> @id) THEN 1 ELSE 0 END AS NationalIdUsed,
       CASE WHEN @email IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email = @email AND AccountID <> @accountId) THEN 1 ELSE 0 END AS EmailUsed`,
    {
      id: [sql.Int, memberId],
      accountId: [sql.Int, accountId],
      phone: [sql.VarChar(15), phoneNumber ?? null],
      nid: [sql.VarChar(20), nationalId ?? null],
      email: [sql.VarChar(100), email ?? null],
    },
  );
  const row = r.recordset[0];
  return { phone: row.PhoneUsed === 1, nationalId: row.NationalIdUsed === 1, email: row.EmailUsed === 1 };
}

/** Writes the fields that are given; the email is stored in the member's ACCOUNT. gender is the database value. */
async function updateProfile(ex, memberId, accountId, changes) {
  const sets = [];
  const params = { id: [sql.Int, memberId], accountId: [sql.Int, accountId] };
  if (changes.fullName !== undefined) {
    sets.push('FullName = @fullName');
    params.fullName = [sql.NVarChar(100), changes.fullName];
  }
  if (changes.phoneNumber !== undefined) {
    sets.push('PhoneNumber = @phone');
    params.phone = [sql.VarChar(15), changes.phoneNumber];
  }
  if (changes.nationalId !== undefined) {
    sets.push('NationalID = @nid');
    params.nid = [sql.VarChar(20), changes.nationalId];
  }
  if (changes.gender !== undefined) {
    sets.push('Gender = @gender');
    params.gender = [sql.VarChar(10), changes.gender];
  }
  if (changes.dateOfBirth !== undefined) {
    sets.push('DateOfBirth = CAST(@dob AS DATE)');
    params.dob = [sql.VarChar(10), changes.dateOfBirth];
  }
  if (sets.length > 0) {
    await query(ex, `UPDATE dbo.MEMBER SET ${sets.join(', ')} WHERE MemberID = @id`, params);
  }
  if (changes.email !== undefined) {
    await query(ex, `UPDATE dbo.ACCOUNT SET Email = @email WHERE AccountID = @accountId`, {
      accountId: [sql.Int, accountId],
      email: [sql.VarChar(100), changes.email],
    });
  }
}

module.exports = { findMemberById, findProfileDuplicates, updateProfile };
