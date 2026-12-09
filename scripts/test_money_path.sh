#!/bin/bash
# Exercise the full verifier with local markup and stubbed HTTP responses.
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

cat > "$scratch/curl" <<'STUB'
#!/bin/bash
set -eu
url="${!#}"
case "$url" in
  https://whop.com/checkout/*) printf 200 ;;
  https://liftoffr.com/.well-known/apple-developer-merchantid-domain-association)
    while [ "$#" -gt 0 ]; do
      case "$1" in
        -o) cp ".well-known/${url##*/}" "$2"; shift ;;
        -D) printf 'HTTP/2 200\ncontent-type: application/octet-stream\n' > "$2"; shift ;;
      esac
      shift
    done
    ;;
  https://liftoffr.com/playbook)
    printf '308 https://liftoffr.com/system'
    ;;
  https://liftoffr.com/system)
    cat "$SYSTEM_FIXTURE"
    ;;
  https://liftoffr.com/)
    cat index.html
    ;;
  https://liftoffr.com/*)
    page="${url#https://liftoffr.com/}"
    if [ -f "$page/index.html" ]; then
      cat "$page/index.html"
    fi
    ;;
  *)
    echo "Unexpected URL: $url" >&2
    exit 1
    ;;
esac
STUB
chmod +x "$scratch/curl"

system_checkout='https://whop.com/checkout/plan_WHByzwILskLsc'
sed "s|$system_checkout|http://whop.com/checkout/plan_WHByzwILskLsc|g" system/index.html > "$scratch/http.html"
sed "s|$system_checkout|https://whop.com/checkout/plan_MntgjXJaQnGsW|g" system/index.html > "$scratch/wrong-offer.html"

check() {
  local label="$1" fixture="$2" want_status="$3" want_line="$4" status=0
  PATH="$scratch:$PATH" SYSTEM_FIXTURE="$fixture" bash scripts/verify_money_path.sh > "$scratch/output" 2>&1 || status=$?
  if [ "$status" != "$want_status" ] || ! grep -Fxq "$want_line" "$scratch/output"; then
    cat "$scratch/output"
    echo "$label: expected exit $want_status and '$want_line', got exit $status" >&2
    exit 1
  fi
  if [ "$want_status" = 1 ]; then
    grep -Fxq '  /system checkout target or markup check failed' "$scratch/output"
    grep -Fxq '1 verification groups failed' "$scratch/output"
  fi
  printf '%s: PASS (verifier exit %s)\n' "$label" "$status"
}

check 'Real System checkout' system/index.html 0 'CHECKOUT ANCHORS: PASS'
check 'HTTP System checkout' "$scratch/http.html" 1 'CHECKOUT ANCHORS: *** FAIL ***'
check 'Wrong System offer' "$scratch/wrong-offer.html" 1 'CHECKOUT ANCHORS: *** FAIL ***'
