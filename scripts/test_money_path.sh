#!/bin/bash
# Exercise the full verifier with local markup and stubbed HTTP responses.
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

cat > "$scratch/curl" <<'STUB'
#!/bin/bash
set -eu
# The verifier must ignore local .curlrc settings.
[ "${1:-}" = "-q" ] || { echo "curl called without leading -q" >&2; exit 2; }
url="${!#}" out="" fmt="" hdr="" code=200 final="" body=""
while [ "$#" -gt 1 ]; do
  case "$1" in
    -o) out="$2"; shift ;;
    -w) fmt="$2"; shift ;;
    -D) hdr="$2"; shift ;;
  esac
  shift
done
final="$url"
case "$url" in
  https://whop.com/checkout/*)
    final="$url/"
    [ "$url" = "https://whop.com/checkout/plan_WHByzwILskLsc" ] && final="${CHECKOUT_FINAL:-$final}"
    ;;
  https://liftoffr.com/.well-known/apple-developer-merchantid-domain-association)
    body=".well-known/${url##*/}"
    [ -n "$hdr" ] && printf 'HTTP/2 200\ncontent-type: application/octet-stream\n' > "$hdr"
    ;;
  https://liftoffr.com/playbook) printf '308 https://liftoffr.com/system'; exit 0 ;;
  https://liftoffr.com/system) body="$SYSTEM_FIXTURE" ;;
  https://liftoffr.com/) body="${HOME_FIXTURE:-index.html}"; code="${HOME_CODE:-200}" ;;
  https://liftoffr.com/welcome-plan) body="${WELCOME_FIXTURE:-welcome-plan/index.html}" ;;
  https://liftoffr.com/*)
    page="${url#https://liftoffr.com/}"
    if [ -f "$page/index.html" ]; then body="$page/index.html"; else code=404; fi
    ;;
  *) echo "Unexpected URL: $url" >&2; exit 1 ;;
esac
if [ -n "$out" ]; then
  if [ -n "$body" ]; then cp "$body" "$out"; else : > "$out"; fi
elif [ -n "$body" ]; then
  cat "$body"
fi
if [ -n "$fmt" ]; then
  fmt="${fmt//%\{http_code\}/$code}"
  fmt="${fmt//%\{url_effective\}/$final}"
  printf '%s' "$fmt"
fi
STUB
chmod +x "$scratch/curl"

system_checkout='https://whop.com/checkout/plan_WHByzwILskLsc'
sys_cta="https://whop.com/checkout/plan_WHByzwILskLsc"
sed "s|$system_checkout|http://whop.com/checkout/plan_WHByzwILskLsc|g" system/index.html > "$scratch/http.html"
sed "s|$system_checkout|https://whop.com/checkout/plan_MntgjXJaQnGsW|g" system/index.html > "$scratch/wrong-offer.html"
# Duplicate href: browsers follow the FIRST one.
sed "s|href=\"$system_checkout\"|href=\"https://whop.com/checkout/plan_MntgjXJaQnGsW\" href=\"$system_checkout\"|" system/index.html > "$scratch/dup-wrong-first.html"
sed "s|href=\"$system_checkout\"|href=\"$system_checkout\" href=\"https://whop.com/checkout/plan_MntgjXJaQnGsW\"|" system/index.html > "$scratch/dup-right-first.html"
# Visible CTA moved off Whop while the right URL survives only inside an inert <template>.
sed "s|href=\"$system_checkout\"|href=\"https://example.com/pay\"|" system/index.html > "$scratch/templated.html"
printf '<template><a href="%s">Buy</a></template>\n' "$system_checkout" >> "$scratch/templated.html"
# Access link present only in a comment, not as an anchor.
access='https://whop.com/liftoffr/content-JnPHMvgbjjhcD9/app/'
sed "s|href=\"$access\"|href=\"/broken\"|g" welcome-plan/index.html > "$scratch/welcome-comment.html"
printf '<!-- <a href="%s"> -->\n' "$access" >> "$scratch/welcome-comment.html"
: > "$scratch/empty.html"
# Newline inside the href: the browser strips it, so the real destination is the wrong plan.
sed "s|href=\"$system_checkout\"|href=\"$system_checkout\&#10;x\"|" system/index.html > "$scratch/newline.html"
# Right URL only as text inside <textarea>; visible CTA removed.
sed "s|href=\"$system_checkout\"|href=\"/system\"|" system/index.html > "$scratch/textarea.html"
printf '<textarea><a href="%s">Buy</a></textarea>\n' "$system_checkout" >> "$scratch/textarea.html"
# Literal </template> text inside a textarea must not end raw-text mode early.
sed "s|href=\"$system_checkout\"|href=\"/system\"|" system/index.html > "$scratch/textarea-template.html"
printf '<textarea></template><a href="%s" data-dest="system_checkout" data-cta-slot="price_block">Buy</a></textarea>\n' "$system_checkout" >> "$scratch/textarea-template.html"
# Purchase button broken while an ordinary link elsewhere still points at the right checkout.
sed "s|href=\"$system_checkout\"|href=\"/broken\"|" system/index.html > "$scratch/stray-link.html"
printf '<p><a href="%s">checkout</a></p>\n' "$system_checkout" >> "$scratch/stray-link.html"
# Primary "Open the plan" button broken while the step-1 link still works.
awk -v a="$access" 'index($0, "welcome_plan_hero") { sub(a, "https://whop.com/liftoffr/") } { print }' welcome-plan/index.html > "$scratch/welcome-hero-broken.html"
grep -c "href=\"$system_checkout\"" system/index.html | grep -qx 1 || { echo "fixture: /system must have exactly one CTA" >&2; exit 1; }
grep -q "href=\"$access\"" welcome-plan/index.html || { echo "fixture: /welcome-plan access link missing" >&2; exit 1; }
# Every fixture must actually differ from its own source page, or its case tests nothing.
for f in dup-wrong-first dup-right-first templated newline textarea textarea-template stray-link; do
  ! cmp -s "$scratch/$f.html" system/index.html || { echo "fixture $f unchanged" >&2; exit 1; }
done
for f in welcome-comment welcome-hero-broken; do
  ! cmp -s "$scratch/$f.html" welcome-plan/index.html || { echo "fixture $f unchanged" >&2; exit 1; }
done
grep -Fq "href=\"https://whop.com/checkout/plan_MntgjXJaQnGsW\" href=\"$system_checkout\"" "$scratch/dup-wrong-first.html"
grep -Fq "href=\"$system_checkout\" href=\"https://whop.com/checkout/plan_MntgjXJaQnGsW\"" "$scratch/dup-right-first.html"

check() {
  local label="$1" fixture="$2" want_status="$3" want_line="$4" extra="${5:-}" status=0
  PATH="$scratch:$PATH" SYSTEM_FIXTURE="$fixture" bash scripts/verify_money_path.sh > "$scratch/output" 2>&1 || status=$?
  if [ "$status" != "$want_status" ] || ! grep -Fxq "$want_line" "$scratch/output" \
     || { [ -n "$extra" ] && ! grep -Fxq "$extra" "$scratch/output"; }; then
    cat "$scratch/output"
    echo "$label: expected exit $want_status and '$want_line' ${extra:+and '$extra'}, got exit $status" >&2
    exit 1
  fi
  [ "$want_status" = 0 ] || grep -Fxq '1 verification groups failed' "$scratch/output"
  printf '%s: PASS (verifier exit %s)\n' "$label" "$status"
}
target_fail='  /system checkout target or markup check failed'
anchors_fail='CHECKOUT ANCHORS: *** FAIL ***'

check 'Real System checkout' system/index.html 0 'CHECKOUT ANCHORS: PASS'
check 'HTTP System checkout' "$scratch/http.html" 1 "$anchors_fail" "$target_fail"
check 'Wrong System offer' "$scratch/wrong-offer.html" 1 "$anchors_fail" "$target_fail"
check 'Duplicate href, wrong first' "$scratch/dup-wrong-first.html" 1 "$anchors_fail" "$target_fail"
check 'Duplicate href, right first' "$scratch/dup-right-first.html" 0 'CHECKOUT ANCHORS: PASS'
check 'Right URL only in <template>' "$scratch/templated.html" 1 "$anchors_fail" '  /system        0 anchors  *** expected 1 ***'
CHECKOUT_FINAL='https://whop.com/' check 'Checkout redirects away' system/index.html 1 'CHECKOUTS: *** FAIL ***'
WELCOME_FIXTURE="$scratch/welcome-comment.html" check 'Access link only in comment' system/index.html 1 "$anchors_fail" '  /welcome-plan button plan_doc/welcome_plan_hero missing or wrong (1 found)'
HOME_FIXTURE="$scratch/empty.html" check 'Empty homepage' system/index.html 1 "$anchors_fail" '  / could not fetch markup'
HOME_CODE=301 check 'Homepage redirect' system/index.html 1 "$anchors_fail" '  / could not fetch markup'
check 'Newline inside href' "$scratch/newline.html" 1 "$anchors_fail" "$target_fail"
check 'Right URL only in <textarea>' "$scratch/textarea.html" 1 "$anchors_fail" '  /system        0 anchors  *** expected 1 ***'
WELCOME_FIXTURE="$scratch/welcome-hero-broken.html" check 'Primary access button broken' system/index.html 1 "$anchors_fail" '  /welcome-plan button plan_doc/welcome_plan_hero missing or wrong (1 found)'
check 'Literal </template> in <textarea>' "$scratch/textarea-template.html" 1 "$anchors_fail" '  /system button system_checkout/price_block missing or wrong (1 found)'
check 'Button broken, stray link right' "$scratch/stray-link.html" 1 "$anchors_fail" '  /system button system_checkout/price_block missing or wrong (1 found)'

echo "--- anchor parser self-test"
python3 scripts/_check_anchors.py --self-test
