// Role-rate presets and attendee-to-role resolution. Rates are fully loaded hourly costs
// (salary, benefits, overhead), deliberately round numbers. Edit them in config or the web app.

/**
 * Hourly rates per role, in the report currency.
 * @type {Record<string, {rate: number, label: string, short: string}>}
 */
export const RATE_PRESETS = {
  engineer: { rate: 100, label: 'Engineer', short: 'Engineer' },
  'senior-engineer': { rate: 130, label: 'Senior engineer', short: 'Sr engineer' },
  pm: { rate: 115, label: 'Product manager', short: 'PM' },
  designer: { rate: 95, label: 'Designer', short: 'Designer' },
  researcher: { rate: 95, label: 'Researcher', short: 'Researcher' },
  data: { rate: 105, label: 'Data / analytics', short: 'Data' },
  em: { rate: 140, label: 'Engineering manager', short: 'Eng manager' },
  director: { rate: 180, label: 'Director', short: 'Director' },
  vp: { rate: 230, label: 'VP', short: 'VP' },
  exec: { rate: 300, label: 'Executive', short: 'Executive' },
  sales: { rate: 90, label: 'Sales', short: 'Sales' },
  support: { rate: 60, label: 'Support', short: 'Support' },
  marketing: { rate: 90, label: 'Marketing', short: 'Marketing' },
  other: { rate: 100, label: 'Other', short: 'Other' },
  external: { rate: 0, label: 'External guest', short: 'External' },
};

/** Default role for people the roster does not mention. */
export const DEFAULT_ROLE = 'other';

/**
 * Hints from a display name or address to a role, used only when `guessRoles` is on.
 * @type {[RegExp, string][]}
 */
export const ROLE_HINTS = [
  [/\b(?:ceo|cto|cfo|coo|cpo|founder)\b/i, 'exec'],
  [/\bvp\b|vice president/i, 'vp'],
  [/\bdirector\b|\bhead of\b/i, 'director'],
  [/\b(?:em|eng(?:ineering)? manager)\b/i, 'em'],
  [/\b(?:pm|product manager|product owner|po)\b/i, 'pm'],
  [/\bdesign/i, 'designer'],
  [/\bresearch/i, 'researcher'],
  [/\b(?:data|analyst|analytics)\b/i, 'data'],
  [/\bsupport|\bcx\b|success/i, 'support'],
  [/\bsales|\bae\b|account exec/i, 'sales'],
  [/\bmarketing|growth/i, 'marketing'],
  [/\bsenior eng|staff eng|principal/i, 'senior-engineer'],
  [/\beng(?:ineer)?\b|developer|\bdev\b/i, 'engineer'],
];

/**
 * @typedef {{
 *   rates?: Record<string, number>, people?: Record<string, string>, defaultRole?: string,
 *   domains?: string[], guessRoles?: boolean
 * }} RateConfig
 */

/**
 * Merge preset rates with overrides. Unknown roles in overrides are added.
 * @param {Record<string, number>} [overrides]
 * @returns {Record<string, number>}
 */
export function rateTable(overrides = {}) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const [k, v] of Object.entries(RATE_PRESETS)) out[k] = v.rate;
  for (const [k, v] of Object.entries(overrides ?? {})) {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0 && n <= 100_000) out[normRole(k)] = n;
  }
  return out;
}

/**
 * @param {string} s
 */
export function normRole(s) {
  return String(s).trim().toLowerCase().replace(/[\s_]+/g, '-');
}

/**
 * Human label for a role id.
 * @param {string} role
 */
export function roleLabel(role) {
  return RATE_PRESETS[role]?.label ?? role.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * Short label for tight table cells ("Eng manager").
 * @param {string} role
 */
export function roleShort(role) {
  return RATE_PRESETS[role]?.short ?? roleLabel(role);
}

/**
 * Resolve a person's role: roster by email, then by name, then external domain, then hints, then default.
 * @param {{email: string, name: string}} p
 * @param {RateConfig} cfg
 * @param {Set<string>} internalDomains
 * @returns {{role: string, external: boolean, source: 'roster'|'domain'|'hint'|'default'}}
 */
export function resolveRole(p, cfg, internalDomains) {
  /** @type {Record<string, string>} */
  const people = {};
  for (const [k, v] of Object.entries(cfg.people ?? {})) people[k.trim().toLowerCase()] = normRole(v);
  const byEmail = people[p.email];
  if (byEmail) return { role: byEmail, external: byEmail === 'external', source: 'roster' };
  const byName = people[p.name.trim().toLowerCase()];
  if (byName) return { role: byName, external: byName === 'external', source: 'roster' };
  const domain = p.email.includes('@') ? p.email.split('@').pop() ?? '' : '';
  if (domain && internalDomains.size && !internalDomains.has(domain)) return { role: 'external', external: true, source: 'domain' };
  if (cfg.guessRoles) {
    for (const [re, role] of ROLE_HINTS) if (re.test(p.name)) return { role, external: false, source: 'hint' };
  }
  return { role: normRole(cfg.defaultRole ?? DEFAULT_ROLE), external: false, source: 'default' };
}
