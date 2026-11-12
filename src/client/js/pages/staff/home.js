/**
 * Staff portal landing ("Today") - shared by all staff roles. Endpoints from API Contract v1.1:
 *   GET /work-schedules?from=today&to=today            (every employee: own time slots, UC 2.17)
 *   GET /pt-appointments?status=BOOKED&from&to          (PT: own appointments, UC 2.16)
 *   GET /yoga-sessions?branchId&from&to                 (Yoga coach: sessions they teach, UC 2.18)
 *   GET /branches/{branchId}/occupancy                  (everyone: people inside now, UC 2.29)
 *   GET /check-ins?branchId&from&to&pageSize=1 (meta)   (Receptionist only: check-ins today)
 * Mock data (same shapes) is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { ROLES } from '../../config.js';
import { appUrl } from '../../core/paths.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { badge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { el } from '../../utils/dom.js';
import { formatDate, formatNumber, toIsoDate } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'home' });

const TODAY = toIsoDate();
const slot = (s) => ({ timeSlotId: s[0], startTime: s[1], endTime: s[2] });
const MOCK = {
  occupancy: { branchId: 5, currentCount: 47, capacity: 120, occupancyRate: 39, isFull: false },
  checkinsToday: 213,
  workSchedules: [{ scheduleId: 9001, branch: { branchId: 5, name: 'District 5' }, date: TODAY, timeSlot: slot([1, '06:00', '14:00']), status: 'SCHEDULED' }],
  ptAppointments: [{ appointmentId: 3101, date: TODAY, timeSlot: slot([4, '09:00', '10:00']), status: 'BOOKED', member: { fullName: 'Nguyễn An' }, branch: { name: 'District 5' } }],
  yogaSessions: [{ sessionId: 7101, date: TODAY, yogaClass: { name: 'Yoga Flow' }, timeSlot: slot([12, '17:30', '18:30']), coach: { employeeId: 301 }, capacity: 20, registeredCount: 12, status: 'SCHEDULED' }],
};

const TYPE_VARIANT = { WORK: 'neutral', PT_SESSION: 'info', YOGA: 'success' };
const col = (k) => t(`staff.home.cols.${k}`);
const columns = [
  { key: 'time', label: col('time'), render: (r) => el('span', { class: 'u-mono' }, r.time) },
  { key: 'title', label: col('what') },
  { key: 'place', label: col('where') },
  { key: 'type', label: col('type'), render: (r) => badge(t(`staff.home.types.${r.type}`), TYPE_VARIANT[r.type] || 'neutral') },
];
const timeOf = (s) => `${s?.startTime || ''} – ${s?.endTime || ''}`;

/** Turn the three API lists into one sorted table of today's items. */
function toRows({ workSchedules = [], ptAppointments = [], yogaSessions = [] }, user) {
  const rows = [
    ...workSchedules.map((w) => ({ start: w.timeSlot?.startTime, time: timeOf(w.timeSlot), title: t('staff.home.workSlot'), place: w.branch?.name || user.branchName || '', type: 'WORK' })),
    ...ptAppointments.map((a) => ({ start: a.timeSlot?.startTime, time: timeOf(a.timeSlot), title: t('staff.home.ptWith', { name: a.member?.fullName || '' }), place: a.branch?.name || '', type: 'PT_SESSION' })),
    ...yogaSessions.map((s) => ({ start: s.timeSlot?.startTime, time: timeOf(s.timeSlot), title: `${s.yogaClass?.name || ''} (${s.registeredCount}/${s.capacity})`, place: user.branchName || '', type: 'YOGA' })),
  ];
  return rows.sort((a, b) => String(a.start).localeCompare(String(b.start)));
}

async function loadReal(user) {
  const today = { from: TODAY, to: TODAY };
  const [workSchedules, ptAppointments, yogaSessions, occupancy, checkins] = await Promise.all([
    api.get('/work-schedules', { query: today }),
    user.role === ROLES.PT ? api.get('/pt-appointments', { query: { ...today, status: 'BOOKED' } }) : [],
    user.role === ROLES.YOGA_COACH
      ? api.get('/yoga-sessions', { query: { ...today, branchId: user.branchId, status: 'SCHEDULED' } })
        .then((list) => list.filter((s) => s.coach?.employeeId === user.personId))
      : [],
    user.branchId ? api.get(`/branches/${user.branchId}/occupancy`) : null,
    user.role === ROLES.RECEPTIONIST
      ? api.get('/check-ins', { query: { ...today, branchId: user.branchId, pageSize: 1 }, raw: true }).then((b) => b.meta?.totalItems)
      : null,
  ]);
  return { workSchedules, ptAppointments, yogaSessions, occupancy, checkinsToday: checkins };
}

if (ctx) {
  const { user } = ctx;
  document.getElementById('greeting').textContent = t('staff.home.greeting', { name: user.fullName.split(' ').pop() });
  document.getElementById('today-label').textContent = t('staff.home.today', { date: formatDate(new Date()) });
  document.getElementById('kpi-branch').textContent = user.branchName || '';

  // Only the Receptionist may read check-ins (API Contract Table 11), so only they see that tile.
  if (user.role !== ROLES.RECEPTIONIST) document.getElementById('kpi-checkins').closest('.stat').hidden = true;

  if (user.role === ROLES.RECEPTIONIST) {
    document.getElementById('quick-actions').append(
      el('a', { class: 'btn btn--primary', href: appUrl('pages/staff/checkin.html') }, icon('checkin'), t('staff.home.openCheckin')),
    );
  }

  const table = document.getElementById('schedule-table');
  renderTableLoading(table, columns, 3);

  (async () => {
    try {
      const data = ctx.session.mock
        ? {
          ...MOCK,
          ptAppointments: user.role === ROLES.PT ? MOCK.ptAppointments : [],
          yogaSessions: user.role === ROLES.YOGA_COACH ? MOCK.yogaSessions : [],
          checkinsToday: user.role === ROLES.RECEPTIONIST ? MOCK.checkinsToday : null,
        }
        : await loadReal(user);
      document.getElementById('kpi-inside').textContent = formatNumber(data.occupancy?.currentCount);
      document.getElementById('kpi-checkins').textContent = formatNumber(data.checkinsToday);
      renderTable(table, columns, toRows(data, user), { emptyText: t('staff.home.empty') });
    } catch (err) {
      showError(err);
      renderTable(table, columns, [], { emptyText: t('staff.home.loadError') });
    }
  })();
}
