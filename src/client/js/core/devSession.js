/**
 * DEV ONLY - fake logged-in users so the portals can be previewed before the
 * auth API exists. Used by index.html (developer preview panel) and by
 * mountShell() when DEV_MODE is on and nobody is logged in.
 * Mock sessions carry `mock: true`; their token is never valid on a real API.
 */
import { DEV_MODE, ROLES, PORTALS } from '../config.js';
import { setSession } from './session.js';

// Same shape as the session user built from POST /auth/login + GET /auth/me (API Contract v1.1).
// All six users are people of the demo seed
// (src/database/seed/06-demo-seed.sql), so a mock session also works against a backend with DEV_AUTH=true.
export const MOCK_USERS = {
  [ROLES.MEMBER]: { accountId: 11, personId: 1, fullName: 'Hoàng Gia Hưng', role: ROLES.MEMBER, branchId: null, branchName: null },
  [ROLES.RECEPTIONIST]: { accountId: 2, personId: 2, fullName: 'Võ Ngọc Lan', role: ROLES.RECEPTIONIST, branchId: 1, branchName: 'FITLife Thảo Điền' },
  [ROLES.PT]: { accountId: 4, personId: 4, fullName: 'Lê Thu Hà', role: ROLES.PT, branchId: 1, branchName: 'FITLife Thảo Điền' },
  [ROLES.INSTRUCTOR]: { accountId: 15, personId: 11, fullName: 'Huỳnh Mai Chi', role: ROLES.INSTRUCTOR, branchId: 1, branchName: 'FITLife Thảo Điền' },
  [ROLES.BRANCH_MANAGER]: { accountId: 1, personId: 1, fullName: 'Trần Quốc Bảo', role: ROLES.BRANCH_MANAGER, branchId: 1, branchName: 'FITLife Thảo Điền' },
  [ROLES.ADMIN]: { accountId: 6, personId: 6, fullName: 'Nguyễn Hoàng Nam', role: ROLES.ADMIN, branchId: null, branchName: null },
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
