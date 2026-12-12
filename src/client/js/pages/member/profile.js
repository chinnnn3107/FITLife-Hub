/**
 * pages/member/profile.html - the member's own profile (UC 2.5).
 *   Shows the profile read-only (name, national ID, gender, date of birth, tier, account status) and lets the member change
 *   the phone number and the email. The other fields are corrected by staff (the server answers 403 if a Member sends them).
 * API (Contract v1.2, Section 4.3): GET | PATCH /members/me. A phone number or email of another account is 409 DUPLICATE_VALUE.
 */
import { mountShell } from '../../layout/shell.js';
import { memberData } from '../../api/memberData.js';
import { ApiError } from '../../api/apiClient.js';
import { toast } from '../../components/toast.js';
import { statusBadge } from '../../components/badge.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { clearErrorOnInput, clearFieldErrors, serializeForm, setLoading, showFieldErrors } from '../../utils/form.js';
import { formatDate } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';
import { passwordCard } from '../../components/passwordCard.js';
import { t } from '../../i18n/index.js';
import { tierLabel } from '../../components/rewards.js';

const ctx = mountShell({ portal: 'member', active: 'profile' });
// Security card of the prototype (UC 2.4): the member changes the password here.
if (ctx) document.querySelector('.page').append(passwordCard({ mock: ctx.session.mock }));
const $ = (id) => document.getElementById(id);
const label = (key) => t(`memberData.profile.${key}`);
const state = { member: null };

function fact(name, value) {
  return [el('dt', {}, label(`fields.${name}`)), el('dd', {}, value)];
}

function render(member) {
  state.member = member;
  replaceChildren(
    $('facts'),
    fact('fullName', member.fullName),
    fact('nationalId', member.nationalId),
    fact('gender', t(`memberData.gender.${member.gender}`)),
    fact('dateOfBirth', formatDate(member.dateOfBirth)),
    fact('registeredDate', formatDate(member.registeredDate)),
    fact('tier', tierLabel(member.tier)),
    fact('accountStatus', statusBadge(member.accountStatus)),
  );
  $('phoneNumber').value = member.phoneNumber;
  $('email').value = member.email;
}

/** Only the fields that changed are sent. */
function changes(form) {
  const data = serializeForm(form);
  const body = {};
  for (const name of ['phoneNumber', 'email']) if (data[name] !== state.member[name]) body[name] = data[name];
  return body;
}

// 409 DUPLICATE_VALUE names the fields: show the text on each field.
function showDuplicates(form, err) {
  const details = err.details.map((d) => ({ field: d.field, message: d.message || t('errors.DUPLICATE_VALUE') }));
  return showFieldErrors(form, details).length === 0;
}

async function save(event) {
  event.preventDefault();
  const form = event.currentTarget;
  clearFieldErrors(form);
  const body = changes(form);
  if (Object.keys(body).length === 0) {
    toast.info(label('noChange'));
    return;
  }
  const button = $('save');
  setLoading(button, true);
  try {
    render(await memberData.updateMember('me', body));
    toast.success(label('saved'));
  } catch (err) {
    if (err instanceof ApiError && err.code === 'DUPLICATE_VALUE' && err.details.length && showDuplicates(form, err)) return;
    showError(err, { form });
  } finally {
    setLoading(button, false);
  }
}

async function setup() {
  const form = $('contact');
  clearErrorOnInput(form);
  form.addEventListener('submit', save);
  try {
    render(await memberData.getMember('me'));
  } catch (err) {
    showError(err);
    replaceChildren($('facts'), el('dd', {}, label('loadError')));
  }
}

if (ctx) setup();
