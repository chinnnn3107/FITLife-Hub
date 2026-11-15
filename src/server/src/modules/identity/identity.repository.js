'use strict';
const { query } = require('../../db/unitOfWork');
const { rows } = require('../../shared/salesUtils');
const identitySql = `SELECT a.AccountID, a.Email, a.PasswordHash, a.Status AS AccountStatus,
  a.Role AS DbRole, COALESCE(e.EmployeeID,m.MemberID) AS PersonID,
  COALESCE(e.FullName,m.FullName) AS FullName, e.Status AS EmployeeStatus,
  ba.BranchID,b.BranchName
  FROM dbo.ACCOUNT a LEFT JOIN dbo.EMPLOYEE e ON e.AccountID=a.AccountID
  LEFT JOIN dbo.MEMBER m ON m.AccountID=a.AccountID
  OUTER APPLY (SELECT TOP(1) x.BranchID FROM dbo.BRANCH_ASSIGNMENT x
    WHERE x.EmployeeID=e.EmployeeID AND x.StartDate<=CAST(GETDATE() AS DATE)
      AND (x.EndDate IS NULL OR CAST(GETDATE() AS DATE)<x.EndDate)
    ORDER BY x.StartDate DESC) ba LEFT JOIN dbo.BRANCH b ON b.BranchID=ba.BranchID`;
exports.byId = async (accountId) => rows(await query(null, identitySql + ' WHERE a.AccountID=@accountId', { accountId }))[0];
exports.byEmail = async (email) => rows(await query(null, identitySql + ' WHERE a.Email=@email', { email }))[0];
