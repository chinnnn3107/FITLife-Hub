/**
 * Status badge. Map your module's statuses to a variant in ONE place.
 *
 *   badge('Active', 'success')
 *   statusBadge('EXPIRED')   // uses STATUS_VARIANTS below
 */
import { el } from '../utils/dom.js';

/** Shared status -> variant map. Add your module's statuses here. */
export const STATUS_VARIANTS = {
  ACTIVE: ['Active', 'success'],
  INACTIVE: ['Inactive', 'neutral'],
  EXPIRED: ['Expired', 'danger'],
  PENDING: ['Pending', 'warning'],
  BOOKED: ['Booked', 'info'],
  COMPLETED: ['Completed', 'success'],
  CANCELLED: ['Cancelled', 'neutral'],
  PAID: ['Paid', 'success'],
  UNPAID: ['Unpaid', 'warning'],
  IN: ['IN', 'success'],
  OUT: ['OUT', 'neutral'],
};

export function badge(text, variant = 'neutral') {
  return el('span', { class: `badge badge--${variant}` }, text);
}

export function statusBadge(status) {
  const [label, variant] = STATUS_VARIANTS[status] || [status, 'neutral'];
  return badge(label, variant);
}
