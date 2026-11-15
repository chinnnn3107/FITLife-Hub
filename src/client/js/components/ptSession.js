/**
 * Building blocks of the PT session lists (pages/member/bookings.html, pages/staff/sessions.html).
 * Styles: css/pages/pt-booking.css.
 *
 *   sessionItem(appointment, { title, lines: [...], actions: [...] })   one row of the timeline
 *   choiceDialog({ title, text, label, options: [{ value, label }], confirmText })  -> value | null
 */
import { el } from '../utils/dom.js';
import { formatDate, formatDateTime } from '../utils/format.js';
import { statusBadge } from './badge.js';
import { icon } from './icons.js';
import { t } from '../i18n/index.js';

/** 'yyyy-MM-dd' -> dd/MM/yyyy without a UTC shift. */
export function dayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return formatDate(new Date(y, m - 1, d));
}

export function stars(n) {
  return el('span', { class: 'pt-stars', 'aria-label': `${n}/5` }, '★'.repeat(n) + '☆'.repeat(5 - n));
}

/** "Cancelled by Member · 08/10/2026 20:30" */
export function cancelledNote(a, key) {
  return t(key, { by: t(`cancelledBy.${a.cancelledBy}`), at: formatDateTime(a.cancelledAt) });
}

export function sessionItem(a, { title, lines = [], actions = [] }) {
  const cancelled = a.status === 'CANCELLED';
  return el(
    'li',
    { class: `pt-item${cancelled ? ' pt-item--cancelled' : ''}` },
    el(
      'div',
      { class: 'pt-item__when' },
      el('span', { class: 'pt-item__time' }, a.timeSlot.startTime),
      el('span', { class: 'pt-item__date' }, dayLabel(a.date)),
    ),
    el(
      'div',
      { class: 'pt-item__body' },
      el('span', { class: 'pt-item__title' }, title),
      lines.filter(Boolean).map((line) => el('span', { class: 'pt-item__meta' }, line)),
      actions.filter(Boolean).length ? el('div', { class: 'pt-item__actions' }, actions.filter(Boolean)) : null,
    ),
    el('div', { class: 'pt-item__badge' }, statusBadge(a.status)),
  );
}

/** Modal with one <select>. Resolves the chosen value, or null when cancelled. */
export function choiceDialog({ title, text, label, options, confirmText }) {
  return new Promise((done) => {
    const id = `choice-${Date.now()}`;
    const select = el(
      'select',
      { class: 'field__select', id: `${id}-select`, name: 'choice' },
      options.map((o) => el('option', { value: o.value }, o.label)),
    );
    const dialog = el(
      'dialog',
      { class: 'modal', 'aria-labelledby': `${id}-title` },
      el(
        'form',
        { method: 'dialog', class: 'modal__panel' },
        el(
          'header',
          { class: 'modal__header' },
          el('h2', { class: 'modal__title', id: `${id}-title` }, title),
          el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'cancel', 'aria-label': t('common.close') }, icon('close')),
        ),
        el(
          'div',
          { class: 'modal__body u-stack' },
          text ? el('p', {}, text) : null,
          el('div', { class: 'field' }, el('label', { class: 'field__label', for: `${id}-select` }, label), select),
        ),
        el(
          'footer',
          { class: 'modal__footer' },
          el('button', { class: 'btn btn--outline', value: 'cancel' }, t('common.cancel')),
          el('button', { class: 'btn btn--primary', value: 'confirm' }, confirmText),
        ),
      ),
    );
    dialog.addEventListener('close', () => {
      const value = dialog.returnValue === 'confirm' ? select.value : null;
      dialog.remove();
      done(value);
    });
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close('cancel'));
    document.body.append(dialog);
    dialog.showModal();
    select.focus();
  });
}
