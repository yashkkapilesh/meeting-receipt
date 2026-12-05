// Shareable 1200x630 SVG cards drawn as punch-clock time cards: the weekly card (one row per day,
// meetings punched on an hour track) and the meeting card (one row per attendee).
// Self-contained: embedded font, no external resources, no scripts. All text escaped and fitted.
import { esc } from './escape.js';
import { money, fmtNum } from '../analyze.js';
import { roleShort } from '../rates.js';
import {
  INK, SKY, SKY_INK2, SKY_HOLE, STAMP, SANS, MONO, TOOL, REPO, FAMILY,
  textWidth, ellipsize, fitText, balance, fontFaceCss, trackRange, trackHours, outcomeText,
} from './theme.js';

const W = 1200;
const H = 630;
const X0 = 96; // content left, after the perforated strip
const X1 = W - 64;
const RULE_INK = 'rgba(17,17,17,0.22)';

/**
 * @typedef {import('../index.js').Report} Report
 * @typedef {import('../analyze.js').Meeting} Meeting
 */

/**
 * Footer lockup, identical across the family.
 * @param {number} x
 * @param {number} y baseline
 */
function lockup(x, y) {
  const gap = 18;
  const a = textWidth(TOOL, 20, 700);
  const b = textWidth(FAMILY, 20, 400);
  return `<text x="${x}" y="${y}" font-size="20" fill="${SKY_INK2}"><tspan font-weight="700" fill="${INK}">${TOOL}</tspan><tspan x="${(x + a + gap).toFixed(1)}">${FAMILY}</tspan><tspan x="${(x + a + b + gap * 2).toFixed(1)}">${REPO}</tspan></text>`;
}

/**
 * The card stock: full-bleed sky field, a column of punched holes and a perforation line.
 * @param {string} label accessible label
 * @param {string} title
 */
function stock(label, title) {
  const holes = [];
  for (let y = 44; y <= H - 30; y += 36) holes.push(`<circle cx="30" cy="${y}" r="7" fill="${SKY_HOLE}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
<title>${esc(title)}</title>
<style>${fontFaceCss({ mono: true })}text{font-family:${SANS.replace(/"/g, "'")}}.mr-mono{font-family:${MONO.replace(/"/g, "'")}}</style>
<rect width="${W}" height="${H}" fill="${SKY}"/>
${holes.join('')}
<line x1="58" y1="0" x2="58" y2="${H}" stroke="${SKY_INK2}" stroke-opacity="0.45" stroke-width="1.5" stroke-dasharray="2 7"/>`;
}

/**
 * Header row: wordmark left, card label right (ellipsized to the space left).
 * @param {string} right
 */
function header(right) {
  const markW = textWidth(TOOL, 24, 900);
  const r = ellipsize(right, X1 - X0 - markW - 40, 20, 700);
  return `<text x="${X0}" y="88" font-size="24" font-weight="900" letter-spacing="-0.02em" fill="${INK}">${TOOL}</text>
<text x="${X1}" y="87" text-anchor="end" font-size="20" font-weight="700" fill="${INK}">${esc(r)}</text>`;
}

/**
 * Headline: the finding, two lines, 58 down to 40px.
 * @param {string} text
 * @returns {{svg: string, bottom: number}}
 */
function headline(text) {
  const fit = balance(text, fitText(text, { maxWidth: X1 - X0, maxSize: 58, minSize: 40, maxLines: 2, weight: 800 }), X1 - X0);
  const lh = Math.round(fit.size * 1.06);
  const top = 124;
  const svg = fit.lines
    .map((l, i) => `<text x="${X0 - 2}" y="${(top + fit.size * 0.78 + i * lh).toFixed(1)}" font-size="${fit.size}" font-weight="800" letter-spacing="-0.015em" fill="${INK}">${esc(l)}</text>`)
    .join('\n');
  return { svg, bottom: top + fit.size * 0.78 + (fit.lines.length - 1) * lh };
}

/**
 * Legend swatches for filled (decision) and outlined (no decision) punches.
 * @param {number} y baseline
 */
function legend(y) {
  const a = 'Decision recorded';
  const b = 'No decision, or no notes';
  const x2 = X0 + 22 + textWidth(a, 18, 400) + 32;
  return `<rect x="${X0}" y="${y - 13}" width="14" height="14" fill="${STAMP}"/>
<text x="${X0 + 22}" y="${y}" font-size="18" fill="${SKY_INK2}">${a}</text>
<rect x="${x2 + 1}" y="${y - 12}" width="12" height="12" fill="none" stroke="${STAMP}" stroke-width="2"/>
<text x="${x2 + 22}" y="${y}" font-size="18" fill="${SKY_INK2}">${b}</text>`;
}

/**
 * Totals box with the hero number and up to three label/value rows.
 * @param {{x: number, y: number, w: number, h: number, label: string, hero: string, rows: [string, string][]}} o
 */
function totalsBox(o) {
  const pad = 20;
  const inner = o.w - pad * 2;
  const heroSize = Math.min(84, Math.floor(inner / (textWidth(o.hero, 1, 900) || 1)));
  const heroBase = o.y + 44 + heroSize * 0.78;
  const ruleY = heroBase + 20;
  const rowH = (o.y + o.h - 14 - ruleY) / o.rows.length;
  const rows = o.rows
    .map(([k, v], i) => {
      const y = ruleY + rowH * (i + 0.5) + 7;
      const vw = textWidth(v, 20, 700);
      const kk = ellipsize(k, inner - vw - 12, 20, 400);
      return `<text x="${o.x + pad}" y="${y.toFixed(1)}" font-size="20" fill="${INK}">${esc(kk)}</text><text x="${o.x + o.w - pad}" y="${y.toFixed(1)}" text-anchor="end" font-size="20" font-weight="700" fill="${INK}">${esc(v)}</text>`;
    })
    .join('\n');
  return `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="none" stroke="${INK}" stroke-width="2"/>
<text x="${o.x + pad}" y="${o.y + 33}" font-size="18" font-weight="700" fill="${SKY_INK2}">${esc(o.label)}</text>
<text x="${o.x + pad - 2}" y="${heroBase.toFixed(1)}" font-size="${heroSize}" font-weight="900" letter-spacing="-0.03em" fill="${INK}">${esc(o.hero)}</text>
<line x1="${o.x + pad}" y1="${ruleY.toFixed(1)}" x2="${o.x + o.w - pad}" y2="${ruleY.toFixed(1)}" stroke="${INK}" stroke-width="1"/>
${rows}`;
}

/**
 * A rubber-stamp mark in the clock's red ink, right-aligned at x.
 * @param {string} text
 * @param {number} xr right edge
 * @param {number} y baseline of the neighbouring text
 */
function stampMark(text, xr, y) {
  const s = ellipsize(text, X1 - G.boxX - 28, 22, 800);
  const w = textWidth(s, 22, 800) + 28;
  return `<rect x="${(xr - w).toFixed(1)}" y="${y - 36}" width="${w.toFixed(1)}" height="38" fill="none" stroke="${STAMP}" stroke-width="2.5"/>
<text x="${(xr - w / 2).toFixed(1)}" y="${y}" text-anchor="middle" font-size="22" font-weight="800" fill="${STAMP}" dy="-9">${esc(s)}</text>`;
}

/** Grid geometry shared by both cards. */
const G = { top: 304, bottom: 528, boxX: 864 };

/**
 * Weekly time card.
 * @param {Report} r
 * @returns {string}
 */
export function renderCard(r) {
  const sym = r.currency;
  const t = r.totals;
  const head = headline(r.headline);
  const right = `Week ${r.week.number}, ${r.week.label}`;
  const days = r.days;
  const range = trackRange(days.flatMap((d) => d.blocks));
  const cols = { day: X0, inn: 192, trackL: 262, trackR: 676, out: 694, costR: 836 };
  const span = range.to - range.from;
  const px = (/** @type {number} */ m) => cols.trackL + ((m - range.from) / span) * (cols.trackR - cols.trackL);
  const headY = G.top + 6;
  const rowsTop = G.top + 22;
  const n = Math.max(days.length, 1);
  const rowH = (G.bottom - rowsTop) / n;
  const hourLabels = trackHours(range)
    .map((m) => `<text x="${px(m).toFixed(1)}" y="${headY}" text-anchor="middle" font-size="16" fill="${SKY_INK2}">${m / 60}</text>`)
    .join('');
  const colHead = `<text x="${cols.day}" y="${headY}" font-size="16" font-weight="700" fill="${SKY_INK2}">Day</text>
<text x="${cols.inn}" y="${headY}" font-size="16" font-weight="700" fill="${SKY_INK2}">In</text>
${hourLabels}
<text x="${cols.out}" y="${headY}" font-size="16" font-weight="700" fill="${SKY_INK2}">Out</text>
<text x="${cols.costR}" y="${headY}" text-anchor="end" font-size="16" font-weight="700" fill="${SKY_INK2}">Cost</text>
<line x1="${X0}" y1="${rowsTop}" x2="${cols.costR}" y2="${rowsTop}" stroke="${INK}" stroke-width="1.5"/>`;
  const rows = days
    .map((d, i) => {
      const y0 = rowsTop + i * rowH;
      const mid = y0 + rowH / 2;
      const bh = Math.min(20, rowH - 14);
      const ticks = [];
      for (let m = range.from; m <= range.to; m += 60) ticks.push(`<line x1="${px(m).toFixed(1)}" y1="${(mid - bh / 2 - 3).toFixed(1)}" x2="${px(m).toFixed(1)}" y2="${(mid + bh / 2 + 3).toFixed(1)}" stroke="${SKY_INK2}" stroke-opacity="0.35" stroke-width="1"/>`);
      const blocks = d.blocks
        .map((b) => {
          const x = px(b.startMin) + 1;
          const w = Math.max(3, px(b.endMin) - px(b.startMin) - 2);
          return b.outcome === 'decided'
            ? `<rect x="${x.toFixed(1)}" y="${(mid - bh / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${bh.toFixed(1)}" fill="${STAMP}"/>`
            : `<rect x="${(x + 1).toFixed(1)}" y="${(mid - bh / 2 + 1).toFixed(1)}" width="${Math.max(1, w - 2).toFixed(1)}" height="${(bh - 2).toFixed(1)}" fill="none" stroke="${STAMP}" stroke-width="2"/>`;
        })
        .join('');
      const base = (mid + 7).toFixed(1);
      return `<text x="${cols.day}" y="${base}" font-size="20" font-weight="700" fill="${INK}">${esc(`${d.dow} ${Number(d.date.slice(8))}`)}</text>
<text class="mr-mono" x="${cols.inn}" y="${base}" font-size="19" font-weight="700" fill="${STAMP}">${d.first ?? '--:--'}</text>
<line x1="${cols.trackL}" y1="${mid.toFixed(1)}" x2="${cols.trackR}" y2="${mid.toFixed(1)}" stroke="${SKY_INK2}" stroke-opacity="0.35" stroke-width="1"/>${ticks.join('')}${blocks}
<text class="mr-mono" x="${cols.out}" y="${base}" font-size="19" font-weight="700" fill="${STAMP}">${d.last ?? '--:--'}</text>
<text x="${cols.costR}" y="${base}" text-anchor="end" font-size="20" fill="${INK}">${esc(money(d.cost, sym))}</text>
<line x1="${X0}" y1="${(y0 + rowH).toFixed(1)}" x2="${cols.costR}" y2="${(y0 + rowH).toFixed(1)}" stroke="${RULE_INK}" stroke-width="1"/>`;
    })
    .join('\n');
  const box = totalsBox({
    x: G.boxX, y: G.top - 10, w: X1 - G.boxX, h: G.bottom - G.top + 10,
    label: 'Week total, estimated', hero: money(t.cost, sym),
    rows: [
      ['Attendee-hours', fmtNum(t.attendeeHours)],
      ['Decisions', String(t.decisions)],
      ['Per decision', t.costPerDecision === null ? 'none' : money(t.costPerDecision, sym)],
    ],
  });
  const label = `${r.headline}. ${t.meetings} meetings, ${fmtNum(t.attendeeHours)} attendee-hours, estimated ${money(t.cost, sym)}, ${t.decisions} decisions.`;
  return `${stock(label, `${TOOL}: week ${r.week.number}`)}
${header(right)}
${head.svg}
${legend(Math.round(Math.max(head.bottom + 50, 262)))}
${colHead}
${rows}
${box}
${lockup(X0, H - 50)}
</svg>
`;
}

/**
 * Headline for a single meeting.
 * @param {Meeting} m
 * @param {string} sym
 */
export function meetingHeadline(m, sym) {
  const c = money(m.cost, sym);
  const d = m.decisions.length;
  const a = m.actions.length;
  if (d) return `${m.title}: ${d} decision${d === 1 ? '' : 's'} for ${c}`;
  if (a) return `${m.title} cost ${c} and left ${a} action${a === 1 ? '' : 's'}, no decision`;
  if (m.outcome === 'none') return `${m.title} cost ${c} and decided nothing`;
  return `${m.title} cost ${c}, and nobody wrote down what happened`;
}

/**
 * Meeting time card: one punched row per attendee.
 * @param {Report} r
 * @param {Meeting} m
 * @returns {string}
 */
export function renderMeetingCard(r, m) {
  const sym = r.currency;
  const head = headline(meetingHeadline(m, sym));
  const right = `${m.dayLabel} ${m.date.slice(0, 4)}, ${m.start} to ${m.end}`;
  const cols = { name: X0, role: 316, rateR: 548, inn: 580, out: 668, costR: 836 };
  const headY = G.top + 6;
  const rowsTop = G.top + 22;
  const maxRows = 6;
  const shown = m.attendees.length > maxRows ? m.attendees.slice(0, maxRows - 1) : m.attendees;
  const rest = m.attendees.slice(shown.length);
  const n = shown.length + (rest.length ? 1 : 0);
  const rowH = Math.min(44, (G.bottom - rowsTop) / Math.max(n, 1));
  const hours = m.minutes / 60;
  const colHead = `<text x="${cols.name}" y="${headY}" font-size="16" font-weight="700" fill="${SKY_INK2}">Attendee</text>
<text x="${cols.role}" y="${headY}" font-size="16" font-weight="700" fill="${SKY_INK2}">Role</text>
<text x="${cols.rateR}" y="${headY}" text-anchor="end" font-size="16" font-weight="700" fill="${SKY_INK2}">Rate</text>
<text x="${cols.inn}" y="${headY}" font-size="16" font-weight="700" fill="${SKY_INK2}">In</text>
<text x="${cols.out}" y="${headY}" font-size="16" font-weight="700" fill="${SKY_INK2}">Out</text>
<text x="${cols.costR}" y="${headY}" text-anchor="end" font-size="16" font-weight="700" fill="${SKY_INK2}">Cost</text>
<line x1="${X0}" y1="${rowsTop}" x2="${cols.costR}" y2="${rowsTop}" stroke="${INK}" stroke-width="1.5"/>`;
  const row = (/** @type {number} */ i, /** @type {string} */ name, /** @type {string} */ role, /** @type {string} */ rate, /** @type {string} */ cost, /** @type {boolean} */ more) => {
    const y0 = rowsTop + i * rowH;
    const base = (y0 + rowH / 2 + 7).toFixed(1);
    return `<text x="${cols.name}" y="${base}" font-size="20" font-weight="${more ? 400 : 700}" fill="${INK}">${esc(ellipsize(name, cols.role - cols.name - 16, 20, more ? 400 : 700))}</text>
<text x="${cols.role}" y="${base}" font-size="18" fill="${SKY_INK2}">${esc(ellipsize(role, cols.rateR - cols.role - 70, 18, 400))}</text>
<text x="${cols.rateR}" y="${base}" text-anchor="end" font-size="18" fill="${SKY_INK2}">${esc(rate)}</text>
${more ? '' : `<text class="mr-mono" x="${cols.inn}" y="${base}" font-size="19" font-weight="700" fill="${STAMP}">${m.start}</text><text class="mr-mono" x="${cols.out}" y="${base}" font-size="19" font-weight="700" fill="${STAMP}">${m.end}</text>`}
<text x="${cols.costR}" y="${base}" text-anchor="end" font-size="20" fill="${INK}">${esc(cost)}</text>
<line x1="${X0}" y1="${(y0 + rowH).toFixed(1)}" x2="${cols.costR}" y2="${(y0 + rowH).toFixed(1)}" stroke="${RULE_INK}" stroke-width="1"/>`;
  };
  const rows = shown.map((a, i) => row(i, a.name, roleShort(a.role), a.external ? 'not costed' : `${money(a.rate, sym)}/h`, money(a.rate * hours, sym), false));
  if (rest.length) rows.push(row(shown.length, `and ${rest.length} more`, '', '', money(rest.reduce((s, a) => s + a.rate * hours, 0), sym), true));
  const box = totalsBox({
    x: G.boxX, y: G.top - 10, w: X1 - G.boxX, h: G.bottom - G.top + 10,
    label: 'Meeting total', hero: money(m.cost, sym),
    rows: [
      ['Attendee-hours', fmtNum(m.attendeeHours)],
      ['People', String(m.headcount)],
      ['Length', `${m.minutes} min`],
    ],
  });
  const legendText = `${m.recurring ? 'Recurring meeting. ' : ''}Each row is one attendee, punched in and out at the meeting's times.`;
  const ly = Math.round(Math.max(head.bottom + 50, 262));
  return `${stock(`${meetingHeadline(m, sym)}. ${m.headcount} people, ${m.minutes} minutes.`, `${TOOL}: ${m.title}`)}
${header(right)}
${head.svg}
<text x="${X0}" y="${ly}" font-size="18" fill="${SKY_INK2}">${esc(ellipsize(legendText, G.boxX - X0 - 24, 18, 400))}</text>
${stampMark(outcomeText(m), X1, ly)}
${colHead}
${rows.join('\n')}
${box}
${lockup(X0, H - 50)}
</svg>
`;
}

