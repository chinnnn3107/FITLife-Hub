/**
 * Building blocks of the group class screens (pages/member/group-classes.html, pages/staff/group-sessions.html,
 * pages/management/group-classes.html). The layout follows the UI/UX Prototype: one table per card,
 * columns Ngày · Giờ · Lớp (name + category) · Chi nhánh · Giảng viên · Đăng ký · Trạng thái.
 *
 *   cells.date(s) / cells.time(s) / cells.groupClass(s) / cells.registered(s) / cells.status(s)
 *   formDialog({ title, text, fields, confirmText })   -> { name: value } | null
 *   registrationsDialog(session)                       the registered members (staff)
 */
import { el } from '../utils/dom.js';
import { dayLabel } from './ptSession.js';
import { badge, statusBadge } from './badge.js';
import { icon } from './icons.js';
import { t } from '../i18n/index.js';

/** Table cells shared by the three screens. */
export const cells = {
  date: (s) => el('span', { class: 'group-nowrap' }, dayLabel(s.sessionDate)),
  time: (s) => el('span', { class: 'group-nowrap' }, `${s.timeSlot.startTime} – ${s.timeSlot.endTime}`),
  groupClass: (s) => el('div', { class: 'group-cell' }, el('b', {}, s.groupClass.className), el('small', {}, s.category.categoryName)),
  branch: (s) => (s.branch ? s.branch.branchName : '—'),
  instructor: (s) => s.instructor.fullName,
  registered: (s) => el('span', { class: 'u-mono' }, `${s.registeredCount} / ${s.capacity}`),
  /** "free / capacity", or a red "Full" tag (member timetable). */
  free: (s) => (s.freePlaces > 0 ? el('span', { class: 'u-mono' }, `${s.freePlaces} / ${s.capacity}`) : badge(t('group.common.full'), 'danger')),
  status: (s) => statusBadge(s.status),
};

/** A small button of a table row. variant: 'primary' | 'danger' | '' (outline). */
export function rowButton(text, onClick, variant = '') {
  const cls = variant === 'primary' ? 'btn--primary' : variant === 'danger' ? 'btn--danger' : 'btn--outline';
  return el('button', { class: `btn ${cls} btn--sm`, type: 'button', onClick }, text);
}

export function rowActions(...buttons) {
  const list = buttons.filter(Boolean);
  return list.length ? el('div', { class: 'group-actions' }, list) : '—';
}

/** Card header with a title, a muted subtitle and optional actions on the right (prototype "groupHead"). */
export function cardHead(title, subtitle, ...actions) {
  return el(
    'header',
    { class: 'card__header group-head' },
    el('div', { class: 'group-head__text' }, el('h2', { class: 'card__title' }, title), subtitle ? el('p', { class: 'u-muted u-small' }, subtitle) : null),
    actions.filter(Boolean).length ? el('div', { class: 'group-actions' }, actions.filter(Boolean)) : null,
  );
}

/**
 * Modal form. fields: [{ name, label, type ('text' | 'number' | 'date' | 'select'), value, options: [{ value, label }],
 * required, min, max, step, maxlength, hint }]. Resolves the values ({ name: string }) or null when cancelled.
 */
export function formDialog({ title, text, fields, confirmText = t('common.confirm'), danger = false }) {
  return new Promise((done) => {
    const id = `form-${Date.now()}`;
    const inputs = {};
    const rows = fields.map((f) => {
      const inputId = `${id}-${f.name}`;
      let input;
      if (f.type === 'select') {
        input = el(
          'select',
          { class: 'field__select', id: inputId, name: f.name, required: f.required },
          f.options.map((o) => el('option', { value: o.value, selected: String(o.value) === String(f.value ?? '') }, o.label)),
        );
      } else {
        input = el('input', {
          class: 'field__input',
          id: inputId,
          name: f.name,
          type: f.type || 'text',
          value: f.value ?? '',
          required: f.required,
          min: f.min,
          max: f.max,
          step: f.step,
          maxlength: f.maxlength,
        });
      }
      inputs[f.name] = input;
      return el(
        'div',
        { class: 'field' },
        el('label', { class: 'field__label', for: inputId }, f.label),
        input,
        f.hint ? el('span', { class: 'field__hint' }, f.hint) : null,
      );
    });

    const form = el(
      'form',
      { method: 'dialog', class: 'modal__panel' },
      el(
        'header',
        { class: 'modal__header' },
        el('h2', { class: 'modal__title', id: `${id}-title` }, title),
        el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'cancel', formnovalidate: true, 'aria-label': t('common.close') }, icon('close')),
      ),
      el('div', { class: 'modal__body u-stack' }, text ? el('p', {}, text) : null, rows),
      el(
        'footer',
        { class: 'modal__footer' },
        el('button', { class: 'btn btn--outline', value: 'cancel', formnovalidate: true }, t('common.cancel')),
        el('button', { class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`, value: 'confirm' }, confirmText),
      ),
    );
    const dialog = el('dialog', { class: 'modal', 'aria-labelledby': `${id}-title` }, form);
    dialog.addEventListener('close', () => {
      const values = {};
      for (const [name, input] of Object.entries(inputs)) values[name] = input.value.trim();
      dialog.remove();
      done(dialog.returnValue === 'confirm' ? values : null);
    });
    dialog.addEventListener('click', (e) => e.target === dialog && dialog.close('cancel'));
    document.body.append(dialog);
    dialog.showModal();
    Object.values(inputs)[0]?.focus();
  });
}

/** The registered members of a session (GET /group-sessions/{id} as staff): "Hội viên · Mã" table. */
export function registrationsDialog(session) {
  const registered = (session.registrations || []).filter((r) => r.status === 'REGISTERED');
  const id = `regs-${Date.now()}`;
  const body = registered.length
    ? el(
        'div',
        { class: 'table-wrap' },
        el(
          'table',
          { class: 'table' },
          el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('group.common.member')), el('th', { scope: 'col' }, t('group.common.memberId')))),
          el('tbody', {}, registered.map((r) => el('tr', {}, el('td', {}, r.member.fullName), el('td', { class: 'u-mono' }, `#${r.member.memberId}`)))),
        ),
      )
    : el('p', {}, t('group.common.noMembers'));
  const dialog = el(
    'dialog',
    { class: 'modal', 'aria-labelledby': `${id}-title` },
    el(
      'form',
      { method: 'dialog', class: 'modal__panel' },
      el(
        'header',
        { class: 'modal__header' },
        el('h2', { class: 'modal__title', id: `${id}-title` }, t('group.common.membersTitle', { name: session.groupClass.className })),
        el('button', { class: 'btn btn--ghost btn--icon modal__close', value: 'cancel', 'aria-label': t('common.close') }, icon('close')),
      ),
      el(
        'div',
        { class: 'modal__body u-stack' },
        el(
          'p',
          { class: 'u-muted u-small' },
          t('group.common.membersMeta', {
            date: dayLabel(session.sessionDate),
            time: session.timeSlot.startTime,
            registered: session.registeredCount,
            capacity: session.capacity,
          }),
        ),
        body,
      ),
      el('footer', { class: 'modal__footer' }, el('button', { class: 'btn btn--primary', value: 'cancel' }, t('common.close'))),
    ),
  );
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close('cancel'));
  document.body.append(dialog);
  dialog.showModal();
}
