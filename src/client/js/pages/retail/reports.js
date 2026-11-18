// Revenue reports (UC 2.33). The Branch Manager sees their branch; the Admin also compares the branches.
import { start, api, el, replaceChildren, text, input, select, field, section, button, table, branchSelector, formatCurrency, showError, action, localDay } from './ui.js';

const page = start('reports', ['ADMIN', 'BRANCH_MANAGER']);
if (page) {
  setUpReportsPage(page);
}

function setUpReportsPage(page) {
  const isAdmin = page.user.role === 'ADMIN';
  const toolbar = el('div', { class: 'retail-toolbar' });
  const results = el('div', {});
  const firstDayOfYear = localDay().slice(0, 4) + '-01-01';
  const fromInput = input('from', 'date', { value: firstDayOfYear });
  const toInput = input('to', 'date', { value: localDay() });
  const granularity = select('granularity', ['DAY', 'MONTH', 'QUARTER', 'YEAR'].map((period) => [period, text(period)]));
  const refresh = button('refresh', function () {
    action(refresh, loadReports);
  });
  let branchSelect;

  page.root.append(toolbar, results);

  async function loadReports() {
    const query = {
      branchId: branchSelect.value || undefined,
      from: fromInput.value,
      to: toInput.value,
      granularity: granularity.value,
    };

    const revenue = await api.get('/reports/revenue', { query: query });
    const bestSellers = await api.get('/reports/best-sellers', { query: query });

    const sections = [
      section('totalRevenue', table([
        ['period', function (row) { return row.period; }],
        ['invoiceCount', function (row) { return row.invoiceCount; }],
        ['revenue', function (row) { return formatCurrency(row.totalRevenue); }],
      ], revenue)),
      section('bestSellers', table([
        ['name', function (row) { return row.itemName; }],
        ['quantity', function (row) { return row.quantity; }],
        ['revenue', function (row) { return formatCurrency(row.revenue); }],
      ], bestSellers)),
    ];

    // Only the Admin compares the branches and sees the top packages of the last 6 months.
    if (isAdmin) {
      const comparison = await api.get('/reports/revenue/branch-comparison', { query: query });
      const topPackages = await api.get('/reports/top-packages', { query: { months: 6, limit: 10 } });
      sections.push(section('comparison', table([
        ['branch', function (row) { return row.branchName; }],
        ['invoiceCount', function (row) { return row.invoiceCount; }],
        ['revenue', function (row) { return formatCurrency(row.totalRevenue); }],
        ['share', function (row) { return (row.share * 100).toFixed(1) + '%'; }],
      ], comparison)));
      sections.push(section('topPackages', table([
        ['name', function (row) { return row.packageName; }],
        ['quantity', function (row) { return row.quantity; }],
        ['revenue', function (row) { return formatCurrency(row.revenue); }],
      ], topPackages)));
    }

    replaceChildren(results, ...sections);
  }

  async function init() {
    try {
      branchSelect = await branchSelector(page.user, { allowAll: true });
      toolbar.append(field('branch', branchSelect), field('from', fromInput), field('to', toInput), field('period', granularity), refresh);
      await loadReports();
    } catch (err) {
      showError(err);
    }
  }

  init();
}
