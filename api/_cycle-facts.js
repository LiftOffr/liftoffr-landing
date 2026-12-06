// Dated cycle facts for emails (added 2026-11-29).
//
// Underscore prefix = not a Vercel function (stays under the 12-function Hobby cap),
// same convention as _buy-plan.js.
//
// WHY THIS FILE EXISTS
// --------------------
// An email that quotes a price, a low or a moving average is stale a week after it
// is written, and a stale number costs more trust than no number. So every dated
// market fact the emails use lives here, in one place, with the date it was true.
// Readers call cycleNote() and render WITHOUT the block when it returns null.
// Nothing here is needed for an email to read correctly.
//
// HOW TO REFRESH (weekly, after Saturday's daily close)
//   1. Update asOf and the figures from public market data: Coinbase BTC-USD daily
//      closes in UTC, and the weekly averages worked from those closes.
//   2. Rewrite `note` in LiftOffr's own words: what price did, which level it lost
//      or held, where the last two cycles stood on the same day count. Dates and
//      numbers only. No forecast, no named analyst, no "should".
//   3. node --test scripts/test_cycle_facts.mjs
//
// Nothing in this file is a price target, and nothing in it is Torin's own plan.

export const CYCLE_FACTS = {
  asOf: "2026-12-05",
  top: { close: 124720, date: "2025-10-06" },
  lastClose: 43023,
  lowestClose: { price: 43023, date: "2026-12-05", day: 425 },
  lowestTrade: { price: 40811, date: "2026-12-05", day: 425 },
  note: [
    "Bitcoin closed 5 December at $43,023, from $59,316 on 28 November: 27% lower in a week.",
    "That is 66% below the October 2025 top close of $124,720, on day 425 after it.",
    "The lowest close of this cycle so far is $43,023 on 5 December (day 425); the lowest trade is $40,811 on 5 December (day 425).",
    "In the last two cycles the lowest close came on day 364 (2018) and day 378 (2022). This cycle is past both on day 425.",
  ],
};

// Facts older than this are not shown. Ten days covers one missed weekly refresh.
export const CYCLE_FACTS_MAX_AGE_DAYS = 10;

export function cycleFactsAgeDays(now = Date.now(), facts = CYCLE_FACTS) {
  const t = Date.parse(`${facts.asOf}T00:00:00Z`);
  return Number.isFinite(t) ? (now - t) / 86400000 : Infinity;
}

export function cycleFactsFresh(now = Date.now(), facts = CYCLE_FACTS, maxAgeDays = CYCLE_FACTS_MAX_AGE_DAYS) {
  const age = cycleFactsAgeDays(now, facts);
  return age >= 0 && age <= maxAgeDays && Array.isArray(facts.note) && facts.note.length > 0;
}

// "28 Nov 2026" from "2026-11-28". UTC, so a time zone never shifts the day.
export function cycleFactsDateLabel(facts = CYCLE_FACTS) {
  const d = new Date(`${facts.asOf}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// The block an email shows, or null when the facts are stale.
export function cycleNote(now = Date.now(), facts = CYCLE_FACTS) {
  if (!cycleFactsFresh(now, facts)) return null;
  return { asOfLabel: cycleFactsDateLabel(facts), lines: facts.note.slice(0, 4) };
}
