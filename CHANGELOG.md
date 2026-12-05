# Changelog

## Unreleased

- Improve report navigation, keyboard focus, mobile controls, and print behavior while retaining the tool-specific visual system.
- Fix an input, browser-state, or disclosure issue covered by a regression check.

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-05

### Added
- ICS parser with line unfolding, quoted parameters, `TZID` / UTC / floating / all-day times, Windows time zone names, and recurrence (`RRULE` daily, weekly, monthly with `INTERVAL`, `COUNT`, `UNTIL`, `BYDAY`, `BYMONTHDAY`; `EXDATE`; `RECURRENCE-ID` overrides and cancellations).
- Per meeting: attendee-hours, estimated cost from role rates (declined guests, rooms and external guests not costed), in/out times, headcount and outcome.
- Role-rate presets for 15 roles, editable with `--rate`, `--role` and a `.meetingreceiptrc.json` roster.
- Deterministic decision and action-item detection in Markdown notes, with owners, due dates and `file:line` references; notes are matched to meetings by heading title and date.
- Decision yield (decisions per attendee-hour), cost per decision, share of spend with no outcome, weekly totals, week-by-week history and the busiest day.
- Ten rules for the "What to change" list (large meeting with no decision, recurring series with no decisions, status meetings, no agenda, back-to-back runs, fragmented days and more), sorted by money at stake.
- Output formats: terminal (80 columns, respects `NO_COLOR`), JSON, Markdown, CSV (formula-injection safe) and a self-contained HTML report with a strict CSP.
- Punch-clock time cards as 1200x630 SVG: one for the week and one per meeting (`--card`, `--meeting`).
- shields.io badge URL, Markdown and endpoint JSON.
- `--redact` for shareable output: attendee names become roles; emails, phone numbers, links and names in notes are scrubbed.
- `--max-cost` and `--min-yield` gates with exit code 1.
- Static web app (`web/`) that parses the calendar in the browser, with editable rates and roles, per-meeting cards and PNG/SVG/HTML/CSV/JSON downloads; `meeting-receipt web` local server.
- Agent Skill (`skill/meeting-receipt/SKILL.md`).
- Optional BYOK LLM commentary (`--llm`: Anthropic, OpenAI-compatible, Ollama) that never changes a number.
- Two example weeks (a product team and a founding team) with committed outputs.

[Unreleased]: https://github.com/yashkkapilesh/meeting-receipt/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/yashkkapilesh/meeting-receipt/releases/tag/v0.1.0
