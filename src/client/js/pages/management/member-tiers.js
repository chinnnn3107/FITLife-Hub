/**
 * pages/management/member-tiers.html - "Hạng thành viên" of the management portal:
 *   Everyone in the portal: the tiers with the minimum yearly points, the discount and the number of members.
 *   Admin only (UC 2.40): add, edit and delete a tier. A tier that still has members cannot be deleted (409 TIER_HAS_MEMBERS).
 *   Higher tiers need more points and give a bigger discount; the server checks the order (409 DUPLICATE_VALUE, 422).
 * API (Contract v1.2, Table 21): GET | POST /member-tiers, PATCH | DELETE /member-tiers/{id}.
 * The tier of each member is set by the yearly loyalty job (UC 2.41), not by this screen.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { memberData } from '../../api/memberData.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { badge } from '../../components/badge.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { rowButton, rowActions, formDialog } from '../../components/groupSession.js';
import { el } from '../../utils/dom.js';
import { formatNumber } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'member-tiers' });
const $ = (id) => document.getElementById(id);
const isAdmin = () => ctx.user.role === ROLES.ADMIN;
const label = (key, params) => t(`memberData.tiers.${key}`, params);

async function act(run, doneText) {
  try {
    await run();
    toast.success(doneText);
  } catch (err) {
    showError(err);
  }
  await loadTiers();
}

const columns = [
  { key: 'rank', label: label('cols.rank'), render: (x) => el('span', { class: 'u-mono' }, String(x.tierRank)) },
  { key: 'name', label: label('cols.name'), render: (x) => el('b', {}, x.tierName) },
  { key: 'points', label: label('cols.points'), render: (x) => el('span', { class: 'u-mono' }, formatNumber(x.minYearlyPoints)) },
  { key: 'discount', label: label('cols.discount'), render: (x) => `${x.discountPercent}%` },
  { key: 'members', label: label('cols.members'), render: (x) => el('span', { class: 'u-mono' }, formatNumber(x.memberCount ?? 0)) },
];

const adminColumn = {
  key: 'actions',
  label: '',
  align: 'actions',
  render: (x) =>
    rowActions(
      rowButton(label('edit'), () => editTier(x)),
      x.memberCount > 0 ? badge(label('inUse'), 'neutral') : rowButton(label('delete'), () => deleteTier(x), 'danger'),
    ),
};

async function loadTiers() {
  const table = $('tiers');
  const shown = isAdmin() ? [...columns, adminColumn] : columns;
  renderTableLoading(table, shown, 4);
  try {
    const tiers = ((await memberData.tiers()) || []).slice().sort((a, b) => a.tierRank - b.tierRank);
    renderTable(table, shown, tiers, { emptyText: label('empty') });
  } catch (err) {
    showError(err);
    renderTable(table, shown, [], { emptyText: label('loadError') });
  }
}

/** Add (tier = null) or edit a tier; only the changed fields are sent when editing. */
async function editTier(tier) {
  const field = (name, extra = {}) => ({ name, label: label(`fields.${name}`), value: tier ? String(tier[name]) : '', required: true, ...extra });
  const v = await formDialog({
    title: label(tier ? 'editTitle' : 'addTitle'),
    confirmText: label('save'),
    fields: [
      field('tierName', { type: 'text', maxlength: 50 }),
      field('tierRank', { type: 'number', min: 1, max: 100 }),
      field('minYearlyPoints', { type: 'number', min: 0, max: 1000000 }),
      field('discountPercent', { type: 'number', min: 0, max: 100 }),
    ],
  });
  if (!v) return;
  const body = { tierName: v.tierName, tierRank: Number(v.tierRank), minYearlyPoints: Number(v.minYearlyPoints), discountPercent: Number(v.discountPercent) };
  await act(() => (tier ? memberData.updateTier(tier.tierId, body) : memberData.createTier(body)), label('saved'));
}

async function deleteTier(tier) {
  const ok = await confirmDialog({
    title: label('deleteTitle'),
    message: label('deleteText', { name: tier.tierName }),
    confirmText: label('delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!ok) return;
  await act(() => memberData.deleteTier(tier.tierId), label('deleted'));
}

function setup() {
  if (isAdmin()) {
    $('new-tier').hidden = false;
    $('new-tier').addEventListener('click', () => editTier(null));
  }
  return loadTiers();
}

if (ctx) setup();
