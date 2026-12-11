#!/bin/sh
# Tests smoke.sh against a local web server. Run: sh pipeline/smoke.test.sh
set -u
here=$(cd "$(dirname "$0")" && pwd)
dir=$(mktemp -d)
port=8765
python3 -m http.server "$port" --directory "$dir" >/dev/null 2>&1 &
server=$!
trap 'kill $server 2>/dev/null; rm -rf "$dir"' EXIT
sleep 1

pass=0
fail=0
check() { # name, condition result
    if [ "$2" = 0 ]; then pass=$((pass + 1)); echo "PASS $1"; else fail=$((fail + 1)); echo "FAIL $1"; fi
}

page() { echo "<main data-release=\"$1\">#$1</main>" > "$dir/index.html"; }
run() { # release, timeout -> sets code, out, err
    out="$dir/outputs.json"; rm -f "$out"
    err=$(SITE_URL="http://localhost:$port/index.html" DELIVERY_RELEASE="$1" DELIVERY_OUTPUTS="$out" SMOKE_TIMEOUT="$2" \
        sh "$here/smoke.sh" 2>&1 >/dev/null)
    code=$?
}

# passes when marker matches
page 7; run 7 5
[ "$code" = 0 ] && grep -q '"release": "7"' "$out" && grep -q '"checked": "http://localhost' "$out"
check "passes when marker matches" $?

# fails on 404
rm -f "$dir/index.html"; run 7 3
[ "$code" = 1 ] && echo "$err" | grep -q "Smoke check failed: HTTP 404"
check "fails on 404" $?

# fails on wrong release
page 6; run 7 3
[ "$code" = 1 ] && echo "$err" | grep -q "expected release 7"
check "fails on wrong release" $?

# retries until marker appears
page 6; (sleep 2; page 8) & run 8 15
[ "$code" = 0 ]
check "retries until marker appears" $?

echo "$pass passed, $fail failed"
[ "$fail" = 0 ]
