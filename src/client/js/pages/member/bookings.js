/**
 * pages/member/bookings.html - the member's PT booking history (UC 2.14) with the PT's session notes, cancel before the start
 * time (UC 2.12, PT-06) and rate a completed session once (UC 2.18, PT-09).
 * API (Contract v1.2): GET /pt-appointments (own), POST /pt-appointments/{id}/cancel, POST .../rating.
 */
import { mountShell } from '../../layout/shell.js';
import { ptBooking } from '../../api/ptBooking.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { sessionItem, stars, cancelledNote, choiceDialog, dayLabel } from '../../components/ptSession.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'bookings' });
const FILTERS = ['', 'BOOKED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const state = { all: [], filter: '' };
const list = document.getElementById('list');

function renderChips() {
  const count = (s) => (s ? state.all.filter((a) => a.status === s).length : state.all.length);
  replaceChildren(
    document.getElementById('chips'),
    FILTERS.map((s) =>
      el(
        'button',
        { class: 'pt-chip', type: 'button', 'aria-pressed': String(state.filter === s), onClick: () => setFilter(s) },
        s ? t(`status.${s}`) : t('member.bookings.all'),
        el('span', { class: 'pt-chip__count' }, String(count(s))),
      ),
    ),
  );
}

function item(a) {
  const when = { date: dayLabel(a.date), time: a.timeSlot.startTime, trainer: a.trainer.fullName };
  const actions = [];
  const lines = [a.branch.branchName, t('member.bookings.slot', { start: a.timeSlot.startTime, end: a.timeSlot.endTime })];

  if (a.status === 'BOOKED' && !a.hasStarted) {
    actions.push(el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => cancel(a, when) }, t('member.bookings.cancel')));
  }
  if (a.status === 'BOOKED' && a.hasStarted) lines.push(t('member.bookings.startedNote'));
  if (a.status === 'COMPLETED' && a.rating == null) {
    actions.push(el('button', { class: 'btn btn--primary btn--sm', type: 'button', onClick: () => rate(a, when) }, t('member.bookings.rate')));
  }
  if (a.note) lines.push(t('member.bookings.note', { note: a.note }));
  if (a.status === 'NO_SHOW') lines.push(t('member.bookings.noShowNote'));
  if (a.rating != null) lines.push(el('span', {}, `${t('member.bookings.rating')}: `, stars(a.rating)));
  if (a.status === 'CANCELLED') lines.push(cancelledNote(a, 'member.bookings.cancelledNote'));

  return sessionItem(a, { title: t('member.bookings.coach', { name: a.trainer.fullName }), lines, actions });
}

function render() {
  renderChips();
  const rows = state.filter ? state.all.filter((a) => a.status === state.filter) : state.all;
  list.removeAttribute('aria-busy');
  if (!rows.length) {
    replaceChildren(list, el('li', { class: 'empty-state' }, el('p', {}, t('member.bookings.empty'))));
    return;
  }
  replaceChildren(list, rows.map(item));
}

function setFilter(s) {
  state.filter = s;
  render();
}

async function load() {
  list.setAttribute('aria-busy', 'true');
  try {
    // Newest first; the history of one member is short, so one page of 100 is enough here.
    const { data } = await ptBooking.listAppointments({ sort: '-date', pageSize: 100 });
    state.all = data || [];
    render();
  } catch (err) {
    showError(err);
    replaceChildren(list, el('li', { class: 'empty-state' }, el('p', {}, t('member.bookings.loadError'))));
  }
}

async function cancel(a, when) {
  const ok = await confirmDialog({
    title: t('member.bookings.cancelTitle'),
    message: t('member.bookings.cancelText', when),
    confirmText: t('member.bookings.cancelConfirm'),
    cancelText: t('member.bookings.keep'),
    danger: true,
  });
  if (!ok) return;
  try {
    await ptBooking.cancel(a.appointmentId);
    toast.success(t('member.bookings.cancelled'));
  } catch (err) {
    showError(err);
  }
  await load();
}

async function rate(a, when) {
  const value = await choiceDialog({
    title: t('member.bookings.rateTitle'),
    text: t('member.bookings.rateText', when),
    label: t('member.bookings.rating'),
    options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${'★'.repeat(n)} ${t('member.bookings.stars', { n })}` })),
    confirmText: t('member.bookings.sendRating'),
  });
  if (!value) return;
  try {
    await ptBooking.rate(a.appointmentId, Number(value));
    toast.success(t('member.bookings.rated'));
  } catch (err) {
    showError(err);
  }
  await load();
}

if (ctx) load();
