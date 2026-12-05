// meeting-receipt web app. Imports the exact same engine modules as the CLI.
// Security: no network calls, no HTML-string injection; every piece of user text goes through textContent.
import { analyze, byCost, money, fmtNum, RATE_PRESETS, roleLabel } from '../src/index.js';
import { renderCard, renderMeetingCard, renderHtml, renderCsv } from '../src/render/index.js';
import { outcomeText, yieldPhrase } from '../src/render/theme.js';
import { EXAMPLES } from './examples.js';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const notesArea = /** @type {HTMLTextAreaElement} */ ($('notes'));
const weekSel = /** @type {HTMLSelectElement} */ ($('week'));
const cardSel = /** @type {HTMLSelectElement} */ ($('cardSel'));
const currencyInput = /** @type {HTMLInputElement} */ ($('currency'));

/**
 * @typedef {{rates: Record<string, number>, people: Record<string, string>, currency?: string, defaultRole?: string, domains?: string[], me?: string}} Config
 */
const state = {
  ics: '',
  icsName: '',
  notesName: 'notes',
  /** @type {Config} */
  config: { rates: {}, people: {} },
  /** @type {string|undefined} */
  week: undefined,
  card: 'week',
  example: /** @type {string|null} */ (null),
  /** @type {ReturnType<typeof analyze>|null} */
  report: null,
};

/**
 * Create an element with text children only.
 * @param {string} tag
 * @param {Record<string, string>} [attrs]
 * @param {...(Node|string|null|undefined|false)} children
 */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

/** @param {string} msg */
function toast(msg) {
  $('toast').textContent = msg;
}

/** @param {string|null} msg */
function showError(msg) {
  const e = $('error');
  e.hidden = !msg;
  e.textContent = msg ?? '';
}

let cardUrl = '';
/** @param {string} svg */
function setCard(svg) {
  if (cardUrl) URL.revokeObjectURL(cardUrl);
  cardUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  /** @type {HTMLImageElement} */ ($('card')).src = cardUrl;
}

/**
 * Trigger a download.
 * @param {Blob} blob
 * @param {string} name
 */
function download(blob, name) {
  const u = URL.createObjectURL(blob);
  const a = el('a', { href: u, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
  toast(`Saved ${name}.`);
}

/**
 * Rasterise an SVG to a 2400x1260 PNG via canvas (no network).
 * @param {string} svg
 * @param {string} name
 */
function downloadPng(svg, name) {
  const img = new Image();
  const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = 1260;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, 2400, 1260);
    URL.revokeObjectURL(u);
    canvas.toBlob((b) => (b ? download(b, name) : toast('Could not render the PNG; download the SVG instead.')), 'image/png');
  };
  img.onerror = () => toast('Could not render the PNG; download the SVG instead.');
  img.src = u;
}

/** Slug for file names. */
function slug() {
  const r = state.report;
  return r ? `meeting-receipt-${r.week.key.toLowerCase()}` : 'meeting-receipt';
}

/** The SVG for the selected card. */
function currentSvg() {
  const r = state.report;
  if (!r) return '';
  const m = state.card !== 'week' ? r.meetings.find((x) => x.id === state.card) : null;
  return m ? renderMeetingCard(r, m) : renderCard(r);
}

/** Run the engine and refresh every view. */
function recompute() {
  if (!state.ics) return;
  let r;
  try {
    r = analyze(state.ics, { name: state.icsName, notes: notesArea.value, notesName: state.notesName, week: state.week, config: state.config, me: state.config.me });
  } catch (e) {
    showError(`Could not read this calendar: ${/** @type {Error} */ (e).message}`);
    return;
  }
  showError(r.calendar.events === 0 ? 'No events found. Is this an .ics calendar export? In Google Calendar: Settings, Import and export, Export.' : null);
  state.report = r;
  state.week = r.week.key;
  const sym = r.currency;
  const t = r.totals;
  $('meta').textContent = `Week ${r.week.number}, ${r.week.label}${r.calendar.name ? `. ${r.calendar.name}` : ''}. Times in ${r.calendar.zone}.`;
  $('headline').textContent = r.headline;
  $('summary').textContent = r.summary;
  $('figCost').textContent = money(t.cost, sym);
  $('figAh').textContent = fmtNum(t.attendeeHours);
  $('figDec').textContent = String(t.decisions);
  $('figPer').textContent = t.costPerDecision === null ? 'none' : money(t.costPerDecision, sym);
  $('source').replaceChildren(...(state.example ? [el('b', {}, 'Example: '), `${state.icsName}, ${r.calendar.events} events. Open your own .ics to replace it.`] : [el('b', {}, state.icsName), `, ${r.calendar.events} events, parsed in this tab.`]));

  // Week selector.
  weekSel.replaceChildren(...r.weeks.map((w) => el('option', { value: w.key, ...(w.selected ? { selected: '' } : {}) }, `${w.key}, ${w.label} (${w.meetings} meetings)`)));
  if (!r.weeks.length) weekSel.append(el('option', { value: r.week.key }, r.week.key));

  // Card selector.
  const ranked = byCost(r);
  if (state.card !== 'week' && !r.meetings.some((m) => m.id === state.card)) state.card = 'week';
  cardSel.replaceChildren(
    el('option', { value: 'week' }, `Weekly time card, week ${r.week.number}`),
    ...ranked.map((m, i) => el('option', { value: m.id }, `${i + 1}. ${m.title}, ${m.dow} ${m.start}, ${money(m.cost, sym)}`)),
  );
  cardSel.value = state.card;
  $('empty').hidden = r.meetings.length > 0;
  setCard(currentSvg());
  /** @type {HTMLImageElement} */ ($('card')).alt = state.card === 'week' ? `Weekly time card: ${r.headline}` : 'Meeting time card';

  renderRates(r);
  renderPeople(r);
  renderMeetings(r);
  renderFindings(r);
  $('yield').textContent = `${t.meetings} meetings with two or more people. Decision yield: ${yieldPhrase(t).toLowerCase()}.`;
}

/** @param {ReturnType<typeof analyze>} r */
function renderRates(r) {
  /** @type {Map<string, number>} */
  const used = new Map();
  for (const m of r.meetings) for (const a of m.attendees) if (!a.external) used.set(a.role, (used.get(a.role) ?? 0) + (a.rate * m.minutes) / 60);
  const roles = [...used.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  $('ratesCount').textContent = `${roles.length} roles`;
  $('rates').replaceChildren(...roles.map((role) => {
    const id = `rate-${role}`;
    const input = /** @type {HTMLInputElement} */ (el('input', { type: 'number', id, min: '0', max: '100000', step: '5', inputmode: 'decimal', value: String(r.rates[role] ?? 0) }));
    input.addEventListener('change', () => {
      const v = Number(input.value);
      if (Number.isFinite(v) && v >= 0) {
        state.config.rates[role] = v;
        recompute();
      }
    });
    return el('div', { class: 'rate' }, el('label', { for: id }, roleLabel(role)), el('div', { class: 'money' }, input, el('span', {}, '/h')));
  }));
}

/** @param {ReturnType<typeof analyze>} r */
function renderPeople(r) {
  /** @type {Map<string, {name: string, email: string, role: string, external: boolean}>} */
  const people = new Map();
  for (const m of r.meetings) for (const a of m.attendees) if (!people.has(a.email || a.name)) people.set(a.email || a.name, a);
  const list = [...people.values()].sort((a, b) => Number(a.external) - Number(b.external) || a.name.localeCompare(b.name));
  $('peopleCount').textContent = `${list.length} people`;
  const roles = Object.keys(RATE_PRESETS);
  $('people').replaceChildren(...list.map((p, i) => {
    const id = `person-${i}`;
    const sel = /** @type {HTMLSelectElement} */ (el('select', { id }, ...roles.map((k) => el('option', { value: k, ...(k === p.role ? { selected: '' } : {}) }, RATE_PRESETS[k].label))));
    if (r.redacted) sel.disabled = true;
    sel.addEventListener('change', () => {
      state.config.people[p.email || p.name] = sel.value;
      recompute();
    });
    return el('div', { class: 'person' }, el('label', { for: id }, p.name, el('small', {}, p.email || '')), sel);
  }));
}

/** @param {ReturnType<typeof analyze>} r */
function renderMeetings(r) {
  const sym = r.currency;
  $('meetings').replaceChildren(...byCost(r).map((m) => el('tr', {},
    el('td', { class: 't' }, `${m.dow} ${m.start}`),
    el('td', {}, m.title, ' ', el('span', { class: 'min' }, `${m.minutes} min${m.recurring ? ', recurring' : ''}`, el('span', { class: 'mob' }, `, ${m.headcount} people`))),
    el('td', { class: 'n' }, String(m.headcount)),
    el('td', { class: 'n' }, fmtNum(m.attendeeHours)),
    el('td', { class: 'n' }, money(m.cost, sym)),
    el('td', { class: 'oc-c' }, el('span', { class: `oc${m.outcome === 'decided' ? '' : ' o'}` }, outcomeText(m))),
  )));
}

/** @param {ReturnType<typeof analyze>} r */
function renderFindings(r) {
  /** @type {Map<string, typeof r.findings>} */
  const groups = new Map();
  for (const f of r.findings) groups.set(f.ruleId, [...(groups.get(f.ruleId) ?? []), f]);
  const items = [...groups.values()].map((list) => {
    const f = list[0];
    const cost = list.reduce((a, x) => a + x.cost, 0);
    return el('li', {},
      el('span', { class: `sev ${f.severity}` }, f.severity === 'warning' ? 'Warning' : 'Notice'),
      el('div', {}, el('h3', {}, f.title), el('ul', {}, ...list.map((x) => el('li', {}, x.message))), el('p', { class: 'fix' }, el('b', {}, 'Fix: '), f.fix), el('span', { class: 'rid' }, f.ruleId)),
      el('span', { class: 'amt' }, cost ? money(cost, r.currency) : ''),
    );
  });
  $('findings').replaceChildren(...(items.length ? items : [el('li', {}, el('span', {}, ''), el('div', {}, 'Nothing to change. A well-run week.'), el('span', {}, ''))]));
}

/**
 * Load a bundled example.
 * @param {string} key
 */
function loadExample(key) {
  const ex = /** @type {Record<string, {ics: string, notes: string, config: any}>} */ (EXAMPLES)[key];
  if (!ex) return;
  state.ics = ex.ics;
  state.icsName = key === 'product-week' ? 'product-week.ics' : 'lean-week.ics';
  state.notesName = key === 'product-week' ? 'notes.md' : 'lean-notes.md';
  state.config = { rates: { ...(ex.config.rates ?? {}) }, people: { ...(ex.config.people ?? {}) }, currency: ex.config.currency, domains: ex.config.domains, me: ex.config.me, defaultRole: ex.config.defaultRole };
  state.week = undefined;
  state.card = 'week';
  state.example = key;
  notesArea.value = ex.notes;
  currencyInput.value = state.config.currency ?? '$';
  for (const b of document.querySelectorAll('[data-example]')) b.setAttribute('aria-pressed', String(b.getAttribute('data-example') === key));
  recompute();
}

/**
 * Read a dropped or picked file.
 * @param {File} file
 */
async function readFile(file) {
  if (file.size > MAX_FILE_BYTES) {
    showError(`${file.name} is larger than 20 MB.`);
    return;
  }
  const text = await file.text();
  if (/\.ics$/i.test(file.name) || /BEGIN:VCALENDAR/.test(text.slice(0, 2000))) {
    state.ics = text;
    state.icsName = file.name;
    state.week = undefined;
    state.card = 'week';
    state.example = null;
    state.config = { rates: {}, people: {}, currency: currencyInput.value || '$' };
    notesArea.value = '';
    for (const b of document.querySelectorAll('[data-example]')) b.setAttribute('aria-pressed', 'false');
    recompute();
    toast(`Read ${file.name}. Nothing was uploaded.`);
  } else {
    notesArea.value = text;
    state.notesName = file.name;
    recompute();
    toast(`Read notes from ${file.name}.`);
  }
}

// Wiring.
for (const b of document.querySelectorAll('[data-example]')) b.addEventListener('click', () => loadExample(String(b.getAttribute('data-example'))));
$('file').addEventListener('change', (e) => {
  const f = /** @type {HTMLInputElement} */ (e.target).files?.[0];
  if (f) readFile(f);
});
$('notesFile').addEventListener('change', (e) => {
  const f = /** @type {HTMLInputElement} */ (e.target).files?.[0];
  if (f) readFile(f);
});
const drop = $('drop');
drop.addEventListener('dragover', (e) => {
  e.preventDefault();
  drop.classList.add('over');
});
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', async (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  // Apply the calendar before its notes, independently of drag order or file read speed.
  const files = [...(e.dataTransfer?.files ?? [])].slice(0, 2);
  files.sort((a, b) => Number(/\.ics$/i.test(b.name)) - Number(/\.ics$/i.test(a.name)));
  try {
    for (const file of files) await readFile(file);
  } catch (error) {
    showError(`Could not read the dropped files: ${error.message}`);
  }
});
let timer = 0;
notesArea.addEventListener('input', () => {
  clearTimeout(timer);
  timer = window.setTimeout(recompute, 200);
});
weekSel.addEventListener('change', () => {
  state.week = weekSel.value;
  state.card = 'week';
  recompute();
});
cardSel.addEventListener('change', () => {
  state.card = cardSel.value;
  setCard(currentSvg());
});
currencyInput.addEventListener('change', () => {
  state.config.currency = currencyInput.value.trim().slice(0, 4) || '$';
  recompute();
});
$('resetRates').addEventListener('click', () => {
  state.config.rates = {};
  recompute();
  toast('Rates reset to the presets.');
});
$('dlSvg').addEventListener('click', () => download(new Blob([currentSvg()], { type: 'image/svg+xml' }), `${slug()}.svg`));
$('dlPng').addEventListener('click', () => downloadPng(currentSvg(), `${slug()}.png`));
$('dlHtml').addEventListener('click', () => state.report && download(new Blob([renderHtml(state.report)], { type: 'text/html' }), `${slug()}.html`));
$('dlCsv').addEventListener('click', () => state.report && download(new Blob([renderCsv(state.report)], { type: 'text/csv' }), `${slug()}.csv`));
$('dlJson').addEventListener('click', () => state.report && download(new Blob([JSON.stringify(state.report, null, 2)], { type: 'application/json' }), `${slug()}.json`));
$('copyBadge').addEventListener('click', async () => {
  if (!state.report) return;
  try {
    await navigator.clipboard.writeText(state.report.badge.markdown);
    toast('Badge Markdown copied.');
  } catch {
    toast(state.report.badge.markdown);
  }
});

const hash = /example=([\w-]+)/.exec(location.hash);
loadExample(hash && hash[1] in EXAMPLES ? hash[1] : 'product-week');
