#!/usr/bin/env node
// Renders every funnel page at twelve viewports and reports layout, tap-target,
// speed and link problems. Analytics and all non-GET requests are blocked, so a
// run never pollutes GA4/Clarity/Vercel numbers or creates leads.
//
//   node scripts/responsive_audit.mjs --local --out /tmp/audit
//   node scripts/responsive_audit.mjs --local --api https://liftoffr.com --out /tmp/audit
//   node scripts/responsive_audit.mjs --base https://liftoffr.com --out /tmp/audit
//
// Needs playwright-core (set PLAYWRIGHT_CORE to its folder if not resolvable).
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', '/tmp/lo-audit'));
const PAGES = arg('--pages', '/,/map,/map/thanks,/plan,/links,/receipts,/free,/cycle,/system').split(',');
const VIEWPORTS = [
  [375, 667, 'phone SE', true], [393, 852, 'phone 15', true], [430, 932, 'phone max', true],
  [344, 882, 'fold closed', true], [884, 1104, 'fold open', true], [744, 1133, 'iPad mini', true], [768, 1024, 'iPad port', true], [820, 1180, 'iPad Air', true],
  [1024, 1366, 'iPad Pro', true], [1180, 820, 'iPad land', true],
  [1440, 900, 'laptop', false], [1920, 1080, 'wide', false],
];
const BLOCK = /googletagmanager|google-analytics|analytics\.google|clarity\.ms|facebook\.(net|com)|doubleclick|\/_vercel\/(insights|speed)|whop\.com\/(pixel|api)/i;

// ---- minimal local server mirroring vercel.json cleanUrls + redirects ----
async function serve() {
  const cfg = JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8'));
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain' };
  const srv = createServer(async (req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    const r = (cfg.redirects || []).find(x => x.source === p);
    if (r) { res.writeHead(r.permanent ? 308 : 307, { location: r.destination }); return res.end(); }
    // optional: answer read-only /api/ calls from a live site so data-driven layout is real
    const api = arg('--api', '');
    if (api && p.startsWith('/api/') && req.method === 'GET') {
      try {
        const up = await fetch(api + req.url);
        res.writeHead(up.status, { 'content-type': up.headers.get('content-type') || 'application/json' });
        return res.end(Buffer.from(await up.arrayBuffer()));
      } catch { res.writeHead(502); return res.end(); }
    }
    for (const cand of [p, p + '.html', path.join(p, 'index.html')]) {
      const f = path.join(ROOT, cand);
      if (!f.startsWith(ROOT)) break;
      try {
        if (!(await stat(f)).isFile()) continue;
        res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
        return res.end(await readFile(f));
      } catch { /* try next */ }
    }
    res.writeHead(404); res.end('not found');
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

const local = process.argv.includes('--local') ? await serve() : null;
const BASE = (local ? local.base : arg('--base', 'https://liftoffr.com')).replace(/\/$/, '');
const SHARE = arg('--share', ''); // Vercel protection share token for previews
await mkdir(path.join(OUT, 'shots'), { recursive: true });
let browser;
try { browser = await chromium.launch(); } catch { browser = await chromium.launch({ channel: 'chrome' }); }

const results = [];
const links = new Map(); // internal href -> pages that use it
for (const [w, h, label, touch] of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await ctx.route('**/*', route => {
    const q = route.request();
    if (BLOCK.test(q.url()) || q.method() !== 'GET') return route.abort();
    return route.continue();
  });
  await ctx.addInitScript(() => {
    window.__perf = { cls: 0, lcp: 0, lcpEl: '' };
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) { window.__perf.lcp = e.startTime; window.__perf.lcpEl = e.element ? e.element.tagName + '.' + String(e.element.className).slice(0, 30) : ''; } }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  if (SHARE) { const p0 = await ctx.newPage(); await p0.goto(`${BASE}/?_vercel_share=${SHARE}`); await p0.close(); }
  for (const route of PAGES) {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(BASE)) errors.push(`${r.status()} ${r.url().slice(BASE.length)}`); });
    let status = 0;
    try {
      const resp = await page.goto(BASE + route, { waitUntil: 'load', timeout: 30000 });
      status = resp ? resp.status() : 0;
      await page.waitForTimeout(1200);
    } catch (e) { errors.push('load: ' + e.message.slice(0, 120)); }
    const name = (route === '/' ? 'home' : route.slice(1).replace(/\//g, '-'));
    await page.screenshot({ path: path.join(OUT, 'shots', `${name}__${w}x${h}.jpg`), type: 'jpeg', quality: 60 });
    const m = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      const desc = el => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 28) + '"');
      const shown = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && !el.closest('details:not([open]) > :not(summary)'); };
      const clipped = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true; return false; };
      const all = [...document.querySelectorAll('body *')];
      const wide = all.filter(e => shown(e) && e.getBoundingClientRect().right > vw + 1 && !clipped(e) && getComputedStyle(e).position !== 'fixed').slice(0, 5).map(desc);
      const small = [], tiny = [];
      for (const el of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary')) {
        if (!shown(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.right < 0 || r.left > vw) continue;
        const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement && el.parentElement.innerText.trim().length > (el.innerText || '').trim().length + 12;
        if (inline) continue;
        if (r.height < 43.5 || r.width < 43.5) small.push(`${Math.round(r.width)}x${Math.round(r.height)} ${desc(el)}`);
        if (r.height < 23.5) tiny.push(desc(el));
      }
      let smallText = 0;
      for (const el of all) { if (!shown(el)) continue; if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 2)) continue; if (parseFloat(getComputedStyle(el).fontSize) < 12) smallText++; }
      const zoomInputs = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea,select')].filter(e => shown(e) && parseFloat(getComputedStyle(e).fontSize) < 16).length;
      // primary action = a visible link/button with a solid brand fill
      const solid = el => { const m = getComputedStyle(el).backgroundColor.match(/\d+(\.\d+)?/g); if (!m) return false; const [r, g, b, a = 1] = m.map(Number); return a > 0.8 && ((r > 190 && g < 110 && b < 120) || (g > 160 && r < 80)); };
      const ctas = [...document.querySelectorAll('a[href],button')].filter(e => shown(e) && solid(e) && e.getBoundingClientRect().height >= 30);
      const header = el => !!el.closest('.lo-site-header,nav');
      const body = ctas.filter(e => !header(e));
      const first = body[0];
      let covered = null;
      if (first) { const r = first.getBoundingClientRect(); if (r.bottom <= vh) { const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); covered = !(hit && (first === hit || first.contains(hit))); } }
      const imgs = [...document.images];
      return {
        title: document.title, overflowPx: document.documentElement.scrollWidth - vw, wide, smallCount: small.length, small: small.slice(0, 12), tiny: tiny.slice(0, 8), smallText, zoomInputs,
        ctaAboveFold: !!first && first.getBoundingClientRect().bottom <= vh, ctaCovered: covered,
        firstCta: first ? `${desc(first)} @${Math.round(first.getBoundingClientRect().bottom)}/${vh}` : null,
        headerCta: ctas.some(header), imgNoSize: imgs.filter(i => !i.getAttribute('width') || !i.getAttribute('height')).map(i => i.getAttribute('src')).slice(0, 6),
        viewportMeta: (document.querySelector('meta[name=viewport]') || {}).content || '', pageH: document.documentElement.scrollHeight,
        hasHeader: !!document.querySelector('.lo-site-header'), hasFooter: !!document.querySelector('footer'),
        cls: +window.__perf.cls.toFixed(3), lcp: Math.round(window.__perf.lcp), lcpEl: window.__perf.lcpEl,
        hrefs: [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')),
      };
    }).catch(e => ({ evalError: e.message }));
    for (const href of m.hrefs || []) {
      if (!href.startsWith('/') && !href.startsWith('#')) continue;
      const key = href.startsWith('#') ? route + href : href;
      if (!links.has(key)) links.set(key, new Set());
      links.get(key).add(route);
    }
    delete m.hrefs;
    results.push({ route, vw: w, vh: h, label, status, errors: [...new Set(errors)].slice(0, 6), ...m });
    await page.close();
  }
  await ctx.close();
  process.stderr.write(`done ${w}x${h}\n`);
}

// ---- internal link + anchor check ----
const broken = [];
const cache = new Map();
const api = await browser.newContext();
for (const [href, from] of links) {
  const [p, hash] = href.split('#');
  if (p.startsWith('/api/') || p.startsWith('/dashboard')) continue;
  const pathOnly = p.split('?')[0] || '/';
  if (!cache.has(pathOnly)) {
    try {
      const r = await api.request.get(BASE + pathOnly + (SHARE ? `?_vercel_share=${SHARE}` : ''), { maxRedirects: 5, timeout: 20000 });
      cache.set(pathOnly, { status: r.status(), body: r.status() < 400 ? await r.text() : '' });
    } catch (e) {
      // a redirect to another origin that refuses us is not a broken internal link
      cache.set(pathOnly, { status: 'error ' + e.message.slice(0, 60), body: '' });
    }
  }
  const c = cache.get(pathOnly);
  if (typeof c.status !== 'number' || c.status >= 400) broken.push({ href, why: c.status, from: [...from] });
  else if (hash && !new RegExp(`(id|name)=["']${hash.replace(/[^\w-]/g, '')}["']`).test(c.body)) broken.push({ href, why: 'missing anchor', from: [...from] });
}

// ---- contact sheets: one small grid per page ----
const sheet = await browser.newPage({ viewport: { width: 1500, height: 900 } });
for (const route of PAGES) {
  const name = (route === '/' ? 'home' : route.slice(1).replace(/\//g, '-'));
  let cells = '';
  for (const [w, h, label] of VIEWPORTS) {
    const b = (await readFile(path.join(OUT, 'shots', `${name}__${w}x${h}.jpg`))).toString('base64');
    cells += `<figure><img src="data:image/jpeg;base64,${b}" style="height:360px;width:${Math.round(360 * w / h)}px"><figcaption>${label} ${w}x${h}</figcaption></figure>`;
  }
  await sheet.setContent(`<body style="margin:0;background:#555;font:12px sans-serif;color:#fff;display:flex;flex-wrap:wrap;gap:8px;padding:8px"><b style="width:100%">${route}</b>${cells}<style>figure{margin:0}</style>`);
  await sheet.screenshot({ path: path.join(OUT, `sheet-${name}.jpg`), type: 'jpeg', quality: 70, fullPage: true });
}
await browser.close();
if (local) local.srv.close();

await writeFile(path.join(OUT, 'results.json'), JSON.stringify({ base: BASE, results, broken }, null, 1));
console.log('page         vw    ovf  small tiny  txt<12 zoomIn cta  covered  CLS    LCP  errors');
for (const r of results) console.log([r.route.padEnd(12), String(r.vw).padEnd(5), String(r.overflowPx).padEnd(4), String(r.smallCount).padEnd(5), String((r.tiny || []).length).padEnd(5), String(r.smallText).padEnd(6), String(r.zoomInputs).padEnd(6), (r.ctaAboveFold ? 'yes' : 'NO').padEnd(4), String(r.ctaCovered).padEnd(8), String(r.cls).padEnd(6), String(r.lcp).padEnd(4), r.errors.length].join(' '));
console.log('\nbroken links:', broken.length ? JSON.stringify(broken, null, 1) : 'none');
