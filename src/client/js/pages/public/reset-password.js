/**
 * pages/public/reset-password.html - set a new password from the emailed link (UC 2.3 steps 4-5).
 * The link is .../reset-password.html#token=<resetToken>; the browser never sends the #fragment to a server.
 * API Contract v1.2, Table 13:
 *   POST /auth/password/reset { resetToken, newPassword } -> 204
 *     401 TOKEN_EXPIRED (expired or already used), 422 VALIDATION_ERROR (password rules)
 */
import { api } from '../../api/apiClient.js';
import { t, applyTranslations } from '../../i18n/index.js';
import { languageToggle } from '../../layout/shell.js';
import { el } from '../../utils/dom.js';
import { clearFieldErrors, clearErrorOnInput, setLoading, showFieldErrors } from '../../utils/form.js';
import { showError } from '../../utils/errorDisplay.js';

applyTranslations();
document.getElementById('lang-switch').append(languageToggle());

const form = document.getElementById('reset-form');
const notice = document.getElementById('reset-notice');
const submitBtn = form.querySelector('[type="submit"]');
const resetToken = new URLSearchParams(window.location.hash.slice(1)).get('token');

// A notice with an optional link under the text.
function showNotice(variant, title, text, linkText, linkHref) {
  let link = null;
  if (linkText) {
    link = el('p', {}, el('a', { href: linkHref }, linkText));
  }
  notice.replaceChildren(
    el('div', { class: `alert alert--${variant}`, role: 'status' }, el('strong', { class: 'alert__title' }, title), el('p', { class: 'alert__text' }, text), link),
  );
}

// Alt. flow 2: expired, used or missing link -> offer a new one on the login page.
function showExpired() {
  form.hidden = true;
  showNotice('danger', t('login.resetExpiredTitle'), t('login.resetExpiredText'), t('login.resetSendNew'), '../../index.html#recover');
}

clearErrorOnInput(form);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFieldErrors(form);

  const newPassword = form.elements.newPassword.value;
  const repeatPassword = form.elements.repeatPassword.value;
  const problems = [];
  if (!newPassword) problems.push({ field: 'newPassword', message: t('login.passwordRequired') });
  if (newPassword !== repeatPassword) problems.push({ field: 'repeatPassword', message: t('login.passwordMismatch') });
  if (problems.length) {
    showFieldErrors(form, problems);
    return;
  }

  setLoading(submitBtn, true);
  try {
    await api.post('/auth/password/reset', { body: { resetToken, newPassword }, auth: false, redirectOn401: false });
    form.hidden = true;
    showNotice('success', t('login.resetDoneTitle'), t('login.resetDoneText'), t('login.backToLogin'), '../../index.html');
  } catch (err) {
    if (err.code === 'TOKEN_EXPIRED') {
      showExpired();
    } else {
      showError(err, { form }); // 422: the broken password rules under the field
    }
  } finally {
    setLoading(submitBtn, false);
  }
});

if (resetToken) {
  submitBtn.disabled = false;
} else {
  showExpired();
}
