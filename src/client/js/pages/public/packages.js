/**
 * pages/public/packages.html - packages on sale, for visitors (UC 2.6).
 * SAD 4.7 PublicPage: init() mounts the public shell (no session / role check),
 * render() draws the list. API: GET /packages (public endpoint, no token).
 * Template for the other public pages (branches, products - module Catalogue).
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { badge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatCurrency } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, hasKey } from '../../i18n/index.js';

const TYPE_VARIANT = { GYM: 'neutral', PT: 'info', GROUP_CLASS: 'success', SPA: 'warning' };
const list = document.getElementById('package-list');

function typeLabel(type) {
  const key = `public.packages.types.${type}`;
  return hasKey(key) ? t(key) : type;
}

function renderLoading(count = 3) {
  list.setAttribute('aria-busy', 'true');
  replaceChildren(
    list,
    Array.from({ length: count }, () =>
      el('div', { class: 'card package-card package-card--loading', 'aria-hidden': 'true' },
        el('span', { class: 'table__skeleton package-card__skeleton--short' }),
        el('span', { class: 'table__skeleton' }),
        el('span', { class: 'table__skeleton package-card__skeleton--short' }),
      ),
    ),
  );
}

function packageCard(pkg) {
  return el(
    'article',
    { class: 'card package-card' },
    el('div', { class: 'package-card__top' }, badge(typeLabel(pkg.packageType.toUpperCase()), TYPE_VARIANT[pkg.packageType.toUpperCase()] || 'info')),
    pkg.imageUrl ? el('img', { src: pkg.imageUrl, alt: pkg.packageName, style: 'width:100%;height:150px;object-fit:contain', loading: 'lazy', onError: e => e.currentTarget.hidden = true }) : null,
    el('h2', { class: 'card__title' }, pkg.packageName),
    el('p', { class: 'package-card__price u-display' }, formatCurrency(pkg.price)),
    el(
      'ul',
      { class: 'package-card__facts' },
      el('li', {}, icon('calendar'), `${pkg.durationDays} ${t('retail.durationDays')}`),
      el('li', {}, icon('dumbbell'), pkg.totalSessions ? t('public.packages.sessions', { n: pkg.totalSessions }) : t('public.packages.noSessions')),
    ),
    pkg.description ? el('p', { class: 'u-muted' }, pkg.description) : null,
  );
}

function render(packages) {
  list.removeAttribute('aria-busy');
  if (!packages.length) {
    replaceChildren(list, el('div', { class: 'empty-state' }, el('p', {}, t('public.packages.empty'))));
    return;
  }
  replaceChildren(list, packages.map(packageCard));
}

async function init() {
  mountShell({ portal: 'public', active: 'packages' });
  renderLoading();
  try {
    const packages = await api.get('/packages', { auth: false });
    render(packages || []);
  } catch (err) {
    showError(err);
    list.removeAttribute('aria-busy');
    replaceChildren(list, el('div', { class: 'empty-state' }, el('p', {}, t('public.packages.loadError'))));
  }
}

init();
