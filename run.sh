#!/bin/zsh
# Launch helper for the assembled shell (also copied into the .app as run.sh).
# Usage: ./run.sh [path-to-codex-32-shell.app]
APP="${1:-$HOME/Applications/codex-32-shell.app}"
shift 2>/dev/null || true
export NODE_OPTIONS="--require=$APP/Contents/Resources/owl-shim.js"
exec "$APP/Contents/MacOS/Electron" "$APP/Contents/Resources/app.asar" --disable-gpu "$@"
