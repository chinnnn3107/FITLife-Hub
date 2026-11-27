/**
 * pages/staff/ratings.html - "Đánh giá từ hội viên" of the PT (UI/UX Prototype, UC 2.19).
 * API (Contract v1.2): GET /pt-ratings?from&to (a PT reads only their own ratings),
 *                      GET /pt-appointments?status=COMPLETED&from&to (sessions taught, meta.totalItems).
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { icon } from '../../components/icons.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatNumber, toIsoDate } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'ratings' });
const $ = (id) => document.getElementById(id);
const tx = (key, values) => t(`staff.ratings.${key}`, values);

const MOCK = [
  { appointmentId: 1030, date: toIsoDate(), member: { fullName: 'Adam Nelson' }, rating: 5 },
  { appointmentId: 1036, date: toIsoDate(), member: { fullName: 'Betty Thompson' }, rating: 4 },
];

const stars = (n) => el('span', { class: 'stars', 'aria-label': tx('starsLabel', { n }) }, '★'.repeat(n) + '☆'.repeat(5 - n));
const columns = [
  { key: 'session', label: tx('cols.session'), render: (r) => `BK-${r.appointmentId}` },
  { key: 'member', label: tx('cols.member'), render: (r) => r.member?.fullName || '—' },
  { key: 'date', label: tx('cols.date'), render: (r) => formatDate(r.date) },
  { key: 'rating', label: tx('cols.rating'), render: (r) => stars(r.rating) },
];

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

function monthRange(value) {
  const [y, m] = value.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${value}-01`, to: `${value}-${String(last).padStart(2, '0')}` };
}

async function load() {
  const range = monthRange($('month').value);
  renderTableLoading($('list'), columns, 3);
  try {
    const [ratings, taught] = ctx.session.mock
      ? [MOCK, 3]
      : await Promise.all([
        api.get('/pt-ratings', { query: { ...range, pageSize: 100 } }),
        api.get('/pt-appointments', { query: { ...range, status: 'COMPLETED', pageSize: 1 }, raw: true }).then((b) => b.meta?.totalItems ?? 0),
      ]);
    const list = ratings || [];
    const count = list.length;
    const avg = count ? list.reduce((s, r) => s + r.rating, 0) / count : null;
    replaceChildren($('kpis'), [
      metric('star', tx('kpiAverage'), avg === null ? '—' : `${avg.toFixed(1)} / 5`, tx('kpiAverageHint')),
      metric('dumbbell', tx('kpiTaught'), formatNumber(taught), tx('kpiTaughtHint')),
      metric('message', tx('kpiCount'), formatNumber(count), tx('kpiCountHint')),
    ]);
    const byStar = [5, 4, 3, 2, 1].map((s) => [s, list.filter((r) => r.rating === s).length]);
    replaceChildren(
      $('dist'),
      byStar.map(([s, n]) =>
        el('div', { class: 'dist-row' }, el('span', {}, `${s}★`), el('div', { class: 'dist-bar' }, el('i', { style: `width:${count ? Math.round((n / count) * 100) : 0}%` })), el('b', {}, String(n))),
      ),
    );
    renderTable($('list'), columns, list, { emptyText: tx('empty') });
  } catch (err) {
    showError(err);
    renderTable($('list'), columns, [], { emptyText: tx('loadError') });
  }
}

if (ctx) {
  $('eyebrow').textContent = tx('eyebrow', { name: ctx.user.fullName });
  const select = $('month');
  const now = new Date();
  for (let i = 0; i < 12; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    select.append(el('option', { value }, tx('monthLabel', { month: `${d.getMonth() + 1}/${d.getFullYear()}` })));
  }
  select.addEventListener('change', load);
  load();
}
