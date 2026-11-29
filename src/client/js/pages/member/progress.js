/**
 * pages/member/progress.html - the member's body progress (UC 2.51): the latest values as tiles, and the history of the
 * measurements with the BMI and the change since the first measurement. The measurements are recorded by the Receptionist.
 * API (Contract v1.2, Section 4.14): GET /members/me/body-measurements?from=&to= (oldest first).
 * The BMI and the change come from the server; the change is always measured from the first measurement of the member.
 */
import { mountShell } from '../../layout/shell.js';
import { memberData } from '../../api/memberData.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatNumber } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { icon } from '../../components/icons.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'member', active: 'progress' });
const $ = (id) => document.getElementById(id);
const label = (key, params) => t(`memberData.progress.${key}`, params);

// The four KPI tiles of the prototype (waist size stays in the history table).
const STATS = [
  { key: 'weight', unit: ' kg', icon: 'chart' },
  { key: 'bmi', unit: '', icon: 'user' },
  { key: 'bodyFatPercent', unit: ' %', icon: 'chart' },
  { key: 'muscleMass', unit: ' kg', icon: 'dumbbell' },
];

const number = (value) => (value === null || value === undefined ? '—' : formatNumber(value));
const signed = (value) => (value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${formatNumber(value)}`);

/** "−2,5 kg / −0,8" for a measurement after the first one. */
function changeText(m) {
  if (!m.changeSinceFirst) return '—';
  return `${signed(m.changeSinceFirst.weight)} / ${signed(m.changeSinceFirst.bmi)}`;
}

const columns = [
  { key: 'date', label: label('cols.date'), render: (m) => el('span', { class: 'group-nowrap' }, formatDate(m.measureDate)) },
  { key: 'weight', label: label('cols.weight'), render: (m) => number(m.weight) },
  { key: 'height', label: label('cols.height'), render: (m) => number(m.height) },
  { key: 'waistSize', label: label('cols.waistSize'), render: (m) => number(m.waistSize) },
  { key: 'bodyFatPercent', label: label('cols.bodyFatPercent'), render: (m) => number(m.bodyFatPercent) },
  { key: 'muscleMass', label: label('cols.muscleMass'), render: (m) => number(m.muscleMass) },
  { key: 'bmi', label: label('cols.bmi'), render: (m) => el('b', {}, number(m.bmi)) },
  { key: 'change', label: label('cols.change'), render: (m) => el('span', { class: 'u-mono group-nowrap' }, changeText(m)) },
];

/** The tiles show the latest measurement of the whole history, not of the filtered period. */
function renderLatest(latest) {
  $('latest-title').textContent = latest ? label('latest', { date: formatDate(latest.measureDate) }) : label('noLatest');
  replaceChildren(
    $('stats'),
    latest
      ? STATS.map(({ key, unit, icon: iconName }) =>
          el(
            'div',
            { class: 'stat' },
            el('span', { class: 'stat__icon' }, icon(iconName)),
            el('span', { class: 'stat__label' }, label(`stats.${key}`)),
            el('strong', { class: 'stat__value' }, latest[key] == null ? '—' : number(latest[key]) + unit),
            el('span', { class: 'stat__meta' }, (key === 'weight' || key === 'bmi') && latest.changeSinceFirst ? label('sinceFirst', { change: signed(latest.changeSinceFirst[key]) }) : formatDate(latest.measureDate)),
          ),
        )
      : [],
  );
}

/** Weight of the last six measurements as horizontal bars (prototype "Xu hướng cân nặng", .dist). */
function renderTrend(history) {
  const points = history.filter((m) => m.weight != null).slice(-6);
  const max = Math.max(...points.map((m) => m.weight), 1);
  replaceChildren(
    $('trend'),
    points.length
      ? points.map((m) =>
          el(
            'div',
            { class: 'dist-row' },
            el('span', {}, formatDate(m.measureDate)),
            el('div', { class: 'dist-bar' }, el('i', { style: `width:${Math.round((m.weight / max) * 100)}%` })),
            el('b', {}, `${number(m.weight)} kg`),
          ),
        )
      : el('p', { class: 'u-muted u-small' }, label('empty')),
  );
}

async function load() {
  const table = $('history');
  renderTableLoading(table, columns, 4);
  const query = {};
  if ($('from').value) query.from = $('from').value;
  if ($('to').value) query.to = $('to').value;
  try {
    const [rows, all] = await Promise.all([memberData.measurements('me', query), Object.keys(query).length ? memberData.measurements('me') : null]);
    const list = rows || [];
    const history = all || list;
    renderLatest(history[history.length - 1] || null);
    renderTrend(history);
    // Newest first in the table; the server answers oldest first.
    renderTable(table, columns, [...list].reverse(), { emptyText: label('empty') });
  } catch (err) {
    showError(err);
    renderTable(table, columns, [], { emptyText: label('loadError') });
  }
}

function setup() {
  $('period').addEventListener('submit', (event) => {
    event.preventDefault();
    load();
  });
  $('reset').addEventListener('click', () => {
    $('period').reset();
    load();
  });
  return load();
}

if (ctx) setup();
