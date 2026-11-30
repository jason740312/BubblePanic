#!/usr/bin/env bash
# Creates one private, local release identity. Never overwrite an existing key.
set -euo pipefail
source "$(dirname "$0")/android-env.sh"
BUBBLE_SIGNING_DIR="$BUBBLE_REPO/.local/signing"
BUBBLE_KEYSTORE="$BUBBLE_SIGNING_DIR/bubblepanic-release.p12"
BUBBLE_PASSWORD="$BUBBLE_SIGNING_DIR/store.pass"
umask 077
mkdir -p "$BUBBLE_SIGNING_DIR"
if [[ -f "$BUBBLE_KEYSTORE" && -f "$BUBBLE_PASSWORD" ]]; then
  echo 'Using the existing local release signing key.'
  exit 0
fi
if [[ -e "$BUBBLE_KEYSTORE" || -e "$BUBBLE_PASSWORD" ]]; then
  echo 'Incomplete signing backup. Restore BOTH the keystore and password file; a new key would break updates.' >&2
  exit 1
fi
openssl rand -base64 48 > "$BUBBLE_PASSWORD"
"$JAVA_HOME/bin/keytool" -genkeypair -noprompt \
  -alias bubblepanic -keyalg RSA -keysize 3072 -validity 10000 \
  -storetype PKCS12 -keystore "$BUBBLE_KEYSTORE" \
  -storepass:file "$BUBBLE_PASSWORD" -keypass:file "$BUBBLE_PASSWORD" \
  -dname 'CN=BubblePanic Release, OU=Games, O=BubblePanic, C=TW'
chmod 600 "$BUBBLE_KEYSTORE" "$BUBBLE_PASSWORD"
echo 'Created the local release key in .local/signing/. Back up this directory securely; do not commit it.'
