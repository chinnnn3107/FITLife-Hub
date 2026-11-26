/**
 * pages/staff/schedule.html - "Lịch làm việc" of the Receptionist and the PT (UI/UX Prototype: weekScheduleView, UC 2.16).
 *   Day / week view of the employee's own work shifts, four numbers of the week, and a weekly summary.
 *   For a PT the day view also lists the PT sessions of that day. Instructors have no work schedules.
 * API (Contract v1.2): GET /work-schedules (Table 18, own schedules), GET /pt-appointments (Table 17, own sessions).
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES, PORTALS } from '../../config.js';
import { goTo } from '../../core/paths.js';
import { api } from '../../api/apiClient.js';
import { badge, statusBadge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, toIsoDate, addDays } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, getLang } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'schedule' });

// "Thứ Hai" / "Monday" in the page language.
function weekdayName(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'vi-VN', { weekday: 'long' });
}

let view = 'week'; // 'week' or 'day'
let shownDate = new Date(); // a day of the shown week, or the shown day
let schedules = []; // own work schedules of the shown week
let sessions = []; // own PT sessions of the shown week (PT only), not cancelled

function text(key, params) {
  return t('people.mySchedule.' + key, params);
}

function isTrainer() {
  return ctx.user.role === ROLES.PT;
}

// The 7 days (yyyy-MM-dd) of the week of shownDate, Monday first.
function weekDays() {
  const daysSinceMonday = (shownDate.getDay() + 6) % 7; // getDay(): 0 = Sunday
  const monday = addDays(shownDate, -daysSinceMonday);
  const days = [];
  for (let i = 0; i < 7; i = i + 1) {
    days.push(toIsoDate(addDays(monday, i)));
  }
  return days;
}

// Hours of a shift: "06:00" to "12:00" = 6.
function hoursOf(shift) {
  return Number(shift.endTime.slice(0, 2)) - Number(shift.startTime.slice(0, 2));
}

function schedulesOn(day) {
  const list = [];
  for (const schedule of schedules) {
    if (schedule.workDate === day) {
      list.push(schedule);
    }
  }
  return list;
}

// ---------- Day cells ----------

// One shift: yellow before noon, blue after, struck through when cancelled.
function shiftCard(schedule) {
  let cls = 'sch-shift afternoon';
  if (schedule.shift.startTime < '12:00') {
    cls = 'sch-shift morning';
  }
  let tag = badge(text('scheduled'), 'success');
  if (schedule.status === 'CANCELLED') {
    cls = 'sch-shift cancelled';
    tag = badge(text('cancelled'), 'neutral');
  }
  let branch = '';
  if (schedule.branch) {
    branch = schedule.branch.branchName;
  }
  return el(
    'div',
    { class: cls },
    el('b', {}, schedule.shift.shiftName),
    el('span', {}, schedule.shift.startTime + ' – ' + schedule.shift.endTime),
    tag,
    el('small', {}, branch),
  );
}

function dayOffCard() {
  return el('div', { class: 'sch-off' }, el('b', {}, text('off')), el('small', {}, text('noShift')));
}

// Header of a day: "Thứ Hai" and "23/11", blue for today, red for Sunday.
function dayHead(day, index) {
  let cls = 'sch-head';
  if (day === toIsoDate()) {
    cls = cls + ' today';
  }
  if (index === 6) {
    cls = cls + ' sun';
  }
  return el('div', { class: cls }, el('b', {}, weekdayName(day)), el('span', {}, formatDate(day).slice(0, 5)));
}

function dayBody(day) {
  const cards = [];
  for (const schedule of schedulesOn(day)) {
    cards.push(shiftCard(schedule));
  }
  if (cards.length === 0) {
    cards.push(dayOffCard());
  }
  return el('div', { class: 'sch-body' }, cards);
}

// The PT sessions of one day (PT only): "17:00 – 18:00 · member · status".
function sessionsOfDay(day) {
  const rows = [];
  for (const session of sessions) {
    if (session.date === day) {
      rows.push(
        el(
          'div',
          { class: 'u-row' },
          el('b', {}, session.timeSlot.startTime + ' – ' + session.timeSlot.endTime),
          el('span', {}, session.member.fullName),
          statusBadge(session.status),
        ),
      );
    }
  }
  if (rows.length === 0) {
    rows.push(el('p', { class: 'u-muted u-small' }, text('noSessions')));
  }
  return el('div', { class: 'u-stack' }, el('h3', { class: 'sch-sub' }, text('sessionsTitle')), rows);
}

function showCalendar(days) {
  const box = document.getElementById('calendar');
  if (view === 'week') {
    // UC 2.16 alt. flow 1 (prototype: "No assigned schedule")
    if (schedules.length === 0) {
      replaceChildren(box, el('p', { class: 'u-muted' }, text('noSchedule')));
      return;
    }
    const columns = [];
    for (let i = 0; i < 7; i = i + 1) {
      columns.push(el('div', { class: 'sch-col' }, dayHead(days[i], i), dayBody(days[i])));
    }
    replaceChildren(box, el('div', { class: 'sch-grid' }, columns));
    return;
  }
  const day = toIsoDate(shownDate);
  const index = days.indexOf(day);
  let ptSessions = null;
  if (isTrainer()) {
    ptSessions = sessionsOfDay(day);
  }
  replaceChildren(box, el('div', { class: 'sch-daybox' }, dayHead(day, index), dayBody(day), ptSessions));
}

// ---------- Numbers of the week ----------

function stat(cls, iconName, value, label) {
  return el('div', { class: 'sch-stat ' + cls }, icon(iconName), el('div', {}, el('b', {}, value), el('small', {}, label)));
}

function showStats() {
  // Only the Scheduled shifts count.
  const workDays = [];
  let hours = 0;
  const countByShift = {};
  for (const schedule of schedules) {
    if (schedule.status !== 'SCHEDULED') {
      continue;
    }
    if (!workDays.includes(schedule.workDate)) {
      workDays.push(schedule.workDate);
    }
    hours = hours + hoursOf(schedule.shift);
    const name = schedule.shift.shiftName;
    if (countByShift[name] === undefined) {
      countByShift[name] = 0;
    }
    countByShift[name] = countByShift[name] + 1;
  }

  // The shift worked most often this week.
  let topShift = '—';
  let topCount = 0;
  const shiftParts = [];
  for (const name of Object.keys(countByShift)) {
    shiftParts.push(countByShift[name] + ' ' + name);
    if (countByShift[name] > topCount) {
      topShift = name;
      topCount = countByShift[name];
    }
  }

  // A PT sees the booked PT sessions of the week, a Receptionist the days off.
  let fourth = stat('s4', 'checkin', String(7 - workDays.length), text('daysOff'));
  if (isTrainer()) {
    fourth = stat('s4', 'checkin', String(sessions.length), text('ptSessionsWeek'));
  }
  replaceChildren(
    document.getElementById('stats'),
    stat('s1', 'calendar', text('days', { n: workDays.length }), text('workDaysWeek')),
    stat('s2', 'clock', text('hours', { n: hours }), text('totalHours')),
    stat('s3', 'star', topShift, text('topShift')),
    fourth,
  );

  let shiftText = '—';
  if (shiftParts.length > 0) {
    shiftText = shiftParts.join(' · ');
  }
  replaceChildren(
    document.getElementById('summary'),
    el('b', {}, text('weekSummary')),
    el('div', {}, el('small', {}, text('workDays')), el('b', {}, text('days', { n: workDays.length }))),
    el('div', {}, el('small', {}, text('totalHoursShort')), el('b', {}, text('hours', { n: hours }))),
    el('div', {}, el('small', {}, text('shifts')), el('b', {}, shiftText)),
  );
}

// ---------- Loading ----------

async function load() {
  const days = weekDays();
  const weekLabel = t('people.schedule.weekLabel', { from: formatDate(days[0]).slice(0, 5), to: formatDate(days[6]) });
  let label = weekLabel;
  if (view === 'day') {
    label = t('people.schedule.dayLabel', { date: formatDate(shownDate) });
  }
  document.getElementById('period-label').textContent = label;
  document.getElementById('week-title').textContent = label;
  document.getElementById('view-day').setAttribute('aria-pressed', String(view === 'day'));
  document.getElementById('view-week').setAttribute('aria-pressed', String(view === 'week'));

  // The server returns only the caller's own schedules and sessions.
  const query = { from: days[0], to: days[6], pageSize: 100 };
  try {
    schedules = await api.get('/work-schedules', { query: query });
    sessions = [];
    if (isTrainer()) {
      const all = await api.get('/pt-appointments', { query: query });
      for (const session of all) {
        if (session.status !== 'CANCELLED') {
          sessions.push(session);
        }
      }
    }
  } catch (err) {
    showError(err);
    schedules = [];
    sessions = [];
  }
  showStats();
  showCalendar(days);
}

// Moves the shown day or week back (-1) or forward (+1).
function move(step) {
  let days = 7;
  if (view === 'day') {
    days = 1;
  }
  shownDate = addDays(shownDate, step * days);
  load();
}

function setup() {
  // Instructors have no work schedules (UC 2.16): they go back to their home page.
  if (ctx.user.role !== ROLES.RECEPTIONIST && ctx.user.role !== ROLES.PT) {
    goTo(PORTALS.staff.home);
    return;
  }
  let eyebrow = text('eyebrowReceptionist', { branch: ctx.user.branchName || '' });
  if (isTrainer()) {
    eyebrow = text('eyebrowTrainer', { name: ctx.user.fullName });
  }
  document.getElementById('eyebrow').textContent = eyebrow;

  document.getElementById('view-day').addEventListener('click', function () {
    view = 'day';
    load();
  });
  document.getElementById('view-week').addEventListener('click', function () {
    view = 'week';
    load();
  });
  document.getElementById('prev').addEventListener('click', () => move(-1));
  document.getElementById('next').addEventListener('click', () => move(1));
  document.getElementById('today').addEventListener('click', function () {
    shownDate = new Date();
    load();
  });
  load();
}

if (ctx) {
  setup();
}
