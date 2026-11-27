/**
 * Keeps every KPI value (.stat__value) on one line: a value wider than its tile, such as "372.585.000 ₫",
 * gets a smaller font size (never under 20px); short values keep the prototype's 34px.
 * Runs whenever the page adds or changes KPI tiles and when the window is resized.
 *   import { watchStatValues } from '../utils/fitStatValues.js'; watchStatValues();
 */
const MIN_PX = 20;

function fit(value) {
  value.style.fontSize = '';
  const available = value.clientWidth;
  if (!available) return;
  let size = parseFloat(getComputedStyle(value).fontSize);
  while (value.scrollWidth > available && size > MIN_PX) {
    size -= 1;
    value.style.fontSize = `${size}px`;
  }
}

function fitAll() {
  document.querySelectorAll('.stat__value').forEach(fit);
}

export function watchStatValues() {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    // setTimeout, not requestAnimationFrame: frames do not run in a background tab.
    setTimeout(() => {
      queued = false;
      fitAll();
    }, 0);
  };
  new MutationObserver((records) => {
    if (records.some((r) => r.target.closest?.('.stat') || [...r.addedNodes].some((n) => n.nodeType === 1 && (n.matches('.stat, .stat__value') || n.querySelector?.('.stat__value'))))) {
      schedule();
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener('resize', schedule);
  schedule();
}
