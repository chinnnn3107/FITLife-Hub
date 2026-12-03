import { start, api, el, replaceChildren, input, field, section, button, table, all, action, showError } from '../retail/ui.js';
import { openModal, closeModal } from '../../components/modal.js';
import { badge, statusBadge } from '../../components/badge.js';
import { toast } from '../../components/toast.js';
import { appUrl } from '../../core/paths.js';
import { initials } from '../../utils/dom.js';
import { clearErrorOnInput, clearFieldErrors, serializeForm, setLoading } from '../../utils/form.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { formatMemberCode, parseScan } from '../../utils/memberCode.js';
import { t } from '../../i18n/index.js';

const page = start('members', ['RECEPTIONIST']);
const label = (key, values) => t('staff.members.' + key, values);
const muted = (value) => el('p', { class: 'u-small u-muted' }, value);

if (page) setup(page);

function setup({ root }) {
  const search = input('memberQuery', 'text', { required: true, autocomplete: 'off', placeholder: 'FL-00128 / 0901234128' });
  const submit = el('button', { type: 'submit', class: 'btn btn--primary' }, label('lookup'));
  const form = el('form', { class: 'retail-toolbar' }, field('memberLookup', search), submit,
    el('a', { class: 'btn btn--outline', href: appUrl('pages/staff/checkout.html') }, label('sell')));
  const profile = el('div', { class: 'u-stack', 'aria-live': 'polite' }, muted(label('emptyProfile')));
  const directory = el('div', {});
  root.append(muted(label('intro')), el('section', { class: 'card retail-section' }, form),
    section('memberProfile', profile), section('memberDirectory', directory));

  let selection = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const scannedCode = search.value.trim();
    let query = parseScan(scannedCode);
    // UC 2.5: a short number is the member ID (3 = FL-00003).
    if (!query && /^\d{1,8}$/.test(scannedCode)) query = { memberId: Number(scannedCode) };
    if (!query) {
      toast.warning(t('staff.checkin.badScan'));
      return;
    }
    const requestId = ++selection;
    replaceChildren(profile, muted(label('loading')));
    action(submit, async () => {
      try {
        const [member] = await api.get('/members', { query });
        if (requestId !== selection) return;
        if (member) await showProfile(member, requestId);
        else showNotFound(scannedCode);
      } catch (error) {
        if (requestId !== selection) return;
        replaceChildren(profile, muted(label('emptyProfile')));
        throw error;
      }
    });
  });

  // UC 2.5 alternative flow 3: no member found, offer to create the account together with a package purchase (UC 2.1).
  function showNotFound(scannedCode) {
    replaceChildren(profile,
      muted(label('notFound', { query: scannedCode })),
      el('p', {}, el('a', { class: 'btn btn--primary btn--sm', href: appUrl('pages/staff/checkout.html?customer=new') },
        t('memberData.members.createWithPackage'))));
  }

  async function showProfile(member, requestId) {
    const { memberId } = member;
    const code = formatMemberCode(memberId);
    search.value = code;
    const [packages, loyalty, eligibility] = await Promise.all([
      all(`/members/${memberId}/purchased-packages`),
      api.get(`/members/${memberId}/loyalty`),
      api.get('/check-ins/eligibility', { query: { memberId } }),
    ]);
    if (requestId !== selection) return;
    const active = eligibility.accountStatus === 'ACTIVE';
    const open = eligibility.openCheckIn;
    function renderProfile() {
      const valid = packages.some((pkg) => pkg.state === 'VALID');
      // UC 2.5: "Cập nhật hồ sơ hội viên" opens the profile dialog; after saving the card shows the new values.
      const edit = el('button', { type: 'button', class: 'btn btn--outline btn--sm' }, t('memberData.members.edit'));
      edit.addEventListener('click', () => action(edit, () => openEdit(member, () => {
        if (requestId === selection) renderProfile();
        loadDirectory().catch(showError);
      })));
      replaceChildren(profile,
        el('div', { class: 'retail-choice' }, muted(label('profileHint')),
          badge(label(valid && active ? 'validToday' : 'cannotCheckIn'), valid && active ? 'success' : 'warning')),
        el('div', { class: 'desk-profile' }, el('span', { class: 'desk-profile__avatar', 'aria-hidden': 'true' }, initials(member.fullName)),
          el('div', {}, el('h2', {}, member.fullName), muted([code, member.phoneNumber, member.email].filter(Boolean).join(' · ')),
            badge(label('tierPoints', { tier: member.tier.tierName, points: loyalty.loyaltyPoints }), 'info'), ' ',
            badge(label('discount', { rate: member.tier.discountPercent })))),
        el('div', {}, edit),
        el('div', { class: 'retail-fields' },
          el('div', {}, muted(label('currentStatus')),
            el('strong', {}, open ? label('checkedIn', { when: formatDateTime(open.checkInTime), branch: open.branchName }) : label('notCheckedIn'))),
          el('div', {}, muted(label('account')), statusBadge(eligibility.accountStatus))),
        el('h3', {}, label('purchased')),
        table([
          ['name', (pkg) => pkg.package.packageName],
          ['date', (pkg) => `${formatDate(pkg.startDate)} – ${formatDate(pkg.endDate)}`],
          ['packageState', (pkg) => statusBadge(pkg.state)],
        ], packages, { emptyKey: 'noMemberPackages' }),
        el('a', { class: 'btn btn--primary', href: appUrl('pages/staff/checkin.html') }, label(open ? 'goCheckOut' : 'goCheckIn')));
    }

    renderProfile();
  }

  async function loadDirectory(pageNumber = 1) {
    const { data, meta } = await api.get('/members', { query: { page: pageNumber, pageSize: 10 }, raw: true });
    const previous = button('previousPage', () => action(previous, () => loadDirectory(pageNumber - 1)));
    const next = button('nextPage', () => action(next, () => loadDirectory(pageNumber + 1)));
    previous.disabled = pageNumber <= 1;
    next.disabled = pageNumber >= meta.totalPages;
    replaceChildren(directory, muted(label('memberCount', { count: meta.totalItems })), table([
      ['memberName', (member) => el('div', {}, el('strong', {}, member.fullName), muted(formatMemberCode(member.memberId)))],
      ['phoneNumber', (member) => member.phoneNumber ?? '—'],
      ['tier', (member) => member.tier.tierName],
      ['validPackages', (member) => member.validPackages],
      ['memberAccount', (member) => statusBadge(member.accountStatus.toUpperCase())],
      [null, (member) => {
        const details = button('memberDetails', () => action(details, async () => {
          const requestId = ++selection;
          replaceChildren(profile, muted(label('loading')));
          try {
            await showProfile(member, requestId);
            if (requestId === selection) profile.scrollIntoView({ block: 'nearest' });
          } catch (error) {
            if (requestId !== selection) return;
            replaceChildren(profile, muted(label('emptyProfile')));
            throw error;
          }
        }));
        return details;
      }],
    ], data), meta.totalPages > 1 ? [previous, next] : null);
  }

  setupProfileDialog();
  loadDirectory().catch(showError);
}

// ---------- UC 2.5: correct the member's profile ----------

const EDIT_FIELDS = ['fullName', 'phoneNumber', 'email', 'nationalId', 'gender', 'dateOfBirth'];
let editing = null; // { member, saved } while the dialog is open

/** Reads the full profile (national ID, gender, date of birth), fills the dialog and opens it. */
async function openEdit(member, saved) {
  const full = await api.get(`/members/${member.memberId}`);
  editing = { member: member, full: full, saved: saved };
  const form = document.getElementById('profile-form');
  clearFieldErrors(form);
  for (const name of EDIT_FIELDS) form.elements[name].value = full[name] ?? '';
  openModal('profile-dialog');
}

/** Only the fields that changed are sent. */
function changes(form) {
  const data = serializeForm(form);
  const body = {};
  for (const name of EDIT_FIELDS) {
    const value = String(data[name] ?? '').trim();
    if (value !== String(editing.full[name] ?? '')) body[name] = value;
  }
  return body;
}

async function save(event) {
  event.preventDefault();
  const form = event.currentTarget;
  clearFieldErrors(form);
  const body = changes(form);
  if (Object.keys(body).length === 0) {
    closeModal('profile-dialog');
    toast.info(t('memberData.profile.noChange'));
    return;
  }
  const saveButton = document.getElementById('profile-save');
  setLoading(saveButton, true);
  try {
    const updated = await api.patch(`/members/${editing.member.memberId}`, { body });
    // The profile card keeps the same member object, so copy the new values into it.
    editing.member.fullName = updated.fullName;
    editing.member.phoneNumber = updated.phoneNumber;
    editing.member.email = updated.email;
    closeModal('profile-dialog');
    toast.success(t('memberData.profile.saved'));
    editing.saved();
  } catch (err) {
    // 409 DUPLICATE_VALUE names the used fields without a text of their own: say why on each field.
    if (err.code === 'DUPLICATE_VALUE') {
      for (const d of err.details) if (!d.message) d.message = t('errors.DUPLICATE_VALUE');
    }
    showError(err, { form }); // the dialog stays open; nothing was saved
  } finally {
    setLoading(saveButton, false);
  }
}

function setupProfileDialog() {
  const form = document.getElementById('profile-form');
  clearErrorOnInput(form);
  form.addEventListener('submit', save);
  document.getElementById('profile-cancel').addEventListener('click', () => closeModal('profile-dialog'));
}
