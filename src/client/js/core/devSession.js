/**
 * DEV ONLY - fake logged-in users so the portals can be previewed before the
 * auth API exists. Used by index.html (developer preview panel) and by
 * mountShell() when DEV_MODE is on and nobody is logged in.
 * Mock sessions carry `mock: true`; their token is never valid on a real API.
 */
import { DEV_MODE, ROLES, PORTALS } from '../config.js';
import { setSession } from './session.js';

// Same shape as the session user built from POST /auth/login + GET /auth/me (API Contract v1.1).
// Member, Receptionist, PT, Branch Manager and Admin are people of the demo seed
// (src/database/seed/06-demo-seed.sql), so a mock session also works against a backend with DEV_AUTH=true.
export const MOCK_USERS = {
  [ROLES.MEMBER]: { accountId: 11, personId: 1, fullName: 'Adam Nelson', role: ROLES.MEMBER, branchId: null, branchName: null },
  [ROLES.RECEPTIONIST]: { accountId: 2, personId: 2, fullName: 'Emily Carter', role: ROLES.RECEPTIONIST, branchId: 1, branchName: 'FITLife District 1' },
  [ROLES.PT]: { accountId: 4, personId: 4, fullName: 'Olivia Bennett', role: ROLES.PT, branchId: 1, branchName: 'FITLife District 1' },
  [ROLES.INSTRUCTOR]: { accountId: 2301, personId: 301, fullName: 'Phạm Lan', role: ROLES.INSTRUCTOR, branchId: 1, branchName: 'District 1' },
  [ROLES.SALES_STAFF]: { accountId: 2401, personId: 401, fullName: 'Võ Hà', role: ROLES.SALES_STAFF, branchId: 5, branchName: 'District 5' },
  [ROLES.SPA_STAFF]: { accountId: 2501, personId: 501, fullName: 'Đỗ Mai', role: ROLES.SPA_STAFF, branchId: 5, branchName: 'District 5' },
  [ROLES.BRANCH_MANAGER]: { accountId: 1, personId: 1, fullName: 'Michael Turner', role: ROLES.BRANCH_MANAGER, branchId: 1, branchName: 'FITLife District 1' },
  [ROLES.ADMIN]: { accountId: 6, personId: 6, fullName: 'William Hayes', role: ROLES.ADMIN, branchId: null, branchName: null },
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
