#!/usr/bin/env bash
# Copies a SQLite dump into the running Android emulator as the app's database.
# Usage: scripts/restore-android-db.sh [path/to/dump.sqlite]  (default: packages/app/mock-backup.sqlite)
# Needs adb (on PATH or in $ANDROID_HOME/platform-tools) and a debug build installed via `npm run dev:android`,
# because `run-as` only works on debuggable apps. With several devices attached, set ANDROID_SERIAL.
set -euo pipefail

APP=com.pocketpixel.app
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${1:-$ROOT/packages/app/mock-backup.sqlite}"
TMP=/data/local/tmp/pocket_pixel.db

[ -f "$SRC" ] || { echo "Dump not found: $SRC" >&2; exit 1; }

ADB="$(command -v adb || true)"
[ -n "$ADB" ] || ADB="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
[ -x "$ADB" ] || { echo "adb not found. Add it to PATH or set ANDROID_HOME." >&2; exit 1; }

"$ADB" shell am force-stop "$APP"
"$ADB" push "$SRC" "$TMP"

# run-as starts in the app's data dir; expo-sqlite keeps databases in files/SQLite.
# The current database is kept as pocket_pixel.db.bak, and stale WAL files are removed
# so they are not replayed on top of the new database.
"$ADB" shell "run-as $APP sh -c 'mkdir -p files/SQLite \
  && { [ ! -f files/SQLite/pocket_pixel.db ] || cp files/SQLite/pocket_pixel.db files/SQLite/pocket_pixel.db.bak; } \
  && rm -f files/SQLite/pocket_pixel.db-wal files/SQLite/pocket_pixel.db-shm \
  && cp $TMP files/SQLite/pocket_pixel.db'"
"$ADB" shell rm -f "$TMP"
echo "Restored $SRC"

"$ADB" shell monkey -p "$APP" -c android.intent.category.LAUNCHER 1 >/dev/null
