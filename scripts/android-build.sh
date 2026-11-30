#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/android-env.sh"
cd "$BUBBLE_REPO"

if [[ ! -f node_modules/@capacitor/cli/bin/capacitor ]]; then
  echo 'Install web dependencies first: npm ci' >&2
  exit 1
fi
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vite/bin/vite.js build
node node_modules/@capacitor/cli/bin/capacitor sync android

# local.properties is intentionally untracked and generated for this checkout.
python3 - "$BUBBLE_ANDROID_SDK" <<'PY'
import pathlib, sys
sdk = sys.argv[1].replace('\\', '\\\\').replace(':', '\\:')
pathlib.Path('android/local.properties').write_text('sdk.dir=' + sdk + '\n')
PY
bash "$BUBBLE_REPO/scripts/android-signing.sh"
(cd android && ./gradlew --no-daemon assembleRelease)

BUBBLE_VERSION="$(node -p 'JSON.parse(require("fs").readFileSync("package.json", "utf8")).version')"
BUBBLE_APK="$BUBBLE_REPO/artifacts/BubblePanic-$BUBBLE_VERSION.apk"
mkdir -p "$BUBBLE_REPO/artifacts" "$BUBBLE_REPO/.local/android-build"
"$BUBBLE_BUILD_TOOLS/zipalign" -f -p 4 \
  android/app/build/outputs/apk/release/app-release-unsigned.apk \
  "$BUBBLE_REPO/.local/android-build/aligned.apk"
"$BUBBLE_BUILD_TOOLS/apksigner" sign \
  --v4-signing-enabled false \
  --ks "$BUBBLE_REPO/.local/signing/bubblepanic-release.p12" \
  --ks-key-alias bubblepanic \
  --ks-pass "file:$BUBBLE_REPO/.local/signing/store.pass" \
  --out "$BUBBLE_APK" "$BUBBLE_REPO/.local/android-build/aligned.apk"
"$BUBBLE_BUILD_TOOLS/apksigner" verify --verbose --print-certs "$BUBBLE_APK"
"$BUBBLE_BUILD_TOOLS/zipalign" -c -p 4 "$BUBBLE_APK"
"$BUBBLE_BUILD_TOOLS/aapt2" dump badging "$BUBBLE_APK"
(cd artifacts && shasum -a 256 "BubblePanic-$BUBBLE_VERSION.apk" > "BubblePanic-$BUBBLE_VERSION.apk.sha256")
echo "Signed APK: $BUBBLE_APK"
