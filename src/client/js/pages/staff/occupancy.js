/**
 * pages/staff/occupancy.html - "Mật độ & lịch sử check-in" of the Receptionist (UI/UX Prototype, UC 2.22).
 * API (Contract v1.2): GET /branches (public, with live occupancy of every branch),
 *                      GET /check-ins?from&to&timeSlotId&memberId&status&pageSize (the Receptionist's own branch),
 *                      GET /time-slots, GET /members?q (member filter).
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { statusBadge } from '../../components/badge.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatTime, toIsoDate } from '../../utils/format.js';
import { formatMemberCode, parseScan } from '../../utils/memberCode.js';
import { showError } from '../../utils/errorDisplay.js';
import { t, hasKey } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'staff', active: 'occupancy' });
const $ = (id) => document.getElementById(id);
const tx = (key, values) => t(`staff.occupancy.${key}`, values);

const MOCK = {
  branches: [{ branchId: 1, branchName: 'FITLife District 1', occupancy: { currentCount: 43, maxCapacity: 80, occupancyRate: 53.8, crowdLevel: 'MEDIUM' } }],
  log: [{ checkInId: 1, checkInTime: `${toIsoDate()}T10:40:00`, checkOutTime: null, status: 'IN_GYM', member: { memberId: 202, fullName: 'Lê Thu Trang' }, branchName: 'FITLife District 1' }],
};

const columns = [
  { key: 'time', label: tx('cols.time'), render: (c) => [el('b', {}, formatTime(c.checkInTime)), el('small', {}, formatDate(c.checkInTime))] },
  { key: 'member', label: tx('cols.member'), render: (c) => [el('b', {}, c.member?.fullName || '—'), el('small', {}, formatMemberCode(c.member?.memberId ?? c.memberId))] },
  { key: 'branch', label: tx('cols.branch'), render: (c) => c.branchName || c.branch?.branchName || ctx.user.branchName || '—' },
  { key: 'out', label: tx('cols.out'), render: (c) => (c.checkOutTime ? formatTime(c.checkOutTime) : '—') },
  { key: 'status', label: tx('cols.status'), render: (c) => statusBadge(c.status || (c.checkOutTime ? 'CHECKED_OUT' : 'IN_GYM')) },
];

function renderOccupancy(branches) {
  replaceChildren(
    $('occupancy'),
    branches.filter((b) => b.occupancy).map((b) => {
      const o = b.occupancy;
      const rate = Math.round(o.occupancyRate ?? (o.currentCount / o.maxCapacity) * 100);
      const level = hasKey(`member.home.crowd.${o.crowdLevel}`) ? t(`member.home.crowd.${o.crowdLevel}`) : '';
      return el(
        'div',
        { class: 'occupancy' },
        el('div', { class: 'mb-between' }, el('b', {}, b.branchName), el('span', { class: 'tiny' }, `${o.currentCount}/${o.maxCapacity} · ${rate}%`)),
        el('div', { class: `mb-bar${rate >= 75 ? ' warn' : ''}` }, el('i', { style: `width:${Math.min(100, rate)}%` })),
        el('span', { class: 'tiny' }, level),
      );
    }),
  );
}

// UC 2.22: the log of the branch for a period (one day when from = to), a time slot and / or a member.
function filters() {
  const from = $('from').value || toIsoDate();
  const to = $('to').value || from;
  return { from, to, timeSlotId: $('slot').value, memberId: $('member').value, status: $('status').value };
}

function subtitle(f) {
  const period = f.from === f.to ? formatDate(f.from) : `${formatDate(f.from)} – ${formatDate(f.to)}`;
  const parts = [period];
  if (f.timeSlotId) parts.push($('slot').selectedOptions[0]?.textContent || '');
  if (f.memberId) parts.push($('member').selectedOptions[0]?.textContent || '');
  return tx('logSub', { branch: ctx.user.branchName || '—', date: parts.filter(Boolean).join(' · ') });
}

function showToError(text) {
  $('to-error').textContent = text || '';
  $('to-error').hidden = !text;
  $('to').toggleAttribute('aria-invalid', Boolean(text));
}

async function loadLog() {
  const f = filters();
  showToError('');
  if (f.from > f.to) {
    showToError(tx('periodInvalid')); // the API answers 422 on "to" too
    renderTable($('log'), columns, [], { emptyText: tx('empty') });
    return;
  }
  $('log-sub').textContent = subtitle(f);
  renderTableLoading($('log'), columns, 4);
  try {
    const query = { from: f.from, to: f.to, pageSize: 100 };
    if (f.timeSlotId) query.timeSlotId = f.timeSlotId;
    if (f.memberId) query.memberId = f.memberId;
    if (f.status) query.status = f.status;
    const list = ctx.session.mock ? MOCK.log : await api.get('/check-ins', { query });
    renderTable($('log'), columns, list || [], { emptyText: tx('empty') });
  } catch (err) {
    showError(err);
    renderTable($('log'), columns, [], { emptyText: tx('loadError') });
  }
}

async function loadSlots() {
  if (ctx.session.mock) return;
  try {
    const slots = (await api.get('/time-slots')) || [];
    $('slot').append(...slots.map((s) => el('option', { value: s.timeSlotId }, `${s.startTime} – ${s.endTime}`)));
  } catch (err) {
    showError(err);
  }
}

/** Fills the member select with the members matching a code, a phone number or a name. */
async function findMembers() {
  const text = $('member-q').value.trim();
  const keep = el('option', { value: '' }, tx('allMembers'));
  if (!text) {
    replaceChildren($('member'), keep);
    return;
  }
  const scan = parseScan(text);
  try {
    const query = scan?.memberId ? { memberId: scan.memberId } : scan?.phone ? { phone: scan.phone } : { q: text };
    const matches = ctx.session.mock ? [] : (await api.get('/members', { query: { ...query, pageSize: 20 } })) || [];
    replaceChildren(
      $('member'),
      keep,
      matches.map((m) => el('option', { value: m.memberId }, `${m.fullName} · ${formatMemberCode(m.memberId)}`)),
    );
    if (matches.length) $('member').value = String(matches[0].memberId);
    else toastNoMember();
  } catch (err) {
    showError(err);
  }
}

function toastNoMember() {
  $('member-q').setCustomValidity(tx('noMember'));
  $('member-q').reportValidity();
  $('member-q').addEventListener('input', () => $('member-q').setCustomValidity(''), { once: true });
}

function resetFilters() {
  $('from').value = toIsoDate();
  $('to').value = toIsoDate();
  $('slot').value = '';
  $('status').value = '';
  $('member-q').value = '';
  replaceChildren($('member'), el('option', { value: '' }, tx('allMembers')));
  loadLog();
}

if (ctx) {
  $('eyebrow').textContent = tx('eyebrow', { branch: ctx.user.branchName || '—' });
  $('from').value = toIsoDate();
  $('to').value = toIsoDate();
  $('log-filters').addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('member-q').value.trim() && !$('member').value) await findMembers();
    loadLog();
  });
  ['from', 'to', 'slot', 'member', 'status'].forEach((id) => $(id).addEventListener('change', loadLog));
  $('member-q').addEventListener('change', async () => {
    await findMembers();
    loadLog();
  });
  $('reset').addEventListener('click', resetFilters);
  (ctx.session.mock ? Promise.resolve(MOCK.branches) : api.get('/branches', { auth: false }))
    .then((b) => renderOccupancy(b || []))
    .catch(showError);
  loadSlots().then(loadLog);
}
