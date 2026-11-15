'use strict';
const { query } = require('../../db/unitOfWork');
const { camel } = require('../../shared/salesUtils');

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

// Compatibility adapters for Retail callers; authentication keeps PascalCase rows.
function toRetailAccount(account) {
  if (!account) return null;
  return {
    ...camel(account),
    dbRole: account.Role,
    personId: account.EmployeeID ?? account.MemberID ?? null,
  };
}

async function byId(accountId) {
  return toRetailAccount(await findAccountById(accountId));
}

async function byEmail(email) {
  return toRetailAccount(await findAccountByEmail(email));
}

module.exports = { findAccountByEmail, findAccountById, updatePasswordHash, byId, byEmail };
