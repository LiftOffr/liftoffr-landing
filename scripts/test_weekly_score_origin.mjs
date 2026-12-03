// Regression for the missed Sunday Scores (15, 22, 29 Nov 2026): Vercel calls the
// cron on the protected deployment URL, so any read built from the Host header got
// a login page. The Score task must read liftoffr.com, page the whole free list,
// send one email per address with an idempotency key, and never touch Coinbase.
import test from 'node:test';
import assert from 'node:assert/strict';

for (const k of Object.keys(process.env)) if (/COINBASE|DISCORD|WHOP|ANTHROPIC|DCA|PLAID|OWNER/.test(k)) delete process.env[k];
Object.assign(process.env, { RESEND_API_KEY: 'fixture', RESEND_AUDIENCE_ID: 'free', RESEND_PLAN_AUDIENCE_ID: 'plan', CRON_SECRET: 'fx', LIFTOFFR_MAILING_ADDRESS: 'TEST' });

const SUNDAY = Date.parse('2026-12-06T15:20:00Z');
const RD = Date;
globalThis.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(SUNDAY); } static now() { return SUNDAY; } };

const calls = [], sends = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), m = (o.method || 'GET').toUpperCase();
  calls.push(`${m} ${u}`);
  if (u.includes('.vercel.app')) return new Response('<!DOCTYPE html><title>Login</title>', { status: 401 });
  if (u.startsWith('https://liftoffr.com/api/cycle-score?history')) return json({ history: [] });
  if (u.startsWith('https://liftoffr.com/api/cycle-score')) return json({ score: 41.2, zone: 're-accumulation', trend: 'falling', trendDelta7d: -1.1, commentary: 'Fixture read for the week, deterministic and long enough to pass.', components: {} });
  if (u.startsWith('https://liftoffr.com/api/btc-price')) return json({ usd: 1, change24h: 0, ma200w: 1, ma200wDelta: 0, cbbi: 50 });
  if (u.startsWith('https://api.resend.com/audiences/free/contacts')) {
    return u.includes('after=c2')
      ? json({ data: [{ id: 'c3', email: 'A@x.test' }, { id: 'c4', email: 'gone@x.test', unsubscribed: true }, { id: 'c5', email: 'b@x.test' }], has_more: false })
      : json({ data: [{ id: 'c1', email: 'a@x.test' }, { id: 'c2', email: 'buyer@x.test' }], has_more: true });
  }
  if (u.startsWith('https://api.resend.com/audiences/plan/contacts')) return json({ data: [{ id: 'p1', email: 'Buyer@x.test' }], has_more: false });
  if (m === 'POST' && u === 'https://api.resend.com/emails') {
    sends.push({ body: JSON.parse(o.body), key: o.headers['Idempotency-Key'] });
    return json({ id: 'dry' });
  }
  throw new Error(`unexpected fetch ${m} ${u}`);
};
globalThis.setTimeout = ((st) => (fn, ms, ...a) => st(fn, 0, ...a))(globalThis.setTimeout);

const { default: handler, freeListRecipients, PUBLIC_ORIGIN } = await import('../api/cron-weekly-score.js');

async function run(tasks) {
  let out;
  const res = { status(c) { this.c = c; return this; }, json(j) { out = { code: this.c, body: j }; return this; } };
  await handler({ url: `/api/cron-weekly-score?tasks=${tasks}`, query: { tasks }, headers: { authorization: 'Bearer fx', host: 'liftoffr-landing-81uvndppb-liftoffrs-projects.vercel.app' } }, res);
  return out;
}

test('origin is the apex', () => assert.equal(PUBLIC_ORIGIN, 'https://liftoffr.com'));

test('free list: one per address, unsubscribed dropped', () => {
  const r = freeListRecipients([{ email: 'a@x.test' }, { email: ' A@X.test ' }, { email: 'u@x.test', unsubscribed: true }, { email: '' }, { email: 'b@x.test' }]);
  assert.deepEqual(r.map((c) => c.email), ['a@x.test', 'b@x.test']);
});

test('Sunday Score sends on the protected host, once per address, buyers get their variant', async () => {
  calls.length = 0; sends.length = 0;
  const out = await run('score,zonecheck,briefing');
  assert.equal(out.code, 200);
  assert.ok(!out.body.tasks.score.error, JSON.stringify(out.body.tasks.score));
  assert.equal(out.body.tasks.score.results.sent, 3);
  assert.equal(out.body.tasks.score.results.buyers, 1);
  assert.deepEqual(sends.map((s) => s.body.to[0]).sort(), ['a@x.test', 'b@x.test', 'buyer@x.test']);
  assert.equal(new Set(sends.map((s) => s.key)).size, 3);
  for (const s of sends) {
    assert.match(s.key, /^score-2026-12-06-[0-9a-f]{24}$/);
    assert.deepEqual(s.body.tags, [{ name: 'campaign', value: 'weekly_score' }]);
    assert.match(s.body.subject, /^The LiftOffr Score this week: 41\.2 \(re-accumulation\)$/);
  }
  assert.match(sends.find((s) => s.body.to[0] === 'buyer@x.test').body.html, /cta_buyer/);
  assert.ok(!calls.some((c) => c.includes('.vercel.app')), calls.join('\n'));
  assert.ok(!calls.some((c) => /coinbase/i.test(c)));
  assert.ok(!out.body.tasks.briefing?.error, JSON.stringify(out.body.tasks.briefing));
  assert.ok(!out.body.tasks.zoneChange?.error, JSON.stringify(out.body.tasks.zoneChange));
});

test('a broken Score response sends nothing', async () => {
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, o) => String(url).startsWith('https://liftoffr.com/api/cycle-score') ? json({ error: 'x' }) : prev(url, o);
  sends.length = 0;
  const out = await run('score');
  globalThis.fetch = prev;
  assert.match(out.body.tasks.score.error, /no usable score/);
  assert.equal(sends.length, 0);
});

const crossing = { history: Array.from({ length: 14 }, (_, i) => ({
  date: new RD(SUNDAY - i * 864e5).toISOString().slice(0, 10),
  zone: i < 7 ? 'accumulation' : 're-accumulation', score: i < 7 ? 27 : 31 })) };

async function withCrossing(scoreOk) {
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    const u = String(url);
    if (u.startsWith('https://liftoffr.com/api/cycle-score?history')) return json(crossing);
    if (!scoreOk && u.startsWith('https://liftoffr.com/api/cycle-score')) return json({ error: 'down' }, 503);
    return prev(url, o);
  };
  sends.length = 0;
  try { return await run('score,zonecheck'); } finally { globalThis.fetch = prev; }
}

test('Sunday zone crossing rides on the Score email: one email per person', async () => {
  const out = await withCrossing(true);
  assert.equal(out.body.tasks.zoneChange.changed, true);
  assert.deepEqual(out.body.tasks.zoneChange.results, { deferred: true, carriedBy: 'weekly_score' });
  assert.equal(sends.length, 3);
  assert.ok(sends.every((s) => s.key.startsWith('score-')));
  
});

test('Sunday zone crossing is never auto-sent as a second email, even if the Score fails', async () => {
  const out = await withCrossing(false);
  assert.ok(out.body.tasks.score.error);
  assert.deepEqual(out.body.tasks.zoneChange.results, { deferred: true, carriedBy: 'weekly_score' });
  assert.equal(sends.length, 0);
});
