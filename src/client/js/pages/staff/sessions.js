/**
 * pages/staff/sessions.html - PT sessions (UC 2.15).
 *   PT:           own sessions; cancel before the start (UC 2.12); confirm completion after the end with an
 *                 optional note, reading the plan and the notes of earlier sessions (UC 2.17, PT-07, PT-10);
 *                 the assessment session needs the training plan PDF first (UC 2.49, PLN-03).
 *   Receptionist: sessions of the branch; record who did not come after the start (UC 2.13, PT-06):
 *                 the member (NoShow, the session is lost) or the PT (cancelled, the session is returned).
 * API (Contract v1.2): GET /pt-appointments, POST .../cancel | complete | absence,
 *   GET | PUT /purchased-packages/{id}/training-plan.
 *   PT card "Giáo án của hội viên" (UC 2.49, PLN-01, PLN-04): the PT packages this PT has taught, with
 *   their plan; open it, or upload / replace it. GET /pt-appointments?status=COMPLETED, GET /purchased-packages/{id}.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { ptBooking } from '../../api/ptBooking.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { sessionItem, stars, cancelledNote, choiceDialog, completeDialog, planDialog, dayLabel } from '../../components/ptSession.js';
import { badge } from '../../components/badge.js';
import { renderTable } from '../../components/table.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatCurrency, toIsoDate, addDays } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'sessions' });
const $ = (id) => document.getElementById(id);
const list = $('list');
const isPt = () => ctx.user.role === ROLES.PT;

function setupHeader() {
  const k = isPt() ? 'Pt' : 'Rec';
  $('eyebrow').textContent = t(`staff.sessions.eyebrow${k}`);
  $('title').textContent = t(`staff.sessions.title${k}`);
  $('subtitle').textContent = t(`staff.sessions.subtitle${k}`);
  $('rules').textContent = t(`staff.sessions.rules${k}`);

  $('from').value = toIsoDate(addDays(new Date(), -1));
  replaceChildren($('days'), [1, 7, 30].map((n) => el('option', { value: n }, t(`staff.sessions.days.${n}`))));
  $('days').value = '7';
  replaceChildren(
    $('status'),
    el('option', { value: '' }, t('staff.sessions.all')),
    ['BOOKED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'].map((s) => el('option', { value: s }, t(`status.${s}`))),
  );
}

function item(a) {
  const when = { member: a.member.fullName, trainer: a.trainer.fullName, date: dayLabel(a.date), time: a.timeSlot.startTime };
  const lines = [
    isPt() ? a.branch.branchName : `${t('staff.sessions.withPt', { name: a.trainer.fullName })} · ${a.branch.branchName}`,
    t('staff.sessions.slot', { start: a.timeSlot.startTime, end: a.timeSlot.endTime }),
  ];
  const actions = [];
  const booked = a.status === 'BOOKED';

  if (isPt()) {
    if (booked && !a.hasStarted) {
      actions.push(el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => cancel(a, when) }, t('staff.sessions.cancel')));
    }
    if (booked && a.hasEnded) {
      actions.push(el('button', { class: 'btn btn--primary btn--sm', type: 'button', onClick: () => complete(a, when) }, t('staff.sessions.complete')));
    }
    if (booked && !a.hasEnded) lines.push(t('staff.sessions.notEnded', { time: a.timeSlot.endTime }));
    if (a.commissionAmount != null) lines.push(t('staff.sessions.commission', { amount: formatCurrency(a.commissionAmount) }));
  } else if (booked && a.hasStarted) {
    actions.push(el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => noShow(a, when) }, t('staff.sessions.noShow')));
  }
  if (a.note) lines.push(t('staff.sessions.noteLine', { note: a.note }));
  if (a.rating != null) lines.push(stars(a.rating));
  if (a.status === 'CANCELLED') lines.push(cancelledNote(a, 'staff.sessions.cancelledNote'));

  return sessionItem(a, { title: a.member.fullName, lines, actions });
}

let lastRequest = 0; // number of the last request of the list

async function load() {
  const request = ++lastRequest;
  const from = $('from').value || toIsoDate();
  const to = toIsoDate(addDays(new Date(`${from}T00:00:00`), Number($('days').value) - 1));
  list.setAttribute('aria-busy', 'true');
  try {
    const { data, meta } = await ptBooking.listAppointments({ from, to, status: $('status').value || undefined, sort: 'date', pageSize: 100 });
    if (request !== lastRequest) return; // the filter changed meanwhile: this answer is out of date
    $('list-title').textContent = t('staff.sessions.count', { n: meta?.totalItems ?? data.length });
    replaceChildren(list, data.length ? data.map(item) : el('li', { class: 'empty-state' }, el('p', {}, t('staff.sessions.empty'))));
  } catch (err) {
    if (request !== lastRequest) return;
    showError(err);
    replaceChildren(list, el('li', { class: 'empty-state' }, el('p', {}, t('staff.sessions.loadError'))));
  } finally {
    if (request === lastRequest) list.removeAttribute('aria-busy');
  }
}

async function act(run, doneKey) {
  try {
    await run();
    toast.success(t(doneKey));
  } catch (err) {
    showError(err);
  }
  await load();
  if (isPt()) {
    await loadPlans(); // completing an assessment session uploads a plan
  }
}

async function cancel(a, when) {
  if (!(await confirmDialog({ title: t('staff.sessions.cancelTitle'), message: t('staff.sessions.cancelText', when), danger: true }))) return;
  await act(() => ptBooking.cancel(a.appointmentId), 'staff.sessions.cancelled');
}

async function complete(a, when) {
  let plan;
  try {
    plan = await ptBooking.trainingPlan(a.purchasedPackageId);
  } catch (err) {
    showError(err);
    return;
  }
  const needsPlan = !plan.planUrl; // the assessment session: upload the plan first (PLN-03)
  const answer = await completeDialog({
    title: t('staff.sessions.completeTitle'),
    text: t('staff.sessions.completeText', when),
    plan,
    needsPlan,
    confirmText: t('staff.sessions.complete'),
    onOpenPlan: (url) => ptBooking.openTrainingPlan(url).catch(showError),
  });
  if (!answer) return;
  await act(async function () {
    if (needsPlan) {
      await ptBooking.uploadTrainingPlan(a.purchasedPackageId, answer.file);
      toast.success(t('staff.sessions.planUploaded'));
    }
    await ptBooking.complete(a.appointmentId, answer.note);
  }, 'staff.sessions.completed');
}

async function noShow(a, when) {
  const absentParty = await choiceDialog({
    title: t('staff.sessions.noShowTitle'),
    text: t('staff.sessions.noShowText', when),
    label: t('staff.sessions.absentParty'),
    options: ['MEMBER', 'PT'].map((v) => ({ value: v, label: t(`staff.sessions.absent.${v}`) })),
    confirmText: t('staff.sessions.noShow'),
  });
  if (!absentParty) return;
  await act(() => ptBooking.recordAbsence(a.appointmentId, absentParty), 'staff.sessions.noShowDone');
}

// ---------- "Giáo án của hội viên" (PT only, UC 2.49) ----------

// The PT packages this PT has taught: one row per package that has a completed session with this PT.
// shortcut: reads the last 100 completed sessions only, page through them if a PT ever has more packages.
async function taughtPackages() {
  const { data } = await ptBooking.listAppointments({ status: 'COMPLETED', pageSize: 100 });
  const packageIds = [];
  for (const appointment of data) {
    if (!packageIds.includes(appointment.purchasedPackageId)) {
      packageIds.push(appointment.purchasedPackageId);
    }
  }
  const packages = [];
  for (const packageId of packageIds) {
    packages.push(await ptBooking.purchasedPackage(packageId));
  }
  return packages;
}

// "Member name" and, under it, the package name.
function memberCell(pkg) {
  return el('div', {}, el('b', {}, pkg.member.fullName), el('div', { class: 'u-muted u-small' }, pkg.package.packageName));
}

// "Đã có" with an "Open" button, or the orange "Chưa có" tag.
function planCell(pkg) {
  if (!pkg.hasTrainingPlan) {
    return badge(t('staff.sessions.planMissing'), 'warning');
  }
  return el(
    'div',
    { class: 'u-row' },
    badge(t('staff.sessions.planReady'), 'info'),
    el('button', { class: 'btn btn--ghost btn--sm', type: 'button', onClick: () => openPlan(pkg) }, t('staff.sessions.planOpen')),
  );
}

// "Tải lên" when there is no plan yet, "Thay" to replace it.
function uploadCell(pkg) {
  let label = t('staff.sessions.planUpload');
  if (pkg.hasTrainingPlan) {
    label = t('staff.sessions.planReplace');
  }
  return el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => uploadPlan(pkg) }, label);
}

const PLAN_COLUMNS = [
  { key: 'member', label: t('staff.sessions.planMember'), render: memberCell },
  { key: 'plan', label: t('staff.sessions.plan'), render: planCell },
  { key: 'actions', label: '', render: uploadCell },
];

async function loadPlans() {
  try {
    renderTable($('plans'), PLAN_COLUMNS, await taughtPackages(), { emptyText: t('staff.sessions.plansEmpty') });
  } catch (err) {
    showError(err);
    renderTable($('plans'), PLAN_COLUMNS, [], { emptyText: t('staff.sessions.plansLoadError') });
  }
}

async function openPlan(pkg) {
  try {
    const plan = await ptBooking.trainingPlan(pkg.purchasedPackageId);
    await ptBooking.openTrainingPlan(plan.planUrl);
  } catch (err) {
    showError(err);
  }
}

async function uploadPlan(pkg) {
  let current = t('staff.sessions.planCurrentNone');
  let info = null;
  let onOpen = null;
  if (pkg.hasTrainingPlan) {
    current = t('staff.sessions.planCurrentReady');
    onOpen = () => openPlan(pkg);
    try {
      const plan = await ptBooking.trainingPlan(pkg.purchasedPackageId);
      info = await ptBooking.trainingPlanInfo(plan.planUrl);
    } catch (err) {
      showError(err); // the plan can still be replaced
    }
  }
  const file = await planDialog({
    title: t('staff.sessions.planDialogTitle'),
    text: pkg.member.fullName + ' · ' + pkg.package.packageName,
    current: current,
    info: info,
    onOpen: onOpen,
  });
  if (!file) {
    return;
  }
  try {
    await ptBooking.uploadTrainingPlan(pkg.purchasedPackageId, file);
    toast.success(t('staff.sessions.planUploaded'));
  } catch (err) {
    showError(err);
  }
  await loadPlans();
}

if (ctx) {
  setupHeader();
  $('filters').addEventListener('change', load);
  $('filters').addEventListener('submit', (e) => {
    e.preventDefault();
    load();
  });
  load();
  if (isPt()) {
    $('plans-card').hidden = false;
    loadPlans();
  }
}
