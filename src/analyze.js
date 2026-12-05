// The engine: calendar + notes + rates -> a week of meetings with attendee-hours, cost,
// decisions, action items, decision yield, daily punch rows and findings. Deterministic.
import { parseIcs } from './ics.js';
import { occurrences } from './recur.js';
import { extract, splitNotes, titleMatches } from './notes.js';
import { rateTable, resolveRole, roleLabel } from './rates.js';
import { makeRedactor } from './redact.js';
import { runRules } from './rules/index.js';
import { badge } from './render/badge.js';
import {
  resolveZone, utcToWall, fromDayNumber, wallToUtc, dayNumber, isoWeek, mondayOfWeek, isoDate, dayLabel, rangeLabel, clock, weekday, DOW, minuteOfDay,
} from './time.js';

export const VERSION = '0.1.0';
export const TOOL = 'meeting-receipt';
/** Longest span of calendar data analysed, in days. */
export const MAX_SPAN_DAYS = 366;

/**
 * @typedef {{name: string, email: string, role: string, roleLabel: string, rate: number, external: boolean, optional: boolean, organizer: boolean}} Attendee
 * @typedef {{
 *   id: string, uid: string, seriesKey: string, title: string, date: string, dow: string, dayLabel: string,
 *   start: string, end: string, startMin: number, endMin: number, minutes: number, recurring: boolean,
 *   attendees: Attendee[], headcount: number, rooms: number, attendeeHours: number, cost: number,
 *   decisions: import('./notes.js').Decision[], actions: import('./notes.js').Action[],
 *   notesSource: string|null, hasAgenda: boolean, outcome: 'decided'|'actions'|'none'|'unknown', week: string
 * }} Meeting
 * @typedef {{
 *   date: string, dow: string, label: string, meetings: number, minutes: number, calendarMinutes: number,
 *   attendeeHours: number, cost: number, decisions: number, actions: number, first: string|null, last: string|null,
 *   blocks: {startMin: number, endMin: number, id: string, outcome: string}[], longestFocus: number, longestRun: number
 * }} Day
 * @typedef {{
 *   rates: Record<string, number>, people: Record<string, string>, defaultRole: string, domains: string[],
 *   guessRoles: boolean, currency: string, largeMeeting: number, dayStart: number, dayEnd: number, ignore: string[]
 * }} ResolvedConfig
 * @typedef {{
 *   name?: string, notes?: string, notesName?: string, week?: string, tz?: string, me?: string,
 *   config?: Partial<ResolvedConfig> & {rates?: Record<string, number>, dayStart?: number|string, dayEnd?: number|string},
 *   redact?: boolean, redactNames?: string[]
 * }} AnalyzeOptions
 */

/**
 * Parse "09:00" or a number of minutes.
 * @param {unknown} v
 * @param {number} fallback
 */
function toMinutes(v, fallback) {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.min(1440, v));
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v ?? ''));
  return m ? Math.min(1440, Number(m[1]) * 60 + Number(m[2])) : fallback;
}

/**
 * Fill config defaults.
 * @param {AnalyzeOptions['config']} c
 * @returns {ResolvedConfig}
 */
export function resolveConfig(c = {}) {
  return {
    rates: rateTable(c.rates ?? {}),
    people: { ...(c.people ?? {}) },
    defaultRole: c.defaultRole ?? 'other',
    domains: (c.domains ?? []).map((d) => String(d).toLowerCase()),
    guessRoles: Boolean(c.guessRoles),
    currency: typeof c.currency === 'string' && c.currency.length <= 4 ? c.currency : '$',
    largeMeeting: Number(c.largeMeeting) > 1 ? Number(c.largeMeeting) : 8,
    dayStart: toMinutes(c.dayStart, 9 * 60),
    dayEnd: toMinutes(c.dayEnd, 18 * 60),
    ignore: Array.isArray(c.ignore) ? c.ignore.filter((x) => typeof x === 'string') : [],
  };
}

/**
 * Format money with a symbol and thousands separators.
 * @param {number} n
 * @param {string} [sym]
 */
export function money(n, sym = '$') {
  const v = Math.round(n);
  const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${v < 0 ? '-' : ''}${sym}${s}`;
}

/**
 * Short money: $14.3k, $1.2m.
 * @param {number} n
 * @param {string} [sym]
 */
export function moneyShort(n, sym = '$') {
  if (Math.abs(n) >= 1e6) return `${sym}${(n / 1e6).toFixed(1).replace(/\.0$/, '')}m`;
  if (Math.abs(n) >= 1e4) return `${sym}${Math.round(n / 1e3)}k`;
  if (Math.abs(n) >= 1e3) return `${sym}${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return money(n, sym);
}

/** @param {number} n */
const r2 = (n) => Math.round(n * 100) / 100;

/**
 * Does an invite description carry an agenda (not just a video link and dial-in boilerplate)?
 * @param {string} desc
 */
export function hasAgenda(desc) {
  const text = String(desc ?? '')
    .replace(/\bhttps?:\/\/\S+/gi, ' ')
    .split(/\n/)
    .filter((l) => !/(?:join|zoom|meet\.google|teams|webex|dial|passcode|meeting id|pin:|invitation|calendar|─|-{3,}|^\s*$)/i.test(l))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length >= 12;
}

/**
 * Analyse a calendar.
 * @param {string} icsText
 * @param {AnalyzeOptions} [opts]
 */
export function analyze(icsText, opts = {}) {
  const cfg = resolveConfig(opts.config);
  const cal = parseIcs(icsText);
  const warnings = [...cal.warnings];
  const unknownZones = new Set();
  const firstTzid = cal.events.find((e) => e.start?.tzid && resolveZone(e.start.tzid))?.start?.tzid;
  const requested = opts.tz ? resolveZone(opts.tz) : null;
  if (opts.tz && !requested) warnings.push(`Unknown time zone "${opts.tz}"; using the calendar's zone.`);
  const zone = requested ?? resolveZone(cal.tz) ?? resolveZone(firstTzid) ?? 'UTC';
  const meRaw = opts.me ?? /** @type {any} */ (opts.config ?? {}).me;
  const me = meRaw ? String(meRaw).toLowerCase() : null;

  const skipped = { allDay: 0, cancelled: 0, free: 0, solo: 0, declined: 0 };
  const timed = cal.events.filter((e) => {
    if (!e.start) return false;
    if (e.recurrenceId) return true; // overrides are resolved during expansion
    if (e.status === 'CANCELLED') { skipped.cancelled++; return false; }
    if (e.start.kind === 'date') { skipped.allDay++; return false; }
    if (e.transp === 'TRANSPARENT') { skipped.free++; return false; }
    return true;
  });

  // Data span in display-zone days.
  /** @type {number[]} */
  const days = [];
  for (const e of timed) {
    if (!e.start || e.recurrenceId) continue;
    const w = utcToWall(wallToUtc(e.start, e.start.utc ? 'UTC' : resolveZone(e.start.tzid) ?? zone), zone);
    days.push(dayNumber(w.y, w.m, w.d));
  }
  let selectedMonday = opts.week ? mondayOfWeek(opts.week) : null;
  if (opts.week && selectedMonday === null) throw new Error(`--week must look like 2026-W49 (got ${opts.week})`);
  let minDay = days.length ? Math.min(...days) : selectedMonday ?? 0;
  const maxDay = Math.max(days.length ? Math.max(...days) : minDay, selectedMonday !== null ? selectedMonday + 6 : -Infinity);
  if (selectedMonday !== null) minDay = Math.min(minDay, selectedMonday);
  if (maxDay - minDay > MAX_SPAN_DAYS) {
    minDay = maxDay - MAX_SPAN_DAYS;
    warnings.push(`The calendar spans more than a year; only the last ${MAX_SPAN_DAYS} days were analysed.`);
  }
  const firstMonday = minDay - weekday(minDay);
  const lastMonday = maxDay - weekday(maxDay);
  const toWall = (/** @type {number} */ d) => {
    const c = fromDayNumber(d);
    return wallToUtc({ ...c, h: 0, mi: 0, s: 0 }, zone);
  };
  const occ = occurrences(timed, { fromMs: toWall(firstMonday), toMs: toWall(lastMonday + 7), zone, unknownZones });
  if (unknownZones.size) warnings.push(`Unknown TZID ${[...unknownZones].slice(0, 3).join(', ')}; those times were read as ${zone}.`);

  // Internal domains: configured, else the most common organizer domain.
  let internal = new Set(cfg.domains);
  if (!internal.size) {
    /** @type {Map<string, number>} */
    const counts = new Map();
    for (const e of timed) {
      const d = e.organizer?.email.split('@')[1];
      if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (top) internal = new Set([top[0]]);
  }

  /** @type {Meeting[]} */
  const all = [];
  const slugCount = new Map();
  for (const o of occ) {
    const ev = o.event;
    /** @type {Map<string, import('./ics.js').IcsPerson>} */
    const people = new Map();
    let rooms = 0;
    for (const p of [...(ev.organizer ? [ev.organizer] : []), ...ev.attendees]) {
      if (p.cutype === 'ROOM' || p.cutype === 'RESOURCE') { rooms++; continue; }
      const key = p.email || p.name.toLowerCase();
      const prev = people.get(key);
      if (!prev) people.set(key, p);
      else if (!p.organizer) people.set(key, { ...p, organizer: prev.organizer || p.organizer, name: prev.name || p.name });
    }
    if (me && people.get(me)?.partstat === 'DECLINED') { skipped.declined++; continue; }
    const present = [...people.values()].filter((p) => p.partstat !== 'DECLINED');
    if (present.length < 2) { skipped.solo++; continue; }
    const sw = utcToWall(o.startMs, zone);
    const day = dayNumber(sw.y, sw.m, sw.d);
    const minutes = Math.round((o.endMs - o.startMs) / 60_000);
    const startMin = minuteOfDay(sw);
    const endMin = Math.min(1440, startMin + minutes);
    /** @type {Attendee[]} */
    const attendees = present.map((p) => {
      const r = resolveRole(p, cfg, internal);
      const rate = cfg.rates[r.role] ?? cfg.rates[cfg.defaultRole] ?? 100;
      return { name: p.name, email: p.email, role: r.role, roleLabel: roleLabel(r.role), rate, external: r.external, optional: p.role === 'OPT-PARTICIPANT', organizer: p.organizer };
    }).sort((a, b) => Number(b.organizer) - Number(a.organizer) || b.rate - a.rate || a.name.localeCompare(b.name));
    const hours = minutes / 60;
    const title = ev.summary || 'Untitled meeting';
    const slug = `${isoDate(day)}-${clock(startMin).replace(':', '')}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'meeting'}`;
    const n = (slugCount.get(slug) ?? 0) + 1;
    slugCount.set(slug, n);
    all.push({
      id: n > 1 ? `${slug}-${n}` : slug,
      uid: ev.uid,
      seriesKey: o.seriesKey,
      title,
      date: isoDate(day),
      dow: DOW[weekday(day)],
      dayLabel: dayLabel(day),
      start: clock(startMin),
      end: clock(endMin),
      startMin,
      endMin,
      minutes,
      recurring: o.recurring,
      attendees,
      headcount: attendees.length,
      rooms,
      attendeeHours: r2(attendees.length * hours),
      cost: r2(attendees.reduce((a, p) => a + p.rate * hours, 0)),
      decisions: [],
      actions: [],
      notesSource: null,
      hasAgenda: hasAgenda(ev.description),
      outcome: 'unknown',
      week: isoWeek(day).key,
      _desc: o.recurring ? '' : ev.description,
    });
  }

  // Selected week: requested, else the week with the most attendee-hours (latest on ties).
  /** @type {Map<string, Meeting[]>} */
  const byWeek = new Map();
  for (const m of all) {
    const list = byWeek.get(m.week) ?? [];
    list.push(m);
    byWeek.set(m.week, list);
  }
  if (selectedMonday === null) {
    let best = null;
    let bestAh = -1;
    for (const [k, list] of byWeek) {
      const ah = list.reduce((a, m) => a + m.attendeeHours, 0);
      if (ah > bestAh || (ah === bestAh && best !== null && k > best)) { best = k; bestAh = ah; }
    }
    selectedMonday = best ? /** @type {number} */ (mondayOfWeek(best)) : minDay - weekday(minDay);
  }
  const weekKey = isoWeek(selectedMonday).key;

  // Notes: invite descriptions (one-off meetings) and the notes file.
  const sections = opts.notes ? splitNotes(opts.notes) : [];
  const notesName = opts.notesName ?? 'notes';
  for (const m of all) {
    const desc = /** @type {any} */ (m)._desc;
    if (desc && desc.trim()) {
      const found = extract(desc.split(/\n/).map((text, i) => ({ text, line: i + 1 })));
      if (found.decisions.length || found.actions.length) {
        m.decisions.push(...found.decisions);
        m.actions.push(...found.actions);
        m.notesSource = 'invite';
      }
    }
  }
  let unmatched = 0;
  for (const s of sections) {
    let candidates = all.filter((m) => (s.title ? titleMatches(s.title, m.title) : true) && (!s.date || m.date === s.date));
    if (!s.title) candidates = candidates.length === 1 ? candidates : [];
    if (!s.date && candidates.length > 1) {
      const inWeek = candidates.filter((m) => m.week === weekKey && !m.notesSource);
      const pool = inWeek.length ? inWeek : candidates.filter((m) => !m.notesSource);
      candidates = pool.length ? [pool[pool.length - 1]] : [candidates[candidates.length - 1]];
    }
    const target = candidates[0];
    if (!target) { unmatched++; continue; }
    const found = extract(s.lines);
    target.decisions.push(...found.decisions);
    target.actions.push(...found.actions);
    target.notesSource = `${notesName}:${s.line}`;
  }
  if (unmatched) warnings.push(`${unmatched} notes section${unmatched === 1 ? '' : 's'} did not match a meeting.`);
  for (const m of all) {
    delete (/** @type {any} */ (m)._desc);
    m.outcome = m.decisions.length ? 'decided' : m.actions.length ? 'actions' : m.notesSource ? 'none' : 'unknown';
  }

  // Redaction.
  if (opts.redact) {
    const names = [...new Set(all.flatMap((m) => m.attendees.map((a) => a.name))), ...(opts.redactNames ?? [])];
    const red = makeRedactor(names);
    /** @type {Map<string, string>} */
    const alias = new Map();
    /** @type {Map<string, number>} */
    const perRole = new Map();
    /** @type {Set<string>} */
    const ids = new Set();
    for (const m of all) {
      for (const a of m.attendees) {
        const key = a.email || a.name;
        if (!alias.has(key)) {
          const k = (perRole.get(a.roleLabel) ?? 0) + 1;
          perRole.set(a.roleLabel, k);
          alias.set(key, `${a.roleLabel} ${k}`);
        }
        a.name = /** @type {string} */ (alias.get(key));
        a.email = '';
      }
      m.title = red(m.title);
      const base = `${m.id.slice(0, 16)}${m.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'meeting'}`;
      let id = base;
      for (let k = 2; ids.has(id); k++) id = `${base}-${k}`;
      ids.add(id);
      m.id = id;
      m.uid = red(m.uid);
      m.seriesKey = red(m.seriesKey);
      for (const d of m.decisions) d.text = red(d.text);
      for (const a of m.actions) {
        a.text = red(a.text);
        if (a.owner) a.owner = '[name]';
      }
    }
  }

  const meetings = all.filter((m) => m.week === weekKey);
  const sym = cfg.currency;
  const fmt = (/** @type {number} */ n) => money(n, sym);

  // Daily punch rows.
  /** @type {Day[]} */
  const dayRows = [];
  for (let i = 0; i < 7; i++) {
    const dn = selectedMonday + i;
    const list = meetings.filter((m) => m.date === isoDate(dn));
    if (i >= 5 && !list.length) continue;
    const blocks = list.map((m) => ({ startMin: m.startMin, endMin: Math.max(m.endMin, m.startMin + 1), id: m.id, outcome: m.outcome }));
    // Merged busy intervals.
    const merged = [];
    for (const b of [...blocks].sort((a, b2) => a.startMin - b2.startMin)) {
      const last = merged[merged.length - 1];
      if (last && b.startMin <= last[1]) last[1] = Math.max(last[1], b.endMin);
      else merged.push([b.startMin, b.endMin]);
    }
    const calendarMinutes = merged.reduce((a, [s, e]) => a + (e - s), 0);
    let longestFocus = 0;
    let cursor = cfg.dayStart;
    for (const [s, e] of merged) {
      if (s > cursor) longestFocus = Math.max(longestFocus, Math.min(s, cfg.dayEnd) - cursor);
      cursor = Math.max(cursor, e);
    }
    if (cfg.dayEnd > cursor) longestFocus = Math.max(longestFocus, cfg.dayEnd - cursor);
    let run = 0;
    let longestRun = 0;
    let prevEnd = -Infinity;
    for (const b of [...blocks].sort((a, b2) => a.startMin - b2.startMin)) {
      run = b.startMin - prevEnd < 5 ? run + 1 : 1;
      longestRun = Math.max(longestRun, run);
      prevEnd = Math.max(prevEnd, b.endMin);
    }
    dayRows.push({
      date: isoDate(dn),
      dow: DOW[weekday(dn)],
      label: dayLabel(dn),
      meetings: list.length,
      minutes: list.reduce((a, m) => a + m.minutes, 0),
      calendarMinutes,
      attendeeHours: r2(list.reduce((a, m) => a + m.attendeeHours, 0)),
      cost: r2(list.reduce((a, m) => a + m.cost, 0)),
      decisions: list.reduce((a, m) => a + m.decisions.length, 0),
      actions: list.reduce((a, m) => a + m.actions.length, 0),
      first: list.length ? clock(Math.min(...list.map((m) => m.startMin))) : null,
      last: list.length ? clock(Math.max(...list.map((m) => m.endMin))) : null,
      blocks,
      longestFocus: Math.max(0, longestFocus),
      longestRun,
    });
  }

  const sum = (/** @type {(m: Meeting) => number} */ f, list = meetings) => list.reduce((a, m) => a + f(m), 0);
  const cost = r2(sum((m) => m.cost));
  const attendeeHours = r2(sum((m) => m.attendeeHours));
  const decisions = sum((m) => m.decisions.length);
  const actions = sum((m) => m.actions.length);
  const outcomeCost = r2(sum((m) => (m.outcome === 'decided' || m.outcome === 'actions' ? m.cost : 0)));
  const decidedCost = r2(sum((m) => (m.outcome === 'decided' ? m.cost : 0)));
  const noOutcomeCost = r2(sum((m) => (m.outcome === 'none' ? m.cost : 0)));
  const unknownCost = r2(sum((m) => (m.outcome === 'unknown' ? m.cost : 0)));
  const totals = {
    meetings: meetings.length,
    minutes: sum((m) => m.minutes),
    calendarMinutes: dayRows.reduce((a, d) => a + d.calendarMinutes, 0),
    attendeeHours,
    cost,
    decisions,
    actions,
    decisionYield: attendeeHours ? Math.round((decisions / attendeeHours) * 1000) / 1000 : 0,
    costPerDecision: decisions ? r2(cost / decisions) : null,
    outcomeCost,
    decidedCost,
    noOutcomeCost,
    unknownCost,
    outcomeRate: cost ? Math.round((outcomeCost / cost) * 1000) / 1000 : 0,
    noDecisionShare: cost ? Math.round(((cost - decidedCost) / cost) * 1000) / 1000 : 0,
    people: new Set(meetings.flatMap((m) => m.attendees.map((a) => a.email || a.name))).size,
  };
  const busiest = [...dayRows].sort((a, b) => b.attendeeHours - a.attendeeHours || b.minutes - a.minutes || a.date.localeCompare(b.date))[0] ?? null;

  const weeks = [...byWeek.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, list]) => {
    const mon = /** @type {number} */ (mondayOfWeek(key));
    return {
      key,
      label: rangeLabel(mon, mon + 4),
      start: isoDate(mon),
      meetings: list.length,
      minutes: list.reduce((a, m) => a + m.minutes, 0),
      attendeeHours: r2(list.reduce((a, m) => a + m.attendeeHours, 0)),
      cost: r2(list.reduce((a, m) => a + m.cost, 0)),
      decisions: list.reduce((a, m) => a + m.decisions.length, 0),
      actions: list.reduce((a, m) => a + m.actions.length, 0),
      selected: key === weekKey,
    };
  });

  const findings = runRules({ meetings, days: dayRows, config: cfg, money: fmt }, cfg.ignore);
  const lastShown = dayRows.length ? dayRows[dayRows.length - 1] : null;
  const lastDay = lastShown ? dayNumber(...(/** @type {[number, number, number]} */ (lastShown.date.split('-').map(Number)))) : selectedMonday + 4;
  const weekNo = Number(weekKey.split('W')[1]);
  const week = { key: weekKey, number: weekNo, start: isoDate(selectedMonday), end: isoDate(selectedMonday + 6), label: rangeLabel(selectedMonday, Math.max(lastDay, selectedMonday + 4)) };

  const headline = makeHeadline(totals, sym);
  const summary = meetings.length
    ? `${meetings.length} meeting${meetings.length === 1 ? '' : 's'}, ${fmtNum(attendeeHours)} attendee-hours and an estimated ${fmt(cost)} from ${week.label}. ${decisions} decision${decisions === 1 ? '' : 's'} and ${actions} action item${actions === 1 ? '' : 's'} were written down${busiest && busiest.meetings ? `; ${DOW_FULL[busiest.dow]} was the busiest day` : ''}.`
    : `No meetings with two or more people from ${week.label}.`;

  return {
    tool: TOOL,
    version: VERSION,
    file: opts.name ?? 'calendar.ics',
    notesFile: opts.notes ? notesName : null,
    calendar: { name: cal.name ? (opts.redact ? 'Calendar' : cal.name) : null, zone, events: cal.events.length },
    week,
    currency: sym,
    rates: cfg.rates,
    headline,
    summary,
    totals,
    busiestDay: busiest && busiest.meetings ? { date: busiest.date, dow: busiest.dow, label: busiest.label, attendeeHours: busiest.attendeeHours, minutes: busiest.minutes, meetings: busiest.meetings } : null,
    days: dayRows,
    meetings,
    weeks,
    findings,
    skipped,
    redacted: Boolean(opts.redact),
    badge: badge(totals, moneyShort(cost, sym)),
    warnings,
    commentary: /** @type {string|null} */ (null),
  };
}

/** @type {Record<string, string>} */
const DOW_FULL = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

/**
 * @param {number} n
 */
export function fmtNum(n) {
  return n.toFixed(1);
}

/**
 * The finding used as the title of every surface.
 * @param {{meetings: number, cost: number, decisions: number, noDecisionShare: number, costPerDecision: number|null}} t
 * @param {string} sym
 */
export function makeHeadline(t, sym) {
  if (!t.meetings) return 'A week with no meetings';
  if (!t.decisions) return `${money(t.cost, sym)} of meetings and not one decision written down`;
  const pct = Math.round(t.noDecisionShare * 100);
  if (pct >= 40) return `${pct}% of this week's meeting spend ended without a decision`;
  return `Each decision this week cost ${money(/** @type {number} */ (t.costPerDecision), sym)} in meetings`;
}

/**
 * Find a meeting in a report by id, 1-based rank by cost, or title text.
 * @param {ReturnType<typeof analyze>} r
 * @param {string} q
 */
export function findMeeting(r, q) {
  const query = String(q).trim();
  const byCost = [...r.meetings].sort((a, b) => b.cost - a.cost || a.id.localeCompare(b.id));
  if (/^\d+$/.test(query)) return byCost[Number(query) - 1] ?? null;
  return r.meetings.find((m) => m.id === query) ?? byCost.find((m) => m.title.toLowerCase().includes(query.toLowerCase())) ?? null;
}

/**
 * Meetings sorted by cost, most expensive first.
 * @param {ReturnType<typeof analyze>} r
 */
export function byCost(r) {
  return [...r.meetings].sort((a, b) => b.cost - a.cost || a.id.localeCompare(b.id));
}
