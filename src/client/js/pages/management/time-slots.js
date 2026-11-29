/**
 * pages/management/time-slots.html - "Khung giờ" of the management portal:
 *   Everyone in the portal: the fixed one-hour slots of the day and whether each one is used.
 *   Admin only (UC 2.24, OCC-01): add a slot, change or delete a slot that is not used yet.
 *   A slot used by a PT appointment, a group session or a booking request is locked (the server answers 409 IN_USE).
 * API (Contract v1.2, Section 4.2): GET | POST /time-slots, PATCH | DELETE /time-slots/{id}.
 * The Admin only picks the start time: the end time is one hour later, so the slot is always one hour long.
 * Work shifts (also UC 2.24) are not part of this screen.
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { facilities } from '../../api/facilities.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { badge } from '../../components/badge.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { rowButton, rowActions, formDialog } from '../../components/groupSession.js';
import { el } from '../../utils/dom.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'time-slots' });
const $ = (id) => document.getElementById(id);
const isAdmin = () => ctx.user.role === ROLES.ADMIN;
const label = (key, params) => t(`facility.timeSlots.${key}`, params);

// The last slot that fits in the day starts at 22:59: the end time (HH:mm) must stay before midnight.
const LAST_START = '22:59';

/** '06:30' -> '07:30' */
function plusOneHour(hhmm) {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return `${String(hours + 1).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

const slotText = (s) => `${s.startTime} – ${s.endTime}`;

async function act(run, doneText) {
  try {
    await run();
    toast.success(doneText);
  } catch (err) {
    showError(err);
  }
  await loadSlots();
}

const columns = [
  { key: 'slot', label: label('cols.slot'), render: (s) => el('span', { class: 'u-mono group-nowrap' }, slotText(s)) },
  { key: 'status', label: label('cols.status'), render: (s) => (s.isUsed ? badge(label('used'), 'warning') : badge(label('unused'), 'neutral')) },
];

const adminColumn = {
  key: 'actions',
  label: '',
  align: 'actions',
  render: (s) =>
    s.isUsed
      ? el('span', { class: 'facility-locked' }, label('locked'))
      : rowActions(rowButton(label('edit'), () => editSlot(s)), rowButton(label('delete'), () => deleteSlot(s), 'danger')),
};

async function loadSlots() {
  const table = $('slots');
  const shown = isAdmin() ? [...columns, adminColumn] : columns;
  renderTableLoading(table, shown, 4);
  try {
    const slots = (await facilities.timeSlots()) || [];
    renderTable(table, shown, slots, { emptyText: label('empty') });
  } catch (err) {
    showError(err);
    renderTable(table, shown, [], { emptyText: label('loadError') });
  }
}

/** Add (slot = null) or change a slot: the Admin enters the start time, the end time is one hour later. */
async function editSlot(slot) {
  const v = await formDialog({
    title: label(slot ? 'editTitle' : 'addTitle'),
    confirmText: label('save'),
    fields: [{ name: 'startTime', label: label('fields.startTime'), type: 'time', value: slot?.startTime || '', max: LAST_START, required: true, hint: label('fields.hint') }],
  });
  if (!v) return;
  const body = { startTime: v.startTime, endTime: plusOneHour(v.startTime) };
  await act(() => (slot ? facilities.updateTimeSlot(slot.timeSlotId, body) : facilities.createTimeSlot(body)), label('saved'));
}

async function deleteSlot(slot) {
  const ok = await confirmDialog({
    title: label('deleteTitle'),
    message: label('deleteText', { slot: slotText(slot) }),
    confirmText: label('delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!ok) return;
  await act(() => facilities.deleteTimeSlot(slot.timeSlotId), label('deleted'));
}

function setup() {
  if (isAdmin()) {
    $('new-slot').hidden = false;
    $('new-slot').addEventListener('click', () => editSlot(null));
  }
  return loadSlots();
}

if (ctx) setup();
