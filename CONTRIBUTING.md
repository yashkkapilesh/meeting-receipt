# Contributing to meeting-receipt

Thanks for helping make meetings cheaper and more decisive. Rules, decision and action patterns, role presets, calendar edge cases, bug reports and docs are all welcome.

## Dev setup

```bash
git clone https://github.com/yashkkapilesh/meeting-receipt
cd meeting-receipt
node --version          # >= 20; there are no dependencies to install
npm test                # node --test
npm run lint            # syntax + project rules (browser safety, no eval, no trailing whitespace)
node bin/meeting-receipt.js demo
node bin/meeting-receipt.js web   # web app at http://127.0.0.1:8788/web/
```

After any change that affects numbers or output, regenerate the committed examples and review the diff:

```bash
node scripts/build-examples.js
git diff examples/ web/examples.js
```

CI fails if `examples/` is out of date.

## Project layout

```
bin/meeting-receipt.js   CLI entry
src/ics.js               ICS parsing: unfolding, parameters, times, durations, RRULE (browser-safe)
src/recur.js             recurrence expansion, EXDATE, RECURRENCE-ID overrides
src/time.js              time zones (Intl), ISO weeks, labels
src/notes.js             decision and action-item detection, notes-to-meeting matching
src/rates.js             role-rate presets and role resolution
src/redact.js            redaction for shareable output
src/rules/*.js           the rules behind "What to change"
src/analyze.js           the engine: calendar + notes + rates -> report
src/render/*             terminal, markdown, csv, html, svg time cards, badge
src/node/*               Node-only: CLI, config, LLM client, local web server
web/                     static web app (imports src/ directly)
skill/meeting-receipt/   Agent Skill
```

Everything under `src/` except `src/node/` must stay browser-safe: no `node:` imports, no network, no HTML-string DOM sinks. The lint script and a test enforce this.

## How to add a rule

A rule is a plain object in `src/rules/meetings.js` (meeting-level) or `src/rules/index.js` (day-level):

```js
{
  id: 'no-owner-in-title',           // kebab-case, unique; users can switch it off with "ignore"
  title: 'Shared calendar hold with no owner',
  severity: 'notice',                // 'warning' | 'notice'
  description: 'What the rule checks, in one sentence. Shown by `meeting-receipt rules`.',
  fix: 'The concrete change to make.',
  run(ctx) {
    // ctx.meetings: this week's meetings; ctx.days; ctx.config; ctx.money(n)
    return ctx.meetings.filter((m) => /\bhold\b/i.test(m.title)).map((m) => ({
      message: `${where(m, ctx)} is a hold with no owner.`,
      meetingIds: [m.id],
      cost: m.cost,                  // money at stake; findings are sorted by it
    }));
  },
}
```

Rules of thumb:

1. **Deterministic only.** Counts, times and regexes. No randomness, no current date, no network, no LLM.
2. **Point at meetings.** Every finding names the meeting (use `where()`) and carries the cost at stake.
3. **Test both directions.** Add a test that the rule fires on a bad calendar and stays quiet on a good one.
4. **Prefer silence to noise.** A finding list people learn to skip is worse than a shorter one. Group recurring series with `groupSeries()`.

## How to add a decision or action pattern

Add an entry to `DECISION_PATTERNS` or `ACTION_PATTERNS` in `src/notes.js` with an `id` and a `re`. Add a line that should match and one that should not to the notes tests in `test/engine.test.js`. Phrases that look like decisions but are not ("we need to decide", "decision pending") belong in `NOT_DECISION`.

## How to add a role

Add a preset to `RATE_PRESETS` in `src/rates.js` (`rate`, `label`, `short`) and, if titles reliably signal it, a pattern to `ROLE_HINTS`. Rates are rough fully loaded hourly costs in USD; keep them round and explain any change in the PR.

## Example calendars

Example data must be invented: `.example` domains, made-up names, no real phone numbers or meeting links. `examples/product-week.ics` is generated; edit it by hand only for small fixes.

## Pull requests

- Keep PRs focused and describe the problem first.
- `npm run lint && npm test` must pass, and examples must be regenerated.
- By contributing you agree your work is licensed under the MIT License and you follow the [Code of Conduct](CODE_OF_CONDUCT.md).
