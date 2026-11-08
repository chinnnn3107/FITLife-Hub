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
  PAID: 'success',
  UNPAID: 'warning',
  IN: 'success',
  OUT: 'neutral',
};

export function badge(text, variant = 'neutral') {
  return el('span', { class: `badge badge--${variant}` }, text);
}

export function statusBadge(status) {
  const label = hasKey(`status.${status}`) ? t(`status.${status}`) : status;
  return badge(label, STATUS_VARIANTS[status] || 'neutral');
}
