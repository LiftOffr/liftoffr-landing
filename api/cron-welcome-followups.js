import { listAudienceContacts, quizBuckets, quizEligible, emailKey, resendRequest, parseResendTime } from "./_email-routing.js";
import { planAccessEmail } from "./_plan-fulfillment.js";
import { PLAN_EDITIONS } from "./_plan-credit.js";
import { unsubscribeHeaders } from "./_email-preferences.js";
import { cycleNote } from "./_cycle-facts.js";
// Welcome sequence follow-up cron — Day 3 and Day 7 emails.
//
// Vercel cron config (vercel.json) calls this DAILY (Hobby plan: 1 run/day). We compute each contact's
// age from their Resend audience `created_at` timestamp and fire the right
// follow-up at the right window:
//
//   • Age 3.0 – 4.0 days  → Email 2 ("How to actually use the Score")
//   • Age 7.0 – 8.0 days  → Email 3 ("Last welcome — Founder pitch")
//
// Dedupe via Resend's `Idempotency-Key` header — same key on repeat calls is
// a no-op, so a contact in a 24h window only gets the email once even if the
// cron retries.
//
// Env required:
//   CRON_SECRET           — Vercel cron auth header
//   RESEND_API_KEY        — Resend sending key
//   RESEND_AUDIENCE_ID    — LiftOffr Free audience UUID

import crypto from "node:crypto";
import { disclosureHTML, disclosureText } from "./_disclosure.js";
import { dcaForDate, DCA_MODE, DCA_HORIZON_END } from "./_buy-plan.js";
import { postToChannel, sendOwnerDM, AUTO_BUY_LOG_CHANNEL } from "./_alerts.js";

export const config = { runtime: "nodejs" };

const FROM_ADDRESS = "Torin from LiftOffr <torin@liftoffr.com>";
const REPLY_TO     = "contact.liftoffr@gmail.com";

function unsubUrl(email) {
  // No fallback: this HMAC signs unsubscribe tokens. It previously fell back to the
  // literal string "liftoffr", which would have made every token forgeable by anyone
  // who guessed the brand name. Fail loudly instead of signing with a known key.
  if (!process.env.CRON_SECRET) throw new Error("CRON_SECRET is not set — refusing to sign with a default");
  const t = crypto.createHmac("sha256", process.env.CRON_SECRET)
    .update((email || "").toLowerCase()).digest("hex").slice(0, 16);
  return `https://liftoffr.com/api/subscribe?u=1&e=${encodeURIComponent(email)}&t=${t}`;
}

const SUBJECT_QW = "See today's Bitcoin cycle Score in 10 seconds";
const SUBJECT_E2 = "the six times it crossed, and the three that meant nothing";
const SUBJECT_PROOF = "pick any date since 2011. you'll get my number";
// Was: "7 days of the full system — free, no card (last welcome email)" — a
// leftover from the 7-day trial, which was retired 2026-08-02. The body pitches
// the $29 plan and has never mentioned a trial; the subject was promising a
// product that no longer exists.
const SUBJECT_E3 = "The shortcut, if you want it (last welcome email)";
const SUBJECT_REENGAGE = "what the score's band has meant at every turn since 2011";
// D18 subject carries the live number when the Score fetch worked.
function reengageSubject(sc) {
  const b = reengageBand(sc);
  return b ? `the score is ${b.score} now. here's what that band has meant` : SUBJECT_REENGAGE;
}

// ── Plan-buyer sequence (LIFTOFFR_MASTER_PLAN.md §5) ──
// Audience: Resend "LiftOffr Plan Buyers", populated by api/whop-webhook.js on
// the $29 purchase.
//
// STATUS, verified against Vercel 2026-08-20: RESEND_PLAN_AUDIENCE_ID IS SET in
// Production (added ~2 Aug 2026). This sequence is LIVE, not dormant. This comment
// previously read "dormant until RESEND_PLAN_AUDIENCE_ID is set", which was true
// when written and has been wrong for weeks -- it is why more than one person has
// believed $29 buyers were getting no onboarding at all. If the flag changes,
// change this paragraph in the same commit.
//
// Sending is age-banded: ageDays(contact.created_at) must fall inside one of the
// six one-day windows below, so enabling the flag on an audience full of older
// contacts does NOT blast them -- anyone outside a window is skipped. Sends carry
// an idempotencyKey of plan-<step>-<contactId>. Resend retains keys for 24 hours;
// this is retry protection within that window, not permanent delivery storage.
//
// Shape, and the reason for it: D0, D1 and D3 are pure delivery with zero pitch.
// You earn the right to pitch by making the thing work first; a buyer who gets
// upsold in the receipt email learns the $29 was the bait.
//
// RESTRUCTURED 2026-08-20. D3 used to open the System pitch, which broke the rule
// this comment states. The first mention of anything paid now sits at D7, after a
// week of delivery. D3 became the whipsaw email -- the six exit-threshold crossings
// between Nov 2024 and Oct 2025 -- because a buyer who discovers that on their own
// feels misled, and a buyer who is told it on day three has been inoculated against
// every future whipsaw. It is the single most trust-building thing in the sequence
// and it costs nothing to send. Do not move a pitch earlier than D7.
const PSUBJECT_0  = "Your LiftOffr Plan is ready";
const PSUBJECT_1  = "Start with tier 1 of your worksheet";
const PSUBJECT_3  = "the six times my own model flipped";
const PSUBJECT_7  = "The 2022 round-trip that built this — and the receipts since";
const PSUBJECT_14 = "Two things before I stop";
// Review request, D+21. Deliberately AFTER the last sales email so the ask is
// never bundled with a pitch. Asked of EVERY buyer, not a filtered happy subset
// — selectively soliciting positive reviews is the 16 CFR 255 problem that took
// the unattributed testimonials off /playbook. No incentive is offered, because
// an incentive conditioned on sentiment is the same problem wearing a hat.
const PSUBJECT_21 = "three weeks in — worth it or not?";

// Plan edition for the credit line in p7/p14. Amounts come from PLAN_EDITIONS
// (api/_plan-credit.js), the same table the credit code is issued from. The
// Plan Buyers contact carries no edition today, so this reads a plan_edition
// property if one exists, else the sign-up country (as map emails do). With
// neither, the line names both editions instead of guessing.
const USD_CREDIT = PLAN_EDITIONS.plan_MntgjXJaQnGsW.creditUsd;
const INR_CREDIT = PLAN_EDITIONS.plan_5oqMUKkQjazTX.creditUsd;
export function planEdition({ planEdition: pe = null, country = null } = {}) {
  const v = String(pe || "").toLowerCase();
  const inr = v === "inr" || v === "plan_5oqmukkqjaztx" ? true
    : v === "usd" || v === "plan_mntgjxjaqngsw" ? false
    : country === "IN" ? true : country && country !== "unknown" ? false : null;
  if (inr === true) return { edition: "inr", counts: `your Plan's $${INR_CREDIT} credit counts toward it`, still: `your Plan's $${INR_CREDIT} credit still applies` };
  if (inr === false) return { edition: "usd", counts: `your $${USD_CREDIT} counts toward it`, still: `your $${USD_CREDIT} still credits toward it` };
  const both = `($${USD_CREDIT} for the USD edition, $${INR_CREDIT} for the INR edition)`;
  return { edition: null, counts: `your Plan purchase credits toward it ${both}`, still: `your Plan purchase still credits toward it ${both}` };
}
async function planContactEdition(contactId) {
  const r = await resendRequest(`https://api.resend.com/contacts/${encodeURIComponent(contactId)}`, {
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, Accept: "application/json" },
  });
  if (!r.ok) throw new Error(`contact read failed (${r.status})`);
  const c = await r.json();
  return planEdition({ planEdition: c?.properties?.plan_edition?.value || null, country: c?.properties?.country?.value || null });
}

function planShell(eyebrow, bodyHTML, ctaText, ctaHref) {
  return trialShell(eyebrow, bodyHTML, ctaText, ctaHref);
}

// Kept for the authenticated email preview; delivery runs in the durable worker.
function plan0HTML() { return planAccessEmail().html; }
function plan0Text() { return planAccessEmail().text; }

function plan1HTML() {
  return planShell("Plan · Day 1",
    `<p style="margin:0 0 16px;">Best way into the document: fill in tier 1 of the worksheet. That's the first limit row, order A on the execution sheet in section 5. Then follow it all the way through.</p>
     <p style="margin:0 0 16px;"><strong>The trigger:</strong> what price goes in that row, and what has to be true for it to make sense to you?</p>
     <p style="margin:0 0 16px;"><strong>The fallback:</strong> what does your plan say if that price never arrives? Section 6 walks through it.</p>
     <p style="margin:0 0 16px;"><strong>The budget:</strong> does the cash for tier 1 fit inside the total you chose in section 4, without being counted twice?</p>
     <p style="margin:0 0 16px;">Write down one assumption you'd want to check. You don't need to place a trade or share your balances to do any of this.</p>
     <p style="margin:0 0 16px;">Reply with the section heading if something is unclear. If you cannot open the document or see the paid Plan channels, include your Whop order ID so I can help with access.</p>
     <p>Torin</p>`, "Open your Plan", "https://whop.com/liftoffr/content-JnPHMvgbjjhcD9/app/");
}
function plan1Text() {
  return ["Fill in tier 1 of the worksheet: the first limit row, order A on the execution sheet in section 5. Then follow it all the way through.", "",
    "1. The trigger: what price goes in that row, and what has to be true for it to make sense to you?",
    "2. The fallback: what does your plan say if that price never arrives? Section 6 walks through it.",
    "3. The budget: does the cash for tier 1 fit inside the total you chose in section 4, without being counted twice?", "",
    "Write down one assumption you'd want to check. You don't need to place a trade or share your balances to do any of this.", "",
    "Reply with the section heading if something is unclear. For access problems, include your Whop order ID.", "",
    "Open your Plan: https://whop.com/liftoffr/content-JnPHMvgbjjhcD9/app/", "", "Torin"].join("\n");
}

function plan3HTML() {
  return planShell("Plan · Day 3",
    `<p style="margin:0 0 16px;">You will find this on your own eventually. Better you hear it from me first.</p>
     <p style="margin:0 0 16px;">Between 16 November 2024 and 21 October 2025, the Score <strong>entered the exit zone three times</strong> and dropped back out of it three times &mdash; six transitions in twelve months:</p>
     <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:18px 20px;margin:16px 0;font-family:Menlo,monospace;font-size:13px;line-height:1.9;color:#333;">
       <div>Nov 16 2024 &nbsp;&rarr; exit &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;$90,568</div>
       <div>Feb 18 2025 &nbsp;&rarr; warning &nbsp;&nbsp;&nbsp;$95,444</div>
       <div>May 08 2025 &nbsp;&rarr; exit &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;$103,070</div>
       <div>Jun 19 2025 &nbsp;&rarr; warning &nbsp;&nbsp;&nbsp;$104,710</div>
       <div>Jun 27 2025 &nbsp;&rarr; exit &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;$107,091</div>
       <div>Oct 21 2025 &nbsp;&rarr; warning &nbsp;&nbsp;&nbsp;$108,700</div>
     </div>
     <p style="margin:0 0 16px;">Six. In twelve months. And the top was <strong>6 October 2025</strong> — which means the model was still inside the exit zone when it happened, and only left fifteen days later.</p>
     <p style="margin:0 0 16px;">I'm telling you this on day three rather than letting you discover it, because a threshold model whipsawing is not a bug you found. <strong>It is how threshold models behave, and it will happen again in the next cycle.</strong></p>
     <p style="margin:0 0 16px;">The ladder in your document is built for exactly this. You act on a fraction at each crossing rather than all of it at once. You don't reverse on the way back. That's it, it's boring, and boring is the whole point — six crossings become six small decisions instead of six chances to panic.</p>
     <p style="margin:0 0 16px;">Every crossing above is in <a href="https://liftoffr.com/receipts?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d3_receipts" style="color:#e63946;">the log</a>.</p>
     <p style="margin:0 0 16px;">No pitch in this one either.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "See every crossing →", "https://liftoffr.com/receipts?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d3_cta");
}
function plan3Text() {
  return ["You will find this on your own eventually. Better you hear it from me first.","",
    "Between 16 November 2024 and 21 October 2025, the Score entered the exit zone three times","and dropped back out of it three times - six transitions in twelve months:","",
    "  Nov 16 2024  -> exit      $90,568",
    "  Feb 18 2025  -> warning   $95,444",
    "  May 08 2025  -> exit      $103,070",
    "  Jun 19 2025  -> warning   $104,710",
    "  Jun 27 2025  -> exit      $107,091",
    "  Oct 21 2025  -> warning   $108,700","",
    "Six. In twelve months. And the top was 6 October 2025 — so the model was still inside the exit zone when it happened, and only left fifteen days later.","",
    "I'm telling you this on day three rather than letting you discover it, because a threshold model whipsawing is not a bug you found. It is how threshold models behave, and it will happen again in the next cycle.","",
    "The ladder in your document is built for exactly this. You act on a fraction at each crossing rather than all of it at once. You don't reverse on the way back. That's it, it's boring, and boring is the point — six crossings become six small decisions instead of six chances to panic.","",
    "Every crossing above is in the log:",
    "  https://liftoffr.com/receipts?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d3_receipts","",
    "No pitch in this one either.","","— Torin"].join("\n");
}

function plan7HTML(ed = planEdition()) {
  return planShell("Plan · Day 7",
    `<p style="margin:0 0 16px;">The thing that makes this plan worth anything isn't the wins. It's that the losses are on the same page.</p>
     <p style="margin:0 0 16px;">In 2021 my own indicators told me to scale out. I didn't. Through 2022 I round-tripped roughly <strong>$30,000</strong> — the entire gain — because I had conviction and no written exit.</p>
     <p style="margin:0 0 16px;">Everything I've built since exists so that decision gets made while I'm calm instead of while I'm euphoric. In 2025 I laddered out early on a rule written months earlier, and being early cost me the last leg — I'm not going to put a personal number on that, because it's the one thing on this site you couldn't check.</p>
     <p style="margin:0 0 16px;">What you <em>can</em> check is the model, and I am giving it to you with the edges left on. It crossed into its exit zone on <strong>27 June 2025 at $107,091</strong>, more than three months before the $124,824 top, and it entered that zone <strong>three times</strong> in twelve months, dropping back out of it three times. In November 2017 it called exit at $7,729 and Bitcoin rose <strong>149% in the next thirty days</strong>.</p>
     <p style="margin:0 0 16px;">All of it is public and checkable: <a href="https://liftoffr.com/receipts.html?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d7_receipts" style="color:#e63946;">the receipts</a> and <a href="https://liftoffr.com/track-record?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d7_track" style="color:#e63946;">the full backtest</a>.</p>
     <div style="border-top:1px solid #eee;margin:22px 0 0;padding-top:18px;">
       <p style="margin:0 0 12px;font-size:13px;color:#888;">First and only time I'll mention this in a week. Then it lives in the footer where you can ignore it.</p>
       <p style="margin:0 0 12px;">Here's the honest limit of what you bought. The Plan focuses on worked examples, budget arithmetic and a review process. What it doesn't teach is how to derive your own levels when this cycle ends and every number is different. That's what <a href="https://liftoffr.com/system?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d7_system" style="color:#e63946;">The Cycle System</a> is: the full course rather than the focused document, $197 once, and ${ed.counts}.</p>
       <p style="margin:0;font-size:13px;color:#666;">If the plan alone is what you wanted, that's a complete purchase. Nothing in it expires and nothing is held back.</p>
     </div>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "See the receipts →", "https://liftoffr.com/receipts.html?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d7_cta");
}
function plan7Text(ed = planEdition()) {
  return ["The thing that makes this plan worth anything isn't the wins. It's that the losses are on the same page.","",
    "In 2021 my own indicators told me to scale out. I didn't. Through 2022 I round-tripped roughly $30,000 — the entire gain — because I had conviction and no written exit.","",
    "Everything since exists so that decision gets made while I'm calm instead of euphoric. In 2025 I laddered out early on a rule written months earlier, and being early cost me the last leg — no personal number on that, because it's the one thing here you couldn't check.","",
    "What you CAN check is the model, and I am giving it to you with the edges left on: it crossed into its exit zone on 27 June 2025 at $107,091, three months before the $124,824 top, and entered that zone three times in twelve months, dropping back out of it three times. In Nov 2017 it called exit at $7,729 and BTC rose 149% over the next thirty days.","",
    "Public and checkable:",
    "  https://liftoffr.com/receipts.html?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d7_receipts",
    "  https://liftoffr.com/track-record?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d7_track","",
    "---","",
    "First and only time I'll mention this in a week, then it lives in the footer where you can ignore it.","",
    `The honest limit of what you bought: the Plan focuses on worked examples, budget arithmetic and a review process. What it doesn't teach is how to derive your own levels when this cycle ends and every number is different. That's The Cycle System: the full course rather than the focused document, $197 once, and ${ed.counts}.`,
    "  https://liftoffr.com/system?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d7_system","",
    "If the plan alone is what you wanted, that's a complete purchase. Nothing in it expires and nothing is held back.","",
    "— Torin"].join("\n");
}

function plan14HTML(ed = planEdition()) {
  return planShell("Plan · Day 14 · last dedicated email",
    `<p style="margin:0 0 16px;">Last email in this sequence. After today you're just on the Sunday Score with everyone else.</p>
     <p style="margin:0 0 16px;">Two things worth knowing before I stop:</p>
     <p style="margin:0 0 14px;"><strong>1. The Cycle System.</strong> The framework behind the plan: how to derive your own levels when this cycle ends, and the exit half the plan doesn't contain. $197 once, and ${ed.still}, permanently. <a href="https://liftoffr.com/system?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d14_system" style="color:#e63946;">What's in it.</a></p>
     <p style="margin:0 0 14px;"><strong>2. What the Course adds that the Plan doesn't.</strong> 46 lessons. The full Score build, every indicator and every weight, so you can recompute the number yourself. The record: every crossing, including the ones that went the wrong way. And the exit ladder worksheet, so the selling half gets written down before the euphoria shows up. The Plan gets you through this bear. The Course is how you build the next plan on your own. <a href="https://liftoffr.com/system?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d14_course" style="color:#e63946;">See the Course.</a></p>
     <p style="margin:0 0 16px;">And if the Plan is all you want, that's a complete purchase. It keeps updating for the rest of this bear regardless. Nothing behind a second paywall.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "See The Cycle System &rarr;", "https://liftoffr.com/system?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d14_button");
}
function plan14Text(ed = planEdition()) {
  return ["Last email in this sequence. After today you're on the Sunday Score with everyone else.","",
    `1. THE CYCLE SYSTEM: the framework behind the plan, how to derive your own levels when this cycle ends, and the exit half the plan doesn't contain. $197 once, and ${ed.still}, permanently.`,
    "   https://liftoffr.com/system?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d14_system","",
    "2. WHAT THE COURSE ADDS THAT THE PLAN DOESN'T: 46 lessons. The full Score build, every indicator and every weight, so you can recompute the number yourself. The record: every crossing, including the ones that went the wrong way. And the exit ladder worksheet, so the selling half gets written down before the euphoria shows up. The Plan gets you through this bear. The Course is how you build the next plan on your own.",
    "   https://liftoffr.com/system?utm_source=resend&utm_medium=email&utm_campaign=plan&utm_content=d14_course","",
    "If the Plan is all you want, that's a complete purchase. It keeps updating for the rest of this bear regardless. Nothing behind a second paywall.","",
    "— Torin"].join("\n");
}

function plan21HTML() {
  return planShell("Plan · Day 21",
    `<p style="margin:0 0 16px;">Three weeks since you got the plan. Long enough to know whether it did anything.</p>
     <p style="margin:0 0 16px;"><strong>Did you actually write your levels down?</strong> That's the only question that matters. Not whether you liked the document &mdash; whether it changed what you'll do when price moves.</p>
     <p style="margin:0 0 16px;"><strong>If yes:</strong> a review on Whop takes two minutes and does more for this than anything else you could do. Whatever it says. I'm not asking for a good one, I'm asking for a real one.</p>
     <p style="margin:0 0 16px;"><strong>If no &mdash; or if it wasn't worth the $29 &mdash; tell me that instead.</strong> Reply to this email and I'll refund you, and I'd genuinely rather have the correction than the money.</p>
     <p style="margin:0 0 16px;">To leave one: open Whop, go to your Hub, find LiftOffr, tap the three dots and choose <strong>Leave a Review</strong>.</p>
     <p style="margin:24px 0 0;">&mdash; Torin</p>`,
    "Open my Whop Hub &rarr;", "https://whop.com/hub");
}
function plan21Text() {
  return ["Three weeks since you got the plan. Long enough to know whether it did anything.","",
    "Did you actually write your levels down? That's the only question that matters. Not whether you liked the document — whether it changed what you'll do when price moves.","",
    "If yes: a review on Whop takes two minutes and does more for this than anything else you could do. Whatever it says. I'm not asking for a good one, I'm asking for a real one.","",
    "If no — or if it wasn't worth the $29 — tell me that instead. Reply to this email and I'll refund you, and I'd genuinely rather have the correction than the money.","",
    "To leave one: open Whop, go to your Hub (https://whop.com/hub), find LiftOffr, tap the three dots and choose Leave a Review.","",
    "— Torin"].join("\n");
}

function email2HTML() {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only;supported-color-schemes:light only}</style></head><body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5;">
  <div style="background:#080808;padding:28px;text-align:center;">
    <div style="display:inline-block;background:#e63946;color:#fff;padding:5px 12px;border-radius:4px;font-family:Helvetica,sans-serif;font-style:italic;font-size:22px;font-weight:900;letter-spacing:-0.5px;">lift<span style="color:#000;">offr</span></div>
    <div style="margin-top:14px;color:#999;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;font-weight:700;">Welcome · Day 3</div>
  </div>
  <div style="padding:32px 28px;color:#222;font-size:15px;line-height:1.65;">
    <p style="margin:0 0 16px;">Quick one, and it is the least comfortable email in this sequence.</p>
    <p style="margin:0 0 16px;">A threshold model has one failure mode, and you should hear it from me before you rely on the number for anything.</p>
    <p style="margin:0 0 22px;font-weight:700;color:#080808;">Between 16 November 2024 and 21 October 2025, the Score crossed into the exit zone three times and retreated out of it three times. Six transitions in twelve months.</p>
    <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:18px 20px;margin:16px 0;font-size:13.5px;line-height:1.8;font-family:ui-monospace,Menlo,monospace;color:#333;">
      <div>16 Nov 2024 &nbsp;into exit zone &nbsp;&nbsp;BTC $90,568</div>
      <div>18 Feb 2025 &nbsp;back out &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;BTC $95,444</div>
      <div>&nbsp;8 May 2025 &nbsp;into exit zone &nbsp;&nbsp;BTC $103,070</div>
      <div>19 Jun 2025 &nbsp;back out &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;BTC $104,710</div>
      <div>27 Jun 2025 &nbsp;into exit zone &nbsp;&nbsp;BTC $107,091</div>
      <div>21 Oct 2025 &nbsp;back out &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;BTC $108,700</div>
    </div>
    <p style="margin:18px 0 16px;">Three entries, three retreats — <strong>six transitions, not six signals</strong>. Two of the three entries did not contain a top. The top was 6 October 2025 at $124,824, and the Score left the exit zone for the last time fifteen days <em>after</em> it.</p>
    <p style="margin:0 0 16px;">Any rule of the form "above X, do something" will flip back and forth around X. That is not a broken threshold — it is what thresholds do. Which means the number is only usable if <strong>you have decided in advance what a crossing means to you</strong>, because acting in full on each of those six would have meant six reversals in a year.</p>
    <p style="margin:0 0 16px;">I am not going to tell you what a crossing should mean for your position. I do not know your size, your tax situation or your timeline, and anyone who hands you a percentage without knowing those is guessing at your expense. For what it is worth: I exited early, and it cost me.</p>
    <p style="margin:0 0 16px;">The nine indicators the Score is built from are all public, each with its weight, today's reading, and a section on where it has been wrong. No signup, nothing gated.</p>
    <p style="margin:24px 0 0;">— Torin</p>
  </div>
  <div style="padding:0 28px 32px;">
    <a href="https://liftoffr.com/indicators?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=day3_indicators" style="display:block;background:#e63946;color:#fff;text-decoration:none;text-align:center;padding:14px;border-radius:8px;font-weight:800;font-size:15px;">See every indicator, live →</a>
  </div>
  <div style="padding:18px 28px;background:#fafafa;border-top:1px solid #eee;font-size:11px;color:#999;text-align:center;line-height:1.6;">
    ${disclosureHTML("")} <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#999;">Unsubscribe</a>
  </div>
</div></body></html>`;
}

function email2Text() {
  return [
    "Quick one, and it is the least comfortable email in this sequence.",
    "",
    "A threshold model has one failure mode, and you should hear it from me before you rely on the number for anything.",
    "",
    "Between 16 Nov 2024 and 21 Oct 2025 the Score crossed into the exit zone three times and retreated out of it three times. Six transitions in twelve months:",
    "",
    "  16 Nov 2024  into exit zone   BTC $90,568",
    "  18 Feb 2025  back out         BTC $95,444",
    "   8 May 2025  into exit zone   BTC $103,070",
    "  19 Jun 2025  back out         BTC $104,710",
    "  27 Jun 2025  into exit zone   BTC $107,091",
    "  21 Oct 2025  back out         BTC $108,700",
    "",
    "Three entries, three retreats - six transitions, not six signals. Two of the three entries did not contain a top. The top was 6 Oct 2025 at $124,824, and the Score left the exit zone for the last time fifteen days AFTER it.",
    "",
    "Any rule of the form 'above X, do something' will flip back and forth around X. That is not a broken threshold, it is what thresholds do. Which means the number is only usable if you have decided in advance what a crossing means to you - acting in full on each of those six would have meant six reversals in a year.",
    "",
    "I am not going to tell you what a crossing should mean for your position. I do not know your size, your tax situation or your timeline. For what it is worth: I exited early, and it cost me.",
    "",
    "The nine indicators behind the Score are all public — the weight, today's reading, and where each one has been wrong:",
    "https://liftoffr.com/indicators?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=day3_indicators",
    "",
    "— Torin",
  ].join("\n");
}

function email3HTML() {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only;supported-color-schemes:light only}</style></head><body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5;">
  <div style="background:#080808;padding:28px;text-align:center;">
    <div style="display:inline-block;background:#e63946;color:#fff;padding:5px 12px;border-radius:4px;font-family:Helvetica,sans-serif;font-style:italic;font-size:22px;font-weight:900;letter-spacing:-0.5px;">lift<span style="color:#000;">offr</span></div>
    <div style="margin-top:14px;color:#999;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;font-weight:700;">Welcome · Day 7 · final</div>
  </div>
  <div style="padding:32px 28px;color:#222;font-size:15px;line-height:1.65;">
    <p style="margin:0 0 16px;">Last email in the welcome sequence.</p>
    <p style="margin:0 0 16px;">From now on you'll get one email from me every Sunday morning — the LiftOffr Score, the zone, and a one-line read on what it means this week. That's the ongoing relationship. No daily spam, no sales sequences, no recycled Twitter takes.</p>
    <p style="margin:0 0 16px;">You can absolutely DIY this. Read the Score each Sunday, run the Checklist yourself, build your own discipline. It gives you a consistent process to review.</p>
    <p style="margin:0 0 16px;">If you want a structured worksheet — <strong>My Bear Market Buy Plan</strong> contains fictional budget examples, execution checks and blank worksheets for your own decisions. It's <strong>$29, once</strong>. No subscription.</p>
    <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:18px 20px;margin:16px 0;font-size:14px;line-height:1.7;color:#333;">
      <div>• Fictional budget examples, execution checks and your own worksheet</div>
      <div>• Worked scenarios and execution checks</div>
      <div>• #plan-updates Discord channel for document updates</div>
      <div>• Updated for the rest of this bear</div>
      <div>• Your $29 always counts toward The Cycle System</div>
    </div>
    <p style="margin:18px 0;">Either way — see you Sunday.</p>
    <p style="margin:18px 0 0;">— Torin<br/><em style="color:#999;">Founder, LiftOffr</em></p>
    <p style="margin:18px 0 0;font-size:13px;color:#888;">P.S. Not ready for $29? The scoreboard stays free — Discord + the Sunday Score: https://liftoffr.com/free</p>
  </div>
  <div style="padding:0 28px 32px;">
    <a href="https://liftoffr.com/plan" style="display:block;background:#e63946;color:#fff;text-decoration:none;text-align:center;padding:14px;border-radius:8px;font-weight:800;font-size:15px;">Get the plan — $29 once →</a>
  </div>
  <div style="padding:18px 28px;background:#fafafa;border-top:1px solid #eee;font-size:11px;color:#999;text-align:center;line-height:1.6;">
    ${disclosureHTML("")} <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#999;">Unsubscribe</a>
  </div>
</div></body></html>`;
}

function email3Text() {
  return [
    "Last email in the welcome sequence.",
    "",
    "From now on you'll get one email from me every Sunday morning — the LiftOffr Score, the zone, and a one-line read on what it means this week. That's the ongoing relationship. No daily spam, no sales sequences.",
    "",
    "You can absolutely DIY this. It gives you a consistent process to review.",
    "",
    "If you want a structured worksheet — My Bear Market Buy Plan contains fictional budget examples, execution checks and blank worksheets for your own decisions. $29, once. No subscription.",
    "",
    "  • Fictional budget examples, execution checks and your own worksheet",
    "  • Worked scenarios and execution checks",
    "  • #plan-updates Discord channel for document updates",
    "  • Updated for the rest of this bear",
    "  • Your $29 always counts toward The Cycle System",
    "",
    "Either way — see you Sunday.",
    "— Torin",
    "Founder, LiftOffr",
    "",
    "https://liftoffr.com/plan",
    "",
    "P.S. Not ready for $29? The scoreboard stays free: https://liftoffr.com/free",
  ].join("\n");
}

// ── Day 1: Quick win (activation → live dashboard) ──
// Day 1. REWRITTEN 20 Aug 2026: this said "yesterday you grabbed the buy-zone
// plan", a document that no longer exists — day 0 now delivers "Read the Bitcoin
// Cycle Yourself" — and it said "all 8" twice, one sentence after saying nine.
// Its band names (buy zone / neutral / top zone) were a scheme the site retired.
// The six bands are the only ones that exist: exit 85+, warning 70-85, mid-cycle
// 50-70, re-accumulation 30-50, accumulation 15-30, deep accumulation under 15.
function quickWinHTML() {
  return shell("Welcome · Day 1",
    `<p style="margin:0 0 16px;">Yesterday you got <strong>Read the Bitcoin Cycle Yourself</strong>. Behind it sits one number, built from nine weighted components.</p>
     <p style="margin:0 0 16px;">Reading all nine yourself takes about 15 minutes a week — the PDF walks you through it, and the point is that you can. Here's the shortcut for the other six days: the live page weights all nine into <strong>one number, 0–100</strong>, recomputed daily from the same free public source.</p>
     <p style="margin:0 0 16px;">Open it and you'll see where the cycle sits today, and which of the six bands that is. Ten seconds, no charts to decode. What the bands have meant historically is on the page; what any of it means for you is yours.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "See today's Score →", "https://liftoffr.com/score?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=day1_quickwin");
}
function quickWinText() {
  return ["Yesterday you got READ THE BITCOIN CYCLE YOURSELF. Behind it sits one number, built from nine weighted components.","",
    "Reading all nine yourself takes ~15 min a week - the PDF walks you through it, and the point is that you can. The shortcut for the other six days: the live page weights all nine into one number, 0-100, recomputed daily from the same free public source.","",
    "Open it and you'll see where the cycle sits today, and which of the six bands that is. Ten seconds. What the bands have meant historically is on the page; what any of it means for you is yours.","",
    "See today's Score: https://liftoffr.com/score?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=day1_quickwin","","— Torin"].join("\n");
}

// ── Day 5: Proof — REWRITTEN 2026-08-16 ──
// This email previously led with "$24,450 contributed -> $1.88M", "+7,602% over
// plain DCA" and "100% win rate across 417 start dates", and its subject line
// was "$50/week became $1.88M". Those are the exact claims removed from every
// page of the site in the same pass, and they were still going out daily to the
// whole free list — a live send is a worse exposure than a page, not a better
// one. Same rule applies here: no income claims, no unqualified percentages,
// no "calls". Do not reinstate a currency or ROI figure in this email.
function proofHTML() {
  return shell("Welcome · Day 5",
    `<p style="margin:0 0 16px;">Quick one about the receipts page, because it's the best thing on the site.</p>
     <p style="margin:0 0 16px;">It has <strong>64 scored zone changes</strong>, running back to 2011. Each one has the date, the price, and what Bitcoin did over the next 30, 90 and 180 days. That's the model run over fifteen years of cycle history, every reading laid out in order.</p>
     <p style="margin:0 0 16px;"><strong>You don't have to take my word for any of it.</strong></p>
     <p style="margin:0 0 16px;">The Score is computed from <a href="https://colintalkscrypto.com/cbbi/" style="color:#e63946;">CBBI's public daily data</a> using the weights published on every indicator page. Pick any date on the receipts page, pull the same source, and recompute it. You'll land on the same number.</p>
     <p style="margin:0 0 16px;">That's the whole idea behind LiftOffr: a cycle read you can check yourself.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "Read the receipts →", "https://liftoffr.com/receipts?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=day5_receipts");
}
function proofText() {
  return ["Quick one about the receipts page, because it's the best thing on the site.","",
    "It has 64 scored zone changes, running back to 2011. Each one has the date, the price, and what Bitcoin did over the next 30, 90 and 180 days. That's the model run over fifteen years of cycle history, every reading laid out in order.","",
    "You don't have to take my word for any of it.","",
    "The Score is computed from CBBI's public daily data (colintalkscrypto.com/cbbi) using the weights published on every indicator page. Pick any date on the receipts page, pull the same source, and recompute it. You'll land on the same number.","",
    "That's the whole idea behind LiftOffr: a cycle read you can check yourself.","",
    "Read the receipts: https://liftoffr.com/receipts?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=day5_receipts","","— Torin"].join("\n");
}

// ── Day 12: the Course, plainly (generic free list) ──
// Same approach as map m3. The credit line follows mapEdition(country): India
// sign-ups see the ₹799 Plan and its $8 credit, everyone else $29.
const SUBJECT_COURSE = "the Course, plainly";
const NL = (path, content, inr) => `https://liftoffr.com${path}?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=${content}${inr ? "&price=inr" : ""}`;
const COURSE_WHAT = "46 lessons in six modules, delivered in Discord through Whop, plus a blank exit-method workbook. You learn the nine Score components, reproduce the calculation from free public data, study how it behaved at every turn since 2013, and write your own framework.";
const COURSE_WHO = "You want to understand the number, not just read it, and you want a framework you can run yourself next cycle and the one after.";
const coursePrice = (ed) => `$197, one payment, lifetime updates. Checkout fees and tax where it applies are extra. If you take the ${ed.price} Plan first, it includes ${ed.credit}. 30-day refund.`;
export function courseHTML(_sc, ed = mapEdition()) {
  return localize(shell("Welcome · Day 12", `
    <p style="margin:0 0 16px;">You've had the Score for almost two weeks. If you want to stop reading my number and start running your own, that's what the Course is for. Here it is, plainly.</p>
    <p style="margin:0 0 6px;"><strong>What it is</strong></p>
    <p style="margin:0 0 16px;">${COURSE_WHAT}</p>
    <p style="margin:0 0 6px;"><strong>Who it's for</strong></p>
    <p style="margin:0 0 16px;">${COURSE_WHO}</p>
    <p style="margin:0 0 6px;"><strong>Price</strong></p>
    <p style="margin:0 0 16px;">${coursePrice(ed)}</p>
    <p style="margin:0 0 16px;">You'll keep getting the Score every Sunday either way.</p>
    <p style="margin:24px 0 0;">Torin</p>`, "See the Course →", NL("/system", "day12_course", ed.inr)), ed);
}
export function courseText(_sc, ed = mapEdition()) {
  return [
    "You've had the Score for almost two weeks. If you want to stop reading my number and start running your own, that's what the Course is for. Here it is, plainly.", "",
    "WHAT IT IS", COURSE_WHAT, "",
    "WHO IT'S FOR", COURSE_WHO, "",
    "PRICE", coursePrice(ed), "",
    `See the Course: ${NL("/system", "day12_course", ed.inr)}`, "",
    "You'll keep getting the Score every Sunday either way.", "",
    "Torin",
  ].join("\n");
}

// ── Day 9: The stack (goodwill + the affiliate layer) ──
// Non-buyers are the majority forever, and this is the one email that earns
// from them without asking them for anything. Affiliate status is disclosed on
// the page itself, per link, and the email says so before the click.
const SUBJECT_STACK = "Custody, records and charting: tools to compare";
function stackHTML() {
  return shell("LiftOffr · the stack",
    `<p style="margin:0 0 16px;">Most-asked question in my DMs, and it isn't about Bitcoin's price. It's "what do you actually use?"</p>
     <p style="margin:0 0 16px;">Three areas worth understanding:</p>
     <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:18px 20px;margin:16px 0;font-size:14px;line-height:1.8;color:#333;">
       <div><strong>Custody checks</strong> — understand backups, address verification and network compatibility</div>
       <div><strong>Two tax tools</strong> — because a year of laddered buys is unreconstructable in April</div>
       <div><strong>One charting app</strong> — for drawing my tier levels and setting my own price notifications. Nothing else.</div>
     </div>
     <p style="margin:18px 0 16px;">What's <em>not</em> on the list matters more: no exchange referrals, no trading bots, no leverage platforms. Exchange sign-ups pay the best commissions in this niche and I turned them down — they'd pay me more the more you trade, and this whole thing argues you should trade less.</p>
     <p style="margin:0 0 16px;">Full page has what each one is for, roughly what it costs, and where I'd tell you to skip it.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "See the stack →", "https://liftoffr.com/stack?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=day9_stack");
}
function stackText() {
  return ["Most-asked question in my DMs, and it isn't about Bitcoin's price. It's 'what do you actually use?'","",
    "Three areas worth understanding:",
    "  • Custody checks — understand backups, address verification and network compatibility",
    "  • Two tax tools — a year of laddered buys is unreconstructable in April",
    "  • One charting app — for drawing tier levels and setting my own price notifications. Nothing else.","",
    "What's NOT on the list matters more: no exchange referrals, no trading bots, no leverage platforms. Exchange sign-ups pay the best commissions in this niche and I turned them down — they'd pay me more the more you trade, and this whole thing argues you should trade less.","",
    "Full page has what each is for, roughly what it costs, and where I'd tell you to skip it.:",
    "https://liftoffr.com/stack?utm_source=resend&utm_medium=email&utm_campaign=welcome&utm_content=day9_stack","","— Torin"].join("\n");
}

// ── Day 18: Re-engagement (timely buy-zone angle → trial) ──
// Day 18. REWRITTEN 20 Aug 2026. This hardcoded "right now the cycle's in the
// accumulation zone" and shipped under the subject "We're in the buy zone —
// here's the play". Three problems: "buy zone" is not one of the six bands,
// "here's the play" is instruction framing on a site whose whole register rule
// is that it never tells anyone what to do, and the band assertion was simply
// false by the time anyone read it — accumulation is 15-30 and the Score was
// 36.1, which is re-accumulation. A static claim about a number that moves every
// morning is wrong by default; it just takes a while to notice.
//
// It now reads the live Score at send time. If the fetch fails, `sc` is null and
// the band sentence does not render at all — the email still sends, minus a
// claim. Never reinstate a hardcoded band here.
function reengageBand(sc) {
  if (!sc || typeof sc.score !== "number" || !sc.zone) return null;
  return { score: sc.score.toFixed(1), zone: String(sc.zone).replace(/-/g, " ") };
}
function reengageHTML(sc) {
  const b = reengageBand(sc);
  const bandHTML = b
    ? `<p style="margin:0 0 16px;">As I write this the Score is <strong>${b.score}</strong> — the <strong>${b.zone}</strong> band. What that band has meant historically is on the page, with every date. What it means for you is yours to decide, and I am not going to pretend I know your position.</p>`
    : "";
  return shell("LiftOffr · checking in",
    `<p style="margin:0 0 16px;">I went quiet after the welcome series on purpose — no daily spam. But this one's worth a nudge.</p>
     ${bandHTML}
     <p style="margin:0 0 16px;">If you want a structured way to review your decisions, the Plan includes fictional examples, execution checks and blank worksheets. $29 at checkout, tax included. It is a thinking tool, not a set of orders to copy.</p>
     <p style="margin:0 0 16px;">If now's not the time, no worries — you'll still get the Score every Sunday.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "See the plan — $29 once →", "https://liftoffr.com/plan");
}
function reengageText(sc) {
  const b = reengageBand(sc);
  const band = b
    ? [`As I write this the Score is ${b.score} - the ${b.zone} band. What that band has meant historically is on the page, with every date. What it means for you is yours to decide.`, ""]
    : [];
  return ["I went quiet after the welcome series on purpose — no daily spam. But this one's worth a nudge.","",
    ...band,
    "If you want a structured way to review your decisions, the Plan includes fictional examples, execution checks and blank worksheets. $29 at checkout, tax included. It is a thinking tool, not a set of orders to copy.","",
    "If now's not the time, no worries — you'll still get the Score every Sunday.","",
    "See the plan ($29, once): https://liftoffr.com/plan","","— Torin"].join("\n");
}

// The footer menu below rides on every nurture email. Live ladder only (Torin,
// 2026-11-10): Free -> $29 Plan -> $197 Course. The $497 tier is hidden on Whop
// since 2026-08-22; do not link it from this menu.
function trialShell(eyebrow, bodyHTML, ctaText, ctaHref) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only;supported-color-schemes:light only}</style></head><body style="margin:0;padding:24px;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5;">
  <div style="background:#080808;padding:28px;text-align:center;">
    <div style="display:inline-block;background:#e63946;color:#fff;padding:5px 12px;border-radius:4px;font-family:Helvetica,sans-serif;font-style:italic;font-size:22px;font-weight:900;letter-spacing:-0.5px;">lift<span style="color:#000;">offr</span></div>
    <div style="margin-top:14px;color:#999;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;font-weight:700;">${eyebrow}</div>
  </div>
  <div style="padding:32px 28px;color:#222;font-size:15px;line-height:1.65;">${bodyHTML}</div>
  ${ctaText ? `<div style="padding:0 28px 32px;"><a href="${ctaHref}" style="display:block;background:#e63946;color:#fff;text-decoration:none;text-align:center;padding:14px;border-radius:8px;font-weight:800;font-size:15px;">${ctaText}</a></div>` : ""}
  <div style="padding:20px 28px 4px;border-top:1px solid #eee;font-size:13px;color:#666;line-height:1.7;">
    <p style="margin:0 0 6px;font-weight:700;color:#444;">Whenever you're ready, 3 ways I can help:</p>
    <p style="margin:0 0 2px;">1. <a href="https://liftoffr.com/cycle?utm_source=resend&utm_medium=email&utm_campaign=nurture&utm_content=menu_cycle" style="color:#e63946;">Check the live cycle dashboard</a> — free, always current</p>
    <p style="margin:0 0 2px;">2. <a href="https://liftoffr.com/plan?utm_source=resend&utm_medium=email&utm_campaign=nurture&utm_content=menu_plan" style="color:#e63946;">Get My Bear Market Buy Plan</a> — $29, once</p>
    <p style="margin:0 0 14px;">3. <a href="https://liftoffr.com/system?utm_source=resend&utm_medium=email&utm_campaign=nurture&utm_content=menu_system" style="color:#e63946;">Learn the whole framework</a> — the Course, $197 once</p>
  </div>
  <div style="padding:18px 28px;background:#fafafa;border-top:1px solid #eee;font-size:11px;color:#999;text-align:center;line-height:1.6;">
    ${disclosureHTML("")} <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#999;">Unsubscribe</a>
  </div>
</div></body></html>`;
}

const shell = trialShell; // shared branded template, also used by the new free-list emails above

// ── CYCLE MAP SEQUENCE (added 2026-11-10, rebuilt 2026-11-11) ────────────────
// For sign-ups from /map (contact property lead_magnet=map, set in subscribe.js).
// The map itself goes out on day 0 (subscribe.js). Then, for sign-ups on or after
// MAP_V2_DEFAULT_FROM (sequence v2, 2026-11-29):
//   day 1   m1  ranges-not-dates, where the cycle stands, a clear offer of the $29 Plan
//   day 2   mq  one question, and an invitation to reply (no button)
//   day 3   m2  three exit flags, one top (flags as review cues), Plan as next step
//   day 4   ms  the 2022 story from /plan, and why the deciding happens first
//   day 6   mf  five straight answers before buying the Plan
//   day 8   m4  self-custody, with disclosed Ledger/Trezor links once they exist
//   day 10  m3  the $197 Course, plainly (the Plan counts toward it)
// Earlier sign-ups finish the original schedule (m1 day 1, m2 day 3, m3 day 5,
// m4 day 8), so nobody is sent the Course email twice.
// India sign-ups (contact property country=IN) see the INR Plan (₹799, $8 Course
// credit) and links that force INR pricing. Plan buyers are removed from the free
// list before this runs, so they never get a Plan pitch.
// Affiliate links come from env LEDGER_AFFILIATE_URL / TREZOR_AFFILIATE_URL. Unset
// means the custody email teaches without any brand link. Every link carries
// "(affiliate)" next to it (Torin 2026-11-11: short FTC label, nothing else).
// Facts used: Coinbase BTC-USD daily closes (2025 top 6 Oct 2025; lowest close
// since, 30 Jun 2026) and the published exit-zone crossings in READ-THE-CYCLE.md.
const MSUBJECT_1 = "the cycle map, turned into a plan";
const MSUBJECT_2 = "three exit flags, one top";
const MSUBJECT_3 = "the Course, plainly";
const MSUBJECT_4 = "where your bitcoin lives";
const MAP_TOP = Date.UTC(2025, 9, 6);
const ML = (path, content, inr) => `https://liftoffr.com${path}?utm_source=resend&utm_medium=email&utm_campaign=map&utm_content=${content}${inr ? "&price=inr" : ""}`;
function daysSinceTop() { return Math.floor((Date.now() - MAP_TOP) / 86400000); }
// Close-basis top (6 Oct 2025, Coinbase BTC-USD daily close). Same figure as map
// email 2 and /plan. Used only to say how far below the top the latest price is.
const MAP_TOP_CLOSE = 124720;
// Whole-percent distance below the top at the price the Score API carries. Null
// when the API left the price out; every sentence that uses it reads correctly
// without it.
export function belowTopPct(sc) {
  const p = Number(sc && sc.components && sc.components._btc_price && sc.components._btc_price.value);
  return Number.isFinite(p) && p > 0 && p < MAP_TOP_CLOSE ? Math.round((1 - p / MAP_TOP_CLOSE) * 100) : null;
}
// "Where the cycle stands" block from api/_cycle-facts.js. Renders nothing once the
// facts are older than their freshness window, so a missed refresh never sends a
// stale number.
function cycleNoteHTML(now = Date.now()) {
  const n = cycleNote(now);
  if (!n) return "";
  return `<div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:14px 18px;margin:0 0 16px;">
      <p style="margin:0 0 8px;font-size:11px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#888;">Where the cycle stands · ${n.asOfLabel}</p>
      ${n.lines.map((l) => `<p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#333;">${l}</p>`).join("\n      ")}
    </div>`;
}
function cycleNoteTextLines(now = Date.now()) {
  const n = cycleNote(now);
  return n ? [`WHERE THE CYCLE STANDS (${n.asOfLabel})`, ...n.lines, ""] : [];
}
// Plan edition by sign-up country. Mirrors PLAN_EDITIONS in api/_plan-credit.js.
export function mapEdition(country) {
  return country === "IN"
    ? { inr: true, price: "₹799", credit: "an $8 credit toward the Course", once: "₹799 once" }
    : { inr: false, price: "$29", credit: "the full $29 toward the Course", once: "$29 once" };
}
// The shared footer menu (trialShell) is written in USD; India sign-ups get the
// INR Plan price and a link that forces INR pricing.
function localize(html, ed) {
  if (!ed || !ed.inr) return html;
  return html.replace("Get My Bear Market Buy Plan</a> — $29, once", "Get My Bear Market Buy Plan</a> — ₹799, once")
    .replace("utm_content=menu_plan", "utm_content=menu_plan&price=inr");
}
function mapScoreHTML(sc) {
  return sc && typeof sc.score === "number"
    ? `<p style="margin:0 0 16px;">Today's Score: <strong>${sc.score.toFixed(1)}</strong>${sc.zone ? ` (${sc.zone})` : ""}. Live at <a href="${ML("/cycle", "m_score")}" style="color:#e63946;">liftoffr.com/cycle</a>.</p>`
    : `<p style="margin:0 0 16px;">The live Score is at <a href="${ML("/cycle", "m_score")}" style="color:#e63946;">liftoffr.com/cycle</a>.</p>`;
}
function mapScoreText(sc) {
  return sc && typeof sc.score === "number" ? `Today's Score: ${sc.score.toFixed(1)}${sc.zone ? ` (${sc.zone})` : ""}. Live: ${ML("/cycle", "m_score")}` : `Live Score: ${ML("/cycle", "m_score")}`;
}
const P = (t) => `<p style="margin:0 0 16px;">${t}</p>`;
const PLAN_BULLETS = [
  "The written framework and the reasoning behind each level",
  "What to do if price skips a level: the fallback rule, written down first",
  "A worksheet for your own numbers, so the plan is yours, not mine",
  "Revisions to the document during this bear market",
];
function map1Body(sc, ed) {
  const d = daysSinceTop(), pct = belowTopPct(sc);
  const where = pct ? `, with price ${pct}% below it` : "";
  return {
    html: [
      P("Yesterday's map shows what past cycles did. One habit makes it useful: <strong>read the ranges, not the dates.</strong>"),
      P("The last three tops came 525 to 546 days after a halving. The last two lows came 364 and 378 days after the top. Tight ranges, which is why the map gives you ranges, not dates."),
      P(`This cycle is the live test. Its top came on day 534 after the halving, inside the range. Today is day ${d} after that top, later than either of the last two lows${where}. Either the low is already in or it's still ahead. A written plan covers both.`),
      mapScoreHTML(sc),
      cycleNoteHTML(),
      P(`That's exactly why I wrote the <strong>Bear Market Buy Plan</strong>. It's a ${ed.price} planning document and worksheet for deciding, before the market decides for you, what you'll do at each level and what you'll do if price runs past it:`),
      `<ul style="margin:0 0 16px;padding-left:20px;">${PLAN_BULLETS.map((b) => `<li style="margin:0 0 6px;">${b}</li>`).join("")}</ul>`,
      P(`${ed.price}, one payment, nothing renews. 30-day refund. It includes ${ed.credit} if you take it later. You can read a preview on the page before you buy, no account needed.`),
      P("It's a plan you write once, so you aren't improvising in a drawdown."),
      `<p style="margin:24px 0 0;">— Torin</p>`,
    ].join("\n    "),
    text: [
      "Yesterday's map shows what past cycles did. One habit makes it useful: read the ranges, not the dates.", "",
      "The last three tops came 525 to 546 days after a halving. The last two lows came 364 and 378 days after the top. Tight ranges, which is why the map gives you ranges, not dates.", "",
      `This cycle is the live test. Its top came on day 534 after the halving, inside the range. Today is day ${d} after that top, later than either of the last two lows${where}. Either the low is already in or it's still ahead. A written plan covers both.`, "",
      mapScoreText(sc), "",
      ...cycleNoteTextLines(),
      `That's exactly why I wrote the Bear Market Buy Plan. It's a ${ed.price} planning document and worksheet for deciding, before the market decides for you, what you'll do at each level and what you'll do if price runs past it:`,
      ...PLAN_BULLETS.map((b) => `- ${b}`), "",
      `${ed.price}, one payment, nothing renews. 30-day refund. It includes ${ed.credit} if you take it later. You can read a preview on the page before you buy, no account needed.`, "",
      "It's a plan you write once, so you aren't improvising in a drawdown.", "",
      `See the Plan (${ed.once}): ${ML("/plan", "m1_cta", ed.inr)}`, "",
      "— Torin",
    ].join("\n"),
  };
}
function map1HTML(sc, ed = mapEdition()) { return localize(shell("Cycle Map · ranges, not dates", map1Body(sc, ed).html, `See the Plan, ${ed.once} →`, ML("/plan", "m1_cta", ed.inr)), ed); }
function map1Text(sc, ed = mapEdition()) { return map1Body(sc, ed).text; }
function map2HTML(sc, ed = mapEdition()) {
  return localize(shell("Cycle Map · the exit zone", `
    <p style="margin:0 0 16px;">Here's how the exit zone behaved on the way to the last top.</p>
    <p style="margin:0 0 16px;">Between November 2024 and October 2025, the LiftOffr Score flagged its exit zone three times:</p>
    <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:14px 18px;margin:0 0 16px;font-family:'JetBrains Mono',Menlo,monospace;font-size:13px;line-height:1.8;color:#333;">
      16 Nov 2024 · BTC $90,568<br>8 May 2025 · BTC $103,070<br>27 Jun 2025 · BTC $107,091
    </div>
    <p style="margin:0 0 16px;">The top came on 6 October 2025, at $124,720. Three flags, one top: the exit zone marks the stretch where tops form, not the exact day.</p>
    <p style="margin:0 0 16px;"><strong>A flag is your cue to review your plan, so the plan has to exist before the flag.</strong> That's true of the Score, of the halving ranges on your map, and of any indicator you'll ever read.</p>
    <p style="margin:0 0 16px;">Every flag since 2011 is dated at <a href="${ML("/receipts", "m2_receipts")}" style="color:#e63946;">liftoffr.com/receipts</a>.</p>
    ${mapScoreHTML(sc)}
    <p style="margin:0 0 16px;">Which raises the useful question: when the next reading changes, what will <em>you</em> do? If you'd rather answer that in writing now than in a hurry later, that's what the ${ed.price} Plan is for. One payment, 30-day refund.</p>
    <p style="margin:24px 0 0;">— Torin</p>`, `Write your plan, ${ed.once} →`, ML("/plan", "m2_cta", ed.inr)), ed);
}
function map2Text(sc, ed = mapEdition()) {
  return [
    "Here's how the exit zone behaved on the way to the last top.", "",
    "Between November 2024 and October 2025, the LiftOffr Score flagged its exit zone three times:",
    "  16 Nov 2024 · BTC $90,568", "  8 May 2025 · BTC $103,070", "  27 Jun 2025 · BTC $107,091", "",
    "The top came on 6 October 2025, at $124,720. Three flags, one top: the exit zone marks the stretch where tops form, not the exact day.", "",
    "A flag is your cue to review your plan, so the plan has to exist before the flag. That's true of the Score, of the halving ranges on your map, and of any indicator you'll ever read.", "",
    `Every flag since 2011, dated: ${ML("/receipts", "m2_receipts")}`, "",
    mapScoreText(sc), "",
    `Which raises the useful question: when the next reading changes, what will you do? If you'd rather answer that in writing now than in a hurry later, that's what the ${ed.price} Plan is for. One payment, 30-day refund.`, "",
    `The Plan: ${ML("/plan", "m2_cta", ed.inr)}`, "",
    "— Torin",
  ].join("\n");
}
function map3HTML(_sc, ed = mapEdition()) {
  return localize(shell("Cycle Map · the Course", `
    <p style="margin:0 0 16px;">The Plan is for this bear market. The Course is for every cycle after it, so here it is, plainly.</p>
    <p style="margin:0 0 6px;"><strong>What it is</strong></p>
    <p style="margin:0 0 16px;">46 lessons in six modules, delivered in Discord through Whop, plus a blank exit-method workbook. You learn the nine Score components, reproduce the calculation from free public data, study how it behaved at every turn since 2013, and write your own framework.</p>
    <p style="margin:0 0 6px;"><strong>Who it's for</strong></p>
    <p style="margin:0 0 16px;">You want to understand the number, not just read it, and you want a framework you can run yourself next cycle and the one after.</p>
    <p style="margin:0 0 6px;"><strong>Price</strong></p>
    <p style="margin:0 0 16px;">$197, one payment, lifetime updates. Checkout fees and tax where it applies are extra. If you've bought the ${ed.price} Plan, it includes ${ed.credit}. 30-day refund.</p>
    <p style="margin:0 0 16px;">You'll keep getting the Score every Sunday either way.</p>
    <p style="margin:24px 0 0;">— Torin</p>`, "See the Course →", ML("/system", "m3_cta")), ed);
}
function map3Text(_sc, ed = mapEdition()) {
  return [
    "The Plan is for this bear market. The Course is for every cycle after it, so here it is, plainly.", "",
    "WHAT IT IS",
    "46 lessons in six modules, delivered in Discord through Whop, plus a blank exit-method workbook. You learn the nine Score components, reproduce the calculation from free public data, study how it behaved at every turn since 2013, and write your own framework.", "",
    "WHO IT'S FOR",
    "You want to understand the number, not just read it, and you want a framework you can run yourself next cycle and the one after.", "",
    "PRICE",
    `$197, one payment, lifetime updates. Checkout fees and tax where it applies are extra. If you've bought the ${ed.price} Plan, it includes ${ed.credit}. 30-day refund.`, "",
    `See the Course: ${ML("/system", "m3_cta")}`, "",
    "You'll keep getting the Score every Sunday either way.", "",
    "— Torin",
  ].join("\n");
}
// Affiliate links: only real, approved https links on the maker's own domain.
export function affiliateLinks(env = process.env) {
  const ok = (u, host) => { try { const x = new URL(u); return x.protocol === "https:" && (x.hostname === host || x.hostname.endsWith("." + host)) ? x.toString() : null; } catch { return null; } };
  return [
    { name: "Ledger", url: ok(env.LEDGER_AFFILIATE_URL, "ledger.com") },
    { name: "Trezor", url: ok(env.TREZOR_AFFILIATE_URL, "trezor.io") },
  ].filter((a) => a.url);
}
const CUSTODY = [
  "Some of the worst losses in past cycles had nothing to do with timing. They came from where people kept their coins. Mt. Gox stopped withdrawals in 2014. FTX did the same in 2022. Coins held in their owners' own wallets were not frozen by either.",
  "A hardware wallet keeps your keys on a small offline device. Basic models from the best-known makers start under $100, and it's the most boring, useful thing in this whole topic.",
  "Three rules, whichever wallet you pick: buy it new from the maker, never secondhand. Write the recovery words on paper and never type them into a website or app. Nobody legitimate, me included, will ever ask for them.",
];
function map4HTML(_sc, ed = mapEdition(), env = process.env) {
  const aff = affiliateLinks(env);
  const affHTML = aff.length
    ? `<div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:14px 18px;margin:0 0 16px;">
      <p style="margin:0 0 8px;font-weight:700;">The two makers I'd look at first</p>
      ${aff.map((a) => `<p style="margin:0 0 4px;"><a href="${a.url}" style="color:#e63946;">${a.name}</a> <span style="color:#777;font-size:13px;">(affiliate)</span></p>`).join("")}
    </div>`
    : "";
  return localize(shell("Cycle Map · custody", `
    ${CUSTODY.map(P).join("\n    ")}
    ${affHTML}
    <p style="margin:0 0 16px;">The Score keeps coming every Sunday. If you want more before then:</p>
    <ul style="margin:0 0 16px;padding-left:20px;">
      <li style="margin:0 0 6px;"><a href="${ML("/plan", "m4_plan", ed.inr)}" style="color:#e63946;">The Bear Market Buy Plan</a>, ${ed.once}: write your plan for this bear market.</li>
      <li style="margin:0 0 6px;"><a href="${ML("/system", "m4_system")}" style="color:#e63946;">The Course</a>, $197 once: learn the whole framework.</li>
    </ul>
    <p style="margin:24px 0 0;">— Torin</p>`, "", ""), ed);
}
function map4Text(_sc, ed = mapEdition(), env = process.env) {
  const aff = affiliateLinks(env);
  return [
    ...CUSTODY.flatMap((t) => [t, ""]),
    ...(aff.length ? ["The two makers I'd look at first:", ...aff.map((a) => `${a.name}: ${a.url} (affiliate)`), ""] : []),
    "The Score keeps coming every Sunday. If you want more before then:",
    `- The Bear Market Buy Plan, ${ed.once}: ${ML("/plan", "m4_plan", ed.inr)}`,
    `- The Course, $197 once: ${ML("/system", "m4_system")}`, "",
    "— Torin",
  ].join("\n");
}
// ── Sequence v2 additions (2026-11-29) ───────────────────────────────────────
const MSUBJECT_Q = "one question about your next buy";
const MSUBJECT_S = "what I got wrong in 2022";
const MSUBJECT_F = "is it too late to plan for this bear market?";

// Day 2: one question and an invitation to reply. No button on purpose: the reply
// is the action. Replies land at REPLY_TO, so that inbox has to be read.
function mapQBody(sc, ed) {
  const d = daysSinceTop(), pct = belowTopPct(sc);
  const where = pct ? `, ${pct}% below it` : "";
  const planUrl = ML("/plan", "mq_plan", ed.inr);
  const calendar = `It's day ${d} since the top${where}. The last two bear markets had printed their lowest close by day 364 and day 378. This one is past both, so the calendar has stopped helping. A rule you wrote down still works.`;
  return {
    html: [
      P("No lesson today. One question."),
      P("<strong>If Bitcoin fell another 20% from here, what would you do?</strong>"),
      P("Not what you'd feel. What you'd do: with which money, on which day."),
      P(calendar),
      P("Hit reply and tell me your answer in a line or two. I read every reply."),
      P(`If you don't have an answer yet, that's the honest one. It's the one the ${ed.price} Plan is for: <a href="${planUrl}" style="color:#e63946;">see inside it first</a>, no account needed.`),
      `<p style="margin:24px 0 0;">— Torin</p>`,
    ].join("\n    "),
    text: [
      "No lesson today. One question.", "",
      "If Bitcoin fell another 20% from here, what would you do?", "",
      "Not what you'd feel. What you'd do: with which money, on which day.", "",
      calendar, "",
      "Hit reply and tell me your answer in a line or two. I read every reply.", "",
      `If you don't have an answer yet, that's the honest one. It's the one the ${ed.price} Plan is for. See inside it first, no account needed: ${planUrl}`, "",
      "— Torin",
    ].join("\n"),
  };
}
function mapQHTML(sc, ed = mapEdition()) { return localize(shell("Cycle Map · one question", mapQBody(sc, ed).html, "", ""), ed); }
function mapQText(sc, ed = mapEdition()) { return mapQBody(sc, ed).text; }

// Day 4: the 2022 story, as /plan already tells it. Nothing here that the page
// does not say.
const STORY = [
  "In 2022 I watched about $30,000 disappear between two college classes.",
  "I had every indicator on the screen. I had plenty of conviction. What I didn't have was one written sentence about what I'd do if price kept falling. So I did nothing until it was gone.",
  "The indicators weren't the problem. They were right there. The problem was that I was deciding in the moment.",
  "So now the deciding happens first. The total. The schedule. The limit orders. The rule for a level that price runs straight through. All of it on a calm day, in writing, before the market gets a vote.",
];
function mapSBody(_sc, ed) {
  const close = `That is what the Bear Market Buy Plan is: a worked example you can copy the structure of, and a worksheet for your own numbers. Mine stay private and yours should too. ${ed.price}, one payment, 30-day refund.`;
  return {
    html: [...STORY.map(P), P(close), `<p style="margin:24px 0 0;">— Torin</p>`].join("\n    "),
    text: [...STORY.flatMap((t) => [t, ""]), close, "", `See inside the Plan: ${ML("/plan", "ms_cta", ed.inr)}`, "", "— Torin"].join("\n"),
  };
}
function mapSHTML(sc, ed = mapEdition()) { return localize(shell("Cycle Map · why I plan in writing", mapSBody(sc, ed).html, `See inside the Plan, ${ed.once} →`, ML("/plan", "ms_cta", ed.inr)), ed); }
function mapSText(sc, ed = mapEdition()) { return mapSBody(sc, ed).text; }

// Day 6: the questions worth asking before buying, answered straight. Every answer
// matches what /plan says the Plan is.
function mapFBody(sc, ed) {
  const d = daysSinceTop(), pct = belowTopPct(sc);
  const down = pct ? `Bitcoin is already ${pct}% below its top. ` : "";
  const qa = [
    [`${down}Isn't it too late to plan?`, `The last two bear markets printed their lowest close on day 364 and day 378 after the top. Today is day ${d}. Whether this cycle's low is behind us or still ahead, nobody can tell you today. A plan is what works either way: what you buy on a schedule, what you buy only at lower prices, and what happens to the money that never gets used.`],
    ["Is it your portfolio?", "No. The examples are fictional on purpose, so the arithmetic is easy to follow. Your numbers go on your own worksheet. Nobody sees them, me included."],
    ["Does it tell me when to buy?", "No. It gives you the structure: a total you can leave alone, a schedule, limit orders below the market, and a written rule for a level that price skips. You make the decisions. The Plan makes sure you make them once, on a calm day."],
    ["What do I get?", "A PDF and a worksheet, opened through Whop right after checkout. The Plan area in Discord. Every revision of the document for the rest of this bear market."],
    ["What if it isn't for me?", `Read it for 30 days. If it isn't worth ${ed.price}, I refund it. No form, no reason needed. One payment, nothing renews.`],
  ];
  const tail = `It includes ${ed.credit} if you take it later.`;
  return {
    html: [
      P("Five questions worth asking before you get the Plan. Straight answers."),
      ...qa.map(([q, a]) => `<p style="margin:0 0 4px;"><strong>${q}</strong></p>\n    <p style="margin:0 0 16px;">${a}</p>`),
      P(tail),
      `<p style="margin:24px 0 0;">— Torin</p>`,
    ].join("\n    "),
    text: [
      "Five questions worth asking before you get the Plan. Straight answers.", "",
      ...qa.flatMap(([q, a]) => [q.toUpperCase(), a, ""]),
      tail, "",
      `The Plan (${ed.once}): ${ML("/plan", "mf_cta", ed.inr)}`, "",
      "— Torin",
    ].join("\n"),
  };
}
function mapFHTML(sc, ed = mapEdition()) { return localize(shell("Cycle Map · straight answers", mapFBody(sc, ed).html, `Get the Plan, ${ed.once} →`, ML("/plan", "mf_cta", ed.inr)), ed); }
function mapFText(sc, ed = mapEdition()) { return mapFBody(sc, ed).text; }

// ── PLAN FOLLOW-UP (drafted 2026-12-01 for Torin's review; OFF) ──────────────────
// Three emails for Cycle Map sign-ups that point at /plan, replacing v2's days 2 to 6
// (mq, m2, ms, mf) when switched on:
//   day 3   fp1  what the Plan is, in one sitting (facts as /plan states them)
//   day 5   fp2  the free four-line version, and a reply ask (no button)
//   day 7   fp3  who it is and is not for, the refund, the last email about the Plan
// m1 (day 1), m4 (day 8) and m3 (day 10) are unchanged, so nobody gets more than the
// seven map emails v2 already sends.
// OFF unless BOTH env vars are set: MAP_PLAN_FOLLOWUP=on and MAP_PLAN_FOLLOWUP_FROM=<ISO
// date>. Only sign-ups created on or after that date switch; anyone mid-sequence
// finishes the sequence they started. Nothing here changes a send time, a price or a link
// target. Copy lives in DRAFTS_FOR_TORIN.md and is Torin's to approve before the flag is set.
const MSUBJECT_P1 = "the Plan, in one sitting";
const MSUBJECT_P2 = "the free version, four lines";
const MSUBJECT_P3 = "last note on the Plan";
function mapP1Body(_sc, ed) {
  const url = ML("/plan", "fp1_see", ed.inr);
  const lines = [
    "One concrete email, so you can decide without guessing what the Plan is.",
    "It's a PDF and a worksheet. You open it through Whop after checkout. The Plan area in Discord opens when you connect Discord inside Whop.",
  ];
  const parts = [
    "<strong>The method.</strong> How I split money between scheduled buys and limit orders, and why I write the rules down first.",
    "<strong>A worked budget.</strong> An invented 1,000-unit budget, so the arithmetic is visible: fees, rounding, and the money open orders hold.",
    "<strong>A worksheet for your own numbers.</strong> Yours to fill in. Nobody sees it, me included.",
  ];
  const close = [
    "You do it in one sitting. The total. The schedule. The limit orders. The rule if price keeps falling. Then you stop watching the chart.",
    `You can look inside before you pay: <a href="${url}" style="color:#e63946;">the preview</a>, no account needed.`,
  ];
  const strip = (h) => h.replace(/<[^>]+>/g, "");
  return {
    html: [...lines.map(P), `<ol style="margin:0 0 16px;padding-left:20px;">${parts.map((x) => `<li style="margin:0 0 8px;">${x}</li>`).join("")}</ol>`, ...close.map(P), `<p style="margin:24px 0 0;">— Torin</p>`].join("\n    "),
    text: [...lines.flatMap((t) => [t, ""]), ...parts.map((x, i) => `${i + 1}. ${strip(x)}`), "", close[0], "", `You can look inside before you pay, no account needed: ${url}`, "", `The Plan (${ed.once}): ${ML("/plan", "fp1_cta", ed.inr)}`, "", "— Torin"].join("\n"),
  };
}
function mapP1HTML(sc, ed = mapEdition()) { return localize(shell("Cycle Map · the Plan, in one sitting", mapP1Body(sc, ed).html, `See inside the Plan, ${ed.once} →`, ML("/plan", "fp1_cta", ed.inr)), ed); }
function mapP1Text(sc, ed = mapEdition()) { return mapP1Body(sc, ed).text; }

function mapP2Body(_sc, ed) {
  const url = ML("/plan", "fp2_plan", ed.inr);
  const steps = [
    "<strong>The total.</strong> The most you will put into Bitcoin during this bear market. One number.",
    "<strong>The schedule.</strong> How much goes in on a calendar, whatever price does.",
    "<strong>The limit orders.</strong> How much waits at lower prices. Money sitting in an open order counts as spent.",
    "<strong>The rule.</strong> What you do if price runs straight through a level you set.",
  ];
  const strip = (h) => h.replace(/<[^>]+>/g, "");
  const intro = "You don't need the Plan to take the first step. Here is the free version. Ten minutes, a pen, four lines:";
  const after = "If the four lines fit on a card, you have a plan. The Plan is the longer version: the same four, a worked budget, and a worksheet, so the arithmetic is checked before you need it.";
  const reply = "Hit reply and send me line four if you want. I read the replies.";
  return {
    html: [P(intro), `<ol style="margin:0 0 16px;padding-left:20px;">${steps.map((x) => `<li style="margin:0 0 8px;">${x}</li>`).join("")}</ol>`, P(after), P(reply), P(`The Plan is ${ed.once} if you want it: <a href="${url}" style="color:#e63946;">see inside it first</a>.`), `<p style="margin:24px 0 0;">— Torin</p>`].join("\n    "),
    text: [intro, "", ...steps.map((x, i) => `${i + 1}. ${strip(x)}`), "", after, "", reply, "", `The Plan is ${ed.once} if you want it. See inside it first: ${url}`, "", "— Torin"].join("\n"),
  };
}
function mapP2HTML(sc, ed = mapEdition()) { return localize(shell("Cycle Map · the free version", mapP2Body(sc, ed).html, "", ""), ed); }
function mapP2Text(sc, ed = mapEdition()) { return mapP2Body(sc, ed).text; }

function mapP3Body(_sc, ed) {
  const lines = [
    "Last email about the Plan itself. Short, so you can decide and move on.",
    "<strong>It's for you if</strong> you hold Bitcoin or plan to buy during this bear market, and you'd rather decide on a calm day than in the moment.",
    "<strong>It isn't for you if</strong> you don't plan to buy, or you want someone to tell you when. It doesn't do that.",
    `If it isn't worth ${ed.price}, I refund it within 30 days. No form, no reason needed. One payment, nothing renews. It includes ${ed.credit} if you take it later.`,
    `If you're not buying, that's fine. The Cycle Map stays yours, and the live Score stays free at <a href="${ML("/cycle", "fp3_score", ed.inr)}" style="color:#e63946;">liftoffr.com/cycle</a>.`,
  ];
  const strip = (h) => h.replace(/<[^>]+>/g, "");
  return {
    html: [...lines.map(P), `<p style="margin:24px 0 0;">— Torin</p>`].join("\n    "),
    text: [...lines.slice(0, 4).flatMap((t) => [strip(t), ""]), `If you're not buying, that's fine. The Cycle Map stays yours, and the live Score stays free: ${ML("/cycle", "fp3_score", ed.inr)}`, "", `The Plan (${ed.once}): ${ML("/plan", "fp3_cta", ed.inr)}`, "", "— Torin"].join("\n"),
  };
}
function mapP3HTML(sc, ed = mapEdition()) { return localize(shell("Cycle Map · last note on the Plan", mapP3Body(sc, ed).html, `Get the Plan, ${ed.once} →`, ML("/plan", "fp3_cta", ed.inr)), ed); }
function mapP3Text(sc, ed = mapEdition()) { return mapP3Body(sc, ed).text; }

// Original schedule. Still used for sign-ups before the v2 start date.
const MAP_STEPS_V1 = [
  { lo: 1.0, hi: 2.0, subj: MSUBJECT_1, html: map1HTML, text: map1Text, key: "m1" },
  { lo: 3.0, hi: 4.0, subj: MSUBJECT_2, html: map2HTML, text: map2Text, key: "m2" },
  { lo: 5.0, hi: 6.0, subj: MSUBJECT_3, html: map3HTML, text: map3Text, key: "m3" },
  { lo: 8.0, hi: 9.0, subj: MSUBJECT_4, html: map4HTML, text: map4Text, key: "m4" },
];
// Sequence v2: three more emails while interest is fresh, and the Course moved
// from day 5 to day 10, after the Plan has had its week. Keys m1 to m4 are
// unchanged, so the idempotency keys of the original emails still match.
const MAP_STEPS_V2 = [
  { lo: 1.0,  hi: 2.0,  subj: MSUBJECT_1, html: map1HTML, text: map1Text, key: "m1" },
  { lo: 2.0,  hi: 3.0,  subj: MSUBJECT_Q, html: mapQHTML, text: mapQText, key: "mq" },
  { lo: 3.0,  hi: 4.0,  subj: MSUBJECT_2, html: map2HTML, text: map2Text, key: "m2" },
  { lo: 4.0,  hi: 5.0,  subj: MSUBJECT_S, html: mapSHTML, text: mapSText, key: "ms" },
  { lo: 6.0,  hi: 7.0,  subj: MSUBJECT_F, html: mapFHTML, text: mapFText, key: "mf" },
  { lo: 8.0,  hi: 9.0,  subj: MSUBJECT_4, html: map4HTML, text: map4Text, key: "m4" },
  { lo: 10.0, hi: 11.0, subj: MSUBJECT_3, html: map3HTML, text: map3Text, key: "m3" },
];
// Sign-ups created on or after this instant get v2; earlier ones finish v1, so no
// one receives the Course email on day 5 and again on day 10. The env override
// (MAP_SEQUENCE_V2_FROM, an ISO date) exists for the tests and for moving the date
// without a code change.
const MAP_V2_DEFAULT_FROM = "2026-11-30T00:00:00Z";
// Plan follow-up: replaces v2 days 2 to 6 for sign-ups made on or after
// MAP_PLAN_FOLLOWUP_FROM. Both variables are required, so unsetting either turns it off.
export const MAP_STEPS_FOLLOWUP = [
  { lo: 1.0,  hi: 2.0,  subj: MSUBJECT_1,  html: map1HTML,  text: map1Text,  key: "m1" },
  { lo: 3.0,  hi: 4.0,  subj: MSUBJECT_P1, html: mapP1HTML, text: mapP1Text, key: "fp1", dedupe: "m2" }, // same day-3 slot as v2 m2: shares its idempotency key, so a rerun after a switch can never send both
  { lo: 5.0,  hi: 6.0,  subj: MSUBJECT_P2, html: mapP2HTML, text: mapP2Text, key: "fp2" },
  { lo: 7.0,  hi: 8.0,  subj: MSUBJECT_P3, html: mapP3HTML, text: mapP3Text, key: "fp3" },
  { lo: 8.0,  hi: 9.0,  subj: MSUBJECT_4,  html: map4HTML,  text: map4Text,  key: "m4" },
  { lo: 10.0, hi: 11.0, subj: MSUBJECT_3,  html: map3HTML,  text: map3Text,  key: "m3" },
];
// Strict on purpose: only the exact string "on", and only a real UTC timestamp such as
// 2026-12-08T00:00:00Z. Anything else (" ON ", "true", 2026-11-31, a date-only value)
// leaves the follow-up OFF. The cutoff must also be on or after the v2 start, so a
// sign-up can never be switched out of a sequence it began on a different schedule.
// Set the cutoff LATER than the moment you deploy: a cutoff in the past would switch
// sign-ups that already received part of v2.
const FOLLOWUP_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;
export function strictUtc(v) {
  const m = FOLLOWUP_ISO.exec(String(v || ""));
  if (!m) return NaN;
  const t = Date.parse(v);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 19) === v.slice(0, 19) ? t : NaN;
}
export function mapFollowupOn(env, made) {
  if (env.MAP_PLAN_FOLLOWUP !== "on") return false;
  const from = strictUtc(env.MAP_PLAN_FOLLOWUP_FROM);
  const v2 = Date.parse(env.MAP_SEQUENCE_V2_FROM || MAP_V2_DEFAULT_FROM);
  return Number.isFinite(from) && Number.isFinite(v2) && from >= v2 && Number.isFinite(made) && made >= from;
}
export function mapStepsFor(createdAt, env = process.env) {
  const from = Date.parse(env.MAP_SEQUENCE_V2_FROM || MAP_V2_DEFAULT_FROM);
  const made = parseResendTime(createdAt);
  if (!(Number.isFinite(from) && Number.isFinite(made) && made >= from)) return MAP_STEPS_V1;
  return mapFollowupOn(env, made) ? MAP_STEPS_FOLLOWUP : MAP_STEPS_V2;
}
// Reads the map contact properties. Throws on API failure so the caller can
// fail closed (skip the contact this run) rather than send the wrong sequence.
async function mapContactOf(contactId) {
  const r = await resendRequest(`https://api.resend.com/contacts/${encodeURIComponent(contactId)}`, {
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, Accept: "application/json" },
  });
  if (!r.ok) throw new Error(`contact read failed (${r.status})`);
  const c = await r.json();
  return { leadMagnet: c?.properties?.lead_magnet?.value || null, country: c?.properties?.country?.value || null };
}
// ═════════════════════════════════════════════════════════════════════════════
// QUIZ SEQUENCE — the segmented 7-email nurture (04-email-sequence.md)
//
// Entry point is the cycle-position quiz at /quiz. Email 1 (Day 0, "the result")
// is sent inline by api/subscribe.js on submit; emails 2-7 are fired from here
// off the contact's age, exactly like every other sequence in this file.
//
// Cadence: Day 1, 3, 5, 7, 10, 14. Then the segment drops to the Sunday Score.
//
// DORMANT until RESEND_QUIZ_AUDIENCE_ID is set in Vercel. That is deliberate:
// the audience has to exist before anything can be sent to it, and the whole
// documented advantage of this structure is that ONLY the segment that raised
// its hand gets pitched. Running it against the untagged free list would make
// it a newsletter and throw away the mechanism. See QUIZ_SETUP.md.
//
// Compliance applied to every email below: no dollar outcomes, no percentages
// presented as achievable, no "called", educational framing, disclaimer in the
// footer of every send.
// ═════════════════════════════════════════════════════════════════════════════
const QSUBJECT_2 = "i built this because i lost $30,000";
const QSUBJECT_3 = "don't trust my backtest";
const QSUBJECT_4 = "the two-sided problem nobody sells a fix for";
const QSUBJECT_5 = "a buying plan you can inspect before deciding";
const QSUBJECT_6 = "no. (a reply to the most common question i get)";
const QSUBJECT_7 = "last one from me about this";

// Per-segment paragraph swaps. Emails 2 and 5 are the only ones that change —
// everything else is identical across segments, which keeps the sequence
// maintainable and keeps the personalisation where it actually earns its keep.
const QSEG_E2 = {
  ROUNDTRIPPED: "You told me in the quiz you've been through this. Then you already know the part I'm describing, and you know it isn't about information.",
  SITTING: "You said you're holding and not sure what to do. That's exactly where I was. It doesn't feel like a decision, which is what makes it dangerous — doing nothing is a position.",
  ACCUMULATING: "You said you're still buying. Good — that's the easy half. The hard half is the one nobody writes down, and you'll need it sooner than feels necessary.",
  NEW: "You said you're early in this. Genuinely the best possible time to hear it, because you can build the rule before you have anything at stake in it.",
};
const QSEG_E5 = {
  ROUNDTRIPPED: "Given what you told me in the quiz, the part I'd point you at is the fallback rule — for when price never touches a level and you have no plan for that. That's the failure mode that gets people who've already been burned once.",
  NEW: "Honestly: you probably don't need this yet. The free layer has the score, the brief and the framework, and it'll still be free in six months. I'd rather you use that for a while first.",
  SITTING: "",
  ACCUMULATING: "",
};

const QL = (path, content) =>
  `https://liftoffr.com${path}?utm_source=resend&utm_medium=email&utm_campaign=quiz&utm_content=${content}`;

// Text bodies are assembled from arrays with optional segment paragraphs, so a
// blank segment would otherwise leave a triple newline. Normalise on the way out.
function tjoin(lines) {
  return lines.filter((l) => l !== null && l !== undefined).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function scoreLine(sc) {
  if (!sc || typeof sc.score !== "number") return "";
  return `<p style="margin:0 0 16px;">Today's score: <strong>${sc.score.toFixed(1)}</strong> — ${sc.zone}. <a href="${QL("/cycle", "score_link")}" style="color:#e63946;">See it live →</a></p>`;
}
function scoreLineText(sc) {
  if (!sc || typeof sc.score !== "number") return "";
  return `Today's score: ${sc.score.toFixed(1)} — ${sc.zone}. ${QL("/cycle", "score_link")}\n`;
}

function quiz2HTML(seg, sc) {
  return shell("Day 1",
    `<p style="margin:0 0 16px;">The $30,000 round trip in 2022 is what made me take a written plan seriously.</p>
     <p style="margin:0 0 16px;">I did nothing. Then I did nothing for a while longer. Then it was 2022 and about <strong>$30,000</strong> had gone up and come all the way back down, and the only thing I'd actually done was watch.</p>
     <p style="margin:0 0 16px;">Here's what I got wrong, and it isn't the part people expect. <strong>I wasn't wrong about the data. I was wrong about myself.</strong> I assumed that when the moment came I'd act on what I knew, and it turns out that's not how anyone works. In the moment there's always a reason it's different this time, and the reason is always available, and it's always convincing.</p>
     ${QSEG_E2[seg] ? `<p style="margin:0 0 16px;color:#555;font-style:italic;">${QSEG_E2[seg]}</p>` : ""}
     <p style="margin:0 0 16px;">The fix wasn't more data. It was writing the decision down before the moment arrived, when I was calm and nothing was happening.</p>
     ${scoreLine(sc)}
     <p style="margin:24px 0 0;">— Torin</p>`,
    "", "");
}
function quiz2Text(seg, sc) {
  return tjoin(["The $30,000 round trip in 2022 is what made me take a written plan seriously.","",
    "I did nothing. Then I did nothing for a while longer. Then it was 2022 and about $30,000 had gone up and come all the way back down, and the only thing I'd actually done was watch.","",
    "Here's what I got wrong, and it isn't the part people expect. I wasn't wrong about the data. I was wrong about myself. I assumed that when the moment came I'd act on what I knew, and it turns out that's not how anyone works. In the moment there's always a reason it's different this time, and the reason is always available, and it's always convincing.","",
    QSEG_E2[seg] || null, QSEG_E2[seg] ? "" : null,
    "The fix wasn't more data. It was writing the decision down before the moment arrived, when I was calm and nothing was happening.","",
    scoreLineText(sc) || null, "— Torin"]);
}

function quiz3HTML(seg, sc) {
  return shell("Day 3",
    `<p style="margin:0 0 16px;">I want to explain something about my own receipts page, because most people in this industry won't and it matters.</p>
     <p style="margin:0 0 16px;">There are <strong>64 scored zone changes</strong> on that page, running back to 2011. Thirty-five were followed by a higher Bitcoin price 30 days later &mdash; but that is not a hit rate and I will not relabel it as one, because the 64 mix opposing signal types: a rise after an EXIT crossing is a miss, not a hit. Scored directionally, the model was right on <strong>21 of 46</strong> at 30 days and <strong>25 of 46</strong> at 180, and neither is distinguishable from chance. All 64 are up there with the dates and the outcomes.</p>
     <p style="margin:0 0 16px;"><strong>Every one of them is a backtest.</strong></p>
     <p style="margin:0 0 16px;">That means I built the formula, then ran it against history. It is not a record of calls I made at the time. I mark every row that way, because here's the uncomfortable thing about backtests: a formula tested against the same history it was designed on will always look better than it deserves to. Mine included. That's not a criticism of my model, it's a property of all of them, and anyone showing you a clean backtest without saying so is either careless or counting on you not to ask.</p>
     <p style="margin:0 0 16px;">So here's what I'm <em>not</em> going to do: promise you a live track record I'd then have to remember to keep. <strong>Here's what you can check instead, today.</strong></p>
     <p style="margin:0 0 16px;">The Score is computed from <a href="https://colintalkscrypto.com/cbbi/" style="color:#e63946;">CBBI's public daily data</a> using the weights published on every indicator page. Pick any date on the receipts page, pull the same source, and recompute it. That's better than a log I keep myself, because it doesn't require trusting me to keep it honestly.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "Go read it →", QL("/receipts", "e3_receipts"));
}
function quiz3Text() {
  return tjoin(["I want to explain something about my own receipts page, because most people in this industry won't and it matters.","",
    "There are 64 scored zone changes on that page, running back to 2011. Thirty-five were followed by a higher Bitcoin price 30 days later - but that is not a hit rate and I will not relabel it as one, because the 64 mix opposing signal types: a rise after an EXIT crossing is a miss, not a hit. Scored directionally, the model was right on 21 of 46 at 30 days and 25 of 46 at 180, and neither is distinguishable from chance. All 64 are up there with the dates and the outcomes.","",
    "EVERY ONE OF THEM IS A BACKTEST.","",
    "That means I built the formula, then ran it against history. It is not a record of calls I made at the time. I mark every row that way, because a formula tested against the same history it was designed on will always look better than it deserves to. Mine included. That's a property of all of them, and anyone showing you a clean backtest without saying so is either careless or counting on you not to ask.","",
    "So here's what I'm NOT going to do: promise you a live track record I'd then have to remember to keep. Here's what you can check instead, today.","",
    "The Score is computed from CBBI's public daily data (colintalkscrypto.com/cbbi) using the weights published on every indicator page. Pick any date on the receipts page, pull the same source, and recompute it. That's better than a log I keep myself, because it doesn't require trusting me to keep it honestly.","",
    "Go read it: " + QL("/receipts", "e3_receipts"),"","— Torin"]);
}

function quiz4HTML(seg, sc) {
  return shell("Day 5",
    `<p style="margin:0 0 16px;">There's an enormous amount of content telling you when to buy. There's almost none telling you when to stop.</p>
     <p style="margin:0 0 16px;">That's not an accident. <em>"Buy"</em> is easy to publish — it's shareable, it's optimistic, and nobody can prove you wrong for years. <em>"Here's the price where I sell"</em> is a number people can hold you to next month.</p>
     <p style="margin:0 0 16px;">So most people arrive at the top of a cycle with a lot of conviction and no exit, and they give it back. That's what happened in 2017. It's what happened to me through 2022. It'll happen again, because the mechanism that causes it isn't information, it's the absence of a written rule.</p>
     <p style="margin:0 0 10px;">What I actually do about it, in three parts:</p>
     <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:18px 20px;margin:0 0 18px;font-size:14px;line-height:1.8;color:#333;">
       <div><strong>One number.</strong> Nine indicators, weighted, 0 to 100. Not nine charts to interpret — one number and a verdict.</div>
       <div><strong>Written levels.</strong> Prices decided in advance, in writing, when nothing is happening.</div>
       <div><strong>A rule for doing nothing.</strong> Most days the score says nothing changed. That's the system working. The point is to stop you acting on days when nothing changed.</div>
     </div>
     ${scoreLine(sc)}
     <p style="margin:24px 0 0;">— Torin</p>`,
    "", "");
}
function quiz4Text(seg, sc) {
  return tjoin(["There's an enormous amount of content telling you when to buy. There's almost none telling you when to stop.","",
    "That's not an accident. 'Buy' is easy to publish — shareable, optimistic, and nobody can prove you wrong for years. 'Here's the price where I sell' is a number people can hold you to next month.","",
    "So most people arrive at the top of a cycle with a lot of conviction and no exit, and they give it back. That's what happened in 2017. It's what happened to me through 2022. The mechanism isn't information, it's the absence of a written rule.","",
    "What I actually do about it, in three parts:",
    "  ONE NUMBER. Nine indicators, weighted, 0 to 100. Not nine charts to interpret — one number and a verdict.",
    "  WRITTEN LEVELS. Prices decided in advance, in writing, when nothing is happening.",
    "  A RULE FOR DOING NOTHING. Most days the score says nothing changed. That's the system working.","",
    scoreLineText(sc) || null, "— Torin"]);
}

function quiz5HTML(seg, sc) {
  return shell("Day 7",
    `<p style="margin:0 0 16px;">Everything I've sent you so far is free and stays free. <strong>This is the one email where I tell you about the thing that isn't.</strong></p>
     <p style="margin:0 0 16px;">The Plan walks through a fictional budget, compares scheduled purchases with conditional orders, and gives you worksheets for your own decisions. Material document updates remain included for this bear market.</p>
     <p style="margin:0 0 16px;">It's <strong>$29 at checkout, tax included.</strong> One payment. Nothing renews.</p>
     <p style="margin:0 0 10px;"><strong>What it isn't</strong>, because this matters more than what it is:</p>
     <div style="background:#fafafa;border:1px solid #eee;border-radius:10px;padding:18px 20px;margin:0 0 18px;font-size:14px;line-height:1.75;color:#333;">
       <div style="margin-bottom:10px;">It isn't a course. The full course is available separately in The Cycle System. This document teaches planning with fictional examples, execution checks and blank worksheets.</div>
       <div style="margin-bottom:10px;">It does not predict which orders will fill. It gives you a review process for a changed assumption or an unfilled order.</div>
       <div>It isn't advice for you. It uses fictional examples and worksheets for your own review. You decide what to do with your own money.</div>
     </div>
     ${QSEG_E5[seg] ? `<p style="margin:0 0 16px;color:#555;font-style:italic;">${QSEG_E5[seg]}</p>` : ""}
     <p style="margin:0 0 16px;"><strong>And the direct version:</strong> if $29 is money you'd notice missing right now, don't spend it here. I mean that. The free side has the score, the brief and the framework, and it isn't going anywhere.</p>
     <p style="margin:0 0 16px;">30 days to change your mind, no form, no reason needed.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "If it's useful — $29, once →", QL("/plan", "e5_plan"));
}
function quiz5Text(seg, sc) {
  return tjoin(["Everything I've sent you so far is free and stays free. This is the one email where I tell you about the thing that isn't.","",
    "The Plan walks through a fictional budget, compares scheduled purchases with conditional orders, and gives you worksheets for your own decisions. Material document updates remain included for this bear market.","",
    "It's $29 at checkout, tax included. One payment. Nothing renews.","",
    "WHAT IT ISN'T, because this matters more than what it is:",
    "  It isn't a course. The full course is available separately in The Cycle System. This document teaches planning with fictional examples, execution checks and blank worksheets.",
    "  It does not predict which orders will fill. It gives you a review process for changed assumptions and unfilled orders.",
    "  It isn't advice for you. It uses fictional examples and worksheets for your own review.","",
    QSEG_E5[seg] || null, QSEG_E5[seg] ? "" : null,
    "And the direct version: if $29 is money you'd notice missing right now, don't spend it here. I mean that. The free side has the score, the brief and the framework, and it isn't going anywhere.","",
    "If it's useful: " + QL("/plan", "e5_plan"),
    "30 days to change your mind, no form, no reason needed.","","— Torin"]);
}

function quiz6HTML(seg, sc) {
  return shell("Day 10",
    `<p style="margin:0 0 16px;">Three things people write back with. All fair.</p>
     <p style="margin:0 0 8px;"><strong>"I can get these indicators free."</strong></p>
     <p style="margin:0 0 16px;color:#555;">You can, and you should. CBBI, LookIntoBitcoin and Bitbo are free and they're good — my score is built on the same public data. I'm not selling you the numbers. What none of those sites will give you is a verdict, because none of them has a person attached who can be held to one. I publish one number, what I think it means, and the calculation behind it, with my name on it.</p>
     <p style="margin:0 0 8px;"><strong>"How do I know this isn't a scam?"</strong></p>
     <p style="margin:0 0 16px;color:#555;">You don't, yet, and that's the correct default for a faceless crypto account asking you for money. So check before you pay. The score is public. The receipts are public and the losses are on them. The Discord is free to read. And I'll never tell you what you'll make, because I don't know and neither does anyone who says otherwise.</p>
     <p style="margin:0 0 8px;"><strong>"What if the levels never get hit?"</strong></p>
     <p style="margin:0 0 16px;color:#555;">A level in my plan may never be reached. The document explains how I interpret that scenario and the fallback rule I use, because the most common way a ladder fails isn't being wrong — it's price running away while you have no rule for it.</p>
     ${scoreLine(sc)}
     <p style="margin:24px 0 0;">— Torin</p>`,
    "", "");
}
function quiz6Text(seg, sc) {
  return tjoin(["Three things people write back with. All fair.","",
    "\"I CAN GET THESE INDICATORS FREE.\"",
    "You can, and you should. CBBI, LookIntoBitcoin and Bitbo are free and they're good — my score is built on the same public data. I'm not selling you the numbers. What none of those sites will give you is a verdict, because none of them has a person attached who can be held to one.","",
    "\"HOW DO I KNOW THIS ISN'T A SCAM?\"",
    "You don't, yet, and that's the correct default for a faceless crypto account asking you for money. So check before you pay. The score is public. The receipts are public and the losses are on them. The Discord is free to read. And I'll never tell you what you'll make, because I don't know and neither does anyone who says otherwise.","",
    "\"WHAT IF THE LEVELS NEVER GET HIT?\"",
    "A level in my plan may never be reached. The document explains how I interpret that scenario and the fallback rule I use.","",
    scoreLineText(sc) || null, "— Torin"]);
}

function quiz7HTML(seg, sc) {
  const zone = sc && typeof sc.score === "number" ? `<strong>${sc.score.toFixed(1)}</strong>, which is ${sc.zone}` : "on the dashboard";
  return shell("Day 14 · last one",
    `<p style="margin:0 0 16px;">This is the last email I'll send you about the $29 plan. After this you'll get the Sunday score and nothing else, unless you ask.</p>
     <p style="margin:0 0 16px;">Where things stand: the score is ${zone}.</p>
     <p style="margin:0 0 16px;">If you want the planning examples and worksheets, they're <a href="${QL("/plan", "e7_plan")}" style="color:#e63946;">here</a> — $29 once, 30 days to change your mind.</p>
     <p style="margin:0 0 16px;">If you don't, that's genuinely fine. The score stays free, the brief stays free, the Discord stays open, and the receipts stay up. That was all true before you got this email and it'll be true in six months.</p>
     <p style="margin:0 0 16px;">The only thing I'd actually push you on, and it costs nothing: <strong>write down the price you'd sell at.</strong> Not the price you think it'll hit — the price at which you'd take money off the table. Put it in your notes app. Do it on a boring day when nothing's happening, because that's the only time anyone can think clearly about it.</p>
     <p style="margin:0 0 16px;">That one habit is worth more than anything I sell.</p>
     <p style="margin:24px 0 0;">— Torin</p>`,
    "", "");
}
function quiz7Text(seg, sc) {
  const zone = sc && typeof sc.score === "number" ? `${sc.score.toFixed(1)}, which is ${sc.zone}` : "on the dashboard";
  return tjoin(["This is the last email I'll send you about the $29 plan. After this you'll get the Sunday score and nothing else, unless you ask.","",
    `Where things stand: the score is ${zone}.`,"",
    "If you want the planning examples and worksheets: " + QL("/plan", "e7_plan") + " — $29 once, 30 days to change your mind.","",
    "If you don't, that's genuinely fine. The score stays free, the brief stays free, the Discord stays open, and the receipts stay up. That was all true before you got this email and it'll be true in six months.","",
    "The only thing I'd actually push you on, and it costs nothing: WRITE DOWN THE PRICE YOU'D SELL AT. Not the price you think it'll hit — the price at which you'd take money off the table. Put it in your notes app. Do it on a boring day when nothing's happening, because that's the only time anyone can think clearly about it.","",
    "That one habit is worth more than anything I sell.","","— Torin"]);
}

// Resolve a contact's quiz segment. Preferred source is a per-segment audience
// (RESEND_QUIZ_AUDIENCE_ROUNDTRIPPED etc). With a single pooled audience there
// is no per-contact tag available from the Resend contacts API, so the sequence
// falls back to the neutral copy — every email still reads correctly without a
// segment, the two personalised paragraphs simply don't render.
const QUIZ_SEGMENTS = ["ROUNDTRIPPED", "ACCUMULATING", "SITTING", "NEW"];

async function fetchScoreSafe() {
  try {
    const r = await fetch("https://liftoffr.com/api/cycle-score", { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

async function fetchContacts() {
  return (await listAudienceContacts(process.env.RESEND_AUDIENCE_ID, process.env.RESEND_API_KEY)).filter(c=>c.email&&!c.unsubscribed);
}
async function fetchAudience(aud) {
  return (await listAudienceContacts(aud, process.env.RESEND_API_KEY)).filter(c=>c.email&&!c.unsubscribed);
}

async function sendResend({ to, subject, text, html, idempotencyKey, tag, campaign = "welcome" }) {
  // Real one-click unsubscribe: replace the literal {{{RESEND_UNSUBSCRIBE_URL}}}
  // token (Resend only substitutes it for Broadcasts, not transactional sends)
  // and set List-Unsubscribe headers (RFC 8058).
  const uu = unsubUrl(to);
  html = (html || "").replace(/\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/g, uu);
  text = (text || "") + `\n\n${disclosureText("")}\n\nUnsubscribe: ${uu}`;
  const r = await resendRequest("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
      "User-Agent": "liftoffr-welcome-followup/1.0",
    },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      headers: unsubscribeHeaders(uu),
      to: [to],
      reply_to: REPLY_TO,
      subject,
      text,
      html,
      tags: [
        { name: "campaign", value: campaign },
        { name: "step", value: tag },
      ],
    }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(data));
  return data.id;
}

// Age bands of the generic free sequence (must match the if-chain in the handler).
const GENERIC_BANDS = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [12, 13], [18, 19]];
// True when some free-list email (map or generic) could be due at this age. Used to
// skip the per-contact property lookup for everyone with nothing due today.
function freeStepDue(createdAt, age) {
  return GENERIC_BANDS.some(([lo, hi]) => age >= lo && age < hi) ||
    mapStepsFor(createdAt).some((st) => age >= st.lo && age < st.hi);
}
// Wall-clock budget per run, measured from handler start. The function limit is 300 s
// (fluid, Hobby); no new contact is started after the budget, so a large cohort is
// logged as deferred rather than cut mid-send. Deferred emails are NOT carried over:
// the next run sends only what is due then (the no-backlog rule). Plan buyers and the
// quiz list are processed before the free list so paying customers go first.
const RUN_BUDGET_MS = 170000; // worst case per contact (lookup + send, 3 x 15 s timeouts each) is ~100 s
// NaN when created_at cannot be read. Callers count that as bad_date (logged loudly),
// never as an ordinary skip: a silent NaN is what hid the 10 Nov - 3 Dec outage.
// Backlog rule: each step owns one 24-hour age band and a contact matches at most one
// step per run, so missed emails are never replayed; a contact gets only the step
// whose band they are in today. Idempotency-Key <step>-<contact> covers cron retries.
export function ageDays(createdAt, now = Date.now()) {
  return (now - parseResendTime(createdAt)) / 86400000;
}

// ── DCA absence watchdog ─────────────────────────────────────────────────────
// This cron runs at 17:00 UTC — INDEPENDENT of the DCA cron at 15:00. Its job is
// to catch the failure mode that hid for 103 days: silence, which until now
// looked identical to success. If the plan expects a daily USDC buy but no
// BTC-USDC fill has cleared in DCA_SILENT_DAYS days, it says so — whether the DCA
// cron is erroring, getting rejected, or not firing at all. Living in a separate
// cron means it still fires even if cron-weekly-score stops entirely. Read-only:
// it reads fills and posts an alert; it places nothing.
const DCA_SILENT_DAYS = 3;
async function dcaWatchdog(baseUrl) {
  const pw = process.env.DASHBOARD_PASSWORD;
  if (!pw) return { skipped: true, reason: "no DASHBOARD_PASSWORD" };

  const todayIso = new Date().toISOString().slice(0, 10);
  if (DCA_MODE === "risk-weighted" && todayIso > DCA_HORIZON_END)
    return { ok: true, reason: "past DCA horizon — daily leg intentionally complete" };
  const sched = dcaForDate(todayIso);
  if (!sched.usdc) return { ok: true, reason: "no USDC leg scheduled in this window" };

  let trades;
  try {
    const r = await fetch(`${baseUrl}/api/coinbase-sync`, {
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Basic ${Buffer.from(`cron:${pw}`).toString("base64")}` },
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(d.trades)) return { skipped: true, reason: `coinbase-sync ${r.status}` };
    trades = d.trades;
  } catch (e) {
    return { skipped: true, reason: String(e).slice(0, 200) };
  }

  const cutoff = new Date(Date.now() - DCA_SILENT_DAYS * 864e5).toISOString().slice(0, 10);
  // Window-SUM gate (updated 2026-09-12 for split orders). A day may now be
  // placed as several sub-$250 orders, so each fill is a fraction of the daily
  // amount — a per-fill size gate would reject every split-order fill and go
  // blind, the exact failure this watchdog exists to catch. Instead sum all
  // BTC-USDC BUY fills in the window and require at least half a single day's
  // base to have cleared. That is split-order-proof (it sums), ignores a $10
  // test buy (far below half a day), and does not false-alarm when risk
  // weighting throttles the rate (a healthy window is many days x base, well
  // above the floor).
  const usdcBuys = trades.filter((t) =>
    (t.type || "buy") === "buy" &&
    String(t.notes || "").includes("BTC-USDC") &&
    String(t.date || "").slice(0, 10) >= cutoff
  );
  const windowUsd = usdcBuys.reduce((s, t) => s + Number(t.usd || 0), 0);
  const aliveFloor = Math.max(1, sched.usdc * 0.5);   // half of one day's base
  if (windowUsd >= aliveFloor) {
    return { ok: true, windowUsd: Math.round(windowUsd), fills: usdcBuys.length, since: cutoff, aliveFloor };
  }

  // Absence — the exact signature of the original outage.
  const msg =
    `\u26a0\ufe0f **DCA WATCHDOG \u2014 no BTC-USDC fill in ${DCA_SILENT_DAYS} days.**\n` +
    `The USDC DCA leg is scheduled at **$${sched.usdc}/day** but nothing has cleared since **${cutoff}**.\n` +
    "That means the 15:00 UTC cron is not firing, or its orders are being rejected. " +
    "Check #auto-buy-log for today's heartbeat and the Vercel logs for /api/cron-weekly-score.\n\n" +
    "_This watchdog runs from the 17:00 cron, independently of the DCA, and is read-only._";
  await postToChannel(AUTO_BUY_LOG_CHANNEL, msg).catch(() => {});
  await sendOwnerDM(msg).catch(() => {});
  return { alerted: true, since: cutoff, scheduledUsdc: sched.usdc };
}

export default async function handler(req, res) {
  const expected = process.env.CRON_SECRET;
  const got = req.headers["authorization"] || "";
  const authed = Boolean(expected) && got === `Bearer ${expected}`;
  // One clock per run: every age below is measured from this instant, so the dry run
  // and the live run select exactly the same steps, and slow sends cannot shift bands.
  const runStart = Date.now();

  // Preview mode — render any email as HTML (no send). For QA/review.
  // Was unauthenticated, which published every template — including the retired
  // trial emails and their dead $99/mo + $49/mo pricing — on a public URL that
  // contradicted the live one-time-purchase pricing everywhere else. Same auth
  // as the send path now.
  const _url = new URL(req.url, "http://localhost");
  const preview = _url.searchParams.get("preview");
  if (preview) {
    if (!authed) return res.status(401).json({ error: "Unauthorized" });
    const map = {
      qw: quickWinHTML, e2: email2HTML, proof: proofHTML, e3: email3HTML,
      stack: stackHTML, course: () => courseHTML(), course_inr: () => courseHTML(null, mapEdition("IN")), reengage: reengageHTML,
      p0: plan0HTML, p1: plan1HTML, p3: plan3HTML, p7: () => plan7HTML(), p14: () => plan14HTML(), p7_inr: () => plan7HTML(planEdition({ planEdition: "inr" })), p14_usd: () => plan14HTML(planEdition({ planEdition: "usd" })), p21: plan21HTML,
      q2: () => quiz2HTML("ROUNDTRIPPED", null), q3: () => quiz3HTML("ROUNDTRIPPED", null),
      q4: () => quiz4HTML("ROUNDTRIPPED", null), q5: () => quiz5HTML("NEW", null),
      q6: () => quiz6HTML("SITTING", null), q7: () => quiz7HTML("ACCUMULATING", null),
      m1: () => map1HTML({ score: 47.1, zone: "re-accumulation" }), m2: () => map2HTML({ score: 47.1, zone: "re-accumulation" }), m3: () => map3HTML(), m4: () => map4HTML(),
      mq: () => mapQHTML({ score: 47.1, zone: "re-accumulation" }), ms: () => mapSHTML(), mf: () => mapFHTML({ score: 47.1, zone: "re-accumulation" }),
      mq_inr: () => mapQHTML(null, mapEdition("IN")), ms_inr: () => mapSHTML(null, mapEdition("IN")), mf_inr: () => mapFHTML(null, mapEdition("IN")),
      m1_inr: () => map1HTML({ score: 47.1, zone: "re-accumulation" }, mapEdition("IN")), m4_aff: () => map4HTML(null, mapEdition(), { LEDGER_AFFILIATE_URL: "https://shop.ledger.com/?r=example", TREZOR_AFFILIATE_URL: "https://affil.trezor.io/aff_c?offer_id=example" }),
    };
    const fn = map[preview];
    if (!fn) return res.status(400).json({ error: "unknown preview", options: Object.keys(map) });
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).send(fn());
  }

  // Config check — `?check=1`. Answers one question: did the audience env vars
  // actually take effect in this deployment? Sends nothing, fetches no contacts,
  // and never echoes an ID back (they are secrets); it reports set/not-set only.
  // Exists because the alternative way to find out whether RESEND_QUIZ_AUDIENCE_ID
  // landed was to wait for the next 17:00 UTC cron and read the counts.
  if (_url.searchParams.get("check")) {
    if (!authed) return res.status(401).json({ error: "Unauthorized" });
    const seen = (v) => (v ? "set" : "NOT SET");
    const segs = ["ROUNDTRIPPED", "ACCUMULATING", "SITTING", "NEW"];
    const perSegment = {};
    for (const sg of segs) perSegment[sg] = seen(process.env[`RESEND_QUIZ_AUDIENCE_${sg}`]);
    const pooled = process.env.RESEND_QUIZ_AUDIENCE_ID;
    const anySeg = segs.some((sg) => process.env[`RESEND_QUIZ_AUDIENCE_${sg}`]);
    return res.status(200).json({
      resend_api_key: seen(process.env.RESEND_API_KEY),
      free_audience: seen(process.env.RESEND_AUDIENCE_ID),
      plan_audience: seen(process.env.RESEND_PLAN_AUDIENCE_ID),
      plan_access_delivery: "durable_worker",
      plan_credit_key: seen(process.env.PLAN_CREDIT_SECRET),
      quiz_pooled_audience: seen(pooled),
      quiz_per_segment: perSegment,
      quiz_emails_2_to_7: !(pooled || anySeg) ? "DORMANT: audience missing" : !process.env.LIFTOFFR_MAILING_ADDRESS?.trim() ? "HELD: mailing address missing" : !Number.isFinite(Date.parse(process.env.QUIZ_SEQUENCE_START_AT || "")) ? "HELD: cutover missing" : "ACTIVE for new opt-ins",
      quiz_start_at: process.env.QUIZ_SEQUENCE_START_AT || null,
      quiz_send_ready: Boolean((pooled || anySeg) && process.env.LIFTOFFR_MAILING_ADDRESS?.trim() && Number.isFinite(Date.parse(process.env.QUIZ_SEQUENCE_START_AT || ""))),
      quiz_mode: anySeg ? "per-segment (Option B)" : pooled ? "pooled, neutral copy (Option A)" : "off",
      mailing_address: seen(process.env.LIFTOFFR_MAILING_ADDRESS),
    });
  }

  // Auth guard
  // `?force=1` used to bypass this check entirely, which left a public endpoint
  // that sends email to the whole list callable by anyone who knew the URL.
  // Auth is now unconditional; force only exists to skip the once-per-window
  // guard for an authorised manual run.
  if (!authed) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const allContacts = await fetchContacts();
    const routingBuckets = [];
    // Include opted-out quiz membership in suppression of the generic sequence.
    for (const b of quizBuckets(process.env)) routingBuckets.push({...b, people: await listAudienceContacts(b.aud, process.env.RESEND_API_KEY)});
    const quizEmails = new Set(routingBuckets.flatMap(b=>b.people.map(emailKey)));
    const buyerContacts = process.env.RESEND_PLAN_AUDIENCE_ID ? await listAudienceContacts(process.env.RESEND_PLAN_AUDIENCE_ID, process.env.RESEND_API_KEY) : [];
    const buyerEmails = new Set(buyerContacts.map(emailKey));
    const contacts = allContacts.filter(c=>!quizEmails.has(emailKey(c))&&!buyerEmails.has(emailKey(c)));
    if (_url.searchParams.get("dry_run") === "1") {
      return res.status(200).json({dry_run:true, sends:0, free_contacts:allContacts.length,
        generic_eligible:contacts.length, quiz_contacts:routingBuckets.reduce((n,b)=>n+b.people.length,0),
        quiz_eligible:routingBuckets.reduce((n,b)=>n+b.people.filter(c=>quizEligible(c,process.env,buyerEmails)).length,0),
        buyer_contacts:buyerContacts.length, duplicate_generic_suppressed:allContacts.length-contacts.length,
        unreadable_dates:[...allContacts, ...buyerContacts, ...routingBuckets.flatMap(b=>b.people)].filter(c=>!Number.isFinite(parseResendTime(c.created_at))).length,
        // Upper bounds on today's sends (each contact gets at most one email per run).
        max_free_sends:contacts.filter(c=>{const a=ageDays(c.created_at, runStart);return Number.isFinite(a)&&freeStepDue(c.created_at,a);}).length,
        max_plan_sends:buyerContacts.filter(c=>{const a=ageDays(c.created_at, runStart);return !c.unsubscribed&&c.email&&[[1,2],[3,4],[7,8],[14,15],[21,22]].some(([lo,hi])=>a>=lo&&a<hi);}).length,
        max_quiz_sends:routingBuckets.reduce((n,b)=>n+b.people.filter(c=>{const a=ageDays(c.created_at, runStart);return quizEligible(c,process.env,buyerEmails)&&[[1,2],[3,4],[5,6],[7,8],[10,11],[14,15]].some(([lo,hi])=>a>=lo&&a<hi);}).length,0)});
    }
    // One fetch for the whole run. reengageHTML/Text are the only templates that
    // reference the live number; they render without the band claim if this is null.
    const overBudget = () => Date.now() - runStart > RUN_BUDGET_MS;
    let deferred = 0;
    const liveScore = await fetchScoreSafe();
    const results = { qw_sent: 0, e2_sent: 0, proof_sent: 0, e3_sent: 0, stack_sent: 0, course_sent: 0, reengage_sent: 0, qw_failed: 0, e2_failed: 0, proof_failed: 0, e3_failed: 0, stack_failed: 0, course_failed: 0, reengage_failed: 0, map_sent: 0, map_failed: 0, map_lookup_failed: 0, map_held_no_address: 0, bad_date: 0, skipped: 0, errors: [] };
    // Map emails are commercial (they offer the Course), so they follow the same
    // mailing-address rule as the quiz sequence.
    const mapReady = Boolean(process.env.LIFTOFFR_MAILING_ADDRESS?.trim());

    // Fire one email for a contact, dedupe via idempotency key, then pace 600ms.
    const fire = async (c, subject, text, html, key, tag, okCounter, badCounter) => {
      try {
        await sendResend({ to: c.email, subject, text, html, idempotencyKey: `${key}-${c.id}`, tag });
        results[okCounter]++;
      } catch (e) {
        results[badCounter]++;
        results.errors.push({ id: c.id, step: tag, err: String(e).slice(0, 200) });
      }
      await new Promise((r) => setTimeout(r, 600));
    };


    // ── Plan-buyer sequence (master plan §5). LIVE -- the audience id is set in
    // Production. Age-banded and idempotent; see the note at the top of the file.
    const planAud = process.env.RESEND_PLAN_AUDIENCE_ID || null;
    let planSeq = null;
    if (planAud) {
      planSeq = { p0_sent: 0, p1_sent: 0, p3_sent: 0, p7_sent: 0, p14_sent: 0, p21_sent: 0, failed: 0, bad_date: 0, skipped: 0, total: 0, errors: [] };
      // Same snapshot the free-list suppression used: one read, no second chance to fail.
      const buyers = buyerContacts.filter((c) => c.email && !c.unsubscribed);
      planSeq.total = buyers.length;
      const steps = [
        // Purchased access is delivered by the durable payment worker, normally
        // within its five-minute polling interval while the host is running.
        { lo: 1.0,  hi: 2.0,  subj: PSUBJECT_1,  html: plan1HTML,  text: plan1Text,  key: "p1",  k: "p1_sent" },
        { lo: 3.0,  hi: 4.0,  subj: PSUBJECT_3,  html: plan3HTML,  text: plan3Text,  key: "p3",  k: "p3_sent" },
        { lo: 7.0,  hi: 8.0,  subj: PSUBJECT_7,  html: plan7HTML,  text: plan7Text,  key: "p7",  k: "p7_sent" },
        { lo: 14.0, hi: 15.0, subj: PSUBJECT_14, html: plan14HTML, text: plan14Text, key: "p14", k: "p14_sent" },
        { lo: 21.0, hi: 22.0, subj: PSUBJECT_21, html: plan21HTML, text: plan21Text, key: "p21", k: "p21_sent" },
      ];
      for (const c of buyers) {
        const age = ageDays(c.created_at, runStart);
        if (!Number.isFinite(age)) { planSeq.bad_date++; continue; }
        const step = steps.find((s) => age >= s.lo && age < s.hi);
        if (!step) { planSeq.skipped++; continue; }
        if (overBudget()) { deferred++; continue; }
        // Only the credit emails need the edition. A failed lookup falls back to
        // the both-editions line, which is true for every buyer.
        let ed = planEdition();
        if (step.key === "p7" || step.key === "p14") {
          try { ed = await planContactEdition(c.id); }
          catch (e) { planSeq.errors.push({ id: c.id, step: "edition", err: String(e).slice(0, 200) }); }
        }
        try {
          await sendResend({
            to: c.email,
            subject: step.subj,
            text: step.text(ed),
            html: step.html(ed),
            idempotencyKey: `plan-${step.key}-${c.id}`,
            tag: step.key,
            campaign: "plan",
          });
          planSeq[step.k]++;
        } catch (e) {
          planSeq.failed++;
          planSeq.errors.push({ id: c.id, step: step.key, err: String(e).slice(0, 200) });
        }
        await new Promise((r) => setTimeout(r, 600));
      }
    }

    // ── Quiz sequence (04-email-sequence.md). Emails 2-7; email 1 goes out
    // inline from api/subscribe.js on quiz submit. Dormant until the audience
    // exists — see QUIZ_SETUP.md for the four dashboard steps.
    //
    // Reads either four per-segment audiences (personalised paragraphs render)
    // or one pooled audience (neutral copy, everything else identical).
    let quizSeq = null;
    const quizPooled = process.env.RESEND_QUIZ_AUDIENCE_ID || null;
    const quizPerSeg = QUIZ_SEGMENTS
      .map((s) => ({ seg: s, aud: process.env[`RESEND_QUIZ_AUDIENCE_${s}`] || null }))
      .filter((x) => x.aud);
    if ((quizPooled || quizPerSeg.length) && process.env.LIFTOFFR_MAILING_ADDRESS?.trim() && Number.isFinite(Date.parse(process.env.QUIZ_SEQUENCE_START_AT || ""))) {
      quizSeq = { q2_sent: 0, q3_sent: 0, q4_sent: 0, q5_sent: 0, q6_sent: 0, q7_sent: 0, failed: 0, bad_date: 0, skipped: 0, total: 0, errors: [] };
      const sc = liveScore;
      const steps = [
        { lo: 1.0,  hi: 2.0,  subj: QSUBJECT_2, html: quiz2HTML, text: quiz2Text, key: "q2", k: "q2_sent" },
        { lo: 3.0,  hi: 4.0,  subj: QSUBJECT_3, html: quiz3HTML, text: quiz3Text, key: "q3", k: "q3_sent" },
        { lo: 5.0,  hi: 6.0,  subj: QSUBJECT_4, html: quiz4HTML, text: quiz4Text, key: "q4", k: "q4_sent" },
        { lo: 7.0,  hi: 8.0,  subj: QSUBJECT_5, html: quiz5HTML, text: quiz5Text, key: "q5", k: "q5_sent" },
        { lo: 10.0, hi: 11.0, subj: QSUBJECT_6, html: quiz6HTML, text: quiz6Text, key: "q6", k: "q6_sent" },
        { lo: 14.0, hi: 15.0, subj: QSUBJECT_7, html: quiz7HTML, text: quiz7Text, key: "q7", k: "q7_sent" },
      ];
      // Per-segment audiences take precedence; the pooled audience is the
      // fallback and runs with seg = null (neutral copy).
      const buckets = quizPerSeg.length
        ? quizPerSeg
        : [{ seg: null, aud: quizPooled }];

      const seenQuizEmails = new Set();
      for (const b of buckets) {
        const bucketPeople = routingBuckets.find(x=>x.aud===b.aud).people;
        // Count unreadable dates before quizEligible() drops them, so a quiz-only date
        // problem is as loud as one on the free list.
        quizSeq.bad_date += bucketPeople.filter(c=>emailKey(c)&&!c.unsubscribed&&!Number.isFinite(parseResendTime(c.created_at))).length;
        const people = bucketPeople.filter(c=>quizEligible(c,process.env,buyerEmails));
        quizSeq.total += people.length;
        for (const c of people) {
          const age = ageDays(c.created_at, runStart);
          if (!Number.isFinite(age)) { quizSeq.bad_date++; continue; }
          const step = steps.find((s) => age >= s.lo && age < s.hi);
          if (!step || seenQuizEmails.has(emailKey(c))) { quizSeq.skipped++; continue; }
          if (overBudget()) { deferred++; continue; }
          seenQuizEmails.add(emailKey(c));
          try {
            await sendResend({
              to: c.email,
              subject: step.subj,
              text: step.text(b.seg, sc),
              html: step.html(b.seg, sc),
              idempotencyKey: `quiz-${step.key}-${c.id}`,
              tag: step.key,
              campaign: "quiz",
            });
            quizSeq[step.k]++;
          } catch (e) {
            quizSeq.failed++;
            quizSeq.errors.push({ id: c.id, step: step.key, err: String(e).slice(0, 200) });
          }
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    }

    // ── Free list (map + generic). Runs after Plan and quiz so buyers go first.
    for (const c of contacts) {
      const age = ageDays(c.created_at, runStart);
      if (!Number.isFinite(age)) { results.bad_date++; continue; }
      if (!freeStepDue(c.created_at, age)) { results.skipped++; continue; }
      if (overBudget()) { deferred++; continue; }
      // Map sign-ups (lead_magnet=map) get map emails 1-3 instead of the generic
      // sequence. Only contacts inside a sending window are looked up. A failed
      // lookup skips the contact this run rather than risk the wrong sequence.
      let country = null;
      if (age >= 1.0 && age < 19.0) {
        let mc;
        try { mc = await mapContactOf(c.id); }
        catch (e) { results.map_lookup_failed++; results.errors.push({ id: c.id, step: "lead_magnet", err: String(e).slice(0, 200) }); continue; }
        country = mc.country;
        if (mc.leadMagnet === "map") {
          const step = mapStepsFor(c.created_at).find((st) => age >= st.lo && age < st.hi);
          if (!step) { results.skipped++; continue; }
          if (!mapReady) { results.map_held_no_address++; continue; }
          const ed = mapEdition(mc.country);
          await fire(c, step.subj, step.text(liveScore, ed), step.html(liveScore, ed), `map-${step.dedupe || step.key}`, step.key, "map_sent", "map_failed");
          continue;
        }
      }
      // Day 1 — quick win (1.0–2.0)
      if (age >= 1.0 && age < 2.0) { await fire(c, SUBJECT_QW, quickWinText(), quickWinHTML(), "welcome-qw", "day1", "qw_sent", "qw_failed"); continue; }
      // Day 3 — how to use the Score (3.0–4.0)
      if (age >= 3.0 && age < 4.0) { await fire(c, SUBJECT_E2, email2Text(), email2HTML(), "welcome-e2", "day3", "e2_sent", "e2_failed"); continue; }
      // Day 5 — proof / backtest (5.0–6.0)
      if (age >= 5.0 && age < 6.0) { await fire(c, SUBJECT_PROOF, proofText(), proofHTML(), "welcome-proof", "day5", "proof_sent", "proof_failed"); continue; }
      // Day 7 — conversion / founder pitch (7.0–8.0)
      if (age >= 7.0 && age < 8.0) { await fire(c, SUBJECT_E3, email3Text(), email3HTML(), "welcome-e3", "day7", "e3_sent", "e3_failed"); continue; }
      // Day 9 — the stack (goodwill + affiliate layer) (9.0–10.0)
      if (age >= 9.0 && age < 10.0) { await fire(c, SUBJECT_STACK, stackText(), stackHTML(), "welcome-stack", "day9", "stack_sent", "stack_failed"); continue; }
      // Day 12 — the Course, plainly (12.0–13.0)
      if (age >= 12.0 && age < 13.0) { const ed = mapEdition(country); await fire(c, SUBJECT_COURSE, courseText(liveScore, ed), courseHTML(liveScore, ed), "welcome-course", "day12", "course_sent", "course_failed"); continue; }
      // Day 18 — re-engagement (18.0–19.0)
      if (age >= 18.0 && age < 19.0) { await fire(c, reengageSubject(liveScore), reengageText(liveScore), reengageHTML(liveScore), "welcome-reengage", "day18", "reengage_sent", "reengage_failed"); continue; }
      results.skipped++;
    }

    // One line a day in the function log, so a run can be checked afterwards without
    // the response body. Counts only: no addresses, no contact ids.
    try {
      console.log("cron-welcome-followups summary " + JSON.stringify({
        free_contacts: allContacts.length, eligible: contacts.length,
        map_sent: results.map_sent, map_failed: results.map_failed, map_lookup_failed: results.map_lookup_failed,
        generic_sent: results.qw_sent + results.e2_sent + results.proof_sent + results.e3_sent + results.stack_sent + results.course_sent + results.reengage_sent,
        skipped: results.skipped, deferred, secs: Math.round((Date.now() - runStart) / 1000), map_held_no_address: results.map_held_no_address, bad_date: results.bad_date, errors: results.errors.length,
        plan_sent: planSeq ? planSeq.p1_sent + planSeq.p3_sent + planSeq.p7_sent + planSeq.p14_sent + planSeq.p21_sent : null,
        plan_bad_date: planSeq ? planSeq.bad_date : null,
      }));
      const bad = results.bad_date + (planSeq?.bad_date || 0) + (quizSeq?.bad_date || 0);
      if (results.map_held_no_address) console.error(`cron-welcome-followups HELD: ${results.map_held_no_address} map email(s) not sent, LIFTOFFR_MAILING_ADDRESS is empty`);
      if (deferred) console.error(`cron-welcome-followups BUDGET: ${deferred} due email(s) not attempted, run hit ${RUN_BUDGET_MS / 1000} s`);
      if (bad) console.error(`cron-welcome-followups BAD_DATE: ${bad} contact(s) have an unreadable created_at and were not emailed`);
    } catch { /* logging must never fail the run */ }

    // Independent DCA absence check (read-only). Never let it break the email run.
    let dcaWatch = null;
    try {
      // Fixed origin: this request carries DASHBOARD_PASSWORD, so its destination must
      // never come from request headers.
      dcaWatch = await dcaWatchdog("https://liftoffr.com");
    } catch (e) {
      dcaWatch = { error: String(e).slice(0, 200) };
    }


    return res.status(200).json({
      ts: new Date().toISOString(),
      total_contacts: contacts.length,
      results,
      plan: planSeq,
      quiz: quizSeq,
      deferred,
      dca_watchdog: dcaWatch,
    });
  } catch (err) {
    console.error("cron-welcome-followups error", err);
    return res.status(500).json({ error: err.message });
  }
}
