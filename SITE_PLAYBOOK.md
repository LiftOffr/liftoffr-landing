# LiftOffr site playbook

Created 2026-11-30. The rules every site change is checked against. Update it when a test proves a rule wrong.
Audit tool: `scripts/responsive_audit.mjs` (10 viewports). Internal doc, never deployed (`*.md` is in `.vercelignore`).

## 0. The constraint that outranks every rule
Last 7 days (dashboard traffic widget, 2026-11-30): **19 visitors, 29 page views** (`/` 8, `/map` 7, `/map/thanks` 2, `/plan` 2).
Reels over 30 days show 4.67M views. At this volume no A/B test can reach a result. So:
ship well-evidenced defaults, fix defects, log what changed, and do not churn copy while waiting for data.
Traffic to the site is the bigger lever (see `GROWTH_RESEARCH_2026-11-30.md`).

## 1. Evidence, graded

| Finding | Source | Strength |
|---|---|---|
| Median landing page converts 6.6% (41k pages, Q4 2024) | [Unbounce](https://unbounce.com/average-conversion-rates-landing-pages/) | Large vendor dataset, all industries |
| 57% of viewing time is above the fold, 74% in the first two screens | [NN/g, scrolling](https://www.nngroup.com/articles/scrolling-and-attention/) (2018) | Primary eyetracking |
| Hidden navigation cuts discoverability by over 20%; show links on mobile when there are 4 or fewer | [NN/g, hamburger menus](https://www.nngroup.com/articles/hamburger-menus/) (2016) | Primary, older |
| Sticky elements: 9 wins, 6 losses, 18 inconclusive in 33 tests; won every cart/checkout test; mobile better than desktop | [Online Dialogue](https://www.onlinedialogue.nl/en/blogs/sticky-cta-guaranteed-conversion-uplift/) (2023) | Agency test set |
| Sticky buy box +7.9% orders (desktop), +5.2% (mobile drawer); a scroll-only button showed no effect | [GrowthRock](https://growthrock.co/sticky-add-to-cart-button-example/) | One store |
| 31% better LCP linked to 8% more sales | [web.dev, Vodafone](https://web.dev/case-studies/vodafone) (2021) | Controlled test |
| Good: LCP <= 2.5 s, INP <= 200 ms, CLS <= 0.1 (75th percentile) | [web.dev](https://web.dev/articles/vitals) | Standard |
| Abandonment reasons: extra costs 40%, distrust of card security 19% | [Baymard](https://baymard.com/lists/cart-abandonment-rate) (Oct 2026) | Large survey |
| Target size minimum 24px (AA), 44px (AAA) | [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) | Standard |
| Viewport segment APIs for foldables are experimental | [Chrome](https://developer.chrome.com/blog/foldable-apis-ot) | Use fluid layout, not the API |
| "One CTA converts 13.5% vs 10.5%" | marketing blogs, no primary study found | **Weak. Do not quote.** |

Exemplars read 2026-11-30 (text structure only, not rendered):
- [Look Into Bitcoin](https://www.lookintobitcoin.com/): benefit headline, free and paid CTA pair in the hero, price visible early, testimonials just before pricing.
- [Stratechery Plus](https://stratechery.com/stratechery-plus/): price bold directly above one button; product samples carry the credibility.

## 2. Rules

### Above the fold (375x667 is the test case)
1. Headline that names the outcome, one supporting line, primary button. All visible without scrolling, with the consent banner showing.
2. One primary action per page (solid red). A free path may sit beside it as a text link or outline button.
3. Never put an image or proof block between the headline and the first button on phones.

### Page jobs
| Page | Single job | Secondary |
|---|---|---|
| `/` | Preview the $29 Plan | Free Discord |
| `/map` | Email capture | none |
| `/map/thanks` | Buy the Plan | Free links |
| `/plan` | Checkout | Free Discord |
| `/links` | Route to map or Plan | socials |
| `/receipts` | Build trust, then Plan | track record |
| `/free` | Join free | Plan |
| `/cycle` | Show live data, then Plan/map | |

### Price
- Show the full amount at the button, one-time, tax wording identical to checkout. Never change values without Torin.
- Refund terms and "secure checkout by Whop" sit beside the buy button, not only in the footer.

### Sticky mobile CTA
- Use on long sales pages only (`/plan`, `/system`, `/`). `/map/thanks` is too short: the buy button is on screen whenever the bar would show. It must go to the buy step, show the price, appear only after the hero button leaves the screen, respect `env(safe-area-inset-bottom)`, never cover the consent banner or footer links, and hide while a form field is focused.

### Social proof
- Dated, checkable receipts and verified testimonials only. No invented numbers, no income claims.

### Consent banner
- It must never cover the primary button or headline. Below 1200px, `/`, `/links`, `/system`, `/receipts` show it after 70% scroll (`__loConsentDefer = 'late'`, as on `/plan`); from 1000px it sits bottom-right. Wording and default-denied behaviour are unchanged.
- Cost: fewer visitors answer it, so fewer GA4 sessions are consented. Use Vercel Web Analytics for visit counts.

### Navigation
- Same header on every public page (`scripts/shared-site-header.html`). Up to 4 key destinations visible on phones, including the buy path. Current page marked. Every page has a way to `/`, `/plan` and the free path. Footer links resolve.

### Layout and devices
- Fluid from 320px. No horizontal scroll at any width. Check 344 (fold closed), 884 (fold open), Split View widths.
- Fixed bars pad with `env(safe-area-inset-bottom)`. Pages do not set `viewport-fit=cover`, so iOS insets content itself; adding it requires side padding on header and footer first. `svh`/`dvh` for full-height blocks, with a `vh` fallback.
- Touch targets 44px on buttons and navigation; 24px absolute floor elsewhere. Inline text links are exempt.
- Body text 16px minimum on phones; form inputs 16px or larger so iOS does not zoom. Line length about 70 characters.
- Wide screens: cap content width, no stretched paragraphs.

### Speed
- LCP <= 2.5 s, CLS <= 0.1 on throttled mobile. Images: WebP, `width`/`height` set, responsive `srcset`, hero not lazy, the rest lazy.
- Third-party scripts load after content.

### Trust and compliance
- Brand: bg `#080808`, card `#111111`, red `#e63946`, green `#22c55e`. Archivo Black / Inter / JetBrains Mono.
- No income claims, no predictions as certainty, no private financial data.

## 3. Measurement
Events already wired: `cta_clicked`, `lead_magnet_submit`, `lead_captured`, `checkout_confirmed`, `purchase`, plus Vercel Web Analytics page views.
Per release: note date and change here, compare per-page visit -> CTA click -> checkout after at least 200 visits to that page. Below that, read it as noise.

## 4. Release gate
1. `python3 scripts/sync_site_header.py --check`
2. Existing tests in `scripts/` and `js/`
3. `node scripts/responsive_audit.mjs` on the preview: no new overflow, no console errors, events still fire
4. Lighthouse mobile on `/`, `/map`, `/plan`: no score regression
5. After promotion: `bash scripts/verify_money_path.sh`

## 5. Release log
(newest first)

### 2026-11-30 tablet pass (after `cce9a1c`)
Home portrait: stacked layouts (up to 760px) anchored too low and cut the head; now anchored near the top, taller at 600-760px.
Icons are inline SVG; no emoji-capable glyph on public pages (Apple draws them as colour emoji). Header Plan link is a quiet
text link on the home page up to 1180px. Head whole at 29/29 sizes (15/29 before the change). Audit now covers 744x1133 and 820x1180.
Rule: check photo crops at several widths either side of each breakpoint, and never use arrow or symbol characters as icons.
Not tested in Safari/WebKit.

### 2026-11-30 speed and accessibility (branch `site/speed-a11y-v2-2026-11-30`, not promoted)
Self-hosted subset fonts (65 KB, licences in `/fonts`) with size-matched fallbacks; red buttons at 19px bold so
`#e63946` passes contrast as large text; header button outlined; consent "Allow" outlined, same size as "Decline";
44px targets; 12px type floor; 2x2 proof menu on phones.

Lighthouse mobile, local compressed server, median of 3, main -> branch (main content, seconds): `/plan` 2.71 -> 2.10,
`/links` 2.66 -> 1.81, `/map` 2.69 -> 1.96, `/map/thanks` 2.29 -> 1.96, `/free` 2.37 -> 1.80, `/cycle` 2.52 -> 2.22,
`/system` 2.03 -> 1.95, `/receipts` 1.38 -> 1.38, `/` 2.49 -> 2.40 (later sets: main 2.03-2.20, branch 2.40-2.41).
Contrast failures on `/`, `/links`, `/receipts`: 6, 14, 78 -> 0. Targets under 44px (90 renders): 127 -> 0.

### 2026-11-30 device pass (branch `site/responsive-sales-2026-11-30`)
Changed: banner timing and desktop position; headline plus button above the fold on `/`, `/plan`, `/system`;
shorter product headers; shared header on `/receipts`; 44px targets; reserved space on `/cycle`;
mobile buy bar on `/` and `/system`; fonts linked from page heads instead of `@import`.

| 90 renders (9 pages x 10 viewports) | before | after |
|---|---|---|
| banner covering the primary button | 6 | 0 |
| targets under 44px / under 24px | 665 / 331 | 127 / 0 |
| max layout shift on `/cycle` | 0.35 | 0.02 |
| horizontal overflow (px, summed) | 3 | 0 |

Lighthouse mobile, local median of 3: `/plan` 76 -> 87 (CLS 0.223 -> 0.029), `/` 89 -> 97, others within run-to-run noise.
No conversion effect is claimed; see section 0.

Queued: move small remaining text links to 44px; raise 11px labels (`/receipts`, `/links`, `/plan`, `/`);
2x2 proof switcher on phones; LCP is still about 3s on most pages (target 2.5s): self-host fonts;
colour-contrast failures on the red buttons and logo (Lighthouse).
