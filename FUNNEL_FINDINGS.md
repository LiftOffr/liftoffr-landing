# Funnel findings, 2026-11-30

## Short version
The site is not the main leak. Out of about 3.8M Instagram views, 158 people reached `/map`. A quarter of them signed up. Nobody bought.
41 sign-ups is too few to call the offer broken: at a true 3% sale rate, zero sales in 41 happens 29% of the time.
At today's volume all five changes together are worth roughly $100-150 a month. Bigger money needs far more map visits, more US visitors, or brand deals.

## Our funnel, measured
Source: daily funnel report log (`discord-rebuild/logs/funnel-report.log`, anonymous counts, all visitors). Nov 10-30.
Excluded: Nov 23 (no data) and Nov 29 (52 map views, 42 US, 8 US sign-ups via "other", against 0-20 views on every other day; cause unknown, may be our own testing). Nov 30 is partial.

| Step | Count | Rate |
|---|---|---|
| Instagram views | ~3.83M | |
| `/map` views | 158 | 0.004% of views |
| Map sign-ups | 41 | 26% of map views |
| Thank-you views | 41 | |
| Plan-link clicks | 5 | 12% of thank-you views (some may come from `/map`) |
| Checkout clicks | 3 | 7% of thank-you views |
| Purchases | 0 | 95% upper bound about 7% of sign-ups |

- Map views by country: India 99, US 22, Pakistan 10, others 27. India pays ₹799 (about $8.50); everyone else $29. Blended sale about $16.
- Headline test so far: a 21/77 (27%), b 20/81 (25%). No difference; stop watching it.
- ManyChat CYCLE: 111 runs in November, 48.6% click (read 29 Nov; 47.7% today per Torin's brief). Over half of people who asked for the map never open it.
- **Correction:** the "19-26 visitors a week" widget understates traffic. Vercel Analytics only covered `/` and `/proof` until 30 Nov 04:20 UTC. Whop's site analytics showed 348 visitors for 31 Oct-29 Nov (`/map` 176, `/map/thanks` 44, `/plan` 32). Do not use the widget as a baseline before 2026-12-07.

## What others do now (pages read 2026-11-30)
"Not shown" means not on the page as fetched. No creator publishes audited conversion rates; none are claimed here.

| Funnel | Free step | Paid front end | Upsell / urgency | Proof |
|---|---|---|---|---|
| [Look Into Bitcoin](https://www.lookintobitcoin.com/subscribe) | Limited charts, newsletter | $17/mo annual (from $29) | $59 tier; Cyber Monday countdown, 40% off annual | Influencer posts, members |
| [Into The Cryptoverse](https://intothecryptoverse.com/shop/) | Not shown | From $49/mo | $109/mo, $12,999 lifetime, $9,700/quarter access | Not shown |
| [Checkonchain](https://www.checkonchain.com/) | Newsletter + charts | Paid newsletter | [Pro about $2,600](https://newsletter.checkonchain.com/p/checkonchain-pro) | Named analysts |
| [Lyn Alden](https://www.lynalden.com/premium/) | Newsletter every six weeks | $29/mo or $249/yr, two-week refund | One tier, no urgency | Press logos |
| [Milk Road PRO](https://milkroad.com/pro) | Newsletter | Price not shown, 50% off | Black Friday countdown | Press, member return claims (we will not copy these) |
| [I Will Teach You](https://www.iwillteachyoutoberich.com/) | Quiz, free plan by email | Programs, prices not shown | 25% code ending 30 Nov | Reader stories |
| [Coin Bureau](https://www.coinbureau.com/) | Weekly newsletter | Club, price not shown | Paid deals | Press, 90K readers (self-reported) |
| [Wolf of All Streets](https://thewolfofallstreets.com/) | Two newsletters | None; sells sponsorships | None | 254K subscribers (self-reported) |
| [Rose Han](https://www.rosehan.com/) | Playbook, cheatsheets | Courses, prices not shown | None | Student stories |

Patterns: every one with a visible free step asks for an email; that step is the same site-wide. Paid front ends are mostly subscriptions at $17-49 a month. Lead magnets are the most common offer among finance YouTubers (35%, [OutlierKit](https://outlierkit.com/resources/youtube-finance-niche-creators/), no method given).

### Benchmarks (vendor data, weak; none are controlled tests)
| Claim | Source | Us |
|---|---|---|
| View to comment 2-4% | [Ainfluencer](https://ainfluencer.com/instagram-comment-to-dm-automation/), no method | about 0.002-0.003% triggers |
| DM link click 28-38% average, 45-58% top quartile | [Ceptice](https://ceptice.com/instagram-automation/instagram-dm-conversion-benchmarks-2026), no method | 48%: already good |
| Same, 40-60% typical | Ainfluencer, no method | 48% |
| One-tap email opt-in in DM 42-55% | Ceptice, no method | not used |
| Link in message 2 or 3: 42% vs first: 29%; 1-2 keywords 45% vs six 28%; two buttons 38%, three 2%; public reply 46% vs 29% | [Inro](https://www.inro.social/guides/instagram-dm-automation-best-practices), 753 automations, observational | two buttons, public reply: fine |
| Low-ticket ($20-60) purchase 3.5-6.8% | Ceptice, no method | 0 of 41 sign-ups |
| Private reply to a comment: one message, within 7 days; 24h window opens when the user acts | [Meta policy](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview) | limits DM follow-up |

## The 5 changes, ranked by expected revenue
Model: about 250 map views, 65 sign-ups a month (counts above scaled to 30 days); **2% of sign-ups buy (assumption, not measured)**; $16 blended. Baseline about $20 a month. Every figure is an estimate.

| # | Change | Who | Est. $/month | Test: metric and judge date |
|---|---|---|---|---|
| 1 | **Get more people to comment CYCLE.** One spoken or on-screen ask on crypto-themed reels only, the same words in caption line 1, and a pinned comment. Keep IRS and car memes clean. | Torin + reel scheduler | +$80 at 5x triggers | CYCLE runs per 100K views, from about 2.5 to 12; judge 2026-12-14 |
| 2 | **Thank-you page sells first.** Map download stays on top as an outline button; price, buy button and refund line come before the cover. Buy button now shows without scrolling on all 10 test screens. | **Built on branch** | +$20 if buying doubles | Checkout clicks per thank-you view, from 7% to 15%; judge at 60 views or 2026-12-28 |
| 3 | **Recover the half who ask and never click.** In ManyChat: one-tap email in the DM, send the map by email too, one reminder inside the 24h window. | Torin (ManyChat; email capture may need a paid plan) | +$15 | Emails per CYCLE run; DM clicks from 48% to 60%; judge 2026-12-14 |
| 4 | **Prove and simplify the India checkout.** 63% of map visitors are Indian. UPI asks for phone, address and PAN, and no ₹799 order has been tested. One real purchase and refund, then consider card-first. | Torin (Whop, payment) | +$10 | One ₹799 order delivered and refunded by 2026-12-04; then checkout starts to paid, judge 2026-12-28 |
| 5 | **One free step everywhere: the Cycle Map.** `/`, `/links`, `/cycle`, `/receipts` and the menu offered Discord, an ungated checklist or nothing. | **Built on branch** | +$3 | Map views per week outside Instagram, from about 0 to 10; judge 2026-12-21 |

Do not do yet: order bump, upsell, countdowns, new tiers, price tests. With no sales there is nothing to raise, and fake urgency breaks our rules.

## Needs Torin
1. Change 1 wording and pinned comment; the scheduler owns captions.
2. ManyChat edits for change 3, including any plan cost.
3. One ₹799 purchase and refund, and any Whop payment-method change.
4. Offer decisions, only after 10 sales: $197 Course as a post-purchase step, or a small paid monthly tier like the $17-49 peers.
5. Done: the PDF was already refreshed 29 Nov (28.5); its preview image was updated 30 Nov.
6. What was Nov 29's US spike? If it was real traffic, find its source: it is our best audience.

## Branch `site/funnel-2026-11-30`: not promoted (re-checked 2026-11-30 19:10 MT, run 9c863de19c09)
Merged current `main` (33a56bf) first. Rule set before the run: no Lighthouse median (3 runs) below `main` in any category.

| Check | Result |
|---|---|
| 23 test files, attribution 42 + 25, header sync | pass |
| 90-render grid, rendered locally | pass: no new overflow (3px on `/cycle` at 344 appears intermittently on `main` too), 0 covered, 0 errors, max shift 0.087 |
| Conversion events | pass: every checked click and the stubbed sign-up |
| Lighthouse | **fail: `/map/thanks` speed 99 -> 96** (runs main 98/99/99, branch 95/99/96; main content 1.75s -> 2.29s). Other eight pages level or better |

On `/map/thanks` the largest element is now the offer paragraph instead of the cover image; two of three runs painted later.
Run-to-run noise is possible but not shown. The map PDF preview was refreshed separately (33a56bf).

## Re-check 2026-12-01 (run 3523c8515836): gates pass; PROMOTED 15:35 MST (5383c76)
Merged `main` (b54af3d); `vercel.json`, `api/`, `.well-known`, `middleware.js` identical to main.
The `/map/thanks` dip is gone: main's self-hosted fonts fixed it, no page change needed.

| Check | Result |
|---|---|
| Lighthouse median of 5, local compressed, main -> branch | `/map/thanks` 99 -> 99 (2.03s both), `/plan` 99 -> 99 (2.10s both), `/cycle` 96 -> 96 (2.35s -> 2.48s, ranges overlap). Last code change re-measured on the first two only |
| Tests | 25 files pass (attribution 42 + 25); `verify_attribution_links.py` fails the same on main (expects the retired `/checklist` redirect) |
| 108-render audit (before the last script change) | 0 overflow, 0 small targets, 0 covered buttons, 0 errors, no broken links, max shift 0.021 |
| Events | pass, and the check now fails on missing, duplicate or misnamed events; menu map link counted once on 48/48 pages (real clicks) |
| India price on `/map/thanks` | INR plan and 799 rupees in Asia/Kolkata, $29 in Denver |
| Review (OpenAI, 3 rounds) | fail, fail, fail. Round 3: one medium (menu map click uncounted on 19 pages) and one low. Both addressed after round 3; that fix is not reviewed |

Not done: live Lighthouse, Vercel events on the live site (need promotion). Rollback target: `dpl_9H5xtokCvdCm1hHGsDDHHNntjC8o` (b54af3d).
