/**
 * "Hội viên" of the management portal (UI/UX Prototype, UC 2.1, 2.5, 2.14): member accounts with tier,
 * account status, profile editing and the member's PT history.
 * Endpoints (API Contract v1.2):
 *   GET /members?q&page&pageSize           -> [{ memberId, fullName, phoneNumber, accountStatus, tier }]
 *   GET /members/{id}, PATCH /members/{id}  -> profile (fullName, phoneNumber, email, nationalId, gender, dateOfBirth)
 *   GET /pt-appointments?memberId           -> PT history (Branch Manager: own branch)
 *   PATCH /accounts/{accountId}/status      -> the Admin locks or unlocks the account (UC 2.5, alt. flow 4)
 * Members belong to the whole chain; the branch select only scopes the PT history.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { api } from '../../api/apiClient.js';
import { confirmDialog } from '../../components/modal.js';
import { mountScopeBar, downloadCsv } from '../../components/scopeBar.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { badge, statusBadge } from '../../components/badge.js';
import { icon } from '../../components/icons.js';
import { formDialog } from '../../components/groupSession.js';
import { toast } from '../../components/toast.js';
import { tierLabel } from '../../components/rewards.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatNumber, toIsoDate } from '../../utils/format.js';
import { formatMemberCode } from '../../utils/memberCode.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'members' });
const $ = (id) => document.getElementById(id);
const tx = (key, values) => t(`management.members.${key}`, values);

const MOCK = [
  { memberId: 1, accountId: 11, fullName: 'Adam Nelson', phoneNumber: '0901234567', accountStatus: 'ACTIVE', tier: { tierName: 'PLATINUM' } },
  { memberId: 2, accountId: 12, fullName: 'Betty Thompson', phoneNumber: '0912345678', accountStatus: 'ACTIVE', tier: { tierName: 'GOLD' } },
  { memberId: 3, accountId: 13, fullName: 'Peter Lewis', phoneNumber: '0987654321', accountStatus: 'DISABLED', tier: { tierName: 'SILVER' } },
];

const TIER_VARIANT = { GOLD: 'warning', PLATINUM: 'info' };
const tierKey = (m) => String(m.tier?.tierName || '').toUpperCase();

let scope;
let page = 1;
let query = '';
let rows = [];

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

async function editProfile(member) {
  try {
    const profile = ctx.session.mock ? member : await api.get(`/members/${member.memberId}`);
    const dob = profile.dateOfBirth ? String(profile.dateOfBirth).slice(0, 10) : '';
    const values = await formDialog({
      title: tx('editTitle', { name: profile.fullName }),
      confirmText: tx('save'),
      fields: [
        { name: 'fullName', label: tx('fields.fullName'), value: profile.fullName, required: true, maxlength: 100 },
        { name: 'phoneNumber', label: tx('fields.phoneNumber'), value: profile.phoneNumber, required: true },
        { name: 'email', label: tx('fields.email'), type: 'email', value: profile.email ?? '' },
        { name: 'nationalId', label: tx('fields.nationalId'), value: profile.nationalId ?? '' },
        { name: 'dateOfBirth', label: tx('fields.dateOfBirth'), type: 'date', value: dob },
        {
          name: 'gender',
          label: tx('fields.gender'),
          type: 'select',
          value: profile.gender,
          options: [{ value: 'MALE', label: tx('genders.MALE') }, { value: 'FEMALE', label: tx('genders.FEMALE') }],
        },
      ],
    });
    if (!values) return;
    const before = { ...profile, dateOfBirth: dob };
    // Send only the fields that changed and are not empty.
    const body = Object.fromEntries(Object.entries(values).filter(([k, v]) => v && v !== String(before[k] ?? '')));
    if (!Object.keys(body).length) return;
    if (!ctx.session.mock) await api.patch(`/members/${member.memberId}`, { body });
    toast.success(tx('saved'));
    load();
  } catch (err) {
    showError(err);
  }
}

const historyColumns = [
  { key: 'date', label: tx('cols.date'), render: (a) => formatDate(a.date) },
  { key: 'time', label: tx('cols.time'), render: (a) => `${a.timeSlot?.startTime || ''} – ${a.timeSlot?.endTime || ''}` },
  { key: 'pt', label: tx('cols.pt'), render: (a) => a.trainer?.fullName || '—' },
  { key: 'branch', label: tx('cols.branch'), render: (a) => a.branch?.branchName || '—' },
  { key: 'status', label: tx('cols.status'), render: (a) => statusBadge(a.status) },
];

/** PT history of one member in a dialog. */
async function showHistory(member) {
  const table = el('table', { class: 'table' });
  renderTableLoading(table, historyColumns, 3);
  const dialog = el(
    'dialog',
    { class: 'modal modal--wide', 'aria-labelledby': 'history-title' },
    el(
      'form',
      { method: 'dialog', class: 'modal__panel' },
      el(
        'header',
        { class: 'modal__header' },
        el('h2', { class: 'modal__title', id: 'history-title' }, tx('historyTitle', { name: member.fullName })),
        el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'close', 'aria-label': t('common.close') }, icon('close')),
      ),
      el('div', { class: 'modal__body' }, el('div', { class: 'table-wrap' }, table)),
      el('footer', { class: 'modal__footer' }, el('button', { class: 'btn btn--primary', value: 'close' }, t('common.close'))),
    ),
  );
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  document.body.append(dialog);
  dialog.showModal();
  try {
    const scoped = scope.state.branchId ? { branchId: scope.state.branchId } : {};
    const list = ctx.session.mock ? [] : await api.get('/pt-appointments', { query: { memberId: member.memberId, ...scoped, pageSize: 50 } });
    renderTable(table, historyColumns, list || [], { emptyText: tx('noHistory') });
  } catch (err) {
    showError(err);
    renderTable(table, historyColumns, [], { emptyText: tx('noHistory') });
  }
}

// UC 2.5 alt. flow 4: "Khóa tài khoản hội viên" / "Mở khóa tài khoản" -> PATCH /accounts/{accountId}/status
// The purchased packages and appointments of the member are not changed.
async function toggleMember(member) {
  let newStatus = 'ACTIVE';
  let title = tx('unlockTitle');
  let note = tx('unlockNote');
  if (String(member.accountStatus).toUpperCase() === 'ACTIVE') {
    newStatus = 'DISABLED';
    title = tx('lockTitle');
    note = tx('lockNote');
  }
  const ok = await confirmDialog({
    title: title,
    message: member.fullName + ' · ' + formatMemberCode(member.memberId) + '. ' + note,
    confirmText: t('common.confirm'),
  });
  if (!ok) {
    return;
  }
  try {
    if (ctx.session.mock) {
      member.accountStatus = newStatus;
    } else {
      await api.patch('/accounts/' + member.accountId + '/status', { body: { status: newStatus } });
    }
    toast.success(tx('accountSaved'));
    load();
    loadKpis();
  } catch (err) {
    showError(err);
  }
}

function actionsCell(member) {
  const buttons = [
    el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => editProfile(member) }, tx('edit')),
    ' ',
    el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => showHistory(member) }, tx('history')),
  ];
  // Only the Admin locks or unlocks a member account (prototype: "Khóa" / "Mở khóa").
  if (ctx.user.role === ROLES.ADMIN) {
    let label = tx('unlock');
    if (String(member.accountStatus).toUpperCase() === 'ACTIVE') {
      label = tx('lock');
    }
    buttons.push(' ');
    buttons.push(el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => toggleMember(member) }, label));
  }
  return buttons;
}

const columns = [
  { key: 'account', label: tx('cols.account'), render: (m) => [el('b', {}, m.fullName), el('small', {}, `${formatMemberCode(m.memberId)} · ${m.phoneNumber || '—'}`)] },
  { key: 'role', label: tx('cols.role'), render: () => badge(t('roles.MEMBER'), 'info') },
  { key: 'tier', label: tx('cols.tier'), render: (m) => badge(tierLabel(m.tier), TIER_VARIANT[tierKey(m)] || 'neutral') },
  { key: 'status', label: tx('cols.status'), render: (m) => statusBadge(String(m.accountStatus || '').toUpperCase()) },
  { key: 'actions', label: tx('cols.actions'), align: 'actions', render: actionsCell },
];

/** The whole member list, for the KPI tiles (pages of 100). */
async function allMembers() {
  const first = await api.get('/members', { query: { page: 1, pageSize: 100 }, raw: true });
  const list = [...first.data];
  for (let p = 2; p <= (first.meta?.totalPages || 1); p += 1) {
    list.push(...(await api.get('/members', { query: { page: p, pageSize: 100 } })));
  }
  return list;
}

function renderKpis(all) {
  const status = (m) => String(m.accountStatus || '').toUpperCase();
  const tiers = { SILVER: 0, GOLD: 0, PLATINUM: 0 };
  all.forEach((m) => {
    if (tiers[tierKey(m)] !== undefined) tiers[tierKey(m)] += 1;
  });
  replaceChildren($('kpis'), [
    metric('users', tx('kpiActive'), formatNumber(all.filter((m) => status(m) === 'ACTIVE').length), tx('kpiActiveHint')),
    metric('user', tx('kpiTotal'), formatNumber(all.length), tx('kpiTotalHint')),
    metric('alert', tx('kpiLocked'), formatNumber(all.filter((m) => status(m) !== 'ACTIVE').length), tx('kpiLockedHint')),
    metric('star', tx('kpiTiers'), `${tiers.SILVER} / ${tiers.GOLD} / ${tiers.PLATINUM}`, tx('kpiTiersHint')),
  ]);
}

function renderPaging(totalPages) {
  const paging = $('paging');
  if (totalPages <= 1) {
    replaceChildren(paging);
    return;
  }
  const go = (delta) => () => {
    page += delta;
    load();
  };
  replaceChildren(
    paging,
    el('button', { class: 'btn btn--outline btn--sm', type: 'button', disabled: page <= 1, onClick: go(-1) }, tx('previous')),
    el('span', { class: 'u-small u-muted' }, `${page} / ${totalPages}`),
    el('button', { class: 'btn btn--outline btn--sm', type: 'button', disabled: page >= totalPages, onClick: go(1) }, tx('next')),
  );
}

async function load() {
  const table = $('members');
  renderTableLoading(table, columns, 5);
  try {
    let totalPages = 1;
    if (ctx.session.mock) {
      rows = MOCK.filter((m) => !query || m.fullName.toLowerCase().includes(query.toLowerCase()));
    } else {
      const res = await api.get('/members', { query: { page, pageSize: 20, ...(query ? { q: query } : {}) }, raw: true });
      rows = res.data;
      totalPages = res.meta?.totalPages || 1;
    }
    renderTable(table, columns, rows, { emptyText: tx('empty') });
    renderPaging(totalPages);
  } catch (err) {
    showError(err);
    renderTable(table, columns, [], { emptyText: tx('loadError') });
  }
}

function exportCsv() {
  downloadCsv(`fitlife-members-${toIsoDate()}.csv`, [
    [tx('cols.code'), tx('fields.fullName'), tx('fields.phoneNumber'), tx('cols.tier'), tx('cols.status')],
    ...rows.map((m) => [formatMemberCode(m.memberId), m.fullName, m.phoneNumber, tierLabel(m.tier), m.accountStatus]),
  ]);
}

function loadKpis() {
  if (ctx.session.mock) {
    renderKpis(MOCK);
    return;
  }
  allMembers().then(renderKpis).catch(showError);
}

if (ctx) {
  if (ctx.user.role === ROLES.ADMIN) {
    $('accounts-sub').textContent = tx('accountsSubAdmin');
  }
  let started = false;
  scope = mountScopeBar({
    user: ctx.user,
    mock: ctx.session.mock,
    periods: false,
    onExport: exportCsv,
    onChange: () => {
      // Members are chain-wide: the list loads once; the branch only scopes the PT history dialog.
      if (started) return;
      started = true;
      load();
      loadKpis();
    },
  });
  let timer;
  $('search').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      query = e.target.value.trim();
      page = 1;
      load();
    }, 300);
  });
}
