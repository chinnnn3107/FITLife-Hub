/**
 * Staff portal landing ("Today") - shared by all staff roles. Endpoints from API Contract v1.1:
 *   GET /work-schedules?from=today&to=today            (every employee except the Instructor: own time slots, UC 2.17)
 *   GET /pt-appointments?status=BOOKED&from&to          (PT: own appointments, UC 2.16)
 *   GET /group-sessions?from&to&status=SCHEDULED       (Instructor: own group sessions, UC 2.45)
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
  workSchedules: [{ workScheduleId: 9001, branch: { branchId: 5, branchName: 'District 5' }, workDate: TODAY, shift: { shiftId: 1, shiftName: 'Morning', startTime: '06:00', endTime: '12:00' }, status: 'SCHEDULED' }],
  ptAppointments: [{ appointmentId: 3101, date: TODAY, timeSlot: slot([4, '09:00', '10:00']), status: 'BOOKED', member: { fullName: 'Nguyễn An' }, branch: { branchId: 5, branchName: 'District 5' } }],
  groupSessions: [{ groupSessionId: 7101, sessionDate: TODAY, groupClass: { className: 'Evening Vinyasa Flow' }, timeSlot: slot([13, '18:00', '19:00']), branch: { branchName: 'District 1' }, capacity: 20, registeredCount: 12, status: 'SCHEDULED' }],
};

const TYPE_VARIANT = { WORK: 'neutral', PT_SESSION: 'info', GROUP: 'success' };
const col = (k) => t(`staff.home.cols.${k}`);
const columns = [
  { key: 'time', label: col('time'), render: (r) => el('span', { class: 'u-mono' }, r.time) },
  { key: 'title', label: col('what') },
  { key: 'place', label: col('where') },
  { key: 'type', label: col('type'), render: (r) => badge(t(`staff.home.types.${r.type}`), TYPE_VARIANT[r.type] || 'neutral') },
];
const timeOf = (s) => `${s?.startTime || ''} – ${s?.endTime || ''}`;

/** Turn the three API lists into one sorted table of today's items. */
function toRows({ workSchedules = [], ptAppointments = [], groupSessions = [] }, user) {
  const rows = [
    ...workSchedules.map((w) => ({ start: w.shift?.startTime, time: timeOf(w.shift), title: t('staff.home.workSlot'), place: w.branch?.branchName || user.branchName || '', type: 'WORK' })),
    ...ptAppointments.map((a) => ({ start: a.timeSlot?.startTime, time: timeOf(a.timeSlot), title: t('staff.home.ptWith', { name: a.member?.fullName || '' }), place: a.branch?.branchName || '', type: 'PT_SESSION' })),
    ...groupSessions.map((s) => ({ start: s.timeSlot?.startTime, time: timeOf(s.timeSlot), title: `${s.groupClass?.className || ''} (${s.registeredCount}/${s.capacity})`, place: s.branch?.branchName || user.branchName || '', type: 'GROUP' })),
  ];
  return rows.sort((a, b) => String(a.start).localeCompare(String(b.start)));
}

async function loadReal(user) {
  const today = { from: TODAY, to: TODAY };
  const isInstructor = user.role === ROLES.INSTRUCTOR;
  const [workSchedules, ptAppointments, groupSessions, occupancy, checkins] = await Promise.all([
    isInstructor ? [] : api.get('/work-schedules', { query: today }), // Instructors have no work schedules (GRP-03)
    user.role === ROLES.PT ? api.get('/pt-appointments', { query: { ...today, status: 'BOOKED' } }) : [],
    isInstructor ? api.get('/group-sessions', { query: { ...today, status: 'SCHEDULED', pageSize: 100 } }) : [],
    user.branchId ? api.get(`/branches/${user.branchId}/occupancy`) : null,
    user.role === ROLES.RECEPTIONIST
      ? api.get('/check-ins', { query: { ...today, branchId: user.branchId, pageSize: 1 }, raw: true }).then((b) => b.meta?.totalItems)
      : null,
  ]);
  return { workSchedules, ptAppointments, groupSessions, occupancy, checkinsToday: checkins };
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
          groupSessions: user.role === ROLES.INSTRUCTOR ? MOCK.groupSessions : [],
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
