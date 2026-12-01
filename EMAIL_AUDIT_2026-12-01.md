# Email audit, 2026-12-01 (read-only)

Scope: which Resend sequence each sign-up source receives, and how it performed over the last 14 days. Nothing was sent, changed or enabled. Sources: the code (`api/subscribe.js`, `api/cron-welcome-followups.js`), the daily funnel report log (anonymous counts), and Torin's own inbox. I did not read the Resend API key, Vercel env values or the dashboard.

## 1. What each source receives

| Source | Where it lands | Emails |
|---|---|---|
| **/map Cycle Map** (IG bio, CYCLE comment, ManyChat DM link) | Free audience, contact property `lead_magnet=map` | Day 0: map PDF (instant, `api/subscribe.js`). Then the daily 17:00 UTC cron. **Sign-ups from 30 Nov 00:00 UTC (v2):** day 1 `m1`, day 2 `mq`, day 3 `m2`, day 4 `ms`, day 6 `mf`, day 8 `m4`, day 10 `m3` (Course). **Earlier sign-ups (v1):** day 1 `m1`, day 3 `m2`, day 5 `m3` (Course), day 8 `m4`. India (`country=IN`) gets ₹799 and the INR link. Plus the Sunday Score. |
| **/free** (Discord invite + Sunday Score) | Free audience, no map property | Day 0 welcome, then the generic sequence: day 1 quick win, 3 how to use the Score, 5 proof, 7 pitch, 9 stack, 12 Course, 18 re-engagement. Plus the Sunday Score. |
| **/quiz** | Quiz audience(s) | Day 0 inline (segment-specific). Emails 2 to 7 on days 1, 3, 5, 7, 10, 14. **Dormant unless** a quiz audience env var, the mailing address and `QUIZ_SEQUENCE_START_AT` are all set. I cannot see those from here; the cron's `?check=1` shows them but needs the cron secret. |
| **ManyChat** (CYCLE and PLAN keywords, IG and TikTok) | Not an email source. It sends DMs with links; the email starts only when the person signs up on /map. ManyChat email capture is not in use. | None directly. |
| Plan buyers | Plan audience | Separate buyer sequence (days 1, 3, 7, 14, 21). Buyers are removed from the free sequences. |

Footer check: the day 0 email on Torin's test sign-up carries the entity, a mailing address and the contact line, so `LIFTOFFR_MAILING_ADDRESS` is set. (Without it, every map email after day 0 is skipped by the code.)

## 2. Volumes, last 15 days (17 Nov to 1 Dec, from the daily funnel report)

| | Count |
|---|---|
| Map sign-ups | 36 (32 in the last 14 days) |
| Via ManyChat DM / other | 17 / 19 |
| By country | India 20, US 10, Canada 2, Pakistan 2, Singapore 1, Bangladesh 1 |
| Thank-you views | 40 |
| Plan-link clicks / checkout clicks | 7 / 2 |
| Purchases | 0 |

Caveats: 8 of the US sign-ups landed on 29 Nov with 52 map views against 0 to 20 on every other day. FUNNEL_FINDINGS.md already flags that as possibly Torin's own testing. Only the sign-ups from 30 Nov (4 so far) are on v2; the rest started on v1 or got their first emails before v2 existed.

## 3. Send counts and open/click rates: not available

- Send counts: the cron logs one summary line per run, but Vercel Hobby keeps runtime logs for one hour, so the last 14 days are gone. The schedule says each v1 contact should receive 4 follow-ups and each v2 contact 7, once their window has passed. I cannot confirm any were delivered.
- Open and click rates: only in Resend. The cron sends carry tags `campaign=welcome` and `step=m1|mq|m2|ms|mf|m4|m3` for map sign-ups (generic `day1`..`day18`; quiz uses `campaign=quiz`, `step=q2`..`q7`; the day 0 map email carries `campaign=map`). Filter on the `step` tag, not on campaign. To read them: Resend dashboard, Emails, filter by tag. A 7-day export filtered by those step tags would answer this in one look.

## 4. Open item that matters more than any new copy

Torin's test sign-up (29 Nov 18:07 MST, a `+liftoffrtest` address) received the day 0 email. Its day 1 email `m1` was due at the 1 Dec 17:00 UTC run and has not arrived in the inbox as of 16:00 MST on 1 Dec. I do not know why. Candidates, none checked: the cron failed before the map loop (for example an audience read error), a contact timestamp the code cannot parse (`ageDays` does `new Date(created_at.replace(" ", "T"))`; a Resend `+00` offset would be an invalid date in Node and nothing would ever match), or the contact was removed. Check in Resend: Emails, search that address, look for step `m1`. If nothing was sent, that is the first thing to fix, and it would explain more of the zero than copy does.

## 5. What this means for a new sequence

- The funnel's big losses are before the email: map views to sign-up, and thank-you to checkout click (2 clicks on 40 views).
- With about 15 sign-ups a week and none buying, any follow-up result will be unreadable for weeks. A 95% upper bound on zero sales in 36 sign-ups is about 8%.
- Switching the follow-up off later: contacts already mid-sequence continue on v2 by their age from the next run. The day 3 email shares an idempotency key with v2's day 3 email, so a rerun on the same day cannot send both. Switch only between daily runs.
- So: confirm delivery first, let v2 finish for the 30 Nov cohort (day 10 is 10 Dec), then decide. If delivery is fine and you still want it, the three drafted emails are ready behind the switch.

## 6. Review of the code change (OpenAI, three rounds, all "fail" verdicts)

Rounds 1 and 2 found real problems, all fixed and pinned by tests: the switch accepted " ON " and impossible dates; the follow-up depended on a different cutoff; switching off could send both a follow-up and a v2 email on the same day (now one shared idempotency key). Round 3 (the cap) left:

| Finding | Severity | Status |
|---|---|---|
| The DCA watchdog (`dcaWatchdog`) sends the dashboard password in a Basic auth header to an origin built from the request's host headers. Only reachable by a request that already passes the cron secret, but the origin should be pinned. | High, **already in main, not from this change** | Not touched: it is DCA-adjacent and out of scope. Needs Torin's call. |
| Anyone already on the free list who later requests the Cycle Map keeps their old contact timestamp, so every map email window (v1, v2 and the follow-up) can miss them. | Medium, existing behaviour | Not changed. Affects the current sequence too. |
| The shared day-3 key lasts 24 hours at Resend; a rate-limit retry delayed past that could in theory accept both. | Medium, edge case | Accepted: the cron runs once a day and the flag is OFF. |

Nothing in the change can send, spend, post or touch credentials while the flag is off (the reviewer was asked this directly). The branch is not merged to main.
