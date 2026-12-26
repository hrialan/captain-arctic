import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCalendar } from '../scripts/expeditions.mjs';

const row = (start, back, title, place) => `<li class="expedition-row x" data-start="${start}"><span>Return on <strong>${back}</strong></span>
  <a class="h4 expedition-row__link" href="#">${title}</a> <span class="c3">${place}</span></li>`;

test('reads the calendar of SELAR', () => {
  assert.deepEqual(parseCalendar(row('2027-03-26', '3 Apr', 'RISE OF THE WHITE KINGDOM', 'Longyearbyen, Svalbard') + row('2027-12-28', '4 Jan', 'Ski &amp; Sail', 'Tromsö, Norway')), [
    { start: '2027-03-26', end: '2027-04-03', place: 'Longyearbyen', title: 'Rise of the white kingdom' },
    { start: '2027-12-28', end: '2028-01-04', place: 'Tromsø', title: 'Ski & Sail' },
  ]);
  assert.deepEqual(parseCalendar('<html></html>'), []);
});

test('the expedition file is complete and in order', () => {
  const { items } = JSON.parse(readFileSync(new URL('../docs/data/expeditions.json', import.meta.url)));
  for (const e of items) {
    assert.match(e.start, /^\d{4}-\d\d-\d\d$/);
    assert.ok(e.end > e.start && e.place && e.fr && e.en);
  }
  assert.deepEqual(items.map((e) => e.start), items.map((e) => e.start).toSorted());
});
