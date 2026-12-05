// Meeting notes: split a notes file into per-meeting sections and detect decisions and action
// items with explicit, documented patterns. Browser-safe and deterministic.

/** Read at most this many characters of notes. */
export const MAX_NOTES_CHARS = 2_000_000;

/**
 * Decision patterns. Each is tested against one line; the first match wins.
 * Contributors: add patterns here with a test for "flags" and "does not flag".
 * @type {{id: string, re: RegExp}[]}
 */
export const DECISION_PATTERNS = [
  { id: 'label', re: /^(?:decision|decided|resolution|resolved|outcome|agreed)\s*[:\-–]\s*\S/i },
  { id: 'we-decided', re: /\b(?:we|team|group|they|leadership|[A-Z][a-z]+)\s+(?:have\s+|has\s+)?(?:decided|agreed|chose|chosen|committed)\b/ },
  { id: 'decided-to', re: /\b(?:decided|agreed)\s+(?:to|on|that)\b/i },
  { id: 'go-with', re: /\b(?:let'?s|we(?:'ll| will)?)\s+go\s+with\b|\bgoing\s+with\b/i },
  { id: 'final-call', re: /\bfinal\s+(?:call|decision|answer)\b/i },
  { id: 'approved', re: /\b(?:approved|signed\s+off|green-?lit|greenlit|ratified)\b/i },
  { id: 'no-go', re: /\b(?:we(?:'re| are| will)?\s+not\s+(?:doing|shipping|building)|killed|dropping|descoped|cut from scope)\b/i },
];

/** Lines that look like decisions but are not. */
export const NOT_DECISION = /\b(?:not\s+(?:yet\s+)?decided|undecided|no\s+decision|to\s+be\s+decided|tbd|need(?:s)?\s+to\s+decide|should\s+we|decide\s+(?:next|later|by)|pending\s+approval|not\s+approved|awaiting)\b|\?\s*$/i;

/**
 * Action-item patterns.
 * @type {{id: string, re: RegExp}[]}
 */
export const ACTION_PATTERNS = [
  { id: 'checkbox', re: /^[-*+]\s*\[\s?\]\s+\S/ },
  { id: 'label', re: /^(?:action(?:\s+item)?|ai|todo|to-do|next\s+step|follow[-\s]?up|owner)\s*[:\-–]\s*\S/i },
  { id: 'mention-to', re: /(?:^|\s)@[\w.-]+\s+(?:to|will)\s+\w/ },
  { id: 'name-will', re: /^(?:[-*+]\s+)?[A-Z][a-z]+(?:\s[A-Z][a-z]+)?\s+(?:will|to)\s+(?:send|share|draft|write|follow|book|schedule|update|review|check|ship|fix|prepare|create|set\s+up|reach|talk|email|own|investigate|confirm|circulate|file|post|run|finish|deliver)\b/ },
];

/** Completed checkboxes are not open action items. */
const DONE_BOX = /^[-*+]\s*\[[xX]\]/;

/**
 * @typedef {{text: string, line: number, pattern: string}} Decision
 * @typedef {{text: string, line: number, pattern: string, owner: string|null, due: string|null}} Action
 * @typedef {{heading: string, title: string, date: string|null, line: number, lines: {text: string, line: number}[]}} NoteSection
 */

/**
 * Strip list markers and Markdown emphasis from a line for display.
 * @param {string} s
 */
export function cleanLine(s) {
  return String(s)
    .replace(/^\s*(?:[-*+]|\d+[.)])\s*(?:\[[ xX]?\]\s*)?/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Is this line a decision? Returns the pattern id or null.
 * @param {string} line
 */
export function decisionPattern(line) {
  const t = cleanLine(line);
  if (t.length < 6 || NOT_DECISION.test(t)) return null;
  for (const p of DECISION_PATTERNS) if (p.re.test(t)) return p.id;
  return null;
}

/**
 * Is this line an open action item? Returns the pattern id or null.
 * @param {string} line
 */
export function actionPattern(line) {
  const raw = String(line).trim();
  if (DONE_BOX.test(raw)) return null;
  for (const p of ACTION_PATTERNS) if (p.re.test(p.id === 'checkbox' ? raw : cleanLine(raw))) return p.id;
  return null;
}

/**
 * Owner of an action item: @mention, "Name will/to", or "owner: X".
 * @param {string} text
 */
export function ownerOf(text) {
  const t = cleanLine(text);
  const m = /(?:^|\s)@([\w.-]+)/.exec(t) ?? /\bowner\s*[:=]\s*([A-Z][\w.-]*(?:\s[A-Z][\w.-]*)?)/i.exec(t) ?? /^(?:(?:[Aa]ction(?: item)?|AI|[Tt]odo|TODO|[Nn]ext step|[Ff]ollow[- ]?up)\s*[:\-–]\s*)?([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s+(?:will|to)\s+\w/.exec(t);
  return m ? m[1] : null;
}

/**
 * Due date of an action item: "by Friday", "by 2026-12-09", "due 9 Dec", "(Fri)".
 * @param {string} text
 */
export function dueOf(text) {
  const m = /\b(?:by|due|before)\s+((?:next\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|eod|eow|end of (?:day|week|month)|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)/i.exec(String(text));
  return m ? m[1] : null;
}

/**
 * Capitalise the first letter (display text is sentence case).
 * @param {string} s
 */
function cap(s) {
  return s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

/**
 * Detect decisions and actions in a block of lines.
 * @param {{text: string, line: number}[]} lines
 * @returns {{decisions: Decision[], actions: Action[]}}
 */
export function extract(lines) {
  /** @type {Decision[]} */
  const decisions = [];
  /** @type {Action[]} */
  const actions = [];
  let section = '';
  for (const { text, line } of lines) {
    const raw = text.trim();
    if (!raw) continue;
    const h = /^#{1,6}\s+(.*)$/.exec(raw);
    if (h) {
      section = h[1].toLowerCase();
      continue;
    }
    const underDecisions = /\bdecision|\bdecided|\boutcome|\bagreed/.test(section);
    const underActions = /\baction|\bnext step|\btodo|\bfollow/.test(section);
    const listItem = /^(?:[-*+]|\d+[.)])\s+/.test(raw);
    const a = actionPattern(raw) ?? (underActions && listItem && !DONE_BOX.test(raw) ? 'section' : null);
    const d = a ? null : decisionPattern(raw) ?? (underDecisions && listItem && !NOT_DECISION.test(cleanLine(raw)) ? 'section' : null);
    if (a) actions.push({ text: cap(cleanLine(raw).replace(/^(?:action(?:\s+item)?|ai|todo|to-do|next\s+step|follow[-\s]?up)\s*[:\-–]\s*/i, '')), line, pattern: a, owner: ownerOf(raw), due: dueOf(raw) });
    else if (d) decisions.push({ text: cap(cleanLine(raw).replace(/^(?:decision|decided|resolution|resolved|outcome|agreed)\s*[:\-–]\s*/i, '')), line, pattern: d });
  }
  return { decisions, actions };
}

/**
 * Split a Markdown notes file into sections, one per meeting. A section starts at a level 1-3
 * heading; a date in the heading (2026-12-01) pins it to that day's occurrence.
 * @param {string} text
 * @returns {NoteSection[]}
 */
export function splitNotes(text) {
  const lines = String(text ?? '').slice(0, MAX_NOTES_CHARS).split(/\r\n|\n|\r/);
  // Meeting sections use the shallowest heading level that occurs more than once
  // (so "# Notes, week 49" followed by "## Standup" ... splits at ##, and ### stays inside).
  /** @type {number[]} */
  const levels = [];
  for (const l of lines) {
    const h = /^(#{1,6})\s+\S/.exec(l);
    if (h) levels.push(h[1].length);
  }
  const repeated = [1, 2, 3, 4, 5, 6].find((lv) => levels.filter((x) => x === lv).length > 1);
  const level = repeated ?? levels[0] ?? 2;
  /** @type {NoteSection[]} */
  const out = [];
  /** @type {NoteSection|null} */
  let cur = null;
  lines.forEach((l, i) => {
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (h && h[1].length < level) {
      cur = null;
      return;
    }
    if (h && h[1].length === level) {
      const heading = h[2].trim();
      const dm = /(\d{4}-\d{2}-\d{2})/.exec(heading);
      const title = heading.replace(/\(?\d{4}-\d{2}-\d{2}\)?/, '').replace(/^[\s:\-–|,]+|[\s:\-–|,]+$/g, '').trim();
      cur = { heading, title, date: dm ? dm[1] : null, line: i + 1, lines: [] };
      out.push(cur);
    } else if (cur) cur.lines.push({ text: l, line: i + 1 });
  });
  return out.filter((s) => s.title || s.date);
}

/**
 * Normalise a title for matching ("Weekly Roadmap Review!" -> "weekly roadmap review").
 * @param {string} s
 */
export function normTitle(s) {
  return String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/**
 * Does a notes heading title refer to a meeting title?
 * @param {string} heading
 * @param {string} meeting
 */
export function titleMatches(heading, meeting) {
  const a = normTitle(heading);
  const b = normTitle(meeting);
  if (!a || !b) return false;
  if (a === b) return true;
  const short = a.length < b.length ? a : b;
  const long = a.length < b.length ? b : a;
  return short.length >= 6 && (` ${long} `).includes(` ${short} `);
}
