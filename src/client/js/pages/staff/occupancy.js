/**
 * pages/staff/occupancy.html - "Mật độ & lịch sử check-in" of the Receptionist (UI/UX Prototype, UC 2.22).
 * API (Contract v1.2): GET /branches (public, with live occupancy of every branch),
 *                      GET /check-ins?date&status&pageSize (the Receptionist's own branch).
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { statusBadge } from '../../components/badge.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatTime, toIsoDate } from '../../utils/format.js';
import { formatMemberCode } from '../../utils/memberCode.js';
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

async function loadLog() {
  const date = $('date').value || toIsoDate();
  const status = $('status').value;
  $('log-sub').textContent = tx('logSub', { branch: ctx.user.branchName || '—', date: formatDate(date) });
  renderTableLoading($('log'), columns, 4);
  try {
    const list = ctx.session.mock
      ? MOCK.log
      : await api.get('/check-ins', { query: { date, ...(status ? { status } : {}), pageSize: 100 } });
    renderTable($('log'), columns, list || [], { emptyText: tx('empty') });
  } catch (err) {
    showError(err);
    renderTable($('log'), columns, [], { emptyText: tx('loadError') });
  }
}

if (ctx) {
  $('eyebrow').textContent = tx('eyebrow', { branch: ctx.user.branchName || '—' });
  $('date').value = toIsoDate();
  $('date').addEventListener('change', loadLog);
  $('status').addEventListener('change', loadLog);
  (ctx.session.mock ? Promise.resolve(MOCK.branches) : api.get('/branches', { auth: false }))
    .then((b) => renderOccupancy(b || []))
    .catch(showError);
  loadLog();
}
