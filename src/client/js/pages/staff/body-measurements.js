/**
 * pages/staff/body-measurements.html - the Receptionist records and corrects the body measurements of a member (UC 2.50).
 *   1. Find the member by phone number (exact) or by name, and select one.
 *   2. Record the measurement of today: weight and height are required, the others optional. One measurement a day:
 *      a second one gets 409 ALREADY_MEASURED_TODAY, and the wrong values are corrected in the history instead.
 *   3. The history shows the BMI; a row can be corrected (weight, height, waist, body fat, muscle mass). The date never changes.
 * Only the Receptionist records or corrects a measurement (API Contract v1.2, Section 4.14); a PT has no access.
 * API: GET /members?phone= or ?q= , GET | POST /members/{id}/body-measurements, PATCH /members/{id}/body-measurements/{date}.
 */
import { mountShell } from '../../layout/shell.js';
import { memberData } from '../../api/memberData.js';
import { toast } from '../../components/toast.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { rowButton, rowActions, formDialog } from '../../components/groupSession.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { clearErrorOnInput, clearFieldErrors, serializeForm, setLoading } from '../../utils/form.js';
import { formatDate, formatNumber } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'body-measurements' });
const $ = (id) => document.getElementById(id);
const label = (key, params) => t(`memberData.body.${key}`, params);
const state = { member: null };

const VALUES = ['weight', 'height', 'waistSize', 'bodyFatPercent', 'muscleMass'];
const OPTIONAL = ['waistSize', 'bodyFatPercent', 'muscleMass'];
const number = (value) => (value === null || value === undefined ? '—' : formatNumber(value));

// ---------- 1. Find a member ----------

const resultColumns = [
  { key: 'name', label: label('resultCols.member'), render: (m) => el('b', {}, m.fullName) },
  { key: 'phone', label: label('resultCols.phone'), render: (m) => el('span', { class: 'u-mono' }, m.phoneNumber) },
  { key: 'tier', label: label('resultCols.tier'), render: (m) => m.tier?.tierName || '—' },
  { key: 'pick', label: '', align: 'actions', render: (m) => rowActions(rowButton(label('pick'), () => selectMember(m), 'primary')) },
];

/** A phone number is looked up exactly; anything else is part of the name. */
function searchFilters(text) {
  return /^\+?\d{9,15}$/.test(text) ? { phone: text } : { q: text };
}

async function search(event) {
  event.preventDefault();
  const text = $('query').value.trim();
  if (!text) return;
  const table = $('results');
  table.hidden = false;
  renderTableLoading(table, resultColumns, 3);
  try {
    const result = await memberData.findMembers({ ...searchFilters(text), pageSize: 10 });
    renderTable(table, resultColumns, result.data || [], { emptyText: label('noResult') });
  } catch (err) {
    showError(err);
    renderTable(table, resultColumns, [], { emptyText: label('noResult') });
  }
}

async function selectMember(member) {
  state.member = member;
  $('results').hidden = true;
  $('record-card').hidden = false;
  $('history-card').hidden = false;
  replaceChildren($('member-line'), el('b', {}, member.fullName), el('span', { class: 'u-mono' }, member.phoneNumber), el('span', {}, member.tier?.tierName || ''));
  $('record').reset();
  clearFieldErrors($('record'));
  await loadHistory();
}

// ---------- 2. Record today ----------

/** Form values -> body: required numbers, and an optional value left empty is not sent. */
function recordBody(form) {
  const data = serializeForm(form);
  const body = { weight: data.weight, height: data.height };
  for (const key of OPTIONAL) if (data[key] !== null && data[key] !== undefined) body[key] = data[key];
  return body;
}

async function record(event) {
  event.preventDefault();
  if (!state.member) {
    toast.info(label('noMember'));
    return;
  }
  const form = event.currentTarget;
  clearFieldErrors(form);
  const button = $('record-save');
  setLoading(button, true);
  try {
    const m = await memberData.recordMeasurement(state.member.memberId, recordBody(form));
    toast.success(label('recorded', { bmi: formatNumber(m.bmi) }));
    form.reset();
    await loadHistory();
  } catch (err) {
    showError(err, { form });
    await loadHistory(); // after ALREADY_MEASURED_TODAY the measurement of today is in the history, ready to correct
  } finally {
    setLoading(button, false);
  }
}

// ---------- 3. History and corrections ----------

const historyColumns = [
  { key: 'date', label: label('cols.date'), render: (m) => el('span', { class: 'group-nowrap' }, formatDate(m.measureDate)) },
  { key: 'weight', label: label('cols.weight'), render: (m) => number(m.weight) },
  { key: 'height', label: label('cols.height'), render: (m) => number(m.height) },
  { key: 'waistSize', label: label('cols.waistSize'), render: (m) => number(m.waistSize) },
  { key: 'bodyFatPercent', label: label('cols.bodyFatPercent'), render: (m) => number(m.bodyFatPercent) },
  { key: 'muscleMass', label: label('cols.muscleMass'), render: (m) => number(m.muscleMass) },
  { key: 'bmi', label: label('cols.bmi'), render: (m) => el('b', {}, number(m.bmi)) },
  { key: 'actions', label: '', align: 'actions', render: (m) => rowActions(rowButton(label('edit'), () => correct(m))) },
];

async function loadHistory() {
  const table = $('history');
  renderTableLoading(table, historyColumns, 3);
  try {
    const rows = (await memberData.measurements(state.member.memberId)) || [];
    renderTable(table, historyColumns, [...rows].reverse(), { emptyText: label('empty') });
  } catch (err) {
    showError(err);
    renderTable(table, historyColumns, [], { emptyText: label('loadError') });
  }
}

/** Only the values that changed are sent; an optional value emptied in the dialog is cleared (null). */
async function correct(measurement) {
  const v = await formDialog({
    title: label('editTitle', { date: formatDate(measurement.measureDate) }),
    confirmText: t('common.confirm'),
    fields: VALUES.map((name) => ({
      name,
      label: label(`fields.${name}`),
      type: 'number',
      value: measurement[name] === null ? '' : String(measurement[name]),
      required: !OPTIONAL.includes(name),
      min: name === 'bodyFatPercent' ? 0 : 0.01,
      max: name === 'bodyFatPercent' ? 100 : 999.99,
      step: 0.01, // B046: without it the browser accepts only 0.01, 1.01, 2.01...
    })),
  });
  if (!v) return;
  const body = {};
  for (const name of VALUES) {
    const next = v[name] === '' ? null : Number(v[name]);
    if (next !== measurement[name]) body[name] = next;
  }
  if (Object.keys(body).length === 0) return;
  try {
    await memberData.correctMeasurement(state.member.memberId, measurement.measureDate, body);
    toast.success(label('saved'));
  } catch (err) {
    showError(err);
  }
  await loadHistory();
}

function setup() {
  $('search').addEventListener('submit', search);
  const form = $('record');
  clearErrorOnInput(form);
  form.addEventListener('submit', record);
}

if (ctx) setup();
