/**
 * Tiny i18n (Vietnamese / English). No library.
 *
 * In JS:
 *   import { t } from '../../i18n/index.js';
 *   t('nav.member.home')                      -> "Trang chủ"
 *   t('staff.home.greeting', { name: 'Bình' }) -> "Xin chào, Bình"
 *
 * In HTML (filled by applyTranslations(), which mountShell() and the login
 * page call for you):
 *   <h1 data-i18n="management.dashboard.title">Tổng quan</h1>
 *   <input data-i18n-attr="placeholder:checkin.searchPlaceholder">
 *   <button data-i18n-attr="aria-label:common.close">  (several: "a:k1;b:k2")
 *
 * Missing key in the current language -> English -> the key itself
 * (and a console warning on localhost), so a missing translation is visible
 * but never breaks the page.
 */
import vi from './vi.js';
import en from './en.js';

export const LANGUAGES = Object.freeze({
  vi: { label: 'Tiếng Việt', dict: vi },
  en: { label: 'English', dict: en },
});

export const DEFAULT_LANG = 'vi';
const STORAGE_KEY = 'fitlife.lang';
const isLocalHost = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);

function readStoredLang() {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value && LANGUAGES[value] ? value : null;
  } catch {
    return null;
  }
}

let currentLang = readStoredLang() || DEFAULT_LANG;
document.documentElement.lang = currentLang;

export function getLang() {
  return currentLang;
}

/** Save the choice and reload so every page re-renders in the new language. */
export function setLang(lang) {
  if (!LANGUAGES[lang] || lang === currentLang) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage blocked: the switch only lasts for this page */
  }
  currentLang = lang;
  window.location.reload();
}

/** The language that isn't active (for a two-language toggle). */
export function otherLang() {
  return Object.keys(LANGUAGES).find((code) => code !== currentLang);
}

function lookup(dict, key) {
  return key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), dict);
}

/**
 * @param {string} key     dot path in the dictionary, e.g. 'errors.NETWORK_ERROR'
 * @param {object} [params] values for {placeholders}
 */
export function t(key, params) {
  // English singular: when n is 1 and the language has a "<key>One" text, use it ("1 day", not "1 days").
  if (params && Number(params.n) === 1 && typeof lookup(LANGUAGES[currentLang].dict, key + 'One') === 'string') {
    key = key + 'One';
  }
  let text = lookup(LANGUAGES[currentLang].dict, key);
  if (typeof text !== 'string') {
    text = lookup(en, key);
    if (isLocalHost) console.warn(`[i18n] missing "${key}" in ${currentLang}`); // eslint-disable-line no-console
  }
  if (typeof text !== 'string') return key;
  return params ? text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match)) : text;
}

/** True if the key exists (useful for optional texts such as server error codes). */
export function hasKey(key) {
  return typeof lookup(LANGUAGES[currentLang].dict, key) === 'string' || typeof lookup(en, key) === 'string';
}

/** Fill every [data-i18n] / [data-i18n-attr] under `root` (default: whole document). */
export function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((node) => {
    node.textContent = t(node.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-attr]').forEach((node) => {
    node.dataset.i18nAttr.split(';').forEach((pair) => {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key) node.setAttribute(attr, t(key));
    });
  });
  document.documentElement.lang = currentLang;
}
