/**
 * Session storage for the logged-in user and their JWT.
 *
 * Shape stored:
 *   { token: 'eyJ...', user: { id, fullName, role, branchId, branchName } , mock?: true }
 *
 * The token lives in sessionStorage (cleared when the tab closes).
 * TODO(S3-06): if the backend switches to an httpOnly cookie, drop the token
 * here and send `credentials: 'include'` in apiClient instead.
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
