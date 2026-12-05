// Rule registry. Rules are deterministic: same calendar and notes, same findings.
// To add a rule, add an object to MEETING_RULES or DAY_RULES (see CONTRIBUTING.md).
import { MEETING_RULES } from './meetings.js';

/**
 * @typedef {'warning'|'notice'} Severity
 * @typedef {{
 *   ruleId: string, severity: Severity, title: string, message: string, fix: string,
 *   meetingIds: string[], date: string|null, cost: number, line: number|null
 * }} Finding
 * @typedef {{
 *   meetings: import('../analyze.js').Meeting[], days: import('../analyze.js').Day[],
 *   config: import('../analyze.js').ResolvedConfig, money: (n: number) => string
 * }} RuleContext
 * @typedef {{
 *   id: string, title: string, severity: Severity, description: string, fix: string,
 *   run: (ctx: RuleContext) => Partial<Finding>[]
 * }} Rule
 */

/** @type {Rule[]} */
export const DAY_RULES = [
  {
    id: 'back-to-back',
    title: 'Back-to-back run',
    severity: 'notice',
    description: 'Three or more meetings in a row with less than five minutes between them.',
    fix: 'Default to 25 and 50 minute meetings so every run has a gap.',
    run(ctx) {
      return ctx.days.filter((d) => d.longestRun >= 3).map((d) => ({
        message: `${d.label}: ${d.longestRun} meetings back to back.`,
        date: d.date,
        cost: 0,
      }));
    },
  },
  {
    id: 'fragmented-day',
    title: 'No two-hour block for focus',
    severity: 'notice',
    description: `Three or more meetings and no free block of two hours inside the working day.`,
    fix: 'Protect one two-hour block a day and batch meetings around it.',
    run(ctx) {
      return ctx.days.filter((d) => d.meetings >= 3 && d.longestFocus < 120).map((d) => ({
        message: `${d.label}: the longest free block is ${d.longestFocus} minutes.`,
        date: d.date,
        cost: 0,
      }));
    },
  },
];

/** Every rule, in report order. */
export const RULES = [...MEETING_RULES, ...DAY_RULES];

/**
 * Run all rules, skipping ignored ids, and sort findings by severity then cost.
 * @param {RuleContext} ctx
 * @param {string[]} [ignore]
 * @returns {Finding[]}
 */
export function runRules(ctx, ignore = []) {
  /** @type {Finding[]} */
  const out = [];
  for (const rule of RULES) {
    if (ignore.includes(rule.id)) continue;
    for (const f of rule.run(ctx)) {
      out.push({
        ruleId: rule.id,
        severity: rule.severity,
        title: rule.title,
        message: f.message ?? rule.description,
        fix: f.fix ?? rule.fix,
        meetingIds: f.meetingIds ?? [],
        date: f.date ?? null,
        cost: Math.round((f.cost ?? 0) * 100) / 100,
        line: f.line ?? null,
      });
    }
  }
  const rank = { warning: 0, notice: 1 };
  const order = new Map(RULES.map((r, i) => [r.id, i]));
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || (order.get(a.ruleId) ?? 0) - (order.get(b.ruleId) ?? 0) || b.cost - a.cost);
}
