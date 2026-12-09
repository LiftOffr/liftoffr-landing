import { enrollAudience, resendRequest } from "./_email-routing.js";
// Vercel serverless function: subscribe an email to Resend Audience +
// immediately send the consolidated magnet + Score welcome email.
//
// Replaces the prior Beehiiv-backed signup. All subscriber storage now lives
// in Resend Audiences; the weekly Score cron (cron-weekly-score.js) reads
// from the same audience so welcome + ongoing are unified.
//
// Env required:
//   RESEND_API_KEY        – sending key with audience + send scope
//   RESEND_AUDIENCE_ID    – the "LiftOffr Free" audience UUID
//
// Vercel auto-routes this file to /api/subscribe (Node serverless).

import crypto from "node:crypto";
import { validUnsubscribeToken, unsubscribeFromAudiences, unsubscribeHeaders } from "./_email-preferences.js";
import { disclosureHTML, disclosureText } from "./_disclosure.js";
import { sendFunnelEvent, isBot, countryFrom, mediumFrom, entryTag, PING_STEPS, ownOrigin, arrivalAllowed } from "./_funnel.js";
import { simulate, verdict, validMonth, cents, MIN_MONTHLY, MAX_MONTHLY } from "../js/dca-calc.js";
import DCA_HISTORY from "../js/dca-history.js";

export const config = { runtime: "nodejs" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FROM_ADDRESS = "Torin from LiftOffr <torin@liftoffr.com>";
const REPLY_TO     = "contact.liftoffr@gmail.com";

// Lead magnets — keyed by the `magnet` field the landing pages POST.
// RETIRED 20 Aug 2026 — the two old magnets, and why there is now only one.
//
// `cycle-top-checklist.pdf` taught "the 8 indicators I actually watch", listed
// CBBI as indicator #1, claimed "when 5 or more of these 8 flash TOP ZONE at
// once, the cycle is statistically near its peak", and carried the October 2025
// top call that commit 7d0b58c removed from every other surface.
//
// `bear-market-buy-zone.pdf` published a four-band ladder against the 200W MA as
// it stood in July 2026, a five-way capital split, retired Score band boundaries,
// and a hardcoded "It's at 26 right now". Its ladder did not match the nine-tier
// ladder the $29 plan sells, so a reader of both got two incompatible documents
// from the same person.
//
// The replacement deliberately contains NO trigger prices, allocations or budget
// figures. A free PDF with levels in it goes stale within weeks and competes with
// the paid plan; the levels are not the asset, the method is. If a laddered free
// magnet is ever wanted, the bands have to come from Torin — they are not mine to
// originate. Source: lead-magnet/READ-THE-CYCLE.md, rendered by
// scripts/render_plan_pdf.py with DOC=magnet.
const READ_THE_CYCLE = {
  eyebrow: "Welcome · Read the Cycle + Weekly Score",
  subject: "Read the Bitcoin cycle yourself + the Score you'll get every Sunday",
  itemTitle: "1. Read the Bitcoin Cycle Yourself:",
  itemTitleText: "1. READ THE BITCOIN CYCLE YOURSELF",
  pdfUrl: "https://liftoffr.com/lead-magnet/read-the-cycle.pdf?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=readcycle_link",
  howTo: "It has the nine weighted components, what each one read at every cycle turn since 2013, the divisor rule, and the ten-minute exercise that ends with you computing the Score yourself from free public data. It also walks through the six exit-zone transitions in twelve months. No trigger prices, no allocations, nothing that goes stale.",
  footerLine: "You subscribed to the free LiftOffr Score email.",
};

// Both keys resolve to the same document. `checklist` is kept as a key because it
// is the fallback for any POST that does not name a magnet, including stale forms
// still in the wild; it must never resolve to the retired checklist PDF again.
const MAGNETS = {
  checklist: READ_THE_CYCLE,
  buyzone: READ_THE_CYCLE,
};

// ── CYCLE MAP (magnet: "map") ───────────────────────────────────────────────
// The free one-page Bitcoin Cycle Map at /map (added 2026-11-10). Instagram's
// CYCLE keyword and the /bio link both land there. Day 0 delivers the map and
// names the Plan as the next step in one line, no price (added 2026-11-29; India
// links force INR). The full offer is on /map/thanks; the Course is in map emails 1-3
// (api/cron-welcome-followups.js). The Resend account is capped at 3 audiences,
// so map sign-ups stay in the Free audience and are marked with the contact
// property lead_magnet=map, which the follow-up cron reads.
const MAP_PDF = "https://liftoffr.com/lead-magnet/bitcoin-cycle-map.pdf?utm_source=resend&utm_medium=email&utm_campaign=map&utm_content=welcome_pdf";
const ML = (path, content) => `https://liftoffr.com${path}${path.includes("?") ? "&" : "?"}utm_source=resend&utm_medium=email&utm_campaign=map&utm_content=${content}`;

function mapWelcomeHTML({ score, zone }, inr = false) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only;supported-color-schemes:light only}</style></head><body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5;">
  <div style="background:#080808;padding:28px;text-align:center;">
    <div style="display:inline-block;background:#e63946;color:#fff;padding:5px 12px;border-radius:4px;font-family:Helvetica,sans-serif;font-style:italic;font-size:22px;font-weight:900;letter-spacing:-0.5px;">lift<span style="color:#000;">offr</span></div>
    <div style="margin-top:14px;color:#999;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;font-weight:700;">Your Bitcoin Cycle Map</div>
  </div>
  <div style="padding:32px 28px;color:#222;font-size:15px;line-height:1.7;">
    <p style="margin:0 0 16px;">Here's the map you asked for.</p>
    <p style="margin:0 0 20px;"><a href="${MAP_PDF}" style="background:#e63946;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;display:inline-block;font-weight:800;">Download the Cycle Map (PDF)</a></p>
    <p style="margin:0 0 16px;">One page: the four halving cycles, how long each took from halving to top and from top to low, and where the LiftOffr Score reads today. Two minutes to read, and you'll know where this cycle sits against every one before it.</p>
    <div style="background:#080808;color:#fff;border-radius:10px;padding:20px;margin:20px 0;text-align:center;">
      <div style="font-size:11px;color:#999;letter-spacing:1.5px;font-weight:700;text-transform:uppercase;">Today's Score</div>
      <div style="font-family:'JetBrains Mono',Menlo,monospace;font-size:52px;font-weight:700;line-height:1;letter-spacing:-2px;margin-top:8px;">${fmtScore(score)}</div>
      <div style="margin-top:8px;font-size:13px;font-weight:700;color:#e63946;letter-spacing:1.5px;text-transform:uppercase;">${zone || ""}</div>
    </div>
    <p style="margin:0 0 16px;">Every Sunday you'll get the Score in your inbox: the number, the band, and what that band has meant before. The live reading is always at <a href="${ML("/cycle", "welcome_cycle")}" style="color:#e63946;">liftoffr.com/cycle</a>, and the free Discord is at <a href="${ML("/ig-discord", "welcome_discord")}" style="color:#e63946;">liftoffr.com/ig-discord</a>.</p>
    <p style="margin:0 0 16px;">If you plan to buy while Bitcoin is down, the next step is the <a href="${ML("/plan", "welcome_plan")}${inr ? "&price=inr" : ""}" style="color:#e63946;">Bear Market Buy Plan</a>: one sitting to set your total, your schedule and the rule you follow if price keeps falling. One payment, 30-day refund.</p>
    <p style="margin:0 0 16px;">Tomorrow: the one habit that makes the map useful.</p>
    <p style="margin:24px 0 0;">— Torin</p>
  </div>
  <div style="padding:18px 28px;background:#fafafa;border-top:1px solid #eee;font-size:11px;color:#999;text-align:center;line-height:1.6;">
    ${disclosureHTML("You requested the free Bitcoin Cycle Map at liftoffr.com/map.")}
    <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#999;">Unsubscribe</a>
  </div>
</div></body></html>`;
}

// ── DCA CALCULATOR RESULTS (magnet: "dca") ─────────────────────────────────
// "Email me my results" on liftoffr.com/dca (added 2026-12-09). The browser
// sends only the start month and monthly amount; the numbers are recomputed
// here from the published /dca/history.json with the same module the page uses,
// so nothing the browser claims ends up in an email we send. Stays in the Free
// audience (Sunday Score); no lead_magnet marker, so follow-ups are the generic
// free sequence.
const DL = (path, content) => `https://liftoffr.com${path}${path.includes("?") ? "&" : "?"}utm_source=resend&utm_medium=email&utm_campaign=dca_calc&utm_content=${content}`;
const DCA_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dcaYm = (ym) => `${DCA_MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
// Whole dollars unless the figure has cents, so $10.50 plans don't show rounded totals.
const dcaUsd = (v) => `$${Math.abs(v - Math.round(v)) < 0.005 ? Math.round(v).toLocaleString("en-US") : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dcaBtc = (v) => (v >= 1 ? v.toFixed(4) : v >= 0.01 ? v.toFixed(5) : v.toFixed(6));

// Best-effort throttle for the results email: at most 3 delivered per address per
// server instance per 24 hours (failed attempts don't count). Addresses are kept only as salted hashes in this
// instance's memory and dropped when it shuts down. It cannot stop a determined
// sender across instances; it stops casual repeat-sending to one inbox.
const DCA_SALT = crypto.randomBytes(16).toString("hex");
const DCA_SENDS = new Map();
const dcaKey = (email) => crypto.createHash("sha256").update(DCA_SALT + email).digest("hex");
export function dcaSendAllowed(email, now = Date.now()) {
  const day = 24 * 60 * 60 * 1000;
  for (const [k, v] of DCA_SENDS) if (now - v[0] > day) DCA_SENDS.delete(k);
  const v = DCA_SENDS.get(dcaKey(email));
  return !v || v[1] < 3;
}
export function dcaSendRecord(email, now = Date.now()) {
  const k = dcaKey(email), v = DCA_SENDS.get(k) || [now, 0];
  DCA_SENDS.set(k, [v[0], v[1] + 1]);
}
export function dcaSendRelease(email) {
  const k = dcaKey(email), v = DCA_SENDS.get(k);
  if (v) { if (v[1] <= 1) DCA_SENDS.delete(k); else DCA_SENDS.set(k, [v[0], v[1] - 1]); }
}

export function dcaResults(start, monthly, h = DCA_HISTORY, end = null) {
  if (typeof start !== "string" || !validMonth(start)) return null;
  if (end != null && (typeof end !== "string" || !validMonth(end))) return null;
  const amt = cents(monthly);
  if (!Number.isFinite(amt) || amt < MIN_MONTHLY || amt > MAX_MONTHLY) return null;
  if (!h || !Array.isArray(h.points) || !/^\d{4}-\d{2}-\d{2}$/.test(String(h.asOf))) return null;
  const sim = simulate(h.points, start, amt, end);
  if (!sim) return null;
  // The amount rides in the fragment; the page reads it and strips it from the
  // address bar at once, before any consent-time page_location can carry it.
  // end= pins the window so the link still shows this exact backtest later.
  return { ...sim, asOf: h.asOf, link: `${DL(`/dca?start=${sim.start}&end=${sim.end}`, "results_link")}#amt=${amt}` };
}

function dcaLines(r) {
  if (!r) return null;
  const v = verdict(r, dcaUsd);
  const latest = r.end === DCA_HISTORY.points[DCA_HISTORY.points.length - 1][0];
  return {
    head: `${dcaUsd(r.monthly)} a month from ${dcaYm(r.start)} to ${dcaYm(r.end)} (${r.months} months, ${dcaUsd(r.contributed)} set aside)`,
    verdict: `${v.value} ${v.cost}`,
    valueNote: `Total value = BTC × ${dcaUsd(r.price)} (BTC price on 1 ${dcaYm(r.end)}, ${latest ? "the latest in the data" : "the end of this window"}) + cash held back.`,
    rows: [
      ["BTC stacked", `${dcaBtc(r.flat.btc)} BTC`, `${dcaBtc(r.weighted.btc)} BTC`],
      ["Average cost per BTC", dcaUsd(r.flat.avgCost), r.weighted.avgCost ? dcaUsd(r.weighted.avgCost) : "no buys yet"],
      ["Cash spent", dcaUsd(r.flat.spent), dcaUsd(r.weighted.spent)],
      ["Cash held back", "$0", dcaUsd(r.weighted.cash)],
      [latest ? "Total value today" : `Total value at ${dcaYm(r.end)}`, dcaUsd(Math.round(r.flat.value)), dcaUsd(Math.round(r.weighted.value))],
      [latest ? "If the held-back cash bought BTC today" : `If the held-back cash bought BTC in ${dcaYm(r.end)}`, "–", `${dcaBtc(r.weighted.btcAll)} BTC`],
    ],
  };
}

function dcaHTML(r) {
  const x = dcaLines(r);
  const table = x ? `
    <p style="margin:0 0 8px;font-weight:700;color:#080808;">${x.head}</p>
    <p style="margin:0 0 14px;">${x.verdict}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;margin:0 0 14px;">
      <tr><th style="text-align:left;padding:8px;border-bottom:2px solid #eee;"></th><th style="text-align:right;padding:8px;border-bottom:2px solid #eee;color:#555;">Flat DCA</th><th style="text-align:right;padding:8px;border-bottom:2px solid #eee;color:#16a34a;">Score-weighted</th></tr>
      ${x.rows.map(([k, a, b]) => `<tr><td style="padding:8px;border-bottom:1px solid #eee;">${k}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right;font-family:'JetBrains Mono',Menlo,monospace;">${a}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right;font-family:'JetBrains Mono',Menlo,monospace;font-weight:700;">${b}</td></tr>`).join("")}
    </table>
    <p style="margin:0 0 18px;font-size:13px;color:#777;">${x.valueNote} Hypothetical backtest, not financial advice. First-of-month buys at that day's price and Score; no fees or taxes. Score history through ${r.asOf}. <a href="${r.link}" style="color:#e63946;">Open these results on the site</a>.</p>`
    : `<p style="margin:0 0 18px;">Your results are one click away: <a href="${DL("/dca", "results_link")}" style="color:#e63946;">open the calculator</a>.</p>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only;supported-color-schemes:light only}</style></head><body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5;">
  <div style="background:#080808;padding:28px;text-align:center;">
    <div style="display:inline-block;background:#e63946;color:#fff;padding:5px 12px;border-radius:4px;font-family:Helvetica,sans-serif;font-style:italic;font-size:22px;font-weight:900;letter-spacing:-0.5px;">lift<span style="color:#000;">offr</span></div>
    <div style="margin-top:14px;color:#999;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;font-weight:700;">Your DCA backtest</div>
  </div>
  <div style="padding:32px 28px;color:#222;font-size:15px;line-height:1.7;">
    <p style="margin:0 0 16px;">Here are the results you ran on the LiftOffr DCA calculator.</p>
    ${table}
    <p style="margin:0 0 16px;">The rule: same cash set aside every month. The weighted plan buys 2× in deep accumulation, 1.5× in accumulation, 1× in re-accumulation, 0.75× mid-cycle, 0.5× in warning and nothing in the Exit zone, and keeps whatever it doesn't spend for the cheaper months.</p>
    <p style="margin:0 0 16px;">A calculator shows one rule on past data. If you plan to buy while Bitcoin is down, the <a href="${DL("/plan", "email_plan")}" style="color:#e63946;">Bear Market Buy Plan</a> walks you through writing your own rules: your total, your schedule and what you do if price keeps falling. $29 once, 30-day refund.</p>
    <p style="margin:0 0 16px;">Every Sunday you'll also get the Score: the number, the band, and what that band has meant before.</p>
    <p style="margin:24px 0 0;">— Torin</p>
  </div>
  <div style="padding:18px 28px;background:#fafafa;border-top:1px solid #eee;font-size:11px;color:#999;text-align:center;line-height:1.6;">
    ${disclosureHTML("You asked for your results from the free DCA calculator at liftoffr.com/dca.")}
    <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#999;">Unsubscribe</a>
  </div>
</div></body></html>`;
}

function dcaText(r) {
  const x = dcaLines(r);
  return [
    "Here are the results you ran on the LiftOffr DCA calculator.",
    "",
    ...(x ? [
      x.head, x.verdict, "",
      ...x.rows.map(([k, a, b]) => `${k}: flat ${a} | Score-weighted ${b}`), "",
      `${x.valueNote} Hypothetical backtest, not financial advice. First-of-month buys at that day's price and Score; no fees or taxes. Score history through ${r.asOf}.`,
      `Open these results on the site: ${r.link}`,
    ] : [`Open the calculator: ${DL("/dca", "results_link")}`]),
    "",
    "The rule: same cash set aside every month. The weighted plan buys 2x in deep accumulation, 1.5x in accumulation, 1x in re-accumulation, 0.75x mid-cycle, 0.5x in warning and nothing in the Exit zone, and keeps whatever it doesn't spend for the cheaper months.",
    "",
    `A calculator shows one rule on past data. The Bear Market Buy Plan walks you through writing your own rules: your total, your schedule and what you do if price keeps falling. $29 once, 30-day refund: ${DL("/plan", "email_plan")}`,
    "",
    "Every Sunday you'll also get the Score.",
    "",
    "— Torin",
    "",
    disclosureText("You asked for your results from the free DCA calculator at liftoffr.com/dca."),
  ].join("\n");
}

function mapWelcomeText({ score, zone }, inr = false) {
  return [
    "Here's the map you asked for.",
    "",
    `Download the Cycle Map (PDF): ${MAP_PDF}`,
    "",
    "One page: the four halving cycles, how long each took from halving to top and from top to low, and where the LiftOffr Score reads today. Two minutes to read, and you'll know where this cycle sits against every one before it.",
    "",
    `Today's Score: ${fmtScore(score)}${zone ? ` (${zone})` : ""}`,
    "",
    `Every Sunday you'll get the Score in your inbox. Live reading: ${ML("/cycle", "welcome_cycle")}`,
    `Free Discord: ${ML("/ig-discord", "welcome_discord")}`,
    "",
    `If you plan to buy while Bitcoin is down, the next step is the Bear Market Buy Plan: one sitting to set your total, your schedule and the rule you follow if price keeps falling. One payment, 30-day refund: ${ML("/plan", "welcome_plan")}${inr ? "&price=inr" : ""}`,
    "",
    "Tomorrow: the one habit that makes the map useful.",
    "",
    "— Torin",
    "",
    disclosureText("You requested the free Bitcoin Cycle Map at liftoffr.com/map."),
  ].join("\n");
}

// Mark the contact so the follow-up cron sends map emails 1-3 instead of the
// generic free sequence. Failure is logged, not fatal: the subscriber still gets
// the map, and the cron falls back to the generic sequence for them.
// country / map_variant / signup_medium (added 2026-11-11) feed the daily funnel
// report and let map emails show the INR Plan to India sign-ups.
async function markMapContact(email, apiKey, extra = {}) {
  const r = await resendRequest(`https://api.resend.com/contacts/${encodeURIComponent(email)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ properties: { lead_magnet: "map", ...extra } }),
  });
  if (!r.ok) throw new Error(`contact property update failed (${r.status})`);
}

// ── QUIZ (magnet: "quiz") ────────────────────────────────────────────────────
// The cycle-position quiz at /quiz is the single free step in front of the $29
// plan. Its result is a segment tag, and that tag is what makes the 7-email
// sequence in api/cron-welcome-followups.js segmented rather than a newsletter.
//
// This lives inside subscribe.js on purpose: the project is AT Vercel's
// 12-function cap (see CLAUDE.md), so the quiz must not add an endpoint.
//
// This is EMAIL 1 of the sequence (Day 0, "the result"). Emails 2–7 are fired
// by the daily follow-up cron off the contact's age, same as every other
// sequence in this repo.
const SEGMENTS = {
  "ROUNDTRIPPED": {
    "label": "Round-tripped",
    "oneLine": "you have experienced a cycle round trip",
    "angle": "Your answers point to a familiar problem: seeing a gain and then giving much of it back.   Try this before looking at another chart:  write down what evidence would make you review a decision, and what would not. Keep that note so you can compare your reasoning later."
  },
  "ACCUMULATING": {
    "label": "Accumulating",
    "oneLine": "you are building a Bitcoin position",
    "angle": "Your answers suggest you are building a position. A routine is easier to review when its assumptions are written down.   Try this:  finish the sentence “If the price never reaches the level I expected, I will review…” Name the assumption you would check before changing anything."
  },
  "SITTING": {
    "label": "Holding",
    "oneLine": "you are holding and considering your next step",
    "angle": "Your answers suggest you are holding while deciding what comes next. This quiz cannot tell you whether to buy, hold or sell.   Try this:  write one reason for your current decision and one piece of evidence that would make you review it. A price move and a changed assumption are not always the same thing."
  },
  "NEW": {
    "label": "Early",
    "oneLine": "you are getting familiar with Bitcoin cycle data",
    "angle": "You can explore the method before spending money. Start with the public Score, its explanation and the historical record.   Try this:  compare a model reading with what happened afterward."
  }
};

function normaliseSegment(raw) {
  const s = String(raw || "").toUpperCase().replace(/[^A-Z]/g, "");
  return SEGMENTS[s] ? s : null;
}

const L = (path, content) =>
  `https://liftoffr.com${path}?utm_source=resend&utm_medium=email&utm_campaign=quiz&utm_content=${content}`;

function quizHTML({ score, zone }, segKey) {
  const seg = SEGMENTS[segKey] || SEGMENTS.SITTING;
  const label = SEGMENTS[segKey] ? seg.label : "your cycle position";
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only;supported-color-schemes:light only}</style></head><body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5;">
  <div style="background:#080808;padding:28px;text-align:center;">
    <div style="display:inline-block;background:#e63946;color:#fff;padding:5px 12px;border-radius:4px;font-family:Helvetica,sans-serif;font-style:italic;font-size:22px;font-weight:900;letter-spacing:-0.5px;">lift<span style="color:#000;">offr</span></div>
    <div style="margin-top:14px;color:#999;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;font-weight:700;">Your cycle position</div>
  </div>
  <div style="padding:32px 28px;color:#222;font-size:15px;line-height:1.7;">
    <p style="margin:0 0 16px;">You came out as <strong style="color:#080808;">${label}</strong>.</p>
    <p style="margin:0 0 16px;">What that means in one line: ${seg.oneLine}.</p>
    <p style="margin:0 0 20px;color:#555;">${seg.angle}</p>

    <div style="background:#080808;color:#fff;border-radius:10px;padding:22px;margin:20px 0;text-align:center;">
      <div style="font-size:11px;color:#999;letter-spacing:1.5px;font-weight:700;text-transform:uppercase;">Today's Score</div>
      <div style="font-family:'JetBrains Mono',Menlo,monospace;font-size:56px;font-weight:700;line-height:1;letter-spacing:-2px;margin-top:8px;">${fmtScore(score)}</div>
      <div style="margin-top:8px;font-size:13px;font-weight:700;color:#e63946;letter-spacing:1.5px;text-transform:uppercase;">${zone}</div>
    </div>

    <p style="margin:0 0 16px;">Above 85 the model reads as exit territory. Below 15, deep accumulation. In between it has historically been least informative, which is where it sits most of the time and which is the part people find hardest.</p>

    <p style="margin:24px 0 10px;font-weight:700;color:#080808;">Three things, all free, no card:</p>
    <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:18px 20px;margin:0 0 18px;font-size:14px;line-height:1.8;color:#333;">
      <div><strong>The score</strong> — updated every morning, public, no account needed: <a href="${L("/cycle", "e1_cycle")}" style="color:#e63946;">liftoffr.com/cycle</a></div>
      <div><strong>The daily brief</strong> — 8am MT in the Discord: <a href="${L("/free", "e1_free")}" style="color:#e63946;">liftoffr.com/free</a></div>
      <div><strong>The receipts</strong> — every zone change the model has produced across fifteen years: <a href="${L("/receipts", "e1_receipts")}" style="color:#e63946;">liftoffr.com/receipts</a></div>
    </div>

    <p style="margin:0 0 16px;"><strong>Go look at the receipts page first.</strong> It's the best place to start.</p>
    <p style="margin:24px 0 0;">— Torin</p>
  </div>
  <div style="padding:0 28px 32px;">
    <a href="${L("/receipts", "e1_cta")}" style="display:block;background:#e63946;color:#fff;text-decoration:none;text-align:center;padding:14px;border-radius:8px;font-weight:800;font-size:15px;">Read the receipts →</a>
  </div>
  <div style="padding:18px 28px;background:#fafafa;border-top:1px solid #eee;font-size:11px;color:#999;text-align:center;line-height:1.6;">
    ${disclosureHTML("You took the cycle-position quiz at liftoffr.com/quiz.")}
    <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#999;">Unsubscribe</a>
  </div>
</div></body></html>`;
}

function quizText({ score, zone }, segKey) {
  const seg = SEGMENTS[segKey] || SEGMENTS.SITTING;
  const label = SEGMENTS[segKey] ? seg.label : "your cycle position";
  return [
    `You came out as ${label}.`,
    "",
    `What that means in one line: ${seg.oneLine}.`,
    "",
    seg.angle,
    "",
    `Today's Score: ${fmtScore(score)}${zone ? ` (${zone})` : ""}`,
    "",
    "Above 85 the model reads as exit territory. Below 15, deep accumulation. In between it has historically been least informative — where it sits most of the time, and the part people find hardest.",
    "",
    "THREE THINGS, ALL FREE, NO CARD:",
    `  The score, updated every morning: ${L("/cycle", "e1_cycle")}`,
    `  The daily brief, 8am MT in the Discord: ${L("/free", "e1_free")}`,
    `  The receipts — every zone change across fifteen years: ${L("/receipts", "e1_receipts")}`,
    "",
    "Go look at the receipts page first. It's the best place to start.",
    "",
    "— Torin",
    "",
    disclosureText("You took the cycle-position quiz at liftoffr.com/quiz."),
  ].join("\n");
}

function unsubUrl(email) {
  // No fallback: this HMAC signs unsubscribe tokens. It previously fell back to the
  // literal string "liftoffr", which would have made every token forgeable by anyone
  // who guessed the brand name. Fail loudly instead of signing with a known key.
  if (!process.env.CRON_SECRET) throw new Error("CRON_SECRET is not set — refusing to sign with a default");
  const t = crypto.createHmac("sha256", process.env.CRON_SECRET)
    .update((email || "").toLowerCase()).digest("hex").slice(0, 16);
  return `https://liftoffr.com/api/subscribe?u=1&e=${encodeURIComponent(email)}&t=${t}`;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return await new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
    req.on("error", () => resolve({}));
  });
}

function welcomeHTML({ score, zone, trendDelta7d, commentary }, m = MAGNETS.checklist) {
  const trendArrow = trendDelta7d > 0 ? "▲" : trendDelta7d < 0 ? "▼" : "◆";
  const trendStr = `${trendArrow} ${trendDelta7d >= 0 ? "+" : ""}${trendDelta7d} over last 7 days`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only;supported-color-schemes:light only}</style></head><body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5;">

  <div style="background:#080808;padding:32px 28px;text-align:center;">
    <div style="display:inline-block;background:#e63946;color:#fff;padding:5px 12px;border-radius:4px;font-family:Helvetica,sans-serif;font-style:italic;font-size:22px;font-weight:900;letter-spacing:-0.5px;">lift<span style="color:#000;">offr</span></div>
    <div style="margin-top:18px;color:#999;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;font-weight:700;">${m.eyebrow}</div>
  </div>

  <div style="padding:32px 28px;color:#222;font-size:15px;line-height:1.6;">
    <p style="margin:0 0 18px;">Hey,</p>
    <p style="margin:0 0 18px;">Two things in this email — the download you asked for, and a quick heads-up about what'll show up in your inbox every Sunday from now on.</p>

    <p style="margin:24px 0 8px;font-weight:700;color:#080808;">${m.itemTitle}</p>
    <p style="margin:0 0 18px;"><a href="${m.pdfUrl}" style="background:#e63946;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;display:inline-block;font-weight:800;">👉 Download the PDF</a></p>
    <p style="margin:0 0 18px;color:#555;">${m.howTo}</p>

    <p style="margin:32px 0 8px;font-weight:700;color:#080808;">2. The LiftOffr Score — every Sunday morning:</p>
    <p style="margin:0 0 14px;">Reading all nine components yourself takes ~15 min a week — the PDF above shows you exactly how. The LiftOffr Score does it for you: a single 0–100 number that weights all nine into one read, published with its weights so you can check it.</p>

    <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:18px 20px;margin:16px 0;font-size:14px;color:#333;line-height:1.5;">
      <div><strong>85+</strong> → exit zone. Every cycle top since 2013 printed in this band.</div>
      <div><strong>70–85</strong> → warning. Has preceded exit-zone readings, though not every time.</div>
      <div><strong>50–70</strong> → mid-cycle. Historically the least informative band.</div>
      <div><strong>30–50</strong> → re-accumulation. Has resolved upward more often than not at 180 days.</div>
      <div><strong>15–30</strong> → accumulation. Among the lower readings in a cycle.</div>
      <div><strong>Below 15</strong> → deep accumulation. The lowest band the Score produces.</div>
    </div>

    <div style="background:#080808;color:#fff;border-radius:10px;padding:22px;margin:20px 0;text-align:center;">
      <div style="font-size:11px;color:#999;letter-spacing:1.5px;font-weight:700;text-transform:uppercase;">This week's Score</div>
      <div style="font-family:'JetBrains Mono',Menlo,monospace;font-size:64px;font-weight:700;line-height:1;letter-spacing:-2px;margin-top:8px;">${fmtScore(score)}</div>
      <div style="margin-top:8px;font-size:13px;font-weight:700;color:#e63946;letter-spacing:1.5px;text-transform:uppercase;">${zone}</div>
      <div style="margin-top:6px;font-family:'JetBrains Mono',Menlo,monospace;font-size:12px;color:#888;">${trendStr}</div>
      <p style="margin-top:14px;font-size:14px;color:#ccc;font-style:italic;line-height:1.5;">${commentary}</p>
    </div>

    <p style="margin:18px 0;">You'll get a fresh read every Sunday morning. No fluff, no charts to interpret, no Twitter takes. Just the number, the zone, and what the record says that band has meant before. What you do with it is yours.</p>

    <p style="margin:28px 0 10px;color:#555;"><strong style="color:#080808;">Why I built this:</strong></p>
    <p style="margin:0 0 18px;color:#555;">Through 2021 and 2022 I watched friends ride BTC from $20k → $69k → $16k. Round trip. Zero profit. They didn't have a system — they had hopium. A number you can recompute yourself, with every signal dated in public, is the thing I wish I'd had then.</p>

    <p style="margin:24px 0 0;">See you Sunday.</p>
    <p style="margin:6px 0 0;color:#555;">— Torin<br/><em style="color:#999;">Founder, LiftOffr</em></p>
  </div>

  <div style="padding:0 28px 28px;">
    <a href="https://liftoffr.com/cycle?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=dashboard_cta" style="display:block;background:#e63946;color:#fff;text-decoration:none;text-align:center;padding:14px;border-radius:8px;font-weight:800;font-size:15px;">See the live Score dashboard →</a>
  </div>

  <div style="padding:18px 28px;background:#fafafa;border-top:1px solid #eee;font-size:11px;color:#999;text-align:center;line-height:1.6;">
    ${disclosureHTML(m.footerLine)}
    <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#999;">Unsubscribe</a>
  </div>

</div>
</body></html>`;
}

function welcomeText({ score, zone, trendDelta7d, commentary }, m = MAGNETS.checklist) {
  return [
    "Hey,",
    "",
    "Two things in this email — the download you asked for, and a quick heads-up about what'll show up in your inbox every Sunday from now on.",
    "",
    m.itemTitleText,
    m.pdfUrl,
    "",
    m.howTo,
    "",
    "2. THE LIFTOFFR SCORE — EVERY SUNDAY MORNING",
    "",
    "Reading all nine components yourself takes ~15 min a week - the PDF above shows you how. The Score does it for you: a 0-100 number weighting all nine, published with its weights so you can check it.",
    "",
    "  85+    -> exit zone. Every cycle top since 2013 printed in this band.",
    "  70-85  -> warning. Has preceded exit-zone readings, though not every time.",
    "  50-70  -> mid-cycle. Historically the least informative band.",
    "  30-50  -> re-accumulation. Has resolved upward more often than not at 180 days.",
    "  15-30  -> accumulation. Among the lower readings in a cycle.",
    "  <15    -> deep accumulation. The lowest band the Score produces.",
    "",
    `This week's Score: ${fmtScore(score)}${zone ? ` (${zone})` : ""}${typeof score === "number" ? ` ${trendDelta7d >= 0 ? "+" : ""}${trendDelta7d} 7d` : ""}`,
    commentary,
    "",
    "You'll get a fresh read every Sunday. No fluff. Just the number, the zone, and what the record says that band has meant before. What you do with it is yours.",
    "",
    "Why I built this: through 2021 and 2022 I watched friends ride BTC from $20k -> $69k -> $16k. Round trip. Zero profit. A number you can recompute yourself, with every signal dated in public, is the thing I wish I'd had then.",
    "",
    "See you Sunday.",
    "— Torin",
    "Founder, LiftOffr",
    "",
    "Live Score dashboard: https://liftoffr.com/cycle?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=dashboard_cta",
    "",
    disclosureText(m.footerLine),
  ].join("\n");
}

// Renders the Score for an email. The upstream fetch can fail, and the fallback
// deliberately no longer invents a reading of 50 — a fabricated number in an email
// that says "Today's Score" is exactly the thing this site exists not to do.
function fmtScore(v) { return typeof v === "number" ? v.toFixed(1) : "unavailable"; }

async function fetchScore(baseUrl) {
  try {
    const r = await fetch(`${baseUrl}/api/cycle-score`);
    if (!r.ok) throw new Error(`upstream ${r.status}`);
    return r.json();
  } catch {
    return { score: null, zone: null, trendDelta7d: 0, commentary: "Live Score unavailable right now — see liftoffr.com/score for the current reading." };
  }
}

// ── Unsubscribe (folded in here to stay under Vercel's 12-function cap) ──
// One-click (RFC 8058): email footers + List-Unsubscribe headers point to
// /api/subscribe?u=1&e=<email>&t=<token>. POST = silent one-click; GET = page.
function unsubPage(msg) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>LiftOffr</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;background:#060910;color:#e9eef7;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;margin:0"><div style="max-width:440px;padding:30px"><div style="font-weight:900;font-size:22px;font-style:italic;letter-spacing:-.5px">lift<span style="color:#e63946">offr</span></div><p style="margin-top:20px;font-size:15px;line-height:1.65;color:#c9d2e3">${msg}</p></div></body></html>`;
}

export default async function handler(req, res) {
  // Signed GET footer links and RFC 8058 one-click POST share the same checks.
  const uq = new URL(req.url, "http://localhost").searchParams;
  if (uq.get("u") === "1") {
    const isPost = req.method === "POST";
    const reply = (status, message) => {
      if (isPost) return res.status(status).json({ ok: status === 200, message });
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(status).send(unsubPage(message));
    };
    if (!isPost && req.method !== "GET") {
      res.setHeader("Allow", "GET, POST");
      return reply(405, "Method not allowed");
    }
    if (!process.env.CRON_SECRET) return reply(503, "Email preferences are temporarily unavailable. Please try again shortly.");
    const email = (uq.get("e") || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email) || !validUnsubscribeToken(email, uq.get("t"), process.env.CRON_SECRET)) {
      return reply(400, "That unsubscribe link is incomplete or invalid. Use the link in your latest email, or reply and I'll remove you manually.");
    }
    try {
      await unsubscribeFromAudiences(email, process.env);
      return reply(200, "You're unsubscribed from LiftOffr emails. Changed your mind? Reply to any past email.");
    } catch (error) {
      console.error("subscribe: unsubscribe update failed", error.message);
      return reply(502, "We couldn't finish updating your email preferences. Please try this link again shortly, or reply to an email for help.");
    }
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = await readJsonBody(req);

  // Anonymous funnel count (api/_funnel.js). Lives here because the project is
  // at Vercel's 12-function cap. Always 204, never an error the page could see.
  if (typeof body.ping === "string") {
    if (PING_STEPS.has(body.ping) && !isBot(req.headers["user-agent"]) && (body.ping !== "entry" || (ownOrigin(req.headers) && arrivalAllowed(req.headers)))) {
      const variant = body.ping === "entry" ? entryTag({ source: body.s, medium: body.m, content: body.c, referrer: body.r }) : body.v;
      await sendFunnelEvent({ step: body.ping, variant, medium: body.m, page: body.p, country: countryFrom(req) });
    }
    return res.status(204).end();
  }

  const apiKey = process.env.RESEND_API_KEY;
  const audId = process.env.RESEND_AUDIENCE_ID;
  if (!apiKey || !audId) {
    console.error("subscribe: missing RESEND_API_KEY or RESEND_AUDIENCE_ID");
    return res.status(500).json({ error: "Server misconfigured" });
  }

  const email = (body.email || "").trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: "Invalid email" });
  }

  const utm_source = (body.utm_source || "liftoffr").slice(0, 80);
  const utm_medium = (body.utm_medium || "site").slice(0, 80);
  const utm_campaign = (body.utm_campaign || "checklist").slice(0, 80);
  const utm_content = (body.utm_content || "").slice(0, 80);

  // DCA results email: checked before anyone is enrolled. Only our own pages may
  // ask for it, and the inputs must produce a real backtest, or nothing is sent.
  const isDca = body.magnet === "dca";
  const dca = isDca ? dcaResults(body.dca_start, body.dca_monthly, DCA_HISTORY, body.dca_end || null) : null;
  if (isDca && !ownOrigin(req.headers) && !String(req.headers.origin || "").endsWith("-liftoffrs-projects.vercel.app")) {
    return res.status(403).json({ error: "Forbidden" });
  }
  if (isDca && !dca) return res.status(400).json({ error: "Invalid calculator inputs" });
  // Check and reserve with no await in between, so concurrent requests can't all
  // pass; the slot is given back if the email doesn't go out (finally, below).
  if (isDca && !dcaSendAllowed(email)) {
    return res.status(429).json({ error: "We've already sent results to that address. Check your inbox." });
  }
  let dcaHeld = false, dcaSent = false;
  if (isDca) { dcaSendRecord(email); dcaHeld = true; }

  try {
    // Step 1 — add to Resend audience (idempotent: returns existing on dupe)
    let contactData;
    try {
      contactData = await enrollAudience(audId, email, apiKey);
    } catch {
      return res.status(502).json({ error: "Subscription failed. Please try again." });
    }

    // Step 2 — fetch current Score for personalization
    const host = req.headers["x-forwarded-host"] || req.headers["host"];
    const proto = req.headers["x-forwarded-proto"] || "https";
    const baseUrl = `${proto}://${host}`;
    // The DCA email uses only the shipped history, so it doesn't wait on the Score.
    const score = isDca ? null : await fetchScore(baseUrl);

    // Step 3 — send Welcome email immediately (magnet-aware)
    // The quiz takes its own branch: different email, and it carries a segment
    // tag that the follow-up cron reads to pick emails 2-7.
    const isQuiz = body.magnet === "quiz";
    const isMap = !isQuiz && body.magnet === "map";
    const segmentKey = isQuiz ? normaliseSegment(body.segment) : null;
    const magnetKey = isQuiz ? "quiz" : isMap ? "map" : isDca ? "dca" : body.magnet === "buyzone" ? "buyzone" : "checklist";
    const magnet = MAGNETS[magnetKey] || MAGNETS.checklist;
    const subject = isQuiz ? "your cycle position" : isMap ? "Your Bitcoin Cycle Map" : isDca ? "Your DCA backtest results" : magnet.subject;
    if (isMap) {
      const country = countryFrom(req);
      const variant = body.v === "a" || body.v === "b" ? body.v : "x";
      try { await markMapContact(email, apiKey, { country: country || "unknown", map_variant: variant, signup_medium: mediumFrom(utm_medium) }); }
      catch (e) { console.error("subscribe: map marker failed", e.message); }
      await sendFunnelEvent({ step: "map_signup", variant, medium: utm_medium, page: "/map", country });
    }
    const uu = unsubUrl(email);

    // Segment routing. Each quiz segment can have its own Resend audience so the
    // sequence can address them separately; until those audiences exist in the
    // Resend dashboard the contact simply stays in the main free audience and
    // the segment travels as a Resend tag instead. See QUIZ_SETUP.md — this is
    // deliberately a no-op rather than an error when unconfigured, so nothing
    // in the live account has to change for the quiz to work.
    if (isQuiz && segmentKey) {
      const segAud = process.env[`RESEND_QUIZ_AUDIENCE_${segmentKey}`] || process.env.RESEND_QUIZ_AUDIENCE_ID;
      if (segAud) {
        try {
          await enrollAudience(segAud, email, apiKey);
        } catch (e) {
          return res.status(502).json({error:"We could not finish enrolling you. Please try again.", subscribed:true});
        }
      }
    }
    const sendRes = await resendRequest("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "liftoffr-subscribe/1.0",
      },
      body: JSON.stringify({
        from: FROM_ADDRESS,
      headers: unsubscribeHeaders(uu),
        to: [email],
        reply_to: REPLY_TO,
        subject,
        text: (isQuiz ? quizText(score, segmentKey) : isDca ? dcaText(dca) : isMap ? mapWelcomeText(score, countryFrom(req) === "IN") : welcomeText(score, magnet) || "") + `\n\nUnsubscribe: ${uu}`,
        html: (isQuiz ? quizHTML(score, segmentKey) : isDca ? dcaHTML(dca) : isMap ? mapWelcomeHTML(score, countryFrom(req) === "IN") : welcomeHTML(score, magnet)).replace(/\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/g, uu),
        tags: [
          { name: "campaign", value: isQuiz ? "quiz" : isMap ? "map" : isDca ? "dca_calc" : "welcome" },
          { name: "magnet", value: magnetKey },
          { name: "segment", value: segmentKey || "none" },
          { name: "utm_source", value: utm_source },
          { name: "utm_medium", value: utm_medium },
          { name: "utm_campaign", value: utm_campaign },
          { name: "utm_content", value: utm_content || "default" },
        ],
      }),
    });
    const sendData = await sendRes.json().catch(() => ({}));
    if (!sendRes.ok) {
      console.error("subscribe: resend send error", sendRes.status, sendData);
      return res.status(502).json({ error: "Welcome email failed", subscribed: true });
    }
    dcaSent = true;

    return res.status(200).json({
      ok: true,
      contact_id: contactData?.id || null,
      email_id: sendData?.id || null,
    });
  } catch (err) {
    console.error("subscribe: handler exception", err);
    return res.status(500).json({ error: "Internal error" });
  } finally {
    if (dcaHeld && !dcaSent) dcaSendRelease(email);
  }
}
