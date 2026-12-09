import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate, zoneFor, validMonth } from '../js/dca-calc.js';
import { scoreOn, monthly } from './build_dca_history.mjs';

const H = JSON.parse(readFileSync(new URL('../dca/history.json', import.meta.url), 'utf8'));

test('zone multipliers follow the published Score bands', () => {
  assert.deepEqual([90, 85, 84.9, 70, 55, 30, 29.9, 15, 14.9, 0].map(s => zoneFor(s).mult),
    [0, 0, 0.5, 0.5, 0.75, 1, 1.5, 1.5, 2, 2]);
  assert.equal(zoneFor(27.2).key, 'accumulation');
});

test('input validation', () => {
  assert.equal(validMonth('2021-13'), false);
  assert.equal(validMonth('2021-11'), true);
  assert.equal(simulate(H.points, '2021-11', 5), null);
  assert.equal(simulate(H.points, '2021-11', 100001), null);
  assert.equal(simulate(H.points, '2021-11', 'abc'), null);
  assert.equal(simulate(H.points, 'bad', 100), null);
  assert.equal(simulate(H.points, '2099-01', 100), null);
});

test('flat DCA arithmetic on a hand-built series', () => {
  const pts = [['2020-01', 100, 90], ['2020-02', 50, 10], ['2020-03', 200, 40]];
  const r = simulate(pts, '2020-01', 100);
  assert.equal(r.months, 3);
  assert.equal(r.contributed, 300);
  assert.ok(Math.abs(r.flat.btc - (1 + 2 + 0.5)) < 1e-12);
  assert.ok(Math.abs(r.flat.avgCost - 300 / 3.5) < 1e-9);
  // weighted: exit month buys 0 (cash 100), deep month buys 200 (cash 0), re-acc buys 100
  assert.ok(Math.abs(r.weighted.btc - (0 + 4 + 0.5)) < 1e-12);
  assert.equal(r.weighted.spent, 300);
  assert.equal(r.weighted.cash, 0);
});

test('weighted plan never spends more than was set aside', () => {
  for (const p of H.points.slice(0, -1)) {
    const r = simulate(H.points, p[0], 137);
    assert.ok(r.weighted.spent <= r.contributed + 1e-6, p[0]);
    assert.ok(Math.abs(r.weighted.spent + r.weighted.cash - r.contributed) < 1e-6, p[0]);
    assert.equal(r.flat.spent, r.contributed);
    for (const s of r.series) assert.ok(s.buy >= 0);
  }
});

test('published history is complete and monthly', () => {
  assert.equal(H.points[0][0], '2012-01');
  assert.ok(H.points.length >= 170);
  for (let i = 1; i < H.points.length; i++) {
    const [y0, m0] = H.points[i - 1][0].split('-').map(Number), [y1, m1] = H.points[i][0].split('-').map(Number);
    assert.equal((y1 * 12 + m1) - (y0 * 12 + m0), 1, H.points[i][0]);
    assert.ok(H.points[i][1] > 0 && H.points[i][2] >= 0 && H.points[i][2] <= 100);
  }
});

test('build script scores the same way as api/cycle-score.js (nulls excluded, divisor renormalised)', () => {
  const ts = '1700000000';
  const data = { Price: { [ts]: 100 }, RHODL: { [ts]: 0.5 }, Puell: { [ts]: null }, Trolololo: { [ts]: 1.2 } };
  // RHODL 50*0.20 + Trolololo clamp(120)=100*0.15 over 0.35
  assert.equal(scoreOn(data, ts), Math.round(((50 * 0.2 + 100 * 0.15) / 0.35) * 10) / 10);
  const d2 = { Price: { '1325376000': 5, '1325462400': 6 }, RHODL: { '1325376000': 0.1, '1325462400': 0.2 } };
  assert.deepEqual(monthly(d2).points.map((p) => p.slice(0, 3)), [['2012-01', 5, 10]]);
});

test('email results are recomputed on the server from bundled data, bad inputs give no numbers', async () => {
  const { dcaResults } = await import('../api/subscribe.js');
  const { default: M } = await import('../js/dca-history.js');
  assert.deepEqual(M, H, 'js/dca-history.js must match dca/history.json');
  const r = dcaResults('2021-11', 100);
  const direct = simulate(H.points, '2021-11', 100);
  assert.equal(r.flat.btc, direct.flat.btc);
  assert.match(r.link, /^https:\/\/liftoffr\.com\/dca\?start=2021-11&end=2026-12&utm_source=resend[^#]*#amt=100$/);
  assert.equal(dcaResults('<script>', 100), null);
  assert.equal(dcaResults(['2021-11'], 100), null);
  assert.equal(dcaResults('2021-11', 1e9), null);
  assert.equal(dcaResults('2021-11', 100, { asOf: '<b>x</b>', points: H.points }), null);
});

test('handler: DCA requests from other origins or with bad inputs never enrol or send', async () => {
  process.env.RESEND_API_KEY = 'test'; process.env.RESEND_AUDIENCE_ID = 'aud'; process.env.CRON_SECRET = 'test-only';
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(String(url)); return { ok: true, status: 200, json: async () => ({ id: 'x', score: 27, zone: 'accumulation' }) }; };
  const { default: handler } = await import('../api/subscribe.js');
  const call = async (origin, body) => {
    let status = 0;
    const res = { setHeader() {}, status(s) { status = s; return this; }, json() { return this; }, end() { return this; }, send() { return this; } };
    await handler({ method: 'POST', url: '/api/subscribe', headers: { origin, host: 'liftoffr.com' }, body }, res);
    return status;
  };
  assert.equal(await call('https://evil.test', { email: 'a@b.co', magnet: 'dca', dca_start: '2021-11', dca_monthly: 100 }), 403);
  assert.equal(await call('https://liftoffr.com', { email: 'a@b.co', magnet: 'dca', dca_start: '2099-01', dca_monthly: 100 }), 400);
  assert.equal(await call('https://liftoffr.com', { email: 'a@b.co', magnet: 'dca', dca_start: '2021-11', dca_monthly: 'x' }), 400);
  assert.deepEqual(calls, []);
  assert.equal(await call('https://liftoffr.com', { email: 'a@b.co', magnet: 'dca', dca_start: '2021-11', dca_monthly: 100 }), 200);
  assert.ok(calls.some(u => u.includes('api.resend.com/emails')));
  assert.ok(!calls.some(u => u.includes('cycle-score')), 'DCA email must not wait on the Score fetch');
});

test('end month pins the window; browser and server round to the same cents', () => {
  const pinned = simulate(H.points, '2021-11', 100, '2022-10');
  assert.equal(pinned.end, '2022-10');
  assert.equal(pinned.months, 12);
  assert.equal(simulate(H.points, '2021-11', 100, '2021-10'), null);
  assert.equal(simulate(H.points, '2021-11', 10.004).monthly, 10);
  assert.deepEqual(simulate(H.points, '2021-11', 10.004).flat, simulate(H.points, '2021-11', 10).flat);
});

test('results email honours a pinned end month and throttles repeat sends', async () => {
  const { dcaResults, dcaSendAllowed } = await import('../api/subscribe.js');
  const r = dcaResults('2021-11', 100, H, '2022-10');
  assert.equal(r.end, '2022-10');
  assert.equal(r.months, 12);
  assert.equal(dcaResults('2021-11', 100, H, 'nope'), null);
  const t = 1_000_000, day = 86_400_000;
  const { dcaSendRecord } = await import('../api/subscribe.js');
  assert.deepEqual([1, 2, 3, 4].map(() => { const ok = dcaSendAllowed('x@y.co', t); if (ok) dcaSendRecord('x@y.co', t); return ok; }), [true, true, true, false]);
  assert.equal(dcaSendAllowed('other@y.co', t), true);
  assert.equal(dcaSendAllowed('x@y.co', t + day + 1), true);
});

test('throttle counts only delivered emails', async () => {
  const { dcaSendAllowed, dcaSendRecord } = await import('../api/subscribe.js');
  const t = 5_000_000;
  for (let i = 0; i < 5; i++) assert.equal(dcaSendAllowed('fail@y.co', t), true);
  dcaSendRecord('ok@y.co', t); dcaSendRecord('ok@y.co', t); dcaSendRecord('ok@y.co', t);
  assert.equal(dcaSendAllowed('ok@y.co', t), false);
});

test('concurrent DCA requests cannot exceed the cap; failed sends give the slot back', async () => {
  process.env.RESEND_API_KEY = 'test'; process.env.RESEND_AUDIENCE_ID = 'aud'; process.env.CRON_SECRET = 'test-only';
  let fail = false;
  globalThis.fetch = async (url) => {
    await new Promise(r => setTimeout(r, 5));
    const bad = fail && String(url).includes('/emails');
    return { ok: !bad, status: bad ? 500 : 200, json: async () => ({ id: 'x' }) };
  };
  const { default: handler } = await import('../api/subscribe.js');
  const call = async (email) => {
    let status = 0;
    const res = { setHeader() {}, status(s) { status = s; return this; }, json() { return this; }, end() { return this; }, send() { return this; } };
    await handler({ method: 'POST', url: '/api/subscribe', headers: { origin: 'https://liftoffr.com', host: 'liftoffr.com' }, body: { email, magnet: 'dca', dca_start: '2021-11', dca_monthly: 100 } }, res);
    return status;
  };
  fail = true;
  for (let i = 0; i < 4; i++) assert.equal(await call('f@race.co'), 502);
  fail = false;
  const st = await Promise.all([1, 2, 3, 4, 5].map(() => call('r@race.co')));
  assert.equal(st.filter(s => s === 200).length, 3);
  assert.equal(st.filter(s => s === 429).length, 2);
  assert.equal(await call('f@race.co'), 200, 'failed sends must not use up the quota');
});

test('cash figures keep their cents', async () => {
  const r = simulate([['2020-01', 100, 75]], '2020-01', 10.5);
  assert.equal(r.weighted.spent, 5.25);
  assert.equal(r.weighted.cash, 5.25);
});

test('total value counts held-back cash; default Nov 2021 window', async () => {
  const { verdict } = await import('../js/dca-calc.js');
  const fs = await import('node:fs');
  const H = JSON.parse(fs.readFileSync(new URL('../dca/history.json', import.meta.url)));
  const r = simulate(H.points, '2021-11', 100);
  const p = H.points.at(-1)[1];
  assert.equal(r.price, p);
  assert.ok(Math.abs(r.flat.value - r.flat.btc * p) < 1e-6);
  assert.ok(Math.abs(r.weighted.value - (r.weighted.btc * p + r.weighted.cash)) < 1e-6);
  assert.ok(Math.abs(r.weighted.btcAll - (r.weighted.btc + r.weighted.cash / p)) < 1e-12);
  assert.equal(r.flat.btcAll, r.flat.btc);
  const v = verdict(r, (x) => '$' + Math.round(x));
  assert.match(v.value, /Score-weighted plan is worth/);
  assert.match(v.cost, /per BTC/);
});

test('verdict says "less" when weighted total value is lower', async () => {
  const { verdict } = await import('../js/dca-calc.js');
  // Exit zone throughout (no buys, cash held) while price rises: flat wins on value.
  const r = simulate([['2020-01', 100, 90], ['2020-02', 200, 90]], '2020-01', 100);
  const v = verdict(r, (x) => '$' + Math.round(x));
  assert.match(v.value, /less/);
  assert.match(v.cost, /not bought yet/);
});

test('results email carries total value', async () => {
  const { dcaResults } = await import('../api/subscribe.js');
  const r = dcaResults('2021-11', 100);
  assert.ok(r && r.weighted.value > 0 && r.flat.value > 0);
});

test('small totals keep cents so the headline matches its percentage', async () => {
  const { verdict, valueDate } = await import('../js/dca-calc.js');
  const fs = await import('node:fs');
  const H = JSON.parse(fs.readFileSync(new URL('../dca/history.json', import.meta.url)));
  const r = simulate(H.points, '2013-04', 10, '2013-05');
  const v = verdict(r, (x) => '$' + x);
  const m = v.value.match(/\$([\d.]+) vs \$([\d.]+)/);
  if (m) assert.notEqual(m[1], m[2]);
  assert.equal(valueDate(r), '1 May 2013');
  assert.match(v.value, /1 May 2013 price/);
});

test('valuation date uses the actual day of the reading', async () => {
  const { valueDate } = await import('../js/dca-calc.js');
  const r = simulate([['2020-01', 100, 20, 1], ['2020-02', 120, 20, 2]], '2020-01', 100);
  assert.equal(r.priceDay, 2);
  assert.equal(valueDate(r), '2 Feb 2020');
  const r2 = simulate([['2020-01', 100, 20]], '2020-01', 100);
  assert.equal(valueDate(r2), '1 Jan 2020');
});
