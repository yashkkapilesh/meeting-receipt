// Command-line interface. Node-only.
import { writeFileSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, findMeeting, VERSION, RATE_PRESETS, RULES } from '../index.js';
import { renderTerminal, renderMeetingTerminal } from '../render/terminal.js';
import { renderMarkdown } from '../render/markdown.js';
import { renderHtml } from '../render/html.js';
import { renderCsv } from '../render/csv.js';
import { renderCard, renderMeetingCard } from '../render/card.js';
import { badgeEndpoint } from '../render/badge.js';
import { readText, readStdin, loadConfig } from './files.js';
import { detectProvider, describeTarget, commentary, buildPrompt } from './llm.js';
import { serve } from './serve.js';

export const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const HELP = `meeting-receipt ${VERSION}: the cost and outcome of every meeting, from a calendar export.

Usage
  meeting-receipt <calendar.ics> [options]   Analyse one week (use - for stdin)
  meeting-receipt demo                       Keyless demo on the bundled example week
  meeting-receipt rates [--format json]      Print the role-rate presets
  meeting-receipt rules [--format json]      Print the rules behind the findings
  meeting-receipt web [--port 8788]          Serve the static web app on 127.0.0.1

Options
  -n, --notes <file.md>        meeting notes; decisions and action items are detected in them
  -w, --week <YYYY-Www>        week to analyse (default: the busiest week in the export)
      --tz <zone>              display time zone, e.g. Europe/London (default: the calendar's)
      --me <email>             skip meetings this person declined
  -c, --config <file>          JSON config (default: ./.meetingreceiptrc.json if present)
      --rate <role=N>          override a role's hourly rate (repeatable), e.g. --rate pm=120
      --role <email=role>      assign a role to a person (repeatable)
      --default-role <role>    role for people not in the roster (default: other)
      --currency <symbol>      currency symbol for output (default: $)
  -m, --meeting <query>        one meeting: its id, its rank by cost (1 = most expensive) or title text
  -f, --format <fmt>           text (default) | json | md | html | csv
  -o, --out <file>             write the report to a file instead of stdout
      --card <file.svg>        write a 1200x630 time card (weekly, or the --meeting card)
      --badge                  print a shields.io badge URL and Markdown snippet
      --badge-json <file>      write shields.io endpoint JSON
      --redact                 replace attendee names with roles; scrub emails, phones and names in notes
      --redact-names <a,b>     extra names to scrub (with --redact)
      --max-cost <n>           exit 1 if the week's estimated cost is above n
      --min-yield <n>          exit 1 if decisions per attendee-hour is below n
      --llm [provider]         add one paragraph of LLM commentary: anthropic | openai | ollama
                               (sends titles, times, costs and detected decisions; never changes a number)
      --llm-model <name>       override the provider's default model
      --no-color               disable colours (NO_COLOR is also respected)
  -q, --quiet                  print one summary line
  -h, --help                   show this help
  -v, --version                show version

Exit codes: 0 ok, 1 over --max-cost or under --min-yield, 2 usage or input error
Docs: https://github.com/yashkkapilesh/meeting-receipt`;

const VALUE_FLAGS = new Map([
  ['-n', 'notes'], ['--notes', 'notes'], ['-w', 'week'], ['--week', 'week'], ['--tz', 'tz'], ['--me', 'me'],
  ['-c', 'config'], ['--config', 'config'], ['--default-role', 'defaultRole'], ['--currency', 'currency'],
  ['-m', 'meeting'], ['--meeting', 'meeting'], ['-f', 'format'], ['--format', 'format'], ['-o', 'out'], ['--out', 'out'],
  ['--card', 'card'], ['--badge-json', 'badgeJson'], ['--redact-names', 'redactNames'], ['--max-cost', 'maxCost'],
  ['--min-yield', 'minYield'], ['--llm-model', 'llmModel'], ['--port', 'port'],
]);
const LIST_FLAGS = new Map([['--rate', 'rate'], ['--role', 'role']]);
const BOOL_FLAGS = new Map([
  ['--badge', 'badge'], ['--redact', 'redact'], ['--no-color', 'noColor'], ['-q', 'quiet'], ['--quiet', 'quiet'],
  ['-h', 'help'], ['--help', 'help'], ['-v', 'version'], ['--version', 'version'],
]);

export class UsageError extends Error {}

/**
 * Parse argv into positionals and options.
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  /** @type {Record<string, any>} */
  const opts = { rate: [], role: [] };
  /** @type {string[]} */
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    let inline;
    if (a.startsWith('--') && a.includes('=')) {
      inline = a.slice(a.indexOf('=') + 1);
      a = a.slice(0, a.indexOf('='));
    }
    if (a === '--') {
      pos.push(...argv.slice(i + 1));
      break;
    }
    if (VALUE_FLAGS.has(a) || LIST_FLAGS.has(a)) {
      const v = inline ?? argv[++i];
      if (v === undefined) throw new UsageError(`${a} needs a value`);
      if (LIST_FLAGS.has(a)) opts[/** @type {string} */ (LIST_FLAGS.get(a))].push(v);
      else opts[/** @type {string} */ (VALUE_FLAGS.get(a))] = v;
    } else if (BOOL_FLAGS.has(a)) {
      opts[/** @type {string} */ (BOOL_FLAGS.get(a))] = true;
    } else if (a === '--llm') {
      const next = inline ?? argv[i + 1];
      if (next !== undefined && ['anthropic', 'openai', 'ollama'].includes(next)) {
        opts.llm = next;
        if (inline === undefined) i++;
      } else opts.llm = true;
    } else if (a.startsWith('-') && a !== '-') {
      throw new UsageError(`Unknown option ${a}. See meeting-receipt --help.`);
    } else pos.push(a);
  }
  return { opts, pos };
}

/**
 * @typedef {{stdout: (s: string) => void, stderr: (s: string) => void, env: Record<string, string|undefined>, isTTY: boolean}} IO
 */

/**
 * @param {Record<string, any>} opts
 * @param {IO} io
 */
function useColor(opts, io) {
  if (opts.noColor || 'NO_COLOR' in io.env) return false;
  if (io.env.FORCE_COLOR && io.env.FORCE_COLOR !== '0') return true;
  return io.isTTY && !opts.out;
}

/**
 * Parse "key=value" pairs.
 * @param {string[]} list
 * @param {string} flag
 */
function pairs(list, flag) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const item of list) {
    const eq = item.indexOf('=');
    if (eq < 1) throw new UsageError(`${flag} expects key=value (got ${item})`);
    out[item.slice(0, eq).trim()] = item.slice(eq + 1).trim();
  }
  return out;
}

/**
 * Merge config file and flags into analyze() options.
 * @param {Record<string, any>} opts
 * @param {Record<string, any>} cfg
 */
export function buildOptions(opts, cfg) {
  const rates = { ...(cfg.rates ?? {}) };
  for (const [k, v] of Object.entries(pairs(opts.rate, '--rate'))) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new UsageError(`--rate ${k} must be a non-negative number`);
    rates[k] = n;
  }
  const people = { ...(cfg.people ?? {}), ...pairs(opts.role, '--role') };
  const num = (/** @type {string|undefined} */ v, /** @type {string} */ flag) => {
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new UsageError(`${flag} must be a non-negative number`);
    return n;
  };
  return {
    week: opts.week,
    tz: opts.tz ?? cfg.tz,
    me: opts.me ?? cfg.me,
    redact: Boolean(opts.redact),
    redactNames: [...(cfg.redactNames ?? []), ...(opts.redactNames ? String(opts.redactNames).split(',').map((s) => s.trim()).filter(Boolean) : [])],
    config: {
      rates, people,
      defaultRole: opts.defaultRole ?? cfg.defaultRole,
      currency: opts.currency ?? cfg.currency,
      domains: cfg.domains, guessRoles: cfg.guessRoles, largeMeeting: cfg.largeMeeting,
      dayStart: cfg.dayStart, dayEnd: cfg.dayEnd, ignore: cfg.ignore,
    },
    maxCost: num(opts.maxCost, '--max-cost') ?? cfg.maxCost,
    minYield: num(opts.minYield, '--min-yield') ?? cfg.minYield,
  };
}

/**
 * Write output to a file or stdout.
 * @param {string} content
 * @param {string|undefined} out
 * @param {IO} io
 */
function emit(content, out, io) {
  if (out) {
    writeFileSync(out, content.endsWith('\n') ? content : `${content}\n`);
    io.stderr(`meeting-receipt: wrote ${out}`);
  } else io.stdout(content);
}

/**
 * Role-rate presets as Markdown or JSON.
 * @param {string} format
 */
export function ratesTable(format) {
  if (format === 'json') return JSON.stringify(Object.fromEntries(Object.entries(RATE_PRESETS).map(([k, v]) => [k, v.rate])), null, 2);
  const out = ['| Role id | Role | Hourly rate |', '| --- | --- | ---: |'];
  for (const [k, v] of Object.entries(RATE_PRESETS)) out.push(`| \`${k}\` | ${v.label} | ${v.rate} |`);
  out.push('', 'Fully loaded cost per hour (salary, benefits, overhead). Override with --rate role=N or "rates" in the config.');
  return out.join('\n');
}

/**
 * The rules as Markdown or JSON.
 * @param {string} format
 */
export function rulesTable(format) {
  if (format === 'json') return JSON.stringify(RULES.map((r) => ({ id: r.id, title: r.title, severity: r.severity, description: r.description, fix: r.fix })), null, 2);
  const out = ['| Rule | Severity | Fires when | Suggested fix |', '| --- | --- | --- | --- |'];
  for (const r of RULES) out.push(`| \`${r.id}\` | ${r.severity} | ${r.description} | ${r.fix} |`);
  return out.join('\n');
}

/**
 * Run the CLI.
 * @param {string[]} argv
 * @param {IO} io
 * @returns {Promise<number>} exit code
 */
export async function main(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (e) {
    io.stderr(`meeting-receipt: ${/** @type {Error} */ (e).message}`);
    return 2;
  }
  const { opts, pos } = parsed;
  if (opts.version) {
    io.stdout(VERSION);
    return 0;
  }
  if (opts.help || !pos.length) {
    io.stdout(HELP);
    return opts.help ? 0 : 2;
  }
  try {
    const format = opts.format ?? 'text';
    if (!['text', 'json', 'md', 'markdown', 'html', 'csv'].includes(format)) throw new UsageError(`--format must be text, json, md, html or csv (got ${format})`);
    const fmt = format === 'markdown' ? 'md' : format;
    const color = useColor(opts, io);
    const cmd = pos[0];

    if (cmd === 'rates') {
      emit(ratesTable(fmt), opts.out, io);
      return 0;
    }
    if (cmd === 'rules') {
      emit(rulesTable(fmt), opts.out, io);
      return 0;
    }
    if (cmd === 'web') {
      const port = opts.port !== undefined ? Number(opts.port) : 8788;
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError('--port must be 0-65535');
      const { url } = await serve(PKG_ROOT, port);
      io.stderr(`meeting-receipt web app: ${url}  (local only, no network calls; Ctrl+C to stop)`);
      await new Promise(() => {});
      return 0;
    }

    let icsText;
    let name;
    let notesText;
    let notesName;
    let cfg;
    if (cmd === 'demo') {
      icsText = readText(join(PKG_ROOT, 'examples', 'product-week.ics'));
      notesText = readText(join(PKG_ROOT, 'examples', 'notes.md'));
      cfg = loadConfig(join(PKG_ROOT, 'examples', 'team.json'));
      name = 'examples/product-week.ics';
      notesName = 'examples/notes.md';
    } else {
      if (pos.length > 1) throw new UsageError(`One calendar at a time (got ${pos.length} files). Merge exports into one .ics first.`);
      icsText = cmd === '-' ? await readStdin() : readText(cmd);
      name = cmd === '-' ? 'stdin' : cmd;
      cfg = loadConfig(opts.config);
      if (opts.notes) {
        notesText = readText(opts.notes);
        notesName = opts.notes;
      }
    }
    const o = buildOptions(opts, cfg);
    const r = analyze(icsText, { ...o, name, notes: notesText, notesName });
    const meeting = opts.meeting ? findMeeting(r, opts.meeting) : null;
    if (opts.meeting && !meeting) throw new UsageError(`No meeting in ${r.week.key} matches "${opts.meeting}". Try a rank (1 = most expensive) or part of the title.`);

    if (opts.llm) {
      const provider = detectProvider(io.env, opts.llm);
      if (!provider) {
        io.stderr('meeting-receipt: --llm needs ANTHROPIC_API_KEY, OPENAI_API_KEY (+ OPENAI_BASE_URL) or OLLAMA_HOST. Skipping commentary.');
      } else {
        const target = describeTarget(provider, io.env, opts.llmModel);
        io.stderr(`meeting-receipt: sending ${buildPrompt(r).length} characters (meeting titles, times, headcounts, costs, detected decisions; no attendee names or emails) to ${provider} at ${target.host} (model ${target.model}). No number is affected.`);
        try {
          r.commentary = await commentary(r, { provider, model: opts.llmModel, env: io.env });
        } catch (e) {
          io.stderr(`meeting-receipt: LLM commentary failed: ${/** @type {Error} */ (e).message}`);
        }
      }
    }

    if (opts.quiet) {
      io.stdout(`${r.week.key} ${r.totals.meetings} meetings ${r.totals.attendeeHours} attendee-hours ${r.currency}${Math.round(r.totals.cost)} ${r.totals.decisions} decisions ${r.file}`);
    } else if (fmt === 'json') {
      emit(JSON.stringify(meeting ? { ...meeting, currency: r.currency, week: r.week } : r, null, 2), opts.out, io);
    } else if (fmt === 'md') {
      emit(renderMarkdown(r), opts.out, io);
    } else if (fmt === 'html') {
      emit(renderHtml(r), opts.out, io);
    } else if (fmt === 'csv') {
      emit(renderCsv(r), opts.out, io);
    } else {
      emit(meeting ? renderMeetingTerminal(r, meeting, { color }) : renderTerminal(r, { color }), opts.out, io);
    }
    if (cmd === 'demo' && !opts.quiet && fmt === 'text') {
      io.stdout(`  Try it on your own week:  npx meeting-receipt calendar.ics --notes notes.md\n`);
    }

    if (opts.card) {
      writeFileSync(opts.card, meeting ? renderMeetingCard(r, meeting) : renderCard(r));
      io.stderr(`meeting-receipt: wrote ${meeting ? 'meeting' : 'weekly'} time card ${opts.card}`);
    }
    if (opts.badge) io.stderr(`  URL:      ${r.badge.url}\n  Markdown: ${r.badge.markdown}`);
    if (opts.badgeJson) {
      writeFileSync(opts.badgeJson, `${JSON.stringify(badgeEndpoint(r.badge), null, 2)}\n`);
      io.stderr(`meeting-receipt: wrote badge endpoint JSON ${opts.badgeJson}`);
    }
    let code = 0;
    if (o.maxCost !== undefined && r.totals.cost > o.maxCost) {
      io.stderr(`meeting-receipt: ${r.week.key} cost an estimated ${r.currency}${Math.round(r.totals.cost)}; the limit is ${r.currency}${o.maxCost}.`);
      code = 1;
    }
    if (o.minYield !== undefined && r.totals.decisionYield < o.minYield) {
      io.stderr(`meeting-receipt: decision yield ${r.totals.decisionYield} per attendee-hour is under ${o.minYield}.`);
      code = 1;
    }
    return code;
  } catch (e) {
    const err = /** @type {NodeJS.ErrnoException} */ (e);
    if (err instanceof UsageError) io.stderr(`meeting-receipt: ${err.message}`);
    else if (err.code === 'ENOENT') io.stderr(`meeting-receipt: file not found: ${err.path ?? ''}`);
    else io.stderr(`meeting-receipt: ${err.message}`);
    return 2;
  }
}
