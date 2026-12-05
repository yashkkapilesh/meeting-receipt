// Public API. Everything here is browser-safe (no node: imports).
export { analyze, findMeeting, byCost, money, moneyShort, fmtNum, makeHeadline, resolveConfig, hasAgenda, VERSION, TOOL } from './analyze.js';
export { parseIcs, parseTime, parseDuration, parseRrule, unfold, parseLine } from './ics.js';
export { occurrences, expandDays } from './recur.js';
export { extract, splitNotes, decisionPattern, actionPattern, ownerOf, dueOf, titleMatches, DECISION_PATTERNS, ACTION_PATTERNS } from './notes.js';
export { RATE_PRESETS, rateTable, resolveRole, roleLabel, DEFAULT_ROLE } from './rates.js';
export { RULES, runRules } from './rules/index.js';
export { makeRedactor } from './redact.js';
export { isoWeek, mondayOfWeek, resolveZone, wallToUtc, utcToWall } from './time.js';

/** @typedef {ReturnType<typeof import('./analyze.js').analyze>} Report */
