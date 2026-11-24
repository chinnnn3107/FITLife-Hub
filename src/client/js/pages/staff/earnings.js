/**
 * pages/staff/earnings.html - "Hoa hồng PT" of the PT (UI/UX Prototype: ptcommView, UC 2.28).
 *   Pick a month: total commission, number of completed sessions, and one row per completed session
 *   with the commission stored on it, then one "Tổng chi nhánh" row per branch.
 *   The current commission per session is not shown: the API gives it to the Admin only.
 * API (Contract v1.2, Table 19): GET /pt-commissions?month= (a PT reads only their own).
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES, PORTALS } from '../../config.js';
import { goTo } from '../../core/paths.js';
import { api } from '../../api/apiClient.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { el } from '../../utils/dom.js';
import { formatCurrency, formatDate } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'earnings' });

function text(key, params) {
  return t('people.earnings.' + key, params);
}

// This month and the 11 months before it: { value: '2026-11', label: 'Tháng 11/2026' }.
function lastMonths() {
  const months = [];
  const now = new Date();
  for (let i = 0; i < 12; i = i + 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    months.push({ value: d.getFullYear() + '-' + mm, label: t('people.payroll.monthLabel', { month: mm + '/' + d.getFullYear() }) });
  }
  return months;
}

const columns = [
  { key: 'session', label: t('people.payroll.cols.session'), render: (row) => row.session },
  { key: 'date', label: t('people.payroll.cols.date'), render: (row) => row.date },
  { key: 'branch', label: t('people.payroll.cols.branch'), render: (row) => row.branch },
  { key: 'amount', label: t('people.payroll.cols.storedCommission'), align: 'num', render: (row) => row.amount },
];

async function load() {
  const table = document.getElementById('details');
  renderTableLoading(table, columns);
  let result = { lines: [], totalsByBranch: [], total: 0 };
  try {
    // The server keeps a PT to their own sessions.
    result = await api.get('/pt-commissions', { query: { month: document.getElementById('month').value } });
  } catch (err) {
    showError(err);
  }

  document.getElementById('kpi-total').textContent = formatCurrency(result.total);
  document.getElementById('kpi-sessions').textContent = String(result.lines.length);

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
      session: el('b', {}, t('people.payroll.branchTotal', { branch: total.branch.branchName })),
      date: '',
      branch: '',
      amount: el('b', {}, formatCurrency(total.total)),
    });
  }
  renderTable(table, columns, rows, { emptyText: t('people.payroll.noEarnings') });
}

function setup() {
  // Only a PT earns commission (Instructors and Receptionists do not).
  if (ctx.user.role !== ROLES.PT) {
    goTo(PORTALS.staff.home);
    return;
  }
  document.getElementById('eyebrow').textContent = text('eyebrow', { name: ctx.user.fullName });

  const select = document.getElementById('month');
  for (const month of lastMonths()) {
    select.append(el('option', { value: month.value }, month.label));
  }
  select.addEventListener('change', load);
  load();
}

if (ctx) {
  setup();
}
