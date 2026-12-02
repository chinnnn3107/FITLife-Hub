/**
 * index.html - log in with email + password (UC 2.2) and route to the role's portal.
 * SAD 4.7 + API Contract v1.1 Table 13 (the email of the account is the login name):
 *   POST /auth/login  { email, password }
 *     -> data: { accessToken, tokenType, expiresIn, user: { accountId, role, personId, fullName, branchId } }
 *     errors: 401 INVALID_CREDENTIALS, 403 ACCOUNT_DISABLED, 429 RATE_LIMITED
 *   GET /auth/me -> { accountId, role, personId, fullName, branchId, branchName } (adds the branch name)
 * The JWT is kept in sessionStorage, so the session ends when the tab closes (no "remember me").
 */
import { api } from '../api/apiClient.js';
import { DEV_MODE, PORTALS, ROLES, portalForRole, roleLabel } from '../config.js';
import { t, applyTranslations } from '../i18n/index.js';
import { languageToggle } from '../layout/shell.js';
import { setSession, getSession } from '../core/session.js';
import { goTo } from '../core/paths.js';
import { startMockSession } from '../core/devSession.js';
import { el } from '../utils/dom.js';
import { serializeForm, clearFieldErrors, clearErrorOnInput, setLoading, showFieldErrors } from '../utils/form.js';
import { showError } from '../utils/errorDisplay.js';
import { openModal, closeModal } from '../components/modal.js';

// Remove parameters left by the old native GET form, without retaining credentials in the URL.
const pageUrl = new URL(window.location.href);
if (pageUrl.searchParams.has('email') || pageUrl.searchParams.has('password')) {
  pageUrl.searchParams.delete('email');
  pageUrl.searchParams.delete('password');
  window.history.replaceState(null, '', pageUrl.pathname + pageUrl.search + pageUrl.hash);
}

applyTranslations();
document.getElementById('lang-switch').append(languageToggle());

const form = document.getElementById('login-form');
const notice = document.getElementById('login-notice');
const submitBtn = form.querySelector('[type="submit"]');

function goHome(role) {
  const portal = portalForRole(role);
  goTo(portal ? PORTALS[portal].home : 'index.html');
}

function showNotice(variant, title, text) {
  notice.replaceChildren(
    el('div', { class: `alert alert--${variant}`, role: 'status' }, el('strong', { class: 'alert__title' }, title), el('p', { class: 'alert__text' }, text)),
  );
}

// Coming back from an expired session, or a visitor who opened a portal page (UC 2.45 AF2)
const params = new URLSearchParams(window.location.search);
if (params.get('reason') === 'session-expired') {
  showNotice('warning', t('login.sessionExpiredTitle'), t('login.sessionExpiredText'));
} else if (params.get('reason') === 'login-required') {
  const page = (params.get('page') || '').replace(/\/$/, '');
  const groupClasses = page === 'member/group-classes';
  showNotice('info', t('login.loginRequiredTitle'), groupClasses ? t('login.loginRequiredGroup') : t('login.loginRequiredText'));
}

/** Session user summary (SAD 4.7: ID, name, role and branch) from /auth/login or /auth/me. */
function toSessionUser(u) {
  return {
    accountId: u.accountId,
    personId: u.personId, // memberId or employeeId
    fullName: u.fullName,
    role: u.role,
    branchId: u.branchId ?? null,
    branchName: u.branchName ?? null,
  };
}

// Already logged in with a real session -> skip the form
const existing = getSession();
if (existing && !existing.mock && !window.location.hash) goHome(existing.user.role);

clearErrorOnInput(form);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFieldErrors(form);

  const { email, password } = serializeForm(form);
  const emailInput = form.elements.email;
  const missing = [];
  if (!email) missing.push({ field: 'email', message: t('login.emailRequired') });
  else if (emailInput.validity.typeMismatch) missing.push({ field: 'email', message: t('login.emailInvalid') });
  if (!password) missing.push({ field: 'password', message: t('login.passwordRequired') });
  if (missing.length) {
    showFieldErrors(form, missing);
    return;
  }

  setLoading(submitBtn, true);
  try {
    const data = await api.post('/auth/login', {
      body: { email, password },
      auth: false,
      redirectOn401: false,
    });
    setSession({ token: data.accessToken, user: toSessionUser(data.user) });
    try {
      // The login answer has no branch name; /auth/me does (shown in the shell).
      const me = await api.get('/auth/me');
      setSession({ token: data.accessToken, user: toSessionUser(me) });
    } catch {
      /* not critical: the shell shows "—" for the branch */
    }
    goHome(data.user.role);
  } catch (err) {
    if (err.status === 401) {
      showNotice('danger', t('login.wrongTitle'), t('login.wrongText'));
    } else if (err.code === 'ACCOUNT_DISABLED') {
      showNotice('danger', t('login.disabledTitle'), t('login.disabledText'));
    } else {
      showError(err, { form });
    }
  } finally {
    setLoading(submitBtn, false);
  }
});

// Enable submission only after the JavaScript submit handler has been attached.
submitBtn.disabled = false;

// ---- UC 2.3 "Forgot password?" (prototype recoverModal) ----
// POST /auth/password/forgot { email } -> 202 with the same message for every email,
// 503 SERVICE_UNAVAILABLE when the mail server is down, 429 RATE_LIMITED.
const recoverDialog = document.getElementById('recover-dialog');
const recoverForm = document.getElementById('recover-form');
const recoverBtn = recoverForm.querySelector('[type="submit"]');
clearErrorOnInput(recoverForm);

function openRecover() {
  clearFieldErrors(recoverForm);
  recoverForm.elements.email.value = form.elements.email.value.trim();
  openModal(recoverDialog);
  recoverForm.elements.email.focus();
}

document.getElementById('forgot-link').addEventListener('click', (event) => {
  event.preventDefault();
  openRecover();
});
document.getElementById('recover-cancel').addEventListener('click', () => closeModal(recoverDialog));

recoverForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFieldErrors(recoverForm);
  const emailInput = recoverForm.elements.email;
  const email = emailInput.value.trim();
  if (!email || emailInput.validity.typeMismatch) {
    showFieldErrors(recoverForm, [{ field: 'email', message: t(email ? 'login.emailInvalid' : 'login.emailRequired') }]);
    return;
  }

  setLoading(recoverBtn, true);
  try {
    await api.post('/auth/password/forgot', { body: { email }, auth: false, redirectOn401: false });
    closeModal(recoverDialog);
    showNotice('success', t('login.recoverSentTitle'), t('login.recoverSentText'));
  } catch (err) {
    showError(err, { form: recoverForm });
  } finally {
    setLoading(recoverBtn, false);
  }
});

// The reset page sends "Send a new link" back here as index.html#recover.
if (window.location.hash === '#recover') openRecover();

// ---- Developer preview (localhost only) ----
if (DEV_MODE) {
  const panel = document.getElementById('dev-preview');
  const holder = document.getElementById('dev-roles');
  panel.hidden = false;
  Object.values(ROLES).forEach((role) => {
    holder.append(
      el(
        'button',
        {
          class: 'login-demo__role',
          type: 'button',
          onClick: () => {
            startMockSession(role);
            goHome(role);
          },
        },
        roleLabel(role),
      ),
    );
  });
}
