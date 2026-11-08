/**
 * App shell: header / sidebar / bottom nav around a page's <main>.
 *
 * Every portal page has this skeleton (copy pages/_page-template.html):
 *
 *   <body>
 *     <main id="main" class="shell__main">
 *       <div class="page"> ...your screen... </div>
 *     </main>
 *     <script type="module">
 *       import { mountShell } from '../../js/layout/shell.js';
 *       const { user } = mountShell({ portal: 'management', active: 'members' });
 *     </script>
 *   </body>
 *
 * mountShell() also guards access: no session -> login page; wrong role for
 * this portal -> that role's own portal. In DEV_MODE a mock user is created
 * when nobody is logged in, so pages can be opened directly.
 */
import { DEV_MODE, PORTALS, ROLE_LABELS, portalForRole } from '../config.js';
import { getSession, clearSession } from '../core/session.js';
import { appUrl, goTo, isCurrentPage } from '../core/paths.js';
import { startMockSession, defaultRoleFor } from '../core/devSession.js';
import { navFor } from './navConfig.js';
import { el, initials } from '../utils/dom.js';
import { icon } from '../components/icons.js';

function resolveSession(portal) {
  let session = getSession();
  if (!session && DEV_MODE) session = startMockSession(defaultRoleFor(portal));
  if (!session) {
    goTo('index.html');
    return null;
  }
  const allowed = PORTALS[portal].roles.includes(session.user.role);
  if (!allowed) {
    const own = portalForRole(session.user.role);
    goTo(own ? PORTALS[own].home : 'index.html');
    return null;
  }
  return session;
}

function isActive(item, active) {
  return active ? item.id === active : isCurrentPage(item.href);
}

function navLink(item, active, className, { showIcon = true } = {}) {
  return el(
    'a',
    {
      class: className,
      href: appUrl(item.href),
      'aria-current': isActive(item, active) ? 'page' : null,
    },
    showIcon ? icon(item.icon) : null,
    el('span', {}, item.label),
  );
}

function brand(portalLabel) {
  return el(
    'a',
    { class: 'brand', href: appUrl('index.html'), 'aria-label': 'FITLife home' },
    el('span', { class: 'brand__name' }, 'FIT', el('span', {}, 'LIFE')),
    portalLabel ? el('span', { class: 'u-label' }, portalLabel) : null,
  );
}

function logout() {
  // TODO(S3-06): call api.post('/auth/logout') if the backend keeps a token blacklist.
  clearSession();
  goTo('index.html');
}

function userMenu(user, session) {
  return el(
    'details',
    { class: 'user-menu' },
    el(
      'summary',
      { 'aria-label': `Account menu for ${user.fullName}` },
      el('span', { class: 'user-menu__avatar', 'aria-hidden': 'true' }, initials(user.fullName)),
      el('span', { class: 'user-menu__role' }, ROLE_LABELS[user.role] || user.role),
      el('span', { class: 'user-menu__chevron' }, icon('chevronDown')),
    ),
    el(
      'div',
      { class: 'user-menu__panel' },
      el(
        'div',
        { class: 'user-menu__header' },
        el('strong', {}, user.fullName),
        el('span', { class: 'u-muted' }, `${ROLE_LABELS[user.role] || user.role} · ${user.branchName || '—'}`),
      ),
      el('a', { class: 'user-menu__item', href: appUrl('pages/account/profile.html') }, icon('user'), 'My profile'),
      el('a', { class: 'user-menu__item', href: appUrl('pages/account/change-password.html') }, icon('key'), 'Change password'),
      DEV_MODE
        ? el('a', { class: 'user-menu__item', href: appUrl('index.html#dev-preview') }, icon('settings'), 'Switch role (dev)')
        : null,
      el('button', { class: 'user-menu__item', type: 'button', onClick: logout }, icon('logout'), session.mock ? 'End preview' : 'Log out'),
    ),
  );
}

function closeMenusOnOutsideClick() {
  document.addEventListener('click', (event) => {
    document.querySelectorAll('.user-menu[open]').forEach((menu) => {
      if (!menu.contains(event.target)) menu.removeAttribute('open');
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') document.querySelectorAll('.user-menu[open]').forEach((m) => m.removeAttribute('open'));
  });
}

function previewBanner(session) {
  return session.mock
    ? el('div', { class: 'preview-banner', role: 'note' }, `Developer preview as ${ROLE_LABELS[session.user.role]} — mock data, no backend.`)
    : null;
}

/* ---------- portal layouts ---------- */

function buildManagement(items, active, user, session) {
  const sidebar = el('nav', { class: 'sidebar', id: 'app-sidebar', 'aria-label': 'Management menu' });
  sidebar.append(el('div', { class: 'sidebar__brand' }, brand(PORTALS.management.label)));

  let currentGroup = null;
  items.forEach((item) => {
    if (item.group && item.group !== currentGroup) {
      currentGroup = item.group;
      sidebar.append(el('span', { class: 'sidebar__group u-label' }, currentGroup));
    }
    sidebar.append(navLink(item, active, 'sidebar__link'));
  });
  sidebar.append(el('div', { class: 'sidebar__footer' }, userMenu(user, session)));

  const menuBtn = el(
    'button',
    {
      class: 'btn btn--outline btn--icon topbar__menu-btn',
      type: 'button',
      'aria-label': 'Open menu',
      'aria-controls': 'app-sidebar',
      'aria-expanded': 'false',
    },
    icon('menu'),
  );
  const topbar = el('header', { class: 'topbar' }, menuBtn, brand(), el('div', { class: 'topbar__end' }));
  const backdrop = el('div', { class: 'sidebar-backdrop', 'aria-hidden': 'true' });

  return { parts: [previewBanner(session), topbar, sidebar, backdrop], menuBtn, backdrop };
}

function buildStaff(items, active, user, session) {
  const nav = el('nav', { class: 'pill-nav', 'aria-label': 'Staff menu' }, items.map((i) => navLink(i, active, 'pill-nav__link')));
  const topbar = el(
    'header',
    { class: 'topbar' },
    brand(),
    el('span', { class: 'topbar__portal u-label' }, PORTALS.staff.label),
    nav,
    el(
      'div',
      { class: 'topbar__end' },
      el('span', { class: 'topbar__context' }, 'Branch ', el('strong', {}, user.branchName || '—')),
      userMenu(user, session),
    ),
  );
  return { parts: [previewBanner(session), topbar] };
}

function buildMember(items, active, user, session) {
  const topNav = el('nav', { class: 'pill-nav', 'aria-label': 'Member menu' }, items.map((i) => navLink(i, active, 'pill-nav__link')));
  const topbar = el(
    'header',
    { class: 'topbar' },
    brand(),
    topNav,
    el(
      'div',
      { class: 'topbar__end' },
      el('a', { class: 'btn btn--outline btn--icon', href: appUrl('pages/member/notifications.html'), 'aria-label': 'Notifications' }, icon('bell')),
      userMenu(user, session),
    ),
  );
  const bottomNav = el(
    'nav',
    { class: 'bottom-nav', 'aria-label': 'Member menu (mobile)' },
    items.map((i) => navLink(i, active, 'bottom-nav__link')),
  );
  return { parts: [previewBanner(session), topbar], after: bottomNav };
}

const BUILDERS = { management: buildManagement, staff: buildStaff, member: buildMember };

/**
 * @param {object} opts
 * @param {'member'|'staff'|'management'} opts.portal
 * @param {string} [opts.active]  nav item id to highlight (default: match by URL)
 * @returns {{ user: object, session: object } | null}  null while redirecting
 */
export function mountShell({ portal, active } = {}) {
  if (!BUILDERS[portal]) throw new Error(`mountShell: unknown portal "${portal}"`);

  const session = resolveSession(portal);
  if (!session) return null;
  const { user } = session;

  const main = document.getElementById('main');
  if (!main) throw new Error('mountShell: page needs <main id="main" class="shell__main">');

  const items = navFor(portal, user.role);
  const built = BUILDERS[portal](items, active, user, session);

  const shell = el('div', { class: `shell shell--${portal}` });
  const skip = el('a', { class: 'skip-link', href: '#main' }, 'Skip to content');
  main.replaceWith(shell);
  shell.append(skip, ...built.parts.filter(Boolean), main);
  if (built.after) shell.append(built.after);

  if (built.menuBtn) {
    const setOpen = (open) => {
      shell.classList.toggle('is-nav-open', open);
      built.menuBtn.setAttribute('aria-expanded', String(open));
    };
    built.menuBtn.addEventListener('click', () => setOpen(!shell.classList.contains('is-nav-open')));
    built.backdrop.addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', (e) => e.key === 'Escape' && setOpen(false));
  }

  closeMenusOnOutsideClick();
  document.body.dataset.portal = portal;
  return { user, session };
}
