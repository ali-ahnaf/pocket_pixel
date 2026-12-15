#!/usr/bin/env bash
# Copies a SQLite dump into the booted iOS simulator as the app's database.
# Usage: scripts/restore-ios-db.sh [path/to/dump.sqlite]  (default: packages/app/mock-backup.sqlite)
# macOS only: needs Xcode's simctl and the app installed via `npm run dev:ios` (not Expo Go).
set -euo pipefail

APP=com.pocketpixel.app
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${1:-$ROOT/packages/app/mock-backup.sqlite}"

[ -f "$SRC" ] || { echo "Dump not found: $SRC" >&2; exit 1; }

xcrun simctl terminate booted "$APP" 2>/dev/null || true
DIR="$(xcrun simctl get_app_container booted "$APP" data)/Documents/SQLite"
mkdir -p "$DIR"

# Keep the current database so it can be put back by hand.
if [ -f "$DIR/pocket_pixel.db" ]; then
  cp "$DIR/pocket_pixel.db" "$DIR/pocket_pixel.db.bak"
  echo "Backed up current database to $DIR/pocket_pixel.db.bak"
fi

# Stale WAL files would be replayed on top of the new database.
rm -f "$DIR/pocket_pixel.db-wal" "$DIR/pocket_pixel.db-shm"
cp "$SRC" "$DIR/pocket_pixel.db"
echo "Restored $SRC"

xcrun simctl launch booted "$APP"
