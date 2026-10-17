#!/bin/zsh
# Launch helper for the assembled shell (also copied into the .app as run.sh).
# Usage: ./run.sh [path-to-codex-32-shell.app]
APP="${1:-$HOME/Applications/codex-32-shell.app}"
shift 2>/dev/null || true
exec "$APP/Contents/MacOS/CodexLauncher" "$@"
