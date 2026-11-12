/**
 * Session storage for the logged-in user and their JWT.
 *
 * Shape stored (SAD 4.7, API Contract v1.1 Section 3.1):
 *   { token: 'eyJ...', user: { accountId, personId, fullName, role, branchId, branchName }, mock?: true }
 *   personId = memberId for a member, employeeId for an employee; branchId is null
 *   for members and the Admin.
 *
 * The token lives in sessionStorage (cleared when the tab closes). It is valid
 * for 8 hours and there is no refresh token: on 401 apiClient sends the user to login.
 */
import { STORAGE_KEYS } from '../config.js';

function storage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function getSession() {
  try {
    const raw = storage()?.getItem(STORAGE_KEYS.SESSION);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(session) {
  try {
    storage()?.setItem(STORAGE_KEYS.SESSION, JSON.stringify(session));
  } catch {
    /* storage blocked: session lives only for this page */
  }
}

export function clearSession() {
  try {
    storage()?.removeItem(STORAGE_KEYS.SESSION);
  } catch {
    /* ignore */
  }
}

export function getToken() {
  return getSession()?.token || null;
}

export function getCurrentUser() {
  return getSession()?.user || null;
}

export function hasRole(...roles) {
  const role = getCurrentUser()?.role;
  return Boolean(role) && roles.includes(role);
}
