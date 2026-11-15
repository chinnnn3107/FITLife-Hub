// Small line-icon sprite + helpers shared by the mockups.
const P = {
  home:'<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  cal:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  login:'<path d="M10 17l5-5-5-5M15 12H3"/><path d="M14 4h5a2 2 0 012 2v12a2 2 0 01-2 2h-5"/>',
  logout:'<path d="M14 17l5-5-5-5M19 12H7"/><path d="M10 4H5a2 2 0 00-2 2v12a2 2 0 002 2h5"/>',
  receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0"/><path d="M16 4.5a3.5 3.5 0 010 7M21.5 20a6.5 6.5 0 00-4-6"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert:'<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  x:'<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
  ok:'<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  qr:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.5M14 20h.5M17 17h4v4h-4"/>',
  camera:'<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="4"/>',
  chat:'<path d="M4 5h16v11H9l-5 4z"/>',
  bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  tool:'<path d="M14 7a4 4 0 105 5l-8 8-4-4 8-8"/>',
  star:'<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z"/>',
  chevron:'<path d="M9 6l6 6-6 6"/>',
  back:'<path d="M15 6l-6 6 6 6"/>',
  box:'<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  yoga:'<circle cx="12" cy="5" r="2"/><path d="M4 20c3-1 5-3 8-3s5 2 8 3M12 7v6M6 11l6 2 6-2"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>'
};
function I(n, cls){ return `<svg class="ico ${cls||''}" viewBox="0 0 24 24">${P[n]||''}</svg>`; }
document.addEventListener('DOMContentLoaded',()=>{
  document.querySelectorAll('[data-i]').forEach(el=>{ el.insertAdjacentHTML('afterbegin', I(el.dataset.i)); });
});
// Neutral silhouette used as a stand-in for a member's profile photo (no real faces).
function PHOTO(){ return `<svg viewBox="0 0 100 120" preserveAspectRatio="xMidYMid slice"><circle cx="50" cy="46" r="20" fill="#7d939c"/><path d="M12 120c4-26 20-38 38-38s34 12 38 38z" fill="#7d939c"/></svg>`; }
const STATE = new URLSearchParams(location.search).get('state') || 'default';
document.documentElement.dataset.state = STATE;
