// 2026-12-04 (Torin, card d3bd545b3bb7): a request that carries DASHBOARD_PASSWORD must go to
// liftoffr.com, never to a host built from request headers (x-forwarded-host / host).
// Source-level guard over both crons that send the password.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = name => readFileSync(new URL('../api/' + name, import.meta.url), 'utf8');

// Every fetch( whose options (next 300 chars) send the dashboard password, with its URL expression.
function passwordFetches(source) {
  const out = [];
  for (const m of source.matchAll(/fetch\(\s*(`[^`]*`|"[^"]*"|'[^']*'|[A-Za-z_$][\w$.]*)/g)) {
    const window = source.slice(m.index, m.index + 300);
    if (/DASHBOARD_PASSWORD|\bpw\b/.test(window)) out.push(m[1]);
  }
  return out;
}

test('weekly cron: every password-carrying request goes to PUBLIC_ORIGIN (liftoffr.com)', () => {
  const s = src('cron-weekly-score.js');
  assert.match(s, /export const PUBLIC_ORIGIN = "https:\/\/liftoffr\.com";/);
  const urls = passwordFetches(s);
  assert.equal(urls.length, 3, 'expected the three /api/coinbase-sync reads');
  for (const u of urls) assert.ok(u.startsWith('`${PUBLIC_ORIGIN}/'), `password request built from ${u}`);
});

test('welcome cron: the DCA watchdog (sends the password) is only ever called with liftoffr.com', () => {
  const s = src('cron-welcome-followups.js');
  const calls = [...s.matchAll(/(?<!function )dcaWatchdog\(([^)]*)\)/g)].map(m => m[1].trim());
  assert.ok(calls.length >= 1);
  for (const c of calls) assert.equal(c, '"https://liftoffr.com"', `dcaWatchdog called with ${c}`);
});
