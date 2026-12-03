// Anonymous funnel counts for the Instagram -> /map -> Plan path (added 2026-11-11).
//
// Why this exists: GA4 standard reports drop every visitor who has not clicked
// "Allow analytics", and most Instagram in-app visitors never answer the banner,
// so GA4 showed 7 views of /map while Instagram reported link taps in the dozens.
// These counts close that gap without identifying anyone:
//   - no cookie, no device identifier, no IP, no email, no URL beyond the path
//   - a fresh random client_id per event, so GA4 cannot join two events
//   - country comes from Vercel's edge header, sent as user_location.country_id
// The banner and /privacy already tell visitors page views are counted
// anonymously; /privacy names these counts specifically.
//
// Reporting: the step and the A/B variant are in the event NAME
// (fp_<step>_<variant>), because the GA4 property has no custom dimensions
// registered and event names are reportable without any. See
// scripts/funnel_report.py.

import crypto from "node:crypto";

export const FUNNEL_STEPS = new Set(["map_view", "map_signup", "thanks_view", "plan_click", "checkout_click"]);
// Sign-up counts are sent by the server after an enrolment, never by a page ping.
export const PING_STEPS = new Set(["entry", "map_view", "thanks_view", "plan_click", "checkout_click"]);
const VARIANTS = new Set(["a", "b"]);
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|meta-externalagent|headless|lighthouse|curl|wget|python|node-fetch|axios/i;

export function isBot(userAgent) {
  return !userAgent || BOT_RE.test(userAgent);
}

export function funnelEventName(step, variant) {
  if (step === "entry") return ENTRY_TAGS.has(variant) ? `fp_entry_${variant}` : null;
  if (!FUNNEL_STEPS.has(step)) return null;
  return `fp_${step}_${VARIANTS.has(variant) ? variant : "x"}`;
}

export function countryFrom(req) {
  const c = String(req.headers?.["x-vercel-ip-country"] || "").toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : "";
}

// Pages are forwarded from a fixed list too, so a forged ping cannot carry free text.
const PAGES = new Set(["/", "/links", "/checklist", "/receipts", "/cycle", "/free", "/system", "/score", "/ledger", "/map", "/map/thanks", "/plan"]);
export function pageFrom(value) {
  if (typeof value !== "string" || !value) return "";
  const p = value.replace(/(\/index)?\.html$/, "").replace(/(.)\/$/, "$1") || "/";
  return PAGES.has(p) ? p : "other";
}

export function mediumFrom(value) {
  const m = typeof value === "string" ? value.toLowerCase() : "";
  if (m === "bio" || m === "dm" || m === "email" || m === "thanks" || m === "reel") return m;
  return m ? "other" : "none";
}

// Where an arrival or a sign-up came from, as one word from this fixed list. The
// word goes in the event NAME (fp_entry_<tag>), where the daily
// report's by_variant already reads it. Never contains "_": the report splits on
// the last one. A new link only needs a row here if no existing word fits.
export const ENTRY_TAGS = new Set([
  "igbio", "lobio", "igdm", "igreel", "igother", "ttbio", "ttdm", "ttother", "ytchannel", "ytbio", "ytother",
  "xbio", "xother", "metapaid", "paidother", "email", "discord", "clip", "shortlink", "dmuntagged", "othertag",
  "refinstagram", "reftiktok", "refyoutube", "reffacebook", "refx", "refsearch", "refother", "direct", "site",
]);
const hostIs = (h, d) => h === d || h.endsWith("." + d);
const REFS = [
  ["refinstagram", ["instagram.com"]], ["reftiktok", ["tiktok.com"]], ["refyoutube", ["youtube.com", "youtu.be"]],
  ["reffacebook", ["facebook.com"]], ["refx", ["x.com", "twitter.com", "t.co"]],
  ["refsearch", ["bing.com", "duckduckgo.com", "search.yahoo.com", "ecosia.org"]],
];

// Arrival pings must come from our own pages. This stops another site from
// pointing visitors' browsers at the counter; a hand-made request can still lie,
// which is true of every anonymous count here (see /privacy).
const OWN_ORIGINS = new Set(["https://liftoffr.com", "https://www.liftoffr.com"]);
export function ownOrigin(headers = {}) {
  return OWN_ORIGINS.has(String(headers.origin || "").toLowerCase());
}

// Best-effort flood limit for arrival pings, per server instance and in memory
// only: the connection address is hashed with a per-instance random salt, kept
// for at most WINDOW_MS plus one minute, never sent anywhere and never written down. It cannot
// stop a determined forger (instances do not share memory); it stops one
// browser or script from filling the counts.
const SALT = crypto.randomBytes(16);
const WINDOW_MS = 10 * 60 * 1000, MAX_PER_WINDOW = 12, MAX_KEYS = 5000;
const recent = new Map();
let lastSweep = 0;
export function arrivalAllowed(headers = {}, now = Date.now()) {
  if (now - lastSweep > 60 * 1000) { // nothing outlives its window by more than a minute
    lastSweep = now;
    for (const [k, v] of recent) if (now - v.t > WINDOW_MS) recent.delete(k);
  }
  const ip = String(headers["x-real-ip"] || String(headers["x-forwarded-for"] || "").split(",")[0] || "").trim();
  if (!ip) return false;
  const key = crypto.createHash("sha256").update(SALT).update(ip).digest("base64").slice(0, 16);
  const e = recent.get(key);
  if (!e || now - e.t > WINDOW_MS) {
    if (recent.size >= MAX_KEYS) for (const [k, v] of recent) if (now - v.t > WINDOW_MS || recent.size >= MAX_KEYS) recent.delete(k);
    recent.set(key, { t: now, n: 1 });
    return true;
  }
  e.n += 1;
  return e.n <= MAX_PER_WINDOW;
}

export function entryTag({ source, medium, content, referrer } = {}) {
  const low = (v) => (typeof v === "string" ? v.toLowerCase().trim() : "");
  const s = low(source), m = low(medium), c = low(content), r = low(referrer);
  if (m === "referral") return entryTag({ referrer: s }); // attribution.js stores an untagged arrival as its hostname
  if (s === "liftoffr" || s === "cycle") return "site";
  if (s === "instagram" || s === "ig") {
    if (m === "bio") return c === "liftoffr_bio" ? "lobio" : "igbio";
    return m === "dm" ? "igdm" : m === "reel" ? "igreel" : "igother";
  }
  if (s === "tiktok") return m === "bio" ? "ttbio" : m === "dm" ? "ttdm" : "ttother";
  if (s === "youtube") return m === "channel" ? "ytchannel" : m === "bio" ? "ytbio" : "ytother";
  if (s === "x" || s === "twitter") return m === "bio" ? "xbio" : "xother";
  if (s === "meta" || s === "facebook") return m === "paid" ? "metapaid" : "othertag";
  if (s === "resend" || s === "email" || s === "beehiiv" || m === "email") return "email";
  if (s === "discord") return "discord";
  if (s === "clippers") return "clip";
  if (s === "shortlink") return "shortlink";
  if (m === "paid") return "paidother";
  if (m === "dm") return "dmuntagged"; // the ManyChat CYCLE button carries no utm_source
  if (s === "direct") return "direct";
  if (s || m) return "othertag";
  if (!r) return "direct";
  if (/(^|\.)google\.[a-z.]+$/.test(r)) return "refsearch";
  for (const [tag, hosts] of REFS) if (hosts.some((h) => hostIs(r, h))) return tag;
  return "refother";
}

// Fire-and-forget by design: a GA4 hiccup must never break a sign-up.
export async function sendFunnelEvent({ step, variant, medium, page, country }, request = fetch, env = process.env) {
  const name = funnelEventName(step, variant);
  const id = env.GA4_MEASUREMENT_ID, secret = env.GA4_API_SECRET;
  if (!name || !id || !secret) return { sent: false };
  const body = {
    client_id: `${crypto.randomInt(1e9)}.${Math.floor(Date.now() / 1000)}`,
    non_personalized_ads: true,
    events: [{ name, params: { medium: mediumFrom(medium), page: pageFrom(page), engagement_time_msec: 1 } }],
  };
  if (country) body.user_location = { country_id: country };
  try {
    const r = await request(`https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(id)}&api_secret=${encodeURIComponent(secret)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(3000),
    });
    return { sent: r.ok || r.status === 204, name };
  } catch {
    return { sent: false, name };
  }
}
