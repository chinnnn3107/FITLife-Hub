/**
 * Scope bar of the management screens (UI/UX Prototype .admin-bar): role badge, branch select
 * (Admin: any branch or all; Branch Manager: own branch, locked), period Ngày / Tháng / Quý / Năm,
 * and an optional "Xuất CSV" button. Also fills the page head eyebrow and the scope badge.
 *
 *   const scope = mountScopeBar({ user, mock, onChange: (state) => load(state), onExport, periods: true });
 *   scope.state      -> { branchId: '' | '12', period: 'month' }
 *   scope.range()    -> { from, to, granularity, label }  (current period, today included)
 *   scope.branches   -> [{ branchId, branchName, ... }] once loaded
 *
 * The page needs: #eyebrow, #scope-badge and an empty <form class="scope-bar" id="scope"></form>.
 */
import { api } from '../api/apiClient.js';
import { ROLES } from '../config.js';
import { el, replaceChildren } from '../utils/dom.js';
import { toIsoDate } from '../utils/format.js';
import { showError } from '../utils/errorDisplay.js';
import { t } from '../i18n/index.js';

const PERIODS = ['day', 'month', 'quarter', 'year'];
const tx = (key, values) => t(`management.scope.${key}`, values);

export function periodRange(kind) {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();
  let from;
  let granularity = 'MONTH';
  let label;
  if (kind === 'day') {
    from = today;
    granularity = 'DAY';
    label = tx('periods.day');
  } else if (kind === 'quarter') {
    from = new Date(y, m - (m % 3), 1);
    label = tx('quarterLabel', { q: Math.floor(m / 3) + 1, year: y });
  } else if (kind === 'year') {
    from = new Date(y, 0, 1);
    label = String(y);
  } else {
    from = new Date(y, m, 1);
    granularity = 'DAY';
    label = tx('monthLabel', { month: `${m + 1}/${y}` });
  }
  return { from: toIsoDate(from), to: toIsoDate(today), granularity, label };
}

export function mountScopeBar({ user, mock = false, mockBranches = [], onChange, onExport, periods = true }) {
  const isAdmin = user.role === ROLES.ADMIN;
  const state = { branchId: isAdmin ? '' : String(user.branchId ?? ''), period: 'month' };
  const api_ = { state, branches: [], range: () => periodRange(state.period) };

  const eyebrow = document.getElementById('eyebrow');
  if (eyebrow) eyebrow.textContent = tx('eyebrow', { role: t(`roles.${user.role}`), branch: user.branchName || tx('allBranches') });

  const select = el('select', { class: 'field__select', id: 'scope-branch', 'aria-label': tx('branch'), disabled: !isAdmin },
    el('option', { value: '' }, tx('allBranches')));
  const seg = el(
    'div',
    { class: 'seg', role: 'group', 'aria-label': tx('period') },
    PERIODS.map((p) => el('button', { type: 'button', 'data-period': p, 'aria-pressed': String(p === state.period) }, tx(`periods.${p}`))),
  );

  const badge = document.getElementById('scope-badge');
  const setBadge = () => {
    if (!badge) return;
    const name = select.selectedOptions[0]?.textContent;
    badge.textContent = state.branchId ? tx('scopeBranch', { branch: name }) : tx('scopeAll');
  };

  replaceChildren(
    document.getElementById('scope'),
    el('div', { class: 'scope-bar__group' }, el('span', { class: 'scope-bar__label' }, tx('role')), el('span', { class: 'badge badge--warning' }, isAdmin ? tx('roleAdmin') : tx('roleManager'))),
    el('div', { class: 'scope-bar__group' }, el('label', { class: 'scope-bar__label', for: 'scope-branch' }, tx('branch')), select),
    periods ? el('div', { class: 'scope-bar__group' }, el('span', { class: 'scope-bar__label' }, tx('period')), seg) : null,
    el('span', { class: 'scope-bar__spacer' }),
    onExport ? el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: onExport }, tx('export')) : null,
  );

  select.addEventListener('change', () => {
    state.branchId = select.value;
    setBadge();
    onChange(state);
  });
  seg.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-period]');
    if (!button) return;
    state.period = button.dataset.period;
    seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    onChange(state);
  });

  (async () => {
    try {
      api_.branches = mock ? mockBranches : (await api.get('/branches', { auth: false })) || [];
      select.append(...api_.branches.map((b) => el('option', { value: String(b.branchId) }, b.branchName ?? b.name)));
    } catch (err) {
      showError(err);
    }
    select.value = state.branchId;
    setBadge();
    onChange(state);
  })();

  return api_;
}

/** Download rows as a UTF-8 CSV (Excel opens it with the Vietnamese letters intact). */
export function downloadCsv(filename, rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blob = new Blob([`﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const link = el('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}
