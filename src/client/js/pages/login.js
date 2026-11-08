/**
 * index.html - log in (UC 2.2) and route to the role's portal.
 * TODO(S3-06): confirm endpoint + response with backend:
 *   POST /auth/login  { username, password }  ->  data: { token, user: { id, fullName, role, branchId, branchName } }
 */
import { api } from '../api/apiClient.js';
import { DEV_MODE, PORTALS, ROLES, portalForRole, roleLabel } from '../config.js';
import { t, applyTranslations } from '../i18n/index.js';
import { languageItem } from '../layout/shell.js';
import { setSession, getSession } from '../core/session.js';
import { goTo } from '../core/paths.js';
import { startMockSession } from '../core/devSession.js';
import { el } from '../utils/dom.js';
import { serializeForm, clearFieldErrors, clearErrorOnInput, setLoading, showFieldErrors } from '../utils/form.js';
import { showError } from '../utils/errorDisplay.js';

applyTranslations();
document.getElementById('lang-switch').append(languageItem());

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

// Coming back from an expired session
if (new URLSearchParams(window.location.search).get('reason') === 'session-expired') {
  showNotice('warning', t('login.sessionExpiredTitle'), t('login.sessionExpiredText'));
}

// Already logged in with a real session -> skip the form
const existing = getSession();
if (existing && !existing.mock && !window.location.hash) goHome(existing.user.role);

clearErrorOnInput(form);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFieldErrors(form);

  const { username, password } = serializeForm(form);
  const missing = [];
  if (!username) missing.push({ field: 'username', message: t('login.usernameRequired') });
  if (!password) missing.push({ field: 'password', message: t('login.passwordRequired') });
  if (missing.length) {
    showFieldErrors(form, missing);
    return;
  }

  setLoading(submitBtn, true);
  try {
    const data = await api.post('/auth/login', {
      body: { username, password },
      auth: false,
      redirectOn401: false,
    });
    setSession({ token: data.token, user: data.user });
    goHome(data.user.role);
  } catch (err) {
    if (err.status === 401) {
      showNotice('danger', t('login.wrongTitle'), t('login.wrongText'));
    } else {
      showError(err, { form });
    }
  } finally {
    setLoading(submitBtn, false);
  }
});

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
          class: 'btn btn--outline btn--sm',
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
