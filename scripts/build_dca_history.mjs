#!/usr/bin/env node
// Builds dca/history.json for the /dca calculator: one point per month since
// Jan 2012, [ "YYYY-MM", BTC price, LiftOffr Score ], taken on the first day of
// the month that has a price and at least one Score component.
//
// The Score is computed exactly as api/cycle-score.js does it: CBBI's free
// public components, V7 weights, a component with no reading that day is
// excluded and the divisor renormalises, clamp 0-100, one decimal.
//
//   node scripts/build_dca_history.mjs            # fetch CBBI live
//   node scripts/build_dca_history.mjs cbbi.json  # from a saved copy
//
// Re-run whenever the page should show newer months; it only ever appends data
// (CBBI can restate old values, which this would pick up too, and that is fine:
// the page always shows the current published history).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const CBBI_URL = "https://colintalkscrypto.com/cbbi/data/latest.json";
export const WEIGHTS = {
  RHODL: 0.20, Puell: 0.20, Trolololo: 0.15, MVRV: 0.15, PiCycle: 0.10,
  "2YMA": 0.05, ReserveRisk: 0.05, Woobull: 0.05, RUPL: 0.05,
};
const START = "2012-01";

const isReading = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

export function scoreOn(data, ts) {
  let sum = 0, used = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) {
    const v = data[k]?.[ts];
    if (!isReading(v)) continue;
    sum += Math.max(0, Math.min(100, Number(v) * 100)) * w;
    used += w;
  }
  return used ? Math.round((sum / used) * 10) / 10 : null;
}

export function monthly(data) {
  const ts = Object.keys(data.Price || {}).sort((a, b) => Number(a) - Number(b));
  const out = [];
  let lastYm = null;
  for (const t of ts) {
    const ym = new Date(Number(t) * 1000).toISOString().slice(0, 7);
    if (ym < START || ym === lastYm) continue;
    const price = data.Price[t];
    if (!isReading(price) || Number(price) <= 0) continue;
    const s = scoreOn(data, t);
    if (s === null) continue;
    out.push([ym, Math.round(Number(price) * 100) / 100, s]);
    lastYm = ym;
  }
  const lastTs = ts[ts.length - 1];
  return { asOf: new Date(Number(lastTs) * 1000).toISOString().slice(0, 10), points: out };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const src = process.argv[2];
  const data = src ? JSON.parse(readFileSync(src, "utf8"))
    : await (await fetch(CBBI_URL, { headers: { Accept: "application/json" } })).json();
  const { asOf, points } = monthly(data);
  if (points.length < 120) throw new Error(`only ${points.length} monthly points; refusing to write`);
  const out = {
    note: "LiftOffr Score history, monthly (first reading of each month). Source: CBBI public data, V7 weights. Hypothetical backtest input, not financial advice.",
    asOf,
    points,
  };
  const dest = join(dirname(fileURLToPath(import.meta.url)), "..", "dca", "history.json");
  writeFileSync(dest, JSON.stringify(out) + "\n");
  console.log(`wrote ${points.length} points ${points[0][0]}..${points[points.length - 1][0]} (data as of ${asOf}) -> ${dest}`);
}
