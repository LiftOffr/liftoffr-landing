// Cycle Map funnel (2026-11-10): routing of map sign-ups in the follow-up cron and
// the /api/subscribe map branch. Fixtures only; no network.
import test from 'node:test'; import assert from 'node:assert/strict';
import cron from '../api/cron-welcome-followups.js';
import subscribe from '../api/subscribe.js';

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
function res() { return { status(n) { this.code = n; return this; }, json(b) { this.body = b; return this; }, setHeader() {}, send(b) { this.body = b; return this; } }; }

// v2From defaults to a far-future date, so the fixtures above the v2 tests keep
// exercising the original schedule whatever day the suite runs on.
async function runCron({ contacts, props, failLookup = new Set(), address = 'Example Business Mailbox', v2From = '2999-01-01T00:00:00Z', scoreBody = { score: 47.1, zone: 're-accumulation' } }) {
  const oldEnv = process.env, oldFetch = global.fetch, sends = [];
  process.env = { ...oldEnv, CRON_SECRET: 'fixture', RESEND_API_KEY: 'fixture', RESEND_AUDIENCE_ID: 'free', LIFTOFFR_MAILING_ADDRESS: address, MAP_SEQUENCE_V2_FROM: v2From };
  for (const k of Object.keys(process.env)) if (k.startsWith('RESEND_QUIZ_AUDIENCE') || k === 'RESEND_PLAN_AUDIENCE_ID' || k === 'DASHBOARD_PASSWORD') delete process.env[k];
  global.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    if (u.pathname === '/api/cycle-score') return { ok: true, json: async () => scoreBody };
    if (u.pathname.startsWith('/audiences/free/contacts')) return { ok: true, json: async () => ({ data: contacts, has_more: false }) };
    if (u.pathname.startsWith('/contacts/')) {
      const id = decodeURIComponent(u.pathname.split('/')[2]);
      if (failLookup.has(id)) return { ok: false, status: 500, json: async () => ({}) };
      const v = props[id], [lm, country] = String(v || '').split(':');
      return { ok: true, json: async () => ({ id, properties: v ? { lead_magnet: { value: lm, type: 'string' }, ...(country ? { country: { value: country, type: 'string' } } : {}) } : {} }) };
    }
    if (u.pathname === '/emails') { const b = JSON.parse(opts.body); sends.push({ to: b.to[0], subject: b.subject, html: b.html, key: opts.headers['Idempotency-Key'] }); return { ok: true, json: async () => ({ id: 'e' }) }; }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const r = res();
  try { await cron({ url: '/api/cron-welcome-followups', headers: { authorization: 'Bearer fixture', host: 'x' } }, r); }
  finally { process.env = oldEnv; global.fetch = oldFetch; }
  return { r, sends };
}

test('map contact gets map email 1 and no generic email; other contacts keep the generic sequence', async () => {
  const now = Date.now();
  const contacts = [
    { id: 'map1', email: 'map@example.test', created_at: iso(now - 1.5 * DAY), unsubscribed: false },
    { id: 'gen1', email: 'gen@example.test', created_at: iso(now - 1.5 * DAY), unsubscribed: false },
  ];
  const { r, sends } = await runCron({ contacts, props: { map1: 'map' } });
  assert.equal(r.code, 200);
  const toMap = sends.filter(s => s.to === 'map@example.test'), toGen = sends.filter(s => s.to === 'gen@example.test');
  assert.equal(toMap.length, 1); assert.match(toMap[0].subject, /cycle map/); assert.match(toMap[0].key, /^map-m1-map1$/);
  assert.match(toMap[0].html, /47\.1/); assert.match(toMap[0].html, /\/plan\?/); assert.match(toMap[0].html, /\$29/); assert.doesNotMatch(toMap[0].html, /price=inr|₹/);
  assert.equal(toGen.length, 1); assert.doesNotMatch(toGen[0].key, /^map-/);
  for (const s of sends) assert.doesNotMatch(s.html, /playbook/i, 'no $497 Playbook link in any nurture email');
});

test('map emails 2 and 3 fire on days 3 and 5; nothing on day 7', async () => {
  const now = Date.now();
  const contacts = [3.5, 5.5, 7.5].map((d, i) => ({ id: 'm' + i, email: `m${i}@example.test`, created_at: iso(now - d * DAY), unsubscribed: false }));
  const { sends } = await runCron({ contacts, props: { m0: 'map', m1: 'map', m2: 'map' } });
  assert.deepEqual(sends.map(s => s.key).sort(), ['map-m2-m0', 'map-m3-m1']);
  const m3 = sends.find(s => s.key === 'map-m3-m1'); assert.match(m3.html, /\$197/); assert.match(m3.html, /30-day refund/);
});

test('failed property lookup sends nothing to that contact', async () => {
  const contacts = [{ id: 'x', email: 'x@example.test', created_at: iso(Date.now() - 1.5 * DAY), unsubscribed: false }];
  const { r, sends } = await runCron({ contacts, props: {}, failLookup: new Set(['x']) });
  assert.equal(sends.length, 0); assert.equal(r.body.results.map_lookup_failed, 1);
});

test('map emails are held when the mailing address is missing', async () => {
  const contacts = [{ id: 'm', email: 'm@example.test', created_at: iso(Date.now() - 1.5 * DAY), unsubscribed: false }];
  const { sends } = await runCron({ contacts, props: { m: 'map' }, address: '' });
  assert.equal(sends.length, 0);
});

test('subscribe with magnet=map marks the contact and sends the map welcome', async () => {
  const oldEnv = process.env, oldFetch = global.fetch, calls = [];
  process.env = { ...oldEnv, RESEND_API_KEY: 'fixture', RESEND_AUDIENCE_ID: 'free', CRON_SECRET: 'fixture' };
  global.fetch = async (url, opts = {}) => {
    const u = new URL(url); calls.push({ path: u.pathname, method: opts.method || 'GET', body: opts.body });
    if (u.pathname === '/api/cycle-score') return { ok: true, json: async () => ({ score: 47.1, zone: 're-accumulation', trendDelta7d: 0 }) };
    if (u.pathname === '/audiences/free/contacts') return { ok: true, json: async () => ({ id: 'c1' }) };
    if (u.pathname.startsWith('/contacts/')) return { ok: true, json: async () => ({ id: 'c1' }) };
    if (u.pathname === '/emails') return { ok: true, json: async () => ({ id: 'e1' }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const r = res();
  try { await subscribe({ method: 'POST', url: '/api/subscribe', headers: { host: 'liftoffr.com', 'x-vercel-ip-country': 'in' }, body: { email: 'New@Example.test', magnet: 'map', v: 'b', utm_source: 'instagram', utm_medium: 'bio' } }, r); }
  finally { process.env = oldEnv; global.fetch = oldFetch; }
  assert.equal(r.code, 200);
  const patch = calls.find(c => c.path.startsWith('/contacts/'));
  assert.equal(patch.method, 'PATCH'); assert.deepEqual(JSON.parse(patch.body), { properties: { lead_magnet: 'map', country: 'IN', map_variant: 'b', signup_medium: 'bio' } });
  const email = JSON.parse(calls.find(c => c.path === '/emails').body);
  assert.equal(email.subject, 'Your Bitcoin Cycle Map'); assert.match(email.html, /bitcoin-cycle-map\.pdf/); assert.match(email.html, /47\.1/);
  assert.doesNotMatch(email.html, /playbook/i); assert.ok(email.tags.some(t => t.name === 'magnet' && t.value === 'map'));
});

test('map email 4 (day 8) teaches custody; affiliate links only when set, always disclosed', async () => {
  const now = Date.now();
  const contacts = [{ id: 'd8', email: 'd8@example.test', created_at: iso(now - 8.5 * DAY), unsubscribed: false }];
  let { sends } = await runCron({ contacts, props: { d8: 'map' } });
  assert.equal(sends.length, 1); assert.equal(sends[0].key, 'map-m4-d8');
  assert.match(sends[0].html, /recovery words/); assert.doesNotMatch(sends[0].html, /\(affiliate\)|ledger\.com|trezor\.io/);
  process.env.LEDGER_AFFILIATE_URL = 'https://shop.ledger.com/?r=abc'; process.env.TREZOR_AFFILIATE_URL = 'http://evil.example/trezor';
  try { ({ sends } = await runCron({ contacts, props: { d8: 'map' } })); }
  finally { delete process.env.LEDGER_AFFILIATE_URL; delete process.env.TREZOR_AFFILIATE_URL; }
  assert.match(sends[0].html, /shop\.ledger\.com\/\?r=abc/); assert.match(sends[0].html, /\(affiliate\)/);
  assert.doesNotMatch(sends[0].html, /evil\.example/, 'non-maker or non-https link is dropped');
});

test('India sign-ups get the INR Plan in map emails', async () => {
  const now = Date.now();
  const contacts = [1.5, 3.5, 5.5].map((d, i) => ({ id: 'in' + i, email: `in${i}@example.test`, created_at: iso(now - d * DAY), unsubscribed: false }));
  const { sends } = await runCron({ contacts, props: { in0: 'map:IN', in1: 'map:IN', in2: 'map:IN' } });
  const m1 = sends.find(s => s.key === 'map-m1-in0'), m2 = sends.find(s => s.key === 'map-m2-in1'), m3 = sends.find(s => s.key === 'map-m3-in2');
  for (const m of [m1, m2]) { assert.match(m.html, /₹799/); assert.match(m.html, /price=inr/); assert.doesNotMatch(m.html, /\$29/); assert.match(m.html, /menu_plan&price=inr/); }
  assert.match(m3.html, /an \$8 credit toward the Course/);
});

test('sequence v2: new sign-ups get the question, the story and the answers, and the Course on day 10', async () => {
  const now = Date.now();
  const days = [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5];
  const contacts = days.map((d, i) => ({ id: 'v' + i, email: `v${i}@example.test`, created_at: iso(now - d * DAY), unsubscribed: false }));
  const props = Object.fromEntries(contacts.map(c => [c.id, 'map']));
  const { sends } = await runCron({ contacts, props, v2From: '2000-01-01T00:00:00Z', scoreBody: { score: 28.5, zone: 'accumulation', components: { _btc_price: { value: 59333 } } } });
  assert.deepEqual(sends.map(s => s.key).sort(), ['map-m1-v0', 'map-m2-v2', 'map-m3-v9', 'map-m4-v7', 'map-mf-v5', 'map-mq-v1', 'map-ms-v3']);
  const by = (k) => sends.find(s => s.key.startsWith('map-' + k + '-'));
  assert.match(by('mq').html, /Hit reply/); assert.match(by('mq').html, /52% below it/);
  assert.doesNotMatch(by('mq').html, /display:block;background:#e63946/, 'the question email has no button');
  assert.match(by('ms').html, /\$30,000/); assert.match(by('ms').html, /between two college classes/);
  assert.match(by('mf').html, /Read it for 30 days/); assert.match(by('mf').html, /\$29/); assert.match(by('mf').html, /52% below its top/);
  assert.match(by('m3').html, /\$197/); assert.match(by('m1').html, /with price 52% below it/);
  for (const s of sends) { assert.doesNotMatch(s.html, /of 5\b|not financial advice|playbook/i); assert.doesNotMatch(s.html, /undefined|\[object Object\]|NaN/); }
});

test('sequence v2: India sign-ups see rupees in the new emails', async () => {
  const now = Date.now();
  const contacts = [2.5, 4.5, 6.5].map((d, i) => ({ id: 'iv' + i, email: `iv${i}@example.test`, created_at: iso(now - d * DAY), unsubscribed: false }));
  const { sends } = await runCron({ contacts, props: { iv0: 'map:IN', iv1: 'map:IN', iv2: 'map:IN' }, v2From: '2000-01-01T00:00:00Z' });
  assert.deepEqual(sends.map(s => s.key).sort(), ['map-mf-iv2', 'map-mq-iv0', 'map-ms-iv1']);
  for (const m of sends) { assert.match(m.html, /₹799/); assert.match(m.html, /price=inr/); assert.doesNotMatch(m.html, /\$29/); assert.doesNotMatch(m.html, /undefined|NaN/); }
});

test('sign-ups from before the v2 start date finish the original schedule', async () => {
  const now = Date.now();
  const contacts = [2.5, 5.5, 10.5].map((d, i) => ({ id: 'o' + i, email: `o${i}@example.test`, created_at: iso(now - d * DAY), unsubscribed: false }));
  const { sends } = await runCron({ contacts, props: { o0: 'map', o1: 'map', o2: 'map' } });
  assert.deepEqual(sends.map(s => s.key), ['map-m3-o1']);
});

test('funnel ping: 204, forwards an anonymous country-only count, ignores bots', async () => {
  const oldEnv = process.env, oldFetch = global.fetch, calls = [];
  process.env = { ...oldEnv, GA4_MEASUREMENT_ID: 'G-TEST', GA4_API_SECRET: 'x' };
  global.fetch = async (url, opts = {}) => { calls.push({ url, body: JSON.parse(opts.body) }); return { ok: true, status: 204 }; };
  const run = async (ua, body) => { const r = res(); r.end = function () { return this; }; await subscribe({ method: 'POST', url: '/api/subscribe', headers: { 'user-agent': ua, 'x-vercel-ip-country': 'US' }, body }, r); return r; };
  try {
    const r = await run('Mozilla/5.0 (iPhone) Instagram 300', JSON.stringify({ ping: 'map_view', v: 'a', m: 'bio', p: '/map' }));
    assert.equal(r.code, 204); assert.equal(calls.length, 1);
    const b = calls[0].body; assert.equal(b.events[0].name, 'fp_map_view_a'); assert.deepEqual(b.user_location, { country_id: 'US' });
    assert.equal(b.events[0].params.medium, 'bio'); assert.ok(!('user_id' in b)); assert.doesNotMatch(JSON.stringify(b), /@/);
    await run('facebookexternalhit/1.1', { ping: 'map_view', v: 'a' });
    await run('Mozilla/5.0', { ping: 'evil_step', v: 'a' });
    assert.equal(calls.length, 1, 'bot and unknown step are not forwarded');
  } finally { process.env = oldEnv; global.fetch = oldFetch; }
});

// ── Plan follow-up (drafted 2026-12-01, OFF by default) ──────────────────────────
const FP_DAYS = [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5];
const fpContacts = (pre = 'f') => FP_DAYS.map((d, i) => ({ id: pre + i, email: `${pre}${i}@example.test`, created_at: iso(Date.now() - d * DAY), unsubscribed: false }));
const fpProps = (cs, v = 'map') => Object.fromEntries(cs.map(c => [c.id, v]));
async function withFlags(flags, fn) { const keep = {}; for (const k of Object.keys(flags)) { keep[k] = process.env[k]; if (flags[k] === undefined) delete process.env[k]; else process.env[k] = flags[k]; } try { return await fn(); } finally { for (const k of Object.keys(keep)) { if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; } } }
const FP_SUBJ = { fp1: 'the Plan, in one sitting', fp2: 'the free version, four lines', fp3: 'last note on the Plan' };
const V2_KEYS = ['map-m1-f0', 'map-m2-f2', 'map-m3-f9', 'map-m4-f7', 'map-mf-f5', 'map-mq-f1', 'map-ms-f3'];

test('plan follow-up is OFF by default: v2 is unchanged with no flag, only one flag, or the wrong value', async () => {
  const cs = fpContacts();
  for (const flags of [{ MAP_PLAN_FOLLOWUP: undefined, MAP_PLAN_FOLLOWUP_FROM: undefined }, { MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: undefined }, { MAP_PLAN_FOLLOWUP: undefined, MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, { MAP_PLAN_FOLLOWUP: 'true', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, { MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: 'not a date' }, { MAP_PLAN_FOLLOWUP: ' on ', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, { MAP_PLAN_FOLLOWUP: 'ON', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, { MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2026-11-31T00:00:00Z' }, { MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01' }, { MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '1999-01-01T00:00:00Z' }]) {
    const { sends } = await withFlags(flags, () => runCron({ contacts: cs, props: fpProps(cs), v2From: '2000-01-01T00:00:00Z' }));
    assert.deepEqual(sends.map(s => s.key).sort(), V2_KEYS, JSON.stringify(flags));
  }
});

test('plan follow-up ON: three emails replace v2 days 2 to 6; m1, m4 and m3 stay; no more than seven emails in the sequence', async () => {
  const cs = fpContacts();
  const { sends } = await withFlags({ MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, () => runCron({ contacts: cs, props: fpProps(cs), v2From: '2000-01-01T00:00:00Z', scoreBody: { score: 28.5, zone: 'accumulation', components: { _btc_price: { value: 59333 } } } }));
  assert.deepEqual(sends.map(s => s.key).sort(), ['map-fp2-f4', 'map-fp3-f6', 'map-m1-f0', 'map-m2-f2', 'map-m3-f9', 'map-m4-f7']);
  const by = (k) => FP_SUBJ[k] ? sends.find(s => s.subject === FP_SUBJ[k]) : sends.find(s => s.key.startsWith('map-' + k + '-'));
  assert.equal(by('fp1').key, 'map-m2-f2', 'fp1 shares the day-3 key with v2 m2');
  assert.match(by('fp1').html, /invented 1,000-unit budget/); assert.match(by('fp1').html, /utm_content=fp1_cta/); assert.match(by('fp1').html, /utm_content=fp1_see/);
  assert.match(by('fp2').html, /four lines/); assert.match(by('fp2').html, /Hit reply/); assert.doesNotMatch(by('fp2').html, /display:block;background:#e63946/, 'fp2 has no button');
  assert.match(by('fp3').html, /within 30 days/); assert.match(by('fp3').html, /utm_content=fp3_cta/); assert.match(by('fp3').html, /\$29/);
  for (const k of ['fp1', 'fp2', 'fp3']) assert.match(by(k).html, /liftoffr\.com\/plan\?utm_source=resend&utm_medium=email&utm_campaign=map&utm_content=fp\d_/);
});

test('plan follow-up ON: only sign-ups on or after the FROM date switch; earlier ones finish v2; v1 sign-ups are untouched', async () => {
  const cs = [{ id: 'a', email: 'a@example.test', created_at: iso(Date.now() - 3.5 * DAY), unsubscribed: false }, { id: 'b', email: 'b@example.test', created_at: iso(Date.now() - 3.5 * DAY), unsubscribed: false }];
  const sec = (ms) => iso(ms).replace(/\.\d{3}Z$/, 'Z'); const from = sec(Date.now() - 3 * DAY); // both are older than this: they stay on v2
  let { sends } = await withFlags({ MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: from }, () => runCron({ contacts: cs, props: fpProps(cs), v2From: '2000-01-01T00:00:00Z' }));
  assert.deepEqual(sends.map(s => s.key).sort(), ['map-m2-a', 'map-m2-b']); assert.ok(sends.every(s => s.subject !== FP_SUBJ.fp1), 'earlier sign-ups keep v2 m2');
  ({ sends } = await withFlags({ MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: sec(Date.now() - 4 * DAY) }, () => runCron({ contacts: cs, props: fpProps(cs), v2From: '2000-01-01T00:00:00Z' })));
  assert.deepEqual(sends.map(s => s.key).sort(), ['map-m2-a', 'map-m2-b']); assert.ok(sends.every(s => s.subject === FP_SUBJ.fp1), 'follow-up copy, not v2 m2');
  ({ sends } = await withFlags({ MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, () => runCron({ contacts: cs, props: fpProps(cs) }))); // default v2 start is far in the future: v1 schedule
  assert.deepEqual(sends.map(s => s.key).sort(), ['map-m2-a', 'map-m2-b']);
});

test('plan follow-up ON: India sign-ups see rupees and force the INR link; no dollar prices leak', async () => {
  const cs = [3.5, 5.5, 7.5].map((d, i) => ({ id: 'n' + i, email: `n${i}@example.test`, created_at: iso(Date.now() - d * DAY), unsubscribed: false }));
  const { sends } = await withFlags({ MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, () => runCron({ contacts: cs, props: fpProps(cs, 'map:IN'), v2From: '2000-01-01T00:00:00Z' }));
  assert.deepEqual(sends.map(s => s.key).sort(), ['map-fp2-n1', 'map-fp3-n2', 'map-m2-n0']);
  for (const m of sends) { assert.match(m.html, /₹799/); assert.match(m.html, /price=inr/); assert.doesNotMatch(m.html, /\$29/); assert.doesNotMatch(m.html, /undefined|NaN|\[object/); }
  assert.match(sends.find(s => s.key === 'map-fp3-n2').html, /an \$8 credit toward the Course/);
});

test('plan follow-up copy rules: first person, no hype, no income claims, no visible disclaimer, plain text matches', async () => {
  const cs = fpContacts('r');
  const { sends } = await withFlags({ MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, () => runCron({ contacts: cs, props: fpProps(cs), v2From: '2000-01-01T00:00:00Z' }));
  const fp = sends.filter(s => Object.values(FP_SUBJ).includes(s.subject)); assert.equal(fp.length, 3);
  const mod = await import('../api/cron-welcome-followups.js');
  for (const step of mod.MAP_STEPS_FOLLOWUP.filter(s => s.key.startsWith('fp'))) {
    const t = step.text({ score: 28, zone: 'accumulation' }, mod.mapEdition()), h = step.html({ score: 28, zone: 'accumulation' }, mod.mapEdition());
    for (const x of [t, h, step.subj]) {
      assert.doesNotMatch(x, /moreover|furthermore|delve|game-changer|to the moon|guarantee|profit|returns?\b|you will (make|earn)|get rich|financial advice|not advice|past performance|18\+|limited time|only \d+ (left|spots)/i);
    }
    assert.doesNotMatch(t, /!/, 'no exclamation marks'); assert.doesNotMatch(step.subj, /!/);
    assert.match(t, /— Torin$/); assert.match(h, /— Torin/); assert.match(t, /liftoffr\.com\/plan\?/);
    assert.ok(t.split(/\s+/).length < 190, step.key + ' stays short');
    assert.doesNotMatch(h, /<a [^>]*href="[^"]*(whop\.com|playbook|\/dashboard)/i, 'links go to our own pages only');
  }
});

test('plan follow-up gate is strict, and a cutoff before the v2 start keeps it off', async () => {
  const mod = await import('../api/cron-welcome-followups.js');
  const ok = { MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2026-12-08T00:00:00Z' }, after = Date.parse('2026-12-09T00:00:00Z'), before = Date.parse('2026-12-07T00:00:00Z');
  assert.equal(mod.mapFollowupOn(ok, after), true); assert.equal(mod.mapFollowupOn(ok, before), false);
  for (const bad of [{ MAP_PLAN_FOLLOWUP: ' on ' }, { MAP_PLAN_FOLLOWUP: 'ON' }, { MAP_PLAN_FOLLOWUP: 'true' }, { MAP_PLAN_FOLLOWUP_FROM: '2026-11-31T00:00:00Z' }, { MAP_PLAN_FOLLOWUP_FROM: '2026-12-08' }, { MAP_PLAN_FOLLOWUP_FROM: '2026-12-08T00:00:00+00:00' }, { MAP_PLAN_FOLLOWUP_FROM: '2026-11-29T00:00:00Z' }]) assert.equal(mod.mapFollowupOn({ ...ok, ...bad }, after), false, JSON.stringify(bad));
  assert.equal(mod.mapFollowupOn({ ...ok, MAP_SEQUENCE_V2_FROM: '2027-01-01T00:00:00Z' }, after), false, 'cutoff before the v2 start is off');
  assert.equal(mod.mapStepsFor('2026-12-09T01:00:00Z', ok), mod.MAP_STEPS_FOLLOWUP);
  assert.notEqual(mod.mapStepsFor('2026-12-07T01:00:00Z', ok), mod.MAP_STEPS_FOLLOWUP);
  assert.equal(mod.mapStepsFor('2026-12-09T01:00:00Z', {}) === mod.MAP_STEPS_FOLLOWUP, false);
  assert.equal(mod.mapStepsFor('garbage', ok) === mod.MAP_STEPS_FOLLOWUP, false, 'malformed created_at never switches');
});

test('plan follow-up: the day-3 email shares its idempotency key with v2 m2, so a switch between runs cannot send both', async () => {
  const cs = [{ id: 'k', email: 'k@example.test', created_at: iso(Date.now() - 3.5 * DAY), unsubscribed: false }];
  const on = await withFlags({ MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2000-01-01T00:00:00Z' }, () => runCron({ contacts: cs, props: fpProps(cs), v2From: '2000-01-01T00:00:00Z' }));
  const off = await runCron({ contacts: cs, props: fpProps(cs), v2From: '2000-01-01T00:00:00Z' });
  assert.equal(on.sends.length, 1); assert.equal(off.sends.length, 1);
  assert.equal(on.sends[0].key, off.sends[0].key); assert.equal(on.sends[0].key, 'map-m2-k');
  assert.notEqual(on.sends[0].subject, off.sends[0].subject);
});
