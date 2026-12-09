// Score-weighted DCA calculator (liftoffr.com/dca). Pure functions, no DOM, no
// network: the page (browser, as an ES module) and api/subscribe.js (the
// "email me my results" path) both import this file, so the numbers in the
// email are recomputed on the server from the same published history instead
// of trusting figures posted by the browser.
//
// Data: /dca/history.json, built by scripts/build_dca_history.mjs from CBBI's
// free public series with the same V7 weights as api/cycle-score.js. One point
// per month: the first daily reading of that month, [ "YYYY-MM", price, score ].
//
// The rule is published on the page in full. Both plans put the SAME cash in
// every month. Flat DCA spends it all. The Score-weighted plan spends the month's
// amount times the zone multiplier, never more than the cash it actually has;
// whatever it does not spend stays in a cash reserve for the cheaper months.
// So the comparison is budget-matched: no plan gets extra money.

export const ZONES = [
  // [min score, key, label, multiplier]
  [85, "exit", "Exit", 0],
  [70, "warning", "Warning", 0.5],
  [50, "mid-cycle", "Mid-cycle", 0.75],
  [30, "re-accumulation", "Re-accumulation", 1],
  [15, "accumulation", "Accumulation", 1.5],
  [-Infinity, "deep-accumulation", "Deep accumulation", 2],
];

export function zoneFor(score) {
  for (const z of ZONES) if (score >= z[0]) return { key: z[1], label: z[2], mult: z[3] };
  return null;
}

export const MIN_MONTHLY = 10;
export const MAX_MONTHLY = 100000;

export function validMonth(ym) {
  return typeof ym === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(ym);
}

// Amounts are whole cents everywhere, so the page and the email agree exactly.
export function cents(v) { return Math.round(Number(v) * 100) / 100; }

// points: [[ym, price, score], ...] ascending. endYM (optional) stops the run at
// that month, so a results link keeps showing the same window after new months
// are published. Returns null on bad input.
export function simulate(points, startYM, monthly, endYM) {
  if (!Array.isArray(points) || !validMonth(startYM)) return null;
  if (endYM != null && (!validMonth(endYM) || endYM < startYM)) return null;
  const amt = cents(monthly);
  if (!Number.isFinite(amt) || amt < MIN_MONTHLY || amt > MAX_MONTHLY) return null;
  const rows = points.filter((p) => Array.isArray(p) && p[0] >= startYM && (endYM == null || p[0] <= endYM) &&
    Number.isFinite(p[1]) && p[1] > 0 && Number.isFinite(p[2]));
  if (!rows.length) return null;

  let flatBtc = 0, flatSpent = 0;
  let wBtc = 0, wSpent = 0, cash = 0, contributed = 0;
  const series = [];
  for (const [ym, price, score] of rows) {
    contributed += amt;
    flatBtc += amt / price;
    flatSpent += amt;
    const z = zoneFor(score);
    cash += amt;
    const buy = Math.min(cash, amt * z.mult);
    if (buy > 0) { wBtc += buy / price; wSpent += buy; cash -= buy; }
    series.push({ ym, price, score, zone: z.key, flatBtc, wBtc, buy });
  }
  const last = rows[rows.length - 1];
  // Valuation uses the last price in the window (the latest published month
  // unless the window is pinned earlier). Cash held back counts at face value,
  // so the two plans are compared on everything the same budget is worth.
  const price = last[1];
  const priceDay = Number.isInteger(last[3]) && last[3] >= 1 && last[3] <= 31 ? last[3] : 1;
  return {
    start: rows[0][0],
    end: last[0],
    months: rows.length,
    monthly: amt,
    contributed,
    price,
    priceDay,
    flat: { btc: flatBtc, spent: flatSpent, avgCost: flatSpent / flatBtc, value: flatBtc * price, btcAll: flatBtc },
    weighted: {
      btc: wBtc,
      spent: wSpent,
      cash,
      avgCost: wBtc > 0 ? wSpent / wBtc : null,
      value: wBtc * price + cash,
      // BTC held if the cash held back bought at the valuation price.
      btcAll: wBtc + cash / price,
    },
    series,
  };
}

// Plain-English verdict shared by the page and the results email, so they
// always say the same thing. Returns { value, cost } sentences (no HTML).
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// The valuation date: prices are first-of-month readings, so say exactly which day.
export function valueDate(r) { return `${r.priceDay || 1} ${MON[Number(r.end.slice(5, 7)) - 1]} ${r.end.slice(0, 4)}`; }
// Total values in whole dollars, unless that would hide or blur the gap between
// the plans (small totals or a gap of a few dollars): then keep the cents.
export function valueAmt(r, v) {
  const fv = r.flat.value, wv = r.weighted.value;
  return (Math.min(fv, wv) < 1000 || Math.abs(wv - fv) < 50) ? Math.round(v * 100) / 100 : Math.round(v);
}

export function verdict(r, usd) {
  const fv = r.flat.value, wv = r.weighted.value;
  const dv = (wv - fv) / fv * 100;
  const f = (v) => usd(valueAmt(r, v));
  const value = Math.abs(dv) < 0.5
    ? `Both plans are worth about the same at the ${valueDate(r)} price: ${f(wv)} weighted, ${f(fv)} flat.`
    : `The Score-weighted plan is worth ${f(wv)} vs ${f(fv)} for flat DCA (${Math.abs(dv).toFixed(1)}% ${dv > 0 ? "more" : "less"}), counting BTC at the ${valueDate(r)} price plus cash held back.`;
  let cost;
  if (!r.weighted.avgCost) cost = "The Score never left the Exit zone in this window, so the weighted plan has not bought yet.";
  else {
    const d = (r.flat.avgCost - r.weighted.avgCost) / r.flat.avgCost * 100;
    cost = Math.abs(d) < 0.5 ? "Both plans paid about the same average price per BTC."
      : `It paid an average of ${Math.abs(d).toFixed(1)}% ${d > 0 ? "less" : "more"} per BTC than flat DCA.`;
  }
  return { value, cost, valuePct: Math.round(dv * 10) / 10 };
}
