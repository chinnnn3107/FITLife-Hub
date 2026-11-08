/**
 * Navigation for each portal. Module owners: add your screen here, then
 * create the page under pages/<portal>/. Items whose page doesn't exist yet
 * are fine - they show as normal links (404 until the page is added).
 *
 * Fields:
 *   id     unique within the portal; pass it as `active` to mountShell()
 *   label  menu text
 *   href   path relative to the client root
 *   icon   name from js/components/icons.js
 *   roles  (optional) only these roles see the item; omit = everyone in portal
 *   group  (management sidebar only) section heading
 *
 * Use-case references (UC x.y) point to the approved Use-Case Specification.
 */
import { ROLES } from '../config.js';

const { RECEPTIONIST, PT, YOGA_COACH, SALES, SPA_STAFF } = ROLES;

export const NAV = {
  member: [
    { id: 'home', label: 'Home', href: 'pages/member/home.html', icon: 'home' },                    // UC 2.8
    { id: 'book-pt', label: 'Book PT', href: 'pages/member/book-pt.html', icon: 'dumbbell' },       // UC 2.12
    { id: 'yoga', label: 'Yoga', href: 'pages/member/yoga.html', icon: 'yoga' },                    // UC 2.24
    { id: 'bookings', label: 'Bookings', href: 'pages/member/bookings.html', icon: 'calendar' },    // UC 2.13, 2.15, 2.25
    { id: 'membership', label: 'Membership', href: 'pages/member/membership.html', icon: 'card' },  // UC 2.7, 2.8
  ],

  staff: [
    { id: 'home', label: 'Today', href: 'pages/staff/home.html', icon: 'home' },
    // Front desk
    { id: 'checkin', label: 'Check-in', href: 'pages/staff/checkin.html', icon: 'checkin', roles: [RECEPTIONIST] },    // UC 2.26
    { id: 'checkout', label: 'Counter checkout', href: 'pages/staff/checkout.html', icon: 'receipt', roles: [RECEPTIONIST, SALES, SPA_STAFF] }, // UC 2.41
    { id: 'members', label: 'Members', href: 'pages/staff/members.html', icon: 'users', roles: [RECEPTIONIST, SALES] }, // UC 2.1, 2.5
    { id: 'pt-absence', label: 'PT absences', href: 'pages/staff/pt-absence.html', icon: 'calendar', roles: [RECEPTIONIST] }, // UC 2.14
    // Trainers / coaches
    { id: 'sessions', label: 'My sessions', href: 'pages/staff/sessions.html', icon: 'dumbbell', roles: [PT, YOGA_COACH] },   // UC 2.16, 2.18
    // Everyone on staff
    { id: 'schedule', label: 'My schedule', href: 'pages/staff/schedule.html', icon: 'clock' },                              // UC 2.17
    { id: 'earnings', label: 'Earnings', href: 'pages/staff/earnings.html', icon: 'wallet', roles: [PT, YOGA_COACH, SALES] }, // UC 2.38
    { id: 'issues', label: 'Report issue', href: 'pages/staff/issues.html', icon: 'alert' },                                  // UC 2.30
  ],

  management: [
    { id: 'dashboard', label: 'Dashboard', href: 'pages/management/dashboard.html', icon: 'chart', group: 'Overview' },    // UC 2.43
    { id: 'reports', label: 'Reports', href: 'pages/management/reports.html', icon: 'chart', group: 'Overview' },          // UC 2.44-2.46

    { id: 'members', label: 'Members', href: 'pages/management/members.html', icon: 'users', group: 'People' },            // UC 2.1, 2.5
    { id: 'staff', label: 'Staff', href: 'pages/management/staff.html', icon: 'user', group: 'People' },                   // UC 2.34, 2.35
    { id: 'payroll', label: 'Payroll', href: 'pages/management/payroll.html', icon: 'wallet', group: 'People' },           // UC 2.36-2.39

    { id: 'packages', label: 'Packages', href: 'pages/management/packages.html', icon: 'card', group: 'Services' },        // UC 2.9
    { id: 'loyalty', label: 'Loyalty', href: 'pages/management/loyalty.html', icon: 'gift', group: 'Services' },           // UC 2.10
    { id: 'pt', label: 'PT & feedback', href: 'pages/management/pt.html', icon: 'dumbbell', group: 'Services' },           // UC 2.11, 2.20
    { id: 'yoga', label: 'Yoga classes', href: 'pages/management/yoga.html', icon: 'yoga', group: 'Services' },            // UC 2.21-2.23

    { id: 'branches', label: 'Branches & facilities', href: 'pages/management/branches.html', icon: 'building', group: 'Operations' }, // UC 2.32 (2.47 deactivate: Admin only, guard inside the page)
    { id: 'shifts', label: 'Time slots & shifts', href: 'pages/management/shifts.html', icon: 'clock', group: 'Operations' }, // UC 2.33
    { id: 'products', label: 'Products & inventory', href: 'pages/management/products.html', icon: 'box', group: 'Operations' }, // UC 2.40
    { id: 'invoices', label: 'Invoices & revenue', href: 'pages/management/invoices.html', icon: 'receipt', group: 'Operations' }, // UC 2.42
    { id: 'incidents', label: 'Incidents', href: 'pages/management/incidents.html', icon: 'alert', group: 'Operations' },  // UC 2.31
  ],
};

/** Items the given role may see in a portal. */
export function navFor(portal, role) {
  return (NAV[portal] || []).filter((item) => !item.roles || item.roles.includes(role));
}
