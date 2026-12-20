/**
 * Tiny i18n layer (EN ⇄ TR).
 *
 * The English copy lives in the HTML itself (good for SEO / no-JS). On load we
 * remember each element's English text and, when Turkish is selected, swap in
 * the strings from `content/i18n/tr.json`.
 *
 *   <p data-i18n="key">English text</p>
 *   <p data-i18n="key" data-i18n-html>English <b>html</b></p>
 *   <input data-i18n-attr="placeholder:key;aria-label:key2">
 *
 * Content stored as { en, tr } objects in /content/*.json is resolved with
 * `pick()`; ad-hoc dynamic strings use `tt(key, englishDefault)`.
 */

const STORAGE_KEY = 'lang';
const records = new Map(); // element → { text, attrs }
const listeners = new Set();
let dict = null;
let lang = document.documentElement.lang === 'tr' ? 'tr' : 'en';

function capture() {
  document.querySelectorAll('[data-i18n], [data-i18n-attr]').forEach((el) => {
    if (records.has(el)) return;
    const rec = { attrs: {} };
    if (el.hasAttribute('data-i18n')) {
      rec.text = el.hasAttribute('data-i18n-html') ? el.innerHTML : el.textContent;
    }
    const spec = el.getAttribute('data-i18n-attr');
    if (spec) {
      spec.split(';').forEach((pair) => {
        const [attr] = pair.split(':');
        if (attr) rec.attrs[attr.trim()] = el.getAttribute(attr.trim());
      });
    }
    records.set(el, rec);
  });
}

function apply() {
  const useTr = lang === 'tr' && dict;
  records.forEach((rec, el) => {
    if (el.hasAttribute('data-i18n')) {
      const key = el.getAttribute('data-i18n');
      const value = useTr && dict[key] !== undefined ? dict[key] : rec.text;
      if (el.hasAttribute('data-i18n-html')) el.innerHTML = value;
      else el.textContent = value;
    }
    const spec = el.getAttribute('data-i18n-attr');
    if (spec) {
      spec.split(';').forEach((pair) => {
        const [attr, key] = pair.split(':').map((s) => s.trim());
        if (!attr || !key) return;
        const value = useTr && dict[key] !== undefined ? dict[key] : rec.attrs[attr];
        if (value != null) el.setAttribute(attr, value);
      });
    }
  });
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
}

async function loadDict() {
  if (dict) return;
  try {
    const res = await fetch('content/i18n/tr.json');
    dict = await res.json();
  } catch (err) {
    console.warn('[i18n] could not load tr.json', err);
    dict = {};
  }
}

export const getLang = () => lang;

/** Resolve a `{en, tr}` object (or plain string) for the current language. */
export function pick(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  return value[lang] ?? value.en ?? '';
}

/** Translate a dynamic UI string: Turkish from tr.json, otherwise default. */
export function tt(key, en) {
  return lang === 'tr' && dict && dict[key] !== undefined ? dict[key] : en;
}

export function onLangChange(fn) {
  listeners.add(fn);
}

export async function setLang(next) {
  if (next !== 'en' && next !== 'tr') return;
  if (next === 'tr') await loadDict();
  lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch (e) { /* private mode */ }
  apply();
  listeners.forEach((fn) => fn(lang));
}

export async function initI18n() {
  capture();
  if (lang === 'tr') await loadDict();
  apply();
  document.querySelectorAll('[data-lang]').forEach((btn) =>
    btn.addEventListener('click', () => setLang(btn.dataset.lang))
  );
  document.documentElement.classList.remove('i18n-wait');
}
