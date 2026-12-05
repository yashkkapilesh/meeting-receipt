// Date and time helpers: civil-day arithmetic, ISO weeks and time-zone conversion.
// Browser-safe and deterministic: never reads the clock, only uses Intl for zone rules.

/** @typedef {{y: number, m: number, d: number, h: number, mi: number, s: number}} Wall */

export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DOW_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Common Windows (Outlook / Exchange) zone names mapped to IANA zones. */
export const WINDOWS_ZONES = {
  'GMT Standard Time': 'Europe/London',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles',
  'India Standard Time': 'Asia/Kolkata',
  'Singapore Standard Time': 'Asia/Singapore',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  UTC: 'UTC',
};

/**
 * Days since 1970-01-01 for a civil date.
 * @param {number} y
 * @param {number} m 1-12
 * @param {number} d
 */
export function dayNumber(y, m, d) {
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Civil date for a day number.
 * @param {number} n
 * @returns {{y: number, m: number, d: number}}
 */
export function fromDayNumber(n) {
  const dt = new Date(n * 86_400_000);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/**
 * Weekday index, Monday = 0.
 * @param {number} n day number
 */
export function weekday(n) {
  return (((n + 3) % 7) + 7) % 7; // 1970-01-01 was a Thursday
}

/**
 * ISO 8601 week of a day number.
 * @param {number} n
 * @returns {{year: number, week: number, key: string, monday: number}}
 */
export function isoWeek(n) {
  const monday = n - weekday(n);
  const thursday = monday + 3;
  const year = fromDayNumber(thursday).y;
  const jan4 = dayNumber(year, 1, 4);
  const week1 = jan4 - weekday(jan4);
  const week = Math.floor((monday - week1) / 7) + 1;
  return { year, week, key: `${year}-W${String(week).padStart(2, '0')}`, monday };
}

/**
 * Monday (day number) of an ISO week key like 2026-W49.
 * @param {string} key
 * @returns {number|null}
 */
export function mondayOfWeek(key) {
  const m = /^(\d{4})-?W(\d{1,2})$/i.exec(String(key).trim());
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (week < 1 || week > 53) return null;
  const jan4 = dayNumber(year, 1, 4);
  const monday = jan4 - weekday(jan4) + (week - 1) * 7;
  return isoWeek(monday).key === `${year}-W${String(week).padStart(2, '0')}` ? monday : null;
}

/** @param {number} n */
const pad = (n) => String(n).padStart(2, '0');

/**
 * ISO date string for a day number.
 * @param {number} n
 */
export function isoDate(n) {
  const { y, m, d } = fromDayNumber(n);
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * "Mon 30 Nov" style label.
 * @param {number} n
 */
export function dayLabel(n) {
  const { m, d } = fromDayNumber(n);
  return `${DOW[weekday(n)]} ${d} ${MONTHS[m - 1]}`;
}

/**
 * "30 Nov to 4 Dec 2026".
 * @param {number} a first day
 * @param {number} b last day (inclusive)
 */
export function rangeLabel(a, b) {
  const A = fromDayNumber(a);
  const B = fromDayNumber(b);
  if (a === b) return `${A.d} ${MONTHS[A.m - 1]} ${A.y}`;
  const left = A.y === B.y ? `${A.d} ${MONTHS[A.m - 1]}` : `${A.d} ${MONTHS[A.m - 1]} ${A.y}`;
  return `${left} to ${B.d} ${MONTHS[B.m - 1]} ${B.y}`;
}

/**
 * "09:30" from minutes after midnight.
 * @param {number} min
 */
export function clock(min) {
  const v = Math.max(0, Math.round(min));
  return `${pad(Math.floor(v / 60) % 24)}:${pad(v % 60)}`;
}

/** @type {Map<string, Intl.DateTimeFormat>} */
const formatters = new Map();

/**
 * Resolve a zone name to an IANA zone Intl understands, or null.
 * @param {string|undefined|null} tz
 * @returns {string|null}
 */
export function resolveZone(tz) {
  if (!tz) return null;
  const name = String(tz).trim().replace(/^"|"$/g, '');
  const mapped = /** @type {Record<string, string>} */ (WINDOWS_ZONES)[name] ?? name;
  if (mapped === 'UTC' || mapped === 'Etc/UTC' || mapped === 'GMT') return 'UTC';
  try {
    formatter(mapped);
    return mapped;
  } catch {
    return null;
  }
}

/** @param {string} tz */
function formatter(tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    formatters.set(tz, f);
  }
  return f;
}

/**
 * Wall-clock time in a zone for a UTC instant.
 * @param {number} ms
 * @param {string} tz IANA zone or UTC
 * @returns {Wall}
 */
export function utcToWall(ms, tz) {
  if (tz === 'UTC') {
    const d = new Date(ms);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
  }
  /** @type {Record<string, number>} */
  const p = {};
  for (const part of formatter(tz).formatToParts(new Date(ms))) if (part.type !== 'literal') p[part.type] = Number(part.value);
  return { y: p.year, m: p.month, d: p.day, h: p.hour % 24, mi: p.minute, s: p.second };
}

/**
 * @param {Wall} w
 */
function wallMs(w) {
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
}

/**
 * UTC instant for a wall-clock time in a zone (DST gaps resolve forward, overlaps to the first).
 * @param {Wall} w
 * @param {string} tz
 */
export function wallToUtc(w, tz) {
  const guess = wallMs(w);
  if (tz === 'UTC') return guess;
  const off1 = wallMs(utcToWall(guess, tz)) - guess;
  let t = guess - off1;
  const off2 = wallMs(utcToWall(t, tz)) - t;
  if (off2 !== off1) t = guess - off2;
  return t;
}

/**
 * Minutes after midnight of a wall time.
 * @param {Wall} w
 */
export function minuteOfDay(w) {
  return w.h * 60 + w.mi;
}
