// api/_cycle-facts.js: the dated market facts the emails quote. Fixtures only.
import test from 'node:test'; import assert from 'node:assert/strict';
import { CYCLE_FACTS, cycleNote, cycleFactsDateLabel, CYCLE_FACTS_MAX_AGE_DAYS } from '../api/_cycle-facts.js';

const DAY = 86400000, at = (iso) => Date.parse(iso);
const sample = { asOf: '2026-11-28', note: ['A.', 'B.'] };

test('facts show while fresh and disappear once stale', () => {
  assert.deepEqual(cycleNote(at('2026-11-29T15:00:00Z'), sample), { asOfLabel: '28 Nov 2026', lines: ['A.', 'B.'] });
  assert.equal(cycleNote(at('2026-11-28T00:00:00Z') + (CYCLE_FACTS_MAX_AGE_DAYS + 0.01) * DAY, sample), null);
  assert.equal(cycleNote(at('2026-11-27T00:00:00Z'), sample), null, 'a date in the future is not shown');
  assert.equal(cycleNote(at('2026-11-29T00:00:00Z'), { asOf: 'nonsense', note: ['A.'] }), null);
  assert.equal(cycleNote(at('2026-11-29T00:00:00Z'), { asOf: '2026-11-28', note: [] }), null);
});

test('date label is day, month, year in UTC', () => {
  assert.equal(cycleFactsDateLabel(sample), '28 Nov 2026');
});

test('the live facts are well formed and stay inside the content rules', () => {
  assert.match(CYCLE_FACTS.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(CYCLE_FACTS.note) && CYCLE_FACTS.note.length >= 1 && CYCLE_FACTS.note.length <= 4);
  for (const line of CYCLE_FACTS.note) {
    assert.ok(line.length <= 260, 'a sentence or two per line');
    assert.doesNotMatch(line, /\b(will|should|expect|target|forecast|predict|guarantee)\w*\b/i, 'dates and numbers only, no forecast');
    assert.doesNotMatch(line, /cowen|not financial advice|₹/i);
    assert.doesNotMatch(line, /[<>]/, 'plain text only: these lines go into HTML as written');
  }
  assert.ok(CYCLE_FACTS.lowestTrade.price <= CYCLE_FACTS.lowestClose.price);
  assert.ok(CYCLE_FACTS.lastClose < CYCLE_FACTS.top.close);
});
