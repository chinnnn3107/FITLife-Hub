'use strict';

const { query } = require('../../db/unitOfWork');
const { camel } = require('../../shared/salesUtils');

/**
 * Read an account with its member or employee profile
 * and the branch assignment active today.
 */
const ACCOUNT_WITH_OWNER = `
SELECT
    a.AccountID,
    a.Email,
    a.PasswordHash,
    a.Role,
    a.Status AS AccountStatus,
    m.MemberID,
    e.EmployeeID,
    e.Status AS EmployeeStatus,
    COALESCE(m.FullName, e.FullName) AS FullName,
    ba.BranchID,
    b.BranchName
FROM dbo.ACCOUNT a
LEFT JOIN dbo.MEMBER m
    ON m.AccountID = a.AccountID
LEFT JOIN dbo.EMPLOYEE e
    ON e.AccountID = a.AccountID
OUTER APPLY (
    SELECT TOP (1) x.BranchID
    FROM dbo.BRANCH_ASSIGNMENT x
    WHERE x.EmployeeID = e.EmployeeID
      AND x.StartDate <= CAST(GETDATE() AS DATE)
      AND (
          x.EndDate IS NULL
          OR CAST(GETDATE() AS DATE) < x.EndDate
      )
    ORDER BY x.StartDate DESC, x.BranchAssignmentID DESC
) ba
LEFT JOIN dbo.BRANCH b
    ON b.BranchID = ba.BranchID`;

/**
 * Return PascalCase fields for the authentication module.
 */
async function findAccountByEmail(email) {
  const result = await query(
    null,
    `${ACCOUNT_WITH_OWNER} WHERE a.Email = @email`,
    { email },
  );

  return result.recordset[0] || null;
}

async function findAccountById(accountId) {
  const result = await query(
    null,
    `${ACCOUNT_WITH_OWNER} WHERE a.AccountID = @accountId`,
    { accountId },
  );

  return result.recordset[0] || null;
}

/**
 * Update the password only when the stored hash still matches
 * the hash checked by the caller.
 */
async function updatePasswordHash(accountId, oldHash, newHash) {
  const result = await query(
    null,
    `UPDATE dbo.ACCOUNT
     SET PasswordHash = @newHash
     WHERE AccountID = @accountId
       AND PasswordHash = @oldHash`,
    { accountId, oldHash, newHash },
  );

  return result.rowsAffected[0] === 1;
}

/**
 * Adapt PascalCase fields to the format used by Retail.
 * Keep the database role as dbRole and expose the owner's personId.
 */
function toRetailAccount(account) {
  if (!account) return null;

  return {
    ...camel(account),
    dbRole: account.Role,
    personId: account.EmployeeID ?? account.MemberID ?? null,
  };
}

async function byId(accountId) {
  const account = await findAccountById(accountId);
  return toRetailAccount(account);
}

async function byEmail(email) {
  const account = await findAccountByEmail(email);
  return toRetailAccount(account);
}

module.exports = {
  findAccountByEmail,
  findAccountById,
  updatePasswordHash,
  byId,
  byEmail,
};