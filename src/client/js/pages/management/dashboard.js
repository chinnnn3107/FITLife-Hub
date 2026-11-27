/**
 * "Doanh thu & tài chính" of the UI/UX Prototype (UC 2.33, 2.34): shared by the Branch Manager (own branch)
 * and the Admin (one branch or all). Endpoints from API Contract v1.2:
 *   GET /branches, GET /branches/{id}/occupancy           -> scope list and the busiest branch now
 *   GET /reports/revenue?granularity&branchId&from&to     -> [{ period, totalRevenue, invoiceCount }]
 *   GET /reports/best-sellers?branchId&from&to&limit       -> [{ itemType, itemName, quantity, revenue }]
 *   GET /check-ins?branchId&from&to&pageSize=1             -> meta.totalItems
 *   GET /pt-appointments?branchId&from&to[&status]&pageSize=1 -> meta.totalItems
 * Mock data (same shapes) is used while the session is a dev preview.
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { mountScopeBar, periodRange, downloadCsv } from '../../components/scopeBar.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { icon } from '../../components/icons.js';
import { formatCurrency, formatNumber, toIsoDate } from '../../utils/format.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'dashboard' });
const $ = (id) => document.getElementById(id);
const tx = (key, values) => t(`management.dashboard.${key}`, values);

const MOCK = {
  branches: [{ branchId: 1, branchName: 'District 1' }, { branchId: 5, branchName: 'District 5' }],
  occupancy: [{ branchId: 1, branchName: 'District 1', currentCount: 43, maxCapacity: 80 }],
  revenue: [{ period: 'W1', totalRevenue: 10800000, invoiceCount: 3 }, { period: 'W2', totalRevenue: 3960000, invoiceCount: 1 }, { period: 'W3', totalRevenue: 8480000, invoiceCount: 2 }, { period: 'W4', totalRevenue: 5170000, invoiceCount: 2 }],
  bestSellers: [{ itemType: 'PACKAGE', itemName: 'PT Foundation · 12 buổi', quantity: 1, revenue: 4800000 }, { itemType: 'PRODUCT', itemName: 'Whey Protein', quantity: 2, revenue: 2400000 }],
  checkins: 4,
  appointments: 12,
  completed: 3,
};

/** The month view of the prototype shows weeks: add the days of each week of the month together. */
function toBars(rows, kind) {
  if (kind !== 'month') {
    return rows.map((r) => ({ label: kind === 'day' ? tx('periods.day') : `T${Number(String(r.period).slice(5, 7))}`, value: Number(r.totalRevenue) || 0 }));
  }
  const weeks = [0, 0, 0, 0, 0];
  rows.forEach((r) => {
    const day = Number(String(r.period).slice(8, 10)) || 1;
    weeks[Math.min(4, Math.floor((day - 1) / 7))] += Number(r.totalRevenue) || 0;
  });
  const last = Math.floor((new Date().getDate() - 1) / 7);
  return weeks.slice(0, last + 1).map((value, i) => ({ label: tx('week', { n: i + 1 }), value }));
}

function renderChart(bars) {
  const max = Math.max(...bars.map((b) => b.value), 1);
  replaceChildren(
    $('chart'),
    bars.length
      ? bars.map((b) =>
          el(
            'div',
            { class: 'chart__col' },
            el('span', { class: 'chart__value' }, formatCurrency(b.value)),
            el('i', { class: 'chart__bar', style: `height:${Math.max(2, Math.round((b.value / max) * 150))}px` }),
            el('span', {}, b.label),
          ),
        )
      : el('p', { class: 'chart__empty' }, tx('empty')),
  );
}

function metric(iconName, label, value, hint) {
  return el(
    'div',
    { class: 'stat' },
    el('span', { class: 'stat__icon' }, icon(iconName)),
    el('span', { class: 'stat__label' }, label),
    el('strong', { class: 'stat__value' }, value),
    el('span', { class: 'stat__meta' }, hint),
  );
}

const bestColumns = [
  { key: 'rank', label: tx('cols.rank'), render: (r) => String(r.rank) },
  { key: 'name', label: tx('cols.item'), render: (r) => el('b', {}, r.itemName) },
  { key: 'type', label: tx('cols.type'), render: (r) => tx(`itemTypes.${r.itemType}`) },
  { key: 'quantity', label: tx('cols.quantity'), align: 'num', render: (r) => formatNumber(r.quantity) },
  { key: 'revenue', label: tx('cols.revenue'), align: 'num', render: (r) => formatCurrency(r.revenue) },
];

const countOf = (path, query) => api.get(path, { query: { ...query, pageSize: 1 }, raw: true }).then((b) => b.meta?.totalItems ?? 0);

async function busiest(branches, branchId) {
  const list = branchId ? branches.filter((b) => String(b.branchId) === String(branchId)) : branches;
  const results = await Promise.allSettled(list.map((b) => api.get(`/branches/${b.branchId}/occupancy`)));
  return results.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
}

let lastExport = null;

async function load(state, branches) {
  const kind = state.period;
  const p = periodRange(kind);
  const scope = state.branchId ? { branchId: state.branchId } : {};
  const range = { from: p.from, to: p.to };
  renderTableLoading($('best-table'), bestColumns, 3);
  try {
    const data = ctx.session.mock
      ? MOCK
      : await Promise.all([
        api.get('/reports/revenue', { query: { ...scope, ...range, granularity: p.granularity } }),
        api.get('/reports/best-sellers', { query: { ...scope, ...range, limit: 10 } }),
        countOf('/check-ins', { ...scope, ...range }),
        countOf('/pt-appointments', { ...scope, ...range }),
        countOf('/pt-appointments', { ...scope, ...range, status: 'COMPLETED' }),
        busiest(branches, state.branchId).catch(() => []),
      ]).then(([revenue, bestSellers, checkins, appointments, completed, occupancy]) => ({ revenue, bestSellers, checkins, appointments, completed, occupancy }));

    const revenueRows = data.revenue || [];
    const total = revenueRows.reduce((s, r) => s + (Number(r.totalRevenue) || 0), 0);
    const invoices = revenueRows.reduce((s, r) => s + (Number(r.invoiceCount) || 0), 0);
    replaceChildren($('kpis'), [
      metric('receipt', tx('kpiRevenue', { period: p.label }), formatCurrency(total), tx('kpiRevenueHint')),
      metric('users', tx('kpiInvoices'), formatNumber(invoices), tx('kpiInvoicesHint')),
      metric('checkin', tx('kpiCheckins'), formatNumber(data.checkins), tx('kpiCheckinsHint')),
      metric('calendar', tx('kpiPt'), formatNumber(data.appointments), tx('kpiPtHint', { n: formatNumber(data.completed) })),
    ]);

    const bars = toBars(revenueRows, kind);
    renderChart(bars);
    const best = (data.bestSellers || []).map((r, i) => ({ ...r, rank: i + 1 }));
    renderTable($('best-table'), bestColumns, best, { emptyText: tx('empty') });

    const occ = (data.occupancy || []).filter((o) => o.maxCapacity);
    const top = occ.sort((a, b) => b.currentCount / b.maxCapacity - a.currentCount / a.maxCapacity)[0];
    $('busy').hidden = !top;
    if (top) {
      $('busy-title').textContent = tx('busyTitle', { branch: top.branchName });
      $('busy-text').textContent = tx('busyText', { count: top.currentCount, capacity: top.maxCapacity });
    }
    lastExport = { period: p.label, bars, best };
  } catch (err) {
    showError(err, { title: tx('loadErrorTitle') });
    renderTable($('best-table'), bestColumns, [], { emptyText: tx('loadError') });
  }
}

/** CSV of what the page shows: the revenue bars, then the best sellers. */
function exportCsv() {
  if (!lastExport) return;
  downloadCsv(`fitlife-revenue-${toIsoDate()}.csv`, [
    [tx('trend'), lastExport.period],
    ...lastExport.bars.map((b) => [b.label, b.value]),
    [],
    [tx('cols.rank'), tx('cols.item'), tx('cols.type'), tx('cols.quantity'), tx('cols.revenue')],
    ...lastExport.best.map((r) => [r.rank, r.itemName, tx(`itemTypes.${r.itemType}`), r.quantity, r.revenue]),
  ]);
}

if (ctx) {
  const scope = mountScopeBar({
    user: ctx.user,
    mock: ctx.session.mock,
    mockBranches: MOCK.branches,
    onChange: (state) => load(state, scope.branches),
    onExport: exportCsv,
  });
}
