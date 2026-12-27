/**
 * "Gói của tôi" of the UI/UX Prototype (UC 2.8): rewards card and every purchased package
 * (valid, expired or used up) with its dates, price paid, sessions and invoice.
 * Endpoints from API Contract v1.2:
 *   GET /members/me/purchased-packages (paged), GET /members/me/loyalty
 * Mock data (same shapes) is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { ptBooking } from '../../api/ptBooking.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatCurrency, formatDate, formatNumber } from '../../utils/format.js';
import { statusBadge } from '../../components/badge.js';
import { renderRewards } from '../../components/rewards.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'membership' });
const tx = (key, values) => t(`member.membership.${key}`, values);

const MOCK = {
  packages: [
    { purchasedPackageId: 502, invoiceId: 502, pricePaid: 2400000, package: { packageName: 'Group Class Unlimited · 90 ngày', packageType: 'GROUP_CLASS' }, startDate: '2026-10-05', endDate: '2027-01-02', totalSessions: null, remainingSessions: null, state: 'VALID' },
    { purchasedPackageId: 501, invoiceId: 501, pricePaid: 4800000, package: { packageName: 'PT Foundation · 12 buổi', packageType: 'PT' }, startDate: '2026-10-02', endDate: '2026-12-30', totalSessions: 12, remainingSessions: 6, state: 'VALID', hasTrainingPlan: true },
    { purchasedPackageId: 499, invoiceId: 499, pricePaid: 300000, package: { packageName: 'Vé Spa · 1 ngày', packageType: 'SPA' }, startDate: '2026-10-10', endDate: '2026-10-10', totalSessions: 1, remainingSessions: 0, state: 'EXPIRED' },
  ],
  loyalty: { tier: { tierName: 'GOLD' }, discountPercent: 5, loyaltyPoints: 112, pointsYear: 2026, nextTier: { tierName: 'PLATINUM' }, pointsToNextTier: 188 },
};

async function readPackages() {
  const path = '/members/me/purchased-packages';
  const first = await api.get(path, { query: { pageSize: 100 }, raw: true });
  const packages = [...first.data];
  for (let page = 2; page <= (first.meta?.totalPages || 1); page += 1) {
    packages.push(...(await api.get(path, { query: { page, pageSize: 100 } })));
  }
  return packages;
}

const fact = (label, value) => el('div', {}, el('small', {}, label), el('b', {}, value));

function renderPackages(packages) {
  const sorted = [...packages].sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)) || b.purchasedPackageId - a.purchasedPackageId);
  document.getElementById('pk-count').textContent = tx('count', { n: sorted.length });
  if (!sorted.length) {
    replaceChildren(document.getElementById('packages'), el('p', { class: 'empty-state' }, t('member.home.emptyHistory')));
    return;
  }
  replaceChildren(
    document.getElementById('packages'),
    sorted.map((p) => {
      const type = p.package?.packageType;
      return el(
        'div',
        { class: 'subscription' },
        el('div', { class: 'subscription__head' }, el('h3', {}, p.package?.packageName ?? p.package?.name ?? '—'), statusBadge(p.state)),
        el(
          'div',
          { class: 'facts' },
          fact(tx('validity'), `${formatDate(p.startDate)} – ${formatDate(p.endDate)}`),
          fact(tx('pricePaid'), formatCurrency(p.pricePaid)),
          p.totalSessions != null ? fact(tx(type === 'SPA' ? 'spaSessions' : 'ptSessions'), `${formatNumber(p.totalSessions)} / ${formatNumber(p.remainingSessions)}`) : null,
          fact(tx('invoice'), p.invoiceId ? `#${p.invoiceId}` : '—'),
        ),
        // UC 2.8 step 4 (B001): a PT package with an uploaded plan links to it.
        type === 'PT' && p.hasTrainingPlan
          ? el('button', { type: 'button', class: 'btn btn--outline btn--sm', onClick: () => openPlan(p.purchasedPackageId) }, tx('openPlan'))
          : null,
      );
    }),
  );
}

async function openPlan(purchasedPackageId) {
  try {
    const plan = await ptBooking.trainingPlan(purchasedPackageId);
    await ptBooking.openTrainingPlan(plan.planUrl);
  } catch (err) {
    showError(err);
  }
}

if (ctx) {
  (async () => {
    try {
      const [packages, loyalty] = ctx.session.mock
        ? [MOCK.packages, MOCK.loyalty]
        : await Promise.all([readPackages(), api.get('/members/me/loyalty')]);
      renderRewards(loyalty || {});
      renderPackages(packages || []);
    } catch (err) {
      showError(err);
    }
  })();
}
