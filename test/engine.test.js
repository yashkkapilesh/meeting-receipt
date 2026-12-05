import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  analyze, parseIcs, parseTime, parseDuration, parseRrule, unfold, parseLine, expandDays, extract, splitNotes,
  decisionPattern, actionPattern, ownerOf, dueOf, titleMatches, rateTable, resolveRole, makeRedactor, isoWeek,
  mondayOfWeek, wallToUtc, utcToWall, resolveZone, findMeeting, money, moneyShort, hasAgenda, makeHeadline, RULES,
} from '../src/index.js';
import { dayNumber } from '../src/time.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(join(root, f), 'utf8');
const example = () => {
  const config = JSON.parse(read('examples/team.json'));
  return analyze(read('examples/product-week.ics'), { name: 'examples/product-week.ics', notes: read('examples/notes.md'), notesName: 'examples/notes.md', config, me: config.me });
};

/** Build a small calendar. */
function cal(...events) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-TIMEZONE:UTC', ...events.flat(), 'END:VCALENDAR'].join('\r\n');
}
function ev({ uid = 'a', summary = 'Sync', start = '20261201T100000Z', end = '20261201T110000Z', people = ['b', 'c'], extra = [] } = {}) {
  return ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${summary}`, `DTSTART:${start}`, `DTEND:${end}`, 'ORGANIZER;CN=Org:mailto:org@x.example', ...people.map((p) => `ATTENDEE;CN=${p};PARTSTAT=ACCEPTED:mailto:${p}@x.example`), ...extra, 'END:VEVENT'];
}

// ---------- ICS parsing ----------

test('unfold joins continuation lines and keeps source line numbers', () => {
  const out = unfold('BEGIN:VEVENT\r\nSUMMARY:Long\r\n  title\r\nEND:VEVENT');
  assert.equal(out[1].text, 'SUMMARY:Long title');
  assert.equal(out[1].line, 2);
  assert.equal(out.length, 3);
});

test('parseLine handles quoted parameters containing colons and semicolons', () => {
  const p = parseLine('ATTENDEE;CN="Doe; Jane: PM";ROLE=REQ-PARTICIPANT:mailto:jane@x.example');
  assert.equal(p?.name, 'ATTENDEE');
  assert.equal(p?.params.CN, 'Doe; Jane: PM');
  assert.equal(p?.value, 'mailto:jane@x.example');
});

test('parseTime reads dates, UTC and zoned date-times and rejects junk', () => {
  assert.deepEqual(parseTime('20261201'), { kind: 'date', y: 2026, m: 12, d: 1, h: 0, mi: 0, s: 0, utc: false, tzid: null });
  assert.equal(parseTime('20261201T093000Z')?.utc, true);
  assert.equal(parseTime('20261201T093000', { TZID: 'Europe/London' })?.tzid, 'Europe/London');
  assert.equal(parseTime('2026-12-01'), null);
  assert.equal(parseTime('20261341T000000'), null);
});

test('parseDuration and parseRrule', () => {
  assert.equal(parseDuration('PT1H30M'), 90);
  assert.equal(parseDuration('P1D'), 1440);
  assert.equal(parseDuration('P'), null);
  assert.deepEqual(parseRrule('FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4'), { FREQ: 'WEEKLY', BYDAY: 'MO,WE', COUNT: '4' });
  assert.equal(parseRrule('BYDAY=MO'), null);
});

test('parseIcs reads events, attendees, escaped text and ignores VALARM fields', () => {
  const c = parseIcs(cal(ev({ summary: 'Plan\\, then ship', extra: ['DESCRIPTION:Line 1\\nLine 2', 'BEGIN:VALARM', 'DESCRIPTION:Reminder', 'END:VALARM'] })));
  assert.equal(c.events.length, 1);
  assert.equal(c.events[0].summary, 'Plan, then ship');
  assert.equal(c.events[0].description, 'Line 1\nLine 2');
  assert.equal(c.events[0].attendees.length, 2);
  assert.equal(c.events[0].organizer?.email, 'org@x.example');
});

test('parseIcs warns when the file is not a calendar', () => {
  const c = parseIcs('hello world');
  assert.equal(c.events.length, 0);
  assert.match(c.warnings.join(' '), /VCALENDAR/);
});

// ---------- Time ----------

test('ISO weeks, including the year boundary', () => {
  assert.equal(isoWeek(dayNumber(2026, 11, 30)).key, '2026-W49');
  assert.equal(isoWeek(dayNumber(2027, 1, 1)).key, '2026-W53');
  assert.equal(isoWeek(dayNumber(2025, 12, 29)).key, '2026-W01');
  assert.equal(mondayOfWeek('2026-W49'), dayNumber(2026, 11, 30));
  assert.equal(mondayOfWeek('2025-W53'), null);
  assert.equal(mondayOfWeek('nonsense'), null);
});

test('time-zone conversion round-trips across DST and maps Windows zone names', () => {
  const summer = wallToUtc({ y: 2026, m: 7, d: 1, h: 9, mi: 0, s: 0 }, 'Europe/London');
  assert.equal(new Date(summer).toISOString(), '2026-07-01T08:00:00.000Z');
  const winter = wallToUtc({ y: 2026, m: 12, d: 1, h: 9, mi: 0, s: 0 }, 'America/New_York');
  assert.equal(new Date(winter).toISOString(), '2026-12-01T14:00:00.000Z');
  assert.equal(utcToWall(winter, 'America/New_York').h, 9);
  assert.equal(resolveZone('Pacific Standard Time'), 'America/Los_Angeles');
  assert.equal(resolveZone('Not/AZone'), null);
});

// ---------- Recurrence ----------

test('weekly BYDAY expansion honours COUNT and the start date', () => {
  const start = dayNumber(2026, 11, 18); // a Wednesday
  const days = expandDays({ FREQ: 'WEEKLY', BYDAY: 'MO,WE,FR', COUNT: '4' }, start, start + 60);
  assert.deepEqual(days.map((d) => d - start), [0, 2, 5, 7]);
});

test('daily and monthly expansion, with INTERVAL and skipped short months', () => {
  const s = dayNumber(2026, 1, 31);
  assert.equal(expandDays({ FREQ: 'DAILY', INTERVAL: '2' }, s, s + 9).length, 5);
  const monthly = expandDays({ FREQ: 'MONTHLY', COUNT: '3' }, s, s + 400);
  assert.equal(monthly.length, 3);
  assert.notEqual(monthly[1] - monthly[0], 28); // no 31 February
});

test('recurring events expand into the week, EXDATE removes one, RECURRENCE-ID moves one', () => {
  const text = cal(
    ev({ uid: 'daily', summary: 'Standup', start: '20261130T093000Z', end: '20261130T094500Z', extra: ['RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR', 'EXDATE:20261202T093000Z'] }),
    ['BEGIN:VEVENT', 'UID:daily', 'RECURRENCE-ID:20261203T093000Z', 'DTSTART:20261203T120000Z', 'DTEND:20261203T121500Z', 'END:VEVENT'],
  );
  const r = analyze(text, { week: '2026-W49' });
  const standups = r.meetings.filter((m) => m.title === 'Standup');
  assert.equal(standups.length, 4);
  assert.ok(!standups.some((m) => m.date === '2026-12-02'));
  assert.equal(standups.find((m) => m.date === '2026-12-03')?.start, '12:00');
  assert.ok(standups.every((m) => m.headcount === 3)); // override inherits attendees
});

// ---------- Analysis ----------

test('cost is people x hours x rate, declined attendees and rooms are excluded', () => {
  const text = cal(ev({
    people: ['b', 'c'],
    extra: ['ATTENDEE;CN=Dee;PARTSTAT=DECLINED:mailto:dee@x.example', 'ATTENDEE;CUTYPE=ROOM;CN=Room:mailto:room@x.example'],
  }));
  const r = analyze(text, { config: { rates: { other: 60 } } });
  const m = r.meetings[0];
  assert.equal(m.headcount, 3);
  assert.equal(m.rooms, 1);
  assert.equal(m.attendeeHours, 3);
  assert.equal(m.cost, 180);
});

test('roster roles, external domains and --me declines are applied', () => {
  const text = cal(ev({ people: ['b', 'c'], extra: ['ATTENDEE;CN=Guest;PARTSTAT=ACCEPTED:mailto:guest@other.example'] }), ev({ uid: 'z', summary: 'Skip me', start: '20261202T100000Z', end: '20261202T110000Z', people: ['b'], extra: ['ATTENDEE;CN=Me;PARTSTAT=DECLINED:mailto:me@x.example'] }));
  const r = analyze(text, { me: 'me@x.example', config: { people: { 'b@x.example': 'exec' } } });
  assert.equal(r.meetings.length, 1);
  assert.equal(r.skipped.declined, 1);
  const a = r.meetings[0].attendees;
  assert.equal(a.find((x) => x.email === 'b@x.example')?.role, 'exec');
  assert.equal(a.find((x) => x.email === 'guest@other.example')?.external, true);
  assert.equal(a.find((x) => x.email === 'guest@other.example')?.rate, 0);
});

test('solo blocks, all-day, cancelled and free events are not meetings', () => {
  const text = cal(
    ev({ uid: 'solo', people: [] }),
    ['BEGIN:VEVENT', 'UID:ad', 'DTSTART;VALUE=DATE:20261201', 'SUMMARY:Holiday', 'END:VEVENT'],
    ev({ uid: 'x', extra: ['STATUS:CANCELLED'] }),
    ev({ uid: 'y', extra: ['TRANSP:TRANSPARENT'] }),
  );
  const r = analyze(text);
  assert.equal(r.meetings.length, 0);
  assert.deepEqual(r.skipped, { allDay: 1, cancelled: 1, free: 1, solo: 1, declined: 0 });
  assert.equal(r.headline, 'A week with no meetings');
});

test('the busiest week is chosen by default and --week overrides it', () => {
  const text = cal(ev({ uid: 'a', start: '20261124T100000Z', end: '20261124T103000Z' }), ev({ uid: 'b', start: '20261201T100000Z', end: '20261201T120000Z' }));
  assert.equal(analyze(text).week.key, '2026-W49');
  assert.equal(analyze(text, { week: '2026-W48' }).week.key, '2026-W48');
  assert.equal(analyze(text).weeks.length, 2);
  assert.throws(() => analyze(text, { week: 'last week' }), /2026-W49/);
});

test('the bundled example: totals, yield, busiest day and outcomes', () => {
  const r = example();
  assert.equal(r.week.key, '2026-W49');
  assert.equal(r.totals.meetings, 20);
  assert.equal(r.totals.decisions, 7);
  assert.equal(r.totals.actions, 9);
  assert.equal(Math.round(r.totals.cost), 15688);
  assert.equal(r.busiestDay?.dow, 'Wed');
  assert.ok(r.totals.decisionYield > 0.05 && r.totals.decisionYield < 0.06);
  assert.equal(r.meetings.find((m) => m.title === 'Pricing decision')?.outcome, 'decided');
  assert.equal(r.meetings.find((m) => m.title === 'All hands')?.outcome, 'unknown');
  assert.equal(r.calendar.zone, 'Europe/London');
  assert.equal(r.meetings.find((m) => m.title.startsWith('Vendor demo'))?.start, '11:00'); // UTC event shown in London time
});

test('analysis is deterministic', () => {
  assert.equal(JSON.stringify(example()), JSON.stringify(example()));
});

test('daily punch rows: first in, last out, longest focus block and back-to-back runs', () => {
  const text = cal(
    ev({ uid: '1', start: '20261201T090000Z', end: '20261201T100000Z' }),
    ev({ uid: '2', start: '20261201T100000Z', end: '20261201T110000Z' }),
    ev({ uid: '3', start: '20261201T110200Z', end: '20261201T120000Z' }),
    ev({ uid: '4', start: '20261201T160000Z', end: '20261201T163000Z' }),
  );
  const d = analyze(text).days.find((x) => x.date === '2026-12-01');
  assert.equal(d?.first, '09:00');
  assert.equal(d?.last, '16:30');
  assert.equal(d?.longestRun, 3);
  assert.equal(d?.longestFocus, 240);
});

test('findMeeting by rank, id and title', () => {
  const r = example();
  assert.equal(findMeeting(r, '1')?.title, 'Q1 planning offsite prep');
  assert.equal(findMeeting(r, 'pricing')?.title, 'Pricing decision');
  const id = r.meetings[0].id;
  assert.equal(findMeeting(r, id)?.id, id);
  assert.equal(findMeeting(r, '999'), null);
});

test('redaction replaces attendee names with roles and scrubs notes', () => {
  const config = JSON.parse(read('examples/team.json'));
  const r = analyze(read('examples/product-week.ics'), { notes: read('examples/notes.md'), config, redact: true });
  const json = JSON.stringify(r);
  assert.ok(!json.includes('Maya Chen'));
  assert.ok(!json.includes('@ledgerly.example'));
  assert.ok(r.meetings.some((m) => m.attendees.some((a) => /^Product manager \d+$/.test(a.name))));
  assert.ok(r.redacted);
});

// ---------- Notes ----------

test('decision patterns flag real decisions', () => {
  for (const l of ['Decision: annual plans get 15% off', 'We decided to ship Friday', 'Agreed to hire two engineers', "Let's go with option B", 'Final call: go for GA', 'Rollback plan approved']) {
    assert.ok(decisionPattern(l), l);
  }
});

test('decision patterns do not flag questions or undecided items', () => {
  for (const l of ['Should we drop the coupon field?', 'Not decided yet', 'Need to decide the format next week', 'No decision on pricing', 'Pricing is TBD', 'We talked about pricing']) {
    assert.equal(decisionPattern(l), null, l);
  }
});

test('action patterns, owners and due dates', () => {
  assert.equal(actionPattern('- [ ] @tomas to split the job by Wednesday'), 'checkbox');
  assert.equal(actionPattern('- [x] done already'), null);
  assert.equal(actionPattern('Action: send the deck'), 'label');
  assert.equal(actionPattern('Omar will send the invite'), 'name-will');
  assert.equal(actionPattern('The team talked for an hour'), null);
  assert.equal(ownerOf('- [ ] @tomas to split the job'), 'tomas');
  assert.equal(ownerOf('Action: Omar will send the invite'), 'Omar');
  assert.equal(ownerOf('- [ ] fix the bug'), null);
  assert.equal(dueOf('send it by Friday'), 'Friday');
  assert.equal(dueOf('due 2026-12-09'), '2026-12-09');
});

test('extract treats list items under Decisions and Actions headings as items', () => {
  const lines = ['### Decisions', '- Annual plans get 15% off', '- Is the starter tier right?', '### Actions', '- update the pricing page'].map((text, i) => ({ text, line: i + 1 }));
  const { decisions, actions } = extract(lines);
  assert.deepEqual(decisions.map((d) => d.text), ['Annual plans get 15% off']);
  assert.deepEqual(actions.map((a) => a.text), ['Update the pricing page']);
  assert.equal(decisions[0].line, 2);
});

test('splitNotes uses the repeated heading level and reads dates', () => {
  const s = splitNotes('# Notes\n\n## Pricing decision 2026-12-01\n- a\n### Decisions\n- b\n## Design crit\n- c');
  assert.equal(s.length, 2);
  assert.equal(s[0].title, 'Pricing decision');
  assert.equal(s[0].date, '2026-12-01');
  assert.equal(s[0].lines.filter((l) => l.text.startsWith('-')).length, 2);
  assert.equal(s[1].date, null);
});

test('titleMatches is forgiving about case and punctuation but not loose', () => {
  assert.ok(titleMatches('Launch go/no-go: Bulk Export', 'Launch go / no-go: bulk export'));
  assert.ok(titleMatches('Roadmap review', 'Weekly roadmap review'));
  assert.ok(!titleMatches('Sync', 'Product weekly sync'));
  assert.ok(!titleMatches('Design crit', 'Pricing decision'));
});

test('undated notes attach to the latest occurrence in the selected week', () => {
  const text = cal(ev({ uid: 'w', summary: 'Weekly review', start: '20261130T100000Z', end: '20261130T110000Z', extra: ['RRULE:FREQ=DAILY;COUNT=3'] }));
  const r = analyze(text, { notes: '## Weekly review\n- Decision: ship it' });
  const decided = r.meetings.filter((m) => m.outcome === 'decided');
  assert.equal(decided.length, 1);
  assert.equal(decided[0].date, '2026-12-02');
});

test('decisions written in a one-off invite description count', () => {
  const r = analyze(cal(ev({ extra: ['DESCRIPTION:Agenda\\nDecision: we keep the free tier'] })));
  assert.equal(r.meetings[0].decisions.length, 1);
  assert.equal(r.meetings[0].notesSource, 'invite');
});

// ---------- Rates, money, rules ----------

test('rate table merges overrides and rejects bad values', () => {
  const t = rateTable({ PM: 150, engineer: -5, 'Staff Engineer': 160 });
  assert.equal(t.pm, 150);
  assert.equal(t.engineer, 100);
  assert.equal(t['staff-engineer'], 160);
});

test('resolveRole: roster by email then name, hints only when enabled', () => {
  const internal = new Set(['x.example']);
  assert.equal(resolveRole({ email: 'a@x.example', name: 'A' }, { people: { 'A@x.example': 'vp' } }, internal).role, 'vp');
  assert.equal(resolveRole({ email: 'a@x.example', name: 'Ann Lee' }, { people: { 'ann lee': 'designer' } }, internal).role, 'designer');
  assert.equal(resolveRole({ email: 'a@x.example', name: 'Ann (PM)' }, {}, internal).role, 'other');
  assert.equal(resolveRole({ email: 'a@x.example', name: 'Ann (PM)' }, { guessRoles: true }, internal).role, 'pm');
});

test('money formatting', () => {
  assert.equal(money(15687.5), '$15,688');
  assert.equal(money(950, '€'), '€950');
  assert.equal(moneyShort(15688), '$16k');
  assert.equal(moneyShort(1233), '$1.2k');
  assert.equal(moneyShort(2_400_000, '£'), '£2.4m');
});

test('agenda detection ignores video links and dial-in boilerplate', () => {
  assert.equal(hasAgenda('Join Zoom Meeting\nhttps://zoom.us/j/123\nMeeting ID: 123'), false);
  assert.equal(hasAgenda('Decide the starter tier price.'), true);
  assert.equal(hasAgenda(''), false);
});

test('headline picks the strongest finding', () => {
  assert.match(makeHeadline({ meetings: 3, cost: 900, decisions: 0, noDecisionShare: 1, costPerDecision: null }, '$'), /not one decision/);
  assert.match(makeHeadline({ meetings: 3, cost: 900, decisions: 1, noDecisionShare: 0.6, costPerDecision: 900 }, '$'), /^60%/);
  assert.match(makeHeadline({ meetings: 3, cost: 900, decisions: 3, noDecisionShare: 0.1, costPerDecision: 300 }, '$'), /\$300/);
});

test('rules: ids are unique, every rule documents itself, and the example fires the expected ones', () => {
  const ids = RULES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const r of RULES) assert.ok(r.title && r.description && r.fix, r.id);
  const fired = new Set(example().findings.map((f) => f.ruleId));
  for (const id of ['no-outcome', 'large-no-decision', 'status-meeting', 'long-meeting', 'no-notes', 'fragmented-day']) assert.ok(fired.has(id), id);
});

test('ignored rules do not fire', () => {
  const config = JSON.parse(read('examples/team.json'));
  const r = analyze(read('examples/product-week.ics'), { notes: read('examples/notes.md'), config: { ...config, ignore: ['no-outcome', 'long-meeting'] } });
  assert.ok(!r.findings.some((f) => f.ruleId === 'no-outcome' || f.ruleId === 'long-meeting'));
});

test('a healthy week produces no warnings', () => {
  const r = analyze(read('examples/lean-week.ics'), { notes: read('examples/lean-notes.md') });
  assert.equal(r.findings.filter((f) => f.severity === 'warning').length, 0);
  assert.equal(r.totals.decisions, 6);
  assert.equal(r.calendar.zone, 'America/New_York');
});

test('redactor scrubs emails, phones, links and names but keeps times and dates', () => {
  const red = makeRedactor(['Maya Chen']);
  const out = red('Maya will email maya@x.example or call +44 20 7946 0958 at 09:30 on 2026-12-01, see https://x.example/doc');
  assert.equal(out, '[name] will email [email] or call [phone] at 09:30 on 2026-12-01, see [link]');
});
