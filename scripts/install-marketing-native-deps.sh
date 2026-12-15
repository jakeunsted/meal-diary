#!/bin/sh
set -e

. "$(dirname "$0")/linux-platform.sh"

# Lockfile is often generated on macOS, so Linux optional bindings are absent.
node "$(dirname "$0")/install-platform-native-bindings.mjs"

npm run postinstall --workspace=meal-diary-marketing
