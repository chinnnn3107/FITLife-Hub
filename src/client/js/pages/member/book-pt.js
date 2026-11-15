/**
 * pages/member/book-pt.html - book a PT session with the assigned PT (UC 2.11; PT-02, PT-03, PT-04).
 * API (Contract v1.2): GET /members/me/purchased-packages?packageType=PT,
 *   GET /purchased-packages/{id}/available-slots?date, POST /pt-appointments.
 * Two members may pick the same slot: the server accepts one and answers 409 PT_SLOT_TAKEN to the
 * other, so on that error the free slots are read again.
 */
import { mountShell } from '../../layout/shell.js';
import { ptBooking } from '../../api/ptBooking.js';
import { toast } from '../../components/toast.js';
import { el, replaceChildren, initials } from '../../utils/dom.js';
import { formatDate, toIsoDate, addDays } from '../../utils/format.js';
import { setLoading } from '../../utils/form.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, getLang } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'book-pt' });

const $ = (id) => document.getElementById(id);
const state = { packages: [], pkg: null, windowStart: null, date: null, slots: [], slot: null };

/** 'yyyy-MM-dd' -> local Date (no UTC shift). */
const parseDay = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const weekday = (iso) => new Intl.DateTimeFormat(getLang() === 'vi' ? 'vi-VN' : 'en-GB', { weekday: 'short' }).format(parseDay(iso));
const dayMonth = (iso) => formatDate(parseDay(iso)).slice(0, 5);
const today = () => toIsoDate();
const maxDate = (a, b) => (a > b ? a : b);

function usable(pkg) {
  return ['VALID', 'NOT_STARTED', 'USED_UP'].includes(pkg.state) && pkg.trainer;
}

// ------------------------------------------------------------------ render

function renderNoPackage(titleKey, textKey) {
  $('booking').hidden = true;
  const box = $('no-package');
  box.hidden = false;
  replaceChildren(
    box,
    el('div', { class: 'card empty-state' }, el('strong', { class: 'empty-state__title' }, t(titleKey)), el('p', {}, t(textKey))),
  );
}

function renderPackageSelect() {
  const select = $('package-select');
  replaceChildren(
    select,
    state.packages.map((p) =>
      el('option', { value: p.purchasedPackageId }, t('member.bookPt.packageOption', { name: p.package.packageName, left: p.remainingSessions })),
    ),
  );
  select.value = String(state.pkg.purchasedPackageId);
  $('package-box').hidden = false;
}

function renderPackage() {
  const p = state.pkg;
  $('package-stats').textContent = t('member.bookPt.packageStats', { completed: p.completedSessions ?? 0, booked: p.bookedSessions ?? 0 });
  $('package-left').textContent = t('member.bookPt.sessionsLeft', { n: p.remainingSessions });
  $('trainer-avatar').textContent = initials(p.trainer.fullName);
  $('trainer-name').textContent = p.trainer.fullName;
  $('trainer-meta').textContent = t('member.bookPt.assignedPt', { branch: p.trainer.branchName || '—', date: formatDate(parseDay(p.endDate)) });

  if (p.remainingSessions <= 0) {
    renderNoPackage('member.bookPt.noSessionsTitle', 'member.bookPt.noSessionsText');
    return false;
  }
  $('no-package').hidden = true;
  $('booking').hidden = false;
  return true;
}

function dayAllowed(iso) {
  return iso >= today() && iso >= state.pkg.startDate && iso <= state.pkg.endDate;
}

function renderDays() {
  const days = Array.from({ length: 7 }, (_, i) => toIsoDate(addDays(parseDay(state.windowStart), i)));
  const first = maxDate(today(), state.pkg.startDate);
  const prev = el(
    'button',
    { class: 'btn btn--ghost btn--icon pt-days__nav', type: 'button', 'aria-label': t('member.bookPt.prevWeek'), disabled: state.windowStart <= first, onClick: () => moveWindow(-7) },
    '‹',
  );
  const next = el(
    'button',
    { class: 'btn btn--ghost btn--icon pt-days__nav', type: 'button', 'aria-label': t('member.bookPt.nextWeek'), disabled: days[6] >= state.pkg.endDate, onClick: () => moveWindow(7) },
    '›',
  );
  replaceChildren(
    $('days'),
    prev,
    days.map((iso) =>
      el(
        'button',
        {
          class: `pt-day${iso === state.date ? ' is-selected' : ''}`,
          type: 'button',
          disabled: !dayAllowed(iso),
          title: dayAllowed(iso) ? null : t('member.bookPt.outOfRange'),
          'aria-pressed': String(iso === state.date),
          'aria-label': `${weekday(iso)} ${formatDate(parseDay(iso))}`,
          onClick: () => selectDay(iso),
        },
        el('span', { class: 'pt-day__weekday' }, weekday(iso)),
        el('span', { class: 'pt-day__date' }, dayMonth(iso)),
      ),
    ),
    next,
  );
}

function renderSlots(loading = false) {
  $('slots-title').textContent = t('member.bookPt.freeSlots', { date: formatDate(parseDay(state.date)) });
  const box = $('slots');
  box.setAttribute('aria-busy', String(loading));
  if (loading) {
    replaceChildren(box, Array.from({ length: 4 }, () => el('span', { class: 'table__skeleton', 'aria-hidden': 'true' })));
    return;
  }

  const shifts = [...new Map(state.slots.map((s) => [s.shift.shiftName, s.shift])).values()];
  $('shift-note').hidden = shifts.length === 0;
  $('shift-note').textContent = t('member.bookPt.shifts', {
    shifts: shifts.map((s) => `${s.shiftName} ${s.startTime} - ${s.endTime}`).join(' · '),
  });

  if (!state.slots.length) {
    replaceChildren(box, el('div', { class: 'empty-state' }, el('p', {}, t('member.bookPt.noSlots'))));
    return;
  }
  replaceChildren(
    box,
    state.slots.map((s) => {
      const selected = state.slot && state.slot.workScheduleId === s.workScheduleId && state.slot.timeSlot.timeSlotId === s.timeSlot.timeSlotId;
      return el(
        'button',
        { class: `pt-slot${selected ? ' is-selected' : ''}`, type: 'button', 'aria-pressed': String(Boolean(selected)), onClick: () => selectSlot(s) },
        el('span', { class: 'pt-slot__time' }, `${s.timeSlot.startTime} - ${s.timeSlot.endTime}`),
        el('span', { class: 'pt-slot__meta' }, s.branch.branchName || ''),
      );
    }),
  );
}

function renderSummary() {
  const s = state.slot;
  const row = (labelKey, value) => el('div', { class: 'pt-summary__row' }, el('dt', {}, t(labelKey)), el('dd', {}, value));
  replaceChildren(
    $('summary'),
    row('member.bookPt.pt', state.pkg.trainer.fullName),
    row('member.bookPt.date', `${weekday(state.date)} ${formatDate(parseDay(state.date))}`),
    row('member.bookPt.time', s ? `${s.timeSlot.startTime} - ${s.timeSlot.endTime}` : t('member.bookPt.pick')),
    row('member.bookPt.branch', s ? s.branch.branchName : '—'),
    row('member.bookPt.after', s ? String(state.pkg.remainingSessions - 1) : '—'),
  );
  $('confirm-btn').disabled = !s;
}

// ------------------------------------------------------------------ actions

async function loadSlots() {
  state.slot = null;
  renderSlots(true);
  renderSummary();
  try {
    state.slots = await ptBooking.availableSlots(state.pkg.purchasedPackageId, state.date);
  } catch (err) {
    state.slots = [];
    showError(err);
  }
  renderSlots();
}

function selectDay(iso) {
  state.date = iso;
  renderDays();
  loadSlots();
}

function moveWindow(n) {
  const first = maxDate(today(), state.pkg.startDate);
  state.windowStart = maxDate(first, toIsoDate(addDays(parseDay(state.windowStart), n)));
  renderDays();
}

function selectSlot(slot) {
  state.slot = slot;
  renderSlots();
  renderSummary();
}

function selectPackage(id) {
  state.pkg = state.packages.find((p) => p.purchasedPackageId === Number(id));
  if (!renderPackage()) return;
  state.windowStart = maxDate(today(), state.pkg.startDate);
  state.date = state.windowStart;
  renderDays();
  loadSlots();
}

async function refreshPackages(keepId) {
  const all = (await ptBooking.myPtPackages()) || [];
  state.packages = all.filter(usable);
  if (!state.packages.length) {
    $('package-box').hidden = true;
    renderNoPackage('member.bookPt.noPackageTitle', 'member.bookPt.noPackageText');
    return false;
  }
  state.pkg = state.packages.find((p) => p.purchasedPackageId === keepId) || state.packages[0];
  renderPackageSelect();
  return true;
}

async function confirmBooking() {
  const btn = $('confirm-btn');
  const s = state.slot;
  setLoading(btn, true);
  try {
    const a = await ptBooking.book({
      purchasedPackageId: state.pkg.purchasedPackageId,
      workScheduleId: s.workScheduleId,
      timeSlotId: s.timeSlot.timeSlotId,
    });
    toast.success(t('member.bookPt.booked', { date: formatDate(parseDay(a.date)), time: a.timeSlot.startTime, trainer: a.trainer.fullName }));
    const date = state.date;
    if (await refreshPackages(state.pkg.purchasedPackageId) && renderPackage()) {
      state.date = date;
      renderDays();
      await loadSlots();
    }
  } catch (err) {
    showError(err);
    // Someone took the slot, or the schedule changed: show the current free slots again.
    if (['PT_SLOT_TAKEN', 'SLOT_ALREADY_STARTED', 'WORK_SCHEDULE_NOT_SCHEDULED', 'MEMBER_SLOT_OVERLAP'].includes(err.code)) await loadSlots();
  } finally {
    setLoading(btn, false);
    $('confirm-btn').disabled = !state.slot;
  }
}

if (ctx) {
  $('package-select').addEventListener('change', (e) => selectPackage(e.target.value));
  $('confirm-btn').addEventListener('click', confirmBooking);
  (async () => {
    try {
      if (await refreshPackages()) selectPackage(state.pkg.purchasedPackageId);
    } catch (err) {
      showError(err);
      renderNoPackage('member.bookPt.loadError', 'member.bookPt.noPackageText');
    }
  })();
}
