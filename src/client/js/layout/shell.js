/**
 * App shell: header / sidebar / bottom nav around a page's <main>.
 *
 * Every portal page has this skeleton (copy pages/_template/page-template.html):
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
 * Exception: portal 'public' (pages/public/) skips the guard entirely - anyone
 * can open it, logged in or not.
 *
 * It also translates the page: every [data-i18n] / [data-i18n-attr] inside
 * the page is filled from js/i18n/<lang>.js (see README "Languages").
 */
import { DEV_MODE, PORTALS, portalForRole, roleLabel, portalLabel } from '../config.js';
import { getSession, clearSession } from '../core/session.js';
import { api } from '../api/apiClient.js';
import { appUrl, goTo, isCurrentPage } from '../core/paths.js';
import { startMockSession, defaultRoleFor } from '../core/devSession.js';
import { navFor } from './navConfig.js';
import { el, initials } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { mountChatWidget } from '../components/chatWidget.js';
import { t, applyTranslations, setLang, otherLang, LANGUAGES } from '../i18n/index.js';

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
    { class: 'brand', href: appUrl('index.html'), 'aria-label': t('common.home') },
    el('span', { class: 'brand__name' }, 'FIT', el('span', {}, 'LIFE')),
    portalLabel ? el('span', { class: 'u-label' }, portalLabel) : null,
  );
}

/** API Contract v1.1: POST /auth/logout answers 204 and writes nothing; the client deletes the token. */
async function logout() {
  const session = getSession();
  if (session && !session.mock) {
    try {
      await api.post('/auth/logout', { redirectOn401: false, timeout: 3000 });
    } catch {
      /* the token is dropped below anyway */
    }
  }
  clearSession();
  goTo('index.html');
}

/**
 * Button that switches to the other language (vi <-> en) and reloads.
 * Exported so pages without the shell (login, gallery) can show the same toggle.
 */
export function languageItem(className = 'btn btn--ghost btn--sm') {
  const next = otherLang();
  return el(
    'button',
    { class: className, type: 'button', lang: next, 'aria-label': `${t('common.switchLanguage')}: ${LANGUAGES[next].label}`, onClick: () => setLang(next) },
    icon('globe'),
    LANGUAGES[next].label,
  );
}

function userMenu(user, session) {
  return el(
    'details',
    { class: 'user-menu' },
    el(
      'summary',
      { 'aria-label': t('userMenu.accountOf', { name: user.fullName }) },
      el('span', { class: 'user-menu__avatar', 'aria-hidden': 'true' }, initials(user.fullName)),
      el('span', { class: 'user-menu__role' }, roleLabel(user.role)),
      el('span', { class: 'user-menu__chevron' }, icon('chevronDown')),
    ),
    el(
      'div',
      { class: 'user-menu__panel' },
      el(
        'div',
        { class: 'user-menu__header' },
        el('strong', {}, user.fullName),
        el('span', { class: 'u-muted' }, `${roleLabel(user.role)} · ${user.branchName || '—'}`),
      ),
      el('a', { class: 'user-menu__item', href: appUrl('pages/account/profile.html') }, icon('user'), t('userMenu.profile')),
      el('a', { class: 'user-menu__item', href: appUrl('pages/account/change-password.html') }, icon('key'), t('userMenu.changePassword')),
      languageItem('user-menu__item'),
      DEV_MODE
        ? el('a', { class: 'user-menu__item', href: appUrl('index.html#dev-preview') }, icon('settings'), t('userMenu.switchRole'))
        : null,
      el('button', { class: 'user-menu__item', type: 'button', onClick: logout }, icon('logout'), session.mock ? t('userMenu.endPreview') : t('userMenu.logout')),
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
    ? el('div', { class: 'preview-banner', role: 'note' }, t('dev.previewBanner', { role: roleLabel(session.user.role) }))
    : null;
}

/* ---------- portal layouts ---------- */

/** Management + Staff: sidebar on desktop, drawer behind a menu button below 64rem. */
function buildSidebar(portal, items, active, user, session) {
  const sidebar = el('nav', { class: 'sidebar', id: 'app-sidebar', 'aria-label': t('nav.menuOf', { portal: portalLabel(portal) }) });
  sidebar.append(el('div', { class: 'sidebar__brand' }, brand(portalLabel(portal))));
  if (portal === 'staff') {
    sidebar.append(
      el('div', { class: 'sidebar__context' }, el('span', { class: 'u-label' }, t('common.branch')), el('strong', {}, user.branchName || '—')),
    );
  }

  let currentGroup = null;
  items.forEach((item) => {
    if (item.group && item.group !== currentGroup) {
      currentGroup = item.group;
      sidebar.append(el('span', { class: 'sidebar__group u-label' }, item.groupLabel));
    }
    sidebar.append(navLink(item, active, 'sidebar__link'));
  });
  sidebar.append(el('div', { class: 'sidebar__footer' }, userMenu(user, session)));

  const menuBtn = el(
    'button',
    {
      class: 'btn btn--outline btn--icon topbar__menu-btn',
      type: 'button',
      'aria-label': t('common.openMenu'),
      'aria-controls': 'app-sidebar',
      'aria-expanded': 'false',
    },
    icon('menu'),
  );
  const topbar = el('header', { class: 'topbar' }, menuBtn, brand(), el('div', { class: 'topbar__end' }));
  const backdrop = el('div', { class: 'sidebar-backdrop', 'aria-hidden': 'true' });

  return { parts: [previewBanner(session), topbar, sidebar, backdrop], menuBtn, backdrop };
}

function buildMember(items, active, user, session) {
  const topNav = el('nav', { class: 'pill-nav', 'aria-label': t('nav.menuOf', { portal: portalLabel('member') }) }, items.map((i) => navLink(i, active, 'pill-nav__link')));
  const topbar = el(
    'header',
    { class: 'topbar' },
    brand(),
    topNav,
    el(
      'div',
      { class: 'topbar__end' },
      el('a', { class: 'btn btn--outline btn--icon', href: appUrl('pages/member/notifications.html'), 'aria-label': t('common.notifications') }, icon('bell')),
      userMenu(user, session),
    ),
  );
  const bottomNav = el(
    'nav',
    { class: 'bottom-nav', 'aria-label': t('nav.mobileMenu') },
    items.map((i) => navLink(i, active, 'bottom-nav__link')),
  );
  return { parts: [previewBanner(session), topbar], after: bottomNav };
}

/** Public pages: same top menu as Member, plus "Log in" (or "Go to portal" when logged in). */
function buildPublic(items, active, user, session) {
  const own = user ? portalForRole(user.role) : null;
  const action = own
    ? el('a', { class: 'btn btn--dark', href: appUrl(PORTALS[own].home) }, t('nav.public.enterPortal'))
    : el('a', { class: 'btn btn--dark', href: appUrl('index.html') }, icon('user'), t('nav.public.login'));
  const menuLabel = t('nav.menuOf', { portal: portalLabel('public') });
  const topbar = el(
    'header',
    { class: 'topbar' },
    brand(),
    el('nav', { class: 'pill-nav', 'aria-label': menuLabel }, items.map((i) => navLink(i, active, 'pill-nav__link'))),
    el('div', { class: 'topbar__end' }, languageItem(), action),
  );
  const bottomNav = el('nav', { class: 'bottom-nav', 'aria-label': menuLabel }, items.map((i) => navLink(i, active, 'bottom-nav__link')));
  return { parts: [session ? previewBanner(session) : null, topbar], after: bottomNav };
}

const BUILDERS = {
  management: (...args) => buildSidebar('management', ...args),
  staff: (...args) => buildSidebar('staff', ...args),
  member: buildMember,
  public: buildPublic,
};
const SIDEBAR_PORTALS = ['management', 'staff'];

/**
 * @param {object} opts
 * @param {'public'|'member'|'staff'|'management'} opts.portal
 * @param {string} [opts.active]  nav item id to highlight (default: match by URL)
 * @returns {{ user: object|null, session: object|null } | null}  null while redirecting.
 *          On 'public' it never redirects; user/session are null for visitors.
 */
export function mountShell({ portal, active } = {}) {
  if (!BUILDERS[portal]) throw new Error(`mountShell: unknown portal "${portal}"`);

  applyTranslations(); // page's own [data-i18n] texts + <html lang>

  const isPublic = portal === 'public';
  const session = isPublic ? getSession() : resolveSession(portal);
  if (!session && !isPublic) return null;
  const user = session?.user || null;

  const main = document.getElementById('main');
  if (!main) throw new Error('mountShell: page needs <main id="main" class="shell__main">');

  const items = navFor(portal, user?.role);
  const built = BUILDERS[portal](items, active, user, session);

  const shell = el('div', { class: `shell shell--${portal}${SIDEBAR_PORTALS.includes(portal) ? ' shell--sidebar' : ''}` });
  const skip = el('a', { class: 'skip-link', href: '#main' }, t('common.skipToContent'));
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

  // SAD 4.7: the AI chat widget belongs to the Member portal only.
  if (portal === 'member') mountChatWidget({ mock: Boolean(session.mock) });

  closeMenusOnOutsideClick();
  document.body.dataset.portal = portal;
  return { user, session };
}
