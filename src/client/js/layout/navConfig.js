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
 *   labels (optional) { ROLE: 'otherId' } - that role reads the label nav.<portal>.<otherId> instead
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
    // The prototype landing is one page (pages/public/home.html); the menu scrolls to its sections.
    { id: 'packages', href: 'pages/public/home.html#packages', icon: 'card' },   // UC 2.6
    { id: 'branches', href: 'pages/public/home.html#branches', icon: 'building' }, // UC 2.6
    { id: 'products', href: 'pages/public/home.html#products', icon: 'box' },    // UC 2.6
    { id: 'faq', href: 'pages/public/home.html#faq', icon: 'message' },
  ],

  member: [
    { id: 'home', href: 'pages/member/home.html', icon: 'home' },                    // UC 2.8
    { id: 'book-pt', href: 'pages/member/book-pt.html', icon: 'dumbbell' },       // UC 2.12
    { id: 'group-classes', href: 'pages/member/group-classes.html', icon: 'yoga' },  // UC 2.42, 2.43, 2.45
    { id: 'bookings', href: 'pages/member/bookings.html', icon: 'calendar' },    // UC 2.13, 2.15, 2.25
    { id: 'membership', href: 'pages/member/membership.html', icon: 'card' },  // UC 2.7, 2.8
    { id: 'progress', href: 'pages/member/progress.html', icon: 'chart' },     // UC 2.51 (body measurements, BMI)
    { id: 'exercises', href: 'pages/member/exercises.html', icon: 'dumbbell' }, // UC 2.53
    { id: 'assistant', href: 'pages/member/assistant.html', icon: 'message' }, // UC 2.38, 2.39 (prototype "Hỏi đáp AI")
    // Profile (UC 2.5) opens from the name in the top bar, as in the prototype; it stays in the phone bottom nav.
    { id: 'profile', topbar: false, href: 'pages/member/profile.html', icon: 'user' },         // UC 2.5 (own profile)
  ],

  staff: [
    // Prototype order (Receptionist): desk overview, entry, counter sale, members, PT, classes, stock, invoices, schedule.
    { id: 'home', href: 'pages/staff/home.html', icon: 'home', labels: { [RECEPTIONIST]: 'homeDesk', [PT]: 'homePt' } },
    { id: 'checkin', href: 'pages/staff/checkin.html', icon: 'checkin', roles: [RECEPTIONIST] },    // UC 2.20, 2.22
    { id: 'checkout', href: 'pages/staff/checkout.html', icon: 'card', roles: [RECEPTIONIST] }, // UC 2.41 (POS: Receptionist only, API Contract Table 11)
    { id: 'members', href: 'pages/staff/members.html', icon: 'user', roles: [RECEPTIONIST] }, // UC 2.1, 2.5 (GET /members: REC, BM, ADM)
    { id: 'body-measurements', href: 'pages/staff/body-measurements.html', icon: 'chart', roles: [RECEPTIONIST] }, // UC 2.50, 2.51 (record and correct: Receptionist only)
    // PT sessions: PT (own: cancel, complete - UC 2.12, 2.17) and Receptionist (branch: absence - UC 2.13, 2.15)
    { id: 'sessions', href: 'pages/staff/sessions.html', icon: 'calendar', roles: [PT, RECEPTIONIST], labels: { [PT]: 'sessionsPt' } },
    // Group sessions (one page): Instructor "Buổi dạy của tôi" (own: complete - UC 2.44), Receptionist "Lớp nhóm" (branch, read only - UC 2.45)
    { id: 'teaching', href: 'pages/staff/group-sessions.html', icon: 'yoga', roles: [INSTRUCTOR] },
    { id: 'group-sessions', href: 'pages/staff/group-sessions.html', icon: 'yoga', roles: [RECEPTIONIST] },
    { id: 'inventory', href: 'pages/staff/inventory.html', icon: 'box', roles: [RECEPTIONIST] }, // UC 2.30, read only
    { id: 'invoices', href: 'pages/staff/invoices.html', icon: 'receipt', roles: [RECEPTIONIST] }, // UC 2.32
    { id: 'occupancy', href: 'pages/staff/occupancy.html', icon: 'chart', roles: [RECEPTIONIST] }, // UC 2.22 occupancy and check-in log
    { id: 'schedule', href: 'pages/staff/schedule.html', icon: 'clock', roles: [RECEPTIONIST, PT] }, // UC 2.16; Instructors have no work schedules
    { id: 'ratings', href: 'pages/staff/ratings.html', icon: 'star', roles: [PT] }, // UC 2.19 ratings of the PT's sessions
    { id: 'earnings', href: 'pages/staff/earnings.html', icon: 'wallet', roles: [PT] }, // UC 2.28 PT commission (Instructors earn no commission)
    { id: 'account', href: 'pages/account/settings.html', icon: 'settings' }, // UC 2.4 own profile and password
  ],

  management: [
    // Prototype groups: Tổng quan · Con người · PT & lớp nhóm · Bán hàng & hệ thống.
    { id: 'dashboard', href: 'pages/management/dashboard.html', icon: 'chart', group: 'overview' },    // UC 2.43
    { id: 'reports', href: 'pages/management/reports.html', icon: 'chart', group: 'overview' },          // UC 2.44-2.46

    { id: 'members', href: 'pages/management/members.html', icon: 'users', group: 'people' },            // UC 2.1, 2.5
    { id: 'staff', href: 'pages/management/staff.html', icon: 'user', group: 'people', roles: [ADMIN] }, // UC 2.1, 2.25, 2.37
    { id: 'schedule', href: 'pages/management/schedule.html', icon: 'clock', group: 'people' },     // UC 2.24, 2.26 (time slots: S4-04)
    { id: 'payroll', href: 'pages/management/payroll.html', icon: 'wallet', group: 'people', roles: [ADMIN] }, // UC 2.27-2.29

    { id: 'pt', href: 'pages/management/pt.html', icon: 'dumbbell', group: 'services' },           // UC 2.11, 2.20
    { id: 'group-classes', href: 'pages/management/group-classes.html', icon: 'yoga', group: 'services' }, // UC 2.10, 2.44, 2.46
    { id: 'booking-requests', href: 'pages/management/booking-requests.html', icon: 'calendar', group: 'services' }, // UC 2.47 AF3, AF4 (BM: own branch, Admin: all)

    // UC 2.9, 2.30: packages, products and stock on one screen, as in the prototype (Admin; Branch Manager: stock).
    { id: 'catalog', href: 'pages/management/catalog.html', icon: 'box', group: 'operations', roles: [ADMIN, BRANCH_MANAGER] },
    { id: 'member-tiers', href: 'pages/management/member-tiers.html', icon: 'card', group: 'operations', roles: [ADMIN] }, // UC 2.40: managed by the Admin only (TC-UC2.40-11); other roles read the tiers through GET /member-tiers
    { id: 'invoices', href: 'pages/management/invoices.html', icon: 'receipt', group: 'operations' }, // UC 2.42
    { id: 'branches', href: 'pages/management/branches.html', icon: 'building', group: 'operations' }, // UC 2.23 (read: every role; add / edit: Admin only, guard inside the page)
    { id: 'time-slots', href: 'pages/management/time-slots.html', icon: 'clock', group: 'operations' }, // UC 2.24 (read: every role; add / edit / delete: Admin only, guard inside the page)
    { id: 'exercises', href: 'pages/management/exercises.html', icon: 'dumbbell', group: 'operations', roles: [ADMIN] }, // UC 2.52
    { id: 'account', href: 'pages/account/settings.html', icon: 'settings', group: 'operations' }, // UC 2.4
  ],
};

/**
 * May the role open the page of nav item `active` in this portal? A page is closed to a role when it has a nav item
 * that lists `roles` and no item with the same page lets the role in (UC 2.2 AF2: a page opened by URL by another
 * role goes back to the role's own portal). Pages without a nav item are left to their own checks.
 */
export function canOpen(portal, active, role) {
  const items = NAV[portal] || [];
  const item = items.find((i) => i.id === active);
  if (!item) return true;
  const page = item.href.split('#')[0];
  return items.some((i) => i.href.split('#')[0] === page && (!i.roles || i.roles.includes(role)));
}

const camel = (id) => id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

/** Items the given role may see in a portal, with translated `label` / `groupLabel`. */
export function navFor(portal, role) {
  return (NAV[portal] || [])
    .filter((item) => !item.roles || item.roles.includes(role))
    .map((item) => ({
      ...item,
      label: t(`nav.${portal}.${camel(item.labels?.[role] || item.id)}`),
      groupLabel: item.group ? t(`nav.groups.${item.group}`) : null,
    }));
}
