/**
 * Global frontend configuration. Import what you need:
 *   import { API_BASE_URL, ROLES } from '../config.js';
 *
 * Override the API URL without editing code (e.g. backend on another port):
 *   localStorage.setItem('fitlife.apiBaseUrl', 'http://localhost:3000/api/v1')
 */
import { t } from './i18n/index.js';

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
 * Public pages have no (mock) session, so they decide on mock data with this flag:
 * true on localhost until a real backend is set with localStorage 'fitlife.apiBaseUrl'.
 */
export const PUBLIC_MOCK_DATA = DEV_MODE && !readOverride(STORAGE_KEYS.API_BASE_URL);

/**
 * Role codes - exactly the Role enumeration of SAD v0.3 Figure 6 (Identity & Access).
 * The backend puts the same string in the JWT `role` claim: a different spelling
 * here means the user is sent out of their portal.
 */
export const ROLES = Object.freeze({
  MEMBER: 'MEMBER',
  PERSONAL_TRAINER: 'PERSONAL_TRAINER',
  YOGA_COACH: 'YOGA_COACH',
  SALES: 'SALES',
  SPA_STAFF: 'SPA_STAFF',
  RECEPTIONIST: 'RECEPTIONIST',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  ADMIN: 'ADMIN',
});

/** Human-readable role name in the current language (dictionary key roles.<ROLE>). */
export function roleLabel(role) {
  return t(`roles.${role}`);
}

/** Portal name in the current language (dictionary key portals.<portal>). */
export function portalLabel(portal) {
  return t(`portals.${portal}`);
}

/**
 * Which roles may enter which portal, and the portal's landing page.
 * The label is the dictionary key portals.<portal> (see portalLabel()).
 * `public` (SAD 4.7: branches, packages, products for visitors, UC 2.6) needs no
 * login, so it has no roles and portalForRole() never returns it.
 */
export const PORTALS = Object.freeze({
  public: {
    roles: [],
    home: 'pages/public/packages.html',
  },
  member: {
    roles: [ROLES.MEMBER],
    home: 'pages/member/home.html',
  },
  staff: {
    roles: [ROLES.RECEPTIONIST, ROLES.PERSONAL_TRAINER, ROLES.YOGA_COACH, ROLES.SALES, ROLES.SPA_STAFF],
    home: 'pages/staff/home.html',
  },
  management: {
    roles: [ROLES.BRANCH_MANAGER, ROLES.ADMIN],
    home: 'pages/management/dashboard.html',
  },
});

/** Return the portal key ('member' | 'staff' | 'management') for a role. Never 'public'. */
export function portalForRole(role) {
  return Object.keys(PORTALS).find((key) => PORTALS[key].roles.includes(role)) || null;
}
