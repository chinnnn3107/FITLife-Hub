/**
 * "PT & đánh giá" of the management portal (UI/UX Prototype, UC 2.19 ratings, UC 2.36 rating analysis).
 * Endpoints (API Contract v1.2):
 *   GET /reports/pt-ratings?branchId&from&to -> [{ trainer, sessionsTaught, averageRating, distribution: { 1..5 } }]
 *   GET /pt-ratings?branchId&from&to          -> [{ appointmentId, date, trainer, member, branch, rating }]
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { mountScopeBar, periodRange, downloadCsv } from '../../components/scopeBar.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { icon } from '../../components/icons.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatNumber, toIsoDate } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'pt' });
const $ = (id) => document.getElementById(id);
const tx = (key, values) => t(`management.pt.${key}`, values);

const MOCK = {
  report: [{ trainer: { trainerId: 4, fullName: 'Olivia Bennett' }, sessionsTaught: 3, averageRating: 5, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 2 } }],
  ratings: [{ appointmentId: 1030, date: toIsoDate(), trainer: { fullName: 'Olivia Bennett' }, member: { fullName: 'Adam Nelson' }, rating: 5 }],
};

const stars = (n) => el('span', { class: 'stars', 'aria-label': tx('starsLabel', { n }) }, '★'.repeat(n) + '☆'.repeat(5 - n));
let lastData = null;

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

const ratingColumns = [
  { key: 'session', label: tx('cols.session'), render: (r) => [el('b', {}, `BK-${r.appointmentId}`), el('small', {}, `${formatDate(r.date)} · ${r.member?.fullName || '—'}`)] },
  { key: 'pt', label: tx('cols.pt'), render: (r) => r.trainer?.fullName || '—' },
  { key: 'rating', label: tx('cols.rating'), render: (r) => stars(r.rating) },
];

const analysisColumns = [
  { key: 'pt', label: tx('cols.pt'), render: (r) => r.trainer?.fullName || '—' },
  { key: 'taught', label: tx('cols.taught'), align: 'num', render: (r) => formatNumber(r.sessionsTaught) },
  { key: 'avg', label: tx('cols.average'), align: 'num', render: (r) => (r.averageRating == null ? tx('noReviewsYet') : `${Number(r.averageRating).toFixed(1)} ★`) },
  { key: 'dist', label: tx('cols.distribution'), render: (r) => [5, 4, 3, 2, 1].map((s) => r.distribution?.[s] ?? 0).join(' · ') },
];

async function load(state) {
  const range = periodRange(state.period);
  const query = { from: range.from, to: range.to, ...(state.branchId ? { branchId: state.branchId } : {}) };
  renderTableLoading($('ratings'), ratingColumns, 3);
  renderTableLoading($('analysis'), analysisColumns, 3);
  try {
    const { report, ratings } = ctx.session.mock
      ? MOCK
      : await Promise.all([
        api.get('/reports/pt-ratings', { query }),
        api.get('/pt-ratings', { query: { ...query, pageSize: 100 } }),
      ]).then(([r, list]) => ({ report: r || [], ratings: list || [] }));

    const taught = report.reduce((s, r) => s + (r.sessionsTaught || 0), 0);
    const count = report.reduce((s, r) => s + [1, 2, 3, 4, 5].reduce((n, k) => n + (r.distribution?.[k] || 0), 0), 0);
    const sum = report.reduce((s, r) => s + [1, 2, 3, 4, 5].reduce((n, k) => n + k * (r.distribution?.[k] || 0), 0), 0);
    const five = report.reduce((s, r) => s + (r.distribution?.[5] || 0), 0);
    replaceChildren($('kpis'), [
      metric('star', tx('kpiAverage'), count ? `${(sum / count).toFixed(1)} / 5` : '—', tx('kpiAverageHint')),
      metric('dumbbell', tx('kpiTaught'), formatNumber(taught), tx('kpiTaughtHint', { period: range.label })),
      metric('message', tx('kpiCount'), formatNumber(count), tx('kpiCountHint')),
      metric('star', tx('kpiFive'), formatNumber(five), tx('kpiFiveHint')),
    ]);
    renderTable($('ratings'), ratingColumns, ratings, { emptyText: tx('noRatings') });
    renderTable($('analysis'), analysisColumns, report, { emptyText: tx('noRatings') });
    lastData = { report, ratings, label: range.label };
  } catch (err) {
    showError(err);
    renderTable($('ratings'), ratingColumns, [], { emptyText: tx('loadError') });
    renderTable($('analysis'), analysisColumns, [], { emptyText: tx('loadError') });
  }
}

function exportCsv() {
  if (!lastData) return;
  downloadCsv(`fitlife-pt-ratings-${toIsoDate()}.csv`, [
    [tx('analysis'), lastData.label],
    [tx('cols.pt'), tx('cols.taught'), tx('cols.average'), '5★', '4★', '3★', '2★', '1★'],
    ...lastData.report.map((r) => [r.trainer?.fullName, r.sessionsTaught, r.averageRating ?? '', ...[5, 4, 3, 2, 1].map((s) => r.distribution?.[s] ?? 0)]),
  ]);
}

if (ctx) {
  mountScopeBar({ user: ctx.user, mock: ctx.session.mock, onChange: load, onExport: exportCsv });
}
