'use strict';
// Helpers shared by the generated tests of S5-19 (SCRUM-150): a recorded query() and a small HTTP app.
// Not a test file. node --test runs each test file in its own process, so replacing query() here affects one file only.
const { useFakes } = require('../helpers');
const unitOfWork = require('../../src/db/unitOfWork');

/**
 * Replaces db/unitOfWork.query. Call it BEFORE the repository is required (repositories destructure query).
 * db.reply(set1, set2, ...) queues the record sets of the next query; db.calls keeps { tx, text, params }.
 * db.value(name) reads a parameter of the last call, also when it is written as [sqlType, value].
 */
let db;
function recordQueries() {
  if (db) return db; // two repositories in one file share it
  db = {
    calls: [],
    queue: [],
    reply: (...sets) => db.queue.push(sets),
    reset() { db.calls.length = 0; db.queue.length = 0; },
    last: () => db.calls.at(-1),
    value(name) {
      const v = db.last().params[name];
      return Array.isArray(v) ? v[1] : v;
    },
  };
  unitOfWork.query = async (tx, text, params) => {
    db.calls.push({ tx, text, params: params || {} });
    const sets = db.queue.shift() || [[]];
    return { recordset: sets[0], recordsets: sets, rowsAffected: [sets[0].length] };
  };
  return db;
}

// One active account per role, as identity.repository returns it (authenticate reads it on every request).
const ROLES = {
  MEMBER: { AccountID: 1, Role: 'Member', MemberID: 1, EmployeeID: null, BranchID: null },
  PT: { AccountID: 2, Role: 'PT', MemberID: null, EmployeeID: 4, BranchID: 1 },
  RECEPTIONIST: { AccountID: 3, Role: 'Receptionist', MemberID: null, EmployeeID: 9, BranchID: 1 },
  BRANCH_MANAGER: { AccountID: 4, Role: 'BranchManager', MemberID: null, EmployeeID: 11, BranchID: 1 },
  ADMIN: { AccountID: 5, Role: 'Admin', MemberID: null, EmployeeID: 12, BranchID: null },
};
const rowOf = (role) => ({ FullName: role, AccountStatus: 'Active', EmployeeStatus: 'Working', BranchName: 'B1', PasswordHash: `hash-${role}`, ...ROLES[role] });

/** startApp((app) => app.use('/x', router)) -> { call(method, path, { role, body, headers }), stop() }. */
async function startApp(mount) {
  const express = require('express');
  const tokenService = require('../../src/modules/identity/tokenService');
  const identityRepository = require('../../src/modules/identity/identity.repository');
  const { errorHandler } = require('../../src/middleware/errorHandler');
  const app = express();
  app.use(express.json());
  mount(app);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function call(method, path, { role, body, form, headers = {} } = {}) {
    useFakes(identityRepository, { findAccountById: async (id) => rowOf(Object.keys(ROLES).find((r) => ROLES[r].AccountID === id)) });
    const sent = { ...headers };
    if (role) {
      const row = rowOf(role);
      const claims = { accountId: row.AccountID, role, personId: row.MemberID || row.EmployeeID, branchId: row.BranchID, passwordHash: row.PasswordHash };
      sent.authorization = `Bearer ${tokenService.signAccessToken(claims).accessToken}`;
    }
    if (body !== undefined) sent['content-type'] = 'application/json';
    const res = await fetch(base + path, { method, headers: sent, body: form || (body === undefined ? undefined : JSON.stringify(body)) });
    const json = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, body: json, data: json?.data, meta: json?.meta, code: json?.error?.code, details: json?.error?.details };
  }
  return { call, stop: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }) };
}

module.exports = { recordQueries, startApp };
