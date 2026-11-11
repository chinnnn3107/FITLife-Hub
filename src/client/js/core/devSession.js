/**
 * DEV ONLY - fake logged-in users so the portals can be previewed before the
 * auth API exists. Used by index.html (developer preview panel) and by
 * mountShell() when DEV_MODE is on and nobody is logged in.
 * Mock sessions carry `mock: true`; their token is never valid on a real API.
 */
import { DEV_MODE, ROLES, PORTALS } from '../config.js';
import { setSession } from './session.js';

export const MOCK_USERS = {
  [ROLES.MEMBER]: { id: 'M-0001', fullName: 'Nguyễn An', role: ROLES.MEMBER, branchId: 'B05', branchName: 'District 5' },
  [ROLES.RECEPTIONIST]: { id: 'S-0101', fullName: 'Trần Bình', role: ROLES.RECEPTIONIST, branchId: 'B05', branchName: 'District 5' },
  [ROLES.PERSONAL_TRAINER]: { id: 'S-0201', fullName: 'Lê Minh', role: ROLES.PERSONAL_TRAINER, branchId: 'B05', branchName: 'District 5' },
  [ROLES.YOGA_COACH]: { id: 'S-0301', fullName: 'Phạm Lan', role: ROLES.YOGA_COACH, branchId: 'B01', branchName: 'District 1' },
  [ROLES.SALES]: { id: 'S-0401', fullName: 'Võ Hà', role: ROLES.SALES, branchId: 'B05', branchName: 'District 5' },
  [ROLES.SPA_STAFF]: { id: 'S-0501', fullName: 'Đỗ Mai', role: ROLES.SPA_STAFF, branchId: 'B05', branchName: 'District 5' },
  [ROLES.BRANCH_MANAGER]: { id: 'S-0901', fullName: 'Hoàng Quân', role: ROLES.BRANCH_MANAGER, branchId: 'B05', branchName: 'District 5' },
  [ROLES.ADMIN]: { id: 'S-0001', fullName: 'Admin FITLife', role: ROLES.ADMIN, branchId: null, branchName: 'All branches' },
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
