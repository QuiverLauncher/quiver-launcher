#!/usr/bin/env bash
# `.github/cef-wallet-check.sh <AppImage>`: fails if Chromium looks for the player's wallet as Quiver starts, which on
# KDE and GNOME asks for its password (lib.rs, `secret_storage`). It runs on a session bus of its own, as on KDE, and
# reads what was sent there. Quiver's sign-in is in a file with QUIVER_DATA (secrets.rs), so any request is Chromium's.
# Needs a display.
set -euo pipefail
image=$(realpath "$1")
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
export XDG_CURRENT_DESKTOP=KDE KDE_SESSION_VERSION=6 QUIVER_DATA="$dir/data" QUIVER_USAGE_HOST=http://127.0.0.1:9 QUIVER_SKIP_UPDATES=1
status=0
dbus-run-session -- bash -c '
  stdbuf -oL dbus-monitor --session > "$1/bus.log" 2>/dev/null & monitor=$!
  sleep 1
  status=0; timeout 15 "$2" > "$1/app.log" 2>&1 || status=$?
  kill $monitor
  exit $status' _ "$dir" "$image" || status=$?
# 124: still running when the timeout stopped it.
test $status -eq 124 || { cat "$dir/app.log"; echo "::error::Quiver stopped with $status"; exit 1; }
# Something was read, so finding no request means something.
grep -q "member=Hello" "$dir/bus.log" || { echo "::error::Nothing was seen on the session bus"; exit 1; }
if grep -E "kwallet|org\.freedesktop\.secrets|org\.freedesktop\.portal\.Secret" "$dir/bus.log" | sort | uniq -c; then
  echo "::error::Chromium looked for the player's wallet"
  exit 1
fi
echo "No wallet, Secret Service or secret portal requests in $(grep -c "^method call" "$dir/bus.log") calls"
