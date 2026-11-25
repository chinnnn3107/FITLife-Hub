/**
 * Navigation for each portal. Module owners: add your screen here, then
 * create the page under pages/<portal>/. Items whose page doesn't exist yet
 * are fine - they show as normal links (404 until the page is added).
 *
 * Fields:
 *   id     unique within the portal; pass it as `active` to mountShell().
 *          The menu text is the dictionary key nav.<portal>.<id in camelCase>
 *          (e.g. 'pt-absence' -> nav.staff.ptAbsence) - add it to js/i18n/vi.js + en.js.
 *   href   path relative to the client root
 *   icon   name from js/components/icons.js
 *   roles  (optional) only these roles see the item; omit = everyone in portal
 *   group  (sidebar only) section heading, key nav.groups.<group>
 *
 * Use-case references (UC x.y) point to the approved Use-Case Specification.
 * Scope follows SAD v0.3 section 3.1 (Table 2): UC 2.10 (loyalty settings) and
 * UC 2.30 / 2.31 (incident reports) are out of scope, and staff shifts are
 * replaced by shared time slots (KHUNGGIO, UC 2.33).
 */
import { ROLES } from '../config.js';
import { t } from '../i18n/index.js';

const { RECEPTIONIST, PT, INSTRUCTOR, ADMIN, BRANCH_MANAGER } = ROLES;

export const NAV = {
  // Public pages for visitors, no login (UC 2.6). branches + products: module Catalogue.
  public: [
    { id: 'branches', href: 'pages/public/branches.html', icon: 'building' },   // UC 2.6
    { id: 'packages', href: 'pages/public/packages.html', icon: 'card' },       // UC 2.6
    { id: 'products', href: 'pages/public/products.html', icon: 'box' },        // UC 2.6
  ],

  member: [
    { id: 'home', href: 'pages/member/home.html', icon: 'home' },                    // UC 2.8
    { id: 'book-pt', href: 'pages/member/book-pt.html', icon: 'dumbbell' },       // UC 2.12
    { id: 'group-classes', href: 'pages/member/group-classes.html', icon: 'yoga' },  // UC 2.42, 2.43, 2.45
    { id: 'bookings', href: 'pages/member/bookings.html', icon: 'calendar' },    // UC 2.13, 2.15, 2.25
    { id: 'membership', href: 'pages/member/membership.html', icon: 'card' },  // UC 2.7, 2.8
    { id: 'progress', href: 'pages/member/progress.html', icon: 'chart' },     // UC 2.51 (body measurements, BMI)
    { id: 'profile', href: 'pages/member/profile.html', icon: 'user' },         // UC 2.5 (own profile)
    { id: 'exercises', href: 'pages/member/exercises.html', icon: 'dumbbell' }, // UC 2.53
  ],

  staff: [
    { id: 'home', href: 'pages/staff/home.html', icon: 'home' },
    // Front desk
    { id: 'checkin', href: 'pages/staff/checkin.html', icon: 'checkin', roles: [RECEPTIONIST] },    // UC 2.20, 2.22
    { id: 'checkout', href: 'pages/staff/checkout.html', icon: 'receipt', roles: [RECEPTIONIST] }, // UC 2.41 (POS: Receptionist only, API Contract Table 11)
    { id: 'invoices', href: 'pages/staff/invoices.html', icon: 'receipt', roles: [RECEPTIONIST] }, // UC 2.32
    { id: 'inventory', href: 'pages/staff/inventory.html', icon: 'box', roles: [RECEPTIONIST] }, // UC 2.30, read only
    { id: 'members', href: 'pages/staff/members.html', icon: 'users', roles: [RECEPTIONIST] }, // UC 2.1, 2.5 (GET /members: REC, BM, ADM)
    { id: 'body-measurements', href: 'pages/staff/body-measurements.html', icon: 'dumbbell', roles: [RECEPTIONIST] }, // UC 2.50, 2.51 (record and correct: Receptionist only)
    // PT sessions: PT (own: cancel, complete - UC 2.12, 2.17) and Receptionist (branch: absence - UC 2.13, 2.15)
    { id: 'sessions', href: 'pages/staff/sessions.html', icon: 'dumbbell', roles: [PT, RECEPTIONIST] },
    // Group sessions (one page): Instructor "Buổi dạy của tôi" (own: complete - UC 2.44), Receptionist "Lớp nhóm" (branch, read only - UC 2.45)
    { id: 'teaching', href: 'pages/staff/group-sessions.html', icon: 'yoga', roles: [INSTRUCTOR] },
    { id: 'group-sessions', href: 'pages/staff/group-sessions.html', icon: 'yoga', roles: [RECEPTIONIST] },
    // Everyone on staff
    { id: 'schedule', href: 'pages/staff/schedule.html', icon: 'clock', roles: [RECEPTIONIST, PT] }, // UC 2.16; Instructors have no work schedules
    { id: 'earnings', href: 'pages/staff/earnings.html', icon: 'wallet', roles: [PT] }, // UC 2.28 PT commission (Instructors earn no commission)
  ],

  management: [
    { id: 'dashboard', href: 'pages/management/dashboard.html', icon: 'chart', group: 'overview' },    // UC 2.43
    { id: 'reports', href: 'pages/management/reports.html', icon: 'chart', group: 'overview' },          // UC 2.44-2.46

    { id: 'members', href: 'pages/management/members.html', icon: 'users', group: 'people' },            // UC 2.1, 2.5
    { id: 'staff', href: 'pages/management/staff.html', icon: 'user', group: 'people', roles: [ADMIN] }, // UC 2.1, 2.25, 2.37
    { id: 'schedule', href: 'pages/management/schedule.html', icon: 'clock', group: 'people' },     // UC 2.24, 2.26 (time slots: S4-04)
    { id: 'payroll', href: 'pages/management/payroll.html', icon: 'wallet', group: 'people', roles: [ADMIN] }, // UC 2.27-2.29

    { id: 'packages', href: 'pages/management/packages.html', icon: 'card', group: 'services', roles: [ADMIN] }, // UC 2.9
    { id: 'pt', href: 'pages/management/pt.html', icon: 'dumbbell', group: 'services' },           // UC 2.11, 2.20
    { id: 'group-classes', href: 'pages/management/group-classes.html', icon: 'yoga', group: 'services' }, // UC 2.10, 2.44, 2.46
    { id: 'booking-requests', href: 'pages/management/booking-requests.html', icon: 'calendar', group: 'services' }, // UC 2.47 AF3, AF4 (BM: own branch, Admin: all)

    { id: 'branches', href: 'pages/management/branches.html', icon: 'building', group: 'operations' }, // UC 2.23 (read: every role; add / edit: Admin only, guard inside the page)
    { id: 'time-slots', href: 'pages/management/time-slots.html', icon: 'clock', group: 'operations' }, // UC 2.24 (read: every role; add / edit / delete: Admin only, guard inside the page)
    { id: 'member-tiers', href: 'pages/management/member-tiers.html', icon: 'card', group: 'operations' }, // UC 2.40 (read: every role; add / edit / delete: Admin only, guard inside the page)
    { id: 'products', href: 'pages/management/products.html', icon: 'box', group: 'operations', roles: [ADMIN] }, // UC 2.30
    { id: 'inventory', href: 'pages/management/inventory.html', icon: 'box', group: 'operations', roles: [ADMIN, BRANCH_MANAGER] },
    { id: 'invoices', href: 'pages/management/invoices.html', icon: 'receipt', group: 'operations' }, // UC 2.42
    { id: 'exercises', href: 'pages/management/exercises.html', icon: 'dumbbell', group: 'operations', roles: [ADMIN] }, // UC 2.52
  ],
};

const camel = (id) => id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

/** Items the given role may see in a portal, with translated `label` / `groupLabel`. */
export function navFor(portal, role) {
  return (NAV[portal] || [])
    .filter((item) => !item.roles || item.roles.includes(role))
    .map((item) => ({
      ...item,
      label: t(`nav.${portal}.${camel(item.id)}`),
      groupLabel: item.group ? t(`nav.groups.${item.group}`) : null,
    }));
}
