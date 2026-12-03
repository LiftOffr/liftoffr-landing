## December 3: nurture follow-ups were silently off since at least 10 Nov; fixed

Live as `dpl_7qtkmGH4xf2NMYfQX1VJstJo2Vho` (b7f13c5), Torin's go 06:15 MT. Resend returns contact `created_at` as `2026-12-03 05:03:12.015428+00`; `cron-welcome-followups` parsed that to NaN, so every contact was counted "skipped" (no map days 1-10, no generic D1-D18, no Plan buyer emails). Now `parseResendTime()` in `api/_email-routing.js`; unreadable dates, address-held and budget-deferred sends log with console.error; one email per contact per run, no backlog. Test: `scripts/test_resend_dates.mjs`. Verified: manual `vercel crons run` 13:16 UTC sent 18, all delivered, max 1 per person, summary log `bad_date 0`. Cross-review failed at the 5-round cap (one refuted claim, two medium timeout edges in older code); shipped on Torin's explicit go. Rollback: `git revert --no-edit b7f13c5 && git push` (target `dpl_3RrWhp2WVh7tEY47kJYko1SvyD5i`).
Sunday Score fix LIVE 3 Dec 11:35 MT (151c08d, dpl_GvDEZ6Lryb8grQCpwoXM8i6epPSb, on Torin's go). Cause: Vercel runs the cron on the protected *.vercel.app host; the Host-derived origin got a 401 login page for /api/cycle-score (briefing + zone alerts died the same way). Now a fixed liftoffr.com origin, paginated de-duplicated list, per-address idempotency keys, one list email on Sundays. Check Sun 6 Dec 08:00-09:00 MT: `weekly-score summary` log line (expect sent ~87, failed 0, deferred 0). Never hand-trigger `cron-weekly-score` at 15 UTC (live DCA). Still open (pre-existing, Torin's call): the cron fails open if CRON_SECRET is ever unset. Report: `~/jarvis-v2/data/growth/2026-12-03/NURTURE_FIX.md`.

## December 1 (later): /welcome-plan offer tightened, quiz checked

Live as `dpl_12PXm6sZUmVYwMF7X4LjRbm4fWCK` (0b76a7e). The Cycle System block on `/welcome-plan` has existed since 12 Nov; it now says "$197, plus Whop's 5% checkout fee" (same wording as `/system`), says the Plan is a complete purchase on its own, and its button reports `welcome_plan_bridge`. `/plan`'s "No upsell on the thank-you page" was untrue since 12 Nov and now reads "No upsell at checkout." No price, link, plan id or Apple Pay change. Rollback target `dpl_DDfEpBH9Mw34cigF4G4UmecAmHG5` (5383c76).
Quiz: `/quiz` works end to end in a browser against the live site with the submit stubbed (6 answers, result, form, correct payload with UTM tags, all events). Emails 2 to 7 now have a fixture send test (`scripts/test_quiz_flow.mjs`). Not verified live: that the Quiz audience and start date are set in Production (needs the cron's `?check=1` or one real test sign-up). Prepared, not started: `QUIZ_VS_MAP_TEST_2026-12.md` (DM links, judge 10 Jan 2027).
Known, not fixed: on `/welcome-plan` the consent banner covers the "Open the plan" button on 375, 393 and 344 px phones (same on main before this change). The `late` banner pattern used on `/plan` was tried and dropped: it can leave visitors with no banner at all. Emails and `/plan` say "$197 once" in places while `/system` shows $197 + $9.85 fee.

## December 1: funnel branch promoted

Live as dpl_DDfEpBH9Mw34cigF4G4UmecAmHG5 (5383c76), fast-forward from site/funnel-2026-11-30, after a merge of main (b54af3d). `/map/thanks` now leads with the $29 Plan button and keeps the map PDF as an outline button; the free Cycle Map replaces Discord/checklist as the free step on `/`, `/links`, `/cycle`, `/receipts` and the shared menu (`data-cta=menu_map`, counted once on all 48 pages through a small fallback in `js/site-motion.js`). `scripts/check_events.mjs` now exits 1 on a missing, duplicate or misnamed event. Unchanged: `vercel.json`, `api/`, `.well-known` (228 bytes, sha 5d3b5ece), prices, plan IDs, Whop settings. Live checks passed (money path, events, Lighthouse median of 5, 108 renders). Rollback target dpl_9H5xtokCvdCm1hHGsDDHHNntjC8o (b54af3d). Judge: checkout clicks per `/map/thanks` view 7% -> 15% at 60 views or 2026-12-28. Known: `scripts/verify_attribution_links.py` fails on main too (expects the retired `/checklist` redirect); never run `scripts/test-dca-buy.js` in a test loop.

## November 29-30 overnight (Claude + Jarvis + Codex)

Live in production (PR #5, #6; money-path script passes against production):
- Vercel Web Analytics on all 45 public pages (was only / and /proof). Cookieless, so it counts Instagram in-app visitors who never answer the consent banner. Jarvis's traffic widget reads it from the Vercel dashboard (the Hobby plan has no Web Analytics API).
- Torin's unpushed "tax included" copy commit (760e6cf) shipped after checking Whop: a US checkout shows $29.00.
- /plan and /map/thanks: the consent banner no longer covers the buy button. It waits until 70% of the page is scrolled (`window.__loConsentDefer = 'late'`) and then sits above the sticky buy bar. Undecided visitors stay consent-denied. Found by a Codex review run through Jarvis, confirmed in code (banner z-index above the sticky bar) and in Chrome.
- /plan header button said "Explore the Plan" and reloaded /plan; it now jumps to the price block (#buy) as "Get the Plan".

Brand deals (not sent): 7 Gmail drafts (DJI, 70mai, Wavex, ESR, Insta360, boAt, Spigen India), routes and decisions in `BRAND_OUTREACH_2026-11-30.md`. Waiting on Torin: approve India rates, clean the media kit, check the Paid Partnership label on trial reels, then send in the suggested order.

Search Console (liftoffr.com URL property): 4 clicks, 65 impressions in 28 days; 33 pages indexed. Organic search is not a near-term channel.

Not changed: prices, plan IDs, Whop settings, payment/webhook/DCA code, email sequences.

## November 10 (later): India pricing live

India-timezone visitors see the Plan at ₹799 (hidden Whop plan `plan_5oqMUKkQjazTX`, UPI + card, $8 Course credit). A new Plan edition must be added in 6 places (see AGENT_BOARD "Plan editions"). Montage captions now lead with "comment CYCLE". Open: one real ₹799 purchase + refund, Ledger/Trezor forms (tabs pre-filled), Codex captioner switch (J19).

## November 10: Cycle Map funnel

Live: `/map` (free one-page Bitcoin Cycle Map, email capture) -> `/map/thanks` ($29 Plan) -> map emails 1-3 ($197 Course); `/bio` now points at `/map`; ManyChat comment CYCLE -> map. Map sign-ups are marked with the Resend contact property `lead_magnet=map` (3-audience cap). The nurture footer no longer links the hidden $497 tier. Waiting on Torin: paste bio, test CYCLE, affiliate submissions (LiftOffr revenue, disclosed links in LiftOffr content), India + INR Plan decision. Editing-services offer dropped by Torin. Record: `CHANGELOG_2026-11-10_CYCLE_MAP_FUNNEL.md`; board J18-J24.

## November 9: funnel audit, views without sales

Zero Whop payments since Sept 1 and no checkout attempts since then. Engaged IG audience is 65.7% India, 1.5% US, 26.6% aged 13-17. Reels were all Trial Reels with manual graduation (now auto). Mobile hero shortened; `/bio` tagged shortlink added. Waiting on Torin: set bio link to liftoffr.com/bio, graduate top reels in the app, decide content/offer direction. Record: `CHANGELOG_2026-11-09_FUNNEL_AUDIT.md`.

## September 29: founder-led visual design

Homepage now features Torin's real café and smiling portraits, first-person introduction and founder section. About uses the walking portrait; Plan/System carry author bylines. Shared header names Torin on all 44 public pages. Research, photo provenance and verification: `/Users/torin/Documents/liftoffr-personal-brand-2026-09-29/RESEARCH-AND-RELEASE.md`. Historical story allowed; current finances stay private. No paid-artifact migration in this release.

## September 28 product-page conversion follow-up

Plan purchase action now sits directly after the product preview (`after_preview`). Plan/System pre-purchase help and Plan access troubleshooting use contact.liftoffr@gmail.com. `js/product-help.js` records bounded help clicks and once-only demo starts through existing analytics; neither means a purchase or an email sent. Evidence: `/Users/torin/Documents/liftoffr-site-redesign-2026-09-28/CONVERSION-FOLLOWUP.md`. Paid-document migration remains unfinished.

## September 28: sales homepage and consistent public theme

Shared public navigation/theme now lives in `css/site.css` and `scripts/shared-site-header.html` (44 HTML files). Sync with `python3 scripts/sync_site_header.py`; verify with `--check`. Homepage uses `css/home.css` and `js/home-score.js` and routes visitors to the actual Plan preview or free Discord. Research/validation: `/Users/torin/Documents/liftoffr-site-redesign-2026-09-28/RESEARCH.md`. Conversion uplift unproven. Paid Plan artifact migration remains separate and unfinished; do not infer it from the website redesign.

## September 21 UTC: competitor-informed funnel refinement

Current research and release evidence: `/Users/torin/Documents/liftoffr-competitor-research-2026-09-21/RESEARCH.md`. Look Into Bitcoin, Checkonchain and Lyn Alden inspected directly. No competitor revenue/conversion claim verified. Quiz results and immediate email copy now teach a useful exercise and offer a relevant next step; beginners stay on the free method. Plan page clarifies first use and the free/paid boundary. Prices and payment settings preserved. Revenue uplift is unproven; observe this revision before further copy churn.

## September 20, 2026: friction fixes

Quiz result now places the Plan preview before optional email capture. Tracks question views and explicitly marked operator sessions (`?qa=1`; `?qa=0` clears within the tab). Five event-scoped GA4 dimensions registered: destination, cta_position, question, segment, qa_mode. Exclude qa_mode=operator_test in analysis; historical visits cannot be repaired retroactively.

Email routing uses one pooled Quiz group under the current three-group account limit, excludes quiz members and buyers from generic nurture, preserves opt-outs, paginates before sending, and has authenticated no-send preview. New quiz series remains held pending Torin's business mailing address and a fresh activation cutover. Read QUIZ_SETUP.md before enabling it. No backfill or full send cron was run.

Checkout rendered $29.00 before tax in desktop Brave. That is not a successful payment test or a test in Instagram's Android WebView. Missing recent Whop payments remain unresolved. Private evidence: `/Users/torin/Documents/liftoffr-friction-fixes-2026-09-20/RELEASE.md`.

## Website content reconciliation: September 20, 2026

Authorized by Torin: correct offer descriptions and publish. The homepage now has an early
Free / Plan / System comparison. Plan has a user-controlled, silent worksheet demo trimmed
from the already-public September 15 asset; text equivalent included. No paid interior is exposed.
FAQ, System, link hub and onboarding describe the delivered document/course/workbook distinctly.
Removed unsupported timing/readership claims and clarified historical model provenance.
Playbook disclosure distinguishes public research from the private educational session.
Checkout links, payment settings, prices, entitlement logic and refund policies are unchanged.
Private review and release evidence: ~/Documents/liftoffr-site-review-2026-09-20/.

---

## Product demonstration asset and buyer workbook: 2026-09-15

`/media/plan-override-log-20260915.mp4` is an original 20-second vertical product
preview, built solely from the public cover and public override-log excerpt.
Its worksheet entry is explicitly illustrative. No paid interior or private
execution data is included. The 1080x1920 H.264 export has 600 decoded frames;
source, captions, transcript and visual QA are in the private today-product-demo
folder under ~/Documents/liftoffr-next-pass-2026-09-15/. Hosting the asset does not
establish that any social post was published; consult that folder's current status.

System buyers now have a two-page fillable exit worksheet attached to the existing
course-resources message 1540551985168650251. Its 27 fields are blank, and its
independent download matches the reviewed PDF. The Phase Matrix remains attached;
course access and all unrelated message fields were preserved. No new message
or mention was sent. The Whop System description also now lists all nine
components, including Trolololo, with price and experience access unchanged.
Private evidence: today-buyer-value/publication-verification.json and
operations/whop-system-publication-verification.json in the follow-up folder.

---

## Public offer descriptions reconciled: 2026-09-15

The Plan page's two System cross-references and the weekly email template now
describe the delivered exit method and blank worksheet for the buyer's own
fractions. They no longer promise supplied four-tranche percentages. The Plan
refund section suggests trying the worksheet and reviewing the fallback rule,
which buyers can do within the review window without waiting for a market event.
No email was triggered. Checkout links, prices, access and refund terms are unchanged.

---

## Plan document correction delivered: 2026-09-15

The Plan source now corrects two descriptions: its first three unchanged worksheet
fractions add to roughly two fifths, and the System teaches an exit method with a
worksheet for the buyer's own fractions. It does not deliver the previously claimed
numerical four-tranche ladder. A dated note explains both corrections. Strategy
inputs, tables, levels, allocations and the execution record were preserved.

Root reviewed the rendered correction: 13 pages, 264704 bytes, SHA256
540d278aee50bfa863882e0eabda74cb3de28d05c3947f0ed556af68eff52c11.
Only pages 1, 6 and 11 differ in text and raster output. The public-safe preview is
the revised cover only. The paid PDF remains outside this repository at
~/Documents/liftoffr-next-pass-2026-09-15/buyer-value/My-Bear-Market-Buy-Plan-2026-09-15.paid.pdf.

**Delivered and independently verified.** After the user enabled the browser
extension's file-URL permission, the corrected file was uploaded and the old
attachment was removed from the existing item. Publish completed by 14:04:47 UTC;
the buyer page showed the single corrected PDF at 14:05:10 UTC. The original title
and all four description paragraphs match the saved baseline. Its existing buyer
URL remains https://whop.com/liftoffr/content-JnPHMvgbjjhcD9/app/.
An independent buyer-page download matches the release hash, 264704 bytes and
13 pages. Whop saved it under a hidden temporary filename in Downloads; the
verified copy is preserved privately. All six product-experience lists and the
Content app's private status and metadata match the pre-change API baseline.
The public cover and caption now distinguish the August 20 Plan reference from
the September 15 corrections. The private update ledger records this document
revision with Codex as reviewer; no execution or new customer message is claimed.
The existing Plan-updates introduction's corresponding cross-reference was corrected
and read back with all other fields preserved; no new message was sent.

Private delivery and source evidence:
~/Documents/liftoffr-next-pass-2026-09-15/buyer-value/whop-published-pdf-verification.json,
whop-content-entitlements-comparison.json and paid-pdf-verification.json.

---

## Consented checkout context release: 2026-09-15

Plan and System ordinary purchase clicks can now create a Whop-hosted checkout
configuration carrying signed, consented GA browser/session IDs and bounded
campaign labels. Existing plans, prices, payment methods and native access remain.
The original checkout link stays available; declined consent, modified/new-tab
clicks, coupon/affiliate parameters, blocked tags and API failures use that link.
Creation is gated by CHECKOUT_ATTRIBUTION_ENABLED=true and a dedicated
CHECKOUT_ATTRIBUTION_SECRET (production-only, private, at least 32 characters).
The existing reviews function handles only the exact POST action=checkout route;
GET reviews and private dashboard authentication remain unchanged.

GA purchase events now require valid signed metadata from the freshly retrieved
canonical Whop payment. Whop IDs are never substituted for GA browser IDs.
Whop remains the complete revenue ledger; GA purchases are a consented subset.
Metadata is eligible for use within 24 hours of its GA session start. This is
not a deletion promise: Whop retains checkout metadata under its own policy.
Configuration/readback and GA debug validation passed; an actual paid browser
session join still needs the first real consented sale before it can be claimed.

The exit-ladder course source also now matches two reviewed live corrections:
Torin's personal 2025 exits began after June 27 and remain an unaudited account;
Plan section 5b states the general rule without numerical exit fractions.

Evidence, limits and exact QA commands:
~/Documents/liftoffr-next-pass-2026-09-15/attribution/HANDOFF.md.
Root owns deployment and production verification; this note describes the code.

---

## Broader seller research and learning-path release: 2026-09-14

Ten additional crypto, community and education sellers were profiled from current
primary public sources. Research and original filming scripts are private at
~/Documents/liftoffr-seller-research-2026-09-14/START-HERE.md.

The System page now maps verified Modules 1–6 into four learning stages, gives a
small first-session task, and accurately explains connecting Discord in Whop.
Unsupported competitor-size/refund comparisons were removed from System and
Playbook. Offer prices, checkout destinations, entitlements and refund terms remain.
Mobile/desktop visual checks, 41-page CTA coverage and product schema checks passed.
No competitor conversion or revenue result was independently established.

---

## Revenue and delivery release: 2026-09-14 late night

Current operating notes supersede the historical task list below. Release proof and
operator instructions are private in ~/Documents/liftoffr-overnight-2026-09-14/.

- The bio hub now leads with the actual $29 Plan preview, then the public method.
- Revenue uses supported Whop v1 paid-payment IDs and actual decimal subtotals.
  Memberships and public welcome-page views are not purchases. Browser sessions
  and Whop payments remain unjoined; source-level sales attribution is unverified.
- Plan payment eligibility is checked against current Whop payment and membership
  records. Native Whop grants the dedicated Plan role after account connection.
- The supplementary access email runs in the local durable delivery worker every
  five minutes while this Mac and user session are available. Whop itself gives
  document access immediately. Local email cannot run while the host is offline.
- Access is sent before the separate private $29 System credit. Each email step
  persists intent and the provider result, with stable retry keys. Ambiguous sends
  older than the provider's 24-hour deduplication window stop for review. Refunds
  deactivate unused credits unless another verified Plan purchase supports them.
- The old age-window D0 email is removed after worker activation. Existing nurture
  schedules remain; the business mailing-address setting is still missing.
- The current Whop paid PDF is verified: 13 pages, 261617 bytes, dated 20 August,
  SHA256 3a77b1f5c2f35cafbe1e6c5c7e21be03f87567a2ecb09490a0ce977b4327e9a8.
  The historical request to replace an 8-page PDF is stale. Only its cover is public.
- All 46 course lessons were verified in Discord. Course buyers can now post in
  course-questions. The paid Score-band relay is active. Tier execution receipts
  and PDF revisions still require verified manual fulfillment.
- Instagram's opt-in PLAN comment preview and exact PLAN inbox flow are live in
  ManyChat. New inbox delivery has not yet been tested by an outside account.
- Five reviewed queued clips remain eligible. Two require corrected footage or
  rerendering because their overlays assert false biography/wealth claims.

The delivery worker source is ~/.openclaw/workspace/discord-rebuild/src/plan_delivery/;
its private state is ~/.openclaw/state/liftoffr-plan-delivery/. Preserve the journal
and ~/.openclaw/secrets/liftoffr-plan-credit.env across updates. Do not rebaseline
lost state or rotate the credit key as a routine repair. See worker README for
pause/recovery instructions. No paid test charge, customer broadcast or advertising
spend was made during this release.

---

## Revenue-path release: 2026-09-14 night

Torin authorized website, caption, Instagram automation and buyer-value improvements.
The Plan landing page now shows the actual 20 Aug document cover and a small,
labeled worksheet excerpt. Whop's current paid PDF was downloaded and verified
byte-identical to the local 13-page PDF. Only the cover is public.

The mobile hero explains the offer and shows the purchase button earlier. The
fallback links to the working public Score instead of the dormant quiz nurture.
Nine weights are distinguished from 64 historical crossings; invented dorm-room
and weekly-DM-volume claims were corrected. Checkout acquisition content survives
placement labels; CTA placement remains separate. The preview records one observed
view event. Checkout clicks are explicitly outbound-link events, not verified
payment attempts or a joined browser-to-purchase funnel.

Private evidence: ~/Documents/liftoffr-overnight-2026-09-14/.
Verified mobile390/desktop1440: no horizontal overflow or JS errors, preview loads,
source/content preserved, one outbound checkout event and no browser purchase event.
Payment reporting, supplementary access email and private upgrade credit are
covered by the coordinated release described above.

---

## Release update: 2026-09-14 evening

Torin approved the system improvement rollout ("Just auto approve everything").
The release fixes internal attribution, signed unsubscribe handling and email headers,
buy-plan enrollment, conservative Discord access revocation, and buyer welcome copy.
It excludes development utilities from public deployment. Pricing, payment methods,
cron schedules, Apple domain verification and personal DCA behavior are unchanged.

Private release evidence and remaining work:
~/Documents/liftoffr-improvements-2026-09-14/README.md
~/Documents/liftoffr-improvements-2026-09-14/reports/release-status.json

The older notes below are historical. Current live checks show Free and Plan Buyers
audiences exist, while Quiz audience variables are unset. Apple payment-record
discrepancy, PLANCREDIT fulfillment, webhook-wide deduplication and course source
reconciliation remain open. Do not use earlier statements as current configuration.

---

# LiftOffr — what to do next

Written 20 Aug 2026. Everything below is either **yours to do** (needs your accounts or your
judgement) or **already done**. Nothing here needs you to reason about how it got this way.

Work top to bottom. It is ordered by consequence, not by category.

---

## Part 1 — Do these, in this order

### 1. Replace the buy plan PDF in Whop · 3 min
**Why it matters:** three people have paid for this document and the copy they hold says the
System has "8 indicators" (it has nine), and it is missing three of the nine things `/plan`
promises on the sales page. The corrected source is ready.

**What breaks if you skip it:** buyers hold a document that contradicts your own site, and three
of your nine numbered promises are undelivered.

**The PDF is built and sitting in two places on this Mac:**

```
~/Desktop/My-Bear-Market-Buy-Plan.pdf
~/liftoffr-plan-product/My-Bear-Market-Buy-Plan.pdf
```

**Use either — they are identical (214 KB, 8 pages).** The old version that was at those paths is
preserved beside each as `My-Bear-Market-Buy-Plan.SUPERSEDED-2026-08-02.pdf` (401 KB). If you are
ever unsure which you are holding: **the correct one is 214 KB; the superseded one is 401 KB.**

**It is deliberately NOT in the repo.** Every file here is served publicly — the free lead-magnet
PDF returns 200 today — so committing a paid deliverable would publish the $29 product as a free
download. `product/` and `*.paid.pdf` are now excluded in `.vercelignore` in case anyone tries.

**Verified before it was handed over:** no internal markers, review gates or `[TORIN]` notes
leaked; it says nine weighted components, not eight; the exit paragraph says he got out early and
it cost him the last leg; sections 5b and 5c are present; all nine trigger prices are unchanged;
and the total budget figure does not appear anywhere in it.

**Steps:**
1. **whop.com → your LiftOffr product → Content → "My Bear Market Buy Plan"** → replace the
   attached PDF with `~/Desktop/My-Bear-Market-Buy-Plan.pdf`.

> **Note:** the Whop content app would not load for us — it hung on a spinner indefinitely. If it
> does the same for you, try a different browser or the Whop mobile app before assuming anything
> is broken on your side.
4. Post one line in `#plan-updates` saying the doc was updated and what changed.

**Already corrected in the source:** the nine-component count, the exit thresholds and whipsaw
rule (new section 5b), the recompute sheet (new 5c), the dated revision line, and your exit
paragraph. **No trigger price, tranche size or budget figure was touched** — they already matched
the live ladder exactly.

---

### 2. Your paying buyers have no Discord access · 10 min — **CONFIRMED PROBLEM**
**Status:** filtering the member list by role returns **one holder of `@Plan`: Torin.** So of the
active $29 memberships, the ones that are not the test purchase have **no access** to
`#the-29-buy-plan` or `#plan-updates`.

**It is not a bug in the role code.** That path is correct and I traced it: the $29 plan maps to
`@Plan`, applied on `membership.activated`, with a Whop-API fallback to resolve the Discord ID.
It has nothing to act on, because the buyers never linked Discord to Whop.

**It was an onboarding gap, and it is now fixed in the repo.** The D0 email said "Join the
Discord", which reads as "click an invite" — and joining without linking puts you in the server
as an ordinary member with none of the plan channels. The linking instruction existed only on
`/welcome-plan`, in 12px grey small print. Both are corrected: connecting Discord inside Whop is
now step 1 of the D0 email in both HTML and plaintext, and the `/welcome-plan` instruction is a
callout rather than a footnote.

**Consequence while it stands:** the PDF in the Whop library is the *only* thing those buyers
have actually received. That raises the priority of step 1 — they are holding the old version.

**Steps for you:**
1. Discord → **Server Settings → Members** → filter by `@Plan` to confirm the current state.
2. Message the buyers: ask them to connect Discord in Whop account settings, or add `@Plan` by
   hand if you can match them.

---

### 3. ~~Check whether `#plan-updates` is gated~~ — DONE

**✅ It is gated.** Discord marks it "Private Channel (locked)" despite sitting under Signals &
Alerts rather than under Locked · Paid Access. No action needed; the category label is cosmetic.

### 4. ~~Retire the old indicator panel~~ — DONE
**Why it matters:** it published price targets ($38k/$53k/$70k/$80k), "DCA is the recommended
strategy" and "would be warranted" — the register removed everywhere else — on a channel
`/system` advertises.

**✅ DONE — nothing left here.** The retirement notice is posted, pinned, and the channel topic
points at `/score`, `/indicators` and `/receipts`.

The channel was deliberately **not** locked. It is bot-fed, the pin and the topic already stop
anyone reading the panel as current, and misconfiguring permissions on a paid-adjacent channel is
a worse risk than leaving it writable.

---

### 5. ~~Upload the new course to Whop Courses~~ — DONE, AND NOT VIA WHOP
**Torin's instruction, 21 Aug 2026: the course lives in Discord, not Whop Courses. He is not
uploading anything.** So this action is off his list entirely and the 25-row upload table that
used to sit here is deleted — it described a delivery surface that is not being used.

**Everything in `course/` is now posted in Discord by the bot.** Mapping, so nothing is assumed:

| `course/` file | Lessons | Discord |
|---|---|---|
| `m4-score-the-number.md` | 5 | `m4-score-1` … `m4-score-5` |
| `m4-l1-l2-the-heavy-half.md` | 2 | `m4-l1`, `m4-l2` |
| `m4-l3-l5-the-middle.md` | 3 | `m4-l3`, `m4-l4`, `m4-l5` |
| `m4-l6-l9-the-five-percents.md` | 4 | `m4-l6` … `m4-l9` |
| `m4-l10-zero-weight.md` | 4 | `m4-l10-context-zero-weight` — **condensed into one channel**, deliberately: four short lessons that all say "this carries no weight" read better as one, and splitting them would have given the zero-weight material more channels than Pi Cycle |
| `m5-the-record.md` | 6 | `m5-l1` … `m5-l6` |
| `reference-phase-matrix.md` | ref | posted in `#course-resources` |

Nothing in `course/` is repo-only. The markdown is now the source of record for what was posted,
not a staging area for an upload that is not happening.

**The Discord course is 44 lessons**: Modules 1, 2, 3 and 6 unchanged at 7 + 6 + 5 + 5, Module 4
rebuilt to 15, Module 5 rebuilt to 6. Plus 6 overviews and 6 assessments.

### 6. Switch on quiz emails 2–7 · 5 min
**Why it matters:** the sequence is written, deployed and inert. Everything downstream of two
actions is already built.

**Steps:**
1. **resend.com → Audiences → Create audience.** Name it anything; only the ID is read.
2. Copy the audience **ID**.
3. **vercel.com → liftoffr-landing → Settings → Environment Variables → Add**: key
   `RESEND_QUIZ_AUDIENCE_ID`, value the ID, environment **Production**. Save.
4. **Deployments → ⋯ on the newest → Redeploy.**
5. **Verify it took** (this is the step that saves you a day of guessing):
   ```
   curl -H "Authorization: Bearer <CRON_SECRET>" \
     "https://liftoffr.com/api/cron-welcome-followups?check=1"
   ```
   You want `"quiz_emails_2_to_7": "ACTIVE"`. If it still says DORMANT, the variable did not save
   to Production or you did not redeploy. `CRON_SECRET` is on the same Vercel screen.

Full detail: `QUIZ_ACTIVATION.md`.

---

### 7. Send Broadcast 1 · 10 min
**Why it matters:** it is the highest-leverage piece of writing you have. It turns the site's
biggest liability into its strongest asset and cannot be faked. Every claim in it is live and
checkable the moment it lands.

**Steps:** copy from `emails/BROADCASTS.md` (Broadcast 1), send to the free list from Resend.
It now covers **four** corrections including the arithmetic bug that changed your front-page
number — that fourth one is the one that makes the email worth sending.

---

### 8. Point your Instagram bio at `/score` · 2 min
**Why it matters:** every content link and pinned comment routes there, it is the free entry
point, and it now has a proper next step in it. Use **liftoffr.com/ig** — it tags the traffic so
you can tell Instagram apart from everything else.

---

### 9. Pin a comment on your top ten posts · 20 min
**Why it matters:** roughly 1.3M views produced a few hundred keyword comments. Pinned comments
are free real estate on reach you have already paid for.

**Text:** `Free: today's Score, all nine weights and the arithmetic → liftoffr.com/score`

---

### 10. Send the Sunday Score · 10 min, every Sunday
**Why it matters:** a cadence you keep is a proof asset; a cadence you break is a liability.

**Steps:** draft is at `emails/SUNDAY_SCORE_2026-08-23_DRAFT.md`. **Re-read liftoffr.com/score
and replace every number before sending** — the draft holds Wednesday's reading and the number
moves daily.

---

### 11. Add GA4 credentials · 15 min, only if you want the Day 7 attribution answer
**Why it matters:** it settles whether the 60 failed checkouts came from Instagram or Whop
Discover. Not urgent; it is a measurement question, not a revenue one.

**Steps:** `GA4_CREDENTIAL_SETUP.md`. **Run the check command at the top of that file first** —
the variables may already be set, in which case you do nothing.

---

### 12. Wire `#plan-updates` tier fires · 20 min, optional but it is a live promise
**Why it matters:** `/plan`, `/welcome-plan`, the D0 and D3 emails and the PDF all promise tier
fires land in `#plan-updates`. That channel has **zero messages, ever.**

**Steps:**
1. `#plan-updates` → **Edit Channel → Integrations → Webhooks → New Webhook.** Copy the URL.
2. Vercel → add `DISCORD_PLAN_UPDATES_WEBHOOK` (Production), paste, redeploy.
3. **Tell me before going live.** The existing payload carries your total budget and every
   tier's dollar amount; the buyer-facing version must carry only tier name, trigger price,
   fill and date. That split has to be built — it is not just a webhook.

---

### 13. Supply the CAN-SPAM mailing address · 5 min
**Why it matters:** commercial email legally requires a physical mailing address. Your emails do
not have one.

**Steps:** Vercel → add `LIFTOFFR_MAILING_ADDRESS` (Production) with the Montana registered
address. The footer renders it automatically and omits the line while unset. **Do not invent an
address** — it must be one that receives mail.

---

## Part 2 — Done and live

- Apple Pay: **ENABLED** in Whop; Torin reports it working from his own testing (2026-09-14). The
  `.well-known` file serves 200 with correct bytes and content type.
  Open question, unresolved: the "real $29 purchase" recorded here on 2026-08-20 was paid by card
  (Amex), and Whop's payment records show 0 completed Apple Pay payments on the account (63 attempts,
  all `open`). The discrepancy with Torin's test is unexplained. See
  `~/jarvis/os/artifacts/checkout-apple-pay-2026-09-14.md`.
- All four checkout links intact and verified after every deploy.
- **The Score arithmetic bug is fixed** — missing readings were averaged in as zeros,
  understating the published number by 1.8 points. Corrected, dated publicly on `/score`.
- One band scheme everywhere: six bands, same on the site, the API, the Sunday email prompt and
  the Discord bot.
- The zone-change alert now requires a 7-day hold, matching the rule `/receipts` publishes.
- Portfolio instructions removed from two blog posts and every reinfection source.
- Every published figure reconciles to `/receipts`. The showcase is 3 hits / 3 misses against a
  log that is 25 of 46.
- The site now states that **neither** hit rate is statistically distinguishable from chance.
- `/score`, `/free`, `/receipts` and `/proof` have a next step at the point of conviction.
- Attribution works end to end: first-touch source survives to the Whop checkout URL.
- Credential and webhook fallbacks removed — see hazards below.
- **The budget-exposure question is closed.** A search of the whole Discord server for the total
  budget figure returned zero results, none of the five webhooks in the server points at a
  signals or buy-plan channel, and the `||` fallback that could have redirected the briefing has
  been removed. Nothing leaked, and the path that would have allowed it no longer exists.
- Mobile: 29 pages clean at 375px.
- **The buy-plan PDF is rebuilt and now actually shippable.** The 20 Aug build was not: it shipped
  internal production notes as visible body text, had a blank page and a cover reflowed as body
  copy, its section 3 "worksheet" was prose with no worksheet in it, and the last line of the paid
  document read `[Disclaimer repeats, short form]` — the closing disclaimer was never written.
  All fixed, the real 117-line worksheet is in, and it is 13 pages with zero blanks.
- **`/score` had no analytics at all** — no GA4 tag, no `track()` — while calling `window.track`
  twice behind guards that were always false. The Instagram bio, every pinned comment and the
  Reel shortlinks all land there, so the top of the funnel was reporting nothing. Fixed, along
  with the attribution include on `/score`, `/free` and `/quiz`.

> **⚠ ONE THING TO KNOW BEFORE SUNDAY.** `DISCORD_BUY_ALERTS_WEBHOOK` still does not exist in
> Vercel, and the fallback that used to send the weekly briefing to the ops webhook has been
> removed (deliberately — it could have routed your total budget to a member-visible channel).
> **So the weekly buy-plan briefing now silently skips.** That is correct security behaviour, not
> a bug, but nothing will arrive until you create that webhook and set the variable. See item 12.
- **Every entry point now has a next step at the point of conviction.** `/quiz` had *zero* route
  to anything paid despite being a designated funnel destination — that was the worst finding of
  the sweep, not the blog. Fixed, along with `/score`, `/free`, `/receipts`, `/proof` and all
  nine blog posts (which now carry a step at 55–66% of the article rather than 80%+).
  The blog steps point at the **free** Score and receipts, not at $29 — a cold reader arriving
  from a search about MVRV is not ready for a paid ask, and the funnel is blog → /score → /plan.
- Buyer onboarding fixed: connecting Discord inside Whop is now step 1 of the D0 email, and the
  `/welcome-plan` instruction is a callout rather than 12px grey small print.

## Part 2b — A strategic correction, and it is the important one

**Your paying customers number two, not sixty. Plan on that basis.**

Whop shows **350 users**. Sorted by spend, every visible one is **$0.00**, and they joined in a
6–12 day window. The names and emails are not ambiguous: "Aadi clips", "Crypto Clipz", "Clipper
Master / clippingaimaster@gmail.com", "advanced.clipping01@gmail.com", plus a long tail from
India, Nigeria, Tunisia, Algeria, Morocco, Uzbekistan and the Philippines. **That is a
clipper-programme intake, not an audience.**

Which means the 60 failed checkouts on 8–13 August were almost certainly clipper applicants
hitting a paywall — exactly what Part 0.1 of the overnight audit suspected, and contrary to how
the plan's Day 7 test framed it.

**What follows from that:**

- **DM-3 is downgraded.** The plan's reactivation script treats those 60 as recoverable buyers.
  They are not. Sending 60 individual DMs to people who wanted a clipping gig costs an evening
  and returns nothing. Do not run it as written.
- **The GA4 credential work drops down the list.** It exists to answer a question we now have the
  answer to. It is still worth doing eventually for ordinary funnel measurement — it is no longer
  a blocker for anything.
- **Instagram is not yet feeding the funnel.** The traffic in Whop is a clipper intake with zero
  purchase intent. The real conversion test starts when Torin's own crypto content goes out, not
  before.
- **"Day 7" means something different now.** The revenue checkpoints in the plan assume a warm
  audience arriving. There isn't one yet. Judge the next fortnight on whether content produces
  *any* qualified traffic, not on a sales target built for a funnel that was never running.

This is better to know now than after three weeks of DMing clippers. Nothing about the product is
wrong; the audience assumption was.

## Part 3 — Open, with a decision attached

| Decision | The tension | My read |
|---|---|---|
| **The $497 Playbook** | It is a private session sold beside a $197 course that teaches independence. | Leave it. It is capacity-limited and priced honestly. |
| **Showcase magnitudes** | The count is honest (3/3) but featured hits average larger than the log's, and the Nov 2017 +149% miss is not in the homepage showcase. | Swapping it in for a 2022 signal would fix the skew but lose the "no signal at the FTX low" admission. Your call. |
| **Old course Modules 1/2/3/6** | Kept because they are framework-independent. Not re-read line by line. | Worth a pass for anything that assumes the eight-indicator model. |
| **Old Module 5, lesson 3 — "Indicator-based exit signals"** | **I could not read it.** Discord lesson content is posted as embeds and the API returns them blank, so I can see the message exists but not what it says. If it teaches the eight-indicator set or the "N of 6 agreeing" heuristic, it has the same defect Module 4 had. | **Ten minutes of your reading.** Same for old Module 5's other lessons. I am not guessing at content I cannot see. |
| **`#indicator-readings`** | Retired, history visible. | Leave retired. Resuming means committing to a weekly cadence you have not kept since 26 July. |
| **Your exit account** | See the flag at the end of this file. | Needs you. |

## Part 4 — Standing hazards

1. **`vercel.json` Apple Pay is load-bearing.** Two parts: the 228-byte `.well-known` file and a
   `headers` entry pinning `application/octet-stream`. Both required. Never restore the old
   `rewrites` proxy — it failed verification. Never resolve a `vercel.json` conflict by taking
   one side wholesale.
2. **Never `||` one credential or notification destination onto another.** A payload carrying
   money must resolve to an explicitly-set variable or no-op. Two of these existed: the buy-plan
   briefing fell through to the ops webhook, and the DCA function fell back to the read-only
   Coinbase key, defeating the separation that stops a read-only credential placing live orders.
   Both are now explicit-or-skip.
3. **Sweep copy by component, not by page.** The same claim lives in duplicated blocks; fixing
   the page you think owns it leaves the copies serving the old version. Grep the whole repo
   including `.md`, `.js`, `.txt`, `.py` and backups, check JSON-LD separately from visible copy,
   and re-grep after. Details and the failure table: `COPY_SWEEP_NOTES.md`.
4. **`.md` drafting docs are downstream of live code, never upstream.** Three rounds of
   corrections were undone by someone re-copying from a doc. The files in `emails/` say so at the
   top.
5. **Never speak a Score value in recorded content.** It moves daily; recorded footage outlives it.

---

## Resolved

**The 2025 exit account is settled.** Torin exited *early*: he began laddering out from the
27 June 2025 exit crossing at $107,091, Bitcoin peaked at $124,824 on 6 October, and being early
cost him the last leg. `/about`, `/disclaimer` §4 and the buy-plan PDF now all tell that story,
with the same carve-out — his own account, unquantified, unauditable, not evidence the model
works, judge the method on `/receipts` instead.

That is also the better version. It is consistent with what the model published, it is the
version his own record supports, and a system that got him out early and cost him money — said
out loud — is more persuasive than a clean top call he cannot evidence.

---

## Appendix — the Discord restructure, 20 August 2026

**What I could not do, and what it means for you.** The Discord tooling in this session has
`create-channel`, `delete-channel`, `edit-channel` (name, topic, category only), `list-channels`,
`read-messages` and `send-message`. There is **no edit-message and no pin**, and `read-messages`
returns empty content for anything posted as an embed — which is every legacy course lesson,
every module overview, every assessment, and the `#✅・verification` pin.

Two consequences you should know about:

1. **Three wrong messages are still visible, with corrections posted underneath them rather than
   replacing them.** The pinned course map in `#🤔・how-to-use-this-course`, the old Module 4
   assessment in `#📓︱m4-assessment`, and the `#✅・verification` pin. Each correction says
   plainly that it supersedes the message above it. **If you can edit or unpin those three
   originals from the app, do it** — a correction underneath a wrong pin is second best.
   The verification one matters most: its pin says *"Verification is automatic here — no buttons
   to click"*, which is false and is why buyers have no role.

2. **I did not delete the six superseded Module 4 lessons**, because I have never been able to
   read what is in them. They are renamed `retired-m4-*`, moved to the Archive category, and each
   carries a note naming its replacement. Deleting them is your call, with sight of the content.

**Market Cipher was deleted outright**, per your instruction and because nobody is mid-course.
Channel gone, lesson gone from `m4-l10-zero-weight.md`, and `course/README.md` records why.

**Module 4 is now ten channels:** `m4-l1-rhodl-ratio-20pct` through `m4-l9-rupl-5pct` in weight
order, plus `m4-l10-context-zero-weight` for CBBI, Fear & Greed and Google Trends. Each names its
weight in the channel topic. Each lesson publishes what the component measures, how it is
calculated, why it carries its weight, what it read at all seven cycle turns, and where it has
been wrong.

**The course is 39 lessons now, not 36.** 7 + 6 + 5 + **10** + 6 + 5. The homepage says 39.

**Also posted:** the rebuilt Phase Matrix and the six bands in `#🧰・course-resources`, a
calibration note in `#🔍︱m3-overview` (Fear & Greed carries zero weight, and never reached
Extreme Greed at the October 2025 top), and the actual exit-band record in Module 5's
`lesson-3-indicator-based-exit-signals` — three entries, three retreats, six transitions, top on
6 Oct 2025, model left the zone fifteen days after it.

**Optional, not a blocker — the recompute spreadsheet.** Module 1.5 teaches the six-step
recompute by hand. A downloadable sheet with the nine weights pre-filled and the divisor formula
built in would be a natural companion, and it is the kind of thing that gets shared. I have not
built one because the column layout and how much is pre-filled are your call. This note used to
sit inside the lesson file as a `[TORIN]` marker, where it would have shipped to a customer as
body text; it lives here now instead.

---

## Appendix 2 — old Module 5, read at last, and retired (21 Aug 2026)

**The Discord bot API returns empty `content` for app-posted embeds, which is every legacy
lesson.** That is why old Module 5 survived three audits unread. The Discord *web client* renders
them fine. If you ever need to audit posted course content again, read it there, not through the
bot.

**What was in it.** Four of the six lessons told the reader what to do with their own position,
in the second person, with numbers: sell 10% at CBBI 70, another 20% at 80, another 30% at 90;
sell 10% at $50K through to $100K; "sell aggressively — 50-70% of position minimum"; "deploy cash
reserves"; "buy aggressively". Keyed to CBBI, the Rainbow Chart and Fear & Greed — all zero-weight
— and to Market Cipher, which was never a component. Plus three false claims and one illustrated
P&L comparison (+$13,750 vs −$11,750) of exactly the kind removed from the site in the $1.88M
sweep.

**Nobody was mid-course, so nobody was harmed.** But this was the single largest gap between what
the site says and what the paid product taught, and it would have shipped to the first buyer of
The Cycle System.

**What I did.** All six renamed `retired-m5-*` and moved to Archive, each with a notice naming its
own defect. **Nothing deleted** — lesson 5 is your 2021 story and lesson 4's mechanics are sound;
both are yours to re-shoot or restore. Replaced with six new channels built from
`m5-the-record.md`, plus a new overview and a replacement assessment.

**Two things for you:**

1. **~~The $25K vs $30K figures~~ — closed 21 Aug 2026.** Same episode. The archived lesson's
   framing (a constructed $25,000 two-investor comparison) is where the smaller numbers came
   from; no live surface ever carried them. See appendix 3 item 5.
2. **Modules 1, 2, 3 and 6 are spot-checked and clean.** Module 3 lesson 5 on leverage is the best
   lesson in the old course and I would not change a word of it.

---

## Appendix 3 — five decisions that are yours, not ours (21 Aug 2026)

Two sessions worked this repo overnight. Everything below was found, verified and
deliberately **not** changed, because each is a judgement call about your business rather than a
defect with a correct answer.

**1. Two cookies land before anyone answers the consent banner.** `_wuid` and `_wuid_link`,
Whop's, arriving through the GTM container, which is not consent-gated. Measured on a cleared
session with no `_ga` cookie and Clarity not started. The banner is now accurate about it
("our checkout provider sets two cookies on arrival so the right referrer gets credited"), so
this is not a disclosure problem any more. It becomes a real compliance question the moment the
site takes EU traffic. Fixing it means changing the tag container, which neither of us touched.

**2. 55 internal links carry `utm_source=liftoffr`**, plus five `vercel.json` redirects. In GA4 a
utm on an internal link overwrites the session's acquisition source, so effectively every session
that reaches checkout is reported as coming from "liftoffr". **This is why the Day 7 attribution
question was unanswerable even with GA4 working**, and why the localStorage first-touch layer had
to be built at all. The fix is renaming them to a parameter GA4 ignores (`?from=…`), touching
about 20 files. Written up in `TRACKING.md` §6.

**3. The Whop webhook sends a Whop user id as GA4's `client_id`, and every purchase therefore
lands as a brand-new Direct user.** Not "may not join" — will not. `api/whop-webhook.js:613` and
`:656` pass `data.user_id || data.user?.id` straight in. GA4's `client_id` is the `_ga` cookie
value, format `\d+\.\d+`; a Whop `user_…` id is a well-formed string that GA4 accepts and treats
as a person it has never seen. So every sale appears with no browsing history in front of it, and
the join the entire funnel depends on never happens. The random fallback on those lines only fires
when Whop sends no id at all, which is rare, so this is the normal path rather than an edge case.

The fix is small: carry the real `_ga` value through the checkout URL in the `utm_term` slot,
which nothing currently reads, and parse it back in the webhook.

**3b. Five minutes, no code, cheapest item on this list.** That same `purchase` event sends
`source`, `medium`, `campaign` and `content` as **custom parameters, not GA4's reserved
traffic-source fields**. Unless they are registered as custom dimensions in GA4 Admin they appear
in no standard report at all — the data is arriving and is simply invisible. Register the four in
Admin → Custom definitions and they show up retroactively for events already collected.

**4. The homepage sends its warmest traffic to the thinner of the two free pages.** This reads
like a tidiness question and is not one. Counted on production, 21 Aug 2026:

| | `/cycle` | `/score` |
|---|---:|---:|
| Email capture forms | **0** | 1 |
| Links to the other page | **0** | — |
| Mentions of recomputing the Score yourself | 3 — see below | 9 |
| Links to `/receipts` | 2 | 2 |

Every figure above was counted against the live pages on 21 August 2026 — including the two I
originally filled in from assumption and had corrected for me. The `/receipts` row is a tie and
is listed only so the table is not quietly stacked; the first three rows are the argument.

**The recompute row is the sharpest one and it needs its own sentence.** `/cycle`'s hero paragraph
says *"every weight published so you can recompute it yourself"* — it makes the promise. It then
has nowhere to send you to collect on it: the arithmetic, the weights table, the divisor rule and
the worked example are all on `/score`, and `/cycle` links to `/score` zero times. So the page
your biggest button points at makes the central claim of the whole product and then dead-ends.

Three places on the homepage point at `/cycle`: the nav link, **the primary hero button**
(`index.html:1136`), and **the exit-intent modal** (`:2186`). So someone who reads the hero,
clicks the biggest red button on the site, and is not ready to buy has no way to stay in touch —
and no link onward to the page that would have invited them to check the arithmetic. The
exit-intent modal is the sharpest version: its entire purpose is to catch someone who is leaving,
and it sends them to the one free page with no form on it.

`/score` is also the page every email, every retired-magnet redirect and the new free PDF now
point at. I have not changed it because which page is the front door is your call, but there is a
measurable answer: `lead_captured` per session and `begin_checkout` per session, split by landing
page. Both events now fire correctly on both pages, so the comparison is available as soon as
there is traffic.

**5. ~~The $25K / $30K discrepancy~~ — CLOSED 21 Aug 2026.** Torin confirmed it is the same
episode, not two. No live surface ever carried the $25K or $13K figures: `/about`, the homepage,
the $29 plan document and the buyer sequence all say ~$30,000, and a repo-wide sweep found the
smaller numbers only in the archived `retired-m5-2021-case-study` lesson and in this file.

**Nothing live was changed**, because nothing live was wrong. The archived lesson's retirement
notice now carries a line saying its figures describe the same episode the live material puts at
~$30,000, and that the live figure is the one to trust. The numbers differed because that lesson
framed the story as a constructed comparison between two hypothetical investors starting with
$25,000 rather than as an account of what happened — which is the main reason it was retired.

---

## Appendix 4 — two things I reported as done that were not (21 Aug 2026)

**CORRECTED 21 Aug: this was my bug, not the bot's.** The parameter is **`parentCategory`**
and I was passing `category`, which `edit-channel` does not accept — so it was dropped and the
rest of the call succeeded. An unrecognised argument and an ignored one look identical from
outside, which is why my three "independent tests" all reproduced it: they were the same mistake
three times. Once corrected, all 26 reparenting calls worked first time.

**The original text of this appendix said the bot could not set a category and reported success
anyway.** That was wrong and is left here struck through rather than deleted, because the
reasoning failure is the useful part: I was confident I knew the schema and never re-read it.

**So two claims in my earlier reports are wrong, and here is the correction:**

1. **The twelve retired lessons were never moved to the Archive category.** They were renamed
   `retired-m4-*` / `retired-m5-*` and re-topiced, both of which did work, and each carries its
   notice. But they still sit inside Module 4 and Module 5 in the sidebar. I said "moved to
   Archive". They were not.
2. **Twelve new lesson channels sit at the top of the server, outside any category** —
   `m4-score-1` … `m4-score-5`, `m4-l10-context-zero-weight`, and `m5-l1` … `m5-l6`. Content is
   complete and posted; only the grouping is wrong.

**Update 21 Aug, later:** the twelve `retired-*` channels are now **deleted** on Torin's
instruction, so only the second half of this applies — the uncategorised new channels. See
`course/DELETED_2026-08-21.md` for what went and why.

**What this needs from you: about a minute of dragging in the Discord sidebar.**

Drag into `〡━━・Module 4`, in this order, above `m4-l1`:
`m4-score-1-what-the-score-is`, `m4-score-2-the-six-bands`, `m4-score-3-the-arithmetic`,
`m4-score-4-the-divisor-rule`, `m4-score-5-reproduce-it-unaided`.
Then `m4-l10-context-zero-weight` below `m4-l9`.

Drag into `〡━━・Module 5`: `m5-l1-how-to-read-receipts` through `m5-l6-what-the-number-asks-of-you`.

~~Drag into Archive: everything named `retired-*`.~~ No longer applicable — deleted 21 Aug.
Also drag `m2-l7-portfolio-rebalancing` into `〡━━・Module 2`, below `lesson-6-accumulation-mistakes`.

**Nothing is broken while this is undone.** Channel names carry the module and the order, and the
course map in `#how-to-use-this-course` states the reading order explicitly and warns that the
sidebar grouping is cosmetic. But a paid product should not look like that, so it is worth the
minute.

**The lesson for whoever picks this up:** the tool returning `Edited` is not evidence the edit
happened. I verified the API response instead of the resulting state, reported it as done twice,
and only caught it when re-listing the channels for an unrelated reason. Same failure as
everything in `COPY_SWEEP_NOTES.md` — unverifiable was assumed fine.


---

## Appendix 5 — the one optional addition to a course lesson (21 Aug 2026)

`#m5-l6-what-the-number-asks-of-you` is complete and posted. Nothing is missing from it.

**If you ever want to add your own account to it**, this is where it goes: how you personally
read the number day to day, what a band change actually changes for you, and how the ladder in
the buy plan connects to the Score. Describe what you do; never instruct the learner. That is the
line the whole product runs on.

This note used to live inside the lesson file as a `[TORIN]` marker. It is here instead because
`course/*.md` is now the source that gets posted to Discord, and a marker in a lesson body is one
mechanical paste away from being a customer-facing production note. That is exactly how page 7 of
the 20 Aug PDF build failed. `scripts/check_course_markers.js` now fails the build if any marker
reappears in a lesson file, so this cannot happen by accident again.


---

## Appendix 6 — the Discord reorganisation (21 Aug 2026) — DONE

**Executed and verified by reading the guild tree back. Zero orphaned text channels.**
Sixteen categories became eleven. Full end state in `DISCORD_TARGET_TREE.md`.

The earlier version of this appendix said the reorganisation could not be done through the API.
That was wrong: the `edit-channel` parameter is `parentCategory`, not `category`, and I had been
passing the latter. See appendix 4.

**The substantive change:** a new `━━・🔓 YOUR PAID CHANNELS` category. `📈・plan-updates` is a $29
deliverable that used to sit among free feeds, and `course-resources`, `elite-qna` and
`how-to-use-this-course` are paid but used to sit beside free `announcements`. The free/paid
boundary is now readable from the sidebar alone.

**Two follow-ups for you:**

1. **Permissions.** Channels inherit from their category. The four moved into
   `🔓 YOUR PAID CHANNELS` are the ones where a mistake either leaks paid content or locks out
   buyers — check those four specifically. Everything else moved is free either way.
2. **`〡━━・1on1 Tickets` is empty but kept**, in case the $497 ticket flow creates channels under
   it on demand. Check the ticket bot before deleting it.

**50 messages across 11 channels still need deleting by hand** — the MCP exposes seven tools and
none of them is delete-message, so this is a browser job. `DISCORD_MESSAGES_TO_DELETE.md` has the
per-channel list with author, UTC timestamp and opening words, and one rule that covers ten of the
eleven: **keep only the bottom-most message, delete everything above it.** `m4-l9` is the single
exception (the lesson itself is the oldest message there) and is called out separately.

Those eleven channels are the ones that could not be rebuilt from scratch, because inbound `<#id>`
mentions from across the server point at them and recreating a channel changes its ID.

All eleven now end in clean, self-contained, first-publication copy — including `✅・verification`,
`🚀・start-here`, `🧭・whats-locked-and-why` and `🎓・the-cycle-system`, which until 21 Aug carried
corrections stacked *underneath* stale pins. That pattern is gone: no live message anywhere in the
server now refers to another message above it.

It also records a real sequencing dependency: the notices in `⚡・urgent-alerts` and
`⚙️・indicator-readings` must NOT be deleted until the fleet bots that feed those channels are
stopped, or members will meet retired content with no explanation.

## 2026-10-05 public motion and interaction layer

Shared `js/site-motion.js` is synchronized through `scripts/shared-site-header.html` on 44 public pages. Progressive enhancement, reduced-motion support, keyboard-safe native menu, sticky header, active-page links. Homepage adds an optional product chooser and published-data Score dial (`js/home-score.js`), preserving dated/stale/unavailable states. No private finance data or offer changes. Release evidence: `/Users/torin/Documents/liftoffr-motion-2026-10-05/RELEASE.md`.

## 2026-10-05 crypto sales and lifestyle follow-up

Primary-source crypto seller and ecommerce usability refresh: `/Users/torin/Documents/liftoffr-crypto-sales-2026-10-05/RESEARCH-AND-RELEASE.md`. Homepage thinking sample -> actual Plan preview; Plan/System fit and delivery summaries; authentic car/golf/marina photo gallery on Home and About. Responsive metadata-free images `img/torin-{drive,golf,marina}-{480,900}.webp`. Product chooser counts allowlisted interest via `product_path_selected`, not conversions. Prior paid-product migration remains unresolved; this is a website release.

## 2026-10-05 lifestyle theme

`css/lifestyle.css` unifies Home, About, Plan, System and Playbook using boat/car imagery, full-width homepage portrait and consistent sales-page banners. User confirmed the system funded his lifestyle; homepage story reflects his stated experience, without current financial data or expected buyer results. Photo of him walking from a helicopter not found; user permits omission. Release/source provenance: `/Users/torin/Documents/liftoffr-lifestyle-theme-2026-10-05/RELEASE.md`.

## 2026-10-07 content-matched funnel

Checklist -> direct Plan preview, optional direct Discord and Sunday email. System includes a real lesson summary plus illustrative divisor exercise and `course_sample_opened` engagement event. Research, analytics limitations, content routing and unresolved paid-delivery work: `/Users/torin/Documents/liftoffr-funnel-2026-10-07/RESEARCH-AND-RELEASE.md`. No bio/caption changes or payment configuration changes.

## 2026-10-07 paid-product and sales reconciliation

Supersedes the historical personal-live-ladder offer and old PDF size/version instructions above. Canonical customer source: `PLAN_PRODUCT_DRAFT.md`; renderer: `scripts/render_plan_pdf.py`. October 7 educational PDF published in the existing gated Whop Content item and independently downloaded with matching SHA-256. 12 pages, fictional examples and blank worksheets; no current founder account details. Stable Desktop and liftoffr-plan-product PDF paths now match it; older PDFs archived as PRE-2026-10-07. Whop product description/headline updated and read back without changing price, access or routing. Website, preview cover, metadata, FAQ and active email copy aligned. Existing Discord offer message edited and verified. Future caption prompt routes by subject and keeps privacy/approval guards. Full release evidence: `/Users/torin/Documents/liftoffr-sales-release-2026-10-07/RELEASE.md`. New sales-copy guard: `node scripts/check_sales_offer.cjs`. No proof of increased conversion yet.

## 2026-11-11 overnight conversion pass
See CHANGELOG_2026-11-11_OVERNIGHT_CONVERSION.md. Production GA4_MEASUREMENT_ID corrected to G-015PKWM24J (was G-PQDLNYTD5G, not a stream of the property; server-side purchase events were being dropped). /map A/B and anonymous fp_* funnel counts live; daily report via com.liftoffr.funnel-report.
