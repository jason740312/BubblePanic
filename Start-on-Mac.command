#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -x "$PWD/.tools/bin/node" ]; then export PATH="$PWD/.tools/bin:$PATH"; fi
if ! command -v npm >/dev/null 2>&1; then
  echo '請先安裝 Node.js 24 LTS，然後再次開啟。'
  read -r answer
  exit 1
fi
if [ ! -d node_modules ]; then npm ci --cache .tools/npm-cache; fi
echo '彩球小樂園啟動中。關閉這個視窗即可停止。'
exec npm run dev -- --open
