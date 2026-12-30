#!/usr/bin/env bash
# `.github/cef-wallet-check.sh <AppImage>`: fails if Chromium looks for the player's wallet as Quiver starts, which on
# KDE and GNOME asks for its password (lib.rs, `secret_storage`). It runs on a session bus of its own, as on KDE, and
# reads what was sent there. Quiver's sign-in is in a file with QUIVER_DATA (secrets.rs), so any request is Chromium's.
# Needs a display.
set -euo pipefail
if [ -z "${WALLET_CHECK_BUS:-}" ]; then WALLET_CHECK_BUS=1 exec dbus-run-session -- "$0" "$@"; fi
image=$(realpath "$1")
dir=$(mktemp -d)
app= monitor=
trap 'kill $app $monitor 2>/dev/null || true; wait; rm -rf "$dir"' EXIT
fail() { cat "$dir/app.log" 2>/dev/null || true; echo "::error::$1"; exit 1; }
# A signal of ours, read back: the monitor is running, and has read everything sent before it.
mark() {
  for _ in $(seq 50); do
    dbus-send --session / "quiver.check.$1"
    sleep 0.2
    if grep -q "interface=quiver.check; member=$1" "$dir/bus.log"; then return; fi
  done
  fail "dbus-monitor isn't reading the session bus"
}
stdbuf -oL dbus-monitor --session > "$dir/bus.log" & monitor=$!
mark Ready
export XDG_CURRENT_DESKTOP=KDE KDE_SESSION_VERSION=6 QUIVER_DATA="$dir/data" QUIVER_USAGE_HOST=http://127.0.0.1:9 QUIVER_SKIP_UPDATES=1
timeout 90 "$image" > "$dir/app.log" 2>&1 & app=$!
# The page saves its settings once it runs, after Chromium has looked for its key.
until [ -s "$QUIVER_DATA/settings.json" ]; do
  kill -0 $app 2>/dev/null || fail "Quiver stopped, or its page didn't run, within 90 seconds"
  sleep 0.5
done
sleep 5
kill -0 $app 2>/dev/null || fail "Quiver stopped after it started"
mark Done
status=0
asked=$(grep -E "kwallet|org\.freedesktop\.secrets|org\.freedesktop\.portal\.Secret" "$dir/bus.log") || status=$?
case $status in
  0) echo "$asked"; fail "Chromium looked for the player's wallet" ;;
  1) echo "Quiver's page ran, with no wallet, Secret Service or secret portal request on the bus" ;;
  *) fail "Couldn't read what was sent on the bus" ;;
esac
