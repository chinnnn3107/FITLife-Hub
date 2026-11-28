/**
 * "Bảo mật · Đổi mật khẩu" card of the UI/UX Prototype (.security-card, UC 2.4).
 * POST /auth/password/change { currentPassword, newPassword }. The new password needs 8-72 characters
 * with a letter and a digit (same rule as the API); other devices are signed out by the server.
 *   container.append(passwordCard({ mock }));
 */
import { api } from '../api/apiClient.js';
import { getSession, setSession } from '../core/session.js';
import { el } from '../utils/dom.js';
import { setLoading } from '../utils/form.js';
import { toast } from './toast.js';
import { showError } from '../utils/errorDisplay.js';
import { t } from '../i18n/index.js';

const tx = (key) => t(`account.password.${key}`);

export function passwordCard({ mock = false } = {}) {
  const field = (name, label, autocomplete) => {
    const input = el('input', { class: 'field__input', id: `pw-${name}`, name, type: 'password', autocomplete, required: true, maxlength: 72 });
    return { input, node: el('div', { class: 'field' }, el('label', { class: 'field__label', for: `pw-${name}` }, label), input) };
  };
  const current = field('current', tx('current'), 'current-password');
  const next = field('new', tx('new'), 'new-password');
  const repeat = field('repeat', tx('repeat'), 'new-password');
  const error = el('p', { class: 'field__error', role: 'alert' });
  const submit = el('button', { class: 'btn btn--primary', type: 'submit' }, tx('submit'));

  const form = el('form', { class: 'form', novalidate: true }, current.node, next.node, repeat.node, error, submit, el('p', { class: 'u-small u-muted' }, tx('note')));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.textContent = '';
    const newPassword = next.input.value;
    if (!current.input.value) error.textContent = tx('errCurrent');
    else if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) error.textContent = tx('errRule');
    else if (newPassword !== repeat.input.value) error.textContent = tx('errRepeat');
    if (error.textContent) return;
    setLoading(submit, true);
    try {
      if (!mock) {
        const data = await api.post('/auth/password/change', { body: { currentPassword: current.input.value, newPassword }, redirectOn401: false });
        // The old token stops working with the old password: keep this tab logged in with the new one (UC 2.4).
        setSession({ ...getSession(), token: data.accessToken });
      }
      form.reset();
      toast.success(tx('done'));
    } catch (err) {
      if (err.status === 401 || err.code === 'INVALID_CREDENTIALS') error.textContent = tx('errWrong');
      else showError(err);
    } finally {
      setLoading(submit, false);
    }
  });

  return el(
    'section',
    { class: 'card', 'aria-labelledby': 'pw-title' },
    el('header', { class: 'card__header' }, el('div', {}, el('h2', { class: 'card__title', id: 'pw-title' }, tx('title')), el('p', { class: 'u-muted' }, tx('rule')))),
    form,
  );
}
