/**
 * pages/member/book-pt.html - book a PT session with any working PT (UC 2.11; PT-01 to PT-04, PLN-02),
 * or leave a booking request when no PT is free (UC 2.47; REQ-01 to REQ-06).
 * Layout and wording follow the "Đặt lịch PT" screen of the UI/UX Prototype:
 *   hero with the package box · card limits + branch + day · card time slots (+ booking request panel)
 *   · card free PTs · card my booking requests · booking summary on the right.
 *
 * The member chooses a branch, a day and a time slot, then one of the PTs who are free then.
 * The server checks every rule again when the member confirms; this page only shows its answers.
 * Two members may pick the same slot: the server accepts one and answers 409 PT_SLOT_TAKEN to the other,
 * so on that error the slots are read again.
 */
import { mountShell } from '../../layout/shell.js';
import { ptBooking } from '../../api/ptBooking.js';
import { toast } from '../../components/toast.js';
import { badge } from '../../components/badge.js';
import { renderTable } from '../../components/table.js';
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
  branches: [], // [{ branchId, branchName }]
  timeSlots: [], // every one-hour time slot of the day
  branchId: '', // '' = not chosen yet (the prototype asks for a branch first)
  date: null, // selected day
  day: null, // answer of available-slots for the day (every branch: the limits do not depend on the branch)
  dayLoading: false, // the answer of the selected day has not arrived yet
  timeSlotId: null, // selected time slot
  choice: null, // selected free slot of a PT { workScheduleId, trainer, branch, timeSlot }
  requests: [], // booking requests of the package
};

// ------------------------------------------------------------------ small helpers

// 'yyyy-MM-dd' -> local Date (no UTC shift).
function parseDay(iso) {
  const parts = iso.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

// Short weekday: T2..CN in Vietnamese, Mon..Sun in English (as in the prototype).
function weekday(iso) {
  const index = (parseDay(iso).getDay() + 6) % 7; // Monday = 0
  const names = getLang() === 'vi' ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return names[index];
}

const fullDate = (iso) => formatDate(parseDay(iso));
const dayLabel = (iso) => weekday(iso) + ' ' + fullDate(iso);
const slotText = (slot) => slot.startTime + ' – ' + slot.endTime;
const today = () => toIsoDate();
const laterOf = (a, b) => (a > b ? a : b);

// Monday of the week of a day (weeks run Monday to Sunday, like the limits of PT-02).
function weekStart(iso) {
  const d = parseDay(iso);
  return toIsoDate(addDays(d, -((d.getDay() + 6) % 7)));
}

// The first day the package can be booked: today, or its start day when that is later.
function firstDay() {
  return laterOf(today(), state.pkg.startDate);
}

const dayAllowed = (iso) => iso >= firstDay() && iso <= state.pkg.endDate;

function branchName(branchId) {
  const branch = state.branches.find((b) => String(b.branchId) === String(branchId));
  return branch ? branch.branchName : '';
}

// The slot has started when it is today and its start time has passed.
function hasStarted(timeSlot) {
  if (state.date !== today()) return state.date < today();
  const now = new Date();
  const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  return timeSlot.startTime <= hhmm;
}

// The free slots of the PTs of the chosen branch in one time slot.
function freeIn(timeSlotId) {
  if (!state.day || !state.branchId) return [];
  return state.day.slots.filter((slot) => slot.timeSlot.timeSlotId === timeSlotId && String(slot.branch.branchId) === String(state.branchId));
}

function selectedTimeSlot() {
  return state.timeSlots.find((slot) => slot.timeSlotId === state.timeSlotId) || null;
}

// A Pending request of the package for the selected day and this time slot.
function requestFor(timeSlotId) {
  return state.requests.find((r) => r.status === 'PENDING' && !r.isExpired && r.requestedDate === state.date && r.timeSlot.timeSlotId === timeSlotId);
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
  const several = state.packages.length > 1;
  const options = state.packages.map(function (p) {
    const label = several ? t('member.bookPt.packageOption', { name: p.package.packageName, end: fullDate(p.endDate) }) : p.package.packageName;
    return el('option', { value: p.purchasedPackageId }, label);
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

// "Tuần 16/11/2026 – 22/11/2026: 2/3 buổi hoặc yêu cầu · Ngày 19/11/2026: 0/1" and the plan badge.
function renderLimits() {
  const week = state.day ? state.day.weekCount : 0;
  const day = state.day ? state.day.dayCount : 0;
  const from = weekStart(state.date);
  replaceChildren(
    $('limits'),
    t('member.bookPt.limitWeek', { from: fullDate(from), to: fullDate(toIsoDate(addDays(parseDay(from), 6))) }),
    el('b', {}, `${week}/${WEEK_LIMIT}`),
    t('member.bookPt.limitWeekTail'),
    t('member.bookPt.limitDay', { date: fullDate(state.date) }),
    el('b', {}, `${day}/${DAY_LIMIT}`),
  );
  replaceChildren(
    $('plan-badge'),
    state.pkg.hasTrainingPlan ? badge(t('member.bookPt.planReady'), 'info') : badge(t('member.bookPt.planMissing'), 'warning'),
  );
}

// The 7 days (Monday to Sunday) of the week of the selected day, plus the "other date" picker.
function renderDays() {
  const start = weekStart(state.date);
  const buttons = [];
  for (let i = 0; i < 7; i++) {
    const iso = toIsoDate(addDays(parseDay(start), i));
    buttons.push(
      el(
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
        el('small', {}, weekday(iso)),
        el('b', {}, iso.slice(8) + '/' + iso.slice(5, 7)),
      ),
    );
  }
  replaceChildren($('days'), buttons);
  const input = $('date-input');
  input.min = firstDay();
  input.max = state.pkg.endDate;
  input.value = state.date;
}

// The time slots of the chosen branch: "N PT còn trống", "Không còn PT", "Đã yêu cầu", "Đã qua".
function renderSlots(loading) {
  const box = $('slots');
  const hasBranch = Boolean(state.branchId);
  $('legend').hidden = !hasBranch;
  $('slots-meta').textContent = hasBranch ? branchName(state.branchId) + ' · ' + fullDate(state.date) : t('member.bookPt.chooseBranchFirst');
  box.hidden = !hasBranch;
  box.setAttribute('aria-busy', String(Boolean(loading)));
  if (!hasBranch) {
    replaceChildren(box);
    $('request-panel').hidden = true;
    return;
  }
  if (loading) {
    replaceChildren(box, [1, 2, 3, 4].map(() => el('span', { class: 'table__skeleton', 'aria-hidden': 'true' })));
    $('request-panel').hidden = true;
    return;
  }

  const info = state.timeSlots.map((slot) => ({ slot, free: freeIn(slot.timeSlotId).length, past: hasStarted(slot), request: requestFor(slot.timeSlotId) }));
  const shown = info.filter((x) => x.free > 0 || !x.past);
  const tiles = shown.map(function (x) {
    const clickable = x.free > 0 && !x.past;
    const selected = clickable && x.slot.timeSlotId === state.timeSlotId;
    let note = t('member.bookPt.noFreePt');
    if (x.past) note = t('member.bookPt.past');
    else if (x.free > 0) note = t('member.bookPt.freePts', { n: x.free });
    else if (x.request) note = t('member.bookPt.requestedSlot');
    return el(
      'button',
      {
        class: 'pt-slot' + (clickable ? (selected ? ' is-selected' : '') : ' is-off'),
        type: 'button',
        disabled: !clickable,
        'aria-pressed': clickable ? String(selected) : null,
        onClick: clickable ? () => selectTimeSlot(x.slot.timeSlotId) : null,
      },
      slotText(x.slot),
      el('small', {}, note),
    );
  });
  replaceChildren(box, tiles.length ? tiles : el('p', { class: 'pt-sub' }, t('member.bookPt.noSlots')));

  // Booking request (UC 2.47): the coming slots without a free PT and without a request yet.
  const requestable = shown.filter((x) => x.free === 0 && !x.past && !x.request);
  $('request-panel').hidden = requestable.length === 0;
  replaceChildren(
    $('request-slots'),
    requestable.map((x) =>
      el('button', { class: 'btn btn--outline btn--sm', type: 'button', disabled: Boolean(limitReason()), onClick: (e) => sendRequest(x.slot, e.currentTarget) }, x.slot.startTime),
    ),
  );
}

// The PTs who are free in the selected time slot.
function renderTrainers() {
  const timeSlot = selectedTimeSlot();
  const free = timeSlot ? freeIn(timeSlot.timeSlotId) : [];
  $('trainers-card').hidden = !timeSlot;
  if (!timeSlot) return;
  $('trainers-meta').textContent = branchName(state.branchId) + ' · ' + slotText(timeSlot);
  const buttons = free.map(function (slot) {
    const selected = Boolean(state.choice && state.choice.workScheduleId === slot.workScheduleId);
    return el(
      'button',
      {
        class: 'btn btn--block pt-trainer ' + (selected ? 'btn--primary' : 'btn--outline'),
        type: 'button',
        'aria-pressed': String(selected),
        onClick: () => selectTrainer(slot),
      },
      el('span', {}, el('b', {}, slot.trainer.fullName)),
      el('small', {}, slot.branch.branchName || ''),
    );
  });
  replaceChildren($('trainers'), buttons.length ? buttons : el('p', { class: 'pt-sub' }, t('member.bookPt.noPtInSlot')));
}

function renderSummary() {
  const choice = state.choice;
  const timeSlot = selectedTimeSlot();
  function row(labelKey, value) {
    return el('div', { class: 'pt-summary__row' }, el('dt', {}, t(labelKey)), el('dd', {}, value));
  }
  const left = choice ? Math.max(0, state.pkg.remainingSessions - 1) : state.pkg.remainingSessions;
  replaceChildren(
    $('summary'),
    row('member.bookPt.branch', state.branchId ? branchName(state.branchId) : t('member.bookPt.pickBranch')),
    row('member.bookPt.date', dayLabel(state.date)),
    row('member.bookPt.time', timeSlot ? slotText(timeSlot) : t('member.bookPt.pick')),
    row('member.bookPt.pt', choice ? choice.trainer.fullName : t('member.bookPt.pickPt')),
    row('member.bookPt.after', t('member.bookPt.sessions', { n: left })),
  );

  // A red alert names the rule that blocks the booking.
  const reason = limitReason() || (choice ? planReason() : null);
  $('summary-alert').hidden = !reason;
  $('summary-alert-text').textContent = reason || '';
  $('confirm-btn').disabled = !state.branchId || !choice || Boolean(reason);
  $('summary-rule').textContent = t('member.bookPt.rule') + (state.pkg.hasTrainingPlan ? '' : ' ' + t('member.bookPt.assessmentNote'));
}

const requestColumns = [
  { key: 'date', label: t('member.bookPt.cols.date'), render: (r) => fullDate(r.requestedDate) },
  { key: 'slot', label: t('member.bookPt.cols.slot'), render: (r) => slotText(r.timeSlot) },
  { key: 'branch', label: t('member.bookPt.cols.branch'), render: (r) => (r.branch ? r.branch.branchName : t('member.bookPt.allBranches')) },
  {
    key: 'status',
    label: t('member.bookPt.cols.status'),
    render: (r) => {
      if (r.status === 'CLOSED') return badge(t('member.bookPt.closed'), 'neutral');
      if (r.isExpired) return badge(t('member.bookPt.expired'), 'warning');
      return badge(t('member.bookPt.pending'), 'info');
    },
  },
  {
    key: 'actions',
    label: '',
    align: 'actions',
    render: (r) =>
      r.status === 'PENDING' && !r.isExpired
        ? el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => closeRequest(r) }, t('member.bookPt.closeRequest'))
        : '—',
  },
];

function renderRequests() {
  renderTable($('requests'), requestColumns, state.requests, { emptyText: t('member.bookPt.noRequests') });
}

function renderAll() {
  renderLimits();
  renderSlots(state.dayLoading);
  renderTrainers();
  renderSummary();
}

// ------------------------------------------------------------------ loading

let dayRequest = 0; // number of the last available-slots request

async function loadDay() {
  const request = ++dayRequest;
  state.timeSlotId = null;
  state.choice = null;
  state.day = null; // never show the slots of the day chosen before
  state.dayLoading = true;
  renderSlots(true);
  renderTrainers();
  renderSummary();
  let day = null;
  try {
    // Every branch: the limits count the whole package; the slots are filtered by the chosen branch.
    day = await ptBooking.availableSlots(state.pkg.purchasedPackageId, { date: state.date });
  } catch (err) {
    if (request === dayRequest) showError(err);
  }
  // Another day or package was chosen meanwhile: this answer is out of date.
  if (request !== dayRequest) return;
  state.day = day;
  state.dayLoading = false;
  renderAll();
}

async function loadRequests() {
  try {
    const result = await ptBooking.listRequests({ purchasedPackageId: state.pkg.purchasedPackageId, pageSize: 100 });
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

async function selectPackage(id) {
  state.pkg = state.packages.find((p) => p.purchasedPackageId === Number(id));
  if (!renderPackage()) return;
  state.date = firstDay();
  renderDays();
  await loadRequests();
  await loadDay();
}

function selectDay(iso) {
  if (!iso || !dayAllowed(iso)) {
    renderDays();
    return;
  }
  state.date = iso;
  renderDays();
  loadDay();
}

function selectBranch(branchId) {
  state.branchId = branchId;
  state.timeSlotId = null;
  state.choice = null;
  renderAll();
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
      await loadRequests();
      await loadDay();
    }
  } catch (err) {
    showError(err);
    // The slot was taken or the schedule changed: show the current slots again.
    const refresh = ['PT_SLOT_TAKEN', 'SLOT_ALREADY_STARTED', 'WORK_SCHEDULE_NOT_SCHEDULED', 'TRAINER_NOT_WORKING', 'MEMBER_SLOT_OVERLAP'];
    if (refresh.includes(err.code)) await loadDay();
  } finally {
    setLoading(btn, false);
    renderSummary();
  }
}

// UC 2.47: a request for the chosen branch, day and time slot; an email comes when a PT becomes free.
async function sendRequest(timeSlot, btn) {
  setLoading(btn, true);
  try {
    await ptBooking.createRequest({
      purchasedPackageId: state.pkg.purchasedPackageId,
      requestedDate: state.date,
      timeSlotId: timeSlot.timeSlotId,
      branchId: Number(state.branchId),
    });
    toast.success(t('member.bookPt.requested', { date: dayLabel(state.date), time: timeSlot.startTime }));
  } catch (err) {
    showError(err);
  }
  await loadRequests();
  await loadDay(); // a request counts in the limits; a PT may also have become free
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
    state.branches = (await ptBooking.branches()) || [];
    replaceChildren(
      $('branch-select'),
      el('option', { value: '' }, t('member.bookPt.chooseBranch')),
      state.branches.map((branch) => el('option', { value: branch.branchId }, branch.branchName)),
    );

    if (await refreshPackages()) {
      await selectPackage(state.pkg.purchasedPackageId);
    }
  } catch (err) {
    showError(err);
    renderNoPackage('member.bookPt.loadError', 'member.bookPt.noPackageText');
  }
}

if (ctx) {
  $('package-select').addEventListener('change', (event) => selectPackage(event.target.value));
  $('branch-select').addEventListener('change', (event) => selectBranch(event.target.value));
  $('date-input').addEventListener('change', (event) => selectDay(event.target.value));
  $('confirm-btn').addEventListener('click', confirmBooking);
  init();
}
