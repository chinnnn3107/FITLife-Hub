'use strict';
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const repo = require('../modules/identity/identity.repository');
const { unauthenticated, forbidden } = require('../shared/errors');
const roles = { Member: 'MEMBER', Receptionist: 'RECEPTIONIST', PT: 'PT', BranchManager: 'BRANCH_MANAGER', Admin: 'ADMIN' };
function publicUser(row) {
  return { accountId: row.accountId, personId: row.personId, email: row.email, fullName: row.fullName,
    role: roles[row.dbRole], branchId: row.branchId ?? null, branchName: row.branchName ?? null };
}
function assertActive(row) {
  if (!row || row.accountStatus !== 'Active' || (row.employeeStatus && row.employeeStatus !== 'Working')) throw unauthenticated();
}
async function authenticate(req, _res, next) {
  try {
    const token = /^Bearer (\S+)$/.exec(req.get('Authorization') || '')?.[1];
    if (!token || env.jwt.secret.length < 32) throw unauthenticated();
    let claims;
    try { claims = jwt.verify(token, env.jwt.secret, { algorithms: ['HS256'] }); } catch { throw unauthenticated(); }
    const accountId = Number(claims.sub);
    if (!Number.isSafeInteger(accountId) || accountId <= 0) throw unauthenticated();
    const row = await repo.byId(accountId);
    assertActive(row);
    req.user = publicUser(row);
    next();
  } catch (err) { next(err); }
}
const allow = (...accepted) => (req, _res, next) => accepted.includes(req.user?.role) ? next() : next(forbidden());
module.exports = { authenticate, allow, publicUser, assertActive };
