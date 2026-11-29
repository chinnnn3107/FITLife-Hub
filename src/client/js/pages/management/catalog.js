/**
 * "Gói, sản phẩm & kho" of the UI/UX Prototype (UC 2.9 packages, UC 2.30 products and stock): one screen
 * for the Admin (packages, products, stock) and the Branch Manager (stock of the own branch).
 * The three retail modules render their sections here (see their setUp...Page exports).
 * KPIs: GET /packages (on sale), GET /branches/{id}/inventory of the branch chosen in the scope bar.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { ROLES } from '../../config.js';
import { mountScopeBar } from '../../components/scopeBar.js';
import { icon } from '../../components/icons.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatNumber } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';
import { setUpPackagesPage } from '../retail/packages.js';
import { setUpProductsPage } from '../retail/products.js';
import { setUpInventoryPage } from '../retail/inventory.js';

const ctx = mountShell({ portal: 'management', active: 'catalog' });
const $ = (id) => document.getElementById(id);
const tx = (key, values) => t(`management.catalog.${key}`, values);

function metric(iconName, label, value, hint) {
  return el(
    'div',
    { class: 'stat' },
    el('span', { class: 'stat__icon' }, icon(iconName)),
    el('span', { class: 'stat__label' }, label),
    el('strong', { class: 'stat__value' }, value),
    el('span', { class: 'stat__meta' }, hint),
  );
}

async function loadKpis(state, branches) {
  const branchId = state.branchId || branches[0]?.branchId;
  const branchName = (branches.find((b) => String(b.branchId) === String(branchId)) || {}).branchName || '—';
  try {
    const [packages, stock] = await Promise.all([
      api.get('/packages', { auth: false }),
      branchId ? api.get(`/branches/${branchId}/inventory`, { query: { pageSize: 100 } }) : [],
    ]);
    const rows = stock || [];
    replaceChildren($('kpis'), [
      metric('card', tx('kpiPackages'), formatNumber((packages || []).length), tx('kpiPackagesHint')),
      metric('box', tx('kpiInStock'), formatNumber(rows.filter((r) => r.quantityOnHand > 0).length), tx('kpiStockHint', { branch: branchName })),
      metric('alert', tx('kpiLow'), formatNumber(rows.filter((r) => r.isBelowMinimum && r.quantityOnHand > 0).length), tx('kpiLowHint')),
      metric('receipt', tx('kpiOut'), formatNumber(rows.filter((r) => r.quantityOnHand <= 0).length), tx('kpiOutHint')),
    ]);
  } catch (err) {
    showError(err);
  }
}

if (ctx) {
  const { user, session } = ctx;
  if (session.mock) {
    $('inventory-body').append(el('p', { class: 'alert' }, t('retail.realLogin')));
  } else {
    const isAdmin = user.role === ROLES.ADMIN;
    // Packages and the product catalogue are managed by the Admin only (API Contract Table 11).
    if (isAdmin) {
      $('packages-card').hidden = false;
      setUpPackagesPage({ ...ctx, root: $('packages-body'), portal: 'management' });
      $('products-card').hidden = false;
      setUpProductsPage({ ...ctx, root: $('products-body'), portal: 'management' });
    }
    setUpInventoryPage({ ...ctx, root: $('inventory-body'), portal: 'management' });
  }
  const scope = mountScopeBar({
    user,
    mock: session.mock,
    periods: false,
    onChange: (state) => loadKpis(state, scope.branches),
  });
}
