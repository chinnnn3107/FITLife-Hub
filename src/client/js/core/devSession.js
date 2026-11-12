/**
 * DEV ONLY - fake logged-in users so the portals can be previewed before the
 * auth API exists. Used by index.html (developer preview panel) and by
 * mountShell() when DEV_MODE is on and nobody is logged in.
 * Mock sessions carry `mock: true`; their token is never valid on a real API.
 */
import { DEV_MODE, ROLES, PORTALS } from '../config.js';
import { setSession } from './session.js';

// Same shape as the session user built from POST /auth/login + GET /auth/me (API Contract v1.1).
export const MOCK_USERS = {
  [ROLES.MEMBER]: { accountId: 1001, personId: 1021, fullName: 'Nguyễn An', role: ROLES.MEMBER, branchId: null, branchName: null },
  [ROLES.RECEPTIONIST]: { accountId: 2101, personId: 101, fullName: 'Trần Bình', role: ROLES.RECEPTIONIST, branchId: 5, branchName: 'District 5' },
  [ROLES.PT]: { accountId: 2201, personId: 201, fullName: 'Lê Minh', role: ROLES.PT, branchId: 5, branchName: 'District 5' },
  [ROLES.YOGA_COACH]: { accountId: 2301, personId: 301, fullName: 'Phạm Lan', role: ROLES.YOGA_COACH, branchId: 1, branchName: 'District 1' },
  [ROLES.SALES_STAFF]: { accountId: 2401, personId: 401, fullName: 'Võ Hà', role: ROLES.SALES_STAFF, branchId: 5, branchName: 'District 5' },
  [ROLES.SPA_STAFF]: { accountId: 2501, personId: 501, fullName: 'Đỗ Mai', role: ROLES.SPA_STAFF, branchId: 5, branchName: 'District 5' },
  [ROLES.BRANCH_MANAGER]: { accountId: 2901, personId: 901, fullName: 'Hoàng Quân', role: ROLES.BRANCH_MANAGER, branchId: 5, branchName: 'District 5' },
  [ROLES.ADMIN]: { accountId: 2001, personId: 1, fullName: 'Admin FITLife', role: ROLES.ADMIN, branchId: null, branchName: null },
};

export function startMockSession(role) {
  if (!DEV_MODE) throw new Error('Mock sessions are only allowed in DEV_MODE');
  const session = { token: 'dev-mock-token', user: MOCK_USERS[role], mock: true };
  setSession(session);
  return session;
}

/** First role of a portal, used when a page is opened directly in dev. */
export function defaultRoleFor(portal) {
  return PORTALS[portal]?.roles[0];
}
