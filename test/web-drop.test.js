import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Exercise the app's real file reader and drop handler without requiring a browser.
test('dropping a calendar with notes preserves notes regardless of file order or read timing', async () => {
  const source = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  for (const reverse of [false, true]) {
    let handler;
    const notesArea = { value: '' };
    const state = {};
    const context = vm.createContext({
      state, notesArea, currencyInput: { value: '$' }, MAX_FILE_BYTES: 20 * 1024 * 1024,
      document: { querySelectorAll: () => [] }, showError: () => {},
      recompute: () => {}, toast: () => {},
      drop: { classList: { remove() {} }, addEventListener(type, fn) { handler = fn; } },
    });
    vm.runInContext(source.slice(source.indexOf('async function readFile(file)'), source.indexOf('// Wiring.')), context);
    vm.runInContext(source.slice(source.indexOf("drop.addEventListener('drop'"), source.indexOf('let timer = 0;')), context);
    const calendar = { name: 'calendar.ics', size: 100, text: () => new Promise(resolve => setTimeout(() => resolve('BEGIN:VCALENDAR\nEND:VCALENDAR'), 10)) };
    const notes = { name: 'notes.md', size: 50, text: async () => '## Pricing\nDecision: approve' };
    await handler({ preventDefault() {}, dataTransfer: { files: reverse ? [notes, calendar] : [calendar, notes] } });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(notesArea.value, '## Pricing\nDecision: approve');
    assert.equal(state.icsName, 'calendar.ics');
  }
});
