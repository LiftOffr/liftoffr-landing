#!/usr/bin/env node
// Confirms the conversion events still fire, and the sticky bar behaves.
// Nothing leaves the machine: analytics and non-GET requests are blocked, the
// email sign-up is answered by a stub, and link navigation is cancelled.
//   node scripts/check_events.mjs https://liftoffr.com [vercelShareToken]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const BASE = (process.argv[2] || 'https://liftoffr.com').replace(/\/$/, '');
const SHARE = process.argv[3] || '';

const CLICKS = [
  ['/', '.lo-hero .lo-button'],
  ['/', '[data-cta-slot=home_hero_free]'],
  ['/', '.lo-site-header .lo-nav-cta'],
  ['/', '#stickyBuy a'],
  ['/map/thanks', '[data-cta-slot=map_thanks_checkout]'],
  ['/map/thanks', '[data-cta-slot=map_thanks_pdf]'],
  ['/links', '[data-cta=hub_map]'],
  ['/cycle', '[data-cta-slot=cycle_map]'],
  ['/receipts', '[data-cta-slot=receipts_map]', 'receipts_map'],
  ...['/', '/map', '/map/thanks', '/plan', '/links', '/receipts', '/free', '/cycle', '/system'].map(p => [p, '.lo-menu [data-cta-slot=menu_map]', 'menu_map']),
  ['/welcome-plan', '[data-cta-slot=welcome_plan_bridge]', 'welcome_plan_bridge'],
  ['/plan', '.hero-cta .cta-btn'],
  ['/plan', '#stickyBuy a'],
  ['/links', '.lh-final-btn'],
  ['/receipts', '.lo-site-header .lo-nav-cta'],
  ['/free', '.cta-btn'],
  ['/cycle', '.top .cta'],
  ['/system', '[data-cta-slot=price_block]'],
  ['/system', '#stickyBuy a'],
];

// Pages on which a direct Whop button must also send exactly one begin_checkout.
const CHECKOUT = new Set(['/map/thanks [data-cta-slot=map_thanks_checkout]', '/plan .hero-cta .cta-btn', '/plan #stickyBuy a', '/system [data-cta-slot=price_block]']);
let bad = 0;
const fail = why => { bad++; return ` FAIL: ${why}`; };

let browser;
try { browser = await chromium.launch(); } catch { browser = await chromium.launch({ channel: 'chrome' }); }
async function open(route) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await ctx.route('**/*', r => {
    const q = r.request();
    if (/\/api\/subscribe/.test(q.url())) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"ok":true}' });
    if (/googletagmanager|google-analytics|clarity\.ms|facebook|\/_vercel\/|whop\.com/.test(q.url()) || q.method() !== 'GET') return r.abort();
    return r.continue();
  });
  const page = await ctx.newPage();
  if (SHARE) await page.goto(`${BASE}/?_vercel_share=${SHARE}`);
  await page.goto(BASE + route, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  return { ctx, page };
}
// dataLayer holds gtag() argument objects: ['event', name, params]
const events = page => page.evaluate(() => (window.dataLayer || []).map(a => a && a[0] === 'event' ? `${a[1]}${a[2] && a[2].cta_position ? '[' + a[2].cta_position + ']' : ''}` : null).filter(Boolean));

for (const [route, selector, position] of CLICKS) {
  const { ctx, page } = await open(route);
  let line = `${route.padEnd(12)} ${selector.padEnd(40)}`;
  if (!(await page.$(selector))) { console.log(line, 'absent', fail('element missing')); await ctx.close(); continue; }
  const before = (await events(page)).length;
  let sticky = '';
  if (selector.startsWith('#stickyBuy')) {
    const atTop = await page.isVisible('#stickyBuy');
    for (let y = 300; y <= 5000 && !(await page.isVisible('#stickyBuy')); y += 150) {
      await page.evaluate(v => window.scrollTo(0, v), y); await page.waitForTimeout(150);
    }
    sticky = `sticky: top=${atTop ? 'SHOWN' : 'hidden'} scrolled=${(await page.isVisible('#stickyBuy')) ? 'shown' : 'NEVER'}`;
  }
  // cancel navigation only; every site listener still runs
  await page.evaluate(() => window.addEventListener('click', e => e.preventDefault(), true));
  await page.$eval(selector, el => el.click());
  await page.waitForTimeout(300);
  const fired = (await events(page)).slice(before).filter(e => !/^(scroll_depth|section_viewed|plan_preview)/.test(e));
  const n = e => fired.filter(x => x.startsWith(e)).length;
  let verdict = '';
  if (n('cta_clicked') !== 1) verdict += fail(`cta_clicked x${n('cta_clicked')}`);
  if (position && !fired.includes(`cta_clicked[${position}]`)) verdict += fail(`want position ${position}`);
  const want = CHECKOUT.has(`${route} ${selector}`) ? 1 : 0;
  if (n('begin_checkout') !== want) verdict += fail(`begin_checkout x${n('begin_checkout')}, want ${want}`);
  if (/SHOWN|NEVER/.test(sticky)) verdict += fail('sticky bar');
  console.log(line, fired.join(', ') || 'NO EVENT', sticky, verdict);
  await ctx.close();
}

{ // email capture on /map: needs the capture event AND the redirect
  const { ctx, page } = await open('/map');
  const seen = [];
  await page.exposeFunction('__seen', e => { seen.push(e); });
  await page.evaluate(() => { const push = window.dataLayer.push; window.dataLayer.push = function (a) { if (a && a[0] === 'event') window.__seen(a[1]); return push.apply(this, arguments); }; });
  await page.fill('input[type=email]', 'audit@example.com');
  await page.click('.mp-form button');
  await page.waitForURL('**/map/thanks*', { timeout: 5000 }).catch(() => {});
  const landed = new URL(page.url()).pathname;
  const verdict = (seen.filter(e => e === 'lead_captured').length === 1 ? '' : fail('lead_captured not sent once')) + (landed === '/map/thanks' ? '' : fail(`stayed on ${landed}`));
  console.log('/map         email sign-up (stubbed)'.padEnd(54), seen.join(', '), '->', landed, verdict);
  await ctx.close();
}
await browser.close();
console.log(bad ? `EVENTS: ${bad} FAILED` : 'EVENTS: PASS');
process.exit(bad ? 1 : 0);
