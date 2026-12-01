// Quiz follow-up (emails 2 to 7) through the daily cron, fixtures only: no network, no real
// contact, no real send. Added 2026-12-01 because emails 2-7 had no send test.
import test from 'node:test'; import assert from 'node:assert/strict';
import cron from '../api/cron-welcome-followups.js';

const DAY = 86400000, iso = ms => new Date(ms).toISOString();
function res() { return { status(n) { this.code = n; return this; }, json(b) { this.body = b; return this; }, setHeader() {}, send(b) { this.body = b; return this; } }; }
async function run({ quiz, free = [], buyers = [], env = {} }) {
  const oldEnv = process.env, oldFetch = global.fetch, sends = [];
  process.env = { ...oldEnv, CRON_SECRET: 'fixture', RESEND_API_KEY: 'fixture', RESEND_AUDIENCE_ID: 'free', RESEND_QUIZ_AUDIENCE_ID: 'quiz', RESEND_PLAN_AUDIENCE_ID: 'plan', LIFTOFFR_MAILING_ADDRESS: 'Example Business Mailbox', QUIZ_SEQUENCE_START_AT: '2026-09-21T00:00:00Z', ...env };
  for (const k of ['DASHBOARD_PASSWORD', 'RESEND_QUIZ_AUDIENCE_ROUNDTRIPPED', 'RESEND_QUIZ_AUDIENCE_ACCUMULATING', 'RESEND_QUIZ_AUDIENCE_SITTING', 'RESEND_QUIZ_AUDIENCE_NEW']) delete process.env[k];
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  global.fetch = async (url, opts = {}) => {
    const u = new URL(url), page = (rows) => ({ ok: true, json: async () => ({ data: rows, has_more: false }) });
    if (u.pathname === '/api/cycle-score') return { ok: true, json: async () => ({ score: 28.5, zone: 'accumulation' }) };
    if (u.pathname.startsWith('/audiences/quiz/contacts')) return page(quiz);
    if (u.pathname.startsWith('/audiences/free/contacts')) return page(free);
    if (u.pathname.startsWith('/audiences/plan/contacts')) return page(buyers);
    if (u.pathname.startsWith('/contacts/')) return { ok: true, json: async () => ({ id: 'x', properties: {} }) };
    if (u.pathname === '/emails') { const b = JSON.parse(opts.body); sends.push({ to: b.to[0], subject: b.subject, tag: b.tags.find(t => t.name === 'step')?.value, campaign: b.tags.find(t => t.name === 'campaign')?.value, key: opts.headers['Idempotency-Key'], html: b.html, headers: b.headers }); return { ok: true, json: async () => ({ id: 'e' }) }; }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const r = res();
  try { await cron({ url: '/api/cron-welcome-followups', headers: { authorization: 'Bearer fixture', host: 'x' } }, r); }
  finally { process.env = oldEnv; global.fetch = oldFetch; }
  return { r, sends };
}
const c = (id, ageDays, extra = {}) => ({ id, email: `${id}@example.test`, created_at: iso(Date.now() - ageDays * DAY), unsubscribed: false, ...extra });

test('quiz follow-ups: days 1, 3, 5, 7, 10 and 14 send emails 2 to 7, once each, with unsubscribe headers and the mailing address', async () => {
  const ages = [1.5, 3.5, 5.5, 7.5, 10.5, 14.5], quiz = ages.map((a, i) => c('q' + (i + 2), a));
  const { r, sends } = await run({ quiz, free: quiz });   // quiz sign-ups also sit in the free audience
  assert.equal(r.code, 200);
  assert.deepEqual(sends.map(s => s.key).sort(), ['quiz-q2-q2', 'quiz-q3-q3', 'quiz-q4-q4', 'quiz-q5-q5', 'quiz-q6-q6', 'quiz-q7-q7']);
  assert.ok(sends.every(s => s.campaign === 'quiz'), 'tagged campaign=quiz');
  assert.ok(sends.every(s => s.headers && s.headers['List-Unsubscribe']), 'one-click unsubscribe header');
  assert.ok(sends.every(s => /Example Business Mailbox/.test(s.html)), 'mailing address in the footer');
  assert.ok(sends.every(s => !/undefined|NaN|\[object/.test(s.html)));
  assert.equal(sends.filter(s => s.campaign === 'welcome').length, 0, 'quiz members are not sent the generic sequence');
});

test('quiz follow-ups fail closed: no mailing address, no start date, older than the start date, unsubscribed, or a Plan buyer', async () => {
  const quiz = [c('ok', 1.5)];
  assert.equal((await run({ quiz, free: quiz, env: { LIFTOFFR_MAILING_ADDRESS: undefined } })).sends.length, 0, 'no mailing address');
  assert.equal((await run({ quiz, free: quiz, env: { QUIZ_SEQUENCE_START_AT: undefined } })).sends.length, 0, 'no start date');
  assert.equal((await run({ quiz, free: quiz, env: { QUIZ_SEQUENCE_START_AT: iso(Date.now() + DAY) } })).sends.length, 0, 'start date in the future');
  assert.equal((await run({ quiz: [c('u', 1.5, { unsubscribed: true })] })).sends.length, 0, 'unsubscribed');
  assert.equal((await run({ quiz, free: quiz, buyers: [{ ...c('b', 30), email: 'ok@example.test' }] })).sends.length, 0, 'a Plan buyer is not pitched again');
  assert.equal((await run({ quiz: [c('old', 1.5)], env: { QUIZ_SEQUENCE_START_AT: iso(Date.now() - 0.5 * DAY) } })).sends.length, 0, 'contact older than the start date');
});

test('quiz follow-ups: a run on a day with nobody due sends nothing, and a contact between windows is skipped', async () => {
  const quiz = [c('mid', 2.5), c('mid2', 12.5)];
  const { sends } = await run({ quiz, free: quiz });
  assert.equal(sends.length, 0);
});
