/**
 * pages/account/settings.html - "Cài đặt tài khoản" of the UI/UX Prototype (UC 2.4), for every role.
 * The page mounts the shell of the user's own portal.
 *   Staff and managers: GET /employees/me (read only here; the Admin edits staff profiles).
 *   Members: GET /members/me (contact details are edited on the member profile page).
 *   Everyone: POST /auth/password/change (js/components/passwordCard.js).
 */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { portalForRole, roleLabel, ROLES } from '../../config.js';
import { getSession } from '../../core/session.js';
import { passwordCard } from '../../components/passwordCard.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatMemberCode } from '../../utils/memberCode.js';
import { showError } from '../../utils/errorDisplay.js';
import { goTo } from '../../core/paths.js';
import { t } from '../../i18n/index.js';

const tx = (key, values) => t(`account.${key}`, values);
const session = getSession();
const portal = session ? portalForRole(session.user.role) : null;
if (!portal) goTo('index.html');
const ctx = portal ? mountShell({ portal, active: 'account' }) : null;

async function renderProfile(user, mock) {
  const isMember = user.role === ROLES.MEMBER;
  document.getElementById('eyebrow').textContent = tx('eyebrow', { role: roleLabel(user.role) });
  document.getElementById('profile-note').textContent = isMember ? tx('memberNote') : tx('staffNote');
  const fact = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value || '—'));
  try {
    const me = mock ? {} : await api.get(isMember ? '/members/me' : '/employees/me');
    document.getElementById('profile-code').textContent = isMember ? formatMemberCode(user.personId) : `ST-${String(user.personId).padStart(4, '0')}`;
    replaceChildren(document.getElementById('profile'), [
      fact(tx('fullName'), me.fullName || user.fullName),
      fact(tx('phone'), me.phoneNumber),
      fact(tx('email'), me.email),
      fact(tx('role'), roleLabel(user.role)),
      isMember ? null : fact(tx('branch'), user.branchName || me.branch?.branchName),
    ]);
  } catch (err) {
    showError(err);
  }
}

if (ctx) {
  document.getElementById('cols').append(passwordCard({ mock: ctx.session.mock }));
  renderProfile(ctx.user, ctx.session.mock);
}
