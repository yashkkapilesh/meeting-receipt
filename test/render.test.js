import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { analyze } from '../src/index.js';
import { renderCard, renderMeetingCard, renderHtml, renderTerminal, renderMeetingTerminal, renderMarkdown, renderCsv, badge, badgeColor, CSP } from '../src/render/index.js';
import { csvField } from '../src/render/csv.js';
import { textWidth, ellipsize, balance, fitText } from '../src/render/theme.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(join(root, f), 'utf8');
const config = JSON.parse(read('examples/team.json'));
const report = analyze(read('examples/product-week.ics'), { name: 'examples/product-week.ics', notes: read('examples/notes.md'), notesName: 'examples/notes.md', config, me: config.me });

/** A hostile one-meeting calendar. */
function hostile() {
  const title = '<script>alert(1)</script> & "Q4" =HYPERLINK("x") \u001b[31mred\u001b[0m planning review with a very long title that keeps going and going';
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-TIMEZONE:UTC',
    'BEGIN:VEVENT', 'UID:h1', `SUMMARY:${title}`, 'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z',
    'ORGANIZER;CN="<img src=x onerror=alert(1)>":mailto:org@x.example',
    'ATTENDEE;CN=Bob;PARTSTAT=ACCEPTED:mailto:bob@x.example',
    'ATTENDEE;CN=Cy;PARTSTAT=ACCEPTED:mailto:cy@x.example',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  return analyze(ics, { notes: '## <b>planning</b>\n- Decision: ship <iframe>' });
}

// ---------- SVG cards ----------

test('weekly card is a 1200x630 SVG with the punch-card palette and no external references', () => {
  const svg = renderCard(report);
  assert.match(svg, /^<svg[^>]+width="1200" height="630"/);
  assert.match(svg, /#BFE3F2/i);
  assert.match(svg, /#D62828/i);
  assert.ok(!/href="http|url\(http|<image/i.test(svg), 'no external resources');
  assert.ok(!/<script/i.test(svg));
  assert.match(svg, /github\.com\/yashkkapilesh\/meeting-receipt/);
});

test('meeting card renders the costliest meeting with attendee rows and stamps', () => {
  const m = report.meetings.slice().sort((a, b) => b.cost - a.cost)[0];
  const svg = renderMeetingCard(report, m);
  assert.match(svg, /^<svg[^>]+width="1200" height="630"/);
  assert.ok(svg.includes('In') && svg.includes('Out'));
  assert.ok(svg.includes(m.start));
});

test('cards escape hostile titles and organizer names', () => {
  const r = hostile();
  for (const svg of [renderCard(r), renderMeetingCard(r, r.meetings[0])]) {
    assert.ok(!svg.includes('<script>'), 'script escaped');
    assert.ok(!svg.includes('<img'), 'img escaped');
    assert.ok(!/\u001b/.test(svg), 'no control characters');
  }
});

test('ellipsize and fitText keep text inside the box', () => {
  const long = 'An extremely long meeting title that will never fit in a narrow column of a time card';
  const e = ellipsize(long, 200, 16, 600);
  assert.ok(e.endsWith('…'));
  assert.ok(textWidth(e, 16, 600) <= 200);
  const f = fitText(long, { maxWidth: 500, maxSize: 58, minSize: 40, weight: 800, maxLines: 2 });
  assert.ok(f.lines.length <= 2);
  for (const l of f.lines) assert.ok(textWidth(l, f.size, 800) <= 500 + 1);
});

test('balance avoids a one-word last line', () => {
  const text = '75% of this week’s meeting spend ended without a decision';
  const f = fitText(text, { maxWidth: 700, maxSize: 58, minSize: 40, weight: 800, maxLines: 2 });
  const lines = balance(text, f, 700);
  if (lines.length === 2) assert.ok(lines[1].split(' ').length > 1);
});

// ---------- HTML ----------

test('HTML report is self-contained with a strict CSP and no scripts', () => {
  const html = renderHtml(report);
  assert.ok(html.includes(`content="${CSP}"`));
  assert.match(CSP, /default-src 'none'/);
  assert.ok(!/<script/i.test(html));
  assert.ok(!/(src|href)="https?:\/\/(?!github\.com)/.test(html), 'no external loads');
  assert.match(html, /prefers-color-scheme: ?dark/);
  assert.ok(html.includes('meeting spend ended without a decision'));
});

test('HTML report escapes hostile input everywhere', () => {
  const html = renderHtml(hostile());
  assert.ok(!html.includes('<script>alert'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<iframe>'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('HTML lists decisions with file:line references', () => {
  const html = renderHtml(report);
  assert.match(html, /notes\.md:\d+/);
});

// ---------- terminal ----------

test('terminal output fits 80 columns and has no colour when off', () => {
  const out = renderTerminal(report, { color: false });
  assert.ok(!out.includes('\u001b['));
  for (const line of out.split('\n')) assert.ok([...line].length <= 80, `too wide: ${line}`);
  assert.ok(out.includes(report.headline));
});

test('terminal strips control characters from calendar text', () => {
  const r = hostile();
  const out = renderTerminal(r, { color: false }) + renderMeetingTerminal(r, r.meetings[0], { color: false });
  assert.ok(!out.includes('\u001b'));
  for (const line of out.split('\n')) assert.ok([...line].length <= 80);
});

test('terminal colour mode uses ANSI codes', () => {
  assert.ok(renderTerminal(report, { color: true }).includes('\u001b['));
});

// ---------- markdown, csv, badge ----------

test('markdown escapes table-breaking characters and HTML', () => {
  const md = renderMarkdown(hostile());
  assert.ok(!md.includes('<script>'));
  assert.ok(md.startsWith('#'));
  assert.ok(renderMarkdown(report).includes('| '));
});

test('CSV guards against formula injection and quotes fields', () => {
  assert.equal(csvField('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvField('+1'), "'+1");
  assert.equal(csvField('a,b'), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  const csv = renderCsv(hostile());
  assert.ok(!/(^|,)=HYPERLINK/m.test(csv));
  const rows = renderCsv(report).trim().split('\n');
  assert.equal(rows.length, report.meetings.length + 1);
});

test('badge colour follows the share of spend with an outcome', () => {
  assert.notEqual(badgeColor(0.9), badgeColor(0.1));
  const b = badge(report.totals, '$15.7k');
  assert.match(b.url, /^https:\/\/img\.shields\.io\/badge\//);
  assert.match(b.markdown, /^\[!\[meeting yield: 7 decisions for \$15\.7k\]/);
  assert.equal(b.label, 'meeting yield');
});

// ---------- browser safety ----------

test('engine and renderers are browser-safe (no node: imports, eval or innerHTML)', () => {
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) {
        if (f !== 'node' && f !== 'assets') walk(p);
      } else if (p.endsWith('.js')) files.push(p);
    }
  };
  walk(join(root, 'src'));
  walk(join(root, 'web'));
  assert.ok(files.length > 10);
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    assert.ok(!/from ['"]node:/.test(s), `${f} imports node:`);
    assert.ok(!/\beval\(|new Function\(/.test(s), `${f} uses eval`);
    assert.ok(!/\.innerHTML\s*=|insertAdjacentHTML/.test(s), `${f} uses innerHTML`);
    assert.ok(!/\bfetch\(/.test(s), `${f} makes network calls`);
  }
});
