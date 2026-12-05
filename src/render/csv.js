// CSV export: one row per meeting in the selected week, for spreadsheets.

/**
 * Quote a CSV field and neutralise spreadsheet formula injection (=, +, -, @ at the start).
 * @param {unknown} v
 */
export function csvField(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * @param {import('../index.js').Report} r
 * @returns {string}
 */
export function renderCsv(r) {
  const head = ['date', 'day', 'start', 'end', 'minutes', 'title', 'recurring', 'people', 'attendee_hours', 'cost', 'decisions', 'actions', 'outcome'];
  const rows = r.meetings.map((m) => [m.date, m.dow, m.start, m.end, m.minutes, m.title, m.recurring, m.headcount, m.attendeeHours, m.cost.toFixed(2), m.decisions.length, m.actions.length, m.outcome]);
  return `${[head, ...rows].map((row) => row.map(csvField).join(',')).join('\n')}\n`;
}
