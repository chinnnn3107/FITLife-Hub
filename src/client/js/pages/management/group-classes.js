/**
 * pages/management/group-classes.html - "Lớp nhóm" of the management portal, as in the UI/UX Prototype:
 *   Admin:          card "Thể loại & lớp nhóm" (UC 2.46, GRP-01, GRP-02): categories with their classes and number of
 *                   sessions, classes with their category; add, rename / edit, delete (not when used).
 *   BM and Admin:   card "Phiên lớp nhóm" (UC 2.10, 2.44; GRP-03 to GRP-07): create a session, give it to another
 *                   instructor or cancel it before the start (members are emailed), complete it after the end (BM).
 * API (Contract v1.2, Table 25): /group-class-categories, /group-classes, /group-sessions (+ reassign | cancel | complete).
 *
 * The instructor lists come from the timetable: the employee list (GET /employees, Staff module) is not merged yet.
 * When no instructor is known, the form asks for the employee ID.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { groupClasses } from '../../api/groupClasses.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { cells, rowButton, rowActions, formDialog } from '../../components/groupSession.js';
import { dayLabel } from '../../components/ptSession.js';
import { el } from '../../utils/dom.js';
import { toIsoDate, addDays } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'group-classes' });
const $ = (id) => document.getElementById(id);
const isAdmin = () => ctx.user.role === ROLES.ADMIN;
const col = (key) => t(`group.common.cols.${key}`);
const state = { categories: [], sessionCounts: new Map(), timeSlots: [], instructors: new Map() };

async function act(run, doneText, reload) {
  try {
    const result = await run();
    toast.success(typeof doneText === 'function' ? doneText(result) : doneText);
  } catch (err) {
    showError(err);
  }
  await reload();
}

// ---------- Card "Phiên lớp nhóm" ----------

const sessionColumns = [
  { key: 'date', label: col('date'), render: cells.date },
  { key: 'time', label: col('time'), render: cells.time },
  { key: 'class', label: col('class'), render: cells.groupClass },
  { key: 'branch', label: col('branch'), render: cells.branch },
  { key: 'instructor', label: col('instructor'), render: cells.instructor },
  { key: 'registered', label: col('registered'), render: cells.registered },
  { key: 'status', label: col('status'), render: cells.status },
  {
    key: 'actions',
    label: '',
    align: 'actions',
    render: (s) =>
      s.status !== 'SCHEDULED'
        ? '—'
        : rowActions(
            s.hasEnded && !isAdmin() ? rowButton(t('group.manage.complete'), () => complete(s), 'primary') : null,
            !s.hasStarted ? rowButton(t('group.manage.reassign'), () => reassign(s)) : null,
            !s.hasStarted ? rowButton(t('group.manage.cancel'), () => cancel(s), 'danger') : null,
          ),
  },
];

/** Remembers each instructor with the branch they were seen at, for the instructor selects. */
function rememberInstructors(sessions) {
  for (const s of sessions) {
    state.instructors.set(s.instructor.instructorId, { name: s.instructor.fullName, branch: s.branch?.branchName || '' });
  }
}

async function loadSessions() {
  const table = $('sessions');
  renderTableLoading(table, sessionColumns, 4);
  try {
    // The sessions of the last two weeks and every later one (the Branch Manager sees only their branch).
    const { data } = await groupClasses.listSessions({ from: toIsoDate(addDays(new Date(), -14)), pageSize: 100 });
    rememberInstructors(data);
    renderTable(table, sessionColumns, data, { emptyText: t('group.manage.emptySessions') });
  } catch (err) {
    showError(err);
    renderTable(table, sessionColumns, [], { emptyText: t('group.common.loadError') });
  }
}

/** The instructor field: a select of the known instructors, or the employee ID when none is known. */
function instructorField(exceptId) {
  const options = [...state.instructors]
    .filter(([id]) => id !== exceptId)
    .map(([id, i]) => ({ value: id, label: i.branch ? `${i.name} · ${i.branch}` : i.name }));
  if (!options.length) {
    return { name: 'instructorId', label: t('group.manage.fields.instructorId'), type: 'number', min: 1, required: true };
  }
  return { name: 'instructorId', label: t('group.manage.fields.instructor'), type: 'select', options, required: true };
}

async function createSession() {
  const classes = state.categories.flatMap((c) => c.classes.map((k) => ({ value: k.groupClassId, label: `${k.className} · ${c.categoryName}` })));
  if (!classes.length) {
    toast.error(t('group.manage.noClasses'));
    return;
  }
  const values = await formDialog({
    title: t('group.manage.newSessionTitle'),
    confirmText: t('group.manage.newSessionConfirm'),
    fields: [
      { name: 'groupClassId', label: t('group.manage.fields.class'), type: 'select', options: classes, required: true },
      { name: 'sessionDate', label: t('group.manage.fields.date'), type: 'date', value: toIsoDate(addDays(new Date(), 2)), min: toIsoDate(), required: true },
      { name: 'timeSlotId', label: t('group.manage.fields.slot'), type: 'select', options: state.timeSlots.map((s) => ({ value: s.timeSlotId, label: s.startTime })), required: true },
      instructorField(null),
      { name: 'capacity', label: t('group.manage.fields.capacity'), type: 'number', min: 1, value: 15, required: true },
    ],
  });
  if (!values) return;
  await act(
    () =>
      groupClasses.createSession({
        groupClassId: Number(values.groupClassId),
        sessionDate: values.sessionDate,
        timeSlotId: Number(values.timeSlotId),
        instructorId: Number(values.instructorId),
        capacity: Number(values.capacity),
      }),
    t('group.manage.created'),
    loadAll,
  );
}

async function reassign(s) {
  const values = await formDialog({
    title: t('group.manage.reassignTitle'),
    text: t('group.manage.reassignText', { name: s.groupClass.className, date: dayLabel(s.sessionDate), time: s.timeSlot.startTime, instructor: s.instructor.fullName }),
    confirmText: t('group.manage.save'),
    fields: [{ ...instructorField(s.instructor.instructorId), label: t('group.manage.fields.newInstructor'), hint: t('group.manage.keptRegistrations') }],
  });
  if (!values) return;
  await act(() => groupClasses.reassign(s.groupSessionId, Number(values.instructorId)), (r) => t('group.manage.reassigned', { name: r.instructor.fullName }), loadSessions);
}

async function cancel(s) {
  const ok = await confirmDialog({
    title: t('group.manage.cancelTitle'),
    message: t('group.manage.cancelText', { name: s.groupClass.className, date: dayLabel(s.sessionDate), time: s.timeSlot.startTime, n: s.registeredCount }),
    confirmText: t('group.manage.cancelConfirm'),
    cancelText: t('common.close'),
    danger: true,
  });
  if (!ok) return;
  await act(() => groupClasses.cancelSession(s.groupSessionId), t('group.manage.cancelled'), loadSessions);
}

async function complete(s) {
  const ok = await confirmDialog({
    title: t('group.manage.completeTitle'),
    message: t('group.manage.completeText', { name: s.groupClass.className, date: dayLabel(s.sessionDate), time: s.timeSlot.startTime }),
  });
  if (!ok) return;
  await act(() => groupClasses.completeSession(s.groupSessionId), t('group.manage.completed'), loadSessions);
}

// ---------- Card "Thể loại & lớp nhóm" (Admin) ----------

const countOf = (classId) => state.sessionCounts.get(classId) ?? '—';

const categoryColumns = [
  { key: 'category', label: col('category'), render: (c) => el('b', {}, c.categoryName) },
  { key: 'classes', label: col('classes'), render: (c) => c.classes.map((k) => k.className).join(', ') || '—' },
  { key: 'sessions', label: col('sessions'), align: 'num', render: (c) => c.classes.reduce((n, k) => n + (Number(countOf(k.groupClassId)) || 0), 0) },
  {
    key: 'actions',
    label: '',
    align: 'actions',
    render: (c) => rowActions(rowButton(t('group.manage.rename'), () => renameCategory(c)), rowButton(t('group.manage.delete'), () => deleteCategory(c), 'danger')),
  },
];

const classColumns = [
  { key: 'class', label: col('class'), render: (k) => el('b', {}, k.className) },
  { key: 'category', label: col('category'), render: (k) => k.category.categoryName },
  { key: 'sessions', label: col('sessionCount'), align: 'num', render: (k) => countOf(k.groupClassId) },
  {
    key: 'actions',
    label: '',
    align: 'actions',
    render: (k) => rowActions(rowButton(t('group.manage.edit'), () => editClass(k)), rowButton(t('group.manage.delete'), () => deleteClass(k), 'danger')),
  },
];

/** Number of sessions of each class (the meta of a one-row page), used by the delete rule (GRP-02). */
async function loadSessionCounts(classes) {
  const counts = await Promise.all(
    classes.map((k) =>
      groupClasses
        .listSessions({ groupClassId: k.groupClassId, pageSize: 1 })
        .then((r) => r.meta?.totalItems ?? r.data.length)
        .catch(() => null),
    ),
  );
  state.sessionCounts = new Map(classes.map((k, i) => [k.groupClassId, counts[i]]));
}

async function loadCatalogue() {
  try {
    state.categories = (await groupClasses.categories()) || [];
  } catch (err) {
    showError(err);
    state.categories = [];
  }
  if (!isAdmin()) return;
  const classes = state.categories.flatMap((c) =>
    c.classes.map((k) => ({ ...k, category: { groupClassCategoryId: c.groupClassCategoryId, categoryName: c.categoryName } })),
  );
  renderTableLoading($('categories'), categoryColumns, 3);
  renderTableLoading($('classes'), classColumns, 3);
  await loadSessionCounts(classes);
  renderTable($('categories'), categoryColumns, state.categories, { emptyText: t('group.manage.noCategories') });
  renderTable($('classes'), classColumns, classes, { emptyText: t('group.manage.noClasses') });
}

const categoryOptions = () => state.categories.map((c) => ({ value: c.groupClassCategoryId, label: c.categoryName }));

async function editCategory(c) {
  const v = await formDialog({
    title: t(c ? 'group.manage.renameCategory' : 'group.manage.addCategory'),
    confirmText: t('group.manage.save'),
    fields: [{ name: 'categoryName', label: t('group.manage.fields.categoryName'), value: c?.categoryName || '', required: true, maxlength: 50 }],
  });
  if (!v) return;
  await act(
    () => (c ? groupClasses.renameCategory(c.groupClassCategoryId, v.categoryName) : groupClasses.createCategory(v.categoryName)),
    t('group.manage.categorySaved'),
    loadCatalogue,
  );
}
const renameCategory = (c) => editCategory(c);

async function deleteCategory(c) {
  if (c.classes.length) {
    toast.error(t('group.manage.categoryInUse'), { title: t('group.manage.cannotDelete') });
    return;
  }
  if (!(await confirmDialog({ title: t('group.manage.deleteTitle'), message: t('group.manage.deleteCategoryText', { name: c.categoryName }), danger: true }))) return;
  await act(() => groupClasses.deleteCategory(c.groupClassCategoryId), t('group.manage.deleted'), loadCatalogue);
}

async function editClass(k) {
  if (!state.categories.length) {
    toast.error(t('group.manage.noCategories'));
    return;
  }
  const v = await formDialog({
    title: t(k ? 'group.manage.editClass' : 'group.manage.addClass'),
    confirmText: t('group.manage.save'),
    fields: [
      { name: 'className', label: t('group.manage.fields.className'), value: k?.className || '', required: true, maxlength: 100 },
      { name: 'groupClassCategoryId', label: t('group.manage.fields.category'), type: 'select', options: categoryOptions(), value: k?.category.groupClassCategoryId },
    ],
  });
  if (!v) return;
  const body = { className: v.className, groupClassCategoryId: Number(v.groupClassCategoryId) };
  await act(() => (k ? groupClasses.updateClass(k.groupClassId, body) : groupClasses.createClass(body)), t('group.manage.classSaved'), loadCatalogue);
}

async function deleteClass(k) {
  if (Number(countOf(k.groupClassId)) > 0) {
    toast.error(t('group.manage.classInUse'), { title: t('group.manage.cannotDelete') });
    return;
  }
  if (!(await confirmDialog({ title: t('group.manage.deleteTitle'), message: t('group.manage.deleteClassText', { name: k.className }), danger: true }))) return;
  await act(() => groupClasses.deleteClass(k.groupClassId), t('group.manage.deleted'), loadCatalogue);
}

// ---------- Setup ----------

function loadAll() {
  return Promise.all([loadSessions(), loadCatalogue()]);
}

async function setup() {
  if (isAdmin()) {
    $('catalogue-card').hidden = false;
    $('new-category').addEventListener('click', () => editCategory(null));
    $('new-class').addEventListener('click', () => editClass(null));
  }
  $('new-session').addEventListener('click', createSession);
  state.timeSlots = (await groupClasses.timeSlots().catch(() => [])) || [];
  // Every instructor of the timetable (any date), so the selects also list instructors without recent sessions.
  groupClasses
    .listSessions({ pageSize: 100 })
    .then((r) => rememberInstructors(r.data))
    .catch(() => {});
  await loadAll();
}

if (ctx) setup();
