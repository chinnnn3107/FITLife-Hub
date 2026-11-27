/**
 * pages/public/home.html - the public landing page of the UI/UX Prototype (UC 2.6), one page with every section.
 * The menu items link to #packages, #branches, #products and #faq; the item of the section in view is highlighted.
 */
import { mountShell } from '../../layout/shell.js';
import { mountBranches, mountPackages, mountProducts } from './sections.js';

mountShell({ portal: 'public', active: 'home' });

mountPackages();
mountBranches().then((branches) => mountProducts(branches));

// Highlight the menu item of the section in view (prototype: the landing menu scrolls within the page).
const links = [...document.querySelectorAll('.pill-nav__link, .bottom-nav__link')].filter((a) => a.hash);
const sections = [...new Set(links.map((a) => a.hash.slice(1)))].map((id) => document.getElementById(id)).filter(Boolean);
// The current section is the last one whose top has passed under the sticky top bar.
function highlight() {
  const line = 160;
  let current = null;
  sections.forEach((section) => {
    if (section.getBoundingClientRect().top <= line) current = section.id;
  });
  links.forEach((a) => {
    if (a.hash === `#${current}`) a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  });
}
if (sections.length) {
  let queued = false;
  window.addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      highlight();
    }, 50);
  }, { passive: true });
  highlight();
}
