/**
 * Global frontend configuration. Import what you need:
 *   import { API_BASE_URL, ROLES } from '../config.js';
 *
 * Override the API URL without editing code (e.g. backend on another port):
 *   localStorage.setItem('fitlife.apiBaseUrl', 'http://localhost:3000/api/v1')
 */

const isLocalHost = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);

function readOverride(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Base URL of the REST API. Every apiClient path is appended to this. */
export const API_BASE_URL = readOverride('fitlife.apiBaseUrl') || '/api/v1';

/** Abort a request after this many milliseconds. */
export const REQUEST_TIMEOUT_MS = 15000;

/**
 * Dev mode: allows previewing portals without a backend (mock session).
 * True on localhost only; never true in a deployed build.
 */
export const DEV_MODE = isLocalHost;

/** Keys used in localStorage / sessionStorage. Keep them in one place. */
export const STORAGE_KEYS = Object.freeze({
  SESSION: 'fitlife.session',
  API_BASE_URL: 'fitlife.apiBaseUrl',
});

/**
 * Role codes - names follow the approved Use-Case Specification actors.
 * TODO(S3-06): confirm the exact strings the backend puts in the JWT.
 */
export const ROLES = Object.freeze({
  MEMBER: 'MEMBER',
  PT: 'PT',
  YOGA_COACH: 'YOGA_COACH',
  SALES: 'SALES',
  SPA_STAFF: 'SPA_STAFF',
  RECEPTIONIST: 'RECEPTIONIST',
  MANAGER: 'MANAGER',
  ADMIN: 'ADMIN',
});

/** Human-readable role names shown in the UI. */
export const ROLE_LABELS = Object.freeze({
  MEMBER: 'Member',
  PT: 'Personal Trainer',
  YOGA_COACH: 'Yoga Coach',
  SALES: 'Sales',
  SPA_STAFF: 'Spa Staff',
  RECEPTIONIST: 'Receptionist',
  MANAGER: 'Branch Manager',
  ADMIN: 'Admin',
});

/** Which roles may enter which portal, and the portal's landing page. */
export const PORTALS = Object.freeze({
  member: {
    label: 'Member',
    roles: [ROLES.MEMBER],
    home: 'pages/member/home.html',
  },
  staff: {
    label: 'Staff portal',
    roles: [ROLES.RECEPTIONIST, ROLES.PT, ROLES.YOGA_COACH, ROLES.SALES, ROLES.SPA_STAFF],
    home: 'pages/staff/home.html',
  },
  management: {
    label: 'Management',
    roles: [ROLES.MANAGER, ROLES.ADMIN],
    home: 'pages/management/dashboard.html',
  },
});

/** Return the portal key ('member' | 'staff' | 'management') for a role. */
export function portalForRole(role) {
  return Object.keys(PORTALS).find((key) => PORTALS[key].roles.includes(role)) || null;
}
