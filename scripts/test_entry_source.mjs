// Arrival source tags (js/entry.js + api/_funnel.js) and the mixed-case redirects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { entryTag, ENTRY_TAGS, funnelEventName, pageFrom, mediumFrom, arrivalAllowed } from '../api/_funnel.js';
import subscribe from '../api/subscribe.js';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const cfg = JSON.parse(read('vercel.json'));
const fromUrl = (u) => { const q = new URL(u, 'https://x.test').searchParams; return entryTag({ source: q.get('utm_source'), medium: q.get('utm_medium'), content: q.get('utm_content') }); };

test('each reel path gets its own tag', () => {
  const dest = Object.fromEntries(cfg.redirects.map(r => [r.source, r.destination]));
  const want = { '/bio': 'igbio', '/lo': 'lobio', '/ig': 'igbio', '/tiktok': 'ttbio', '/tt': 'ttbio', '/yt': 'ytbio', '/x': 'xbio', '/clip': 'clip', '/start': 'shortlink', '/r/:id': 'igreel', '/p/:id': 'igreel', '/discord-plan': 'discord' };
  for (const [path, tag] of Object.entries(want)) assert.equal(fromUrl(dest[path]), tag, path);
  assert.equal(fromUrl('/map?utm_medium=dm'), 'dmuntagged');
  assert.equal(fromUrl('/map?utm_source=instagram&utm_medium=dm&utm_content=dm_map'), 'igdm');
  assert.equal(fromUrl('/map?utm_source=tiktok&utm_medium=dm'), 'ttdm');
  assert.equal(fromUrl('/plan?utm_source=youtube&utm_medium=channel'), 'ytchannel');
  assert.equal(fromUrl('/map?utm_source=meta&utm_medium=paid&utm_campaign=map_test_100'), 'metapaid');
  assert.equal(fromUrl('/map'), 'direct');
  assert.equal(entryTag({ referrer: 'l.instagram.com' }), 'refinstagram');
  assert.equal(entryTag({ referrer: 'www.google.co.in' }), 'refsearch');
  assert.equal(entryTag({ referrer: 'netflix.com' }), 'refother', 'not matched as x.com');
  assert.equal(entryTag({ source: 'instagram', medium: 'referral', referrer: 'l.instagram.com' }), 'igother', 'a referral medium keeps its source');
  assert.equal(entryTag({ source: { toString: 1 }, medium: 3, referrer: [] }), 'direct', 'non-string input cannot throw');
  assert.equal(entryTag({ referrer: 'notgoogle.com' }), 'refother');
  assert.equal(entryTag({ source: 'liftoffr', medium: 'map_page' }), 'site');
});

test('tags survive the report parser and cannot be invented', () => {
  for (const t of ENTRY_TAGS) { assert.match(t, /^[a-z]{4,}$/); assert.equal(funnelEventName('entry', t), 'fp_entry_' + t); }
  assert.equal(funnelEventName('entry', 'evil'), null);
  assert.equal(funnelEventName('entry', 'a'), null);
  assert.equal(funnelEventName('map_view', 'igbio'), 'fp_map_view_x');
  assert.equal(pageFrom('/links/'), '/links'); assert.equal(pageFrom('/receipts.html'), '/receipts'); assert.equal(pageFrom('/'), '/'); assert.equal(pageFrom('/index.html'), '/');
  assert.equal(pageFrom('a@b.test'), 'other'); assert.equal(pageFrom({ toString: 1 }), ''); assert.equal(mediumFrom({ toString: 1 }), 'none');
  for (const s of ['instagram', 'tiktok', 'youtube', 'x', 'meta', 'junk', '', null])
    for (const m of ['bio', 'dm', 'reel', 'paid', 'channel', 'email', 'referral', 'junk', '', null])
      assert.ok(ENTRY_TAGS.has(entryTag({ source: s, medium: m, referrer: 'a.b' })), `${s}/${m}`);
});

test('entry ping forwards only the tag, page and country; bots are ignored', async () => {
  const oldEnv = process.env, oldFetch = global.fetch, calls = [];
  process.env = { ...oldEnv, GA4_MEASUREMENT_ID: 'G-TEST', GA4_API_SECRET: 'x' };
  global.fetch = async (u, o) => { calls.push(JSON.parse(o.body)); return { ok: true, status: 204 }; };
  const run = async (ua, origin = 'https://liftoffr.com') => { const r = { status(n) { this.code = n; return this; }, end() { return this; }, setHeader() {} };
    await subscribe({ method: 'POST', url: '/api/subscribe', headers: { 'user-agent': ua, 'x-vercel-ip-country': 'US', 'x-real-ip': '203.0.113.7', ...(origin ? { origin } : {}) }, body: { ping: 'entry', s: 'instagram', m: 'bio', c: 'bio_link', r: 'secret.example', p: '/map' } }, r); return r; };
  try {
    assert.equal((await run('Mozilla/5.0 (iPhone) Instagram 300')).code, 204);
    assert.equal(calls.length, 1); assert.equal(calls[0].events[0].name, 'fp_entry_igbio');
    assert.doesNotMatch(JSON.stringify(calls[0]), /secret|bio_link|instagram/);
    await run('facebookexternalhit/1.1'); assert.equal(calls.length, 1);
    assert.equal((await run('Mozilla/5.0', 'https://evil.example')).code, 204, 'foreign origin: still 204');
    await run('Mozilla/5.0', null); assert.equal(calls.length, 1, 'arrival pings from other sites or with no origin are dropped');
    assert.equal((await run('Mozilla/5.0', 'https://www.liftoffr.com')).code, 204); assert.equal(calls.length, 2, 'www counts');
    for (const ping of ['signup', 'map_signup']) { const r = { status() { return this; }, end() { return this; }, setHeader() {} };
      await subscribe({ method: 'POST', url: '/api/subscribe', headers: { 'user-agent': 'Mozilla/5.0' }, body: { ping, v: 'igbio' } }, r); }
    assert.equal(calls.length, 2, 'a page ping cannot claim a sign-up');
  } finally { process.env = oldEnv; global.fetch = oldFetch; }
});

test('entry.js counts outside arrivals once and nothing else', () => {
  const run = ({ url, ref = '', type = 'navigate', qa = null }) => {
    const sent = [], u = new URL(url);
    const ctx = { URL, location: u, document: { referrer: ref }, sessionStorage: { getItem: () => qa },
      performance: { getEntriesByType: () => [{ type }] }, fetch: async (_, o) => { assert.equal(o.credentials, 'omit'); assert.equal(o.referrerPolicy, 'origin', "'no-referrer' would send Origin: null"); sent.push(JSON.parse(o.body)); } };
    ctx.window = ctx; vm.createContext(ctx); vm.runInContext(read('js/entry.js'), ctx); vm.runInContext(read('js/entry.js'), ctx); return sent;
  };
  const url = 'https://liftoffr.com/links?utm_source=tiktok&utm_medium=bio';
  assert.deepEqual([...run({ url, ref: 'https://www.tiktok.com/x' })], [{ ping: 'entry', s: 'tiktok', m: 'bio', c: '', r: 'tiktok.com', p: '/links' }]);
  assert.equal(run({ url, ref: 'https://www.liftoffr.com/' }).length, 0);
  assert.equal(run({ url, type: 'reload' }).length, 0);
  assert.equal(run({ url, type: 'back_forward' }).length, 0);
  assert.equal(run({ url, qa: '1' }).length, 0);
  assert.equal(run({ url: url + '&qa=1' }).length, 0, 'qa in the URL when storage is blocked');
  assert.doesNotMatch(read('js/entry.js'), /localStorage|cookie\s*=|setItem/);
});

test('map sign-ups are unchanged: one fp_map_signup count, no source event', async () => {
  const oldEnv = process.env, oldFetch = global.fetch, names = [];
  process.env = { ...oldEnv, GA4_MEASUREMENT_ID: 'G-TEST', GA4_API_SECRET: 'x', RESEND_API_KEY: 'k', RESEND_AUDIENCE_ID: 'aud', CRON_SECRET: 's' };
  global.fetch = async (u, o = {}) => { if (String(u).includes('google-analytics')) names.push(...JSON.parse(o.body).events.map(e => e.name)); return { ok: true, status: 200, json: async () => ({ id: 'c1' }), text: async () => '' }; };
  const r = { status(n) { this.code = n; return this; }, json() { return this; }, end() { return this; }, setHeader() {} };
  try {
    await subscribe({ method: 'POST', url: '/api/subscribe', headers: { host: 'x.test', 'user-agent': 'Mozilla/5.0' }, body: { email: 'a@example.test', magnet: 'map', v: 'a', utm_source: 'instagram', utm_medium: 'bio' } }, r);
    assert.deepEqual(names, ['fp_map_signup_a']);
  } finally { process.env = oldEnv; global.fetch = oldFetch; }
});

test('arrival flood limit: per connection, in memory, resets after the window', () => {
  const h = (ip) => ({ 'x-forwarded-for': ip + ', 10.0.0.1' }), t0 = 1e12;
  let ok = 0; for (let i = 0; i < 80; i++) ok += arrivalAllowed(h('198.51.100.1'), t0 + i);
  assert.equal(ok, 60);
  assert.ok(arrivalAllowed(h('198.51.100.2'), t0 + 30), 'another connection is not affected');
  assert.ok(arrivalAllowed(h('198.51.100.1'), t0 + 11 * 60 * 1000), 'window resets');
  assert.equal(arrivalAllowed({}, t0), false, 'no address, no count');
  assert.doesNotMatch(readFileSync(new URL('../api/_funnel.js', import.meta.url), 'utf8').split('export async function sendFunnelEvent')[1], /ip|forwarded/i, 'the address never reaches GA4');
});

test('every reel landing page loads entry.js once', () => {
  for (const p of ['index.html', 'links/index.html', 'checklist/index.html', 'receipts.html', 'cycle/index.html', 'free/index.html', 'system/index.html', 'score/index.html', 'ledger/index.html', 'map/index.html', 'plan/index.html'])
    assert.equal(read(p).split('/js/entry.js').length, 2, p);
  for (const p of ['map/thanks/index.html', 'dashboard/index.html']) assert.ok(!read(p).includes('/js/entry.js'), p);
});

test('mixed-case short links reach the lower-case target without a chain or a loop', () => {
  const by = Object.fromEntries(cfg.redirects.map(r => [r.source, r]));
  for (const s of Object.keys(by).filter(s => /^\/[A-Z][A-Za-z]*$/.test(s))) {
    const low = s.toLowerCase();
    assert.equal(by[s].destination, by[low] ? by[low].destination : low, s); assert.equal(by[s].permanent, false);
    assert.ok(!by[by[s].destination], s + ' must not chain');
  }
  for (const s of ['/Map', '/Plan', '/Bio', '/TikTok']) assert.ok(by[s], s);
  assert.ok(cfg.headers.some(h => h.source === '/.well-known/apple-developer-merchantid-domain-association'));
});
