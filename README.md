# meeting-receipt

The cost and outcome of every meeting. Point it at a calendar export (.ics) and, if you have
them, your meeting notes. You get attendee-hours, an estimated cost from editable role rates,
the decisions and action items that came out, decision yield (decisions per attendee-hour),
weekly totals, the busiest day and a punch-clock time card for every meeting.
It is for PMs, EMs and team leads who suspect the weekly sync costs more than it returns.

[![CI](https://github.com/yashkkapilesh/meeting-receipt/actions/workflows/ci.yml/badge.svg)](https://github.com/yashkkapilesh/meeting-receipt/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![meeting yield: 7 decisions for $16k](https://img.shields.io/badge/meeting%20yield-7%20decisions%20for%20%2416k-red)](examples/output/product-week.md)

![Weekly time card: 75% of this week's meeting spend ended without a decision, with in and out times per day and a $15,688 total](examples/output/product-week-card.svg)

![The HTML report: headline, key figures and the week's time card](docs/report.png)

## What's New

- **v0.1.0 (2026-12-05)**: first release. ICS parser with recurrence and time zones, role-rate
  costing, decision and action detection in notes, ten rules for "What to change", weekly and
  per-meeting time cards, HTML / Markdown / CSV / JSON output, an in-browser web app, an Agent
  Skill and optional BYOK LLM commentary. See the [CHANGELOG](CHANGELOG.md).

## Quickstart

```bash
npx meeting-receipt demo                                   # keyless demo on a bundled example week
npx meeting-receipt calendar.ics --notes notes.md          # your week
npx meeting-receipt calendar.ics --card timecard.svg --format html -o report.html
```

From source (Node 20+, zero dependencies):

```bash
git clone https://github.com/yashkkapilesh/meeting-receipt && cd meeting-receipt
node bin/meeting-receipt.js demo
node bin/meeting-receipt.js web        # web app on http://127.0.0.1:8788/web/
```

Export your calendar from Google Calendar (Settings, Import and export, Export), Outlook
(Save calendar) or Apple Calendar (File, Export). <!-- demo GIF: record with `vhs docs/demo.tape` -->

## Sample output

Real output of `meeting-receipt demo` (excerpt; full run in [examples/output/product-week.txt](examples/output/product-week.txt)):

```text

  meeting-receipt  Maya Chen (Product), week 49, 30 Nov to 4 Dec 2026
                   examples/product-week.ics + examples/notes.md

  $15,688  75% of this week's meeting spend ended without a decision
  20 meetings, 129.3 attendee-hours and an estimated $15,688 from 30 Nov to 4
  Dec 2026. 7 decisions and 9 action items were written down; Wednesday was
  the busiest day.

  Day     In     8   10  12  14  16  18  Out    Mtgs  Att-hrs       Cost
  Mon 30  09:30  ···▒▒▒····███·······  14:30     3     27.5     $3,123
  Tue 1   09:30  ···▒··██······▒▒▒···  16:30     4     13.8     $1,561
  Wed 2   09:30  ···▒···▒▒··▒▒▒▒▒·█··  17:00     4     37.0     $5,120
  Thu 3   09:30  ···▒██·█········▒▒▒·  17:15     5     20.0     $2,350
  Fri 4   09:30  ···▒··▒▒····▒▒··▒▒··  17:00     4     31.0     $3,534
  Total                                         20    129.3    $15,688
                  █ decision recorded   ▒ no decision or no notes

  Decision yield  1 per 18 attendee-hours (0.054 per attendee-hour)
  Per decision    $2,241
  Busiest day     Wed 2 Dec, 37.0 attendee-hours in 4 meetings

  Costliest meetings                       People      Cost  Outcome
   1  Q1 planning offsite prep    Wed 13:30    11    $3,975  No decision
   2  All hands                   Fri 16:00    17    $2,145  No notes
   3  Sprint planning             Mon 13:00     9    $1,478  1 decision
   4  Product weekly sync         Mon 10:00    12    $1,425  No decision
   5  Pricing decision            Tue 11:00     7      $995  2 decisions
      15 more in the HTML report (--format html -o report.html)

  What to change
  warning  Notes, but nothing decided or assigned (6)                   $8,055
```

## Why not Clockwise, Reclaim or a meeting-cost calculator?

Schedulers move meetings around; they do not ask whether a meeting produced anything.
Meeting-cost calculators multiply people by minutes and stop there. meeting-receipt puts cost
next to outcome: which meetings ended with a written decision, which with only action items,
and which with nothing. It runs locally on an export, so no calendar OAuth, no account and no
server sees your attendees.

## How it works

- **Cost** per meeting = sum over accepted attendees of role rate x hours. Declined guests,
  rooms and people from other domains (external guests) are not costed.
- **Outcome** comes from notes: one heading per meeting (title, optionally a date). Lines like
  "Decision:", "we agreed", "let's go with", "approved" are decisions; checkboxes, "Action:",
  "@name to" and "Name will" are action items. No notes means outcome *unknown*, not "nothing".
- **Decision yield** = decisions / attendee-hours. **Week**: the busiest week unless `--week`.

### Rules ("What to change")

| Rule | Severity | Fires when | Suggested fix |
| --- | --- | --- | --- |
| `no-outcome` | warning | The meeting has notes, and the notes contain no decision and no action item. | Spend the last three minutes on "what did we decide, who does what, by when" and write it down. |
| `large-no-decision` | warning | Eight or more attendees, 30 minutes or more, notes taken, and no recorded decision. | Invite the people who own the decision; send everyone else a written summary. |
| `recurring-no-decision` | warning | A recurring series met at least twice this week, has notes, and recorded no decision. | Shorten it, make it fortnightly, or cancel it for a month and see who misses it. |
| `status-meeting` | notice | A status, sync or update meeting with six or more people and 30 minutes or more. | Move updates to a written thread; keep the meeting for blockers and decisions only. |
| `long-meeting` | notice | Scheduled for more than 60 minutes. | Cap it at 50 minutes, or split the agenda and send pre-reads. |
| `no-agenda` | notice | Three or more people and an empty invite description (links and dial-in text do not count). A recurring series is reported once. | Add three lines to the invite: the goal, the decision you need, and what to read first. |
| `no-notes` | notice | No notes section matched the meeting and the invite has no decisions in it. | Link one running notes doc in the invite and add a "Decisions" and "Actions" heading. |
| `unowned-action` | notice | An action item with no @mention, "Name will" or "owner:". | Give every action an owner and a date, or it belongs to nobody. |
| `back-to-back` | notice | Three or more meetings in a row with less than five minutes between them. | Default to 25 and 50 minute meetings so every run has a gap. |
| `fragmented-day` | notice | Three or more meetings and no free block of two hours inside the working day. | Protect one two-hour block a day and batch meetings around it. |

### Rate presets (USD per hour, editable)

| Role id | Role | Hourly rate |
| --- | --- | ---: |
| `engineer` | Engineer | 100 |
| `senior-engineer` | Senior engineer | 130 |
| `pm` | Product manager | 115 |
| `designer` | Designer | 95 |
| `researcher` | Researcher | 95 |
| `data` | Data / analytics | 105 |
| `em` | Engineering manager | 140 |
| `director` | Director | 180 |
| `vp` | VP | 230 |
| `exec` | Executive | 300 |
| `sales` | Sales | 90 |
| `support` | Support | 60 |
| `marketing` | Marketing | 90 |
| `other` | Other | 100 |
| `external` | External guest | 0 |

Fully loaded cost per hour (salary, benefits, overhead). Override with --rate role=N or "rates" in the config.

Override with `--rate pm=120`, `--role omar@company.com=em` or a `.meetingreceiptrc.json`:

```json
{ "currency": "$", "domains": ["company.com"], "rates": { "exec": 320 },
  "people": { "maya@company.com": "pm" }, "me": "maya@company.com", "ignore": ["long-meeting"] }
```

## Web app

![The web app: drop an .ics, edit rates and roles, pick a weekly or per-meeting card](docs/web-app.png)

`meeting-receipt web` (or open `web/index.html` from any static host) parses the calendar in
the tab. Edit rates and roles, pick any meeting's card, download PNG, SVG, HTML, CSV or JSON.

## Agent skill

Claude Code: copy `skill/meeting-receipt/` to `~/.claude/skills/`. Codex, Cursor and Gemini
CLI: point them at the same `SKILL.md`. The skill runs the CLI first so the numbers come from code.

## Privacy

Nothing leaves your machine by default: no telemetry, no network calls. `--redact` turns
attendee names into roles and scrubs emails, phone numbers, links and names before rendering.
`--llm` is opt-in, prints what is sent and where, scrubs names and emails from the prompt,
uses HTTPS and reads keys from environment variables only. See [SECURITY.md](SECURITY.md).

## Gates for scripts

`--max-cost 12000` and `--min-yield 0.05` exit 1 when the week is over or under the limit.

## Roadmap

- Chrome extension that shows the cost on the open calendar event
- More notes sources (Google Docs export, Notion Markdown)
- Month and quarter views

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for adding a rule, a decision pattern or a role.
`docs/demo.tape` records the terminal demo with vhs.

## Part of the PM tools family

Free, local-first, deterministic tools for product people:

- [momtest-lint](https://github.com/yashkkapilesh/momtest-lint): grades the interviewer, not the interview: a deterministic Interviewer Score for customer-interview transcripts
- [contradiction-miner](https://github.com/yashkkapilesh/contradiction-miner): research synthesis that surfaces disagreement instead of averaging it away
- [pulse](https://github.com/yashkkapilesh/pulse): what the internet said about your product in the last 30 days, as a weekly digest
- [churn-autopsy](https://github.com/yashkkapilesh/churn-autopsy): a cause-of-death certificate and coroner's report for every customer you lost
- [interview-copilot](https://github.com/yashkkapilesh/interview-copilot): a quiet Chrome side-panel co-pilot for live interviews, with a coverage heatmap
- [prdroast](https://github.com/yashkkapilesh/prdroast): roast my PRD: a deterministic 12-dimension critic with a shareable score card
- [reqlint](https://github.com/yashkkapilesh/reqlint): ESLint for requirements: 25 EARS/INCOSE rules, SARIF, GitHub Action and VS Code extension
- [spec-bridge](https://github.com/yashkkapilesh/spec-bridge): compiles a PRD into GitHub Spec Kit / OpenSpec specs with EARS criteria and a gap report
- [receipts](https://github.com/yashkkapilesh/receipts): an evidence-graded PRD: every claim tagged and linked to its source
- [edge-oracle](https://github.com/yashkkapilesh/edge-oracle): the unhappy-path generator: a ranked edge-case matrix and Gherkin from a user story
- [spec-drift](https://github.com/yashkkapilesh/spec-drift): did we build what we specified? spec fidelity for every pull request
- [trace-graph](https://github.com/yashkkapilesh/trace-graph): why does this feature exist? quote-to-release traceability over a local graph
- [rice-calibrate](https://github.com/yashkkapilesh/rice-calibrate): a forecasting score for PMs: how well your RICE estimates matched reality
- [hippo-detector](https://github.com/yashkkapilesh/hippo-detector): roadmap provenance: which items came from evidence and which from the loudest voice
- [premortem](https://github.com/yashkkapilesh/premortem): a red-team panel of five personas for every bet, with a kill memo
- [roadmap-timemachine](https://github.com/yashkkapilesh/roadmap-timemachine): churn analytics for roadmaps: slips, thrash and zombie items over time
- [statusd](https://github.com/yashkkapilesh/statusd): cross-tool status diffs, written once for execs, engineering and sales
- [decision-ledger](https://github.com/yashkkapilesh/decision-ledger): product decision records detected from Slack and kept in a ledger
- [meeting-receipt](https://github.com/yashkkapilesh/meeting-receipt): **this repo**
- [alignment-radar](https://github.com/yashkkapilesh/alignment-radar): a misalignment heatmap: do we actually agree on the strategy?
- [exec-lens](https://github.com/yashkkapilesh/exec-lens): any doc rewritten as an exec brief, a sales FAQ and a risk view
- [ab-sanity](https://github.com/yashkkapilesh/ab-sanity): would your A/B test survive a stats reviewer?
- [track-audit](https://github.com/yashkkapilesh/track-audit): tracking plan versus code: missing, unplanned and renamed events
- [metric-tree](https://github.com/yashkkapilesh/metric-tree): north-star decomposition with every leaf checked against real events
- [launch-gate](https://github.com/yashkkapilesh/launch-gate): launch readiness checks in CI, with a go/no-go board
- [post-launch-review](https://github.com/yashkkapilesh/post-launch-review): an open post-launch evaluation: targets hit or missed, keep, iterate or kill
- [screen2process](https://github.com/yashkkapilesh/screen2process): as-is processes and BPMN from screen recordings and click logs
- [uat-runner](https://github.com/yashkkapilesh/uat-runner): from acceptance criteria to a recorded UAT run and an evidence pack
- [rules-archaeologist](https://github.com/yashkkapilesh/rules-archaeologist): business rules dug out of legacy code, with file:line traceability
- [change-impact](https://github.com/yashkkapilesh/change-impact): BRD diff and blast radius across stories, tests and APIs
- [pm-wrapped](https://github.com/yashkkapilesh/pm-wrapped): your year in product, as a deck of story cards
- [pm-bench](https://github.com/yashkkapilesh/pm-bench): an open benchmark of LLMs on PM work
- [product-sense-daily](https://github.com/yashkkapilesh/product-sense-daily): a daily product-sense puzzle
- [pm-interview-gym](https://github.com/yashkkapilesh/pm-interview-gym): mock PM interviews with rubric scoring
- [product-md](https://github.com/yashkkapilesh/product-md): product.md and a Product Context MCP server: the anchor standard

If meeting-receipt helped you cancel one meeting, a star helps other PMs find it.

## License

MIT. Embedded fonts: Schibsted Grotesk and JetBrains Mono (SIL Open Font License).
