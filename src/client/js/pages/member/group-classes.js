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
import { icon } from '../../components/icons.js';
import { appUrl } from '../../core/paths.js';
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
  // UC 2.42 AF1: a full session proposes the other sessions of the same class.
  if (s.freePlaces <= 0) return rowButton(t('group.member.otherSessions'), () => showOtherSessions(s));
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
    if (err?.code === 'MEMBER_SLOT_OVERLAP' && err.details?.[0]?.conflict) {
      showConflict(err.details[0].conflict); // UC 2.42 AF3
    } else {
      showError(err);
      if (err?.code === 'SESSION_FULL') showOtherSessions(s); // filled up in the meantime (AF1)
    }
  }
  await load();
}

// ---------- Dialogs: other sessions (UC 2.42 AF1), time conflict (UC 2.42 AF3) ----------

/** An information dialog with a close button and optional extra footer buttons. */
function infoDialog(title, body, ...footer) {
  const id = `group-info-${Date.now()}`;
  const dialog = el(
    'dialog',
    { class: 'modal', 'aria-labelledby': id },
    el(
      'form',
      { method: 'dialog', class: 'modal__panel' },
      el(
        'header',
        { class: 'modal__header' },
        el('h2', { class: 'modal__title', id }, title),
        el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'cancel', 'aria-label': t('common.close') }, icon('close')),
      ),
      el('div', { class: 'modal__body u-stack' }, body),
      el('footer', { class: 'modal__footer' }, ...footer, el('button', { class: 'btn btn--outline', value: 'cancel' }, t('common.close'))),
    ),
  );
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close('cancel'));
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** The other Scheduled sessions of the class that still have a free place, each with a Register button. */
async function showOtherSessions(s) {
  let others = [];
  try {
    const { data } = await groupClasses.listSessions({
      status: 'SCHEDULED',
      groupClassId: s.groupClass.groupClassId,
      from: toIsoDate(),
      pageSize: 100,
    });
    others = data.filter((o) => o.groupSessionId !== s.groupSessionId && o.freePlaces > 0 && !o.hasStarted);
  } catch (err) {
    showError(err);
    return;
  }
  let dialog;
  const columns = [
    { key: 'date', label: col('date'), render: cells.date },
    { key: 'time', label: col('time'), render: cells.time },
    { key: 'branch', label: col('branch'), render: cells.branch },
    { key: 'instructor', label: col('instructor'), render: cells.instructor },
    { key: 'free', label: col('free'), render: cells.free },
    {
      key: 'actions',
      label: '',
      align: 'actions',
      render: (o) =>
        o.myRegistrationStatus === 'REGISTERED'
          ? statusBadge('REGISTERED')
          : rowButton(t('group.member.register'), () => {
              dialog.close('cancel');
              register(o);
            }, 'primary'),
    },
  ];
  const table = el('table', { class: 'table' });
  renderTable(table, columns, others, { emptyText: t('group.member.otherEmpty') });
  dialog = infoDialog(
    t('group.member.otherTitle', { name: s.groupClass.className }),
    [el('p', {}, t('group.member.otherText', { date: dayLabel(s.sessionDate), time: `${s.timeSlot.startTime} – ${s.timeSlot.endTime}` })), el('div', { class: 'table-wrap' }, table)],
  );
}

/** The activity the member already has in the time slot, with a link to it. */
function showConflict(c) {
  const params = { date: dayLabel(c.date), time: `${c.timeSlot.startTime} – ${c.timeSlot.endTime}` };
  const isPt = c.type === 'PT_APPOINTMENT';
  const text = isPt ? t('group.member.conflictPt', { ...params, name: c.ptName }) : t('group.member.conflictGroup', { ...params, name: c.className });
  const link = isPt
    ? el('a', { class: 'btn btn--primary', href: appUrl('pages/member/bookings.html') }, t('group.member.viewBookings'))
    : el('button', { class: 'btn btn--primary', value: 'cancel', type: 'submit', onClick: () => setTab('mine') }, t('group.member.viewMine'));
  infoDialog(t('group.member.conflictTitle'), [el('p', {}, el('strong', {}, text)), el('p', { class: 'u-muted' }, t('group.member.conflictHint'))], link);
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
