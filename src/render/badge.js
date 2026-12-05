// README badge helpers (shields.io static badge + endpoint JSON).

/**
 * Badge colour from the share of meeting spend that produced a decision or an action.
 * @param {number} outcomeRate 0-1
 */
export function badgeColor(outcomeRate) {
  if (outcomeRate >= 0.75) return 'brightgreen';
  if (outcomeRate >= 0.6) return 'green';
  if (outcomeRate >= 0.45) return 'yellow';
  if (outcomeRate >= 0.3) return 'orange';
  return 'red';
}

/**
 * Escape a string for a shields.io static badge path segment.
 * @param {string} s
 */
function shieldsEscape(s) {
  return encodeURIComponent(s.replace(/-/g, '--').replace(/_/g, '__'));
}

/**
 * Static badge URL + markdown: "meeting yield | 7 decisions for $15.7k".
 * @param {{decisions: number, outcomeRate: number}} totals
 * @param {string} costShort e.g. "$15.7k"
 * @param {{label?: string, link?: string}} [opts]
 */
export function badge(totals, costShort, opts = {}) {
  const label = opts.label ?? 'meeting yield';
  const message = `${totals.decisions} decision${totals.decisions === 1 ? '' : 's'} for ${costShort}`;
  const color = badgeColor(totals.outcomeRate);
  const url = `https://img.shields.io/badge/${shieldsEscape(label)}-${shieldsEscape(message)}-${color}`;
  const link = opts.link ?? 'https://github.com/yashkkapilesh/meeting-receipt';
  return { label, message, color, url, markdown: `[![${label}: ${message}](${url})](${link})` };
}

/**
 * shields.io endpoint JSON (https://shields.io/badges/endpoint-badge).
 * @param {ReturnType<typeof badge>} b
 */
export function badgeEndpoint(b) {
  return { schemaVersion: 1, label: b.label, message: b.message, color: b.color };
}
