#!/usr/bin/env bash
# Starts a dedicated test tablet. It never chooses a connected physical device.
set -euo pipefail
source "$(dirname "$0")/android-env.sh"
export ANDROID_AVD_HOME="$BUBBLE_REPO/.local/avd"
export ANDROID_ADB_SERVER_PORT="${BUBBLE_ADB_PORT:-5038}"
BUBBLE_AVD_NAME=BubblePanic_API34
BUBBLE_AVD_PATH="$ANDROID_AVD_HOME/$BUBBLE_AVD_NAME.avd"
BUBBLE_IMAGE='system-images;android-34;google_apis;arm64-v8a'
if [[ ! -x "$BUBBLE_ANDROID_SDK/emulator/emulator" || ! -d "$BUBBLE_ANDROID_SDK/system-images/android-34/google_apis/arm64-v8a" ]]; then
  echo "Install emulator packages first: sdkmanager 'emulator' '$BUBBLE_IMAGE'" >&2
  exit 1
fi
if [[ ! -f "$BUBBLE_AVD_PATH/config.ini" ]]; then
  mkdir -p "$ANDROID_AVD_HOME"
  printf 'no\n' | "$BUBBLE_ANDROID_SDK/cmdline-tools/latest/bin/avdmanager" create avd \
    --name "$BUBBLE_AVD_NAME" --package "$BUBBLE_IMAGE" --path "$BUBBLE_AVD_PATH"
  python3 - "$BUBBLE_AVD_PATH/config.ini" <<'PY'
from pathlib import Path
import sys
p = Path(sys.argv[1])
props = dict(line.split('=', 1) for line in p.read_text().splitlines() if '=' in line)
props.update({'hw.lcd.width': '2400', 'hw.lcd.height': '1600', 'hw.lcd.density': '200',
              'hw.ramSize': '3072', 'hw.keyboard': 'yes', 'hw.gpu.enabled': 'yes',
              'hw.gpu.mode': 'auto', 'hw.cpu.ncore': '4', 'disk.dataPartition.size': '4G',
              'showDeviceFrame': 'no', 'skin.name': '2400x1600', 'skin.path': '2400x1600',
              'hw.initialOrientation': 'landscape'})
p.write_text('\n'.join(k+'='+v for k, v in props.items())+'\n')
PY
fi
"$BUBBLE_ANDROID_SDK/platform-tools/adb" -P "$ANDROID_ADB_SERVER_PORT" start-server
if [[ "${1:-}" == '--headless' ]]; then set -- -no-window; else set --; fi
echo 'Starting the Android 14 test tablet. Close its window to stop it.'
exec "$BUBBLE_ANDROID_SDK/emulator/emulator" -avd "$BUBBLE_AVD_NAME" \
  -no-snapshot -no-boot-anim -no-metrics -gpu "${BUBBLE_EMULATOR_GPU:-host}" -port 5554 \
  -camera-back none -camera-front none "$@"
