/**
 * pages/management/staff.html - tab "Nhân sự" of the UI/UX Prototype (accountsPanel), Admin only.
 *   Card "Hồ sơ nhân viên & phân công chi nhánh" (UC 2.1, 2.25, 2.37): search, add, edit, transfer,
 *     lock / unlock and terminate.
 *   Card "Lịch sử phân công chi nhánh" (UC 2.25): every branch assignment, newest first.
 * API (Contract v1.2): GET/POST /employees, PATCH /employees/{id}, GET/POST /employees/{id}/branch-assignments,
 * POST /employees/{id}/terminate (Table 19); PATCH /accounts/{accountId}/status (Table 13); GET /branches (Table 14);
 * GET /work-schedules, GET /pt-appointments (numbers shown before a termination).
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES, PORTALS } from '../../config.js';
import { goTo } from '../../core/paths.js';
import { api } from '../../api/apiClient.js';
import { confirmDialog } from '../../components/modal.js';
import { formDialog } from '../../components/groupSession.js';
import { toast } from '../../components/toast.js';
import { badge } from '../../components/badge.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { el } from '../../utils/dom.js';
import { formatDate, toIsoDate, addDays } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'staff' });

// The roles an employee can have (API Contract, Table 7).
const EMPLOYEE_ROLES = ['RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'];

let employees = []; // GET /employees: every employee, filtered on the page by the search box
let branches = []; // GET /branches: for the branch selects

function text(key, params) {
  return t('people.staff.' + key, params);
}

// Runs an API call, shows a toast with the result, then reloads the page data.
async function act(run, doneText) {
  try {
    const result = await run();
    toast.success(doneText(result));
  } catch (err) {
    showError(err);
  }
  await loadAll();
}

// ---------- KPI strip ----------

function showCounts() {
  let working = 0;
  let trainers = 0;
  let receptionists = 0;
  let left = 0;
  for (const employee of employees) {
    if (employee.status === 'LEFT') {
      left = left + 1;
      continue;
    }
    working = working + 1;
    if (employee.role === 'PT') {
      trainers = trainers + 1;
    }
    if (employee.role === 'RECEPTIONIST') {
      receptionists = receptionists + 1;
    }
  }
  document.getElementById('kpi-working').textContent = working;
  document.getElementById('kpi-pt').textContent = trainers;
  document.getElementById('kpi-receptionist').textContent = receptionists;
  document.getElementById('kpi-left').textContent = left;
}

// ---------- Card 1: employee table ----------

function branchName(employee) {
  if (employee.role === 'ADMIN') {
    return text('allBranches');
  }
  if (employee.branch) {
    return employee.branch.branchName;
  }
  return '—';
}

function accountCell(employee) {
  return el(
    'div',
    {},
    el('b', {}, employee.fullName),
    el('div', { class: 'u-muted u-small' }, '#' + employee.employeeId + ' · ' + employee.email + ' · ' + employee.phoneNumber),
  );
}

// "Đang làm việc / Đã nghỉ việc" and "Đang hoạt động / Bị khóa", plus the termination date.
function statusCell(employee) {
  let workTag = badge(text('working'), 'success');
  if (employee.status === 'LEFT') {
    workTag = badge(text('left'), 'neutral');
  }
  let accountTag = badge(text('accountActive'), 'success');
  if (employee.accountStatus === 'DISABLED') {
    accountTag = badge(text('accountLocked'), 'neutral');
  }
  let leftSince = null;
  if (employee.terminationDate) {
    leftSince = el('div', { class: 'u-muted u-small' }, text('leftSince', { date: formatDate(employee.terminationDate) }));
  }
  return el('div', {}, el('div', { class: 'u-row' }, workTag, accountTag), leftSince);
}

function rowButton(label, onClick, danger) {
  let cls = 'btn btn--outline btn--sm';
  if (danger) {
    cls = 'btn btn--danger btn--sm';
  }
  return el('button', { class: cls, type: 'button', onClick: onClick }, label);
}

// Sửa · Điều chuyển · Khóa / Mở khóa · Chấm dứt. An employee who has left keeps only the history.
function actionsCell(employee) {
  if (employee.status === 'LEFT') {
    return el('span', { class: 'u-muted u-small' }, text('historyOnly'));
  }
  const buttons = [rowButton(text('actions.edit'), () => editEmployee(employee))];
  if (employee.role !== 'ADMIN') {
    buttons.push(rowButton(text('actions.transfer'), () => transferEmployee(employee)));
  }
  // The Admin cannot lock or terminate their own account.
  if (employee.employeeId !== ctx.user.personId) {
    if (employee.accountStatus === 'ACTIVE') {
      buttons.push(rowButton(text('actions.lock'), () => toggleAccount(employee)));
    } else {
      buttons.push(rowButton(text('actions.unlock'), () => toggleAccount(employee)));
    }
    buttons.push(rowButton(text('actions.terminate'), () => terminateEmployee(employee), true));
  }
  return el('div', { class: 'u-row' }, buttons);
}

const employeeColumns = [
  { key: 'account', label: text('cols.account'), render: accountCell },
  { key: 'role', label: text('cols.role'), render: (e) => badge(t('roles.' + e.role), 'info') },
  { key: 'branch', label: text('cols.branch'), render: branchName },
  { key: 'status', label: text('cols.workStatus'), render: statusCell },
  { key: 'actions', label: text('cols.actions'), render: actionsCell },
];

// true when the employee matches the search text (name, email, phone or number).
function matches(employee, search) {
  if (search === '') {
    return true;
  }
  const words = employee.fullName + ' ' + employee.email + ' ' + employee.phoneNumber + ' #' + employee.employeeId;
  return words.toLowerCase().includes(search);
}

function showEmployees() {
  const search = document.getElementById('search-input').value.trim().toLowerCase();
  const rows = [];
  for (const employee of employees) {
    if (matches(employee, search)) {
      rows.push(employee);
    }
  }
  renderTable(document.getElementById('employees'), employeeColumns, rows, { emptyText: text('empty') });
}

// ---------- Card 2: branch assignment history ----------

const historyColumns = [
  { key: 'employee', label: text('cols.employee'), render: (row) => row.fullName },
  { key: 'branch', label: text('cols.branch'), render: (row) => row.assignment.branch.branchName },
  { key: 'start', label: text('cols.start'), render: (row) => formatDate(row.assignment.startDate) },
  { key: 'end', label: text('cols.end'), render: endCell },
];

function endCell(row) {
  if (row.assignment.endDate) {
    return formatDate(row.assignment.endDate);
  }
  return badge(text('active'), 'info');
}

async function loadHistory() {
  const table = document.getElementById('history');
  renderTableLoading(table, historyColumns);
  const rows = [];
  try {
    // shortcut: one request per employee (the API has no list of every assignment); fine for a few dozen employees.
    for (const employee of employees) {
      const assignments = await api.get('/employees/' + employee.employeeId + '/branch-assignments');
      for (const assignment of assignments) {
        rows.push({ fullName: employee.fullName, assignment: assignment });
      }
    }
  } catch (err) {
    showError(err);
  }
  // Newest first.
  rows.sort(function (a, b) {
    return b.assignment.startDate.localeCompare(a.assignment.startDate);
  });
  renderTable(table, historyColumns, rows, { emptyText: text('empty') });
}

// ---------- Loading ----------

async function loadAll() {
  renderTableLoading(document.getElementById('employees'), employeeColumns);
  try {
    // shortcut: one page of 100 employees, enough for a few branches; add paging when a chain has more.
    employees = await api.get('/employees', { query: { pageSize: 100 } });
  } catch (err) {
    showError(err);
    employees = [];
  }
  showCounts();
  showEmployees();
  await loadHistory();
}

// ---------- Dialogs ----------

function roleOptions() {
  const options = [];
  for (const role of EMPLOYEE_ROLES) {
    options.push({ value: role, label: t('roles.' + role) });
  }
  return options;
}

// The branches for a select, without exceptBranchId (the current branch of a transfer).
function branchOptions(exceptBranchId) {
  const options = [];
  for (const branch of branches) {
    if (branch.branchId !== exceptBranchId) {
      options.push({ value: branch.branchId, label: branch.branchName });
    }
  }
  return options;
}

// UC 2.1: "Thêm nhân viên" -> POST /employees
async function addEmployee() {
  const values = await formDialog({
    title: text('addTitle'),
    text: text('addNote'),
    confirmText: text('addConfirm'),
    fields: [
      { name: 'fullName', label: text('fields.fullName'), required: true, maxlength: 100 },
      { name: 'email', label: text('fields.email'), type: 'email', required: true, maxlength: 100 },
      { name: 'phoneNumber', label: text('fields.phoneNumber'), type: 'tel', required: true, maxlength: 15 },
      { name: 'role', label: text('fields.role'), type: 'select', options: roleOptions(), required: true },
      { name: 'hireDate', label: text('fields.hireDate'), type: 'date', value: toIsoDate(), required: true },
      { name: 'branchId', label: text('fields.branch'), type: 'select', options: branchOptions(null), required: true },
      { name: 'baseSalary', label: text('fields.baseSalary'), type: 'number', min: 1, required: true },
      { name: 'sessionCommission', label: text('fields.sessionCommission'), type: 'number', min: 0 },
    ],
  });
  if (!values) {
    return;
  }
  const body = {
    fullName: values.fullName,
    email: values.email,
    phoneNumber: values.phoneNumber,
    role: values.role,
    hireDate: values.hireDate,
    branchId: Number(values.branchId),
    baseSalary: Number(values.baseSalary),
  };
  // Only a PT has a session commission (EMP-02).
  if (values.role === 'PT' && values.sessionCommission !== '') {
    body.sessionCommission = Number(values.sessionCommission);
  }
  await act(() => api.post('/employees', { body: body }), () => text('added'));
}

// UC 2.25: "Cập nhật hồ sơ nhân viên" -> PATCH /employees/{id}
async function editEmployee(employee) {
  let commission = '';
  if (employee.sessionCommission !== null && employee.sessionCommission !== undefined) {
    commission = employee.sessionCommission;
  }
  const values = await formDialog({
    title: text('editTitle'),
    text: text('editNote'),
    confirmText: text('editConfirm'),
    fields: [
      { name: 'fullName', label: text('fields.fullName'), value: employee.fullName, required: true, maxlength: 100 },
      { name: 'phoneNumber', label: text('fields.phoneNumber'), type: 'tel', value: employee.phoneNumber, required: true, maxlength: 15 },
      { name: 'role', label: text('fields.role'), type: 'select', options: roleOptions(), value: employee.role, required: true },
      { name: 'sessionCommission', label: text('fields.sessionCommission'), type: 'number', min: 0, value: commission },
    ],
  });
  if (!values) {
    return;
  }
  const body = { fullName: values.fullName, phoneNumber: values.phoneNumber, role: values.role };
  if (values.role === 'PT' && values.sessionCommission !== '') {
    body.sessionCommission = Number(values.sessionCommission);
  }
  await act(() => api.patch('/employees/' + employee.employeeId, { body: body }), () => text('edited'));
}

// UC 2.25: "Điều chuyển chi nhánh" -> POST /employees/{id}/branch-assignments
async function transferEmployee(employee) {
  let currentId = null;
  let current = text('notAssigned');
  if (employee.branch) {
    currentId = employee.branch.branchId;
    current = employee.branch.branchName + ' (' + text('since', { date: formatDate(employee.branchAssignment.startDate) }) + ')';
  }
  const values = await formDialog({
    title: text('transferTitle'),
    text: text('transferNote', { name: employee.fullName, role: t('roles.' + employee.role), current: current }),
    confirmText: text('transferConfirm'),
    fields: [
      { name: 'branchId', label: text('fields.newBranch'), type: 'select', options: branchOptions(currentId), required: true },
      { name: 'startDate', label: text('fields.startDate'), type: 'date', value: toIsoDate(addDays(new Date(), 1)), min: toIsoDate(), required: true },
    ],
  });
  if (!values) {
    return;
  }
  const body = { branchId: Number(values.branchId), startDate: values.startDate };
  await act(
    () => api.post('/employees/' + employee.employeeId + '/branch-assignments', { body: body }),
    (r) => text('transferred', { schedules: r.cancelledSchedules, appointments: r.cancelledAppointments }),
  );
}

// The number of items of a list (meta.totalItems of a one-row page).
async function countItems(path, query) {
  query.pageSize = 1;
  const body = await api.get(path, { query: query, raw: true });
  return body.meta.totalItems;
}

// UC 2.37: "Chấm dứt hợp đồng" -> POST /employees/{id}/terminate.
// Before confirming, the dialog shows the active assignment and the upcoming schedules and PT sessions.
async function terminateEmployee(employee) {
  const today = toIsoDate();
  let schedules = 0;
  let appointments = 0;
  try {
    if (employee.role === 'PT' || employee.role === 'RECEPTIONIST') {
      schedules = await countItems('/work-schedules', { employeeId: employee.employeeId, from: today, status: 'SCHEDULED' });
    }
    if (employee.role === 'PT') {
      appointments = await countItems('/pt-appointments', { trainerId: employee.employeeId, from: today, status: 'BOOKED' });
    }
  } catch (err) {
    showError(err);
    return;
  }
  let assignment = '—';
  if (employee.branch) {
    assignment = employee.branch.branchName + ' (' + text('since', { date: formatDate(employee.branchAssignment.startDate) }) + ')';
  }
  const values = await formDialog({
    title: text('terminateTitle', { name: employee.fullName }),
    text: text('terminateNote', {
      role: t('roles.' + employee.role),
      assignment: assignment,
      schedules: schedules,
      appointments: appointments,
    }),
    confirmText: text('terminateConfirm'),
    danger: true,
    fields: [{ name: 'terminationDate', label: text('fields.terminationDate'), type: 'date', value: today, min: today, required: true }],
  });
  if (!values) {
    return;
  }
  await act(
    () => api.post('/employees/' + employee.employeeId + '/terminate', { body: { terminationDate: values.terminationDate } }),
    () => text('terminated', { name: employee.fullName }),
  );
}

// UC 2.25 alt. flow 4: "Khóa tài khoản nhân viên" / "Mở khóa tài khoản" -> PATCH /accounts/{accountId}/status
async function toggleAccount(employee) {
  let newStatus = 'ACTIVE';
  let title = text('unlockTitle');
  let note = text('unlockNote');
  if (employee.accountStatus === 'ACTIVE') {
    newStatus = 'DISABLED';
    title = text('lockTitle');
    note = text('lockNote');
  }
  const ok = await confirmDialog({
    title: title,
    message: employee.fullName + ' · #' + employee.employeeId + '. ' + note,
    confirmText: text('confirm'),
  });
  if (!ok) {
    return;
  }
  await act(() => api.patch('/accounts/' + employee.accountId + '/status', { body: { status: newStatus } }), () => text('accountSaved'));
}

// ---------- Setup ----------

async function setup() {
  // The prototype gives the "Nhân sự" tab to the Admin only.
  if (ctx.user.role !== ROLES.ADMIN) {
    goTo(PORTALS.management.home);
    return;
  }
  document.getElementById('add-btn').addEventListener('click', addEmployee);
  document.getElementById('search-input').addEventListener('input', showEmployees);
  try {
    branches = await api.get('/branches');
  } catch (err) {
    showError(err);
  }
  await loadAll();
}

if (ctx) {
  setup();
}
