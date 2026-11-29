/**
 * pages/management/payroll.html - tab "Lương & hoa hồng" of the UI/UX Prototype (payrollAdmin), Admin only.
 *   KPI strip: missing values, total base salary, PT commission and gross pay of the report month.
 *   Card "Lương cơ bản & hoa hồng mỗi buổi PT" (UC 2.27): the working employees, "Cập nhật" per row.
 *   Card "Hoa hồng PT theo tháng" (UC 2.28): the completed sessions of one PT in a month, totals by branch.
 *   Card "Báo cáo lương & hoa hồng PT hằng tháng" (UC 2.29): base salary + PT commission = gross pay, CSV export.
 * API (Contract v1.2, Table 19): GET /employees, PATCH /employees/{id}/salary, GET /pt-commissions, GET /salary-report.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES, PORTALS } from '../../config.js';
import { goTo } from '../../core/paths.js';
import { api } from '../../api/apiClient.js';
import { formDialog } from '../../components/groupSession.js';
import { toast } from '../../components/toast.js';
import { badge } from '../../components/badge.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { el } from '../../utils/dom.js';
import { formatCurrency, formatDate } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'payroll' });

let employees = []; // GET /employees: every employee (the PT select also lists PTs who have left)
let reportRows = []; // GET /salary-report of the chosen month

function text(key, params) {
  return t('people.payroll.' + key, params);
}

// Every month from the month before the earliest hire date to this month, newest first, so any
// month of the company can be reported (UC 2.29), and the oldest one shows the empty report
// (alt. flow 2 "No data"): [{ value: '2026-11', label: 'Tháng 11/2026' }, ...]
function reportMonths() {
  const now = new Date();
  let first = new Date(now.getFullYear(), now.getMonth(), 1);
  for (const employee of employees) {
    const hired = new Date(employee.hireDate + 'T00:00:00');
    if (hired < first) {
      first = new Date(hired.getFullYear(), hired.getMonth(), 1);
    }
  }
  first = new Date(first.getFullYear(), first.getMonth() - 1, 1);

  const months = [];
  let d = new Date(now.getFullYear(), now.getMonth(), 1);
  while (d >= first) {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    months.push({ value: d.getFullYear() + '-' + mm, label: text('monthLabel', { month: mm + '/' + d.getFullYear() }) });
    d = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  }
  return months;
}

// An input or CSV cell shows nothing for a missing value.
function valueOrEmpty(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return value;
}

function fillSelect(select, options) {
  for (const option of options) {
    select.append(el('option', { value: option.value }, option.label));
  }
}

function nameCell(fullName, small) {
  return el('div', {}, el('b', {}, fullName), el('div', { class: 'u-muted u-small' }, small));
}

// "Chưa có" in orange when a value is missing.
function moneyOrMissing(value) {
  if (value === null || value === undefined) {
    return badge(text('missing'), 'warning');
  }
  return formatCurrency(value);
}

// ---------- Card 1: base salary and session commission ----------

function isWorking(employee) {
  return employee.status === 'WORKING';
}

// A missing base salary, or a PT without a session commission (UC 2.27 step 2).
function isMissing(employee) {
  if (employee.baseSalary === null) {
    return true;
  }
  return employee.role === 'PT' && employee.sessionCommission === null;
}

function commissionCell(employee) {
  if (employee.role !== 'PT') {
    return '—';
  }
  return moneyOrMissing(employee.sessionCommission);
}

const salaryColumns = [
  { key: 'employee', label: text('cols.employee'), render: (e) => nameCell(e.fullName, '#' + e.employeeId) },
  { key: 'role', label: text('cols.role'), render: (e) => t('roles.' + e.role) },
  { key: 'base', label: text('cols.baseSalary'), render: (e) => moneyOrMissing(e.baseSalary) },
  { key: 'commission', label: text('cols.sessionCommission'), render: commissionCell },
  {
    key: 'actions',
    label: '',
    align: 'actions',
    render: (e) => el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => updateSalary(e) }, text('update')),
  },
];

function showSalaries() {
  const working = [];
  const missingNames = [];
  let totalBase = 0;
  for (const employee of employees) {
    if (!isWorking(employee)) {
      continue;
    }
    working.push(employee);
    if (isMissing(employee)) {
      missingNames.push(employee.fullName);
    }
    if (employee.baseSalary !== null) {
      totalBase = totalBase + employee.baseSalary;
    }
  }
  renderTable(document.getElementById('salaries'), salaryColumns, working, { emptyText: text('noData') });

  const note = document.getElementById('missing-note');
  note.hidden = missingNames.length === 0;
  note.textContent = text('missingNote', { names: missingNames.join(', ') });

  document.getElementById('kpi-missing').textContent = missingNames.length;
  document.getElementById('kpi-base').textContent = formatCurrency(totalBase);
}

// "Cập nhật" -> PATCH /employees/{id}/salary. Only a PT has a session commission.
async function updateSalary(employee) {
  const fields = [{ name: 'baseSalary', label: text('fields.baseSalary'), type: 'number', min: 1, value: valueOrEmpty(employee.baseSalary), required: true }];
  let note = text('salaryNote');
  if (employee.role === 'PT') {
    fields.push({ name: 'sessionCommission', label: text('fields.sessionCommission'), type: 'number', min: 0, value: valueOrEmpty(employee.sessionCommission), required: true });
  } else {
    note = text('notPtNote') + '\n' + note;
  }
  const values = await formDialog({
    title: text('salaryDialogTitle'),
    text: employee.fullName + ' · ' + t('roles.' + employee.role) + '\n\n' + note,
    confirmText: text('save'),
    fields: fields,
  });
  if (!values) {
    return;
  }
  const body = { baseSalary: Number(values.baseSalary) };
  if (employee.role === 'PT') {
    body.sessionCommission = Number(values.sessionCommission);
  }
  try {
    await api.patch('/employees/' + employee.employeeId + '/salary', { body: body });
    toast.success(text('saved'));
  } catch (err) {
    showError(err);
  }
  await loadEmployees();
  await loadReport();
}

// ---------- Card 2: PT commission of a month ----------

const commissionColumns = [
  { key: 'session', label: text('cols.session'), render: (row) => row.session },
  { key: 'date', label: text('cols.date'), render: (row) => row.date },
  { key: 'branch', label: text('cols.branch'), render: (row) => row.branch },
  { key: 'amount', label: text('cols.storedCommission'), align: 'num', render: (row) => row.amount },
];

async function loadCommission() {
  const table = document.getElementById('commission');
  const trainerId = document.getElementById('trainer-select').value;
  if (trainerId === '') {
    renderTable(table, commissionColumns, [], { emptyText: text('noTrainers') });
    return;
  }
  renderTableLoading(table, commissionColumns);
  const query = { month: document.getElementById('commission-month').value, trainerId: trainerId };
  try {
    const result = await api.get('/pt-commissions', { query: query });
    // One row per completed session, then one "Tổng chi nhánh" row per branch.
    const rows = [];
    for (const line of result.lines) {
      rows.push({
        session: '#' + line.appointmentId,
        date: formatDate(line.date),
        branch: line.branch.branchName,
        amount: formatCurrency(line.commissionAmount),
      });
    }
    for (const total of result.totalsByBranch) {
      rows.push({
        session: el('b', {}, text('branchTotal', { branch: total.branch.branchName })),
        date: '',
        branch: '',
        amount: el('b', {}, formatCurrency(total.total)),
      });
    }
    renderTable(table, commissionColumns, rows, { emptyText: text('noEarnings') });
  } catch (err) {
    showError(err);
    renderTable(table, commissionColumns, [], { emptyText: text('noEarnings') });
  }
}

// ---------- Card 3: monthly salary report ----------

// "District 1: 400.000 ₫" on one line per branch.
function commissionsByBranchCell(row) {
  if (row.employee.role !== 'PT') {
    return '—';
  }
  if (row.commissionsByBranch.length === 0) {
    return el('span', { class: 'u-muted u-small' }, text('noSessions'));
  }
  const lines = [];
  for (const c of row.commissionsByBranch) {
    lines.push(el('div', {}, c.branch.branchName + ': ' + formatCurrency(c.total)));
  }
  return lines;
}

function reportBaseCell(row) {
  if (row.isSalaryMissing) {
    return badge(text('missingReport'), 'warning');
  }
  return formatCurrency(row.baseSalary);
}

const reportColumns = [
  { key: 'employee', label: text('cols.employee'), render: (r) => (r.isTotal ? el('b', {}, text('total')) : nameCell(r.employee.fullName, t('roles.' + r.employee.role))) },
  { key: 'base', label: text('cols.baseSalary'), render: (r) => (r.isTotal ? '' : reportBaseCell(r)) },
  { key: 'byBranch', label: text('cols.commissionByBranch'), render: (r) => (r.isTotal ? '' : commissionsByBranchCell(r)) },
  { key: 'commission', label: text('cols.totalCommission'), align: 'num', render: (r) => formatCurrency(r.ptCommission) },
  { key: 'gross', label: text('cols.grossPay'), align: 'num', render: (r) => el('b', {}, formatCurrency(r.grossPay)) },
];

async function loadReport() {
  const month = document.getElementById('report-month').value;
  const table = document.getElementById('report');
  renderTableLoading(table, reportColumns);
  try {
    reportRows = await api.get('/salary-report', { query: { month: month } });
  } catch (err) {
    showError(err);
    reportRows = [];
  }

  // The total row, and the two KPIs of the month.
  let totalCommission = 0;
  let totalGross = 0;
  for (const row of reportRows) {
    totalCommission = totalCommission + row.ptCommission;
    totalGross = totalGross + row.grossPay;
  }
  const rows = reportRows.slice();
  if (rows.length > 0) {
    rows.push({ isTotal: true, ptCommission: totalCommission, grossPay: totalGross });
  }
  renderTable(table, reportColumns, rows, { emptyText: text('noData') });

  const mm = month.slice(5);
  document.getElementById('kpi-commission-label').textContent = text('kpiCommission', { month: mm });
  document.getElementById('kpi-commission').textContent = formatCurrency(totalCommission);
  document.getElementById('kpi-gross-label').textContent = text('kpiGross', { month: mm });
  document.getElementById('kpi-gross').textContent = formatCurrency(totalGross);
}

// "⭳ Xuất báo cáo": the report of the month as a CSV file (opens in Excel).
function exportReport() {
  const lines = [[text('cols.employee'), text('cols.role'), text('cols.baseSalary'), text('cols.commissionByBranch'), text('cols.totalCommission'), text('cols.grossPay')]];
  for (const row of reportRows) {
    const branches = [];
    for (const c of row.commissionsByBranch) {
      branches.push(c.branch.branchName + ': ' + c.total);
    }
    lines.push([row.employee.fullName, t('roles.' + row.employee.role), valueOrEmpty(row.baseSalary), branches.join('; '), row.ptCommission, row.grossPay]);
  }
  let csv = '';
  for (const line of lines) {
    const cells = [];
    for (const value of line) {
      cells.push('"' + String(value).replace(/"/g, '""') + '"');
    }
    csv = csv + cells.join(',') + '\r\n';
  }
  // "﻿" tells Excel the file is UTF-8, so Vietnamese letters show correctly.
  const file = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const link = el('a', { href: URL.createObjectURL(file), download: 'salary-report-' + document.getElementById('report-month').value + '.csv' });
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---------- Setup ----------

async function loadEmployees() {
  renderTableLoading(document.getElementById('salaries'), salaryColumns);
  try {
    employees = await api.get('/employees', { query: { pageSize: 100 } });
  } catch (err) {
    showError(err);
    employees = [];
  }
  showSalaries();
}

async function setup() {
  // The prototype gives the "Lương & hoa hồng" tab to the Admin only.
  if (ctx.user.role !== ROLES.ADMIN) {
    goTo(PORTALS.management.home);
    return;
  }
  await loadEmployees();

  const months = reportMonths(); // needs the hire dates of the employees
  fillSelect(document.getElementById('report-month'), months);
  fillSelect(document.getElementById('commission-month'), months);

  const trainers = [];
  for (const employee of employees) {
    if (employee.role === 'PT') {
      trainers.push({ value: employee.employeeId, label: employee.fullName });
    }
  }
  fillSelect(document.getElementById('trainer-select'), trainers);

  document.getElementById('trainer-select').addEventListener('change', loadCommission);
  document.getElementById('commission-month').addEventListener('change', loadCommission);
  document.getElementById('report-month').addEventListener('change', loadReport);
  document.getElementById('export-btn').addEventListener('click', exportReport);

  await loadCommission();
  await loadReport();
}

if (ctx) {
  setup();
}
