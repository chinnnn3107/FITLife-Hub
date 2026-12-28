'use strict';
// SQL of Staff & Payroll: EMPLOYEE, ACCOUNT and BRANCH_ASSIGNMENT, plus the upcoming work schedules,
// PT appointments and group sessions that a transfer or a termination cancels. No business rule lives here.
// The transfer and the termination themselves are the stored procedures sp_TransferEmployee and sp_EmployeeLeave.
// Every function takes `executor`: the transaction to use, or null to use the connection pool.
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');
const { Role, EmployeeStatus, AccountStatus } = require('../../shared/enums');
const { toIsoDate } = require('../../shared/dates');

function int(value) {
  return [sql.Int, value === undefined ? null : value];
}
function date(value) {
  return [sql.VarChar(10), value || null];
}
function money(value) {
  return [sql.BigInt, value === undefined ? null : value];
}
// BIGINT columns come back from the driver as strings.
function moneyOf(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return Number(value);
}

// ---------- Employees ----------

// The assignment shown with an employee is the earliest one that has not ended yet: the one that covers today,
// or the next one for an employee hired later. Before a transfer date it is still the old branch.
const SELECT_EMPLOYEES = `
  SELECT e.EmployeeID, e.FullName, e.PhoneNumber, e.Role, e.Status, e.HireDate, e.TerminationDate,
         e.BaseSalary, e.SessionCommission,
         a.AccountID, a.Email, a.Status AS AccountStatus,
         ba.BranchAssignmentID, ba.BranchID, b.BranchName, ba.StartDate, ba.EndDate,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.EMPLOYEE e
    JOIN dbo.ACCOUNT a ON a.AccountID = e.AccountID
    OUTER APPLY (
      SELECT TOP (1) x.BranchAssignmentID, x.BranchID, x.StartDate, x.EndDate
        FROM dbo.BRANCH_ASSIGNMENT x
       WHERE x.EmployeeID = e.EmployeeID
         AND (x.EndDate IS NULL OR CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE) < x.EndDate)
       ORDER BY x.StartDate
    ) ba
    LEFT JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID`;

function toEmployee(row) {
  let branch = null;
  let branchAssignment = null;
  if (row.BranchAssignmentID) {
    branch = { branchId: row.BranchID, branchName: row.BranchName };
    branchAssignment = {
      branchAssignmentId: row.BranchAssignmentID,
      startDate: toIsoDate(row.StartDate),
      endDate: toIsoDate(row.EndDate),
    };
  }
  return {
    employeeId: row.EmployeeID,
    accountId: row.AccountID,
    fullName: row.FullName,
    phoneNumber: row.PhoneNumber,
    email: row.Email,
    role: Role.toApi(row.Role),
    status: EmployeeStatus.toApi(row.Status),
    accountStatus: AccountStatus.toApi(row.AccountStatus),
    hireDate: toIsoDate(row.HireDate),
    terminationDate: toIsoDate(row.TerminationDate),
    branch: branch,
    branchAssignment: branchAssignment,
    baseSalary: moneyOf(row.BaseSalary),
    sessionCommission: moneyOf(row.SessionCommission),
  };
}

// GET /employees. filters: { branchId, role, status (database values), isSalaryMissing (true/false), q }
async function listEmployees(executor, filters, paging) {
  let search = null;
  if (filters.q) {
    search = '%' + filters.q + '%';
  }
  const result = await query(
    executor,
    `${SELECT_EMPLOYEES}
      WHERE (@branchId IS NULL OR ba.BranchID = @branchId)
        AND (@role IS NULL OR e.Role = @role)
        AND (@status IS NULL OR e.Status = @status)
        AND (@salaryMissing = 0 OR e.BaseSalary IS NULL)
        AND (@q IS NULL OR e.FullName LIKE @q OR e.PhoneNumber LIKE @q)
      ORDER BY e.EmployeeID
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    {
      branchId: int(filters.branchId),
      role: [sql.VarChar(20), filters.role || null],
      status: [sql.VarChar(20), filters.status || null],
      salaryMissing: [sql.Bit, filters.isSalaryMissing ? 1 : 0],
      q: [sql.NVarChar(110), search],
      offset: int(paging.offset),
      limit: int(paging.limit),
    },
  );
  const rows = result.recordset;
  let totalItems = 0;
  if (rows.length > 0) {
    totalItems = rows[0].TotalItems;
  }
  return { items: rows.map(toEmployee), totalItems: totalItems };
}

// One employee, or null.
async function findEmployee(executor, employeeId) {
  const result = await query(executor, `${SELECT_EMPLOYEES} WHERE e.EmployeeID = @id`, { id: int(employeeId) });
  if (result.recordset.length === 0) {
    return null;
  }
  return toEmployee(result.recordset[0]);
}

// Which values are already used: the email by any account (ACC-01), the phone number by another employee (ACC-05).
// Returns { email: true/false, phoneNumber: true/false }.
async function findUsedValues(executor, values, excludeEmployeeId) {
  const result = await query(
    executor,
    `SELECT
       CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email = @email) THEN 1 ELSE 0 END AS BIT) AS EmailUsed,
       CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.EMPLOYEE
                               WHERE PhoneNumber = @phone AND (@excludeId IS NULL OR EmployeeID <> @excludeId))
                 THEN 1 ELSE 0 END AS BIT) AS PhoneUsed`,
    {
      email: [sql.VarChar(100), values.email || null],
      phone: [sql.VarChar(15), values.phoneNumber || null],
      excludeId: int(excludeEmployeeId),
    },
  );
  const row = result.recordset[0];
  return { email: row.EmailUsed, phoneNumber: row.PhoneUsed };
}

// Creates the account, the employee and the first branch assignment (sp_CreateEmployee, ACC-07).
// Returns the new employee id.
async function createEmployee(executor, data, passwordHash) {
  const result = await query(
    executor,
    `DECLARE @newEmployeeId INT;
     EXEC dbo.sp_CreateEmployee
       @Email = @email, @PasswordHash = @passwordHash, @FullName = @fullName, @PhoneNumber = @phone,
       @Role = @role, @BaseSalary = @baseSalary, @SessionCommission = @sessionCommission,
       @HireDate = @hireDate, @BranchID = @branchId, @EmployeeID = @newEmployeeId OUTPUT;
     SELECT @newEmployeeId AS EmployeeID;`,
    {
      email: [sql.VarChar(100), data.email],
      passwordHash: [sql.VarChar(255), passwordHash],
      fullName: [sql.NVarChar(100), data.fullName],
      phone: [sql.VarChar(15), data.phoneNumber],
      role: [sql.VarChar(20), Role.toDb(data.role)],
      baseSalary: money(data.baseSalary),
      sessionCommission: money(data.sessionCommission),
      hireDate: date(data.hireDate),
      branchId: int(data.branchId),
    },
  );
  return result.recordset[0].EmployeeID;
}

// Saves the personal details and the role. `fields` holds the final values: { fullName, phoneNumber, role, sessionCommission }.
// The trigger TR_Employee_Rules copies the role to the account (ACC-03) and checks one Branch Manager per branch.
async function updateEmployee(executor, employeeId, fields) {
  await query(
    executor,
    `UPDATE dbo.EMPLOYEE
        SET FullName = @fullName, PhoneNumber = @phone, Role = @role, SessionCommission = @sessionCommission
      WHERE EmployeeID = @id`,
    {
      id: int(employeeId),
      fullName: [sql.NVarChar(100), fields.fullName],
      phone: [sql.VarChar(15), fields.phoneNumber],
      role: [sql.VarChar(20), Role.toDb(fields.role)],
      sessionCommission: money(fields.sessionCommission),
    },
  );
}

// ---------- Branches and branch assignments ----------

// A branch with its current Branch Manager (dbo.vw_Branch_Manager, BRA-03), or null.
// Returns { branchId, branchName, managerId, managerName }; managerId is null when the branch has no manager.
async function findBranch(executor, branchId) {
  const result = await query(
    executor,
    'SELECT BranchID, BranchName, ManagerID, ManagerName FROM dbo.vw_Branch_Manager WHERE BranchID = @id',
    { id: int(branchId) },
  );
  if (result.recordset.length === 0) {
    return null;
  }
  const row = result.recordset[0];
  return { branchId: row.BranchID, branchName: row.BranchName, managerId: row.ManagerID, managerName: row.ManagerName };
}

function toAssignment(row) {
  return {
    branchAssignmentId: row.BranchAssignmentID,
    branch: { branchId: row.BranchID, branchName: row.BranchName },
    startDate: toIsoDate(row.StartDate),
    endDate: toIsoDate(row.EndDate),
  };
}

const SELECT_ASSIGNMENTS = `
  SELECT ba.BranchAssignmentID, ba.BranchID, b.BranchName, ba.StartDate, ba.EndDate
    FROM dbo.BRANCH_ASSIGNMENT ba
    JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID`;

// The branch history of an employee, newest first.
async function listBranchAssignments(executor, employeeId) {
  const result = await query(executor, `${SELECT_ASSIGNMENTS} WHERE ba.EmployeeID = @id ORDER BY ba.StartDate DESC`, {
    id: int(employeeId),
  });
  return result.recordset.map(toAssignment);
}

// The open assignment (no end date), or null. At most one exists (UQ_BA_Active).
async function findOpenAssignment(executor, employeeId) {
  const result = await query(executor, `${SELECT_ASSIGNMENTS} WHERE ba.EmployeeID = @id AND ba.EndDate IS NULL`, {
    id: int(employeeId),
  });
  if (result.recordset.length === 0) {
    return null;
  }
  return toAssignment(result.recordset[0]);
}

// ---------- What a transfer or a termination from a date cancels ----------

// The Scheduled work schedules and their Booked PT appointments from `fromDate` (the same rows as the procedures).
// Returns { schedules, appointments }.
async function countWorkFrom(executor, employeeId, fromDate) {
  const result = await query(
    executor,
    `SELECT
       (SELECT COUNT(*) FROM dbo.WORK_SCHEDULE
         WHERE EmployeeID = @id AND WorkDate >= CAST(@d AS DATE) AND Status = 'Scheduled') AS Schedules,
       (SELECT COUNT(*) FROM dbo.PT_APPOINTMENT a
          JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
         WHERE ws.EmployeeID = @id AND ws.WorkDate >= CAST(@d AS DATE) AND a.Status = 'Booked') AS Appointments`,
    { id: int(employeeId), d: date(fromDate) },
  );
  const row = result.recordset[0];
  return { schedules: row.Schedules, appointments: row.Appointments };
}

// The ids of the Scheduled group sessions of an instructor from `fromDate` (GRP-06).
async function listGroupSessionIdsFrom(executor, employeeId, fromDate) {
  const result = await query(
    executor,
    `SELECT GroupSessionID FROM dbo.GROUP_SESSION
      WHERE EmployeeID = @id AND Status = 'Scheduled' AND SessionDate >= CAST(@d AS DATE)
      ORDER BY SessionDate, GroupSessionID`,
    { id: int(employeeId), d: date(fromDate) },
  );
  const ids = [];
  for (const row of result.recordset) {
    ids.push(row.GroupSessionID);
  }
  return ids;
}

// Transfer from `startDate` (sp_TransferEmployee, ASG-04): cancels the work schedules and Booked appointments
// from that day (the trigger returns the sessions), ends the current assignment and opens the new one.
async function transferEmployee(executor, employeeId, branchId, startDate) {
  await query(
    executor,
    'EXEC dbo.sp_TransferEmployee @EmployeeID = @id, @NewBranchID = @branchId, @TransferDate = @d',
    { id: int(employeeId), branchId: int(branchId), d: date(startDate) },
  );
}

// Termination from `terminationDate` (sp_EmployeeLeave, EMP-03, EMP-04): cancels the work schedules and Booked
// appointments from that day, ends the assignment, disables the account and sets the status Left.
async function terminateEmployee(executor, employeeId, terminationDate) {
  await query(executor, 'EXEC dbo.sp_EmployeeLeave @EmployeeID = @id, @TerminationDate = @d', {
    id: int(employeeId),
    d: date(terminationDate),
  });
}

// ---------- Salary ----------

// Saves the base salary and the session commission (EMP-02); both are updated in place, without history.
async function updateSalary(executor, employeeId, baseSalary, sessionCommission) {
  await query(
    executor,
    'UPDATE dbo.EMPLOYEE SET BaseSalary = @baseSalary, SessionCommission = @sessionCommission WHERE EmployeeID = @id',
    { id: int(employeeId), baseSalary: money(baseSalary), sessionCommission: money(sessionCommission) },
  );
}

// The employees who worked in a month: hired by the last day of the month and not terminated by its first day
// (the termination date is the first day they no longer work). With branchId: only the employees who had an
// assignment at that branch during the month. Returns [{ employeeId, fullName, role, status, baseSalary }].
async function listEmployeesForMonth(executor, filters) {
  const result = await query(
    executor,
    `DECLARE @first DATE = DATEFROMPARTS(@year, @month, 1);
     DECLARE @last DATE = EOMONTH(@first);
     SELECT e.EmployeeID, e.FullName, e.Role, e.Status, e.BaseSalary
       FROM dbo.EMPLOYEE e
      WHERE e.HireDate <= @last
        AND (e.TerminationDate IS NULL OR e.TerminationDate > @first)
        AND (@branchId IS NULL OR EXISTS (
              SELECT 1 FROM dbo.BRANCH_ASSIGNMENT ba
               WHERE ba.EmployeeID = e.EmployeeID AND ba.BranchID = @branchId
                 AND ba.StartDate <= @last AND (ba.EndDate IS NULL OR ba.EndDate > @first)))
      ORDER BY e.EmployeeID`,
    { year: int(filters.year), month: int(filters.month), branchId: int(filters.branchId) },
  );
  const employees = [];
  for (const row of result.recordset) {
    employees.push({
      employeeId: row.EmployeeID,
      fullName: row.FullName,
      role: Role.toApi(row.Role),
      status: EmployeeStatus.toApi(row.Status),
      baseSalary: moneyOf(row.BaseSalary),
    });
  }
  return employees;
}

module.exports = {
  listEmployees,
  findEmployee,
  findUsedValues,
  createEmployee,
  updateEmployee,
  findBranch,
  listBranchAssignments,
  findOpenAssignment,
  countWorkFrom,
  listGroupSessionIdsFrom,
  transferEmployee,
  terminateEmployee,
  updateSalary,
  listEmployeesForMonth,
};
