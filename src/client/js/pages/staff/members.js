import { start, api, el, replaceChildren, text, input, field, section, button, table, all, action, showError } from '../retail/ui.js';
import { confirmDialog } from '../../components/modal.js';
import { badge, statusBadge } from '../../components/badge.js';
import { toast } from '../../components/toast.js';
import { appUrl } from '../../core/paths.js';
import { initials } from '../../utils/dom.js';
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
    const query = parseScan(scannedCode);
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
        else replaceChildren(profile, muted(label('notFound', { query: scannedCode })));
      } catch (error) {
        if (requestId !== selection) return;
        replaceChildren(profile, muted(label('emptyProfile')));
        throw error;
      }
    });
  });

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
    const spa = el('div', { class: 'spa-visit u-stack' });

    function renderSpa() {
      const visits = packages.filter((pkg) => pkg.package.packageType === 'SPA');
      replaceChildren(spa, el('h3', {}, label('spaTitle')), muted(label('spaNote')),
        visits.length ? visits.map((pkg) => {
          const count = pkg.remainingSessions ?? 0;
          const total = pkg.totalSessions ?? 0;
          const control = button('confirmSpa', () => action(control, async () => {
            const confirmed = await confirmDialog({
              title: label('confirmSpa'), confirmText: label('confirmSpa'),
              content: el('dl', { class: 'retail-totals spa-visit__summary' },
                el('dt', {}, text('memberName')), el('dd', {}, `${member.fullName} · ${code}`),
                el('dt', {}, label('package')), el('dd', {}, pkg.package.packageName),
                el('dt', {}, label('remaining')), el('dd', {}, `${count} → `, el('strong', {}, count - 1))),
            });
            if (!confirmed) return;
            const result = await api.post(`/purchased-packages/${pkg.purchasedPackageId}/spa-visits`);
            pkg.remainingSessions = result.remainingSessions;
            if (result.remainingSessions === 0) pkg.state = 'USED_UP';
            if (requestId === selection) renderProfile();
            toast.success(label('spaDone', { count: result.remainingSessions }));
          }), true);
          return el('div', { class: 'retail-choice spa-visit__item' },
            el('div', {}, el('strong', {}, pkg.package.packageName),
              muted(`${formatDate(pkg.startDate)} – ${formatDate(pkg.endDate)} · ${label('spaCounts', { total, used: total - count, count })}`)),
            active && pkg.state === 'VALID' && count > 0 ? control : statusBadge(active ? pkg.state : 'DISABLED'));
        }) : muted(label('spaEmpty')));
    }

    function renderProfile() {
      const valid = packages.some((pkg) => pkg.state === 'VALID');
      renderSpa();
      replaceChildren(profile,
        el('div', { class: 'retail-choice' }, muted(label('profileHint')),
          badge(label(valid && active ? 'validToday' : 'cannotCheckIn'), valid && active ? 'success' : 'warning')),
        el('div', { class: 'desk-profile' }, el('span', { class: 'desk-profile__avatar', 'aria-hidden': 'true' }, initials(member.fullName)),
          el('div', {}, el('h2', {}, member.fullName), muted([code, member.phoneNumber, member.email].filter(Boolean).join(' · ')),
            badge(label('tierPoints', { tier: member.tier.tierName, points: loyalty.loyaltyPoints }), 'info'), ' ',
            badge(label('discount', { rate: member.tier.discountPercent })))),
        el('div', { class: 'retail-fields' },
          el('div', {}, muted(label('currentStatus')),
            el('strong', {}, open ? label('checkedIn', { when: formatDateTime(open.checkInTime), branch: open.branchName }) : label('notCheckedIn'))),
          el('div', {}, muted(label('account')), statusBadge(eligibility.accountStatus))),
        spa,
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

  loadDirectory().catch(showError);
}
