/**
 * Status badge. Map your module's statuses to a variant in ONE place.
 *
 *   badge(t('status.ACTIVE'), 'success')
 *   statusBadge('EXPIRED')   // label from dictionary key status.EXPIRED, colour from STATUS_VARIANTS
 */
import { el } from '../utils/dom.js';
import { t, hasKey } from '../i18n/index.js';

/**
 * Shared status -> colour variant. Add your module's statuses here AND a label
 * under `status` in js/i18n/vi.js + en.js.
 */
export const STATUS_VARIANTS = {
  ACTIVE: 'success',
  INACTIVE: 'neutral',
  EXPIRED: 'danger',
  PENDING: 'warning',
  BOOKED: 'info',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
  NO_SHOW: 'warning', // the member did not come; the session is lost (PT-06)
  PAID: 'success',
  UNPAID: 'warning',
  IN: 'success',
  OUT: 'neutral',
  // API Contract v1.1 enumerations (Table 7)
  VALID: 'success',
  OUT_OF_SESSIONS: 'warning',
  ON_SALE: 'success',
  DISCONTINUED: 'neutral',
  SCHEDULED: 'info',
  ABSENT: 'danger',
  REGISTERED: 'info',
  IN_GYM: 'success',
  CHECKED_OUT: 'neutral',
  DRAFT: 'warning',
  SUSPENDED: 'warning',
  DISABLED: 'neutral',
  // Purchased package state (API Contract v1.2, Table 7)
  USED_UP: 'warning',
};

export function badge(text, variant = 'neutral') {
  return el('span', { class: `badge badge--${variant}` }, text);
}

export function statusBadge(status) {
  const label = hasKey(`status.${status}`) ? t(`status.${status}`) : status;
  return badge(label, STATUS_VARIANTS[status] || 'neutral');
}
