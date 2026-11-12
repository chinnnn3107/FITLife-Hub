/**
 * pages/public/packages.html - packages on sale, for visitors (UC 2.6).
 * SAD 4.7 PublicPage: init() mounts the public shell (no session / role check),
 * render() draws the list. API: GET /packages (public endpoint, no token).
 * Template for the other public pages (branches, products - module Catalogue).
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { PUBLIC_MOCK_DATA } from '../../config.js';
import { badge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatCurrency } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, hasKey } from '../../i18n/index.js';

// Mock rows (localhost only) until the backend is running. Shape = API Contract v1.1 GET /packages:
// durationMonths is 3, 6, 12 or null; sessions is null for unlimited packages; status ON_SALE | DISCONTINUED.
const MOCK_PACKAGES = [
  { packageId: 1, name: 'Gym 3 tháng', type: 'GYM', durationMonths: 3, sessions: null, price: 1350000, description: 'Tập không giới hạn trong giờ mở cửa.', imageUrl: null, status: 'ON_SALE' },
  { packageId: 2, name: 'Gym 12 tháng', type: 'GYM', durationMonths: 12, sessions: null, price: 4800000, description: 'Tiết kiệm 20% so với gói 3 tháng.', imageUrl: null, status: 'ON_SALE' },
  { packageId: 3, name: 'PT Foundation 12 buổi', type: 'PT', durationMonths: 3, sessions: 12, price: 4800000, description: 'Huấn luyện 1 kèm 1 với PT của chi nhánh.', imageUrl: null, status: 'ON_SALE' },
  { packageId: 4, name: 'Yoga 6 tháng', type: 'YOGA', durationMonths: 6, sessions: null, price: 3600000, description: 'Lớp Yoga theo lịch của chi nhánh.', imageUrl: null, status: 'ON_SALE' },
  { packageId: 5, name: 'Spa thư giãn 4 lượt', type: 'SPA', durationMonths: null, sessions: 4, price: 1200000, description: '', imageUrl: null, status: 'ON_SALE' },
];

const TYPE_VARIANT = { GYM: 'neutral', PT: 'info', YOGA: 'success', SPA: 'warning' };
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
    el('div', { class: 'package-card__top' }, badge(typeLabel(pkg.type), TYPE_VARIANT[pkg.type] || 'info')),
    el('h2', { class: 'card__title' }, pkg.name),
    el('p', { class: 'package-card__price u-display' }, formatCurrency(pkg.price)),
    el(
      'ul',
      { class: 'package-card__facts' },
      pkg.durationMonths ? el('li', {}, icon('calendar'), t('public.packages.duration', { n: pkg.durationMonths })) : null,
      el('li', {}, icon('dumbbell'), pkg.sessions ? t('public.packages.sessions', { n: pkg.sessions }) : t('public.packages.noSessions')),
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
    const packages = PUBLIC_MOCK_DATA ? MOCK_PACKAGES : await api.get('/packages', { auth: false, query: { status: 'ON_SALE' } });
    render(packages || []);
  } catch (err) {
    showError(err);
    list.removeAttribute('aria-busy');
    replaceChildren(list, el('div', { class: 'empty-state' }, el('p', {}, t('public.packages.loadError'))));
  }
}

init();
