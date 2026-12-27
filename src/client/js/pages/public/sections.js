/**
 * Sections of the public landing page (UI/UX Prototype, UC 2.6): branches, package catalogue, retail products.
 * Each mount function fills the elements of pages/public/home.html. Public endpoints, no token:
 *   GET /branches  -> address, hours, phone, amenities, live occupancy
 *   GET /packages  -> packages on sale
 *   GET /products?branchId -> products with their variants, price and stock at that branch
 */
import { api } from '../../api/apiClient.js';
import { appUrl } from '../../core/paths.js';
import { badge } from '../../components/badge.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatCurrency } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, hasKey } from '../../i18n/index.js';

const $ = (id) => document.getElementById(id);

/* ---------- Branches ("Phòng tập gần bạn") ---------- */

const LEVEL_VARIANT = { LOW: 'success', MEDIUM: 'info', HIGH: 'warning', FULL: 'danger' };

function branchCard(b, open) {
  const tx = (key, values) => t(`public.branches.${key}`, values);
  const occ = b.occupancy;
  const rate = occ ? Math.round(occ.occupancyRate ?? (occ.currentCount / occ.maxCapacity) * 100) : null;
  return el(
    'details',
    { class: 'card landing-branch', id: `branch-${b.branchId}`, name: 'branches', open },
    el('summary', {}, el('b', {}, b.branchName), occ?.crowdLevel ? badge(tx(`crowd.${occ.crowdLevel}`), LEVEL_VARIANT[occ.crowdLevel] || 'info') : null),
    el(
      'div',
      { class: 'landing-branch__body' },
      el('p', {}, b.address),
      el(
        'p',
        { class: 'landing-branch__meta' },
        `${b.openTime} – ${b.closeTime}`,
        b.phoneNumber ? [el('br'), el('a', { href: `tel:${b.phoneNumber.replace(/\s/g, '')}` }, b.phoneNumber)] : null,
      ),
      rate === null
        ? null
        : el(
          'div',
          { class: 'landing-meter', role: 'img', 'aria-label': tx('occupancy', { rate }) },
          el('span', { class: 'landing-meter__bar' }, el('i', { style: `width:${Math.min(100, rate)}%` })),
          el('b', {}, `${rate}%`),
        ),
      b.amenities?.length
        ? el('details', {}, el('summary', {}, tx('amenities')), el('div', { class: 'landing-amenities' }, b.amenities.map((a) => badge(a.amenityName, 'info'))))
        : null,
    ),
  );
}

/** Fills the branch link bar and the branch list; returns the branches for the product section. */
export async function mountBranches() {
  try {
    const branches = (await api.get('/branches', { auth: false })) || [];
    const asked = location.hash.startsWith('#branch-') ? location.hash.slice('#branch-'.length) : '';
    // UC 2.6: a link to a branch that does not exist says so and shows the list as usual (TC-UC2.6-06).
    const wanted = branches.some((b) => String(b.branchId) === asked) ? asked : '';
    const notFound = asked && !wanted
      ? el('div', { class: 'alert alert--warning', role: 'status' }, el('strong', { class: 'alert__title' }, t('public.branches.notFoundTitle')), el('p', { class: 'alert__text' }, t('public.branches.notFound')))
      : null;
    replaceChildren(
      $('branch-list'),
      notFound,
      branches.length
        ? branches.map((b, i) => branchCard(b, wanted ? String(b.branchId) === wanted : i === 0))
        : el('div', { class: 'empty-state' }, el('b', {}, t('public.branches.emptyTitle')), el('p', {}, t('public.branches.empty'))),
    );
    $('branch-links').hidden = branches.length === 0;
    $('branch-links').append(
      ...branches.map((b) =>
        el('a', { class: 'btn btn--ghost landing-branches__link', href: `#branch-${b.branchId}`, onClick: () => { $(`branch-${b.branchId}`).open = true; } },
          b.branchName, el('span', { 'aria-hidden': 'true' }, ' ↗')),
      ),
    );
    if (wanted) $(`branch-${wanted}`)?.scrollIntoView({ block: 'start' });
    else if (notFound) notFound.scrollIntoView({ block: 'center' });
    return branches;
  } catch (err) {
    showError(err);
    replaceChildren($('branch-list'), el('p', { class: 'empty-state' }, t('public.branches.loadError')));
    $('branch-links').hidden = true;
    return [];
  }
}

/* ---------- Packages ---------- */

const TYPES = ['GYM', 'GROUP_CLASS', 'PT', 'SPA'];

export function mountPackages() {
  const tx = (key, values) => t(`public.packages.${key}`, values);
  const list = $('package-list');
  const startType = new URLSearchParams(location.search).get('type');
  const state = { type: TYPES.includes(startType) ? startType : 'all', sort: 'price-asc', packages: [] };
  const typeOf = (pkg) => String(pkg.packageType || '').toUpperCase();
  const typeLabel = (type) => (hasKey(`public.packages.types.${type}`) ? tx(`types.${type}`) : type);

  function planCard(pkg) {
    const features = [
      pkg.durationDays ? tx('days', { n: pkg.durationDays }) : null,
      pkg.totalSessions ? tx('sessions', { n: pkg.totalSessions }) : typeOf(pkg) === 'GYM' || typeOf(pkg) === 'GROUP_CLASS' ? tx('unlimited') : null,
      tx('points'),
    ].filter(Boolean);
    return el(
      'article',
      { class: 'lp-plan' },
      pkg.imageUrl ? el('img', { class: 'lp-plan__art', src: pkg.imageUrl, alt: '', loading: 'lazy', onError: (e) => e.currentTarget.remove() }) : null,
      el('div', { class: 'lp-plan__top' }, el('span', { class: 'lp-plan__tag' }, tx('tag', { type: typeLabel(typeOf(pkg)) }))),
      el('h3', {}, pkg.packageName),
      pkg.description ? el('p', { class: 'lp-plan__desc' }, pkg.description) : null,
      el('div', { class: 'lp-plan__price' }, formatCurrency(pkg.price), pkg.durationDays ? el('small', {}, tx('perDays', { n: pkg.durationDays })) : null),
      el('ul', {}, features.map((f) => el('li', {}, f))),
      el('a', { class: 'btn btn--outline', href: '#branches' }, tx('atDesk')),
    );
  }

  function render() {
    list.removeAttribute('aria-busy');
    const shown = state.packages
      .filter((p) => state.type === 'all' || typeOf(p) === state.type)
      .sort((a, b) => {
        if (state.sort === 'name') return String(a.packageName).localeCompare(String(b.packageName));
        return state.sort === 'price-desc' ? b.price - a.price : a.price - b.price;
      });
    replaceChildren(list, shown.length ? shown.map(planCard) : el('div', { class: 'empty-state' }, el('p', {}, tx('empty'))));
  }

  const box = $('type-filter');
  function setType(type) {
    state.type = type;
    box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === type)));
    render();
  }
  replaceChildren(
    box,
    ['all', ...TYPES].map((type) =>
      el('button', { type: 'button', 'data-type': type, 'aria-pressed': String(type === state.type), onClick: () => setType(type) }, type === 'all' ? tx('all') : typeLabel(type))),
  );
  $('sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    render();
  });
  // A service tile filters the catalogue below it, as in the prototype.
  document.querySelectorAll('[data-service]').forEach((tile) =>
    tile.addEventListener('click', (event) => {
      event.preventDefault();
      setType(tile.dataset.service);
      $('package-catalogue').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }),
  );

  list.setAttribute('aria-busy', 'true');
  replaceChildren(list, Array.from({ length: 3 }, () => el('div', { class: 'lp-plan lp-plan--loading', 'aria-hidden': 'true' })));
  api
    .get('/packages', { auth: false })
    .then((packages) => {
      state.packages = packages || [];
      render();
    })
    .catch((err) => {
      showError(err);
      list.removeAttribute('aria-busy');
      replaceChildren(list, el('div', { class: 'empty-state' }, el('p', {}, tx('loadError'))));
    });
}

/* ---------- Products ---------- */

const CATEGORIES = ['WHEY_PROTEIN', 'WATER_BOTTLE', 'YOGA_MAT'];
// Product photos of the prototype landing (landingPhotos), one per category.
const PRODUCT_PHOTOS = {
  WHEY_PROTEIN: 'assets/images/landing/whey-protein.webp',
  WATER_BOTTLE: 'assets/images/landing/water-bottle.webp',
  YOGA_MAT: 'assets/images/landing/yoga-mat.webp',
};

export function mountProducts(branches) {
  const tx = (key, values) => t(`public.products.${key}`, values);
  const state = { category: 'all', products: [], chosen: new Map(), branchName: '' };
  const variantLabel = (v) => [v.size, v.flavour, v.colour].filter(Boolean).join(' · ');
  const typeLabel = (type) => (hasKey(`retail.${type}`) ? t(`retail.${type}`) : type);

  function productCard(product) {
    const variants = product.variants || [];
    if (!state.chosen.has(product.productId)) state.chosen.set(product.productId, (variants.find((v) => v.isInStock) || variants[0])?.variantId);
    const variant = variants.find((v) => v.variantId === state.chosen.get(product.productId));
    if (!variant) return null;
    // UC 2.30 (B002): the uploaded variant image comes first; the prototype photo of the category is the fallback.
    const fallback = PRODUCT_PHOTOS[product.productType] ? appUrl(PRODUCT_PHOTOS[product.productType]) : null;
    const photo = variant.imageUrl || fallback;
    let stock;
    if (variant.isInStock) stock = badge(tx('inStock', { branch: state.branchName }), 'success');
    else if (variant.isStocked) stock = badge(tx('outOfStock'), 'danger');
    else stock = badge(tx('notSold'), 'neutral');
    return el(
      'article',
      { class: 'lp-prod' },
      photo
        ? el('img', {
          class: 'lp-prod__art', src: photo, alt: '', loading: 'lazy',
          onError: (e) => (fallback && e.currentTarget.src !== fallback ? (e.currentTarget.src = fallback) : e.currentTarget.remove()),
        })
        : null,
      el('span', { class: 'lp-plan__tag' }, typeLabel(product.productType)),
      el('h3', {}, product.productName),
      product.description ? el('p', { class: 'lp-plan__desc' }, product.description) : null,
      el(
        'div',
        { class: 'pos-chips', role: 'group', 'aria-label': tx('chooseVariant') },
        variants.map((v) =>
          el('button', {
            type: 'button',
            'aria-pressed': String(v.variantId === variant.variantId),
            onClick: () => {
              state.chosen.set(product.productId, v.variantId);
              render();
            },
          }, variantLabel(v) || product.productName),
        ),
      ),
      el('div', { class: 'lp-prod__price' }, formatCurrency(variant.price)),
      el('div', { class: 'lp-prod__foot' }, stock),
    );
  }

  function render() {
    const shown = state.products.filter((p) => state.category === 'all' || p.productType === state.category);
    const cards = shown.map(productCard).filter(Boolean);
    replaceChildren($('products-row'), cards.length ? cards : el('p', { class: 'empty-state' }, tx('empty')));
  }

  const box = $('category');
  replaceChildren(
    box,
    ['all', ...CATEGORIES].map((c) =>
      el('button', {
        type: 'button',
        'data-cat': c,
        'aria-pressed': String(c === state.category),
        onClick: () => {
          state.category = c;
          box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === c)));
          render();
        },
      }, c === 'all' ? tx('all') : typeLabel(c)),
    ),
  );

  const select = $('product-branch');
  replaceChildren(select, branches.map((b) => el('option', { value: String(b.branchId) }, b.branchName)));

  async function load() {
    state.branchName = select.selectedOptions[0]?.textContent || '';
    $('products-subtitle').textContent = tx('subtitle', { branch: state.branchName || '—' });
    if (!select.value) {
      replaceChildren($('products-row'), el('p', { class: 'empty-state' }, tx('empty')));
      return;
    }
    try {
      const first = await api.get('/products', { auth: false, query: { branchId: select.value, page: 1, pageSize: 100 }, raw: true });
      state.products = first.data || [];
      render();
    } catch (err) {
      showError(err);
      replaceChildren($('products-row'), el('p', { class: 'empty-state' }, tx('loadError')));
    }
  }

  const scroll = (dir) => $('products-row').scrollBy({ left: dir * $('products-row').clientWidth * 0.8, behavior: 'smooth' });
  $('prev').addEventListener('click', () => scroll(-1));
  $('next').addEventListener('click', () => scroll(1));
  select.addEventListener('change', load);
  load();
}

/** Old standalone public pages send visitors to their section of the landing page (query kept). */
export function redirectToSection(section) {
  location.replace(appUrl(`pages/public/home.html${location.search}#${section}`));
}
