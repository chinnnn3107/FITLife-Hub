/**
 * Staff portal landing - one overview per role, as in the UI/UX Prototype:
 *   Receptionist  "Tổng quan quầy lễ tân"  occupancy, today's revenue and invoices, quick actions,
 *                                           members in the gym, today's PT sessions (UC 2.20, 2.22, 2.15, 2.32)
 *   PT            "Tổng quan PT"            today's sessions, sessions to confirm, this month's commission (UC 2.16, 2.17, 2.28)
 *   Instructor    "Buổi dạy của tôi"        own group sessions (UC 2.44, 2.45)
 * Endpoints from API Contract v1.2:
 *   GET /branches/{branchId}/occupancy, GET /branches/{branchId}/daily-revenue?date
 *   GET /check-ins?branchId&date&status=IN_GYM, GET /pt-appointments?from&to, GET /pt-commissions?month
 *   GET /group-sessions?from
 * Mock data (same shapes) is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { ROLES } from '../../config.js';
import { appUrl } from '../../core/paths.js';
import { renderTable } from '../../components/table.js';
import { statusBadge, badge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatCurrency, formatDate, formatNumber, formatTime, toIsoDate, addDays } from '../../utils/format.js';
import { formatMemberCode } from '../../utils/memberCode.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'home' });
const $ = (id) => document.getElementById(id);
const tx = (key, params) => t(`staff.home.${key}`, params);

const TODAY = toIsoDate();
const NOW = new Date().toTimeString().slice(0, 5);
const slot = (startTime, endTime) => ({ startTime, endTime });
const MOCK = {
  occupancy: { currentCount: 43, maxCapacity: 80 },
  revenue: { totalRevenue: 450000, invoiceCount: 1 },
  inGym: [{ checkInId: 1, memberId: 202, checkInTime: `${TODAY}T10:40:00` }],
  commission: { total: 360000, lines: [{}, {}, {}] },
  appointments: [
    { appointmentId: 1042, date: TODAY, timeSlot: slot('09:00', '10:00'), status: 'BOOKED', member: { fullName: 'Nguyễn Minh Anh' }, trainer: { fullName: 'Trần Quốc Bảo' }, branch: { branchName: 'Thảo Điền' } },
    { appointmentId: 1043, date: TODAY, timeSlot: slot('17:00', '18:00'), status: 'BOOKED', member: { fullName: 'Trần Bảo Linh' }, trainer: { fullName: 'Trần Quốc Bảo' }, branch: { branchName: 'Thảo Điền' } },
    { appointmentId: 1050, date: toIsoDate(addDays(new Date(), 2)), timeSlot: slot('18:00', '19:00'), status: 'BOOKED', member: { fullName: 'Nguyễn Minh Anh' }, trainer: { fullName: 'Trần Quốc Bảo' }, branch: { branchName: 'Thảo Điền' } },
  ],
  groupSessions: [
    { groupSessionId: 6, sessionDate: TODAY, timeSlot: slot('11:00', '12:00'), groupClass: { className: 'Zumba Dance' }, category: { categoryName: 'Zumba' }, branch: { branchName: 'Thảo Điền' }, capacity: 20, registeredCount: 12, status: 'SCHEDULED' },
    { groupSessionId: 7, sessionDate: toIsoDate(addDays(new Date(), 1)), timeSlot: slot('07:00', '08:00'), groupClass: { className: 'Hatha Yoga cơ bản' }, category: { categoryName: 'Yoga' }, branch: { branchName: 'Thảo Điền' }, capacity: 15, registeredCount: 14, status: 'SCHEDULED' },
  ],
};

const timeOf = (s) => `${s?.startTime || ''} – ${s?.endTime || ''}`;
const ended = (a) => a.date < TODAY || (a.date === TODAY && (a.timeSlot?.endTime || '99:99') <= NOW);

/* ---------- building blocks of the prototype ---------- */

function setHead({ eyebrow, title, subtitle }) {
  $('eyebrow').textContent = eyebrow;
  $('title').textContent = title;
  $('subtitle').textContent = subtitle;
}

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

function quickTiles(title, tiles) {
  return el(
    'section',
    { class: 'card' },
    el('header', { class: 'card__header' }, el('h2', { class: 'card__title' }, title)),
    el(
      'div',
      { class: 'mb-quick' },
      tiles.map(([href, iconName, label, hint]) =>
        el(
          'a',
          { class: 'qtile', href: appUrl(href) },
          el('span', { class: 'qico' }, icon(iconName)),
          el('span', { class: 'qgo' }, icon('arrowRight')),
          el('div', { class: 'ql' }, label),
          el('div', { class: 'qh' }, hint),
        ),
      ),
    ),
  );
}

function tableCard(title, sub, columns, rows, emptyText) {
  const table = el('table', { class: 'table' });
  renderTable(table, columns, rows, { emptyText });
  return el(
    'section',
    { class: 'card' },
    el('header', { class: 'card__header' }, el('div', {}, el('h2', { class: 'card__title' }, title), sub ? el('p', { class: 'u-muted' }, sub) : null)),
    el('div', { class: 'table-wrap' }, table),
  );
}

/* ---------- Receptionist ---------- */

async function loadReception(user) {
  return Promise.all([
    api.get(`/branches/${user.branchId}/occupancy`),
    api.get(`/branches/${user.branchId}/daily-revenue`, { query: { date: TODAY } }),
    api.get('/check-ins', { query: { branchId: user.branchId, date: TODAY, status: 'IN_GYM', pageSize: 100 } }),
    api.get('/pt-appointments', { query: { from: TODAY, to: TODAY, status: 'BOOKED', pageSize: 100 } }),
  ]).then(([occupancy, revenue, inGym, appointments]) => ({ occupancy, revenue, inGym, appointments }));
}

function renderReception(user, data) {
  setHead({ eyebrow: tx('reception.eyebrow', { branch: user.branchName || '—' }), title: tx('reception.title'), subtitle: tx('reception.subtitle') });
  replaceChildren($('actions'), [
    el('a', { class: 'btn btn--primary', href: appUrl('pages/staff/checkout.html') }, tx('reception.newInvoice')),
    el('a', { class: 'btn btn--outline', href: appUrl('pages/staff/checkin.html') }, tx('reception.checkIn')),
  ]);
  const appointments = (data.appointments || []).filter((a) => a.date === TODAY);
  const overdue = appointments.filter((a) => a.status === 'BOOKED' && ended(a));
  const occ = data.occupancy || {};
  replaceChildren($('metrics'), [
    metric('users', tx('reception.inside'), `${formatNumber(occ.currentCount)}/${formatNumber(occ.maxCapacity)}`, tx('reception.insideHint')),
    metric('receipt', tx('reception.revenue'), formatCurrency(data.revenue?.totalRevenue), tx('reception.revenueHint')),
    metric('users', tx('reception.invoices'), formatNumber(data.revenue?.invoiceCount), tx('reception.invoicesHint')),
    metric('calendar', tx('reception.overdue'), formatNumber(overdue.length), tx('reception.overdueHint')),
  ]);
  const inGym = data.inGym || [];
  replaceChildren($('content'), [
    quickTiles(tx('quickActions'), [
      ['pages/staff/checkin.html', 'calendar', tx('reception.tiles.checkin'), tx('reception.tiles.checkinHint')],
      ['pages/staff/checkout.html', 'card', tx('reception.tiles.sell'), tx('reception.tiles.sellHint')],
      ['pages/staff/members.html', 'message', tx('reception.tiles.members'), tx('reception.tiles.membersHint')],
      ['pages/staff/sessions.html', 'clock', tx('reception.tiles.pt'), tx('reception.tiles.ptHint')],
    ]),
    el(
      'div',
      { class: 'page__cols' },
      tableCard(
        tx('reception.inGym'),
        tx('reception.inGymCount', { n: inGym.length }),
        [
          { key: 'member', label: tx('cols.member'), render: (c) => el('b', {}, c.memberName || formatMemberCode(c.memberId)) },
          { key: 'in', label: tx('cols.checkIn'), render: (c) => formatTime(c.checkInTime) },
        ],
        inGym,
        tx('reception.inGymEmpty'),
      ),
      tableCard(
        tx('reception.ptToday'),
        tx('reception.ptTodayCount', { n: appointments.length }),
        [
          { key: 'time', label: tx('cols.time'), render: (a) => timeOf(a.timeSlot) },
          { key: 'member', label: tx('cols.member'), render: (a) => a.member?.fullName || '—' },
          { key: 'pt', label: tx('cols.pt'), render: (a) => a.trainer?.fullName || '—' },
        ],
        appointments,
        tx('reception.ptTodayEmpty'),
      ),
    ),
  ]);
}

/* ---------- PT ---------- */

async function loadPt() {
  const month = TODAY.slice(0, 7);
  return Promise.all([
    api.get('/pt-appointments', { query: { from: TODAY, to: toIsoDate(addDays(new Date(), 14)), sort: 'date', pageSize: 100 } }),
    api.get('/pt-commissions', { query: { month } }).catch(() => null),
  ]).then(([appointments, commission]) => ({ appointments, commission }));
}

function sessionItem(a) {
  const done = a.status === 'COMPLETED';
  return el(
    'article',
    { class: `session${done ? ' done' : ''}${a.status === 'CANCELLED' ? ' cancelled' : ''}` },
    el('time', {}, a.timeSlot?.startTime || '', el('small', {}, formatDate(a.date))),
    el('div', { class: 'lane' }),
    el(
      'div',
      {},
      el('div', { class: 'top' }, el('h3', {}, a.member?.fullName || '—'), statusBadge(a.status)),
      el('p', {}, [a.branch?.branchName, `BK-${a.appointmentId}`].filter(Boolean).join(' · ')),
      el('p', {}, tx('pt.slot', { time: timeOf(a.timeSlot) })),
      el('div', { class: 'actions' }, el('a', { class: 'btn btn--outline btn--sm', href: appUrl('pages/staff/sessions.html') }, tx('pt.open'))),
    ),
  );
}

function renderPt(user, data) {
  setHead({ eyebrow: tx('pt.eyebrow', { name: user.fullName }), title: tx('pt.title'), subtitle: tx('pt.subtitle') });
  const all = data.appointments || [];
  const today = all.filter((a) => a.date === TODAY);
  const upcoming = all.filter((a) => a.date > TODAY && a.status === 'BOOKED').slice(0, 5);
  const toConfirm = today.filter((a) => a.status === 'BOOKED' && ended(a));
  const monthLabel = new Date().getMonth() + 1;
  replaceChildren($('metrics'), [
    metric('calendar', tx('pt.today'), formatNumber(today.length), formatDate(TODAY)),
    metric('star', tx('pt.completed'), formatNumber(today.filter((a) => a.status === 'COMPLETED').length), t('status.COMPLETED')),
    metric('clock', tx('pt.toConfirm'), formatNumber(toConfirm.length), tx('pt.toConfirmHint')),
    metric('wallet', tx('pt.commission', { month: monthLabel }), formatCurrency(data.commission?.total ?? 0), tx('pt.commissionHint', { n: data.commission?.lines?.length ?? 0 })),
  ]);
  replaceChildren($('content'), [
    quickTiles(tx('shortcuts'), [
      ['pages/staff/sessions.html', 'dumbbell', tx('pt.tiles.sessions'), tx('pt.tiles.sessionsHint')],
      ['pages/staff/schedule.html', 'calendar', tx('pt.tiles.schedule'), tx('pt.tiles.scheduleHint')],
      ['pages/staff/earnings.html', 'wallet', tx('pt.tiles.earnings'), tx('pt.tiles.earningsHint')],
    ]),
    el(
      'div',
      { class: 'page__cols' },
      el(
        'section',
        { class: 'card' },
        el('header', { class: 'card__header' }, el('h2', { class: 'card__title' }, tx('pt.todayTitle'))),
        today.length ? el('div', { class: 'schedule' }, today.map(sessionItem)) : el('p', { class: 'empty-state' }, tx('pt.todayEmpty')),
      ),
      tableCard(
        tx('pt.upcoming'),
        tx('pt.upcomingSub', { n: upcoming.length }),
        [
          { key: 'date', label: tx('cols.date'), render: (a) => formatDate(a.date) },
          { key: 'time', label: tx('cols.time'), render: (a) => timeOf(a.timeSlot) },
          { key: 'member', label: tx('cols.member'), render: (a) => a.member?.fullName || '—' },
        ],
        upcoming,
        tx('pt.upcomingEmpty'),
      ),
    ),
  ]);
}

/* ---------- Instructor ---------- */

async function loadInstructor() {
  return { groupSessions: await api.get('/group-sessions', { query: { from: toIsoDate(addDays(new Date(), -7)), pageSize: 100 } }) };
}

function renderInstructor(user, data) {
  setHead({ eyebrow: tx('instructor.eyebrow', { name: user.fullName }), title: tx('instructor.title'), subtitle: tx('instructor.subtitle') });
  const sessions = data.groupSessions || [];
  const todays = sessions.filter((s) => s.sessionDate === TODAY);
  const ahead = sessions.filter((s) => s.sessionDate >= TODAY && s.status === 'SCHEDULED');
  const waiting = sessions.filter((s) => s.status === 'SCHEDULED' && (s.sessionDate < TODAY || (s.sessionDate === TODAY && s.timeSlot?.endTime <= NOW)));
  replaceChildren($('metrics'), [
    metric('calendar', tx('instructor.today'), formatNumber(todays.length), formatDate(TODAY)),
    metric('clock', tx('instructor.ahead'), formatNumber(ahead.length), tx('instructor.aheadHint')),
    metric('star', tx('instructor.completed'), formatNumber(sessions.filter((s) => s.status === 'COMPLETED').length), t('status.COMPLETED')),
    metric('alert', tx('instructor.waiting'), formatNumber(waiting.length), tx('instructor.waitingHint')),
  ]);
  replaceChildren($('actions'), el('a', { class: 'btn btn--primary', href: appUrl('pages/staff/group-sessions.html') }, tx('instructor.open')));
  replaceChildren($('content'), [
    tableCard(
      tx('instructor.listTitle'),
      tx('instructor.listSub'),
      [
        { key: 'date', label: tx('cols.date'), render: (s) => [formatDate(s.sessionDate), s.sessionDate === TODAY ? ' ' : '', s.sessionDate === TODAY ? badge(tx('instructor.todayTag'), 'info') : ''] },
        { key: 'time', label: tx('cols.time'), render: (s) => timeOf(s.timeSlot) },
        { key: 'class', label: tx('cols.class'), render: (s) => [el('b', {}, s.groupClass?.className || '—'), el('small', {}, s.category?.categoryName || '')] },
        { key: 'branch', label: tx('cols.branch'), render: (s) => s.branch?.branchName || '—' },
        { key: 'reg', label: tx('cols.registered'), render: (s) => `${s.registeredCount ?? 0} / ${s.capacity ?? 0}` },
        { key: 'status', label: tx('cols.status'), render: (s) => statusBadge(s.status) },
      ],
      sessions,
      tx('instructor.empty'),
    ),
  ]);
}

/* ---------- start ---------- */

const ROLE_VIEWS = {
  [ROLES.RECEPTIONIST]: { load: loadReception, render: renderReception, mock: MOCK },
  [ROLES.PT]: { load: loadPt, render: renderPt, mock: MOCK },
  [ROLES.INSTRUCTOR]: { load: loadInstructor, render: renderInstructor, mock: MOCK },
};

if (ctx) {
  const { user } = ctx;
  const view = ROLE_VIEWS[user.role] || ROLE_VIEWS[ROLES.RECEPTIONIST];
  (async () => {
    try {
      const data = ctx.session.mock ? view.mock : await view.load(user);
      view.render(user, data);
    } catch (err) {
      view.render(user, {});
      showError(err);
    }
  })();
}
