/**
 * pages/management/branches.html - "Chi nhánh & tiện ích" of the management portal:
 *   Everyone in the portal: card "Chi nhánh" (address, phone, hours, capacity, manager, amenities) and card "Tiện ích".
 *   Admin only (UC 2.23, BRA-01 to BRA-05): add or edit a branch and choose its amenities, add or rename an amenity.
 *   A branch is never deleted, and an amenity may belong to no branch.
 * API (Contract v1.2, Section 4.2): /branches, /branches/{id}, /amenities, /amenities/{id}.
 * The branch manager is not edited here: it is the Branch Manager assigned to the branch (UC 2.25, BRA-03).
 */
import { mountShell } from '../../layout/shell.js';
import { ROLES } from '../../config.js';
import { facilities } from '../../api/facilities.js';
import { toast } from '../../components/toast.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { rowButton, rowActions, formDialog } from '../../components/groupSession.js';
import { icon } from '../../components/icons.js';
import { el } from '../../utils/dom.js';
import { clearFieldErrors } from '../../utils/form.js';
import { showError } from '../../utils/errorDisplay.js';
import { t } from '../../i18n/index.js';

const ctx = mountShell({ portal: 'management', active: 'branches' });
const $ = (id) => document.getElementById(id);
const isAdmin = () => ctx.user.role === ROLES.ADMIN;
const col = (key) => t(`facility.branches.cols.${key}`);
const state = { branches: [], amenities: [] };

async function act(run, doneText, reload) {
  try {
    await run();
    toast.success(doneText);
  } catch (err) {
    showError(err);
  }
  await reload();
}

// ---------- Card "Chi nhánh" ----------

const branchColumns = [
  {
    key: 'branch',
    label: col('branch'),
    render: (b) => el('div', { class: 'group-cell' }, el('b', {}, b.branchName), el('small', {}, b.address)),
  },
  { key: 'phone', label: col('phone'), render: (b) => el('span', { class: 'u-mono group-nowrap' }, b.phoneNumber) },
  { key: 'hours', label: col('hours'), render: (b) => el('span', { class: 'u-mono group-nowrap' }, `${b.openTime} – ${b.closeTime}`) },
  { key: 'capacity', label: col('capacity'), align: 'num', render: (b) => b.maxCapacity },
  { key: 'manager', label: col('manager'), render: (b) => b.managerName || t('facility.branches.noManager') },
  { key: 'amenities', label: col('amenities'), render: (b) => b.amenities.map((a) => a.amenityName).join(', ') || '—' },
];

const adminBranchColumn = {
  key: 'actions',
  label: '',
  align: 'actions',
  render: (b) => rowActions(rowButton(t('facility.branches.edit'), () => editBranch(b))),
};

/**
 * The branch form (a modal): name, phone, address, opening and closing time, capacity and the amenity checkboxes.
 * It stays open when the server refuses the data, so the Admin can correct the highlighted fields (BRA-01, BRA-02).
 * Resolves true when the branch was saved, false when the form was cancelled.
 */
function branchDialog(branch, save) {
  return new Promise((done) => {
    const id = `branch-${Date.now()}`;
    const input = (name, label, attrs) =>
      el(
        'div',
        { class: 'field' },
        el('label', { class: 'field__label field__label--required', for: `${id}-${name}` }, label),
        el('input', { class: 'field__input', id: `${id}-${name}`, name, required: true, ...attrs }),
      );
    const linked = new Set((branch?.amenities || []).map((a) => a.amenityId));
    const fields = (key) => t(`facility.branches.fields.${key}`);

    const submitButton = el('button', { class: 'btn btn--primary', type: 'submit' }, t('facility.branches.save'));
    const form = el(
      'form',
      { class: 'modal__panel' },
      el(
        'header',
        { class: 'modal__header' },
        el('h2', { class: 'modal__title', id: `${id}-title` }, t(branch ? 'facility.branches.editBranchTitle' : 'facility.branches.addBranchTitle')),
        el('button', { class: 'btn btn--ghost btn--icon modal__close', type: 'button', 'aria-label': t('common.close'), onClick: () => dialog.close('cancel') }, icon('close')),
      ),
      el(
        'div',
        { class: 'modal__body u-stack' },
        input('branchName', fields('branchName'), { value: branch?.branchName ?? '', maxlength: 100 }),
        input('address', fields('address'), { value: branch?.address ?? '', maxlength: 255 }),
        el(
          'div',
          { class: 'facility-row' },
          input('phoneNumber', fields('phoneNumber'), { type: 'tel', value: branch?.phoneNumber ?? '', maxlength: 15 }),
          input('maxCapacity', fields('maxCapacity'), { type: 'number', min: 1, value: branch?.maxCapacity ?? '' }),
        ),
        el(
          'div',
          { class: 'facility-row' },
          input('openTime', fields('openTime'), { type: 'time', value: branch?.openTime ?? '06:00' }),
          input('closeTime', fields('closeTime'), { type: 'time', value: branch?.closeTime ?? '22:00' }),
        ),
        el(
          'fieldset',
          { class: 'field' },
          el('legend', { class: 'field__label' }, fields('amenities')),
          state.amenities.length
            ? el(
                'div',
                { class: 'facility-amenities' },
                state.amenities.map((a) =>
                  el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'amenity', value: a.amenityId, checked: linked.has(a.amenityId) }), a.amenityName),
                ),
              )
            : el('p', { class: 'field__hint' }, t('facility.branches.noAmenityHint')),
        ),
      ),
      el(
        'footer',
        { class: 'modal__footer' },
        el('button', { class: 'btn btn--outline', type: 'button', onClick: () => dialog.close('cancel') }, t('common.cancel')),
        submitButton,
      ),
    );
    const dialog = el('dialog', { class: 'modal', 'aria-labelledby': `${id}-title` }, form);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearFieldErrors(form);
      const value = (name) => form.elements.namedItem(name).value.trim();
      const body = {
        branchName: value('branchName'),
        address: value('address'),
        phoneNumber: value('phoneNumber'),
        maxCapacity: Number(value('maxCapacity')),
        openTime: value('openTime'),
        closeTime: value('closeTime'),
        amenityIds: [...form.querySelectorAll('input[name="amenity"]:checked')].map((box) => Number(box.value)),
      };
      submitButton.disabled = true;
      try {
        await save(body);
        dialog.close('saved');
      } catch (err) {
        showError(err, { form });
        submitButton.disabled = false;
      }
    });
    dialog.addEventListener('close', () => {
      const saved = dialog.returnValue === 'saved';
      dialog.remove();
      done(saved);
    });
    dialog.addEventListener('click', (event) => event.target === dialog && dialog.close('cancel'));
    document.body.append(dialog);
    dialog.showModal();
    form.elements.namedItem('branchName').focus();
  });
}

async function editBranch(branch) {
  const saved = await branchDialog(branch, (body) => (branch ? facilities.updateBranch(branch.branchId, body) : facilities.createBranch(body)));
  if (!saved) return;
  toast.success(t('facility.branches.branchSaved'));
  await loadAll();
}

// ---------- Card "Tiện ích" ----------

const branchCount = (amenityId) => state.branches.filter((b) => b.amenities.some((a) => a.amenityId === amenityId)).length;

const amenityColumns = [
  { key: 'name', label: col('amenity'), render: (a) => el('b', {}, a.amenityName) },
  { key: 'description', label: col('description'), render: (a) => a.description || '—' },
  { key: 'branches', label: col('branchCount'), align: 'num', render: (a) => branchCount(a.amenityId) },
];

const adminAmenityColumn = {
  key: 'actions',
  label: '',
  align: 'actions',
  render: (a) => rowActions(rowButton(t('facility.branches.edit'), () => editAmenity(a))),
};

async function editAmenity(amenity) {
  const v = await formDialog({
    title: t(amenity ? 'facility.branches.editAmenityTitle' : 'facility.branches.addAmenityTitle'),
    confirmText: t('facility.branches.save'),
    fields: [
      { name: 'amenityName', label: t('facility.branches.fields.amenityName'), value: amenity?.amenityName || '', required: true, maxlength: 100 },
      { name: 'description', label: t('facility.branches.fields.description'), value: amenity?.description || '', maxlength: 255 },
    ],
  });
  if (!v) return;
  // The description is optional: an empty text clears it (null), as the API Contract allows.
  const body = { amenityName: v.amenityName, description: v.description || null };
  await act(() => (amenity ? facilities.updateAmenity(amenity.amenityId, body) : facilities.createAmenity(body)), t('facility.branches.amenitySaved'), loadAll);
}

// ---------- Loading ----------

const branchTable = () => (isAdmin() ? [...branchColumns, adminBranchColumn] : branchColumns);
const amenityTable = () => (isAdmin() ? [...amenityColumns, adminAmenityColumn] : amenityColumns);

/** A list, or null when it could not be loaded (the error is shown). */
async function fetchList(load) {
  try {
    return (await load()) || [];
  } catch (err) {
    showError(err);
    return null;
  }
}

// Both lists are read together, then drawn once: the amenity table counts the branches of each amenity.
async function loadAll() {
  renderTableLoading($('branches'), branchTable(), 3);
  renderTableLoading($('amenities'), amenityTable(), 3);
  const [branches, amenities] = await Promise.all([fetchList(facilities.branches), fetchList(facilities.amenities)]);
  state.branches = branches || [];
  state.amenities = amenities || [];
  renderTable($('branches'), branchTable(), state.branches, { emptyText: t(branches ? 'facility.branches.emptyBranches' : 'facility.branches.loadError') });
  renderTable($('amenities'), amenityTable(), state.amenities, { emptyText: t(amenities ? 'facility.branches.emptyAmenities' : 'facility.branches.loadError') });
}

// ---------- Setup ----------

function setup() {
  if (isAdmin()) {
    $('new-branch').hidden = false;
    $('new-amenity').hidden = false;
    $('new-branch').addEventListener('click', () => editBranch(null));
    $('new-amenity').addEventListener('click', () => editAmenity(null));
  }
  return loadAll();
}

if (ctx) setup();
