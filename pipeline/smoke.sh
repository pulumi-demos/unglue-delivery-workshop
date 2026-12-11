#!/bin/sh
# Smoke check for the dev site, run by the "smoke" job of the pipeline.
# Passes when the page answers 200 and shows the release of this run.
# Delivery sets DELIVERY_RELEASE and DELIVERY_OUTPUTS. The pipeline sets SITE_URL.
set -u

: "${SITE_URL:?SITE_URL is not set}"
: "${DELIVERY_RELEASE:?DELIVERY_RELEASE is not set}"
timeout="${SMOKE_TIMEOUT:-60}"
body=$(mktemp)
trap 'rm -f "$body"' EXIT

echo "Checking $SITE_URL for release $DELIVERY_RELEASE"
start=$(date +%s)
while :; do
    status=$(curl -s -o "$body" -w '%{http_code}' -H 'Cache-Control: no-cache' "$SITE_URL" || echo 000)
    if [ "$status" = 200 ] && grep -q "data-release=\"$DELIVERY_RELEASE\"" "$body"; then
        break
    fi
    # A new object can take a few seconds to show up. Retry until the timeout.
    if [ $(( $(date +%s) - start )) -ge "$timeout" ]; then
        if [ "$status" != 200 ]; then
            echo "Smoke check failed: HTTP $status from $SITE_URL" >&2
        else
            echo "Smoke check failed: expected release $DELIVERY_RELEASE, the page shows another one" >&2
        fi
        exit 1
    fi
    sleep 3
done

echo "Release $DELIVERY_RELEASE is live on $SITE_URL"
if [ -n "${DELIVERY_OUTPUTS:-}" ]; then
    printf '{"checked": "%s", "release": "%s"}\n' "$SITE_URL" "$DELIVERY_RELEASE" > "$DELIVERY_OUTPUTS"
fi
