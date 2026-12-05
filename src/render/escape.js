// Escaping helpers. Every piece of user-derived text goes through one of these.

/**
 * Escape text for HTML/SVG/XML content and attribute values.
 * Also strips control characters that are invalid in XML 1.0.
 * @param {unknown} s
 * @returns {string}
 */
export function esc(s) {
  return String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escape text for inline Markdown (tables, emphasis). Neutralises HTML too,
 * because GitHub renders a subset of HTML inside Markdown.
 * @param {unknown} s
 * @returns {string}
 */
export function escMd(s) {
  return String(s ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_[\]|#!])/g, '\\$1');
}

/**
 * Truncate to a maximum number of characters with an ellipsis.
 * @param {string} s
 * @param {number} max
 */
export function truncate(s, max) {
  const t = String(s ?? '');
  return t.length > max ? `${t.slice(0, Math.max(0, max - 1)).trimEnd()}…` : t;
}
