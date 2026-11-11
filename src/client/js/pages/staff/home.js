/** Staff portal landing ("Today") - layout template shared by all staff roles. */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { ROLES } from '../../config.js';
import { appUrl } from '../../core/paths.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { badge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { el } from '../../utils/dom.js';
import { formatDate, formatNumber } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'home' });

const MOCK = {
  inside: 47,
  checkins: 213,
  schedule: [
    { time: '06:00 – 14:00', title: 'Morning shift', place: 'Front desk', type: 'SHIFT' },
    { time: '09:00 – 10:00', title: 'PT · Nguyễn An', place: 'Zone B', type: 'PT_SESSION' },
    { time: '17:30 – 18:30', title: 'Yoga Flow (12/20)', place: 'Studio 2', type: 'YOGA' },
  ],
};

const TYPE_VARIANT = { SHIFT: 'neutral', PT_SESSION: 'info', YOGA: 'success' };
const col = (k) => t(`staff.home.cols.${k}`);

const columns = [
  { key: 'time', label: col('time'), render: (r) => el('span', { class: 'u-mono' }, r.time) },
  { key: 'title', label: col('what') },
  { key: 'place', label: col('where') },
  { key: 'type', label: col('type'), render: (r) => badge(t(`staff.home.types.${r.type}`), TYPE_VARIANT[r.type] || 'neutral') },
];

if (ctx) {
  const { user } = ctx;
  document.getElementById('greeting').textContent = t('staff.home.greeting', { name: user.fullName.split(' ').pop() });
  document.getElementById('today-label').textContent = t('staff.home.today', { date: formatDate(new Date()) });
  document.getElementById('kpi-branch').textContent = user.branchName || '';

  if (user.role === ROLES.RECEPTIONIST) {
    document.getElementById('quick-actions').append(
      el('a', { class: 'btn btn--primary', href: appUrl('pages/staff/checkin.html') }, icon('checkin'), t('staff.home.openCheckin')),
    );
  }

  const table = document.getElementById('schedule-table');
  renderTableLoading(table, columns, 3);

  (async () => {
    try {
      const data = ctx.session.mock ? MOCK : await api.get('/staff/me/today');
      document.getElementById('kpi-inside').textContent = formatNumber(data.inside);
      document.getElementById('kpi-checkins').textContent = formatNumber(data.checkins);
      renderTable(table, columns, data.schedule, { emptyText: t('staff.home.empty') });
    } catch (err) {
      showError(err);
      renderTable(table, columns, [], { emptyText: t('staff.home.loadError') });
    }
  })();
}
