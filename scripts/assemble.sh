#!/bin/bash
#
# Assemble a runnable "codex-32-shell.app" from:
#   - the official Codex x64 ChatGPT.app (Owl runtime)
#   - stock Electron 32.3.3 (last Electron that runs on macOS 10.15 Catalina)
#   - the rebuilt native addons + owl-shim.js from this folder
#
# Prereqs:
#   * Official Codex x64 DMG mounted (default: /Volumes/ChatGPT/ChatGPT.app)
#     or pass OFFICIAL_APP=/path/to/ChatGPT.app
#   * Electron 32.3.3 darwin-x64: either already extracted (ELECTRON_APP=/path/Electron.app)
#     or let this script download electron-v32.3.3-darwin-x64.zip.
#
# Usage:
#   OFFICIAL_APP=/Volumes/ChatGPT/ChatGPT.app ./scripts/assemble.sh
#   OUT=~/Applications/codex-32-shell.app ./scripts/assemble.sh
set -euo pipefail

ELECTRON_VERSION="${ELECTRON_VERSION:-32.3.3}"
PORT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${WORK:-/tmp/codex-port-build}"
OFFICIAL_APP="${OFFICIAL_APP:-/Volumes/ChatGPT/ChatGPT.app}"
OUT="${OUT:-$HOME/Applications/codex-32-shell.app}"
mkdir -p "$WORK"

[ -d "$OFFICIAL_APP" ] || { echo "official app not found: $OFFICIAL_APP"; exit 1; }

echo "== 0. Electron $ELECTRON_VERSION =="
if [ -z "${ELECTRON_APP:-}" ]; then
  ZIP="$WORK/electron-v$ELECTRON_VERSION-darwin-x64.zip"
  if [ ! -d "$WORK/Electron.app" ]; then
    [ -f "$ZIP" ] || curl -L -o "$ZIP" \
      "https://github.com/electron/electron/releases/download/v$ELECTRON_VERSION/electron-v$ELECTRON_VERSION-darwin-x64.zip"
    ( cd "$WORK" && unzip -q -o "$ZIP" )
  fi
  ELECTRON_APP="$WORK/Electron.app"
fi
[ -d "$ELECTRON_APP" ] || { echo "Electron.app not found: $ELECTRON_APP"; exit 1; }

echo "== 1. copy Electron.app -> $OUT =="
rm -rf "$OUT"
mkdir -p "$(dirname "$OUT")"
cp -R "$ELECTRON_APP" "$OUT"

echo "== 2. overlay official Resources =="
# Keep Electron's own default_app.asar + electron.icns + default lprojs; overlay the rest.
rsync -a --exclude 'default_app.asar' --exclude 'electron.icns' --exclude 'default_app' \
      "$OFFICIAL_APP/Contents/Resources/" "$OUT/Contents/Resources/"
rm -rf "$OUT/Contents/Resources/default_app"

echo "== 3. patch app.asar (optional if owl-shim.js is used) =="
node "$PORT_DIR/scripts/patch-asar.js" "$OUT/Contents/Resources/app.asar" || true

echo "== 4. drop in owl-shim.js =="
cp "$PORT_DIR/owl-shim.js" "$OUT/Contents/Resources/owl-shim.js"

echo "== 5. install rebuilt native addons =="
UNPACK="$OUT/Contents/Resources/app.asar.unpacked/node_modules"
if [ -f "$PORT_DIR/artifacts/better_sqlite3.node" ]; then
  mkdir -p "$UNPACK/better-sqlite3/build/Release"
  cp "$PORT_DIR/artifacts/better_sqlite3.node" "$UNPACK/better-sqlite3/build/Release/"
fi
if [ -f "$PORT_DIR/artifacts/pty.node" ]; then
  mkdir -p "$UNPACK/node-pty/build/Release"
  cp "$PORT_DIR/artifacts/pty.node"     "$UNPACK/node-pty/build/Release/"
  cp "$PORT_DIR/artifacts/spawn-helper" "$UNPACK/node-pty/build/Release/"
  chmod +x "$UNPACK/node-pty/build/Release/spawn-helper"
fi

echo "== 6. write run.sh =="
cat > "$OUT/run.sh" <<'EOF'
#!/bin/zsh
APP="$(cd "$(dirname "$0")" && pwd)"
export NODE_OPTIONS="--require=$APP/Contents/Resources/owl-shim.js"
exec "$APP/Contents/MacOS/Electron" "$APP/Contents/Resources/app.asar" --disable-gpu "$@"
EOF
chmod +x "$OUT/run.sh"

echo
echo "done -> $OUT"
echo "launch: $OUT/run.sh"
