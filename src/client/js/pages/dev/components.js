/** Component gallery - demo wiring for every shared component. */
import { api, ApiError } from '../../api/apiClient.js';
import { el } from '../../utils/dom.js';
import { icon } from '../../components/icons.js';
import { toast } from '../../components/toast.js';
import { openModal, confirmDialog } from '../../components/modal.js';
import { renderTable, renderTableLoading } from '../../components/table.js';
import { badge, statusBadge, STATUS_VARIANTS } from '../../components/badge.js';
import { serializeForm, clearFieldErrors, clearErrorOnInput, setLoading } from '../../utils/form.js';
import { showError } from '../../utils/errorDisplay.js';
import { formatCurrency, formatDate } from '../../utils/format.js';
import { languageToggle } from '../../layout/shell.js';
import { watchStatValues } from '../../utils/fitStatValues.js';
import { t } from '../../i18n/index.js';

document.getElementById('lang-switch').append(languageToggle());
// The gallery has no shell: fill the icon slots and fit the KPI values here.
document.querySelectorAll('[data-icon]').forEach((slot) => slot.append(icon(slot.dataset.icon)));
watchStatValues();

// ---- Tokens ----
const TOKENS = [
  'bg', 'surface', 'surface-muted', 'border', 'control-border', 'text', 'text-secondary', 'text-muted', 'text-subtle',
  'primary', 'primary-hover', 'primary-soft', 'success', 'danger', 'warning', 'warning-soft',
];
const css = getComputedStyle(document.documentElement);
document.getElementById('swatches').append(
  ...TOKENS.map((name) => {
    const value = css.getPropertyValue(`--color-${name}`).trim();
    return el(
      'div',
      { class: 'swatch' },
      el('span', { class: 'swatch__chip', style: `background: var(--color-${name})` }),
      el('span', { class: 'swatch__name' }, `--color-${name}`),
      el('span', { class: 'swatch__value' }, value),
    );
  }),
);

// ---- Icons ----
document.getElementById('icon-btn').append(icon('bell'));
document.getElementById('search-icon').append(icon('search'));
document.getElementById('modal-x').append(icon('close'));

// ---- Buttons ----
const loadingBtn = document.getElementById('loading-demo');
loadingBtn.addEventListener('click', () => {
  setLoading(loadingBtn, true);
  setTimeout(() => setLoading(loadingBtn, false), 1500);
});

// ---- Form: simulate the API rejecting with field errors ----
const form = document.getElementById('demo-form');
clearErrorOnInput(form);
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFieldErrors(form);
  const btn = form.querySelector('[type="submit"]');
  setLoading(btn, true);
  await new Promise((r) => setTimeout(r, 600));
  setLoading(btn, false);
  console.info('Would send:', serializeForm(form)); // eslint-disable-line no-console
  showError(
    new ApiError({
      status: 422,
      code: 'VALIDATION_ERROR',
      message: '', // empty -> translated errors.VALIDATION_ERROR is used
      details: [{ field: 'phone', message: 'Phone number must have 10 digits.' }], // field messages come from the server
    }),
    { form },
  );
});

// ---- Table ----
const table = document.getElementById('demo-table');
const columns = [
  { key: 'id', label: 'ID', render: (r) => el('span', { class: 'u-mono' }, r.id) },
  { key: 'name', label: 'Member' },
  { key: 'package', label: 'Package' },
  { key: 'until', label: 'Valid until', render: (r) => formatDate(r.until) },
  { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
  { key: 'paid', label: 'Paid', align: 'num', render: (r) => formatCurrency(r.paid) },
  {
    key: 'actions',
    label: '',
    align: 'actions',
    render: (r) => [
      el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => toast.info(`Edit ${r.name}`) }, 'Edit'),
      el('button', {
        class: 'btn btn--ghost btn--sm',
        type: 'button',
        onClick: async () => {
          if (await confirmDialog({ title: `Deactivate ${r.name}?`, message: 'They will no longer be able to check in.', confirmText: 'Deactivate', danger: true })) {
            toast.success(`${r.name} deactivated`);
          }
        },
      }, 'Deactivate'),
    ],
  },
];
const rows = [
  { id: 'M-0001', name: 'Nguyễn An', package: 'Gold', until: '2027-01-31', status: 'ACTIVE', paid: 4200000 },
  { id: 'M-0002', name: 'Trần Thu', package: 'Silver', until: '2026-11-01', status: 'EXPIRED', paid: 1500000 },
  { id: 'M-0003', name: '<script>alert(1)</script>', package: 'Platinum', until: '2027-06-30', status: 'PENDING', paid: 9800000 },
];
const TABLE_STATES = {
  data: () => renderTable(table, columns, rows),
  loading: () => renderTableLoading(table, columns),
  empty: () => renderTable(table, columns, [], { emptyText: 'No members match this filter.' }),
};
document.querySelectorAll('[data-table]').forEach((btn) => btn.addEventListener('click', () => TABLE_STATES[btn.dataset.table]()));
TABLE_STATES.data();

// ---- Badges ----
document.getElementById('badges').append(
  ...Object.keys(STATUS_VARIANTS).map((s) => statusBadge(s)),
  badge(t('status.BOOKED'), 'info'),
);

// ---- Toasts ----
const TOAST_DEMO = {
  success: () => toast.success('Member created', { title: 'Saved' }),
  error: () => toast.error('Could not save the booking.', { title: 'Error' }),
  warning: () => toast.warning('Package expires in 3 days.'),
  info: () => toast.info('Filters applied.'),
};
document.querySelectorAll('[data-toast]').forEach((btn) => btn.addEventListener('click', TOAST_DEMO[btn.dataset.toast]));

// ---- Modals ----
const modal = document.getElementById('demo-modal');
document.getElementById('open-modal').addEventListener('click', () => openModal(modal));
modal.addEventListener('close', () => {
  if (modal.returnValue === 'confirm') toast.success('Booking confirmed');
});
document.getElementById('open-confirm').addEventListener('click', async () => {
  const ok = await confirmDialog({ title: 'Cancel this booking?', message: 'Less than 12 h left: it will count as a used session.', confirmText: 'Cancel booking', cancelText: 'Keep it', danger: true });
  toast.info(ok ? 'Confirmed' : 'Kept');
});

// ---- API errors ----
const STATUS = { NETWORK_ERROR: 0, TIMEOUT: 0, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, SERVER_ERROR: 500 };
document.querySelectorAll('[data-err]').forEach((btn) =>
  btn.addEventListener('click', () => {
    const code = btn.dataset.err;
    showError(new ApiError({ status: STATUS[code], code, message: '', requestId: code === 'SERVER_ERROR' ? 'req_7f3a' : null }));
  }),
);
document.getElementById('real-call').addEventListener('click', async (event) => {
  const btn = event.currentTarget;
  setLoading(btn, true);
  try {
    const data = await api.get('/health', { auth: false, redirectOn401: false });
    toast.success(JSON.stringify(data), { title: 'API is up' });
  } catch (err) {
    showError(err, { title: 'GET /health failed' });
  } finally {
    setLoading(btn, false);
  }
});
