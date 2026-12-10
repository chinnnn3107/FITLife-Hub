import { start, api, el, replaceChildren, text, input, select, field, section, button, table, branchSelector, formatCurrency, showError, action, localDay } from './ui.js';
import { formatDate } from '../../utils/format.js';
import { hasKey, t } from '../../i18n/index.js';

const timeSlot = (row) => `${row.timeSlot.startTime}–${row.timeSlot.endTime}`;
const percent = (value) => `${Number(value).toFixed(1)}%`;
const memberName = (row) => row.member.fullName;
const tierName = (name) => hasKey('tiers.' + name.toUpperCase()) ? t('tiers.' + name.toUpperCase()) : name;
const extraReports = {
  'booking-demand': [['branch', (r) => r.branch?.branchName ?? text('allBranches')], ['date', (r) => formatDate(r.date)], ['timeSlot', timeSlot], ['quantity', (r) => r.requestCount]],
  'group-fill-rate': [['name', (r) => r.groupClass.className], ['instructor', (r) => r.instructor.fullName], ['totalSessions', (r) => r.sessionCount], ['registered', (r) => r.registeredCount], ['capacity', (r) => r.capacity], ['ratio', (r) => percent(r.fillRate)]],
  // UC 2.36 AF2 (B007): a trainer who taught but got no rating says so.
  'pt-ratings': [['trainer', (r) => r.trainer.fullName], ['totalSessions', (r) => r.sessionsTaught], ['averageRating', (r) => r.averageRating ?? text('noReviewsYet')], ['ratingDistribution', (r) => Object.entries(r.distribution).map(([star, count]) => `${star}★ ${count}`).join(' · ')]],
};
// UC 2.34 / 2.36 AF1 (B005, B006): an empty period suggests another one.
const emptyOptions = { 'pt-ratings': { emptyKey: 'noGrowthData' } };

const page = start('reports', ['ADMIN', 'BRANCH_MANAGER']);
if (page) setUpReportsPage(page);

async function setUpReportsPage(page) {
  const isAdmin = page.user.role === 'ADMIN';
  const today = localDay();
  const from = input('from', 'date', { value: today.slice(0, 4) + '-01-01', required: true });
  const to = input('to', 'date', { value: today, required: true });
  const granularity = select('granularity', ['DAY', 'MONTH', 'QUARTER', 'YEAR'].map((period) => [period, text(period)]));
  const endsWithin = input('endsWithinDays', 'number', { min: 0, max: 3650, value: 30, required: true });
  const inactive = input('inactiveDays', 'number', { min: 1, max: 3650, value: 30, required: true });
  const toolbar = el('form', { class: 'retail-toolbar' });
  const results = el('div', { 'aria-live': 'polite' });
  const refresh = el('button', { type: 'submit', class: 'btn btn--primary' }, text('refresh'));
  page.root.append(el('div', { class: 'card report-filters' }, toolbar), results);

  try {
    const branch = await branchSelector(page.user, { allowAll: true });
    toolbar.append(field('branch', branch), field('from', from), field('to', to),
      field('period', granularity), field('endsWithin', endsWithin), field('inactiveDays', inactive), refresh);
    toolbar.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!refresh.disabled) action(refresh, loadReports);
    });
    await action(refresh, loadReports);

    async function loadReports() {
      const query = { branchId: branch.value || undefined, from: from.value, to: to.value };
      const filters = { branchId: query.branchId, endsWithinDays: endsWithin.value, inactiveDays: inactive.value };
      const revenueQuery = { ...query, granularity: granularity.value };
      const get = (name) => api.get('/reports/' + name, { query });
      const expired = retentionPanel(filters, 'EXPIRING', 'expiringMembers', endsWithin.value, [
        ['memberName', memberName], ['packageEndDate', (r) => formatDate(r.packageEndDate)],
      ]);
      const idle = retentionPanel(filters, 'INACTIVE', 'inactiveMembers', inactive.value, [
        ['memberName', memberName], ['lastCheckIn', (r) => r.lastCheckIn ? formatDate(r.lastCheckIn) : text('neverCheckedIn')],
      ]);
      const [growth, occupancy, utilisation, tiers, extra, sales, expiringCount, inactiveCount] = await Promise.all([
        get('membership-growth'), get('occupancy'), get('pt-utilisation'),
        isAdmin ? get('tier-distribution') : null,
        Promise.all(Object.entries(extraReports).map(async ([name, columns]) => section(name, table(columns, await get(name), emptyOptions[name])))),
        revenueSections(isAdmin, revenueQuery),
        expired.load(), idle.load(),
      ]);
      const growthCard = section('membership-growth',
        el('p', { class: 'u-muted' }, text('growthNote')),
        table([
          ['branch', (r) => r.branchName], ['validPackages', (r) => r.validPurchasedPackages],
          ['newMembers', (r) => r.newMembers], ['renewals', (r) => r.renewals],
        ], growth.branches.some((r) => r.newMembers || r.renewals) ? growth.branches : [], { emptyKey: 'noGrowthData' }),
        expired.node, idle.node,
        isAdmin ? el('div', { class: 'report-subsection' },
          el('h3', {}, text('tier-distribution')), table([
            ['tier', (r) => tierName(r.tier)], ['memberCount', (r) => r.memberCount], ['ratio', (r) => percent(r.percentage)],
          ], tiers)) : null);
      const pt = section('pt-utilisation', el('p', { class: 'u-muted' }, text('utilisationNote')),
        table([['trainer', (r) => r.trainer.fullName], ['booked', (r) => r.bookedCount], ['completed', (r) => r.completedCount],
          ['totalKept', (r) => r.bookedCount + r.completedCount]], utilisation));
      pt.classList.add('report-pt');
      const summary = el('div', { class: 'report-kpis' }, [
        [text('validPackages'), growth.validPurchasedPackages],
        [text('newMembers'), growth.branches.reduce((total, row) => total + row.newMembers, 0)],
        [text('expiringCount', { days: filters.endsWithinDays }), expiringCount],
        [text('inactiveCount', { days: filters.inactiveDays }), inactiveCount],
      ].map(([label, count]) => el('div', { class: 'stat' },
        el('span', { class: 'stat__label' }, label), el('strong', { class: 'stat__value' }, count))));
      replaceChildren(results, summary, growthCard, el('div', { class: 'retail-grid' }, occupancyPanel(occupancy), pt), ...extra, ...sales);
    }
  } catch (error) {
    showError(error);
  }
}

function retentionPanel(filters, kind, title, days, columns) {
  const content = el('div', {});
  const node = el('div', { class: 'report-subsection' }, el('h3', {}, text(title, { days })), content);

  async function load(pageNumber = 1) {
    const { data, meta } = await api.get('/reports/retention', {
      query: { ...filters, kind, page: pageNumber, pageSize: 25 }, raw: true,
    });
    const previous = button('previousPage', () => action(previous, () => load(pageNumber - 1)));
    const next = button('nextPage', () => action(next, () => load(pageNumber + 1)));
    previous.disabled = pageNumber <= 1;
    next.disabled = pageNumber >= meta.totalPages;
    replaceChildren(content, table(columns, data), meta.totalPages > 1 ? [previous, next] : null);
    return meta.totalItems;
  }

  return { node, load };
}

function occupancyPanel(rows) {
  const dates = [...new Set(rows.map((row) => row.date))].sort().reverse();
  const day = select('occupancyDay', [['', text('allDays')], ...dates.map((date) => [date, formatDate(date)])]);
  const charts = el('div', {});
  const panel = section('occupancy', el('p', { class: 'u-muted' }, text('occupancyNote')), field('date', day), charts);

  function render() {
    const branches = new Map();
    for (const row of rows) {
      if (day.value && day.value !== row.date) continue;
      const id = row.branch.branchId;
      if (!branches.has(id)) branches.set(id, { name: row.branch.branchName, dates: new Set(), slots: new Map() });
      const branch = branches.get(id);
      branch.dates.add(row.date);
      const key = timeSlot(row);
      const slot = branch.slots.get(key) ?? { label: key, rate: 0, checkIns: 0 };
      slot.rate += Number(row.occupancyRate);
      slot.checkIns += row.checkInCount;
      branch.slots.set(key, slot);
    }
    const items = [...branches.values()].sort((a, b) => a.name.localeCompare(b.name)).map((branch) => {
      const slots = [...branch.slots.values()].sort((a, b) => a.label.localeCompare(b.label))
        .map((slot) => ({ ...slot, rate: slot.rate / branch.dates.size }));
      const top = slots.filter((slot) => slot.checkIns > 0).sort((a, b) => b.checkIns - a.checkIns).slice(0, 3);
      return el('div', { class: 'report-subsection' }, el('h3', {}, branch.name),
        el('div', { class: 'occupancy-chart', role: 'img', 'aria-label': `${branch.name}: ${slots.map((slot) => `${slot.label} ${percent(slot.rate)}`).join(', ')}` },
          slots.map((slot) => {
            const bar = el('span', { class: `occupancy-chart__bar${slot.rate > 75 ? ' occupancy-chart__bar--busy' : ''}` });
            bar.style.height = `${Math.max(3, Math.min(100, slot.rate) * 0.8)}px`;
            const time = slot.label.slice(0, 5);
            const hour = time.endsWith(':00') ? Number(time.slice(0, 2)) + 'h' : time;
            return el('div', { class: 'occupancy-chart__slot', title: `${slot.label} · ${percent(slot.rate)}` },
              el('span', {}, Math.round(slot.rate)), bar, el('small', {}, hour));
          })),
        el('p', { class: 'u-small u-muted' }, text('busiestSlots', { slots: top.map((slot) => `${slot.label} (${percent(slot.rate)})`).join(' · ') || '—' })));
    });
    replaceChildren(charts, items.length ? items : el('p', { class: 'empty-state' }, text('noData')));
  }

  day.addEventListener('change', render);
  render();
  return panel;
}
async function revenueSections(isAdmin, query) {
  const [revenue, bestSellers, comparison, topPackages] = await Promise.all([
    api.get('/reports/revenue', { query }),
    api.get('/reports/best-sellers', { query }),
    isAdmin ? api.get('/reports/revenue/branch-comparison', { query }) : null,
    isAdmin ? api.get('/reports/top-packages', { query: { months: 6, limit: 10 } }) : null,
  ]);
  const revenueCell = (row) => formatCurrency(row.revenue);
  const totalCell = (row) => formatCurrency(row.totalRevenue);
  const invoiceCount = (row) => row.invoiceCount;
  const quantity = (row) => row.quantity;
  return [
    section('totalRevenue', table([['period', (row) => row.period], ['invoiceCount', invoiceCount], ['revenue', totalCell]], revenue)),
    section('bestSellers', table([['name', (row) => row.itemName], ['quantity', quantity], ['revenue', revenueCell]], bestSellers)),
    isAdmin ? section('comparison', table([
      ['branch', (row) => row.branchName], ['invoiceCount', invoiceCount], ['revenue', totalCell], ['share', (row) => percent(row.share * 100)],
    ], comparison)) : null,
    isAdmin ? section('topPackages', table([['name', (row) => row.packageName], ['quantity', quantity], ['revenue', revenueCell]], topPackages)) : null,
  ];
}
