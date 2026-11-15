/**
 * pages/staff/sessions.html - PT sessions (UC 2.15).
 *   PT:           own sessions; cancel before the start (UC 2.12), confirm completion after the end (UC 2.17, PT-07).
 *   Receptionist: sessions of the branch; record a no-show after the start (UC 2.13, PT-06).
 * API (Contract v1.2): GET /pt-appointments (scope from the token), POST .../cancel | complete | no-show.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { ptBooking } from '../../api/ptBooking.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { sessionItem, stars, cancelledNote, choiceDialog, dayLabel } from '../../components/ptSession.js';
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
    ['BOOKED', 'COMPLETED', 'CANCELLED'].map((s) => el('option', { value: s }, t(`status.${s}`))),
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
  if (a.rating != null) lines.push(stars(a.rating));
  if (a.status === 'CANCELLED') lines.push(cancelledNote(a, 'staff.sessions.cancelledNote'));

  return sessionItem(a, { title: a.member.fullName, lines, actions });
}

async function load() {
  const from = $('from').value || toIsoDate();
  const to = toIsoDate(addDays(new Date(`${from}T00:00:00`), Number($('days').value) - 1));
  list.setAttribute('aria-busy', 'true');
  try {
    const { data, meta } = await ptBooking.listAppointments({ from, to, status: $('status').value || undefined, sort: 'date', pageSize: 100 });
    $('list-title').textContent = t('staff.sessions.count', { n: meta?.totalItems ?? data.length });
    replaceChildren(list, data.length ? data.map(item) : el('li', { class: 'empty-state' }, el('p', {}, t('staff.sessions.empty'))));
  } catch (err) {
    showError(err);
    replaceChildren(list, el('li', { class: 'empty-state' }, el('p', {}, t('staff.sessions.loadError'))));
  } finally {
    list.removeAttribute('aria-busy');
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
}

async function cancel(a, when) {
  if (!(await confirmDialog({ title: t('staff.sessions.cancelTitle'), message: t('staff.sessions.cancelText', when), danger: true }))) return;
  await act(() => ptBooking.cancel(a.appointmentId), 'staff.sessions.cancelled');
}

async function complete(a, when) {
  if (!(await confirmDialog({ title: t('staff.sessions.completeTitle'), message: t('staff.sessions.completeText', when) }))) return;
  await act(() => ptBooking.complete(a.appointmentId), 'staff.sessions.completed');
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
  await act(() => ptBooking.noShow(a.appointmentId, absentParty), 'staff.sessions.noShowDone');
}

if (ctx) {
  setupHeader();
  $('filters').addEventListener('change', load);
  $('filters').addEventListener('submit', (e) => {
    e.preventDefault();
    load();
  });
  load();
}
