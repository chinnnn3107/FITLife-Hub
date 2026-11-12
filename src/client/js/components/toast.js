/**
 * Toast notifications.
 *
 *   import { toast } from '../components/toast.js';
 *   toast.success('Member created');
 *   toast.error('Could not save', { title: 'Server error' });
 *   toast({ type: 'warning', title: 'Heads up', message: '...', duration: 0 }); // 0 = sticky
 */
import { el } from '../utils/dom.js';
import { t } from '../i18n/index.js';

let region;

function getRegion() {
  if (region && document.body.contains(region)) return region;
  region = el('div', { class: 'toast-region', 'aria-live': 'polite', 'aria-atomic': 'false' });
  document.body.append(region);
  return region;
}

function dismiss(node) {
  if (!node.isConnected) return;
  node.classList.add('is-leaving');
  setTimeout(() => node.remove(), 200);
}

export function toast({ type = 'info', title = '', message = '', duration = 4500 } = {}) {
  const node = el(
    'div',
    { class: `toast toast--${type}`, role: type === 'error' ? 'alert' : 'status' },
    el('span', { class: 'toast__dot', 'aria-hidden': 'true' }),
    el(
      'div',
      { class: 'toast__body' },
      title ? el('strong', { class: 'toast__title' }, title) : null,
      message ? el('span', {}, message) : null,
    ),
    el('button', { class: 'toast__close', type: 'button', 'aria-label': t('common.dismiss'), onClick: () => dismiss(node) }, '×'),
  );
  getRegion().append(node);
  if (duration > 0) setTimeout(() => dismiss(node), duration);
  return node;
}

toast.success = (message, opts = {}) => toast({ type: 'success', message, ...opts });
toast.error = (message, opts = {}) => toast({ type: 'error', message, duration: 7000, ...opts });
toast.warning = (message, opts = {}) => toast({ type: 'warning', message, ...opts });
toast.info = (message, opts = {}) => toast({ type: 'info', message, ...opts });
