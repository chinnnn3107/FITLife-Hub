/** Member portal home - layout template (real data: UC 2.8, 2.15). */
import { mountShell } from '../../layout/shell.js';
import { api } from '../../api/apiClient.js';
import { appUrl } from '../../core/paths.js';
import { el, replaceChildren } from '../../utils/dom.js';
import { formatDate, formatNumber } from '../../utils/format.js';
import { showError } from '../../utils/errorDisplay.js';

const ctx = mountShell({ portal: 'member', active: 'home' });

const MOCK = {
  package: { name: 'Gold', status: 'ACTIVE', ptLeft: 6, validUntil: '2027-01-31' },
  loyalty: { points: 1250, tier: 'Silver' },
  upcoming: [],
};

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function renderUpcoming(list) {
  const box = document.getElementById('upcoming');
  if (!list.length) {
    replaceChildren(
      box,
      el(
        'div',
        { class: 'empty-state' },
        el('strong', { class: 'empty-state__title' }, 'No sessions booked'),
        el('p', {}, 'Book a PT session or join a yoga class.'),
        el('a', { class: 'btn btn--primary', href: appUrl('pages/member/book-pt.html') }, 'Book PT session'),
      ),
    );
    return;
  }
  replaceChildren(
    box,
    el('ul', { class: 'u-stack' }, list.map((s) => el('li', {}, `${formatDate(s.startAt)} · ${s.title}`))),
  );
}

if (ctx) {
  document.getElementById('greeting-time').textContent = greeting();
  document.getElementById('greeting-name').textContent = ctx.user.fullName;

  (async () => {
    try {
      const data = ctx.session.mock ? MOCK : await api.get('/members/me/overview');
      document.getElementById('pkg-label').textContent = `${data.package.name} package · ${data.package.status.toLowerCase()}`;
      document.getElementById('pkg-pt').textContent = formatNumber(data.package.ptLeft);
      document.getElementById('pkg-until').textContent = formatDate(data.package.validUntil);
      document.getElementById('pts').textContent = formatNumber(data.loyalty.points);
      document.getElementById('tier').textContent = data.loyalty.tier;
      renderUpcoming(data.upcoming);
    } catch (err) {
      showError(err);
    }
  })();
}
