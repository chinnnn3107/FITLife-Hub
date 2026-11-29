'use strict';
const { query } = require('../../db/unitOfWork');

/**
 * Reads an account with its owner (member or employee) and, for an employee,
 * the branch of the assignment that covers today (half-open [StartDate, EndDate), ASG-01).
 */
const ACCOUNT_WITH_OWNER = `
SELECT a.AccountID, a.Email, a.PasswordHash, a.Role, a.Status AS AccountStatus,
       m.MemberID, e.EmployeeID, e.Status AS EmployeeStatus,
       COALESCE(m.FullName, e.FullName) AS FullName,
       ba.BranchID, b.BranchName
FROM dbo.ACCOUNT a
LEFT JOIN dbo.MEMBER m   ON m.AccountID = a.AccountID
LEFT JOIN dbo.EMPLOYEE e ON e.AccountID = a.AccountID
OUTER APPLY (
    SELECT TOP (1) x.BranchID FROM dbo.BRANCH_ASSIGNMENT x
    WHERE x.EmployeeID = e.EmployeeID
      AND x.StartDate <= CAST(GETDATE() AS DATE)
      AND (x.EndDate IS NULL OR CAST(GETDATE() AS DATE) < x.EndDate)
    ORDER BY x.StartDate DESC
) ba
LEFT JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID`;

async function findAccountByEmail(email) {
  const r = await query(null, `${ACCOUNT_WITH_OWNER} WHERE a.Email = @email`, { email });
  return r.recordset[0] || null;
}

async function findAccountById(accountId) {
  const r = await query(null, `${ACCOUNT_WITH_OWNER} WHERE a.AccountID = @accountId`, { accountId });
  return r.recordset[0] || null;
}

/**
 * Stores a new password hash, only if the hash is still the one that was checked (conditional update).
 * If two requests change the password at the same moment, only the first one succeeds.
 * Returns true when the row was updated.
 */
async function updatePasswordHash(accountId, oldHash, newHash) {
  const r = await query(
    null,
    `UPDATE dbo.ACCOUNT SET PasswordHash = @newHash
     WHERE AccountID = @accountId AND PasswordHash = @oldHash`,
    { accountId, oldHash, newHash },
  );
  return r.rowsAffected[0] === 1;
}

/**
 * Sets ACCOUNT.Status ('Active' or 'Disabled', the database values).
 * The trigger TR_Account_Guard also refuses to unlock the account of an employee who has left (50003).
 * Returns true when the row was updated.
 */
async function updateAccountStatus(accountId, status, tx = null) {
  const r = await query(
    tx,
    'UPDATE dbo.ACCOUNT SET Status = @status WHERE AccountID = @accountId',
    { accountId, status },
  );
  return r.rowsAffected[0] === 1;
}

/**
 * Cancels the Booked PT appointments of a member that have not started yet (CancelledBy = System).
 * The trigger TR_PTAppointment_Rules gives each session back to its purchased package.
 * Appointments that have already started stay Booked: the PT or the Receptionist records them.
 * Returns the number of cancelled appointments.
 */
async function cancelUpcomingAppointmentsOfMember(tx, memberId) {
  const r = await query(
    tx,
    `UPDATE a SET Status = 'Cancelled', CancelledBy = 'System', CancelledAt = GETDATE()
       FROM dbo.PT_APPOINTMENT a
       JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = a.PurchasedPackageID
       JOIN dbo.INVOICE v            ON v.InvoiceID = pp.InvoiceID
       JOIN dbo.WORK_SCHEDULE ws     ON ws.WorkScheduleID = a.WorkScheduleID
       JOIN dbo.TIME_SLOT t          ON t.TimeSlotID = a.TimeSlotID
      WHERE v.MemberID = @memberId AND a.Status = 'Booked'
        AND CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME) > GETDATE()`,
    { memberId },
  );
  return r.rowsAffected[0];
}

module.exports = {
  findAccountByEmail,
  findAccountById,
  updatePasswordHash,
  updateAccountStatus,
  cancelUpcomingAppointmentsOfMember,
};
