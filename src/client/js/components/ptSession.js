/**
 * Building blocks of the PT session lists (pages/member/bookings.html, pages/staff/sessions.html).
 * Styles: css/pages/pt-booking.css.
 *
 *   sessionItem(appointment, { title, lines: [...], actions: [...] })   one row of the timeline
 *   choiceDialog({ title, text, label, options: [{ value, label }], confirmText })  -> value | null
 *   completeDialog({ title, text, plan, needsPlan, confirmText, onOpenPlan })        -> { note, file } | null
 *   planDialog({ title, text, current, info, onOpen })                                      -> file | null
 */
import { el } from '../utils/dom.js';
import { formatDate, formatDateTime, formatFileSize } from '../utils/format.js';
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

/**
 * PDF picker: a drop area that shows the name and size of the chosen file.
 * The native input lies transparent over the whole area, so click, keyboard, drag and drop and `required` all work.
 */
function pdfPicker({ id, required }) {
  const input = el('input', { class: 'file-drop__input', id, type: 'file', accept: 'application/pdf', required });
  const iconBox = el('span', { class: 'file-tile__icon' });
  const title = el('span', { class: 'file-tile__title' });
  const meta = el('span', { class: 'file-tile__meta' });
  const node = el('div', { class: 'file-tile file-drop' }, iconBox, el('div', { class: 'file-tile__text' }, title, meta), input);

  function render() {
    const file = input.files[0];
    node.classList.toggle('has-file', Boolean(file));
    iconBox.replaceChildren(icon(file ? 'file' : 'upload'));
    title.textContent = file ? file.name : t('staff.sessions.fileChoose');
    meta.textContent = file ? `${formatFileSize(file.size)} · ${t('staff.sessions.fileChange')}` : t('staff.sessions.fileLimit');
  }
  input.addEventListener('change', render);
  input.addEventListener('dragenter', () => node.classList.add('is-dragover'));
  ['dragleave', 'drop'].forEach((type) => input.addEventListener(type, () => node.classList.remove('is-dragover')));
  render();
  return { node, input };
}

/** The plan the package has now: size, upload time and an "Open" button. */
function currentPlanTile({ current, info, onOpen }) {
  const meta = info
    ? t('staff.sessions.planFileInfo', { size: formatFileSize(info.size), at: formatDateTime(info.uploadedAt) })
    : t('staff.sessions.planFileUnknown');
  return el(
    'div',
    { class: 'file-tile' },
    el('span', { class: 'file-tile__icon' }, icon('file')),
    el('div', { class: 'file-tile__text' }, el('span', { class: 'file-tile__title' }, current), el('span', { class: 'file-tile__meta' }, meta)),
    el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: onOpen }, t('staff.sessions.planOpen')),
  );
}

/**
 * Confirm a PT session as completed (UC 2.17, PT-07): shows the plan and the notes of earlier sessions (PT-10),
 * asks for an optional note, and for the training plan PDF when the package has none yet (PLN-03).
 * plan: { planUrl, sessionNotes: [{ date, trainer, note }] }. Resolves { note, file } or null.
 */
export function completeDialog({ title, text, plan, needsPlan, confirmText, onOpenPlan }) {
  return new Promise((done) => {
    const id = `complete-${Date.now()}`;
    const note = el('textarea', { class: 'field__textarea', id: `${id}-note`, name: 'note', maxlength: 1000, rows: 3, placeholder: t('staff.sessions.notePlaceholder') });
    const { node: picker, input: file } = pdfPicker({ id: `${id}-file`, required: needsPlan });

    const notes = plan.sessionNotes.filter((n) => n.note);
    const notesList = notes.length
      ? el('ul', { class: 'u-stack' }, notes.map((n) => el('li', {}, `${dayLabel(n.date)} · ${n.trainer.fullName}: ${n.note}`)))
      : el('p', { class: 'u-muted' }, t('staff.sessions.noNotes'));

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
          el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'cancel', formnovalidate: true, 'aria-label': t('common.close') }, icon('close')),
        ),
        el(
          'div',
          { class: 'modal__body u-stack' },
          el('p', {}, text),
          plan.planUrl
            ? el('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => onOpenPlan(plan.planUrl) }, t('staff.sessions.openPlan'))
            : null,
          el('strong', {}, t('staff.sessions.notes')),
          notesList,
          needsPlan ? el('p', { class: 'alert alert--warning' }, t('staff.sessions.planNeeded')) : null,
          needsPlan ? el('div', { class: 'field' }, el('label', { class: 'field__label', for: `${id}-file` }, t('staff.sessions.uploadPlan')), picker) : null,
          el('div', { class: 'field' }, el('label', { class: 'field__label', for: `${id}-note` }, t('staff.sessions.note')), note),
        ),
        el(
          'footer',
          { class: 'modal__footer' },
          el('button', { class: 'btn btn--outline', value: 'cancel', formnovalidate: true }, t('common.cancel')),
          el('button', { class: 'btn btn--primary', value: 'confirm' }, confirmText),
        ),
      ),
    );
    dialog.addEventListener('close', () => {
      const confirmed = dialog.returnValue === 'confirm';
      const result = confirmed ? { note: note.value.trim(), file: file.files[0] || null } : null;
      dialog.remove();
      done(result);
    });
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close('cancel'));
    document.body.append(dialog);
    dialog.showModal();
    note.focus();
  });
}

/**
 * Upload or replace the training plan of a PT package (UC 2.49, PLN-01, PLN-04): one PDF file.
 * text: "member · package", current: "Giáo án hiện tại: ...".
 * onOpen: opens the current plan (left out when there is none), info: its { size, uploadedAt } or null. Resolves the chosen file, or null when cancelled.
 */
export function planDialog({ title, text, current, info, onOpen }) {
  return new Promise((done) => {
    const id = `plan-${Date.now()}`;
    const { node: picker, input: file } = pdfPicker({ id: `${id}-file`, required: true });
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
          el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'cancel', formnovalidate: true, 'aria-label': t('common.close') }, icon('close')),
        ),
        el(
          'div',
          { class: 'modal__body u-stack' },
          el('p', {}, el('b', {}, text)),
          onOpen ? currentPlanTile({ current, info, onOpen }) : el('p', { class: 'u-muted u-small' }, current),
          el('div', { class: 'field' }, el('label', { class: 'field__label', for: `${id}-file` }, t('staff.sessions.planFile')), picker),
          el('p', { class: 'alert alert--info' }, t('staff.sessions.planVersionNote')),
        ),
        el(
          'footer',
          { class: 'modal__footer' },
          el('button', { class: 'btn btn--outline', value: 'cancel', formnovalidate: true }, t('common.cancel')),
          el('button', { class: 'btn btn--primary', value: 'confirm' }, t('staff.sessions.planUpload')),
        ),
      ),
    );
    dialog.addEventListener('close', () => {
      let chosen = null;
      if (dialog.returnValue === 'confirm') {
        chosen = file.files[0] || null;
      }
      dialog.remove();
      done(chosen);
    });
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close('cancel'));
    document.body.append(dialog);
    dialog.showModal();
    file.focus();
  });
}
