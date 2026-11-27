/**
 * Footer of the public pages (UI/UX Prototype .landing-footer-grid / .landing-footer-copy):
 * brand and short text, "Khám phá" links, the branches and their opening hours and phone numbers.
 * The branch columns are filled from GET /branches (public, no token); they stay empty if it fails.
 */
import { api } from '../api/apiClient.js';
import { appUrl } from '../core/paths.js';
import { el, replaceChildren } from '../utils/dom.js';
import { t } from '../i18n/index.js';

export function publicFooter() {
  const tx = (key) => t(`publicFooter.${key}`);
  const branchList = el('ul', {});
  const contactList = el('ul', {});
  const footer = el(
    'footer',
    { class: 'site-footer' },
    el(
      'div',
      { class: 'site-footer__grid' },
      el('div', {}, el('strong', { class: 'brand__name' }, 'FIT', el('span', {}, 'LIFE')), el('p', {}, tx('about'))),
      el(
        'nav',
        { 'aria-label': tx('explore') },
        el('h3', {}, tx('explore')),
        el(
          'ul',
          {},
          [
            ['pages/public/home.html#branches', t('nav.public.branches')],
            ['pages/public/home.html#packages', t('nav.public.packages')],
            ['pages/public/home.html#products', t('nav.public.products')],
            ['pages/public/home.html#faq', t('nav.public.faq')],
          ].map(([href, label]) => el('li', {}, el('a', { href: appUrl(href) }, label))),
        ),
      ),
      el('nav', { 'aria-label': tx('branches') }, el('h3', {}, tx('branches')), branchList),
      el('div', {}, el('h3', {}, tx('contact')), contactList),
    ),
    el('div', { class: 'site-footer__copy' }, el('span', {}, `© ${new Date().getFullYear()} FITLife`), el('span', {}, tx('counterOnly'))),
  );

  api
    .get('/branches', { auth: false, redirectOn401: false })
    .then((branches) => {
      const list = branches || [];
      replaceChildren(branchList, list.map((b) => el('li', {}, el('a', { href: appUrl(`pages/public/home.html#branch-${b.branchId}`) }, b.branchName))));
      replaceChildren(
        contactList,
        list.map((b) =>
          el('li', {}, el('p', {}, `${b.branchName} · ${b.openTime} – ${b.closeTime}`), b.phoneNumber ? el('a', { href: `tel:${b.phoneNumber.replace(/\s/g, '')}` }, b.phoneNumber) : null),
        ),
      );
    })
    .catch(() => {});

  return footer;
}
