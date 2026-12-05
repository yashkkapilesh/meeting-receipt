// Shared visual language for every rendered surface: colours, fonts, text fitting, the punch-clock
// time track and the footer lockup. Browser-safe, pure functions.
import { CHARS, WIDTHS } from './metrics.js';
import { SANS_WOFF2, MONO_WOFF2 } from './fonts.js';

export const TOOL = 'meeting-receipt';
export const REPO = 'github.com/yashkkapilesh/meeting-receipt';
export const FAMILY = 'Part of the PM tools family';

export const INK = '#111111';
export const INK2 = '#555555';
export const RULE = '#E4E4E4';
export const PAPER = '#FFFFFF';
export const NIGHT = '#121212';
/** Time-card stock. */
export const SKY = '#BFE3F2';
/** Secondary ink printed on the card stock (7:1 on SKY). */
export const SKY_INK2 = '#2F4A57';
/** Punched holes and perforations: a shade of the stock. */
export const SKY_HOLE = '#93C6DC';
/** The time clock's red ink. */
export const STAMP = '#D62828';
/** Darker red for small text on light grounds (AA). */
export const STAMP_TEXT = '#B21F1F';

export const SANS = '"Schibsted Grotesk", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const INDEX = new Map([...CHARS].map((ch, i) => [ch, i]));

/**
 * Approximate rendered width of a string in Schibsted Grotesk.
 * Uses the real advance widths for ASCII and common punctuation; other characters count as 0.6em.
 * @param {string} text
 * @param {number} size font size in px
 * @param {number} [weight] 400 | 700 | 800 | 900 (nearest is used)
 */
export function textWidth(text, size, weight = 400) {
  const w = [400, 700, 800, 900].reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
  const table = WIDTHS[w];
  let units = 0;
  for (const ch of String(text)) {
    const i = INDEX.get(ch);
    units += i === undefined ? 600 : Number(table.slice(i * 4, i * 4 + 4));
  }
  return (units / 1000) * size;
}

/**
 * Cut text to fit a width, adding an ellipsis when anything was removed.
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} size
 * @param {number} [weight]
 */
export function ellipsize(text, maxWidth, size, weight = 400) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (textWidth(t, size, weight) <= maxWidth) return t;
  const chars = [...t];
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (textWidth(`${chars.slice(0, mid).join('').trimEnd()}…`, size, weight) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join('').trimEnd()}…`;
}

/**
 * Greedy word wrap by measured width. Overlong words are ellipsized; overflow past
 * maxLines is folded into the last line and ellipsized.
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} size
 * @param {number} weight
 * @param {number} maxLines
 * @returns {{lines: string[], overflow: boolean}}
 */
export function wrapMeasured(text, maxWidth, size, weight, maxLines) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  /** @type {string[]} */
  const lines = [];
  let cur = '';
  for (const raw of words) {
    const word = textWidth(raw, size, weight) > maxWidth ? ellipsize(raw, maxWidth, size, weight) : raw;
    const next = cur ? `${cur} ${word}` : word;
    if (!cur || textWidth(next, size, weight) <= maxWidth) cur = next;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return { lines, overflow: false };
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = ellipsize(`${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, maxWidth, size, weight);
  if (!kept[maxLines - 1].endsWith('…')) kept[maxLines - 1] = ellipsize(`${kept[maxLines - 1]}…`, maxWidth, size, weight);
  return { lines: kept, overflow: true };
}

/**
 * Fit a headline into a box: try sizes from max down to min, keep the first that fits
 * in maxLines without truncation; at min size, truncate with an ellipsis.
 * @param {string} text
 * @param {{maxWidth: number, maxSize: number, minSize: number, weight?: number, maxLines: number, step?: number}} o
 * @returns {{size: number, lines: string[], truncated: boolean}}
 */
export function fitText(text, o) {
  const weight = o.weight ?? 800;
  const step = o.step ?? 2;
  for (let size = o.maxSize; size >= o.minSize; size -= step) {
    const { lines, overflow } = wrapMeasured(text, o.maxWidth, size, weight, o.maxLines);
    if (!overflow) return { size, lines, truncated: false };
  }
  const { lines } = wrapMeasured(text, o.maxWidth, o.minSize, weight, o.maxLines);
  return { size: o.minSize, lines, truncated: true };
}

/**
 * Re-wrap a fitted headline so its lines are close in length (no one-word orphan),
 * keeping the size and the number of lines.
 * @param {string} text
 * @param {{size: number, lines: string[], truncated: boolean}} fit
 * @param {number} maxWidth
 * @param {number} [weight]
 */
export function balance(text, fit, maxWidth, weight = 800) {
  if (fit.lines.length < 2 || fit.truncated) return fit;
  let best = fit.lines;
  for (let w = maxWidth - 16; w > maxWidth * 0.5; w -= 16) {
    const r = wrapMeasured(text, w, fit.size, weight, fit.lines.length);
    if (r.overflow) break;
    best = r.lines;
  }
  return { ...fit, lines: best };
}

/**
 * Embedded @font-face rules (base64 WOFF2), so outputs stay self-contained.
 * @param {{mono?: boolean}} [o]
 */
export function fontFaceCss(o = {}) {
  const sans = `@font-face{font-family:"Schibsted Grotesk";src:url(data:font/woff2;base64,${SANS_WOFF2}) format("woff2");font-weight:400 900;font-style:normal;font-display:block}`;
  if (!o.mono) return sans;
  return `${sans}@font-face{font-family:"JetBrains Mono";src:url(data:font/woff2;base64,${MONO_WOFF2}) format("woff2");font-weight:400 700;font-style:normal;font-display:block}`;
}

/**
 * Approximate width of JetBrains Mono text (every glyph advances 0.6em).
 * @param {string} text
 * @param {number} size
 */
export function monoWidth(text, size) {
  return [...String(text)].length * size * 0.6;
}

/**
 * The hour range a time track should show: at least 08:00 to 18:00, widened to whole hours
 * so every meeting fits.
 * @param {{startMin: number, endMin: number}[]} blocks
 * @returns {{from: number, to: number}}
 */
export function trackRange(blocks) {
  let from = 8 * 60;
  let to = 18 * 60;
  for (const b of blocks) {
    from = Math.min(from, Math.floor(b.startMin / 60) * 60);
    to = Math.max(to, Math.ceil(b.endMin / 60) * 60);
  }
  return { from: Math.max(0, from), to: Math.min(1440, to) };
}

/**
 * Hour labels for a track, every two hours on even hours.
 * @param {{from: number, to: number}} range
 * @returns {number[]} minutes after midnight
 */
export function trackHours(range) {
  const out = [];
  for (let m = range.from; m <= range.to; m += 60) if ((m / 60) % 2 === 0) out.push(m);
  return out;
}

/**
 * Sentence for a meeting's outcome.
 * @param {{outcome: string, decisions: unknown[], actions: unknown[]}} m
 */
export function outcomeText(m) {
  const d = m.decisions.length;
  const a = m.actions.length;
  if (m.outcome === 'unknown') return 'No notes';
  if (!d && !a) return 'No decision';
  const parts = [];
  if (d) parts.push(`${d} decision${d === 1 ? '' : 's'}`);
  if (a) parts.push(`${a} action${a === 1 ? '' : 's'}`);
  return parts.join(', ');
}

/**
 * Decision yield as a readable phrase: "1 per 18 attendee-hours".
 * @param {{decisions: number, attendeeHours: number}} t
 */
export function yieldPhrase(t) {
  if (!t.decisions) return 'No decisions recorded';
  const per = t.attendeeHours / t.decisions;
  return `1 per ${per >= 10 ? Math.round(per) : per.toFixed(1)} attendee-hours`;
}
