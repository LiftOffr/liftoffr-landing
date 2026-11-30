# 2026-11-29 — Map sequence v2, dated cycle facts, bottom page

Working tree only. Nothing here is committed, pushed or deployed. Torin pushes.

## Why

Read on 29 Nov from Torin's own dashboards (nothing changed there):

- Whop site analytics, 31 Oct to 29 Nov: 348 visitors. /map 176, /map/thanks 44, /plan 32. Zero checkout page loads.
- Whop payments: no payment attempt of any kind since 1 Sep. The 60 "incomplete" records of 8 Aug to 1 Sep are all "Apple In-App Purchase via mobile checkout" (started inside the Whop app during the August clipping campaign), not web Apple Pay. That answers the open question in CLAUDE.md.
- ManyChat "CYCLE map | November 2026" comment automation: 111 runs, 48.6% click-through, against about 4.5M views.
- Whop checkout shows $31.39 for the $29 Plan to a Texas visitor (Tax type is Exclusive and tax is collected in every US state). The India link's UPI option asks the buyer for phone, address and a PAN number.

So the list is small and the largest losses sit before the sign-up and at the checkout. The email work below is sized for that: more contact while interest is fresh, current numbers, and an invitation to reply.

## What changed

| File | Change |
|---|---|
| `api/_cycle-facts.js` (new) | One place for dated market facts the emails quote, with a ten-day freshness window. Stale facts are not shown. Not a function (underscore prefix). |
| `api/cron-welcome-followups.js` | Map sequence v2 for sign-ups on or after 30 Nov 2026 UTC: day 1 m1 (now with the live distance below the top and the dated facts block), day 2 `mq` one question with a reply ask and no button, day 3 m2, day 4 `ms` the 2022 story as /plan tells it, day 6 `mf` five straight answers, day 8 m4, day 10 m3 (the Course, moved from day 5). Earlier sign-ups finish the original schedule, so nobody gets the Course email twice. `MAP_SEQUENCE_V2_FROM` (ISO date) moves the start without a code change. Eyebrows no longer say "N of 5". Previews: `?preview=mq`, `ms`, `mf`, each with `_inr`. Fixed the mistyped lower-case INR plan id in `planEdition()`. |
| `api/cron-welcome-followups.js` (also) | One summary line per run in the function log (counts only, no addresses), so a run can be checked afterwards. A missing space before "Unsubscribe" in the three email footers is fixed. |
| `api/cron-weekly-score.js` | Sunday email: "Where the cycle stands" block from `_cycle-facts.js` (only while fresh), and a plainer Plan paragraph that also names the India price. Email template only. No DCA, order or pricing code touched. |
| `when-will-bitcoin-bottom/index.html` | The "window of October 2026 to November 2026" had passed. The page now says so, gives the lowest close and lowest trade through 28 Nov, updates the baked-in fallback numbers, and explains why this page counts 363/376/410 days while the Cycle Map counts 364/378. |
| `scripts/test_map_sequence.mjs` | Original tests pinned to the original schedule; three new tests for v2 (schedule, India pricing, pre-v2 sign-ups). |
| `scripts/test_cycle_facts.mjs` (new) | Freshness, date label, and content rules for the facts (no forecast words, no names, plain text). |
| `scripts/test_weekly_score_variants.mjs` | Sunday block shows while fresh and disappears when stale. |
| `scripts/funnel.test.js` | Test 6 was already failing before this change (its sandbox lacked `disclosureText` and `resendRequest`). Sandbox fixed; no product code involved. |

## Not changed

Prices, plans, Whop settings, payment and DCA logic, the cron schedule, the day-0 email, the Plan page, the generic and quiz sequences.

`scripts/verify_money_path.sh` was already modified in the working tree before this session's edits. It is not part of this change.

## Things to know before pushing

1. `mq` says "I read every reply". Replies go to contact.liftoffr@gmail.com. Read that inbox, or change the line.
2. `_cycle-facts.js` needs a weekly refresh (steps are in the file header). If it is not refreshed, the block simply stops showing after ten days.
3. The v2 start date is 30 Nov 2026 UTC. If this is pushed after 5 Dec, move the date forward (or set `MAP_SEQUENCE_V2_FROM`) so nobody is switched mid-sequence.
4. `scripts/build_indicator_pages.py` still holds the retired copy for the bottom page. Running it would overwrite the page with wording that was removed on purpose. Do not regenerate that page with it.
5. Two cycle-top prices remain in use: $124,720 (Coinbase daily close: map, Plan page, map emails) and $124,824 (CBBI series: proof page, generic emails, bottom page). Both are 6 Oct 2025 closes from different feeds. Left as is.

## Tests run (all pass)

`node --test` on test_map_sequence (11), test_cycle_facts (3), test_weekly_score_variants (5), test_email_routing (9), test_plan_edition_emails (4), test_plan_credit (21), test_plan_fulfillment (15), test_inr_plan (6), test_checkout_context (36), test_addon_payment_verification (12), test_fixed_cash_dca (12), funnel.test.js (15). Checks: buy plan, weekly read validator, CTA coverage, sales offer, course markers, product schema, consent banner.
