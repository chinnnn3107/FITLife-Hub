/**
 * pages/management/booking-requests.html - "Yêu cầu đặt PT" (UC 2.47 AF3, AF4; REQ-04 to REQ-06).
 *   Branch Manager: the requests of their branch and the requests with no branch (the server filters them).
 *   Admin: every request.
 *   Card 1 counts the Pending requests that have not started, per branch, date and slot.
 *   Card 2 lists the requests; the selected Pending ones are closed (POST /pt-booking-requests/{id}/close).
 *   A Pending request whose slot has started is shown as expired; its stored status stays Pending (REQ-06).
 * API (Contract v1.2, Table 17): GET /pt-booking-requests, POST /pt-booking-requests/{id}/close.
 */
import { mountShell } from '../../layout/shell.js';
import { ptBooking } from '../../api/ptBooking.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { badge } from '../../components/badge.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { el } from '../../utils/dom.js';
import { formatDate, toIsoDate, addDays } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'booking-requests' });
const $ = (id) => document.getElementById(id);
const label = (key, params) => t(`management.bookingRequests.${key}`, params);

const PAGE_SIZE = 100; // the largest page of the API
const selected = new Set(); // ids of the checked requests
let requests = [];

const branchText = (r) => (r.branch ? r.branch.branchName : label('anyBranch'));
const slotText = (r) => `${r.timeSlot.startTime} – ${r.timeSlot.endTime}`;
const canClose = (r) => r.status === 'PENDING';

function statusOf(r) {
  if (r.status === 'CLOSED') return badge(label('closed'), 'neutral');
  if (r.isExpired) return badge(label('expired'), 'warning');
  return badge(t('status.PENDING'), 'info');
}

// Every page of the list for the filters.
async function loadAll(query) {
  const rows = [];
  for (let page = 1; ; page++) {
    const result = await ptBooking.listRequests({ ...query, page, pageSize: PAGE_SIZE });
    rows.push(...(result.data || []));
    const total = result.meta ? result.meta.totalItems : rows.length;
    if (rows.length >= total || !result.data || result.data.length === 0) return rows;
  }
}

/** Pending, not started requests grouped by branch, date and slot. */
function countPerSlot(rows) {
  const groups = new Map();
  for (const r of rows) {
    if (r.status !== 'PENDING' || r.isExpired) continue;
    const key = `${r.branch ? r.branch.branchId : 0}|${r.requestedDate}|${r.timeSlot.timeSlotId}`;
    if (!groups.has(key)) groups.set(key, { ...r, count: 0 });
    groups.get(key).count += 1;
  }
  return [...groups.values()];
}

const countColumns = [
  { key: 'branch', label: label('cols.branch'), render: branchText },
  { key: 'date', label: label('cols.date'), render: (r) => formatDate(r.requestedDate) },
  { key: 'slot', label: label('cols.slot'), render: (r) => el('span', { class: 'u-mono' }, slotText(r)) },
  { key: 'count', label: label('cols.count'), align: 'num', render: (r) => String(r.count) },
];

function checkbox(r) {
  if (!canClose(r)) return '';
  return el('input', {
    type: 'checkbox',
    'aria-label': label('select', { member: r.member.fullName }),
    checked: selected.has(r.requestId),
    onChange: (e) => {
      if (e.target.checked) selected.add(r.requestId);
      else selected.delete(r.requestId);
      $('close-selected').disabled = selected.size === 0;
    },
  });
}

const listColumns = [
  { key: 'pick', label: label('cols.pick'), render: checkbox },
  { key: 'member', label: label('cols.member'), render: (r) => r.member.fullName },
  { key: 'branch', label: label('cols.branch'), render: branchText },
  { key: 'date', label: label('cols.date'), render: (r) => formatDate(r.requestedDate) },
  { key: 'slot', label: label('cols.slot'), render: (r) => el('span', { class: 'u-mono' }, slotText(r)) },
  { key: 'status', label: label('cols.status'), render: statusOf },
];

function filters() {
  const query = {};
  if ($('f-status').value) query.status = $('f-status').value;
  if ($('f-from').value) query.from = $('f-from').value;
  if ($('f-to').value) query.to = $('f-to').value;
  return query;
}

async function load() {
  selected.clear();
  $('close-selected').disabled = true;
  renderTableLoading($('counts'), countColumns, 3);
  renderTableLoading($('requests'), listColumns, 5);
  try {
    requests = await loadAll(filters());
  } catch (err) {
    requests = [];
    showError(err);
  }
  renderTable($('counts'), countColumns, countPerSlot(requests), { emptyText: label('noCounts') });
  renderTable($('requests'), listColumns, requests, { emptyText: label('empty') });
}

async function closeSelected() {
  const ids = [...selected];
  const ok = await confirmDialog({
    title: label('closeTitle'),
    message: label('closeText', { count: ids.length }),
    confirmText: label('closeSelected'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!ok) return;
  let closed = 0;
  for (const id of ids) {
    try {
      await ptBooking.closeRequest(id);
      closed += 1;
    } catch (err) {
      showError(err);
    }
  }
  if (closed > 0) toast.success(label('closedDone', { count: closed }));
  await load();
}

function setup() {
  // Last week to the future: the expired requests of the last days stay visible (AF4).
  $('f-from').value = toIsoDate(addDays(new Date(), -7));
  $('filters').addEventListener('change', load);
  $('filters').addEventListener('submit', (e) => e.preventDefault());
  $('close-selected').addEventListener('click', closeSelected);
  return load();
}

if (ctx) setup();
