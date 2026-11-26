/**
 * Modal helpers on top of native <dialog> (see css/components/modal.css).
 *
 * 1) Modal written in the page's HTML:
 *      openModal('edit-member');                 // by id or element
 *      dialog.addEventListener('close', () => dialog.returnValue) // 'confirm' | 'cancel'
 *
 * 2) Quick confirmation, no HTML needed:
 *      if (await confirmDialog({ title: 'Cancel booking?', message: '...', danger: true })) { ... }
 */
import { el } from '../utils/dom.js';
import { icon } from './icons.js';
import { t } from '../i18n/index.js';

function resolve(target) {
  return typeof target === 'string' ? document.getElementById(target) : target;
}

export function openModal(target) {
  const dialog = resolve(target);
  if (!dialog) throw new Error(`openModal: no dialog "${target}"`);
  if (!dialog.open) dialog.showModal();
  // close when clicking the backdrop
  if (!dialog.dataset.backdropBound) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close('cancel');
    });
    dialog.dataset.backdropBound = 'true';
  }
  return dialog;
}

export function closeModal(target, returnValue = 'cancel') {
  resolve(target)?.close(returnValue);
}

/**
 * @returns {Promise<boolean>} true if the user confirmed
 */
export function confirmDialog({
  title = t('common.areYouSure'),
  message = '',
  content = null,
  confirmText = t('common.confirm'),
  cancelText = t('common.cancel'),
  danger = false,
} = {}) {
  return new Promise((done) => {
    const titleId = `confirm-title-${Date.now()}`;
    const dialog = el(
      'dialog',
      { class: 'modal', 'aria-labelledby': titleId },
      el(
        'form',
        { method: 'dialog', class: 'modal__panel' },
        el(
          'header',
          { class: 'modal__header' },
          el('h2', { class: 'modal__title', id: titleId }, title),
          el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'cancel', 'aria-label': t('common.close') }, icon('close')),
        ),
        (content || message) ? el('div', { class: 'modal__body' }, content || el('p', {}, message)) : null,
        el(
          'footer',
          { class: 'modal__footer' },
          el('button', { class: 'btn btn--outline', value: 'cancel' }, cancelText),
          el('button', { class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`, value: 'confirm' }, confirmText),
        ),
      ),
    );
    dialog.addEventListener('close', () => {
      done(dialog.returnValue === 'confirm');
      dialog.remove();
    });
    document.body.append(dialog);
    openModal(dialog);
  });
}
