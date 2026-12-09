#!/bin/bash
# Post-deploy HTTP/markup checks; HTTP 200 does not prove a payment works.
# Bound network waits and propagate failures instead of printing a false success.
cd "$(dirname "$0")/.." || exit 1
failures=0
# -q first: ignore any local .curlrc (credentials, request bodies, --insecure).
curl() { command curl -q --connect-timeout 8 --max-time 25 "$@"; }
fail() { echo "$1: *** FAIL ***"; failures=$((failures + 1)); }
echo "=== Apple Pay domain association ==="
scratch=$(mktemp -d) || exit 1
trap 'rm -rf "$scratch"' EXIT
curl -sS -o "$scratch/ap.bin" -D "$scratch/ap.hdr" "https://liftoffr.com/.well-known/apple-developer-merchantid-domain-association"
code=$(head -1 "$scratch/ap.hdr" | awk '{print $2}')
ct=$(grep -i "^content-type:" "$scratch/ap.hdr" | tr -d '\r' | awk '{print $2}')
bytes=$(wc -c < "$scratch/ap.bin" | tr -d ' ')
sha=$(shasum -a 256 "$scratch/ap.bin" | awk '{print $1}')
echo "status=$code bytes=$bytes content-type=$ct"
echo "sha256=$sha"
[ "$code" = "200" ] && [ "$bytes" = "228" ] && [ "$ct" = "application/octet-stream" ] \
  && [ "$sha" = "5d3b5ecee0a3778d40f056bf81bb80dbd36f47e83435a5b41b963f5d414def4c" ] \
  && echo "APPLE PAY: PASS" || fail "APPLE PAY"

echo
echo "=== Whop checkout HTTP responses (not payment tests) ==="
plan_checkout="https://whop.com/checkout/plan_MntgjXJaQnGsW"
system_checkout="https://whop.com/checkout/plan_WHByzwILskLsc"
# plan_uIpPdsPTSHdTp ($497 Playbook) deleted in Whop 2026-11-12; removed from this check.
ok=1
for url in "$plan_checkout" "https://whop.com/checkout/plan_5oqMUKkQjazTX" "$system_checkout"; do
  # A dead checkout can redirect to a generic 200 page; require the final URL to be this checkout.
  res=$(curl -sSL -o /dev/null -w "%{http_code} %{url_effective}" "$url") || res="000 curl-error"
  echo "  ${url##*/} -> $res"
  case "$res" in
    "200 $url"|"200 $url/") ;;
    *) ok=0 ;;
  esac
done
[ "$ok" = "1" ] && echo "CHECKOUTS: PASS" || fail "CHECKOUTS"

echo
echo "=== Retired Playbook redirects to current System ==="
redirect=$(curl -sS -o /dev/null -w "%{http_code} %{redirect_url}" "https://liftoffr.com/playbook")
[ "$redirect" = "308 https://liftoffr.com/system" ] && echo "PLAYBOOK REDIRECT: PASS" || fail "PLAYBOOK REDIRECT ($redirect)"
echo "=== Checkout anchors still present in the markup ==="
# scripts/_check_anchors.py parses anchors the way a browser does (first duplicate href wins;
# template/textarea/comment content never counts) and pins each real purchase/access button
# by data-dest/data-cta-slot so a broken button cannot hide behind another working link.
# Fetch a page with no redirect following; require 200 and a non-empty body.
fetch_page() {
  local out="$scratch/page.html" code
  code=$(curl -sS -o "$out" -w "%{http_code}" "https://liftoffr.com/$1") || return 1
  [ "$code" = "200" ] && [ -s "$out" ] || { echo "  /$1 returned HTTP $code ($(wc -c < "$out" | tr -d ' ') bytes)"; return 1; }
  cat "$out"
}
access_link="https://whop.com/liftoffr/content-JnPHMvgbjjhcD9/app/"
plan_slots=""
for slot in hero worked_example after_preview price_block sticky_mobile; do
  plan_slots="$plan_slots plan_checkout/$slot=$plan_checkout"
done
expected_pg="/:0 plan:5 system:1 welcome-plan:0"
anchors_ok=1
for pair in $expected_pg; do
  pg="${pair%%:*}"; want="${pair##*:}"
  url_path="$pg"; [ "$pg" = "/" ] && url_path=""
  if ! page=$(fetch_page "$url_path"); then
    [ -n "$page" ] && echo "$page"
    echo "  /${pg#/} could not fetch markup"
    anchors_ok=0
    continue
  fi
  case "$pg" in
    plan) target="$plan_checkout"; slots="$plan_slots" ;;
    system) target="$system_checkout"; slots="system_checkout/price_block=$system_checkout" ;;
    welcome-plan) target=""; slots="plan_doc/welcome_plan_hero=$access_link plan_doc/welcome_plan_step1=$access_link" ;;
    *) target=""; slots="" ;;
  esac
  # $slots is intentionally split into separate arguments.
  # shellcheck disable=SC2086
  result=$(python3 scripts/_check_anchors.py "${pg#/}" "$target" $slots <<< "$page") || anchors_ok=0
  n=$(head -1 <<< "$result")
  tail -n +2 <<< "$result"
  if [ "$n" = "$want" ]; then
    printf "  /%-13s %s anchors\n" "${pg#/}" "$n"
  else
    printf "  /%-13s %s anchors  *** expected %s ***\n" "${pg#/}" "$n" "$want"
    anchors_ok=0
  fi
done
[ "$anchors_ok" = "1" ] && echo "CHECKOUT ANCHORS: PASS" || fail "CHECKOUT ANCHORS"

echo
echo "=== Consent banner renders (executes render(), not just a syntax check) ==="
if command -v node >/dev/null 2>&1; then
  node "$(dirname "$0")/check_consent_banner.js" || fail "CONSENT BANNER"
else
  fail "node not found, skipping consent render check"
fi

echo
echo "=== No production notes in files that get posted ==="
if command -v node >/dev/null 2>&1; then
  node "$(dirname "$0")/check_course_markers.js" || fail "COURSE MARKERS"
else
  fail "node not found, skipping course marker check"
fi

echo
echo "=== Weekly AI read validator rejects drift ==="
if command -v node >/dev/null 2>&1; then
  node "$(dirname "$0")/check_weekly_read_validator.js" || fail "WEEKLY READ VALIDATOR"
else
  fail "node not found, skipping weekly read validator check"
fi

echo
echo "=== Product/Offer schema parity, and no fabricated ratings ==="
if command -v node >/dev/null 2>&1; then
  node "$(dirname "$0")/check_product_schema.js" || fail "PRODUCT SCHEMA"
else
  fail "node not found, skipping product schema check"
fi

echo
echo "=== cta_clicked selector covers every offer link (static) ==="
if command -v node >/dev/null 2>&1; then
  node "$(dirname "$0")/check_cta_coverage.js" || fail "CTA COVERAGE"
else
  fail "node not found, skipping cta coverage check"
fi

echo
echo "=== Buy plan: tier keys, resistance filter, DCA reconciliation ==="
if command -v node >/dev/null 2>&1; then
  node "$(dirname "$0")/check_buy_plan.js" || fail "BUY PLAN"
else
  fail "node not found, skipping buy plan checks"
fi

echo
echo "=== Tracking coverage on live pages ==="
printf "%-26s %-6s %-6s %-6s %-8s %-6s\n" PAGE GA4 GTM ATTR CONSENTJS TRACKJS
for pg in "" score free quiz plan system playbook links receipts proof cycle faq stack indicators indicators/rhodl-ratio when-will-bitcoin-bottom welcome welcome-plan track-record about privacy terms disclaimer blog; do
  b=$(curl -sS "https://liftoffr.com/$pg")
  printf "%-26s %-6s %-6s %-6s %-8s %-6s\n" "/$pg" \
    "$(echo "$b" | grep -c 'gtag/js?id=G-015PKWM24J')" \
    "$(echo "$b" | grep -c 'GTM-K5B4BX46')" \
    "$(echo "$b" | grep -c 'src=\"/js/attribution.js\"')" \
    "$(echo "$b" | grep -c 'src=\"/js/consent.js')" \
    "$(echo "$b" | grep -c 'src=\"/js/track.js\"')"
done

if [ "$failures" -gt 0 ]; then echo "$failures verification groups failed"; exit 1; fi
