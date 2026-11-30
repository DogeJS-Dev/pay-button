#!/bin/sh
# One command after changing pay-button/assets/mark.png (or .svg): rebuild both components with the new mark,
# check that the QR code still scans, and copy the bundles to the site (byte-identical).
set -e
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
SITE="${DOGEJS_SITE:-../website/site}"
cd "$ROOT/packages/pay" && npm run build && npm test
cd "$ROOT/packages/signin" && npm run build && npm test
cp "$ROOT/packages/pay/dist/pay.js" "$SITE/pay.js"
cp "$ROOT/packages/signin/dist/signin.js" "$SITE/signin.js"
node "$ROOT/packages/pay/scripts/mark.mjs" svgs "$SITE/buttons"
echo "Rebuilt pay.js and signin.js with the mark from pay-button/assets and copied them to $SITE"
