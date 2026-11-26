/**
 * Management dashboard (UC 2.33, 2.34). Endpoints from API Contract v1.2:
 *   GET /branches                                        -> branch filter (Admin; a BM is locked to their branch)
 *   GET /reports/revenue?granularity=DAY&branchId&from&to -> [{ period, totalRevenue, invoiceCount }]
 *   GET /reports/membership-growth?branchId&from&to       -> { validPurchasedPackages, months }
 *   GET /pt-appointments?branchId&from&to&pageSize=1      -> meta.totalItems
 *   GET /check-ins?branchId&from&to&pageSize=1            -> meta.totalItems
 *   GET /invoices?branchId&from&to&sort=-paidAt&pageSize=5 -> [{ invoiceId, paidAt, member, branch, totalPayable, paymentMethod }]
 * Every KPI is compared with the previous period of the same length.
 * Mock data (same shapes) is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { ROLES } from '../../config.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { formatCurrency, formatDateTime, formatNumber, toIsoDate, addDays } from '../../utils/format.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { showError } from '../../utils/errorDisplay.js';
import { toast } from '../../components/toast.js';
import { t, hasKey } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'dashboard' });

const MOCK = {
  branches: [{ branchId: 1, name: 'District 1' }, { branchId: 5, name: 'District 5' }],
  kpis: {
    revenue: { value: 186500000, previous: 172350000 },
    members: { value: 64, previous: 62 },
    bookings: { value: 342, previous: 350 },
    checkins: { value: 5120, previous: 4848 },
  },
  invoices: [
    { invoiceId: 10231, paidAt: '2026-11-07T18:20:00+07:00', member: { fullName: 'Nguyễn An' }, branch: { name: 'District 5' }, totalPayable: 1500000, paymentMethod: 'CASH' },
    { invoiceId: 10230, paidAt: '2026-11-07T17:02:00+07:00', member: { fullName: 'Trần Thu' }, branch: { name: 'District 1' }, totalPayable: 4200000, paymentMethod: 'VNPAY' },
    { invoiceId: 10229, paidAt: '2026-11-07T15:45:00+07:00', member: { fullName: 'Lê Hoàng' }, branch: { name: 'District 5' }, totalPayable: 350000, paymentMethod: 'CARD' },
    { invoiceId: 10228, paidAt: '2026-11-07T10:11:00+07:00', member: { fullName: 'Phạm Vy' }, branch: { name: 'District 1' }, totalPayable: 2900000, paymentMethod: 'CASH' },
  ],
};

const col = (k) => t(`management.dashboard.cols.${k}`);
const paymentLabel = (m) => (hasKey(`payment.${m}`) ? t(`payment.${m}`) : m);
const columns = [
  { key: 'invoiceId', label: col('invoice'), render: (r) => el('span', { class: 'u-mono' }, `#${r.invoiceId}`) },
  { key: 'member', label: col('member'), render: (r) => r.memberName ?? r.member?.fullName ?? '—' },
  { key: 'branch', label: col('branch'), render: (r) => r.branchName ?? r.branch?.name ?? '—' },
  { key: 'paidAt', label: col('paidAt'), render: (r) => formatDateTime(r.issuedAt ?? r.paidAt) },
  { key: 'paymentMethod', label: col('payment'), render: (r) => paymentLabel(r.paymentMethod) },
  { key: 'totalAmount', label: col('total'), align: 'num', render: (r) => formatCurrency(r.totalAmount ?? r.totalPayable) },
];

/** The selected period and the previous period of the same length. */
function periods(range) {
  const today = new Date();
  let from;
  if (range === '7d') from = addDays(today, -6);
  else if (range === 'month') from = new Date(today.getFullYear(), today.getMonth(), 1);
  else from = addDays(today, -29);
  const days = Math.round((today - from) / 86400000) + 1;
  const prevTo = addDays(from, -1);
  return {
    current: { from: toIsoDate(from), to: toIsoDate(today) },
    previous: { from: toIsoDate(addDays(prevTo, -(days - 1))), to: toIsoDate(prevTo) },
  };
}

const sum = (list, key) => (list || []).reduce((total, row) => total + (Number(row[key]) || 0), 0);
const countOf = (path, query) => api.get(path, { query: { ...query, pageSize: 1 }, raw: true }).then((b) => b.meta?.totalItems ?? 0);

/** All four KPIs for one period. */
async function kpisFor(query) {
  const [revenue, growth, bookings, checkins] = await Promise.all([
    api.get('/reports/revenue', { query: { ...query, granularity: 'DAY' } }),
    api.get('/reports/membership-growth', { query }),
    countOf('/pt-appointments', query),
    countOf('/check-ins', query),
  ]);
  return { revenue: sum(revenue, 'totalRevenue'), members: sum(growth.months, 'newMembers'), bookings, checkins };
}

function renderKpis(kpis) {
  Object.entries(kpis).forEach(([key, { value, previous }]) => {
    const valueEl = document.querySelector(`[data-kpi="${key}"]`);
    const metaEl = document.querySelector(`[data-kpi-meta="${key}"]`);
    if (valueEl) valueEl.textContent = key === 'revenue' ? formatCurrency(value) : formatNumber(value);
    if (!metaEl) return;
    if (!previous) {
      metaEl.textContent = '';
      return;
    }
    const change = Math.round(((value - previous) / previous) * 1000) / 10;
    metaEl.textContent = t('management.dashboard.vsPrev', { change: `${change > 0 ? '+' : ''}${change}%` });
  });
}

async function load({ branchId, range }) {
  const table = document.getElementById('invoice-table');
  renderTableLoading(table, columns);
  try {
    let kpis;
    let invoices;
    if (ctx.session.mock) {
      ({ kpis, invoices } = MOCK);
    } else {
      const { current, previous } = periods(range);
      const scope = branchId ? { branchId } : {};
      const [now, before, list] = await Promise.all([
        kpisFor({ ...scope, ...current }),
        kpisFor({ ...scope, ...previous }),
        api.get('/invoices', { query: { ...scope, ...current, sort: '-paidAt', pageSize: 5 } }),
      ]);
      kpis = Object.fromEntries(Object.keys(now).map((k) => [k, { value: now[k], previous: before[k] }]));
      invoices = list;
    }
    renderKpis(kpis);
    renderTable(table, columns, invoices || [], { emptyText: t('management.dashboard.empty') });
  } catch (err) {
    showError(err, { title: t('management.dashboard.loadErrorTitle') });
    renderTable(table, columns, [], { emptyText: t('management.dashboard.loadError') });
  }
}

async function fillBranches(select) {
  try {
    const branches = ctx.session.mock ? MOCK.branches : await api.get('/branches', { auth: false });
    const all = select.options[0];
    replaceChildren(select, all, (branches || []).map((b) => el('option', { value: String(b.branchId) }, b.branchName ?? b.name)));
  } catch (err) {
    showError(err);
  }
}

if (ctx) {
  const filters = document.getElementById('filters');
  const branchSelect = filters.elements.branch;
  const current = () => ({ branchId: branchSelect.value, range: filters.elements.range.value });

  (async () => {
    await fillBranches(branchSelect);
    // A Branch Manager only sees their own branch (API Contract: branch scope).
    if (ctx.user.role === ROLES.BRANCH_MANAGER) {
      branchSelect.value = String(ctx.user.branchId ?? '');
      branchSelect.disabled = true;
    }
    filters.addEventListener('change', () => {
      load(current());
      if (ctx.session.mock) toast.info(t('dev.mockFilters'));
    });
    load(current());
  })();
}
