// Meeting-level rules. Each rule looks at the week's meetings and returns findings.
// A rule is a plain object: { id, title, severity, description, fix, run(ctx) }.

/**
 * @typedef {import('../analyze.js').Meeting} Meeting
 * @typedef {import('./index.js').RuleContext} RuleContext
 * @typedef {import('./index.js').Finding} Finding
 */

/** Titles that usually mean a status meeting. */
export const STATUS_TITLE = /\b(?:status|sync|stand-?up|daily|update|check-?in|weekly|all[-\s]?hands?|round-?up|catch-?up)\b/i;

/**
 * @param {Meeting} m
 * @param {RuleContext} ctx
 */
export function where(m, ctx) {
  return `${m.title} (${m.dayLabel}, ${m.start}, ${m.headcount} people, ${ctx.money(m.cost)})`;
}

/**
 * Group meetings by series (one-off meetings are their own group), keeping first-seen order.
 * @param {Meeting[]} list
 * @returns {Meeting[][]}
 */
export function groupSeries(list) {
  /** @type {Map<string, Meeting[]>} */
  const groups = new Map();
  for (const m of list) {
    const key = m.recurring ? m.seriesKey : m.id;
    const g = groups.get(key) ?? [];
    g.push(m);
    groups.set(key, g);
  }
  return [...groups.values()];
}

/**
 * "Daily standup (4 times), All hands and 2 more".
 * @param {Meeting[]} list
 */
export function titleList(list) {
  const groups = groupSeries(list);
  const names = groups.map((g) => (g.length > 1 ? `${g[0].title} (${g.length} times)` : g[0].title));
  return names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', ');
}

/** @type {import('./index.js').Rule[]} */
export const MEETING_RULES = [
  {
    id: 'no-outcome',
    title: 'Notes, but nothing decided or assigned',
    severity: 'warning',
    description: 'The meeting has notes, and the notes contain no decision and no action item.',
    fix: 'Spend the last three minutes on "what did we decide, who does what, by when" and write it down.',
    run(ctx) {
      return ctx.meetings.filter((m) => m.outcome === 'none').map((m) => ({
        message: `${where(m, ctx)} has notes but no decision or action item.`,
        meetingIds: [m.id],
        cost: m.cost,
      }));
    },
  },
  {
    id: 'large-no-decision',
    title: 'Large meeting, no decision',
    severity: 'warning',
    description: 'Eight or more attendees, 30 minutes or more, notes taken, and no recorded decision.',
    fix: 'Invite the people who own the decision; send everyone else a written summary.',
    run(ctx) {
      return ctx.meetings.filter((m) => m.headcount >= ctx.config.largeMeeting && m.minutes >= 30 && m.decisions.length === 0 && m.outcome !== 'unknown').map((m) => ({
        message: `${where(m, ctx)}: ${m.headcount} people and no decision.`,
        meetingIds: [m.id],
        cost: m.cost,
      }));
    },
  },
  {
    id: 'recurring-no-decision',
    title: 'Recurring series with no decisions this week',
    severity: 'warning',
    description: 'A recurring series met at least twice this week, has notes, and recorded no decision.',
    fix: 'Shorten it, make it fortnightly, or cancel it for a month and see who misses it.',
    run(ctx) {
      /** @type {Map<string, Meeting[]>} */
      const series = new Map();
      for (const m of ctx.meetings) {
        if (!m.recurring) continue;
        const list = series.get(m.seriesKey) ?? [];
        list.push(m);
        series.set(m.seriesKey, list);
      }
      /** @type {Partial<Finding>[]} */
      const out = [];
      for (const list of series.values()) {
        if (list.length < 2) continue;
        if (list.some((m) => m.decisions.length > 0) || list.every((m) => m.outcome === 'unknown')) continue;
        const cost = list.reduce((a, m) => a + m.cost, 0);
        const ah = list.reduce((a, m) => a + m.attendeeHours, 0);
        out.push({
          message: `${list[0].title} met ${list.length} times (${ah.toFixed(1)} attendee-hours, ${ctx.money(cost)}) and recorded no decision.`,
          meetingIds: list.map((m) => m.id),
          cost,
        });
      }
      return out;
    },
  },
  {
    id: 'status-meeting',
    title: 'Status update that could be written',
    severity: 'notice',
    description: 'A status, sync or update meeting with six or more people and 30 minutes or more.',
    fix: 'Move updates to a written thread; keep the meeting for blockers and decisions only.',
    run(ctx) {
      return ctx.meetings.filter((m) => STATUS_TITLE.test(m.title) && m.headcount >= 6 && m.minutes >= 30 && m.decisions.length === 0).map((m) => ({
        message: `${where(m, ctx)} looks like a status update.`,
        meetingIds: [m.id],
        cost: m.cost,
      }));
    },
  },
  {
    id: 'long-meeting',
    title: 'Longer than an hour',
    severity: 'notice',
    description: 'Scheduled for more than 60 minutes.',
    fix: 'Cap it at 50 minutes, or split the agenda and send pre-reads.',
    run(ctx) {
      return ctx.meetings.filter((m) => m.minutes > 60).map((m) => ({
        message: `${where(m, ctx)} runs ${m.minutes} minutes.`,
        meetingIds: [m.id],
        cost: m.cost,
      }));
    },
  },
  {
    id: 'no-agenda',
    title: 'No agenda in the invite',
    severity: 'notice',
    description: 'Three or more people and an empty invite description (links and dial-in text do not count). A recurring series is reported once.',
    fix: 'Add three lines to the invite: the goal, the decision you need, and what to read first.',
    run(ctx) {
      return groupSeries(ctx.meetings.filter((m) => m.headcount >= 3 && !m.hasAgenda)).map((list) => {
        const cost = list.reduce((a, m) => a + m.cost, 0);
        const m = list[0];
        return {
          message: list.length > 1
            ? `${m.title} (${list.length} times this week, ${m.headcount} people, ${ctx.money(cost)}) has no agenda.`
            : `${where(m, ctx)} has no agenda.`,
          meetingIds: list.map((x) => x.id),
          cost,
        };
      });
    },
  },
  {
    id: 'no-notes',
    title: 'No notes, so the outcome is unknown',
    severity: 'notice',
    description: 'No notes section matched the meeting and the invite has no decisions in it.',
    fix: 'Link one running notes doc in the invite and add a "Decisions" and "Actions" heading.',
    run(ctx) {
      const list = ctx.meetings.filter((m) => m.outcome === 'unknown' && m.headcount >= 3);
      if (!list.length) return [];
      const cost = list.reduce((a, m) => a + m.cost, 0);
      return [{
        message: `${list.length} meeting${list.length === 1 ? '' : 's'} with three or more people (${ctx.money(cost)}) left no notes: ${titleList(list)}.`,
        meetingIds: list.map((m) => m.id),
        cost,
      }];
    },
  },
  {
    id: 'unowned-action',
    title: 'Action items without an owner',
    severity: 'notice',
    description: 'An action item with no @mention, "Name will" or "owner:".',
    fix: 'Give every action an owner and a date, or it belongs to nobody.',
    run(ctx) {
      /** @type {Partial<Finding>[]} */
      const out = [];
      for (const m of ctx.meetings) {
        const loose = m.actions.filter((a) => !a.owner);
        if (loose.length) {
          out.push({
            message: `${m.title} (${m.dayLabel}): ${loose.length} action${loose.length === 1 ? '' : 's'} without an owner, e.g. "${loose[0].text}".`,
            meetingIds: [m.id],
            cost: 0,
            line: loose[0].line,
          });
        }
      }
      return out;
    },
  },
];
