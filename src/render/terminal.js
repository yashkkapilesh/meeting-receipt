// Terminal output. Pure string building; colour is opt-in via the `color` flag.
// Layout: 80 columns, two-space margin, aligned columns, one bold line for the finding.
import { money, fmtNum, byCost } from '../analyze.js';
import { trackRange, outcomeText, yieldPhrase } from './theme.js';
import { meetingHeadline } from './card.js';
import { roleShort } from '../rates.js';

const WIDTH = 80;
const M = '  ';

/**
 * ANSI styles; identity functions when colour is off.
 * @param {boolean} on
 */
export function palette(on) {
  const wrap = (/** @type {string|number} */ open, /** @type {number} */ close) => (/** @type {string} */ s) => (on ? `\u001b[${open}m${s}\u001b[${close}m` : String(s));
  return {
    bold: wrap(1, 22),
    dim: wrap(2, 22),
    red: wrap(31, 39),
    yellow: wrap(33, 39),
    gray: wrap(90, 39),
    /** the time clock's red ink */
    stamp: wrap('38;5;160', 39),
    /** card-stock sky, for the wordmark */
    sky: wrap('38;5;117', 39),
  };
}

/**
 * Remove terminal control sequences from user-derived text.
 * @param {unknown} s
 */
export function clean(s) {
  // eslint-disable-next-line no-control-regex
  return String(s ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, '');
}

/** @param {string} s */
const len = (s) => [...s].length;

/**
 * Cut to n characters with an ellipsis.
 * @param {string} s
 * @param {number} n
 */
export function cut(s, n) {
  const chars = [...clean(s)];
  return chars.length > n ? `${chars.slice(0, Math.max(0, n - 1)).join('').trimEnd()}…` : chars.join('');
}

/** @param {string} s @param {number} n */
const padR = (s, n) => s + ' '.repeat(Math.max(0, n - len(s)));
/** @param {string} s @param {number} n */
const padL = (s, n) => ' '.repeat(Math.max(0, n - len(s))) + s;

/**
 * Word-wrap plain text.
 * @param {string} text
 * @param {number} width
 */
export function wrapText(text, width) {
  const words = clean(text).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  /** @type {string[]} */
  const lines = [];
  let cur = '';
  for (const raw of words) {
    const w = len(raw) > width ? cut(raw, width) : raw;
    if (!cur) cur = w;
    else if (len(cur) + 1 + len(w) <= width) cur += ` ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/**
 * The punch track for one day as characters: two cells per hour.
 * "█" = a meeting that recorded a decision, "▒" = any other meeting, "·" = free.
 * @param {{startMin: number, endMin: number, outcome: string}[]} blocks
 * @param {{from: number, to: number}} range
 */
export function trackCells(blocks, range) {
  const cells = ((range.to - range.from) / 60) * 2;
  const out = Array(cells).fill('·');
  for (const b of blocks) {
    const a = Math.max(0, Math.floor((b.startMin - range.from) / 30));
    const z = Math.min(cells, Math.max(a + 1, Math.ceil((b.endMin - range.from) / 30)));
    for (let i = a; i < z; i++) if (out[i] !== '█') out[i] = b.outcome === 'decided' ? '█' : '▒';
  }
  return out.join('');
}

/**
 * Outcome in at most 12 characters, for the terminal table.
 * @param {{outcome: string, decisions: unknown[]}} m
 */
function shortOutcome(m) {
  if (m.outcome === 'decided') return `${m.decisions.length} decision${m.decisions.length === 1 ? '' : 's'}`;
  if (m.outcome === 'actions') return 'Actions only';
  return m.outcome === 'none' ? 'No decision' : 'No notes';
}

/**
 * Render a report for the terminal.
 * @param {import('../index.js').Report} r
 * @param {{color?: boolean, maxMeetings?: number}} [opts]
 * @returns {string}
 */
export function renderTerminal(r, opts = {}) {
  const c = palette(Boolean(opts.color));
  const sym = r.currency;
  const t = r.totals;
  const out = [''];
  const title = `${r.calendar.name ? `${clean(r.calendar.name)}, ` : ''}week ${r.week.number}, ${r.week.label}`;
  out.push(`${M}${c.bold('meeting-receipt')}  ${cut(title, WIDTH - 21)}`);
  out.push(`${M}${' '.repeat(17)}${c.gray(cut([r.file, r.notesFile].filter(Boolean).join(' + '), WIDTH - 21))}`);
  out.push('');
  const cost = money(t.cost, sym);
  const head = wrapText(r.headline, WIDTH - 4 - len(cost) - 2);
  out.push(`${M}${c.bold(c.stamp(cost))}  ${c.bold(head[0])}`);
  for (const l of head.slice(1)) out.push(`${M}${' '.repeat(len(cost) + 2)}${c.bold(l)}`);
  for (const l of wrapText(r.summary, WIDTH - 4)) out.push(`${M}${c.gray(l)}`);
  out.push('');

  // Time card.
  const range = trackRange(r.days.flatMap((d) => d.blocks));
  const cells = ((range.to - range.from) / 60) * 2;
  const scale = Array(cells + 2).fill(' ');
  for (let m = range.from; m <= range.to; m += 120) {
    const label = String(m / 60);
    const at = ((m - range.from) / 60) * 2;
    for (let i = 0; i < label.length && at + i < scale.length; i++) scale[at + i] = label[i];
  }
  const trackW = Math.max(cells, 10);
  out.push(c.gray(`${M}${padR('Day', 7)} ${padR('In', 5)}  ${padR(scale.join('').trimEnd(), trackW)}  ${padR('Out', 5)}  ${padL('Mtgs', 4)}  ${padL('Att-hrs', 7)}  ${padL('Cost', 9)}`));
  for (const d of r.days) {
    const track = trackCells(d.blocks, range);
    const styled = [...track].map((ch) => (ch === '·' ? c.gray(ch) : c.stamp(ch))).join('');
    out.push(`${M}${padR(`${d.dow} ${Number(d.date.slice(8))}`, 7)} ${c.stamp(d.first ?? '--:--')}  ${styled}${' '.repeat(Math.max(0, trackW - cells))}  ${c.stamp(d.last ?? '--:--')}  ${padL(String(d.meetings), 4)}  ${padL(fmtNum(d.attendeeHours), 7)}  ${padL(money(d.cost, sym), 9)}`);
  }
  const lead = len(`${M}${padR('', 7)} ${padR('', 5)}  ${padR('', trackW)}  ${padR('', 5)}  `);
  out.push(`${M}${c.bold(padR('Total', lead - 2))}${c.bold(padL(String(t.meetings), 4))}  ${c.bold(padL(fmtNum(t.attendeeHours), 7))}  ${c.bold(padL(cost, 9))}`);
  out.push(c.gray(`${M}${' '.repeat(16)}█ decision recorded   ▒ no decision or no notes`));
  out.push('');
  out.push(`${M}${padR('Decision yield', 16)}${yieldPhrase(t)}${t.decisionYield ? c.gray(` (${t.decisionYield.toFixed(3)} per attendee-hour)`) : ''}`);
  out.push(`${M}${padR('Per decision', 16)}${t.costPerDecision === null ? 'no decisions recorded' : money(t.costPerDecision, sym)}`);
  if (r.busiestDay) out.push(`${M}${padR('Busiest day', 16)}${r.busiestDay.label}, ${fmtNum(r.busiestDay.attendeeHours)} attendee-hours in ${r.busiestDay.meetings} meeting${r.busiestDay.meetings === 1 ? '' : 's'}`);
  out.push('');

  // Costliest meetings.
  const top = byCost(r).slice(0, opts.maxMeetings ?? 5);
  if (top.length) {
    out.push(`${M}${c.bold(padR('Costliest meetings', 41))}${padL('People', 6)}  ${padL('Cost', 8)}  Outcome`);
    top.forEach((m, i) => {
      const when = `${m.dow} ${m.start}`;
      const name = cut(m.title, 26);
      out.push(`${M}${padL(String(i + 1), 2)}  ${padR(name, 26)}  ${padR(when, 9)}${padL(String(m.headcount), 6)}  ${padL(money(m.cost, sym), 8)}  ${m.outcome === 'decided' ? shortOutcome(m) : c.stamp(shortOutcome(m))}`);
    });
    if (r.meetings.length > top.length) out.push(c.gray(`${M}    ${r.meetings.length - top.length} more in the HTML report (--format html -o report.html)`));
    out.push('');
  }

  // Findings grouped by rule.
  /** @type {Map<string, import('../rules/index.js').Finding[]>} */
  const groups = new Map();
  for (const f of r.findings) {
    const list = groups.get(f.ruleId) ?? [];
    list.push(f);
    groups.set(f.ruleId, list);
  }
  if (groups.size) {
    out.push(`${M}${c.bold('What to change')}`);
    for (const list of [...groups.values()].slice(0, 5)) {
      const f = list[0];
      const amount = list.reduce((a, x) => a + x.cost, 0);
      const right = amount ? money(amount, sym) : '';
      const sev = f.severity === 'warning' ? c.red('warning') : c.yellow('notice ');
      const label = `${f.title}${list.length > 1 ? ` (${list.length})` : ''}`;
      out.push(`${M}${sev}  ${padR(cut(label, WIDTH - 4 - 9 - len(right) - 2), WIDTH - 4 - 9 - len(right))}${right}`);
      for (const l of wrapText(f.message, WIDTH - 4 - 9)) out.push(`${M}${' '.repeat(9)}${l}`);
      for (const l of wrapText(`Fix: ${f.fix}`, WIDTH - 4 - 9)) out.push(`${M}${' '.repeat(9)}${c.gray(l)}`);
    }
    if (groups.size > 5) out.push(c.gray(`${M}${' '.repeat(9)}${groups.size - 5} more rules fired; see the HTML or Markdown report.`));
    out.push('');
  }
  if (r.warnings.length) {
    for (const w of r.warnings) for (const l of wrapText(`Note: ${w}`, WIDTH - 4)) out.push(`${M}${c.gray(l)}`);
    out.push('');
  }
  if (r.commentary) {
    out.push(`${M}${c.bold('LLM commentary')} ${c.gray('(optional; does not change any number)')}`);
    for (const l of wrapText(r.commentary, WIDTH - 4)) out.push(`${M}${l}`);
    out.push('');
  }
  out.push(c.gray(`${M}Share it   --card week.svg   --format html -o report.html   --badge`));
  return out.join('\n');
}

/**
 * Render one meeting's receipt for the terminal.
 * @param {import('../index.js').Report} r
 * @param {import('../analyze.js').Meeting} m
 * @param {{color?: boolean}} [opts]
 */
export function renderMeetingTerminal(r, m, opts = {}) {
  const c = palette(Boolean(opts.color));
  const sym = r.currency;
  const out = [''];
  out.push(`${M}${c.bold('meeting-receipt')}  ${cut(`${m.dayLabel} ${m.date.slice(0, 4)}, ${m.start} to ${m.end}${m.recurring ? ', recurring' : ''}`, WIDTH - 21)}`);
  out.push('');
  for (const l of wrapText(meetingHeadline(m, sym), WIDTH - 4)) out.push(`${M}${c.bold(l)}`);
  out.push('');
  out.push(c.gray(`${M}${padR('Attendee', 24)}  ${padR('Role', 13)}  ${padL('Rate', 7)}  ${padR('In', 5)}  ${padR('Out', 5)}  ${padL('Cost', 9)}`));
  for (const a of m.attendees) {
    out.push(`${M}${padR(cut(a.name, 24), 24)}  ${padR(cut(roleShort(a.role), 13), 13)}  ${padL(a.external ? '-' : `${money(a.rate, sym)}/h`, 7)}  ${c.stamp(m.start)}  ${c.stamp(m.end)}  ${padL(money((a.rate * m.minutes) / 60, sym), 9)}`);
  }
  out.push(`${M}${c.bold(padR('Total', 66))}${c.bold(padL(money(m.cost, sym), 9))}`);
  out.push('');
  out.push(`${M}${padR('Attendee-hours', 16)}${fmtNum(m.attendeeHours)}`);
  out.push(`${M}${padR('Outcome', 16)}${m.outcome === 'decided' ? outcomeText(m) : c.stamp(outcomeText(m))}`);
  for (const d of m.decisions) for (const [i, l] of wrapText(d.text, WIDTH - 22).entries()) out.push(`${M}${padR(i ? '' : 'Decision', 16)}${i ? '  ' : '- '}${l}`);
  for (const a of m.actions) for (const [i, l] of wrapText(`${a.text}${a.owner ? '' : ' (no owner)'}`, WIDTH - 22).entries()) out.push(`${M}${padR(i ? '' : 'Action', 16)}${i ? '  ' : '- '}${l}`);
  out.push('');
  return out.join('\n');
}
