'use strict';
// Who may reach which member (API Contract v1.2, Section 3.2): used by the member profile and the body measurements.
//  - `me` is the member of the token. An employee has no member, so `me` finds nothing for them.
//  - A Member reaches only their own data (403 FORBIDDEN for another member); staff roles are allowed by the route.
const { ROLES } = require('../../middleware/auth');
const { forbidden, notFound } = require('../../shared/errors');

// rawId: the :memberId of the path, a positive integer or 'me'. Returns the member id as a number.
function resolveMemberId(user, rawId) {
  if (rawId === 'me') {
    if (user.role !== ROLES.MEMBER) throw notFound('member');
    return Number(user.personId);
  }
  return Number(rawId);
}

function assertMayReachMember(user, memberId) {
  if (user.role === ROLES.MEMBER && Number(user.personId) !== Number(memberId)) throw forbidden();
}

module.exports = { resolveMemberId, assertMayReachMember };
