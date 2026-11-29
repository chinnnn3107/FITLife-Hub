/**
 * Member dashboard (UC 2.8, 2.15, 2.22, 2.41) - Option B of the UI/UX Prototype.
 * Endpoints from API Contract v1.2:
 *   GET /members/me/purchased-packages           -> every purchase (valid, expired, used up): [{ purchasedPackageId, invoiceId, pricePaid, package, startDate, endDate, totalSessions, remainingSessions, state }]
 *   GET /members/me/loyalty                      -> { tier, discountPercent, loyaltyPoints, nextTier, pointsToNextTier }
 *   GET /pt-appointments?from=...                -> [{ appointmentId, date, timeSlot, status, trainer, branch }]
 *   GET /group-sessions?mine=true&from=...       -> [{ groupSessionId, sessionDate, timeSlot, groupClass, branch, instructor, myRegistrationStatus }]
 *   GET /branches + /branches/{id}/occupancy     -> live occupancy per branch
 *   GET /pt-booking-requests (own)               -> "Thông báo": the member's PT booking requests (UC 2.47, 2.48;
 *                                                   the freed-slot notice itself is sent by email)
 * Mock data (same shapes) is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { appUrl } from '../../core/paths.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatCurrency, formatDate, formatNumber, toIsoDate } from '../../utils/format.js';
import { formatMemberCode } from '../../utils/memberCode.js';
import { qrcode } from '../../vendor/qrcode.js';
import { badge, statusBadge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { renderTable } from '../../components/table.js';
import { renderRewards } from '../../components/rewards.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, hasKey, getLang } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'home' });
const $ = (id) => document.getElementById(id);

const MOCK = {
  purchasedPackages: [
    { purchasedPackageId: 500, invoiceId: 500, pricePaid: 3600000, package: { packageId: 2, name: 'GYM All Access · 180 ngày', packageType: 'GYM' }, startDate: '2026-10-01', endDate: '2027-03-29', totalSessions: null, remainingSessions: null, state: 'VALID' },
    { purchasedPackageId: 501, invoiceId: 501, pricePaid: 4800000, package: { packageId: 7, name: 'PT Foundation · 12 buổi', packageType: 'PT' }, startDate: '2026-10-01', endDate: '2026-12-30', totalSessions: 12, remainingSessions: 6, state: 'VALID' },
    { purchasedPackageId: 502, invoiceId: 502, pricePaid: 2400000, package: { packageId: 9, name: 'Group Class Unlimited · 90 ngày', packageType: 'GROUP_CLASS' }, startDate: '2026-10-05', endDate: '2027-01-02', totalSessions: null, remainingSessions: null, state: 'VALID' },
  ],
  loyalty: { tier: { tierId: 2, tierName: 'GOLD', tierRank: 2 }, discountPercent: 5, loyaltyPoints: 112, pointsYear: 2026, nextTier: { tierId: 3, tierName: 'PLATINUM', tierRank: 3 }, pointsToNextTier: 188 },
  appointments: [
    { appointmentId: 1048, date: toIsoDate(), timeSlot: { startTime: '17:00', endTime: '18:00' }, status: 'BOOKED', trainer: { fullName: 'Trần Quốc Bảo' }, branch: { branchName: 'Thảo Điền' } },
  ],
  groupSessions: [],
  requests: [{ requestId: 7, requestedDate: toIsoDate(), timeSlot: { startTime: '15:00', endTime: '16:00' }, branch: { branchName: 'Thảo Điền' }, status: 'PENDING', isExpired: false }],
  occupancy: [
    { branchId: 1, branchName: 'Thảo Điền', currentCount: 43, maxCapacity: 80, occupancyRate: 53.8, crowdLevel: 'MEDIUM' },
    { branchId: 2, branchName: 'Phú Nhuận', currentCount: 28, maxCapacity: 70, occupancyRate: 40, crowdLevel: 'LOW' },
    { branchId: 3, branchName: 'Quận 7', currentCount: 63, maxCapacity: 80, occupancyRate: 78.8, crowdLevel: 'HIGH' },
  ],
};


/**
 * The member's check-in QR code (UC 2.20, CHK-02): it holds the member code (FL-00128), is made when
 * shown and never stored. The Receptionist's scanner types this code into the check-in page (parseScan).
 * A member code fits a version 1 QR code, which is 21 x 21 cells like the grid of .qr-box.
 */
function renderQr(memberId) {
  const qr = qrcode(0, 'M'); // 0: the library picks the smallest version
  qr.addData(formatMemberCode(memberId), 'Alphanumeric');
  qr.make();
  const size = qr.getModuleCount();
  const cells = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      let cls = null;
      if (qr.isDark(row, col)) {
        cls = 'on';
      }
      cells.push(el('i', { class: cls }));
    }
  }
  $('qr').style.gridTemplateColumns = 'repeat(' + size + ', 1fr)';
  replaceChildren($('qr'), cells);
}

function renderToday() {
  const locale = getLang() === 'en' ? 'en-GB' : 'vi-VN';
  const weekday = new Date().toLocaleDateString(locale, { weekday: 'long' });
  $('today').textContent = `${weekday} ${formatDate(new Date())}`;
}

function renderPass(packages) {
  const canEnter = packages.some((p) => p.state === 'VALID' && p.package?.packageType !== 'PT');
  replaceChildren($('pass-badge'), canEnter ? badge(t('member.home.canEnter'), 'success') : badge(t('member.home.cannotEnter'), 'danger'));
}

function renderOccupancy(list) {
  if (!list.length) {
    replaceChildren($('occupancy'), el('p', { class: 'ag-empty' }, t('common.noData')));
    return;
  }
  replaceChildren(
    $('occupancy'),
    list.map((o) => {
      const rate = Math.round(o.occupancyRate ?? (o.currentCount / o.maxCapacity) * 100);
      const level = hasKey(`member.home.crowd.${o.crowdLevel}`) ? t(`member.home.crowd.${o.crowdLevel}`) : '';
      return el(
        'div',
        { class: 'occupancy' },
        el('div', { class: 'mb-between' }, el('b', {}, o.branchName), el('span', { class: 'tiny' }, `${o.currentCount}/${o.maxCapacity} · ${rate}%`)),
        el('div', { class: `mb-bar${rate >= 75 ? ' warn' : ''}` }, el('i', { style: `width:${Math.min(100, rate)}%` })),
        el('span', { class: 'tiny' }, level),
      );
    }),
  );
}

function renderQuick(packages) {
  const pt = packages.find((p) => p.state === 'VALID' && p.package?.packageType === 'PT');
  const tile = (href, iconName, label, hint, onClick) =>
    el(
      href ? 'a' : 'button',
      { class: 'qtile', href: href ? appUrl(href) : null, type: href ? null : 'button', onClick },
      el('span', { class: 'qico' }, icon(iconName)),
      el('span', { class: 'qgo' }, icon('arrowRight')),
      el('div', { class: 'ql' }, label),
      el('div', { class: 'qh' }, hint),
    );
  replaceChildren($('quick'), [
    tile('pages/member/book-pt.html', 'calendar', t('member.home.quick.bookPt'), pt ? t('member.home.quick.sessionsLeft', { n: pt.remainingSessions ?? 0 }) : t('member.home.quick.noPt')),
    tile('pages/member/group-classes.html', 'yoga', t('member.home.quick.groups'), t('member.home.quick.groupsHint')),
    tile(null, 'message', t('member.home.quick.ai'), t('member.home.quick.aiHint'), () => document.querySelector('.chat-widget__toggle')?.click()),
    tile('pages/member/progress.html', 'chart', t('member.home.quick.progress'), t('member.home.quick.progressHint')),
  ]);
}

function agendaItem({ date, start, end, title, sub, done, side }) {
  return el(
    'div',
    { class: 'ag-item' },
    el('div', { class: 'ag-when' }, el('b', {}, formatDate(date)), el('div', {}, `${start || ''} – ${end || ''}`)),
    el('div', { class: `ag-ln${done ? ' done' : ''}` }),
    el('div', { class: 'ag-what' }, el('b', {}, title), el('div', {}, sub)),
    el('div', { class: 'ag-side' }, side),
  );
}

function renderAgenda(box, items, emptyText) {
  replaceChildren($(box), items.length ? items : el('p', { class: 'ag-empty' }, emptyText));
}

function renderPt(appointments) {
  renderAgenda(
    'pt-list',
    appointments.map((a) =>
      agendaItem({
        date: a.date,
        start: a.timeSlot?.startTime,
        end: a.timeSlot?.endTime,
        title: t('member.home.ptWith', { name: a.trainer?.fullName || '—' }),
        sub: [a.branch?.branchName, a.appointmentId ? `BK-${a.appointmentId}` : null].filter(Boolean).join(' · '),
        done: a.status !== 'BOOKED',
        side: statusBadge(a.status),
      }),
    ),
    t('member.home.emptyPt'),
  );
}

function renderGroups(sessions) {
  renderAgenda(
    'gc-list',
    sessions.map((s) =>
      agendaItem({
        date: s.sessionDate,
        start: s.timeSlot?.startTime,
        end: s.timeSlot?.endTime,
        title: s.groupClass?.className || '—',
        sub: [s.branch?.branchName, s.instructor?.fullName].filter(Boolean).join(' · '),
        side: statusBadge(s.myRegistrationStatus),
      }),
    ),
    t('member.home.emptyClasses'),
  );
}

const packageName = (p) => p.package?.packageName ?? p.package?.name ?? '—';

/** "Thông báo" card: open requests first; a pending request can be booked directly when a slot frees up. */
function renderNotices(requests) {
  const items = [...requests]
    .sort((a, b) => Number(b.status === 'PENDING' && !b.isExpired) - Number(a.status === 'PENDING' && !a.isExpired))
    .slice(0, 4)
    .map((r) => {
      const open = r.status === 'PENDING' && !r.isExpired;
      return agendaItem({
        date: r.requestedDate,
        start: r.timeSlot?.startTime,
        end: r.timeSlot?.endTime,
        title: t(open ? 'member.home.requestOpen' : 'member.home.requestClosed', { branch: r.branch?.branchName || t('member.home.anyBranch') }),
        sub: t('member.home.requestSub', { id: r.requestId }),
        done: !open,
        side: open
          ? el('a', { class: 'mb-btn', href: appUrl('pages/member/book-pt.html') }, t('member.home.bookNow'))
          : badge(t(r.isExpired ? 'member.home.requestExpired' : 'member.home.requestDone'), 'neutral'),
      });
    });
  renderAgenda('notices', items, t('member.home.noNotices'));
}

function renderPackages(all) {
  const packages = all.filter((p) => p.state === 'VALID');
  if (!packages.length) {
    replaceChildren($('packages'), el('p', { class: 'ag-empty' }, t('member.home.noPackage')));
    return;
  }
  replaceChildren(
    $('packages'),
    packages.map((p) => {
      const counted = p.totalSessions != null;
      const meta = counted
        ? [el('span', {}, t('member.home.sessionsOf', { left: p.remainingSessions ?? 0, total: p.totalSessions })), el('span', {}, t('member.home.until', { date: formatDate(p.endDate) }))]
        : [el('span', {}, `${formatDate(p.startDate)} – ${formatDate(p.endDate)}`), el('span', {}, t('member.home.until', { date: formatDate(p.endDate) }))];
      return el(
        'div',
        { class: 'mb-pk' },
        el('div', { class: 'mb-between' }, el('b', {}, packageName(p)), statusBadge(p.state)),
        el('div', { class: 'mb-between mb-meta' }, meta),
        counted ? el('div', { class: 'mb-bar' }, el('i', { style: `width:${Math.round(((p.remainingSessions ?? 0) / (p.totalSessions || 1)) * 100)}%` })) : null,
      );
    }),
  );
}

/** Every purchase, newest first (SCRUM-87: price paid, sessions, invoice). */
function renderHistory(packages) {
  const columns = [
    { key: 'packageName', render: (p) => el('b', {}, packageName(p)) },
    { key: 'pricePaid', align: 'num', render: (p) => formatCurrency(p.pricePaid) },
    { key: 'sessionTotals', render: (p) => (p.totalSessions == null ? '—' : `${formatNumber(p.totalSessions)} / ${formatNumber(p.remainingSessions)}`) },
    { key: 'invoice', render: (p) => (p.invoiceId ? `#${p.invoiceId}` : '—') },
    { key: 'packageState', render: (p) => statusBadge(p.state) },
    { key: 'packageDates', render: (p) => `${formatDate(p.startDate)} – ${formatDate(p.endDate)}` },
  ].map((column) => ({ ...column, label: t(`member.home.${column.key}`) }));
  const items = [...packages].sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)) || b.purchasedPackageId - a.purchasedPackageId);
  const table = el('table', { class: 'table', 'aria-labelledby': 'history-title' });
  renderTable(table, columns, items, { emptyText: t('member.home.emptyHistory') });
  replaceChildren($('package-history'), el('div', { class: 'table-wrap' }, table));
}

async function readPurchaseHistory() {
  const path = '/members/me/purchased-packages';
  const first = await api.get(path, { query: { pageSize: 100 }, raw: true });
  const packages = [...first.data];
  for (let page = 2; page <= (first.meta?.totalPages || 1); page += 1) {
    packages.push(...(await api.get(path, { query: { page, pageSize: 100 } })));
  }
  return packages;
}

async function loadOccupancy() {
  // Optional card: a missing endpoint or a 401 here must not log the member out.
  const branches = (await api.get('/branches', { auth: false, redirectOn401: false })) || [];
  const results = await Promise.allSettled(branches.map((b) => api.get(`/branches/${b.branchId}/occupancy`, { redirectOn401: false })));
  return results.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
}

if (ctx) {
  renderToday();
  renderQr(ctx.user.personId);
  $('member-code').textContent = formatMemberCode(ctx.user.personId);

  (async () => {
    try {
      const from = toIsoDate();
      const [packages, loyalty, appointments, groups, occupancy, requests] = ctx.session.mock
        ? [MOCK.purchasedPackages, MOCK.loyalty, MOCK.appointments, MOCK.groupSessions, MOCK.occupancy, MOCK.requests]
        : await Promise.all([
          readPurchaseHistory(),
          api.get('/members/me/loyalty'),
          api.get('/pt-appointments', { query: { from, sort: 'date', pageSize: 5 } }),
          api.get('/group-sessions', { query: { mine: 'true', from, pageSize: 5 }, redirectOn401: false }).catch(() => []),
          loadOccupancy().catch(() => []),
          api.get('/pt-booking-requests', { query: { pageSize: 10 }, redirectOn401: false }).catch(() => []),
        ]);
      const list = packages || [];
      renderPass(list);
      renderQuick(list);
      renderRewards(loyalty || {});
      renderPt(appointments || []);
      renderGroups(groups || []);
      renderPackages(list);
      renderHistory(list);
      renderOccupancy(occupancy || []);
      renderNotices(requests || []);
    } catch (err) {
      showError(err);
    }
  })();
}
