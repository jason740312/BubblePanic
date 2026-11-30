#!/usr/bin/env bash
# Source this file from another script; all writable tool state stays in the repo.
set -euo pipefail
BUBBLE_REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ -x "$BUBBLE_REPO/.tools/bin/node" ]]; then
  export PATH="$BUBBLE_REPO/.tools/bin:$PATH"
fi
if [[ -z "${JAVA_HOME:-}" ]]; then
  if [[ -x "$BUBBLE_REPO/.tools/jdk/Contents/Home/bin/java" ]]; then
    export JAVA_HOME="$BUBBLE_REPO/.tools/jdk/Contents/Home"
  elif [[ -x /usr/libexec/java_home ]]; then
    export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
  fi
fi
if [[ -z "${JAVA_HOME:-}" || ! -x "$JAVA_HOME/bin/java" ]]; then
  echo 'JDK 21 is required. Set JAVA_HOME to your JDK 21 installation.' >&2
  exit 1
fi
export PATH="$JAVA_HOME/bin:$PATH"

if [[ -n "${ANDROID_HOME:-}" ]]; then
  BUBBLE_ANDROID_SDK="$ANDROID_HOME"
elif [[ -n "${ANDROID_SDK_ROOT:-}" ]]; then
  BUBBLE_ANDROID_SDK="$ANDROID_SDK_ROOT"
elif [[ -d "$BUBBLE_REPO/.tools/android-sdk/platforms/android-36" ]]; then
  BUBBLE_ANDROID_SDK="$BUBBLE_REPO/.tools/android-sdk"
elif [[ -d "$HOME/Library/Android/sdk/platforms/android-36" ]]; then
  BUBBLE_ANDROID_SDK="$HOME/Library/Android/sdk"
else
  echo 'Android SDK API 36 and Build Tools 36.0.0 are required. Set ANDROID_HOME.' >&2
  exit 1
fi
export ANDROID_HOME="$BUBBLE_ANDROID_SDK"
export ANDROID_SDK_ROOT="$BUBBLE_ANDROID_SDK"
export ANDROID_USER_HOME="$BUBBLE_REPO/.local/android-user"
export GRADLE_USER_HOME="$BUBBLE_REPO/.tools/gradle-cache"
export npm_config_cache="$BUBBLE_REPO/.tools/npm-cache"
BUBBLE_BUILD_TOOLS="$BUBBLE_ANDROID_SDK/build-tools/36.0.0"
mkdir -p "$ANDROID_USER_HOME" "$GRADLE_USER_HOME"
if [[ ! -x "$BUBBLE_BUILD_TOOLS/apksigner" ]]; then
  echo 'Install Android SDK Build Tools 36.0.0 before building.' >&2
  exit 1
fi
