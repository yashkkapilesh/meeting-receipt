// Redaction for shareable output: emails, phone numbers, attendee names and a custom names list.

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d{2,4}(?:[\s.-]\d{2,4}){1,4}/g;
const DATE_LIKE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RE = /\bhttps?:\/\/\S+/gi;

/**
 * Escape a string for use inside a RegExp.
 * @param {string} s
 */
function reEscape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a redactor for free text.
 * @param {string[]} names names to replace (attendee names, the custom list)
 * @returns {(s: string) => string}
 */
export function makeRedactor(names) {
  const list = [...new Set(names.map((n) => String(n).trim()).filter((n) => n.length >= 2))].sort((a, b) => b.length - a.length);
  /** @type {RegExp|null} */
  let nameRe = null;
  if (list.length) {
    const parts = [];
    for (const n of list) {
      parts.push(reEscape(n));
      const first = n.split(/\s+/)[0];
      if (first.length >= 3 && first !== n) parts.push(reEscape(first));
    }
    nameRe = new RegExp(`(?<![\\p{L}\\p{N}])@?(?:${[...new Set(parts)].join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  }
  return (s) => {
    let t = String(s ?? '').replace(URL_RE, '[link]').replace(EMAIL, '[email]').replace(PHONE, (m) => (m.replace(/\D/g, '').length >= 7 && !DATE_LIKE.test(m) ? '[phone]' : m));
    if (nameRe) t = t.replace(nameRe, '[name]');
    return t;
  };
}
