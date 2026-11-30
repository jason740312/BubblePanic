#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -x "$PWD/.tools/bin/node" ]; then export PATH="$PWD/.tools/bin:$PATH"; fi
exec npm run dev -- "$@"
