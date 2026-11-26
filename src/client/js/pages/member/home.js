/**
 * Member portal home (UC 2.8, 2.15). Endpoints from API Contract v1.2:
 *   GET /members/me/purchased-packages           -> package history including expired and used-up purchases
 *   GET /members/me/loyalty                      -> { tier, discountPercent, loyaltyPoints, nextTier, pointsToNextTier }
 *   GET /pt-appointments?status=BOOKED&from=...  -> [{ appointmentId, date, timeSlot, status, trainer, branch }]
 * Mock data (same shapes) is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { appUrl } from '../../core/paths.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatCurrency, formatDate, formatNumber, toIsoDate } from '../../utils/format.js';
import { statusBadge } from '../../components/badge.js';
import { renderTable } from '../../components/table.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, hasKey } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'home' });

const MOCK = {
  purchasedPackages: [
    {
      purchasedPackageId: 501,
      invoiceId: 501,
      pricePaid: 4000000,
      package: { packageId: 7, name: 'PT Foundation 12', packageType: 'PT' },
      startDate: '2026-10-01',
      endDate: '2027-01-31',
      totalSessions: 12,
      remainingSessions: 6,
      state: 'VALID',
      trainer: { trainerId: 201, fullName: 'Lê Minh' },
    },
  ],
  loyalty: { tier: 'SILVER', discountPercent: 0, loyaltyPoints: 93, pointsYear: 2026, nextTier: 'GOLD', pointsToNextTier: 7 },
  appointments: [],
};

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return t('member.home.morning');
  if (h < 18) return t('member.home.afternoon');
  return t('member.home.evening');
}

const tierLabel = (tier) => {
  const key = 'tiers.' + tier?.toUpperCase();
  return hasKey(key) ? t(key) : tier || '—';
};

function renderPackage(purchasedPackages) {
  const valid = purchasedPackages.filter((pkg) => pkg.state === 'VALID');
  const sub = valid.find((pkg) => pkg.package.packageType === 'PT') || valid[0];
  if (!sub) {
    document.getElementById('pkg-label').textContent = t('member.home.noPackage');
    return;
  }
  const name = sub.package.packageName ?? sub.package.name;
  document.getElementById('pkg-label').textContent = t('member.home.package', { name, status: t(`status.${sub.state}`) });
  const left = sub.package.packageType === 'PT' ? sub.remainingSessions : null;
  document.getElementById('pkg-pt').textContent = left === null ? '—' : formatNumber(left);
  document.getElementById('pkg-until').textContent = formatDate(sub.endDate);
}

function renderHistory(packages) {
  const history = document.getElementById('package-history');
  const columns = [
    { key: 'packageName', render: (pkg) => el('strong', {}, pkg.package.packageName ?? pkg.package.name) },
    { key: 'pricePaid', align: 'num', render: (pkg) => formatCurrency(pkg.pricePaid) },
    { key: 'sessionTotals', render: (pkg) => pkg.totalSessions == null ? '—' : `${formatNumber(pkg.totalSessions)} / ${formatNumber(pkg.remainingSessions)}` },
    { key: 'invoice', render: (pkg) => pkg.invoiceId ? `#${pkg.invoiceId}` : '—' },
    { key: 'packageState', render: (pkg) => statusBadge(pkg.state) },
    { key: 'packageDates', render: (pkg) => `${formatDate(pkg.startDate)} – ${formatDate(pkg.endDate)}` },
  ].map((column) => ({ ...column, label: t('member.home.' + column.key) }));
  const items = [...packages].sort((a, b) => b.startDate.localeCompare(a.startDate) || b.purchasedPackageId - a.purchasedPackageId);
  const table = el('table', { class: 'table', 'aria-labelledby': 'purchase-history-title' });
  renderTable(table, columns, items, { emptyText: t('member.home.emptyHistory') });
  replaceChildren(history, el('div', { class: 'table-wrap' }, table));
}

async function readPurchaseHistory() {
  const path = '/members/me/purchased-packages';
  const first = await api.get(path, { query: { pageSize: 100 }, raw: true });
  const packages = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page += 1) {
    packages.push(...await api.get(path, { query: { page, pageSize: 100 } }));
  }
  return packages;
}

function renderUpcoming(list) {
  const box = document.getElementById('upcoming');
  if (!list.length) {
    replaceChildren(
      box,
      el(
        'div',
        { class: 'empty-state' },
        el('strong', { class: 'empty-state__title' }, t('member.home.emptyTitle')),
        el('p', {}, t('member.home.emptyText')),
        el('a', { class: 'btn btn--primary', href: appUrl('pages/member/book-pt.html') }, t('member.home.bookPt')),
      ),
    );
    return;
  }
  replaceChildren(
    box,
    el(
      'ul',
      { class: 'u-stack' },
      list.map((a) => el('li', {}, t('member.home.appointment', {
        date: formatDate(a.date),
        time: a.timeSlot?.startTime || '',
        trainer: a.trainer?.fullName || '',
      }))),
    ),
  );
}

if (ctx) {
  document.getElementById('greeting-time').textContent = greeting();
  document.getElementById('greeting-name').textContent = ctx.user.fullName;

  (async () => {
    try {
      const [purchasedPackages, loyalty, appointments] = ctx.session.mock
        ? [MOCK.purchasedPackages, MOCK.loyalty, MOCK.appointments]
        : await Promise.all([
          readPurchaseHistory(),
          api.get('/members/me/loyalty'),
          api.get('/pt-appointments', { query: { status: 'BOOKED', from: toIsoDate(), sort: 'date', pageSize: 5 } }),
        ]);
      renderPackage(purchasedPackages || []);
      renderHistory(purchasedPackages || []);
      document.getElementById('pts').textContent = formatNumber(loyalty.loyaltyPoints);
      document.getElementById('tier').textContent = tierLabel(loyalty.tier?.tierName ?? loyalty.tier);
      renderUpcoming(appointments || []);
    } catch (err) {
      showError(err);
    }
  })();
}
