// Markdown report (job summaries, PR comments, wikis). Every user string goes through escMd.
import { escMd } from './escape.js';
import { money, fmtNum, byCost } from '../analyze.js';
import { outcomeText, yieldPhrase } from './theme.js';

/**
 * Render a report as Markdown.
 * @param {import('../index.js').Report} r
 * @returns {string}
 */
export function renderMarkdown(r) {
  const sym = r.currency;
  const t = r.totals;
  const out = [];
  out.push(`# ${escMd(r.headline)}`, '');
  out.push(`${escMd(r.summary)}`, '');
  out.push(`Week ${r.week.number} (${escMd(r.week.label)}), times in ${escMd(r.calendar.zone)}. Source: \`${escMd(r.file)}\`${r.notesFile ? ` + \`${escMd(r.notesFile)}\`` : ''}.`, '');
  out.push('| Estimated cost | Attendee-hours | Decisions | Per decision | Action items | Decision yield |', '| ---: | ---: | ---: | ---: | ---: | --- |');
  out.push(`| **${money(t.cost, sym)}** | ${fmtNum(t.attendeeHours)} | ${t.decisions} | ${t.costPerDecision === null ? 'none' : money(t.costPerDecision, sym)} | ${t.actions} | ${yieldPhrase(t)} |`, '');
  out.push('## Time card', '', '| Day | In | Out | Meetings | Attendee-hours | Cost | Decisions |', '| --- | --- | --- | ---: | ---: | ---: | ---: |');
  for (const d of r.days) out.push(`| ${d.label} | ${d.first ?? '-'} | ${d.last ?? '-'} | ${d.meetings} | ${fmtNum(d.attendeeHours)} | ${money(d.cost, sym)} | ${d.decisions} |`);
  out.push(`| **Total** | | | **${t.meetings}** | **${fmtNum(t.attendeeHours)}** | **${money(t.cost, sym)}** | **${t.decisions}** |`, '');
  out.push('## Meetings, most expensive first', '', '| When | Meeting | People | Attendee-hours | Cost | Outcome |', '| --- | --- | ---: | ---: | ---: | --- |');
  for (const m of byCost(r)) out.push(`| ${m.dow} ${m.start} | ${escMd(m.title)} | ${m.headcount} | ${fmtNum(m.attendeeHours)} | ${money(m.cost, sym)} | ${outcomeText(m)} |`);
  out.push('');
  if (r.findings.length) {
    out.push('## What to change', '');
    /** @type {Map<string, import('../rules/index.js').Finding[]>} */
    const groups = new Map();
    for (const f of r.findings) groups.set(f.ruleId, [...(groups.get(f.ruleId) ?? []), f]);
    for (const list of groups.values()) {
      const f = list[0];
      out.push(`### ${f.severity === 'warning' ? 'Warning' : 'Notice'}: ${escMd(f.title)} (\`${f.ruleId}\`)`, '');
      for (const x of list) out.push(`- ${escMd(x.message)}`);
      out.push('', `**Fix:** ${escMd(f.fix)}`, '');
    }
  }
  const decisions = r.meetings.flatMap((m) => m.decisions.map((d) => `- ${escMd(d.text)} (${escMd(m.title)}, ${m.dayLabel})`));
  const actions = r.meetings.flatMap((m) => m.actions.map((a) => `- ${escMd(a.text)}${a.owner ? ` (owner ${escMd(a.owner)})` : ' (no owner)'}${a.due ? `, due ${escMd(a.due)}` : ''}`));
  out.push('## Decisions', '', ...(decisions.length ? decisions : ['None written down.']), '');
  out.push('## Action items', '', ...(actions.length ? actions : ['None written down.']), '');
  out.push('## Week by week', '', '| Week | Dates | Meetings | Attendee-hours | Cost | Decisions |', '| --- | --- | ---: | ---: | ---: | ---: |');
  for (const w of r.weeks) out.push(`| ${w.selected ? `**${w.key}**` : w.key} | ${w.label} | ${w.meetings} | ${fmtNum(w.attendeeHours)} | ${money(w.cost, sym)} | ${w.decisions} |`);
  out.push('');
  if (r.commentary) out.push('## LLM commentary', '', '_Optional; written by a language model and does not change any number._', '', escMd(r.commentary), '');
  out.push(`${r.badge.markdown}`, '', '_Generated locally by [meeting-receipt](https://github.com/yashkkapilesh/meeting-receipt). Costs are estimates from role rates._', '');
  return out.join('\n');
}
