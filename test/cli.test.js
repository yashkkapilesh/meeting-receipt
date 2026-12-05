import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main, parseArgs, buildOptions, UsageError } from '../src/node/cli.js';
import { buildPrompt, checkEndpoint, commentary, detectProvider, PROVIDERS } from '../src/node/llm.js';
import { validateConfig } from '../src/node/files.js';
import { createWebServer } from '../src/node/serve.js';
import { analyze } from '../src/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const example = (f) => join(root, 'examples', f);

/** Run the CLI in-process and capture output. */
async function run(args, env = {}) {
  const out = [];
  const err = [];
  const code = await main(args, { stdout: (s) => out.push(s), stderr: (s) => err.push(s), env: { NO_COLOR: '1', ...env }, isTTY: false });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

const tmp = () => mkdtempSync(join(tmpdir(), 'meeting-receipt-'));

// ---------- argument parsing ----------

test('parseArgs handles values, inline values, lists and positionals', () => {
  const { opts, pos } = parseArgs(['cal.ics', '-n', 'notes.md', '--week=2026-W49', '--rate', 'pm=120', '--rate', 'vp=250', '--role', 'a@x.example=vp', '-f', 'json', '--redact']);
  assert.deepEqual(pos, ['cal.ics']);
  assert.equal(opts.notes, 'notes.md');
  assert.equal(opts.week, '2026-W49');
  assert.deepEqual(opts.rate, ['pm=120', 'vp=250']);
  assert.deepEqual(opts.role, ['a@x.example=vp']);
  assert.equal(opts.format, 'json');
  assert.equal(opts.redact, true);
});

test('parseArgs rejects unknown flags and missing values', () => {
  assert.throws(() => parseArgs(['--nope']), UsageError);
  assert.throws(() => parseArgs(['cal.ics', '--notes']), UsageError);
  assert.equal(parseArgs(['-']).pos[0], '-');
  assert.equal(parseArgs(['--llm', 'ollama']).opts.llm, 'ollama');
  assert.equal(parseArgs(['--llm', 'cal.ics']).opts.llm, true);
});

test('buildOptions merges config with --rate and --role flags', () => {
  const o = buildOptions(parseArgs(['--rate', 'pm=150', '--role', 'omar@x.example=em']).opts, { rates: { pm: 110, vp: 200 } });
  assert.equal(o.config.rates.pm, 150);
  assert.equal(o.config.rates.vp, 200);
  assert.ok(JSON.stringify(o.config).includes('omar@x.example'));
  assert.throws(() => buildOptions(parseArgs(['--rate', 'pm=lots']).opts, {}), /rate/i);
});

test('validateConfig rejects bad shapes and accepts the example team file', () => {
  assert.throws(() => validateConfig({ rates: { pm: -5 } }), /rates/);
  assert.throws(() => validateConfig({ currency: 42 }), /currency/);
  assert.throws(() => validateConfig([]), /object/);
  const cfg = JSON.parse(readFileSync(example('team.json'), 'utf8'));
  assert.doesNotThrow(() => validateConfig(cfg));
});

// ---------- commands ----------

test('demo runs keyless and prints the headline, card and totals', async () => {
  const { code, out } = await run(['demo']);
  assert.equal(code, 0);
  assert.match(out, /meeting spend ended without a decision/);
  assert.match(out, /attendee-hours/i);
  assert.match(out, /Try it on your own week/);
  assert.ok(!out.includes('\u001b['), 'NO_COLOR respected');
});

test('JSON output is the full report and parses', async () => {
  const { code, out } = await run([example('product-week.ics'), '-n', example('notes.md'), '-c', example('team.json'), '-f', 'json']);
  assert.equal(code, 0);
  const r = JSON.parse(out);
  assert.equal(r.tool, 'meeting-receipt');
  assert.equal(r.week.key, '2026-W49');
  assert.equal(r.totals.decisions, 7);
  assert.ok(r.meetings.length > 10);
});

test('--week picks a different week and a malformed week is a usage error', async () => {
  const ok = await run([example('product-week.ics'), '-c', example('team.json'), '--week', '2026-W48', '-f', 'json']);
  assert.equal(ok.code, 0);
  assert.equal(JSON.parse(ok.out).week.key, '2026-W48');
  const bad = await run([example('product-week.ics'), '--week', 'last week']);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /2026-W49/);
});

test('--max-cost and --min-yield gate with exit code 1', async () => {
  const over = await run(['demo', '-q', '--max-cost', '1000']);
  assert.equal(over.code, 1);
  assert.match(over.err, /limit/);
  const under = await run(['demo', '-q', '--max-cost', '1000000']);
  assert.equal(under.code, 0);
  const yieldGate = await run(['demo', '-q', '--min-yield', '5']);
  assert.equal(yieldGate.code, 1);
  assert.match(yieldGate.err, /decision yield/);
});

test('--card writes an SVG time card, -m picks one meeting', async () => {
  const dir = tmp();
  try {
    const weekly = join(dir, 'week.svg');
    const r1 = await run(['demo', '-q', '--card', weekly]);
    assert.equal(r1.code, 0);
    assert.match(readFileSync(weekly, 'utf8'), /^<svg[^>]+width="1200" height="630"/);
    const one = join(dir, 'one.svg');
    const r2 = await run(['demo', '-m', '1', '--card', one]);
    assert.equal(r2.code, 0);
    assert.match(r2.err, /meeting time card/);
    assert.match(r2.out, /In|Out/);
    assert.ok(readFileSync(one, 'utf8').startsWith('<svg'));
    const missing = await run(['demo', '-m', 'no such meeting title']);
    assert.equal(missing.code, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('html, md and csv formats write to -o', async () => {
  const dir = tmp();
  try {
    for (const [f, check] of [['html', /<!DOCTYPE html>/], ['md', /^# /], ['csv', /^date,/]]) {
      const file = join(dir, `out.${f}`);
      const { code } = await run(['demo', '-f', f, '-o', file]);
      assert.equal(code, 0);
      assert.match(readFileSync(file, 'utf8'), check);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('rates and rules commands list presets and rules', async () => {
  const rates = await run(['rates']);
  assert.equal(rates.code, 0);
  assert.match(rates.out, /pm/);
  assert.match(rates.out, /115/);
  const rules = await run(['rules', '-f', 'json']);
  assert.equal(rules.code, 0);
  assert.ok(JSON.parse(rules.out).some((r) => r.id === 'no-outcome'));
});

test('missing files, bad formats and no input are usage errors', async () => {
  assert.equal((await run(['does-not-exist.ics'])).code, 2);
  assert.equal((await run(['demo', '-f', 'pdf'])).code, 2);
  assert.equal((await run([])).code, 2);
  assert.equal((await run(['--help'])).code, 0);
  assert.equal((await run(['--version'])).out, '0.1.0');
});

test('--redact removes attendee names and emails from the JSON report', async () => {
  const { out } = await run(['demo', '-f', 'json', '--redact']);
  assert.ok(!/@ledgerly\.example/.test(out));
  assert.ok(!out.includes('Omar'));
  assert.equal(JSON.parse(out).redacted, true);
});

test('a config file with a bad value is reported, not thrown', async () => {
  const dir = tmp();
  try {
    const cfg = join(dir, 'bad.json');
    writeFileSync(cfg, '{"rates": {"pm": "a lot"}}');
    const r = await run([example('product-week.ics'), '-c', cfg]);
    assert.equal(r.code, 2);
    assert.match(r.err, /rates/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------- LLM (opt-in) ----------

const report = () => {
  const cfg = JSON.parse(readFileSync(example('team.json'), 'utf8'));
  return analyze(readFileSync(example('product-week.ics'), 'utf8'), { notes: readFileSync(example('notes.md'), 'utf8'), config: cfg });
};

test('the LLM prompt carries no attendee names or emails', () => {
  const r = report();
  const prompt = buildPrompt(r);
  assert.ok(!/@[\w-]+\.example/.test(prompt));
  for (const m of r.meetings) for (const a of m.attendees) if (a.name.length > 3) assert.ok(!prompt.includes(a.name), `leaked ${a.name}`);
  assert.ok(prompt.length < 12_100);
});

test('LLM endpoints must be HTTPS unless local, and providers come from env only', () => {
  assert.throws(() => checkEndpoint('http://api.example.com/v1'), /HTTPS/);
  assert.doesNotThrow(() => checkEndpoint('http://localhost:11434/api/chat'));
  assert.equal(detectProvider({}, true), null);
  assert.equal(detectProvider({ ANTHROPIC_API_KEY: 'k' }, true), 'anthropic');
  assert.equal(PROVIDERS.anthropic.url.startsWith('https://'), true);
});

test('commentary uses the injected fetch, sends the key as a header and returns text', async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url: String(url), init };
    return { ok: true, json: async () => ({ content: [{ type: 'text', text: 'Cancel the weekly sync.' }] }) };
  };
  const text = await commentary(report(), { provider: 'anthropic', env: { ANTHROPIC_API_KEY: 'test-key' }, fetchImpl });
  assert.equal(text, 'Cancel the weekly sync.');
  assert.match(seen.url, /^https:\/\//);
  assert.equal(seen.init.headers['x-api-key'], 'test-key');
  assert.ok(!seen.init.body.includes('test-key'));
  await assert.rejects(commentary(report(), { provider: 'anthropic', env: {}, fetchImpl }), /ANTHROPIC_API_KEY/);
});

// ---------- local web server ----------

test('web server serves the app and refuses traversal and other paths', async () => {
  const server = createWebServer(root);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address();
  const get = (p) => fetch(`http://127.0.0.1:${port}${p}`, { redirect: 'manual' });
  try {
    const home = await get('/web/');
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal((await get('/web/../package.json')).status, 404);
    assert.equal((await get('/%2e%2e/package.json')).status, 404);
    assert.equal((await get('/src/..%2fpackage.json')).status, 404);
    assert.equal((await get('/test/cli.test.js')).status, 404);
    assert.equal((await get('/')).status, 302);
  } finally {
    server.close();
  }
});
