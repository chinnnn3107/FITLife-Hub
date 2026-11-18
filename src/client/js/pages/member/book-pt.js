/**
 * pages/member/book-pt.html - book a PT session with any working PT (UC 2.11; PT-01 to PT-04, PLN-02),
 * or leave a booking request when no PT is free (UC 2.47; REQ-01 to REQ-06). UI Design, Screen 3, Option A.
 *
 * The member chooses a package, a branch, a day and a time slot, then one of the PTs who are free then.
 * The server checks every rule again when the member confirms; this page only shows its answers.
 * Two members may pick the same slot: the server accepts one and answers 409 PT_SLOT_TAKEN to the other,
 * so on that error the slots are read again.
 */
import { mountShell } from '../../layout/shell.js';
import { ptBooking } from '../../api/ptBooking.js';
import { toast } from '../../components/toast.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, toIsoDate, addDays } from '../../utils/format.js';
import { setLoading } from '../../utils/form.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, getLang } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'book-pt' });

const WEEK_LIMIT = 3;
const DAY_LIMIT = 1;

function $(id) {
  return document.getElementById(id);
}

const state = {
  packages: [], // the member's usable PT packages
  pkg: null, // the selected package
  timeSlots: [], // every one-hour time slot of the day
  branchId: '', // '' = every branch
  windowStart: null, // first day of the day strip
  date: null, // selected day
  day: null, // answer of available-slots for the day
  timeSlotId: null, // selected time slot
  choice: null, // selected free slot of a PT { workScheduleId, trainer, branch, timeSlot }
  requests: [], // Pending booking requests of the package
};

// ------------------------------------------------------------------ small helpers

// 'yyyy-MM-dd' -> local Date (no UTC shift).
function parseDay(iso) {
  const parts = iso.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function weekday(iso) {
  const locale = getLang() === 'vi' ? 'vi-VN' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(parseDay(iso));
}

function dayLabel(iso) {
  return weekday(iso) + ' ' + formatDate(parseDay(iso));
}

function today() {
  return toIsoDate();
}

function laterOf(a, b) {
  return a > b ? a : b;
}

// The first day the package can be booked: today, or its start day when that is later.
function firstDay() {
  return laterOf(today(), state.pkg.startDate);
}

// "17:00" < "17:30"? The slot has started when it is today and its start time has passed.
function hasStarted(timeSlot) {
  if (state.date !== today()) return state.date < today();
  const now = new Date();
  const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  return timeSlot.startTime <= hhmm;
}

// The free slots of the PTs in one time slot.
function freeIn(timeSlotId) {
  if (!state.day) return [];
  return state.day.slots.filter((slot) => slot.timeSlot.timeSlotId === timeSlotId);
}

function selectedTimeSlot() {
  return state.timeSlots.find((slot) => slot.timeSlotId === state.timeSlotId) || null;
}

// Why the package cannot book on the selected day, or null (PT-02, REQ-03, PLN-02).
function limitReason() {
  if (!state.day) return null;
  if (state.day.isWeekLimitReached) return t('member.bookPt.weekLimit');
  if (state.day.isDayLimitReached) return t('member.bookPt.dayLimit');
  return null;
}

function planReason() {
  if (!state.pkg.hasTrainingPlan && state.pkg.bookedSessions >= 1) return t('member.bookPt.planRule');
  return null;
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
  const options = state.packages.map(function (p) {
    return el('option', { value: p.purchasedPackageId }, t('member.bookPt.packageOption', { name: p.package.packageName, left: p.remainingSessions }));
  });
  replaceChildren($('package-select'), options);
  $('package-select').value = String(state.pkg.purchasedPackageId);
  $('package-box').hidden = false;
}

// Returns false when the package has no session left.
function renderPackage() {
  const p = state.pkg;
  $('package-stats').textContent = t('member.bookPt.packageStats', { completed: p.completedSessions || 0, booked: p.bookedSessions || 0 });
  $('package-left').textContent = t('member.bookPt.sessionsLeft', { n: p.remainingSessions });
  if (p.remainingSessions <= 0) {
    renderNoPackage('member.bookPt.noSessionsTitle', 'member.bookPt.noSessionsText');
    return false;
  }
  $('no-package').hidden = true;
  $('booking').hidden = false;
  return true;
}

function renderLimits() {
  const week = state.day ? state.day.weekCount : 0;
  const day = state.day ? state.day.dayCount : 0;
  const planBadge = state.pkg.hasTrainingPlan
    ? el('span', { class: 'badge badge--success' }, t('member.bookPt.planReady'))
    : el('span', { class: 'badge badge--warning' }, t('member.bookPt.planMissing'));
  replaceChildren(
    $('limits'),
    el('p', {}, t('member.bookPt.weekCount', { n: week, max: WEEK_LIMIT })),
    el('p', {}, t('member.bookPt.dayCount', { n: day, max: DAY_LIMIT })),
    planBadge,
  );
}

function renderDays() {
  const days = [];
  for (let i = 0; i < 7; i++) {
    days.push(toIsoDate(addDays(parseDay(state.windowStart), i)));
  }
  const first = firstDay();

  function dayAllowed(iso) {
    return iso >= first && iso <= state.pkg.endDate;
  }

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
  const buttons = days.map(function (iso) {
    return el(
      'button',
      {
        class: 'pt-day' + (iso === state.date ? ' is-selected' : ''),
        type: 'button',
        disabled: !dayAllowed(iso),
        title: dayAllowed(iso) ? null : t('member.bookPt.outOfRange'),
        'aria-pressed': String(iso === state.date),
        'aria-label': dayLabel(iso),
        onClick: () => selectDay(iso),
      },
      el('span', { class: 'pt-day__weekday' }, weekday(iso)),
      el('span', { class: 'pt-day__date' }, formatDate(parseDay(iso)).slice(0, 5)),
    );
  });
  replaceChildren($('days'), prev, buttons, next);
}

// The time slots of the day: "N PTs free", "No PT free" (a request can be left) or "Started".
function renderSlots(loading) {
  $('slots-title').textContent = t('member.bookPt.slotsTitle', { date: dayLabel(state.date) });
  const box = $('slots');
  box.setAttribute('aria-busy', String(Boolean(loading)));
  if (loading) {
    replaceChildren(box, [1, 2, 3, 4].map(() => el('span', { class: 'table__skeleton', 'aria-hidden': 'true' })));
    return;
  }
  const buttons = state.timeSlots.map(function (slot) {
    const free = freeIn(slot.timeSlotId).length;
    const started = hasStarted(slot);
    let meta = t('member.bookPt.freePts', { n: free });
    if (started) meta = t('member.bookPt.past');
    else if (free === 0) meta = t('member.bookPt.noFreePt');
    const selected = slot.timeSlotId === state.timeSlotId;
    return el(
      'button',
      {
        class: 'pt-slot' + (selected ? ' is-selected' : '') + (free === 0 ? ' is-empty' : ''),
        type: 'button',
        disabled: started,
        'aria-pressed': String(selected),
        onClick: () => selectTimeSlot(slot.timeSlotId),
      },
      el('span', { class: 'pt-slot__time' }, slot.startTime + ' - ' + slot.endTime),
      el('span', { class: 'pt-slot__meta' }, meta),
    );
  });
  replaceChildren(box, buttons);
}

// The PTs who are free in the selected time slot.
function renderTrainers() {
  const free = state.timeSlotId ? freeIn(state.timeSlotId) : [];
  $('trainers-card').hidden = free.length === 0;
  const buttons = free.map(function (slot) {
    const selected = state.choice && state.choice.workScheduleId === slot.workScheduleId;
    return el(
      'button',
      { class: 'pt-slot' + (selected ? ' is-selected' : ''), type: 'button', 'aria-pressed': String(Boolean(selected)), onClick: () => selectTrainer(slot) },
      el('span', { class: 'pt-slot__time' }, slot.trainer.fullName),
      el('span', { class: 'pt-slot__meta' }, slot.branch.branchName || ''),
    );
  });
  replaceChildren($('trainers'), buttons);
}

function renderSummary() {
  const choice = state.choice;
  const timeSlot = selectedTimeSlot();
  function row(labelKey, value) {
    return el('div', { class: 'pt-summary__row' }, el('dt', {}, t(labelKey)), el('dd', {}, value));
  }
  let time = t('member.bookPt.pick');
  if (timeSlot) time = timeSlot.startTime + ' - ' + timeSlot.endTime;
  replaceChildren(
    $('summary'),
    row('member.bookPt.date', dayLabel(state.date)),
    row('member.bookPt.time', time),
    row('member.bookPt.pt', choice ? choice.trainer.fullName : t('member.bookPt.pickPt')),
    row('member.bookPt.branch', choice ? choice.branch.branchName : '—'),
    row('member.bookPt.after', choice ? String(state.pkg.remainingSessions - 1) : '—'),
  );

  // A red alert names the rule that blocks the booking (UI Design, Figure 17).
  const reason = limitReason() || (choice ? planReason() : null);
  $('summary-alert').hidden = !reason;
  $('summary-alert-text').textContent = reason || '';
  $('confirm-btn').disabled = !choice || Boolean(reason);

  // No PT free in the selected slot: offer a booking request instead (UI Design, Figure 18).
  const noPtFree = timeSlot && freeIn(timeSlot.timeSlotId).length === 0 && !hasStarted(timeSlot);
  $('request-btn').hidden = !noPtFree;
  $('request-btn').disabled = Boolean(limitReason());
  $('summary-rule').textContent = noPtFree ? t('member.bookPt.requestHint') : t('member.bookPt.rule');
}

function renderRequests() {
  if (state.requests.length === 0) {
    replaceChildren($('requests'), el('li', { class: 'empty-state' }, el('p', {}, t('member.bookPt.noRequests'))));
    return;
  }
  const items = state.requests.map(function (request) {
    const where = request.branch ? request.branch.branchName : t('member.bookPt.allBranches');
    const text = dayLabel(request.requestedDate) + ' · ' + request.timeSlot.startTime + ' - ' + request.timeSlot.endTime + ' · ' + where;
    const close = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', onClick: () => closeRequest(request) }, t('member.bookPt.closeRequest'));
    return el(
      'li',
      { class: 'pt-item' },
      el('div', { class: 'pt-item__body' }, el('span', { class: 'pt-item__title' }, text), request.isExpired ? el('span', { class: 'badge badge--neutral' }, t('member.bookPt.expired')) : null),
      el('div', { class: 'pt-item__actions' }, close),
    );
  });
  replaceChildren($('requests'), items);
}

function renderAll() {
  renderLimits();
  renderSlots(false);
  renderTrainers();
  renderSummary();
}

// ------------------------------------------------------------------ loading

async function loadDay() {
  state.timeSlotId = null;
  state.choice = null;
  renderSlots(true);
  try {
    const query = { date: state.date };
    if (state.branchId) query.branchId = state.branchId;
    state.day = await ptBooking.availableSlots(state.pkg.purchasedPackageId, query);
  } catch (err) {
    state.day = null;
    showError(err);
  }
  renderAll();
}

async function loadRequests() {
  try {
    const result = await ptBooking.listRequests({ purchasedPackageId: state.pkg.purchasedPackageId, status: 'PENDING', pageSize: 100 });
    state.requests = result.data;
  } catch (err) {
    state.requests = [];
    showError(err);
  }
  renderRequests();
}

// Reads the packages again (remaining sessions changed). Returns false when none can be used.
async function refreshPackages(keepId) {
  const all = (await ptBooking.myPtPackages()) || [];
  state.packages = all.filter((p) => p.state === 'VALID' || p.state === 'USED_UP');
  if (state.packages.length === 0) {
    $('package-box').hidden = true;
    renderNoPackage('member.bookPt.noPackageTitle', 'member.bookPt.noPackageText');
    return false;
  }
  state.pkg = state.packages.find((p) => p.purchasedPackageId === keepId) || state.packages[0];
  renderPackageSelect();
  return true;
}

// ------------------------------------------------------------------ actions

function selectPackage(id) {
  state.pkg = state.packages.find((p) => p.purchasedPackageId === Number(id));
  if (!renderPackage()) return;
  state.windowStart = firstDay();
  state.date = state.windowStart;
  renderDays();
  loadDay();
  loadRequests();
}

function selectDay(iso) {
  state.date = iso;
  renderDays();
  loadDay();
}

function moveWindow(days) {
  state.windowStart = laterOf(firstDay(), toIsoDate(addDays(parseDay(state.windowStart), days)));
  renderDays();
}

function selectTimeSlot(timeSlotId) {
  state.timeSlotId = timeSlotId;
  const free = freeIn(timeSlotId);
  state.choice = free.length === 1 ? free[0] : null; // one PT free: chosen at once
  renderAll();
}

function selectTrainer(slot) {
  state.choice = slot;
  renderTrainers();
  renderSummary();
}

async function confirmBooking() {
  const btn = $('confirm-btn');
  const choice = state.choice;
  setLoading(btn, true);
  try {
    const appointment = await ptBooking.book({
      purchasedPackageId: state.pkg.purchasedPackageId,
      workScheduleId: choice.workScheduleId,
      timeSlotId: choice.timeSlot.timeSlotId,
    });
    toast.success(t('member.bookPt.booked', { date: dayLabel(appointment.date), time: appointment.timeSlot.startTime, trainer: appointment.trainer.fullName }));
    const date = state.date;
    if ((await refreshPackages(state.pkg.purchasedPackageId)) && renderPackage()) {
      state.date = date;
      renderDays();
      await loadDay();
      await loadRequests();
    }
  } catch (err) {
    showError(err);
    // The slot was taken or the schedule changed: show the current slots again (UI Design, Figure 16).
    const refresh = ['PT_SLOT_TAKEN', 'SLOT_ALREADY_STARTED', 'WORK_SCHEDULE_NOT_SCHEDULED', 'TRAINER_NOT_WORKING', 'MEMBER_SLOT_OVERLAP'];
    if (refresh.includes(err.code)) await loadDay();
  } finally {
    setLoading(btn, false);
    renderSummary();
  }
}

async function sendRequest() {
  const btn = $('request-btn');
  const timeSlot = selectedTimeSlot();
  setLoading(btn, true);
  try {
    const body = { purchasedPackageId: state.pkg.purchasedPackageId, requestedDate: state.date, timeSlotId: timeSlot.timeSlotId };
    if (state.branchId) body.branchId = Number(state.branchId);
    await ptBooking.createRequest(body);
    toast.success(t('member.bookPt.requested', { date: dayLabel(state.date), time: timeSlot.startTime }));
    await loadDay();
    await loadRequests();
  } catch (err) {
    showError(err);
    if (err.code === 'PT_SLOT_AVAILABLE') await loadDay(); // a PT became free: book instead
  } finally {
    setLoading(btn, false);
    renderSummary();
  }
}

async function closeRequest(request) {
  try {
    await ptBooking.closeRequest(request.requestId);
    toast.success(t('member.bookPt.requestClosed'));
  } catch (err) {
    showError(err);
  }
  await loadRequests();
  await loadDay();
}

// ------------------------------------------------------------------ start

async function init() {
  try {
    state.timeSlots = await ptBooking.timeSlots();
    const branches = await ptBooking.branches();
    const options = [el('option', { value: '' }, t('member.bookPt.allBranches'))];
    for (const branch of branches) {
      options.push(el('option', { value: branch.branchId }, branch.branchName));
    }
    replaceChildren($('branch-select'), options);

    if (await refreshPackages()) {
      selectPackage(state.pkg.purchasedPackageId);
    }
  } catch (err) {
    showError(err);
    renderNoPackage('member.bookPt.loadError', 'member.bookPt.noPackageText');
  }
}

if (ctx) {
  $('package-select').addEventListener('change', (event) => selectPackage(event.target.value));
  $('branch-select').addEventListener('change', function (event) {
    state.branchId = event.target.value;
    loadDay();
  });
  $('confirm-btn').addEventListener('click', confirmBooking);
  $('request-btn').addEventListener('click', sendRequest);
  init();
}
