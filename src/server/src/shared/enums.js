'use strict';

/**
 * Enumerations: API values (UPPER_SNAKE_CASE) <-> database values (PascalCase).
 * API Contract, Table 7. Repositories use toDb() before writing and toApi() after reading.
 */
function makeEnum(pairs) {
  const toApiMap = Object.fromEntries(pairs);
  const toDbMap = Object.fromEntries(pairs.map(([db, api]) => [api, db]));
  return Object.freeze({
    apiValues: Object.freeze(pairs.map(([, api]) => api)),
    toApi: (dbValue) => (dbValue == null ? null : toApiMap[dbValue] ?? null),
    toDb: (apiValue) => (apiValue == null ? null : toDbMap[apiValue] ?? null),
  });
}

const Role = makeEnum([
  ['Member', 'MEMBER'],
  ['Receptionist', 'RECEPTIONIST'],
  ['PT', 'PT'],
  ['BranchManager', 'BRANCH_MANAGER'],
  ['Admin', 'ADMIN'],
]);

const AccountStatus = makeEnum([
  ['Active', 'ACTIVE'],
  ['Disabled', 'DISABLED'],
]);

const EmployeeStatus = makeEnum([
  ['Working', 'WORKING'],
  ['Left', 'LEFT'],
]);

module.exports = { Role, AccountStatus, EmployeeStatus };
