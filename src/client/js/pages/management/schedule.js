/**
 * pages/management/schedule.html - tab "Ca làm & lịch làm việc" of the UI/UX Prototype (scheduleAdmin).
 *   Card "Ca làm việc" (Admin, UC 2.24): the work shifts; create a shift, delete an unused one.
 *   Card "Lịch làm việc nhân viên" (Branch Manager and Admin, UC 2.26): the Receptionists and PTs of the branch
 *     by week (shift pills) or by day (with "Hủy lịch"); "+ Phân lịch làm" gives one employee one or more shifts.
 *   The card "Khung giờ cố định 1 giờ" of the same tab belongs to S4-04.
 * API (Contract v1.2): GET/POST/DELETE /work-shifts (Table 14); GET/POST /work-schedules,
 * POST /work-schedules/{id}/cancel (Table 18); GET /employees (Table 19); GET /branches (Table 14).
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { api } from '../../api/apiClient.js';
import { confirmDialog } from '../../components/modal.js';
import { formDialog } from '../../components/groupSession.js';
import { icon } from '../../components/icons.js';
import { toast } from '../../components/toast.js';
import { badge } from '../../components/badge.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { el } from '../../utils/dom.js';
import { formatDate, toIsoDate, addDays } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'schedule' });

// Short day names, Monday first (the week of the prototype runs Monday to Sunday).
const DAY_NAMES = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

let shifts = []; // GET /work-shifts
let branches = []; // GET /branches (Admin)
let employees = []; // the working Receptionists and PTs of the branch
let schedules = []; // the work schedules of the shown day or week
let view = 'week'; // 'week' or 'day'
let shownDate = new Date(); // a day inside the shown week, or the shown day

function text(key, params) {
  return t('people.schedule.' + key, params);
}

function isAdmin() {
  return ctx.user.role === ROLES.ADMIN;
}

// "Morning · 06:00 – 12:00"
function shiftLabel(shift) {
  return shift.shiftName + ' · ' + shift.startTime + ' – ' + shift.endTime;
}

// Reads every page of a list (pageSize at most 100) and returns all the items.
async function getAll(path, query) {
  const items = [];
  let page = 1;
  while (true) {
    query.page = page;
    query.pageSize = 100;
    const body = await api.get(path, { query: query, raw: true });
    for (const item of body.data) {
      items.push(item);
    }
    if (page >= body.meta.totalPages) {
      return items;
    }
    page = page + 1;
  }
}

// ---------- Card 1: work shifts (Admin) ----------

function shiftStatusCell(shift) {
  if (shift.isUsed) {
    return badge(text('shiftUsed'), 'neutral');
  }
  return badge(text('shiftUnused'), 'success');
}

function shiftActionCell(shift) {
  // A shift used by a work schedule is locked (ASG-02).
  if (shift.isUsed) {
    return '—';
  }
  return el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => deleteShift(shift) }, text('delete'));
}

const shiftColumns = [
  { key: 'name', label: text('cols.shift'), render: (s) => el('b', {}, s.shiftName) },
  { key: 'start', label: text('cols.start'), render: (s) => s.startTime },
  { key: 'end', label: text('cols.end'), render: (s) => s.endTime },
  { key: 'status', label: text('cols.status'), render: shiftStatusCell },
  { key: 'actions', label: '', align: 'actions', render: shiftActionCell },
];

async function loadShifts() {
  try {
    shifts = await api.get('/work-shifts');
  } catch (err) {
    showError(err);
    shifts = [];
  }
  if (isAdmin()) {
    renderTable(document.getElementById('shifts'), shiftColumns, shifts, { emptyText: text('noShifts') });
  }
}

// "+ Tạo ca làm" -> POST /work-shifts
async function createShift() {
  const values = await formDialog({
    title: text('newShiftTitle'),
    text: text('newShiftNote'),
    confirmText: text('newShiftConfirm'),
    fields: [
      { name: 'shiftName', label: text('fields.shiftName'), required: true, maxlength: 50 },
      { name: 'startTime', label: text('fields.start'), type: 'time', value: '06:00', required: true },
      { name: 'endTime', label: text('fields.end'), type: 'time', value: '14:00', required: true },
    ],
  });
  if (!values) {
    return;
  }
  try {
    await api.post('/work-shifts', { body: values });
    toast.success(text('shiftCreated'));
  } catch (err) {
    showError(err);
  }
  await loadShifts();
}

// "Xóa" -> DELETE /work-shifts/{id}
async function deleteShift(shift) {
  const ok = await confirmDialog({ title: text('deleteShiftTitle'), message: shiftLabel(shift), danger: true });
  if (!ok) {
    return;
  }
  try {
    await api.delete('/work-shifts/' + shift.shiftId);
    toast.success(text('shiftDeleted'));
  } catch (err) {
    showError(err);
  }
  await loadShifts();
}

// ---------- Card 2: employee work schedules ----------

// The Monday of the week of a date.
function mondayOf(date) {
  const daysSinceMonday = (date.getDay() + 6) % 7; // getDay(): 0 = Sunday
  return addDays(date, -daysSinceMonday);
}

// The days shown: 7 days from Monday, or the one day.
function shownDays() {
  if (view === 'day') {
    return [toIsoDate(shownDate)];
  }
  const monday = mondayOf(shownDate);
  const days = [];
  for (let i = 0; i < 7; i = i + 1) {
    days.push(toIsoDate(addDays(monday, i)));
  }
  return days;
}

// The work schedules of one employee on one day.
function schedulesOf(employeeId, day) {
  const list = [];
  for (const schedule of schedules) {
    if (schedule.employee.employeeId === employeeId && schedule.workDate === day) {
      list.push(schedule);
    }
  }
  return list;
}

// A shift pill of the week table: yellow before noon, blue after, struck through when cancelled.
function shiftPill(schedule) {
  let cls = 'asch-pill pm';
  if (schedule.shift.startTime < '12:00') {
    cls = 'asch-pill am';
  }
  let label = schedule.shift.shiftName + ' ' + schedule.shift.startTime.slice(0, 2) + '–' + schedule.shift.endTime.slice(0, 2) + 'h';
  if (schedule.status === 'CANCELLED') {
    cls = 'asch-pill off';
    label = label + ' · ' + text('cancelledShort');
  }
  return el('span', { class: cls, title: shiftLabel(schedule.shift) }, label);
}

function employeeCell(employee) {
  return el('div', {}, el('b', {}, employee.fullName), el('div', { class: 'u-muted u-small' }, t('roles.' + employee.role)));
}

function employeeBranch(employee) {
  if (employee.branch) {
    return employee.branch.branchName;
  }
  return '—';
}

// Week view: one row per employee, one column per day.
function showWeek(days) {
  const columns = [
    { key: 'employee', label: text('cols.employee'), render: employeeCell },
    { key: 'branch', label: text('cols.branch'), render: employeeBranch },
  ];
  for (let i = 0; i < days.length; i = i + 1) {
    const day = days[i];
    columns.push({
      key: day,
      label: DAY_NAMES[i] + ' ' + formatDate(day).slice(0, 5),
      render: function (employee) {
        const pills = [];
        for (const schedule of schedulesOf(employee.employeeId, day)) {
          pills.push(shiftPill(schedule));
        }
        if (pills.length === 0) {
          return el('span', { class: 'u-muted u-small' }, '—');
        }
        return pills;
      },
    });
  }
  renderTable(document.getElementById('schedules'), columns, employees, { emptyText: text('noSchedules') });
}

function scheduleStatusCell(schedule) {
  if (schedule.status === 'CANCELLED') {
    return badge(text('cancelled'), 'neutral');
  }
  return badge(text('scheduled'), 'info');
}

function cancelCell(schedule) {
  if (schedule.status !== 'SCHEDULED') {
    return '—';
  }
  return el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => cancelSchedule(schedule) }, text('cancel'));
}

// Day view: one row per work schedule, with "Hủy lịch".
function showDay() {
  const columns = [
    { key: 'employee', label: text('cols.employee'), render: (s) => employeeCell({ fullName: s.employee.fullName, role: s.employee.role }) },
    { key: 'branch', label: text('cols.branch'), render: (s) => (s.branch ? s.branch.branchName : '—') },
    { key: 'shift', label: text('cols.shift'), render: (s) => shiftLabel(s.shift) },
    { key: 'status', label: text('cols.status'), render: scheduleStatusCell },
    { key: 'actions', label: '', align: 'actions', render: cancelCell },
  ];
  renderTable(document.getElementById('schedules'), columns, schedules, { emptyText: text('noSchedulesDay') });
}

// "Tuần 24/11 – 30/11" or "Ngày 24/11/2026"
function showPeriodLabel(days) {
  let label = text('dayLabel', { date: formatDate(days[0]) });
  if (view === 'week') {
    label = text('weekLabel', { from: formatDate(days[0]).slice(0, 5), to: formatDate(days[6]) });
  }
  document.getElementById('period-label').textContent = label;
  document.getElementById('view-day').setAttribute('aria-pressed', String(view === 'day'));
  document.getElementById('view-week').setAttribute('aria-pressed', String(view === 'week'));
}

async function loadSchedules() {
  const days = shownDays();
  showPeriodLabel(days);
  renderTableLoading(document.getElementById('schedules'), [{ key: 'a' }, { key: 'b' }, { key: 'c' }]);

  // The Branch Manager always sees their own branch (the API limits it); the Admin may choose one.
  const branchId = document.getElementById('branch-select').value;
  const employeeQuery = { status: 'WORKING' };
  const scheduleQuery = { from: days[0], to: days[days.length - 1] };
  if (branchId !== '') {
    employeeQuery.branchId = branchId;
    scheduleQuery.branchId = branchId;
  }

  try {
    const all = await getAll('/employees', employeeQuery);
    schedules = await getAll('/work-schedules', scheduleQuery);
    // Only Receptionists and PTs have work schedules (UC 2.26).
    employees = [];
    for (const employee of all) {
      if (employee.role === 'RECEPTIONIST' || employee.role === 'PT') {
        employees.push(employee);
      }
    }
  } catch (err) {
    showError(err);
    employees = [];
    schedules = [];
  }

  if (view === 'week') {
    showWeek(days);
  } else {
    showDay();
  }
}

// ---------- "+ Phân lịch làm" ----------

// The dialog of the prototype: employee, work date and one or more shifts (check boxes).
// Resolves { employeeId, workDate, shiftIds } or null when cancelled.
function scheduleDialog() {
  return new Promise(function (done) {
    const employeeSelect = el('select', { class: 'field__select', id: 'ws-employee', required: true });
    for (const employee of employees) {
      const label = employee.fullName + ' · ' + t('roles.' + employee.role) + ' · ' + employeeBranch(employee);
      employeeSelect.append(el('option', { value: employee.employeeId }, label));
    }
    const dateInput = el('input', {
      class: 'field__input',
      id: 'ws-date',
      type: 'date',
      value: toIsoDate(addDays(new Date(), 1)),
      min: toIsoDate(),
      required: true,
    });
    const boxes = [];
    const shiftList = el('fieldset', { class: 'sch-shifts' }, el('legend', { class: 'field__label' }, text('fields.shifts')));
    for (const shift of shifts) {
      const box = el('input', { type: 'checkbox', value: shift.shiftId });
      boxes.push(box);
      shiftList.append(el('label', {}, box, shiftLabel(shift)));
    }

    const dialog = el(
      'dialog',
      { class: 'modal', 'aria-labelledby': 'ws-title' },
      el(
        'form',
        { method: 'dialog', class: 'modal__panel' },
        el(
          'header',
          { class: 'modal__header' },
          el('h2', { class: 'modal__title', id: 'ws-title' }, text('newScheduleTitle')),
          el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'cancel', formnovalidate: true, 'aria-label': t('common.close') }, icon('close')),
        ),
        el(
          'div',
          { class: 'modal__body u-stack' },
          el('div', { class: 'field' }, el('label', { class: 'field__label', for: 'ws-employee' }, text('fields.employee')), employeeSelect),
          el('div', { class: 'field' }, el('label', { class: 'field__label', for: 'ws-date' }, text('fields.workDate')), dateInput),
          shiftList,
        ),
        el(
          'footer',
          { class: 'modal__footer' },
          el('button', { class: 'btn btn--outline', value: 'cancel', formnovalidate: true }, t('common.cancel')),
          el('button', { class: 'btn btn--primary', value: 'confirm' }, text('newScheduleConfirm')),
        ),
      ),
    );

    dialog.addEventListener('close', function () {
      const shiftIds = [];
      for (const box of boxes) {
        if (box.checked) {
          shiftIds.push(Number(box.value));
        }
      }
      dialog.remove();
      if (dialog.returnValue !== 'confirm') {
        done(null);
        return;
      }
      done({ employeeId: Number(employeeSelect.value), workDate: dateInput.value, shiftIds: shiftIds });
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

// "+ Phân lịch làm" -> POST /work-schedules
async function createSchedules() {
  if (employees.length === 0) {
    toast.error(text('noEmployees'));
    return;
  }
  const values = await scheduleDialog();
  if (!values) {
    return;
  }
  if (values.shiftIds.length === 0) {
    toast.error(text('chooseShift'));
    return;
  }
  try {
    const created = await api.post('/work-schedules', { body: values });
    toast.success(text('created', { n: created.length }));
  } catch (err) {
    showError(err);
  }
  await loadSchedules();
}

// "Hủy lịch" -> POST /work-schedules/{id}/cancel
async function cancelSchedule(schedule) {
  const ok = await confirmDialog({
    title: text('cancelTitle'),
    message: schedule.employee.fullName + ' · ' + formatDate(schedule.workDate) + ' · ' + shiftLabel(schedule.shift) + '\n\n' + text('cancelNote'),
    confirmText: text('cancelConfirm'),
    cancelText: t('common.close'),
    danger: true,
  });
  if (!ok) {
    return;
  }
  try {
    const result = await api.post('/work-schedules/' + schedule.workScheduleId + '/cancel');
    toast.success(text('cancelledDone', { n: result.cancelledAppointments }));
  } catch (err) {
    showError(err);
  }
  await loadSchedules();
}

// ---------- Setup ----------

// Moves the shown day or week back (-1) or forward (+1).
function move(step) {
  let days = 7;
  if (view === 'day') {
    days = 1;
  }
  shownDate = addDays(shownDate, step * days);
  loadSchedules();
}

function setView(newView) {
  view = newView;
  loadSchedules();
}

async function setup() {
  if (isAdmin()) {
    document.getElementById('eyebrow').textContent = text('eyebrowAdmin');
    document.getElementById('shifts-card').hidden = false;
    document.getElementById('new-shift').addEventListener('click', createShift);
    // The Admin may filter on one branch.
    document.getElementById('branch-field').hidden = false;
    const select = document.getElementById('branch-select');
    select.append(el('option', { value: '' }, text('allBranches')));
    try {
      branches = await api.get('/branches');
    } catch (err) {
      showError(err);
    }
    for (const branch of branches) {
      select.append(el('option', { value: branch.branchId }, branch.branchName));
    }
    select.addEventListener('change', loadSchedules);
  } else {
    document.getElementById('eyebrow').textContent = text('eyebrowManager', { branch: ctx.user.branchName || '' });
  }

  document.getElementById('new-schedule').addEventListener('click', createSchedules);
  document.getElementById('view-day').addEventListener('click', () => setView('day'));
  document.getElementById('view-week').addEventListener('click', () => setView('week'));
  document.getElementById('prev').addEventListener('click', () => move(-1));
  document.getElementById('next').addEventListener('click', () => move(1));
  document.getElementById('today').addEventListener('click', function () {
    shownDate = new Date();
    loadSchedules();
  });

  await loadShifts();
  await loadSchedules();
}

if (ctx) {
  setup();
}
