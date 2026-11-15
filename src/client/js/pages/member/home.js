/**
 * Member portal home (UC 2.8, 2.15). Endpoints from API Contract v1.2:
 *   GET /members/me/purchased-packages?state=VALID   -> [{ purchasedPackageId, package, startDate, endDate, totalSessions, remainingSessions, state, trainer }]
 *   GET /members/me/loyalty                      -> { tier, discountPercent, loyaltyPoints, nextTier, pointsToNextTier }
 *   GET /pt-appointments?status=BOOKED&from=...  -> [{ appointmentId, date, timeSlot, status, trainer, branch }]
 * Mock data (same shapes) is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { appUrl } from '../../core/paths.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatNumber, toIsoDate } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, hasKey } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'home' });

const MOCK = {
  purchasedPackages: [
    {
      purchasedPackageId: 501,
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

const tierLabel = (tier) => (hasKey(`tiers.${tier}`) ? t(`tiers.${tier}`) : tier || '—');

function renderPackage(purchasedPackages) {
  // Show the PT package first (it has sessions to count), otherwise the first valid one.
  const sub = purchasedPackages.find((s) => s.package?.packageType === 'PT') || purchasedPackages[0];
  if (!sub) {
    document.getElementById('pkg-label').textContent = t('member.home.noPackage');
    return;
  }
  document.getElementById('pkg-label').textContent = t('member.home.package', { name: sub.package.name, status: t(`status.${sub.state}`) });
  const left = sub.remainingSessions ?? null;
  document.getElementById('pkg-pt').textContent = left === null ? '—' : formatNumber(left);
  document.getElementById('pkg-until').textContent = formatDate(sub.endDate);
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
          api.get('/members/me/purchased-packages', { query: { state: 'VALID' } }),
          api.get('/members/me/loyalty'),
          api.get('/pt-appointments', { query: { status: 'BOOKED', from: toIsoDate(), sort: 'date', pageSize: 5 } }),
        ]);
      renderPackage(purchasedPackages || []);
      document.getElementById('pts').textContent = formatNumber(loyalty.loyaltyPoints);
      document.getElementById('tier').textContent = tierLabel(loyalty.tier);
      renderUpcoming(appointments || []);
    } catch (err) {
      showError(err);
    }
  })();
}
