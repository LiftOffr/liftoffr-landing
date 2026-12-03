// Regression for the 10 Nov - 3 Dec 2026 nurture outage: Resend returns created_at as
// "2026-12-03 05:03:12.015428+00", which the cron parsed to NaN, so every follow-up was
// skipped. Fixtures here use that exact format. No network.
import test from 'node:test'; import assert from 'node:assert/strict';
import cron, { ageDays, mapStepsFor } from '../api/cron-welcome-followups.js';
import { parseResendTime, quizEligible } from '../api/_email-routing.js';

const DAY = 86400000;
// Exactly what the Resend API returns (microseconds, "+00" offset, space separator).
const resendFmt = (ms) => new Date(ms).toISOString().replace('T', ' ').replace('Z', '') + '417+00';

test('parseResendTime reads every format Resend has returned', () => {
  const want = Date.UTC(2026, 11, 3, 5, 3, 12, 15);
  for (const s of ['2026-12-03 05:03:12.015428+00', '2026-12-03 05:03:12.01543+00', '2026-12-03 05:03:12.0154+00',
    '2026-12-03 05:03:12.015+00:00', '2026-12-03T05:03:12.015Z', '2026-12-03 05:03:12.015+0000', '2026-12-03 05:03:12.015'])
    assert.equal(parseResendTime(s), want, s);
  assert.equal(parseResendTime('2026-12-03 00:03:12.015-05'), want);
  assert.equal(parseResendTime('2026-12-03 19:03:12.015+14:00'), want);
  assert.equal(parseResendTime('2026-12-03 05:03:12+00'), Date.UTC(2026, 11, 3, 5, 3, 12));
  for (const bad of ['', null, undefined, 'yesterday', '2026-12-03', '2026-13-45 99:99:99+00', '2026-02-30 05:03:12.015428+00', '2026-12-03 24:00:00+00', '2026-12-03 05:60:00+00', '2026-12-03 05:03:12+25', '2026-12-03 05:03:12+14:59', '2026-12-03 05:03:12-14:30']) assert.ok(Number.isNaN(parseResendTime(bad)), String(bad));
});

test('ageDays and mapStepsFor work on the Resend format (they returned NaN / v1 before)', () => {
  const now = Date.UTC(2026, 11, 3, 17, 0, 0);
  assert.ok(Math.abs(ageDays(resendFmt(now - 3.5 * DAY), now) - 3.5) < 1e-6);
  const env = { MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2026-12-02T06:00:00Z' };
  assert.equal(mapStepsFor('2026-12-02 07:00:00.123456+00', env).find((s) => s.key === 'fp1')?.key, 'fp1');
  assert.ok(mapStepsFor('2026-12-01 07:00:00.123456+00', env).some((s) => s.key === 'mq'), 'v2 for 1 Dec sign-up');
  assert.ok(!mapStepsFor('2026-11-20 07:00:00.123456+00', env).some((s) => s.key === 'mq'), 'v1 for 20 Nov sign-up');
  assert.ok(quizEligible({ email: 'a@b.c', created_at: '2026-12-02 07:00:00.123456+00' }, { LIFTOFFR_MAILING_ADDRESS: 'x', QUIZ_SEQUENCE_START_AT: '2026-12-01T00:00:00Z' }));
});

function res() { return { status(n) { this.code = n; return this; }, json(b) { this.body = b; return this; }, setHeader() {}, send(b) { this.body = b; return this; } }; }
async function runCron({ contacts, props = {}, buyers = [] }) {
  const oldEnv = process.env, oldFetch = global.fetch, sends = [], errs = [], oldErr = console.error;
  process.env = { ...oldEnv, CRON_SECRET: 'fixture', RESEND_API_KEY: 'fixture', RESEND_AUDIENCE_ID: 'free', RESEND_PLAN_AUDIENCE_ID: 'plan', LIFTOFFR_MAILING_ADDRESS: 'Example Mailbox', MAP_SEQUENCE_V2_FROM: '2026-11-30T00:00:00Z', MAP_PLAN_FOLLOWUP: 'on', MAP_PLAN_FOLLOWUP_FROM: '2026-12-02T06:00:00Z' };
  for (const k of Object.keys(process.env)) if (k.startsWith('RESEND_QUIZ_AUDIENCE') || k === 'DASHBOARD_PASSWORD') delete process.env[k];
  console.error = (...a) => errs.push(a.join(' '));
  global.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    if (u.pathname === '/api/cycle-score') return { ok: true, json: async () => ({ score: 27.4, zone: 'accumulation' }) };
    if (u.pathname.startsWith('/audiences/free/contacts')) return { ok: true, json: async () => ({ data: contacts, has_more: false }) };
    if (u.pathname.startsWith('/audiences/plan/contacts')) return { ok: true, json: async () => ({ data: buyers, has_more: false }) };
    if (u.pathname.startsWith('/contacts/')) {
      const id = decodeURIComponent(u.pathname.split('/')[2]);
      return { ok: true, json: async () => ({ id, properties: props[id] ? { lead_magnet: { value: props[id], type: 'string' } } : {} }) };
    }
    if (u.pathname === '/emails') { const b = JSON.parse(opts.body); sends.push({ to: b.to[0], subject: b.subject, key: opts.headers['Idempotency-Key'] }); return { ok: true, json: async () => ({ id: 'e' }) }; }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const r = res();
  try { await cron({ url: '/api/cron-welcome-followups', headers: { authorization: 'Bearer fixture', host: 'x' } }, r); }
  finally { process.env = oldEnv; global.fetch = oldFetch; console.error = oldErr; }
  return { r, sends, errs };
}

test('real-format contacts get exactly one email each: the step due today, never the missed ones', async () => {
  const now = Date.now();
  const contacts = [
    { id: 'map15', email: 'a@x.test', created_at: resendFmt(now - 1.5 * DAY) },  // map day 1
    { id: 'map85', email: 'b@x.test', created_at: resendFmt(now - 8.5 * DAY) },  // map day 8: m4 only, not m1-m3
    { id: 'gen35', email: 'c@x.test', created_at: resendFmt(now - 3.5 * DAY) },  // generic day 3
    { id: 'gen25', email: 'd@x.test', created_at: resendFmt(now - 2.5 * DAY) },  // between generic steps: nothing
    { id: 'old', email: 'e@x.test', created_at: resendFmt(now - 40 * DAY) },     // finished: nothing
  ].map((c) => ({ ...c, unsubscribed: false }));
  const buyers = [{ id: 'buy75', email: 'f@x.test', created_at: resendFmt(now - 7.5 * DAY), unsubscribed: false }];
  const { r, sends } = await runCron({ contacts, props: { map15: 'map', map85: 'map' }, buyers });
  assert.equal(r.code, 200);
  const byTo = Object.fromEntries(sends.map((s) => [s.to, s.key]));
  assert.equal(sends.length, 4, JSON.stringify(sends));
  assert.equal(new Set(sends.map((s) => s.to)).size, sends.length, 'at most one email per contact');
  assert.equal(byTo['a@x.test'], 'map-m1-map15');
  assert.equal(byTo['b@x.test'], 'map-m4-map85');
  assert.equal(byTo['c@x.test'], 'welcome-e2-gen35');
  assert.equal(byTo['f@x.test'], 'plan-p7-buy75');
  assert.equal(r.body.results.bad_date, 0);
});

test('an unreadable created_at is counted and logged loudly, not silently skipped', async () => {
  const contacts = [{ id: 'bad', email: 'z@x.test', created_at: 'garbage', unsubscribed: false }];
  const { r, sends, errs } = await runCron({ contacts });
  assert.equal(sends.length, 0);
  assert.equal(r.body.results.bad_date, 1);
  assert.equal(r.body.results.skipped, 0);
  assert.ok(errs.some((e) => e.includes('BAD_DATE')), errs.join('\n'));
});
