/**
 * pages/member/group-classes.html - "Lớp nhóm" of the member portal, as in the UI/UX Prototype:
 *   tab "Lịch lớp":    the Scheduled sessions from today (filters branch, category, instructor, date) with the free
 *                      places, and Register / Cancel registration (UC 2.42, 2.45; GRP-08 to GRP-10);
 *   tab "Lớp của tôi": the member's registrations with their status, cancel before the start (UC 2.43, GRP-11).
 * The package is the member's GroupClass package valid on the session date (there is no quota).
 * API (Contract v1.2, Table 25): GET /group-sessions, GET /group-class-categories,
 *   POST /group-sessions/{id}/registrations | cancel-registration, GET /members/me/purchased-packages.
 */
import { mountShell } from '../../layout/shell.js';
import { groupClasses } from '../../api/groupClasses.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { badge, statusBadge } from '../../components/badge.js';
import { cells, rowButton, rowActions } from '../../components/groupSession.js';
import { dayLabel } from '../../components/ptSession.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { toIsoDate } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'group-classes' });
const $ = (id) => document.getElementById(id);
const state = { tab: 'timetable', packages: [], instructors: new Map() };
const col = (key) => t(`group.common.cols.${key}`);

/** The member's GroupClass package valid on a date, the one that lasts longest (GRP-08). */
function packageFor(day) {
  return state.packages.filter((p) => day >= p.startDate && day <= p.endDate).sort((a, b) => b.endDate.localeCompare(a.endDate))[0] || null;
}

const when = (s) => ({ name: s.groupClass.className, date: dayLabel(s.sessionDate), time: s.timeSlot.startTime });

// ---------- Tab "Lịch lớp" ----------

function timetableAction(s) {
  if (s.hasStarted) return badge(t('group.member.started'), 'neutral');
  if (s.myRegistrationStatus === 'REGISTERED') {
    return rowActions(statusBadge('REGISTERED'), rowButton(t('group.member.cancel'), () => cancel(s), 'danger'));
  }
  if (s.freePlaces <= 0) return '—';
  return rowButton(t('group.member.register'), () => register(s), 'primary');
}

const timetableColumns = [
  { key: 'date', label: col('date'), render: cells.date },
  { key: 'time', label: col('time'), render: cells.time },
  { key: 'class', label: col('class'), render: cells.groupClass },
  { key: 'branch', label: col('branch'), render: cells.branch },
  { key: 'instructor', label: col('instructor'), render: cells.instructor },
  { key: 'free', label: col('free'), render: cells.free },
  { key: 'actions', label: '', align: 'actions', render: timetableAction },
];

function fillInstructors(sessions) {
  let added = false;
  for (const s of sessions) {
    if (!state.instructors.has(s.instructor.instructorId)) {
      state.instructors.set(s.instructor.instructorId, s.instructor.fullName);
      added = true;
    }
  }
  if (!added) return;
  const current = $('instructor').value;
  replaceChildren(
    $('instructor'),
    el('option', { value: '' }, t('group.common.all')),
    [...state.instructors].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => el('option', { value: id }, name)),
  );
  $('instructor').value = current;
}

async function loadTimetable() {
  const table = $('timetable');
  renderTableLoading(table, timetableColumns, 4);
  const day = $('date').value;
  try {
    const { data } = await groupClasses.listSessions({
      status: 'SCHEDULED',
      from: day || toIsoDate(),
      to: day || undefined,
      branchId: $('branch').value || undefined,
      groupClassCategoryId: $('category').value || undefined,
      instructorId: $('instructor').value || undefined,
      pageSize: 100,
    });
    fillInstructors(data);
    renderTable(table, timetableColumns, data, { emptyText: t('group.member.empty') });
  } catch (err) {
    showError(err);
    renderTable(table, timetableColumns, [], { emptyText: t('group.common.loadError') });
  }
}

// ---------- Tab "Lớp của tôi" ----------

const mineColumns = [
  { key: 'date', label: col('date'), render: cells.date },
  { key: 'time', label: col('time'), render: cells.time },
  { key: 'class', label: col('class'), render: cells.groupClass },
  { key: 'branch', label: col('branch'), render: cells.branch },
  { key: 'instructor', label: col('instructor'), render: cells.instructor },
  { key: 'registration', label: col('registration'), render: (s) => statusBadge(s.myRegistrationStatus) },
  { key: 'session', label: col('session'), render: cells.status },
  {
    key: 'actions',
    label: '',
    align: 'actions',
    render: (s) =>
      s.myRegistrationStatus === 'REGISTERED' && s.status === 'SCHEDULED' && !s.hasStarted
        ? rowButton(t('group.member.cancel'), () => cancel(s), 'danger')
        : '—',
  },
];

async function loadMine() {
  const table = $('mine');
  renderTableLoading(table, mineColumns, 3);
  try {
    const { data } = await groupClasses.listSessions({ mine: 'true', pageSize: 100 });
    const rows = data.slice().sort((a, b) => b.startsAt.localeCompare(a.startsAt)); // newest first, as in the prototype
    renderTable(table, mineColumns, rows, { emptyText: t('group.member.emptyMine') });
  } catch (err) {
    showError(err);
    renderTable(table, mineColumns, [], { emptyText: t('group.common.loadError') });
  }
}

// ---------- Actions ----------

function load() {
  return state.tab === 'mine' ? loadMine() : loadTimetable();
}

async function register(s) {
  const pkg = packageFor(s.sessionDate);
  if (!pkg) {
    toast.error(t('group.member.noPackageOn', { date: dayLabel(s.sessionDate) }), { title: t('group.member.noPackageTitle') });
    return;
  }
  const ok = await confirmDialog({
    title: t('group.member.registerTitle'),
    message: t('group.member.registerText', { ...when(s), package: pkg.package.packageName }),
    confirmText: t('group.member.register'),
  });
  if (!ok) return;
  try {
    await groupClasses.register(s.groupSessionId, pkg.purchasedPackageId);
    toast.success(t('group.member.registered', when(s)));
  } catch (err) {
    showError(err);
  }
  await load();
}

async function cancel(s) {
  const ok = await confirmDialog({
    title: t('group.member.cancelTitle'),
    message: t('group.member.cancelText', when(s)),
    confirmText: t('group.member.cancelConfirm'),
    cancelText: t('common.close'),
    danger: true,
  });
  if (!ok) return;
  try {
    await groupClasses.cancelRegistration(s.groupSessionId, s.myPurchasedPackageId);
    toast.success(t('group.member.cancelled'));
  } catch (err) {
    showError(err);
  }
  await load();
}

// ---------- Setup ----------

function renderTabs() {
  replaceChildren(
    $('tabs'),
    ['timetable', 'mine'].map((tab) =>
      el('button', { type: 'button', 'aria-pressed': String(state.tab === tab), onClick: () => setTab(tab) }, t(`group.member.tabs.${tab}`)),
    ),
  );
  $('timetable-card').hidden = state.tab !== 'timetable';
  $('mine-card').hidden = state.tab !== 'mine';
}

function setTab(tab) {
  state.tab = tab;
  renderTabs();
  load();
}

async function setup() {
  const [packages, branches, categories] = await Promise.all([
    groupClasses.myGroupPackages().catch((err) => (showError(err), [])),
    groupClasses.branches().catch(() => []),
    groupClasses.categories().catch(() => []),
  ]);
  state.packages = (packages || []).filter((p) => p.endDate >= toIsoDate());
  $('no-package').hidden = state.packages.length > 0;

  const all = el('option', { value: '' }, t('group.common.all'));
  replaceChildren($('branch'), all.cloneNode(true), (branches || []).map((b) => el('option', { value: b.branchId }, b.branchName)));
  replaceChildren($('category'), all.cloneNode(true), (categories || []).map((c) => el('option', { value: c.groupClassCategoryId }, c.categoryName)));
  replaceChildren($('instructor'), all.cloneNode(true));
  $('date').min = toIsoDate();

  renderTabs();
  $('filters').addEventListener('change', loadTimetable);
  $('filters').addEventListener('submit', (e) => {
    e.preventDefault();
    loadTimetable();
  });
  await load();
}

if (ctx) setup();
