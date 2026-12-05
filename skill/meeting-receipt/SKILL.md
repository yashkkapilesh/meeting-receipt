---
name: meeting-receipt
description: Work out what a week of meetings cost and what came out of them, from a calendar export (.ics) and optional meeting notes, with the meeting-receipt CLI (attendee-hours, estimated cost from role rates, decisions and action items, decision yield, busiest day, punch-clock time cards). Use when someone asks "what do my meetings cost?", "which meetings should I cancel?", "audit my calendar", "how many decisions did we make this week?", "is this recurring meeting worth it?", or shares an .ics file and asks about meeting load.
---

# meeting-receipt: the cost and outcome of every meeting

The numbers come from code, not from you. Run the CLI first so the same calendar always gives the same cost, then add your judgement on top. Never invent a cost, a headcount or a decision.

## 1. Run the deterministic report

```bash
npx -y meeting-receipt calendar.ics --notes notes.md --format json > /tmp/meeting-receipt.json   # full report
npx -y meeting-receipt calendar.ics --notes notes.md                                            # terminal summary
```

Useful variants:
- Pick a week: `--week 2026-W49` (default: the busiest week in the export).
- Rates: `--rate pm=120 --rate engineer=95`, roles: `--role omar@company.com=em`, or a `.meetingreceiptrc.json` with `rates`, `people` and `domains`. `meeting-receipt rates` lists the presets.
- One meeting: `--meeting 1` (rank by cost) or `--meeting "pricing"` (title text).
- Share: `--card timecard.svg`, `--format html -o report.html`, `--badge`. Add `--redact` before sharing anything outside the team.
- Skip meetings the user declined: `--me their@email`.

If `npx` cannot reach the registry but the repository is available locally, run `node <repo>/bin/meeting-receipt.js` instead (zero dependencies, Node >= 20).

## 2. Read the JSON

Key fields: `headline`, `week.label`, `totals` (`meetings`, `attendeeHours`, `cost`, `decisions`, `actions`, `decisionYield` = decisions per attendee-hour, `costPerDecision`, `noOutcomeCost`, `outcomeRate`), `busiestDay`, `meetings[]` (`title`, `dayLabel`, `start`, `end`, `headcount`, `attendeeHours`, `cost`, `outcome` = decided | actions | none | unknown, `decisions[]`, `actions[]` with `owner`, `due`, `line` in the notes file), `findings[]` (`ruleId`, `message`, `cost`, `fix`), `weeks[]`.

`outcome: unknown` means no notes matched the meeting. It is not proof that nothing was decided; say so.

## 3. Write your response

```
# <week.label>: <currency><totals.cost> in meetings, <totals.decisions> decisions
> <headline>

## The three most expensive meetings
1. <title> (<dayLabel> <start>, <headcount> people): <cost>, <outcome in words>

## What to change
- <finding message> -> <fix>   (top 3-5 by cost)

## Decisions and actions recorded
- <decision text> (notes line <line>)

## Commentary
One short paragraph of your own judgement: the single meeting to change first and how.
```

Rules:
- Quote titles, times and amounts from the JSON; do not round them differently or add meetings.
- Costs are estimates from role rates. Say which rates were used if the user did not set them.
- Talk about meetings, not people. Do not single out an attendee by name for "wasting" time.
- Do not paste attendee emails into your answer.

## Fallback when the CLI cannot run

Estimate manually: for each meeting with two or more accepted attendees, cost = sum over attendees of (hourly rate x hours); default rates: engineer 100, PM 115, designer 95, EM 140, director 180, VP 230, exec 300, other 100; external guests and rooms are not costed. A decision is a notes line such as "Decision:", "we agreed", "let's go with" or "approved". Decision yield = decisions / attendee-hours. State clearly that the result is a manual estimate, not the meeting-receipt report.
