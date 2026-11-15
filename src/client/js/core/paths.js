/**
 * Build URLs relative to the client root (the folder holding index.html),
 * so links work no matter how deep the current page is or where the
 * folder is served from.
 *
 *   appUrl('pages/member/home.html')  ->  http://localhost:5500/src/client/pages/member/home.html
 */

const CLIENT_ROOT = new URL('../../', import.meta.url);

export function appUrl(path = '') {
  return new URL(path, CLIENT_ROOT).href;
}

export function goTo(path) {
  window.location.assign(appUrl(path));
}

/** True when `path` (relative to the client root) is the page being shown. */
export function isCurrentPage(path) {
  return new URL(appUrl(path)).pathname === window.location.pathname;
}
