#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/android-env.sh"
BUBBLE_ADB="$BUBBLE_ANDROID_SDK/platform-tools/adb"
BUBBLE_ADB_PORT="${BUBBLE_ADB_PORT:-5038}"
BUBBLE_SERIAL=emulator-5554
BUBBLE_VERSION="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).version' "$BUBBLE_REPO/package.json")"
BUBBLE_APK="${1:-$BUBBLE_REPO/artifacts/BubblePanic-$BUBBLE_VERSION.apk}"
if [[ ! -f "$BUBBLE_APK" ]]; then
  echo 'Build the APK first: bash scripts/android-build.sh' >&2
  exit 1
fi
if [[ "$("$BUBBLE_ADB" -P "$BUBBLE_ADB_PORT" -s "$BUBBLE_SERIAL" shell getprop ro.kernel.qemu | tr -d '\r')" != '1' ]]; then
  echo 'Start the dedicated emulator first: bash scripts/android-emulator.sh' >&2
  exit 1
fi
"$BUBBLE_ADB" -P "$BUBBLE_ADB_PORT" -s "$BUBBLE_SERIAL" install -r "$BUBBLE_APK"
"$BUBBLE_ADB" -P "$BUBBLE_ADB_PORT" -s "$BUBBLE_SERIAL" shell am start -W \
  -n tw.bubblepanic.playground/.MainActivity
