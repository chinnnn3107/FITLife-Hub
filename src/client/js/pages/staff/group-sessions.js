/**
 * pages/staff/group-sessions.html - group sessions in the staff portal, as in the UI/UX Prototype:
 *   Instructor   "Buổi dạy của tôi": four counters and the sessions they teach, with the registered members and
 *                "Xác nhận hoàn tất" after the time slot ends (UC 2.44, 2.45; GRP-07). Instructors have no work schedule.
 *   Receptionist "Lớp nhóm": the sessions of the branch this week, read only (UC 2.45).
 * API (Contract v1.2, Table 25): GET /group-sessions, GET /group-sessions/{id}, POST /group-sessions/{id}/complete.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { getCurrentUser } from '../../core/session.js';
import { groupClasses } from '../../api/groupClasses.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { badge } from '../../components/badge.js';
import { cells, rowButton, rowActions, registrationsDialog } from '../../components/groupSession.js';
import { dayLabel } from '../../components/ptSession.js';
import { el } from '../../utils/dom.js';
import { toIsoDate, addDays } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

// One page, two menu items: "Buổi dạy của tôi" (Instructor) and "Lớp nhóm" (Receptionist).
const ctx = mountShell({ portal: 'staff', active: getCurrentUser()?.role === ROLES.INSTRUCTOR ? 'teaching' : 'group-sessions' });
const $ = (id) => document.getElementById(id);
const isInstructor = () => ctx.user.role === ROLES.INSTRUCTOR;
const TODAY = toIsoDate();
const col = (key) => t(`group.common.cols.${key}`);

// ---------- Instructor: "Buổi dạy của tôi" ----------

const instructorColumns = [
  {
    key: 'date',
    label: col('date'),
    render: (s) => (s.sessionDate === TODAY ? el('span', {}, cells.date(s), el('span', { class: 'group-today' }, badge(t('group.staff.today'), 'info'))) : cells.date(s)),
  },
  { key: 'time', label: col('time'), render: cells.time },
  { key: 'class', label: col('class'), render: cells.groupClass },
  { key: 'branch', label: col('branch'), render: cells.branch },
  { key: 'registered', label: col('registered'), render: cells.registered },
  { key: 'status', label: col('status'), render: cells.status },
  {
    key: 'actions',
    label: '',
    align: 'actions',
    render: (s) =>
      rowActions(
        rowButton(t('group.staff.list'), () => showMembers(s)),
        s.status === 'SCHEDULED' && s.hasEnded ? rowButton(t('group.staff.complete'), () => complete(s), 'primary') : null,
      ),
  },
];

function fillStats(sessions) {
  $('stat-today').textContent = sessions.filter((s) => s.sessionDate === TODAY).length;
  $('stat-today-meta').textContent = dayLabel(TODAY);
  $('stat-upcoming').textContent = sessions.filter((s) => s.status === 'SCHEDULED' && s.sessionDate >= TODAY).length;
  $('stat-completed').textContent = sessions.filter((s) => s.status === 'COMPLETED').length;
  $('stat-waiting').textContent = sessions.filter((s) => s.status === 'SCHEDULED' && s.hasEnded).length;
}

async function loadInstructor() {
  const table = $('list');
  renderTableLoading(table, instructorColumns, 4);
  try {
    const { data } = await groupClasses.listSessions({ pageSize: 100 });
    fillStats(data);
    renderTable(table, instructorColumns, data, { emptyText: t('group.staff.emptyIns') });
  } catch (err) {
    showError(err);
    renderTable(table, instructorColumns, [], { emptyText: t('group.common.loadError') });
  }
}

async function showMembers(s) {
  try {
    registrationsDialog(await groupClasses.getSession(s.groupSessionId));
  } catch (err) {
    showError(err);
  }
}

async function complete(s) {
  const ok = await confirmDialog({
    title: t('group.staff.completeTitle'),
    message: t('group.staff.completeText', { name: s.groupClass.className, date: dayLabel(s.sessionDate), time: s.timeSlot.startTime }),
    confirmText: t('common.confirm'),
  });
  if (!ok) return;
  try {
    await groupClasses.completeSession(s.groupSessionId);
    toast.success(t('group.staff.completed'));
  } catch (err) {
    showError(err);
  }
  await loadInstructor();
}

// ---------- Receptionist: the week of the branch, read only ----------

const receptionColumns = [
  { key: 'date', label: col('date'), render: cells.date },
  { key: 'time', label: col('time'), render: cells.time },
  { key: 'class', label: col('class'), render: cells.groupClass },
  { key: 'instructor', label: col('instructor'), render: cells.instructor },
  { key: 'registered', label: col('registered'), render: cells.registered },
  { key: 'status', label: col('status'), render: cells.status },
];

async function loadReception() {
  const table = $('list');
  const to = toIsoDate(addDays(new Date(), 6));
  $('list-sub').textContent = `${dayLabel(TODAY)} – ${dayLabel(to)}`;
  renderTableLoading(table, receptionColumns, 4);
  try {
    const { data } = await groupClasses.listSessions({ from: TODAY, to, pageSize: 100 });
    renderTable(table, receptionColumns, data, { emptyText: t('group.staff.emptyRec') });
  } catch (err) {
    showError(err);
    renderTable(table, receptionColumns, [], { emptyText: t('group.common.loadError') });
  }
}

if (ctx) {
  if (isInstructor()) {
    $('eyebrow').textContent = t('group.staff.eyebrowIns', { name: ctx.user.fullName });
    $('title').textContent = t('group.staff.titleIns');
    $('subtitle').textContent = t('group.staff.subtitleIns');
    $('list-title').textContent = t('group.staff.listTitleIns');
    $('list-sub').textContent = t('group.staff.listSubIns');
    $('stats').hidden = false;
    loadInstructor();
  } else {
    $('eyebrow').textContent = t('group.staff.eyebrowRec', { branch: ctx.user.branchName || '' });
    $('title').textContent = t('group.staff.titleRec');
    $('subtitle').textContent = t('group.staff.subtitleRec');
    $('list-title').textContent = t('group.staff.listTitleRec');
    loadReception();
  }
}
