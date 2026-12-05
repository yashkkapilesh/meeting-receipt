// iCalendar (RFC 5545) parser for the parts a meeting audit needs: VEVENTs with times,
// attendees, recurrence and descriptions. Browser-safe, linear time, size-capped.

/** Parse at most this many characters of a calendar (about 20 MB of text). */
export const MAX_ICS_CHARS = 20_000_000;
/** Ignore events beyond this count. */
export const MAX_EVENTS = 20_000;

/**
 * @typedef {{value: string, params: Record<string, string>}} Prop
 * @typedef {{
 *   kind: 'date'|'datetime', y: number, m: number, d: number, h: number, mi: number, s: number,
 *   utc: boolean, tzid: string|null
 * }} IcsTime
 * @typedef {{email: string, name: string, role: string, partstat: string, cutype: string, organizer: boolean}} IcsPerson
 * @typedef {{
 *   uid: string, summary: string, description: string, location: string, status: string, transp: string,
 *   start: IcsTime|null, end: IcsTime|null, durationMin: number|null,
 *   rrule: Record<string, string>|null, exdates: IcsTime[], recurrenceId: IcsTime|null,
 *   organizer: IcsPerson|null, attendees: IcsPerson[], line: number
 * }} IcsEvent
 * @typedef {{name: string, tz: string|null, events: IcsEvent[], warnings: string[]}} Calendar
 */

/**
 * Unfold content lines (RFC 5545 3.1) and remember the source line of each.
 * @param {string} text
 * @returns {{text: string, line: number}[]}
 */
export function unfold(text) {
  const raw = String(text ?? '').slice(0, MAX_ICS_CHARS).replace(/^﻿/, '').split(/\r\n|\n|\r/);
  /** @type {{text: string, line: number}[]} */
  const out = [];
  raw.forEach((l, i) => {
    if ((l.startsWith(' ') || l.startsWith('\t')) && out.length) out[out.length - 1].text += l.slice(1);
    else if (l.length) out.push({ text: l, line: i + 1 });
  });
  return out;
}

/**
 * Split a content line into name, params and value, respecting quoted parameter values.
 * @param {string} line
 * @returns {{name: string, params: Record<string, string>, value: string}|null}
 */
export function parseLine(line) {
  let i = 0;
  let inQuote = false;
  let colon = -1;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ':' && !inQuote) {
      colon = i;
      break;
    }
  }
  if (colon < 1) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  /** @type {string[]} */
  const parts = [];
  let cur = '';
  inQuote = false;
  for (const c of head) {
    if (c === '"') inQuote = !inQuote;
    if (c === ';' && !inQuote) {
      parts.push(cur);
      cur = '';
    } else cur += c;
  }
  parts.push(cur);
  const name = parts[0].toUpperCase();
  /** @type {Record<string, string>} */
  const params = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name, params, value };
}

/**
 * Unescape a TEXT value.
 * @param {string} v
 */
export function unescapeText(v) {
  return String(v).replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
}

/**
 * Parse a DATE or DATE-TIME value.
 * @param {string} value
 * @param {Record<string, string>} params
 * @returns {IcsTime|null}
 */
export function parseTime(value, params = {}) {
  const v = String(value).trim();
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  const isDate = !m[4] || params.VALUE === 'DATE';
  const t = {
    kind: /** @type {'date'|'datetime'} */ (isDate ? 'date' : 'datetime'),
    y: Number(m[1]), m: Number(m[2]), d: Number(m[3]),
    h: isDate ? 0 : Number(m[4]), mi: isDate ? 0 : Number(m[5]), s: isDate ? 0 : Number(m[6] ?? 0),
    utc: Boolean(m[7]), tzid: !m[7] && params.TZID ? params.TZID : null,
  };
  if (t.m < 1 || t.m > 12 || t.d < 1 || t.d > 31 || t.h > 23 || t.mi > 59) return null;
  return t;
}

/**
 * Parse an ISO 8601 duration (P1DT2H30M) into minutes.
 * @param {string} v
 * @returns {number|null}
 */
export function parseDuration(v) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim());
  if (!m || v.trim() === 'P' || v.trim().endsWith('T')) return null;
  const min = Number(m[2] ?? 0) * 10080 + Number(m[3] ?? 0) * 1440 + Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0) + Number(m[6] ?? 0) / 60;
  return m[1] === '-' ? -min : min;
}

/**
 * Parse an RRULE value into a key/value map.
 * @param {string} v
 */
export function parseRrule(v) {
  /** @type {Record<string, string>} */
  const r = {};
  for (const part of String(v).split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) r[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).toUpperCase();
  }
  return r.FREQ ? r : null;
}

/**
 * Turn ORGANIZER/ATTENDEE into a person.
 * @param {string} value
 * @param {Record<string, string>} params
 * @param {boolean} organizer
 * @returns {IcsPerson}
 */
function person(value, params, organizer) {
  const email = value.replace(/^mailto:/i, '').trim().toLowerCase();
  const name = (params.CN ?? '').trim() || email.split('@')[0] || 'Unknown';
  return {
    email,
    name,
    role: (params.ROLE ?? 'REQ-PARTICIPANT').toUpperCase(),
    partstat: (params.PARTSTAT ?? (organizer ? 'ACCEPTED' : 'NEEDS-ACTION')).toUpperCase(),
    cutype: (params.CUTYPE ?? 'INDIVIDUAL').toUpperCase(),
    organizer,
  };
}

/**
 * Parse an .ics calendar.
 * @param {string} text
 * @returns {Calendar}
 */
export function parseIcs(text) {
  const lines = unfold(text);
  /** @type {IcsEvent[]} */
  const events = [];
  /** @type {string[]} */
  const warnings = [];
  let name = '';
  let tz = null;
  /** @type {IcsEvent|null} */
  let ev = null;
  let depth = 0; // nesting inside the VEVENT (VALARM etc.)
  let sawCalendar = false;
  for (const { text: l, line } of lines) {
    const p = parseLine(l);
    if (!p) continue;
    if (p.name === 'BEGIN') {
      const what = p.value.trim().toUpperCase();
      if (what === 'VCALENDAR') sawCalendar = true;
      if (what === 'VEVENT' && !ev) {
        ev = {
          uid: '', summary: '', description: '', location: '', status: 'CONFIRMED', transp: 'OPAQUE',
          start: null, end: null, durationMin: null, rrule: null, exdates: [], recurrenceId: null,
          organizer: null, attendees: [], line,
        };
        depth = 0;
      } else if (ev) depth++;
      continue;
    }
    if (p.name === 'END') {
      const what = p.value.trim().toUpperCase();
      if (what === 'VEVENT' && ev && depth === 0) {
        if (events.length < MAX_EVENTS) events.push(ev);
        else if (events.length === MAX_EVENTS) warnings.push(`Only the first ${MAX_EVENTS} events were read.`);
        ev = null;
      } else if (ev && depth > 0) depth--;
      continue;
    }
    if (!ev) {
      if (p.name === 'X-WR-CALNAME') name = unescapeText(p.value).trim();
      if (p.name === 'X-WR-TIMEZONE') tz = p.value.trim();
      continue;
    }
    if (depth > 0) continue;
    switch (p.name) {
      case 'UID': ev.uid = p.value.trim(); break;
      case 'SUMMARY': ev.summary = unescapeText(p.value).trim(); break;
      case 'DESCRIPTION': ev.description = unescapeText(p.value); break;
      case 'LOCATION': ev.location = unescapeText(p.value).trim(); break;
      case 'STATUS': ev.status = p.value.trim().toUpperCase(); break;
      case 'TRANSP': ev.transp = p.value.trim().toUpperCase(); break;
      case 'DTSTART': ev.start = parseTime(p.value, p.params); break;
      case 'DTEND': ev.end = parseTime(p.value, p.params); break;
      case 'DURATION': ev.durationMin = parseDuration(p.value); break;
      case 'RRULE': ev.rrule = parseRrule(p.value); break;
      case 'RECURRENCE-ID': ev.recurrenceId = parseTime(p.value, p.params); break;
      case 'EXDATE':
        for (const v of p.value.split(',')) {
          const t = parseTime(v, p.params);
          if (t) ev.exdates.push(t);
        }
        break;
      case 'ORGANIZER': ev.organizer = person(p.value, p.params, true); break;
      case 'ATTENDEE': ev.attendees.push(person(p.value, p.params, false)); break;
      default: break;
    }
  }
  if (!sawCalendar) warnings.push('No BEGIN:VCALENDAR found; is this an .ics file?');
  return { name, tz, events, warnings };
}
