/**
 * Management dashboard - layout template (real KPIs: UC 2.43).
 * Mock data is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { ROLES } from '../../config.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { statusBadge } from '../../components/badge.js';
import { formatCurrency, formatDateTime, formatNumber } from '../../utils/format.js';
import { el } from '../../utils/dom.js';
import { showError } from '../../utils/errorDisplay.js';
import { toast } from '../../components/toast.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'dashboard' });

const MOCK = {
  kpis: {
    revenue: { value: 186500000, change: 8.2 },
    members: { value: 1284, change: 3.1 },
    bookings: { value: 342, change: -2.4 },
    checkins: { value: 5120, change: 5.6 },
  },
  invoices: [
    { id: 'INV-10231', member: 'Nguyễn An', branch: 'District 5', total: 1500000, status: 'PAID', createdAt: '2026-11-07T18:20:00+07:00' },
    { id: 'INV-10230', member: 'Trần Thu', branch: 'District 1', total: 4200000, status: 'PAID', createdAt: '2026-11-07T17:02:00+07:00' },
    { id: 'INV-10229', member: 'Lê Hoàng', branch: 'District 5', total: 350000, status: 'UNPAID', createdAt: '2026-11-07T15:45:00+07:00' },
    { id: 'INV-10228', member: 'Phạm Vy', branch: 'Thủ Đức', total: 2900000, status: 'CANCELLED', createdAt: '2026-11-07T10:11:00+07:00' },
  ],
};

const col = (k) => t(`management.dashboard.cols.${k}`);
const columns = [
  { key: 'id', label: col('invoice'), render: (r) => el('span', { class: 'u-mono' }, r.id) },
  { key: 'member', label: col('member') },
  { key: 'branch', label: col('branch') },
  { key: 'createdAt', label: col('created'), render: (r) => formatDateTime(r.createdAt) },
  { key: 'status', label: col('status'), render: (r) => statusBadge(r.status) },
  { key: 'total', label: col('total'), align: 'num', render: (r) => formatCurrency(r.total) },
];

function renderKpis(kpis) {
  Object.entries(kpis).forEach(([key, { value, change }]) => {
    const valueEl = document.querySelector(`[data-kpi="${key}"]`);
    const metaEl = document.querySelector(`[data-kpi-meta="${key}"]`);
    if (valueEl) valueEl.textContent = key === 'revenue' ? formatCurrency(value) : formatNumber(value);
    if (metaEl) metaEl.textContent = t('management.dashboard.vsPrev', { change: `${change > 0 ? '+' : ''}${change}%` });
  });
}

async function load(filters) {
  const table = document.getElementById('invoice-table');
  renderTableLoading(table, columns);
  try {
    // TODO(UC 2.43): replace with real endpoints once the API is agreed.
    const data = ctx.session.mock
      ? MOCK
      : await api.get('/dashboard/summary', { query: filters });
    renderKpis(data.kpis);
    renderTable(table, columns, data.invoices, { emptyText: t('management.dashboard.empty') });
  } catch (err) {
    showError(err, { title: t('management.dashboard.loadErrorTitle') });
    renderTable(table, columns, [], { emptyText: t('management.dashboard.loadError') });
  }
}

if (ctx) {
  const filters = document.getElementById('filters');
  const branchSelect = filters.elements.branch;

  // BranchManager is locked to their own branch (prototype note).
  if (ctx.user.role === ROLES.BRANCH_MANAGER) {
    branchSelect.value = ctx.user.branchId || '';
    branchSelect.disabled = true;
  }

  filters.addEventListener('change', () => {
    load({ branch: branchSelect.value, range: filters.elements.range.value });
    if (ctx.session.mock) toast.info(t('dev.mockFilters'));
  });

  load({ branch: branchSelect.value, range: filters.elements.range.value });
}
