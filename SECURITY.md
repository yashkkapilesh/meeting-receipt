# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |
| < 0.1 | No |

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security > Report a vulnerability** on https://github.com/yashkkapilesh/meeting-receipt (private vulnerability reporting). Do not open a public issue, and do not attach a real calendar export.

We aim to acknowledge reports within **3 business days**, give an initial assessment within **7 days**, and ship a fix for confirmed high-severity issues within **30 days**. We will credit you in the release notes unless you prefer otherwise.

## Scope

In scope: the CLI, the ICS parser and recurrence expansion, the notes parser, all renderers (HTML, SVG, Markdown, CSV, terminal), the web app in `web/`, the local server (`meeting-receipt web`) and the optional LLM client.

Out of scope: vulnerabilities in calendar providers or third-party LLM providers, and issues that require an attacker to already control your machine.

## Threat model (local-first)

A calendar export is personal data: names, emails, titles and often dial-in numbers. The tool is built so that data stays on your machine.

- **Input is untrusted.** Calendar and notes files are capped at 20 MB, an export at 20,000 events, and recurrence expansion at 3,000 occurrences per event; only the last 366 days of an export are analysed. Parsing uses linear regexes; nothing is executed. No `eval`, no dynamic code, no shell.
- **Output is escaped.** Every calendar- or notes-derived string is escaped in HTML and SVG; the HTML report ships with `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:` and no scripts. Terminal output strips control characters so an event title cannot inject escape sequences. Markdown output escapes HTML and table syntax. CSV output neutralises cells that start with `=`, `+`, `-` or `@`.
- **Web app.** Static files only, strict CSP (`default-src 'self'; script-src 'self'`), no network requests, no third-party code, no storage, DOM built with `textContent` only. The file is read with the File API and never leaves the tab. `meeting-receipt web` binds to 127.0.0.1, serves only `web/` and `src/`, and rejects path traversal.
- **Network.** None by default. `--llm` is opt-in, prints how much is sent and where before sending, scrubs attendee names, emails, phone numbers and links from the prompt, requires HTTPS for remote providers (plain HTTP only for localhost) and times out after 60 seconds. API keys are read from environment variables only and never written to disk or logs.
- **Sharing.** `--redact` replaces attendee names with roles and scrubs emails, phone numbers, links and listed names from titles and notes before anything is rendered.
