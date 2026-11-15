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
    values: pairs.map(([, api]) => api),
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



// S3-16 (PT booking) enumerations
function pair(map) {
  const reverse = Object.fromEntries(Object.entries(map).map(([api, db]) => [db, api]));
  return {
    values: Object.keys(map),
    toDb: (apiValue) => (apiValue == null ? apiValue : map[apiValue]),
    toApi: (dbValue) => (dbValue == null ? null : reverse[dbValue] ?? dbValue),
  };
}

const PackageType = pair({ GYM: 'Gym', YOGA: 'Yoga', PT: 'PT', SPA: 'Spa' });

const PackageState = pair({ NOT_STARTED: 'NotStarted', VALID: 'Valid', EXPIRED: 'Expired', USED_UP: 'UsedUp' });

const AppointmentStatus = pair({ BOOKED: 'Booked', COMPLETED: 'Completed', CANCELLED: 'Cancelled' });

const CancelledBy = pair({ MEMBER: 'Member', PT: 'PT', RECEPTIONIST: 'Receptionist', SYSTEM: 'System' });

module.exports = { Role, AccountStatus, EmployeeStatus, PackageType, PackageState, AppointmentStatus, CancelledBy };
