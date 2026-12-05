import { enhanceHtml } from './presentation.js';
// Self-contained HTML report. No scripts, no external resources, strict CSP, embedded fonts.
// All user-derived text is escaped.
import { esc } from './escape.js';
import { renderCard } from './card.js';
import { money, fmtNum, byCost } from '../analyze.js';
import { roleLabel } from '../rates.js';
import { TOOL, REPO, FAMILY, fontFaceCss, SANS, MONO, trackRange, outcomeText, yieldPhrase } from './theme.js';

export const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

export const STYLE = `
:root{--bg:#fff;--ink:#111;--ink2:#555;--rule:#e4e4e4;--sky:#bfe3f2;--sky-ink:#111;--sky-ink2:#2f4a57;--hole:#93c6dc;--stamp:#d62828;--stamp-text:#b21f1f;--tick:rgba(47,74,87,.28);--srule:rgba(17,17,17,.2);color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#121212;--ink:#f2f2f2;--ink2:#a8a8a8;--rule:#2e2e2e;--stamp-text:#ff8a80;color-scheme:dark}}
:root[data-theme=dark]{--bg:#121212;--ink:#f2f2f2;--ink2:#a8a8a8;--rule:#2e2e2e;--stamp-text:#ff8a80;color-scheme:dark}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 ${SANS};font-kerning:normal}
.wrap{width:min(1120px,calc(100% - 2 * max(5vw,16px)));margin-inline:auto}
.wrap>*,.grid>*{min-width:0}
code,.mono{font-family:${MONO};font-size:13px}
.band{background:radial-gradient(circle at 50% 50%,var(--hole) 0 6px,transparent 6.5px) left 6px top 10px/28px 34px repeat-y,var(--sky);color:var(--sky-ink);position:relative}
.band::before{content:"";position:absolute;top:0;bottom:0;left:42px;border-left:1.5px dashed rgba(47,74,87,.4)}
.band .wrap{padding:24px 0 32px;position:relative}
.top{display:flex;justify-content:space-between;align-items:baseline;gap:8px 24px;flex-wrap:wrap}
.mark{font-weight:900;font-size:24px;letter-spacing:-.02em}
.file{font-family:${MONO};font-size:13px;color:var(--sky-ink2);overflow-wrap:anywhere}
.meta{margin:0;font-size:16px;color:var(--sky-ink2)}
h1{font-size:clamp(32px,4.4vw,52px);font-weight:800;line-height:1.05;letter-spacing:-.02em;margin:8px 0 16px;text-wrap:balance}
.lede{margin:0;max-width:70ch;color:var(--sky-ink2)}
.lead{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:32px 56px;align-items:end;margin-top:28px}
.figures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px 0;margin:0;padding:0}
.fig{margin:0;padding:0 16px;border-left:1px solid var(--srule);display:flex;flex-direction:column-reverse}
.fig:nth-child(2){padding-left:0;border-left:0}
.fig dd{margin:0;font-size:36px;font-weight:800;line-height:1;letter-spacing:-.02em;white-space:nowrap}
.fig.hero{grid-column:1 / -1;padding:0;border:0}
.fig.hero dd{font-size:clamp(64px,7.4vw,96px);font-weight:900;letter-spacing:-.04em}
.fig dt{font-size:13px;margin-top:8px;color:var(--sky-ink2)}
.tc{margin-top:32px;border-top:2px solid var(--sky-ink)}
.tc-cap{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px 24px;padding:12px 0 8px}
.tc-cap h2{margin:0;font-size:24px}
.legend{display:flex;flex-wrap:wrap;gap:4px 24px;font-size:13px;color:var(--sky-ink2)}
.legend span::before{content:"";display:inline-block;width:12px;height:12px;margin-right:8px;vertical-align:-1px;background:var(--stamp)}
.legend .lo::before{background:none;box-shadow:inset 0 0 0 2px var(--stamp)}
.row{display:grid;grid-template-columns:104px 60px minmax(0,1fr) 60px 72px 112px 88px;gap:0 16px;align-items:center;border-bottom:1px solid var(--srule);min-height:46px}
.row>*{min-width:0}
.row.head{min-height:36px;font-size:13px;font-weight:700;color:var(--sky-ink2);border-bottom:1.5px solid var(--sky-ink)}
.row.total{border-bottom:0;border-top:1.5px solid var(--sky-ink);font-weight:800;min-height:56px}
.d{font-weight:700}
.punch{font-family:${MONO};font-weight:700;font-size:15px;color:var(--stamp)}
.n{text-align:right;white-space:nowrap}
.track{position:relative;height:28px;background:linear-gradient(var(--tick),var(--tick)) center/100% 1px no-repeat,repeating-linear-gradient(to right,var(--tick) 0 1px,transparent 1px calc(100% / var(--h)));border-right:1px solid var(--tick)}
.track i{position:absolute;top:3px;bottom:3px;background:var(--stamp)}
.track i.o{background:transparent;box-shadow:inset 0 0 0 2px var(--stamp)}
.scale{position:relative;height:18px}
.scale span{position:absolute;transform:translateX(-50%);font-weight:400}
main{padding:48px 0 16px}
h2{font-size:24px;font-weight:700;line-height:1.2;letter-spacing:-.01em;margin:0 0 16px}
h3{font-size:16px;font-weight:700;margin:0}
section{margin:0 0 56px}
.intro{color:var(--ink2);margin:-8px 0 20px;max-width:70ch}
.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}
.mc{background:radial-gradient(circle at 50% 50%,var(--hole) 0 4px,transparent 4.5px) left 8px top 4px/26px 18px repeat-x,var(--sky);color:var(--sky-ink);padding:32px 20px 16px;display:flex;flex-direction:column;gap:8px}
.mc .when{font-size:13px;color:var(--sky-ink2);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.mc .when b{font-family:${MONO};color:var(--stamp);font-size:13px}
.mc .cost{font-size:44px;font-weight:900;letter-spacing:-.03em;line-height:1;margin-top:8px}
.stamp{display:inline-block;align-self:flex-start;border:2px solid var(--stamp);color:var(--stamp-text);font-weight:800;font-size:13px;padding:2px 8px;line-height:18px}
.band .stamp,.mc .stamp{color:#a51d1d}
.mc dl{margin:4px 0 0;display:grid;grid-template-columns:1fr auto;border-top:1px solid var(--sky-ink)}
.mc dt,.mc dd{margin:0;padding:6px 0;border-bottom:1px solid var(--srule);font-size:13px}
.mc dd{text-align:right;font-weight:700}
.mc dt{color:var(--sky-ink2)}
.scroll{overflow-x:auto}
table.data{width:100%;border-collapse:collapse}
table.data th{font-size:13px;font-weight:700;text-align:left;color:var(--ink2);padding:8px 12px 8px 0;border-bottom:1px solid var(--ink);white-space:nowrap}
table.data td{padding:10px 12px 10px 0;border-bottom:1px solid var(--rule);vertical-align:top}
table.data .n,table.data th.n{text-align:right}
table.data td.t{font-family:${MONO};font-size:13px;white-space:nowrap;padding-top:12px}
table.data tr.sel td{font-weight:700}
.oc{white-space:nowrap}
.oc::before{content:"";display:inline-block;width:10px;height:10px;margin-right:8px;vertical-align:0;background:var(--stamp)}
.oc.o::before{background:none;box-shadow:inset 0 0 0 2px var(--stamp)}
.sub{display:block;font-size:13px;color:var(--ink2)}
.min{font-size:13px;color:var(--ink2);white-space:nowrap}
.mob{display:none}
table.m td{padding-top:8px;padding-bottom:8px}
table.m td.t{padding-top:10px}
table.data th.oc-h,table.data td.oc-c{padding-left:16px}
.fx{list-style:none;margin:0;padding:0}
.fx>li{display:grid;grid-template-columns:120px minmax(0,1fr) auto;gap:4px 24px;padding:16px 0;border-top:1px solid var(--rule)}
.fx>li:last-child{border-bottom:1px solid var(--rule)}
.sev{font-size:13px;font-weight:700;white-space:nowrap}
.sev::before{content:"";display:inline-block;width:8px;height:8px;margin-right:8px;vertical-align:1px;background:var(--ink2)}
.sev.warning::before{background:var(--stamp)}
.fx ul{margin:8px 0 0;padding:0;list-style:none}
.fx ul li{padding:2px 0;max-width:70ch}
.fx .fix{margin:8px 0 0;max-width:70ch}
.amt{font-weight:700;text-align:right;white-space:nowrap}
.rid{font-family:${MONO};font-size:13px;color:var(--ink2)}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:48px;align-items:start}
.items{list-style:none;margin:0;padding:0}
.items li{padding:12px 0;border-top:1px solid var(--rule)}
.items li:last-child{border-bottom:1px solid var(--rule)}
.items .src{display:block;font-size:13px;color:var(--ink2);margin-top:2px}
.items .src code{color:var(--ink2)}
.empty{color:var(--ink2)}
.method{max-width:70ch;color:var(--ink2)}
.card{border:1px solid var(--rule)}.card svg{display:block;width:100%;height:auto}
.badge{display:block;padding:12px 16px;border:1px solid var(--rule);overflow-x:auto;white-space:pre}
footer{border-top:1px solid var(--rule);margin-top:24px}
.lockup{display:flex;flex-wrap:wrap;gap:4px 16px;padding:20px 0 8px;font-size:13px;color:var(--ink2)}
.lockup b{color:var(--ink);font-weight:700}
.priv{font-size:13px;color:var(--ink2);margin:0;padding:0 0 32px;max-width:90ch}
@media (max-width:980px){.lead{grid-template-columns:minmax(0,1fr)}.figures{max-width:560px}.row{grid-template-columns:96px 56px minmax(0,1fr) 56px 88px}.row .c-m,.row .c-ah{display:none}.cards{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
@media (max-width:760px){.grid,.cards{grid-template-columns:minmax(0,1fr)}.fx>li{grid-template-columns:minmax(0,1fr) auto}.fx>li>div{grid-column:1 / -1;grid-row:2}}
@media (max-width:640px){
.band{background:var(--sky)}.band::before{display:none}
.fig dd{font-size:28px}.fig{padding:0 10px}
.row{grid-template-columns:52px minmax(0,1fr) 68px;gap:0 10px;min-height:44px}.row .c-in,.row .c-out{display:none}
.row .d{font-size:13px}.scale span{font-size:11px}
table.stack thead{display:none}
table.stack tr{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 12px;padding:12px 0;border-bottom:1px solid var(--rule)}
table.stack td{border:0;padding:0}
table.stack td.wide{grid-column:1 / -1}
table.stack td.t{padding-top:2px}
table.m tr{grid-template-columns:minmax(0,1fr) auto}
table.m td:nth-child(1){grid-column:1;grid-row:1}
table.m td:nth-child(5){grid-column:2;grid-row:1;font-weight:700}
table.m td:nth-child(2){grid-column:1 / -1;grid-row:2}
table.m td:nth-child(6){grid-column:1 / -1;grid-row:3;padding-left:0}
table.m td:nth-child(3),table.m td:nth-child(4){display:none}
.mob{display:inline}
.hm{display:none}
}
@media print{.band,.mc{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

/**
 * @typedef {import('../index.js').Report} Report
 * @typedef {import('../analyze.js').Meeting} Meeting
 */

/** Footer lockup + privacy note, identical across the family. */
function footer() {
  return `<footer class="wrap"><div class="lockup"><b>${TOOL}</b><span>${FAMILY}</span><span>${REPO}</span></div>
<p class="priv">Generated locally from a calendar export. Costs are estimates from role rates, and decisions and actions come from explicit text patterns in the notes. Nothing in this report was sent anywhere.</p></footer>`;
}

/**
 * Wrap content in a full HTML document.
 * @param {string} title
 * @param {string} body
 */
export function page(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
<style>${fontFaceCss({ mono: true })}${STYLE}</style>
</head>
<body>
${body}
${footer()}
</body>
</html>
`;
}

/**
 * Inline a card SVG without its own font-face block (the page already embeds the fonts).
 * @param {string} svg
 */
function inlineCard(svg) {
  return svg.replace(/@font-face\{[^}]*\}/g, '');
}

/**
 * The weekly time card as HTML: one row per day, meetings punched on an hour track.
 * @param {Report} r
 */
export function timeCardHtml(r) {
  const sym = r.currency;
  const range = trackRange(r.days.flatMap((d) => d.blocks));
  const span = range.to - range.from;
  const hours = span / 60;
  const pct = (/** @type {number} */ m) => (((m - range.from) / span) * 100).toFixed(2);
  const scale = [];
  for (let m = range.from; m <= range.to; m += 120) scale.push(`<span style="left:${pct(m)}%">${m / 60}</span>`);
  const byId = new Map(r.meetings.map((m) => [m.id, m]));
  const rows = r.days
    .map((d) => {
      const blocks = d.blocks
        .map((b) => {
          const m = byId.get(b.id);
          const label = m ? `${m.start} to ${m.end}, ${m.title}, ${m.headcount} people, ${money(m.cost, sym)}, ${outcomeText(m).toLowerCase()}` : '';
          return `<i class="${b.outcome === 'decided' ? '' : 'o'}" style="left:${pct(b.startMin)}%;width:calc(${(((b.endMin - b.startMin) / span) * 100).toFixed(2)}% - 2px)" title="${esc(label)}"></i>`;
        })
        .join('');
      return `<div class="row" role="row"><span class="d" role="cell">${esc(`${d.dow} ${Number(d.date.slice(8))}`)}</span><span class="punch c-in" role="cell">${d.first ?? '--:--'}</span><span class="track" role="cell" style="--h:${hours}" aria-label="${d.meetings} meetings">${blocks}</span><span class="punch c-out" role="cell">${d.last ?? '--:--'}</span><span class="n c-m" role="cell">${d.meetings}</span><span class="n c-ah" role="cell">${fmtNum(d.attendeeHours)}</span><span class="n" role="cell">${esc(money(d.cost, sym))}</span></div>`;
    })
    .join('\n');
  const t = r.totals;
  return `<div class="tc" role="table" aria-label="Time card for week ${r.week.number}">
<div class="tc-cap"><h2>Time card, week ${r.week.number}</h2><div class="legend"><span>Decision recorded</span><span class="lo">No decision, or no notes</span></div></div>
<div class="row head" role="row"><span role="columnheader">Day</span><span class="c-in" role="columnheader">In</span><span class="scale" role="columnheader" aria-label="Hours">${scale.join('')}</span><span class="c-out" role="columnheader">Out</span><span class="n c-m" role="columnheader">Meetings</span><span class="n c-ah" role="columnheader">Attendee-hours</span><span class="n" role="columnheader">Cost</span></div>
${rows}
<div class="row total" role="row"><span role="cell">Total</span><span class="c-in" role="cell"></span><span role="cell"></span><span class="c-out" role="cell"></span><span class="n c-m" role="cell">${t.meetings}</span><span class="n c-ah" role="cell">${fmtNum(t.attendeeHours)}</span><span class="n" role="cell">${esc(money(t.cost, sym))}</span></div>
</div>`;
}

/**
 * A small time card for one meeting.
 * @param {Report} r
 * @param {Meeting} m
 */
export function meetingCardHtml(r, m) {
  const sym = r.currency;
  return `<article class="mc"><h3>${esc(m.title)}</h3>
<div class="when"><span>${esc(m.dayLabel)}</span><span><b>${m.start}</b> to <b>${m.end}</b></span></div>
<div class="cost">${esc(money(m.cost, sym))}</div>
<span class="stamp">${esc(outcomeText(m))}</span>
<dl><dt>People</dt><dd>${m.headcount}</dd><dt>Attendee-hours</dt><dd>${fmtNum(m.attendeeHours)}</dd><dt>Length</dt><dd>${m.minutes} min</dd><dt>Cost per minute</dt><dd>${esc(money(m.minutes ? m.cost / m.minutes : 0, sym))}</dd></dl></article>`;
}

/**
 * Source reference for a decision or action ("examples/notes.md:14").
 * @param {Meeting} m
 * @param {{line: number}} item
 */
function srcRef(m, item) {
  if (!m.notesSource) return '';
  if (m.notesSource === 'invite') return 'invite description';
  const file = m.notesSource.replace(/:\d+$/, '');
  return `${file}:${item.line}`;
}

/**
 * Render the full HTML report.
 * @param {Report} r
 * @returns {string}
 */
function raw_renderHtml(r) {
  const sym = r.currency;
  const t = r.totals;
  const sources = [r.file, r.notesFile].filter(Boolean).join(' + ');
  const meta = `Week ${r.week.number}, ${r.week.label}${r.calendar.name ? `. ${r.calendar.name}` : ''}. Times in ${r.calendar.zone}.`;
  const band = `<header class="band"><div class="wrap">
<div class="top"><span class="mark">${TOOL}</span><span class="file">${esc(sources)}</span></div>
<div class="lead"><div><p class="meta">${esc(meta)}</p>
<h1>${esc(r.headline)}</h1>
<p class="lede">${esc(r.summary)}</p></div>
<dl class="figures">
<div class="fig hero"><dt>Estimated cost</dt><dd>${esc(money(t.cost, sym))}</dd></div>
<div class="fig"><dt>Attendee-hours</dt><dd>${fmtNum(t.attendeeHours)}</dd></div>
<div class="fig"><dt>Decisions</dt><dd>${t.decisions}</dd></div>
<div class="fig"><dt>Per decision</dt><dd>${t.costPerDecision === null ? 'none' : esc(money(t.costPerDecision, sym))}</dd></div>
</dl></div>
${timeCardHtml(r)}
</div></header>`;

  const top = byCost(r).slice(0, 3);
  const cards = top.length ? `<section><h2>Costliest meetings</h2><p class="intro">One time card per meeting. Every attendee is punched in and out at the meeting's times and charged at their role's rate.</p><div class="cards">${top.map((m) => meetingCardHtml(r, m)).join('\n')}</div></section>` : '';

  const meetingRows = byCost(r)
    .map((m) => `<tr><td class="t">${esc(m.dow)} ${m.start}</td><td class="wide">${esc(m.title)} <span class="min">${m.minutes} min${m.recurring ? ', recurring' : ''}<span class="mob">, ${m.headcount} people</span></span></td><td class="n">${m.headcount}</td><td class="n">${fmtNum(m.attendeeHours)}</td><td class="n">${esc(money(m.cost, sym))}</td><td class="oc-c"><span class="oc${m.outcome === 'decided' ? '' : ' o'}">${esc(outcomeText(m))}</span></td></tr>`)
    .join('\n');

  /** @type {Map<string, import('../rules/index.js').Finding[]>} */
  const groups = new Map();
  for (const f of r.findings) {
    const list = groups.get(f.ruleId) ?? [];
    list.push(f);
    groups.set(f.ruleId, list);
  }
  const fixes = [...groups.values()]
    .map((list) => {
      const f = list[0];
      const cost = list.reduce((a, x) => a + x.cost, 0);
      return `<li><span class="sev ${f.severity}">${f.severity === 'warning' ? 'Warning' : 'Notice'}</span><div><h3>${esc(f.title)}</h3>
<ul>${list.map((x) => `<li>${esc(x.message)}</li>`).join('')}</ul>
<p class="fix"><b>Fix:</b> ${esc(f.fix)}</p><span class="rid">${esc(f.ruleId)}</span></div><span class="amt">${cost ? esc(money(cost, sym)) : ''}</span></li>`;
    })
    .join('\n');

  const decisions = r.meetings.flatMap((m) => m.decisions.map((d) => ({ m, d })));
  const actions = r.meetings.flatMap((m) => m.actions.map((a) => ({ m, a })));
  const decList = decisions.length
    ? `<ul class="items">${decisions.map(({ m, d }) => `<li>${esc(d.text)}<span class="src">${esc(m.title)}, ${esc(m.dayLabel)}${srcRef(m, d) ? `, <code>${esc(srcRef(m, d))}</code>` : ''}</span></li>`).join('')}</ul>`
    : '<p class="empty">No decisions were written down this week.</p>';
  const actList = actions.length
    ? `<ul class="items">${actions.map(({ m, a }) => `<li>${esc(a.text)}<span class="src">${a.owner ? `Owner ${esc(a.owner)}` : 'No owner'}${a.due ? `, due ${esc(a.due)}` : ''}. ${esc(m.title)}${srcRef(m, a) ? `, <code>${esc(srcRef(m, a))}</code>` : ''}</span></li>`).join('')}</ul>`
    : '<p class="empty">No action items were written down this week.</p>';

  const weekRows = r.weeks
    .map((w) => `<tr class="${w.selected ? 'sel' : ''}"><td class="t">${esc(w.key)}</td><td class="hm">${esc(w.label)}</td><td class="n">${w.meetings}</td><td class="n hm">${fmtNum(w.attendeeHours)}</td><td class="n">${esc(money(w.cost, sym))}</td><td class="n">${w.decisions}</td><td class="n hm">${w.actions}</td></tr>`)
    .join('\n');

  /** @type {Map<string, {people: Set<string>, cost: number}>} */
  const roles = new Map();
  for (const m of r.meetings) {
    for (const a of m.attendees) {
      const x = roles.get(a.role) ?? { people: new Set(), cost: 0 };
      x.people.add(a.email || a.name);
      x.cost += (a.rate * m.minutes) / 60;
      roles.set(a.role, x);
    }
  }
  const roleRows = [...roles.entries()]
    .sort((a, b) => b[1].cost - a[1].cost || a[0].localeCompare(b[0]))
    .map(([role, x]) => `<tr><td>${esc(roleLabel(role))}</td><td class="n">${esc(money(r.rates[role] ?? 0, sym))}/h</td><td class="n hm">${x.people.size}</td><td class="n">${esc(money(x.cost, sym))}</td><td class="n">${t.cost ? Math.round((x.cost / t.cost) * 100) : 0}%</td></tr>`)
    .join('\n');

  const skipped = r.skipped;
  const skippedText = [
    skipped.solo && `${skipped.solo} solo block${skipped.solo === 1 ? '' : 's'}`,
    skipped.allDay && `${skipped.allDay} all-day event${skipped.allDay === 1 ? '' : 's'}`,
    skipped.cancelled && `${skipped.cancelled} cancelled`,
    skipped.declined && `${skipped.declined} declined`,
    skipped.free && `${skipped.free} marked free`,
  ].filter(Boolean).join(', ');

  const body = `${band}
<main class="wrap">
${cards}
<section><h2>Every meeting, most expensive first</h2>
<p class="intro">${t.meetings} meetings with two or more people. Decision yield this week: ${esc(yieldPhrase(t).toLowerCase())}${t.decisionYield ? ` (${t.decisionYield.toFixed(3)} per attendee-hour)` : ''}.</p>
<div class="scroll"><table class="data stack m"><thead><tr><th>When</th><th>Meeting</th><th class="n">People</th><th class="n">Attendee-hours</th><th class="n">Cost</th><th class="oc-h">Outcome</th></tr></thead><tbody>
${meetingRows}
</tbody></table></div></section>
<section><h2>What to change</h2>
<p class="intro">${r.findings.length ? `${r.findings.length} findings from ${groups.size} rules. Amounts are the meeting cost each rule touches.` : 'No findings. This is a well-run week.'}</p>
${r.findings.length ? `<ol class="fx">${fixes}</ol>` : ''}</section>
<section class="grid"><div><h2>Decisions</h2>${decList}</div><div><h2>Action items</h2>${actList}</div></section>
<section><h2>Week by week</h2>
<p class="intro">Every week in the calendar export. The time card above shows ${esc(r.week.key)}.</p>
<div class="scroll"><table class="data"><thead><tr><th>Week</th><th class="hm">Dates</th><th class="n">Meetings</th><th class="n hm">Attendee-hours</th><th class="n">Cost</th><th class="n">Decisions</th><th class="n hm">Actions</th></tr></thead><tbody>
${weekRows}
</tbody></table></div></section>
<section><h2>Rates used</h2>
<p class="intro">Fully loaded hourly cost per role. Change them in the config file or the web app; external guests are not costed.</p>
<div class="scroll"><table class="data"><thead><tr><th>Role</th><th class="n">Rate</th><th class="n hm">People</th><th class="n">Cost this week</th><th class="n">Share</th></tr></thead><tbody>
${roleRows}
</tbody></table></div>
<p class="method" style="margin-top:16px">Cost is people times hours times rate, per meeting. Attendees who declined and meeting rooms are left out.${skippedText ? ` Not counted as meetings: ${esc(skippedText)}.` : ''}${r.warnings.length ? ` Notes: ${esc(r.warnings.join(' '))}` : ''}</p></section>
${r.commentary ? `<section><h2>LLM commentary</h2><p class="intro">Optional. Written by a language model from the summary and the detected decisions; it does not change any number.</p><p style="max-width:70ch">${esc(r.commentary).replace(/\n/g, '<br>')}</p></section>` : ''}
<section><h2>Share card</h2><div class="card">${inlineCard(renderCard(r))}</div></section>
<section><h2>README badge</h2><code class="badge">${esc(r.badge.markdown)}</code></section>
</main>`;
  return page(`${TOOL}: ${r.headline}`, body);
}

export function renderHtml(...args) { return enhanceHtml(raw_renderHtml(...args)); }
