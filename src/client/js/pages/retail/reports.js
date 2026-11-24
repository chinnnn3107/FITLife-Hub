// Revenue reports (UC 2.33). The Branch Manager sees their branch; the Admin also compares the branches.
import { start, api, el, replaceChildren, text, input, select, field, section, button, table, branchSelector, formatCurrency, showError, action, localDay } from './ui.js';

const timeSlot = (row) => `${row.timeSlot.startTime}–${row.timeSlot.endTime}`;
const percent = (value) => `${Number(value).toFixed(1)}%`;
const analyticsReports = {
  'membership-growth': [['period', (r) => r.month], ['newMembers', (r) => r.newMembers], ['renewals', (r) => r.renewals]],
  retention: [['name', (r) => r.member.fullName], ['packageEndDate', (r) => r.packageEndDate], ['lastCheckIn', (r) => r.lastCheckIn?.slice(0, 10) ?? '—']],
  'tier-distribution': [['name', (r) => r.tier], ['quantity', (r) => r.memberCount], ['share', (r) => percent(r.percentage)]],
  occupancy: [['branch', (r) => r.branch.branchName], ['date', (r) => r.date], ['timeSlot', timeSlot], ['checkIns', (r) => r.checkInCount], ['share', (r) => percent(r.occupancyRate)]],
  'pt-utilisation': [['name', (r) => r.trainer.fullName], ['booked', (r) => r.bookedCount], ['completed', (r) => r.completedCount], ['noShow', (r) => r.noShowCount]],
  'booking-demand': [['branch', (r) => r.branch?.branchName ?? text('allBranches')], ['date', (r) => r.date], ['timeSlot', timeSlot], ['quantity', (r) => r.requestCount]],
  'group-fill-rate': [['name', (r) => r.groupClass.className], ['instructor', (r) => r.instructor.fullName], ['totalSessions', (r) => r.sessionCount], ['registered', (r) => r.registeredCount], ['capacity', (r) => r.capacity], ['share', (r) => percent(r.fillRate)]],
  'pt-ratings': [['name', (r) => r.trainer.fullName], ['totalSessions', (r) => r.sessionsTaught], ['averageRating', (r) => r.averageRating ?? '—'], ['ratingDistribution', (r) => Object.entries(r.distribution).map(([star, count]) => `${star}★ ${count}`).join(' · ')]],
};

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
  const reportNames = ['revenue', ...Object.keys(analyticsReports).filter((name) => isAdmin || name !== 'tier-distribution')];
  const reportType = select('reportType', reportNames.map((name) => [name, text(name)]));
  const endsWithin = input('endsWithinDays', 'number', { min: 0, max: 3650, value: 30 });
  const inactive = input('inactiveDays', 'number', { min: 1, max: 3650, value: 30 });
  const retentionFields = [field('endsWithin', endsWithin), field('inactiveDays', inactive)];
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
    const report = reportType.value;
    if (report !== 'revenue') {
      const filters = report === 'retention'
        ? { branchId: query.branchId, endsWithinDays: endsWithin.value, inactiveDays: inactive.value }
        : { branchId: query.branchId, from: query.from, to: query.to };
      if (report === 'retention') {
        await loadRetention(filters);
        return;
      }
      const data = await api.get('/reports/' + report, { query: filters });
      const rows = report === 'membership-growth' ? data.months : data;
      const summary = report === 'membership-growth'
        ? el('p', {}, `${text('validPackages')}: ${data.validPurchasedPackages}`) : null;
      replaceChildren(results, section(report, summary, table(analyticsReports[report], rows)));
      return;
    }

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

  async function loadRetention(filters, page = 1) {
    const { data, meta } = await api.get('/reports/retention', { query: { ...filters, page, pageSize: 25 }, raw: true });
    const previous = button('previousPage', () => action(previous, () => loadRetention(filters, page - 1)));
    const next = button('nextPage', () => action(next, () => loadRetention(filters, page + 1)));
    previous.disabled = page <= 1;
    next.disabled = page >= meta.totalPages;
    replaceChildren(results, section('retention', table(analyticsReports.retention, data), previous, next));
  }

  async function init() {
    try {
      branchSelect = await branchSelector(page.user, { allowAll: true });
      const dateFields = [field('from', fromInput), field('to', toInput)];
      const periodField = field('period', granularity);
      const branchField = field('branch', branchSelect);
      function showFilters() {
        const report = reportType.value;
        const retention = report === 'retention';
        branchField.hidden = report === 'tier-distribution';
        periodField.hidden = report !== 'revenue';
        dateFields.forEach((node) => { node.hidden = retention || branchField.hidden; });
        retentionFields.forEach((node) => { node.hidden = !retention; });
      }
      reportType.addEventListener('change', showFilters);
      toolbar.append(field('reportType', reportType), branchField, ...dateFields, periodField, ...retentionFields, refresh);
      showFilters();
      await loadReports();
    } catch (err) {
      showError(err);
    }
  }

  init();
}
