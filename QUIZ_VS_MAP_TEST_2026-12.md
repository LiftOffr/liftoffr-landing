# DM-link test: /quiz vs /map (prepared 2026-12-01, NOT started)

Nothing here is switched on. ManyChat is untouched. Starting it is a separate approval from Torin, and not before 13 Dec 2026.

## The two links (checked live on 1 Dec, form submit stubbed)

| Arm | Link for the ManyChat button |
|---|---|
| A, control (today's flow) | `https://liftoffr.com/map?utm_source=manychat&utm_medium=dm&utm_campaign=dm_ab_map` |
| B, quiz | `https://liftoffr.com/quiz?utm_source=manychat&utm_medium=dm&utm_campaign=dm_ab_quiz` |

Both keep `utm_medium=dm`, so the daily funnel report still counts map sign-ups "via dm". The campaign name tells the arms apart in Resend (day-0 email tags `utm_campaign`) and in GA4.

## What each arm gives the person

- A: Cycle Map PDF at once, then 7 emails over 10 days (4 point at /plan). Counted in the daily funnel report.
- B: a 6-question result on the page (segment, with a segment-specific next step), result email at once, then emails 2 to 7 on days 1, 3, 5, 7, 10, 14 (cron fixtures pass: `scripts/test_quiz_flow.mjs`). Not counted in the daily funnel report.

## How to run it (when approved)

Split the single DM button 50/50 if ManyChat has a random-split step (not checked); otherwise alternate the link weekly. Change nothing else in the flow: same words, same button label. Start 13 Dec or later.

## What to read, and when

- Per arm: DM link clicks (ManyChat button stats), then sign-ups (Resend contacts, tag `utm_campaign`; for B also GA4 `lead_captured` with `source=quiz`), then Plan-link clicks from each arm's emails.
- Primary metric: email sign-ups per DM link click.
- Volume reality: DM sign-ups run at about 1 a day (17 in 15 days). Split in two, that is roughly 13 per arm in a month. The result will be directional only; a zero-sale list cannot rank the arms on purchases.
- Judge date: 10 Jan 2027 (four weeks from a 13 Dec 2026 start). Rule set now so it is not bent later: keep /map unless B has clearly more sign-ups per click (about double) AND at least one Plan-link click from its emails. A tie keeps /map, because it is simpler and already measured.

## Known limits

- First-touch wins: `js/track.js` prefers a visitor's first recorded source over the link's tags. A person who already visited from Instagram will not show the new campaign name. Count those as "other" and do not drop them.
- The quiz asks for 6 answers before the email form, so expect fewer sign-ups per click than the map. That is the thing being measured, not a fault.
- The quiz page is currently reached only by links from /cycle and /proof and a redirect from /buyzone, so it has had almost no traffic. There is no 30-day count I can read: the funnel report does not count it, the Vercel analytics API is not available on this plan, and GA4 needs your dashboard login.
