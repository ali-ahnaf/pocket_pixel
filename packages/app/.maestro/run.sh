#!/usr/bin/env bash
# Runs the Maestro flows against the app installed on the booted iOS simulator (see README.md).
set -euo pipefail

# brew installs openjdk@17 keg-only, so macOS does not find it on its own.
if ! java -version >/dev/null 2>&1; then
  export JAVA_HOME="$(brew --prefix openjdk@17)"
  export PATH="$JAVA_HOME/bin:$PATH"
fi

cd "$(dirname "$0")"
maestro test "${@:-flows}"
