#!/bin/bash
#
# Rebuild the two native addons the app loads as its own modules
# (better-sqlite3, node-pty) against Electron 32 (ABI 128 / Node 20).
#
# The copies shipped inside the official app are built against the Owl runtime
# (Electron 155 / ABI 143) and will not load in stock Electron 32.
#
# Environment notes (macOS 10.15 Catalina, Apple clang 12):
#   * clang 12 does not understand -std=c++20 / -std=gnu++20 -> rewrite to c++2a/gnu++2a.
#   * system node-gyp is too old -> use node-gyp 9.4.1.
#
# Resulting files are copied to ./artifacts and can be dropped into
# app.asar.unpacked/node_modules/{better-sqlite3,node-pty}/build/Release/
set -euo pipefail

ELECTRON_VERSION="${ELECTRON_VERSION:-32.3.3}"
ARCH="${ARCH:-x64}"
PORT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${WORK:-/tmp/codex-port-natives}"
mkdir -p "$WORK"
cd "$WORK"

echo "== 1. toolchain: node-gyp 9.4.1 =="
if [ ! -x "$WORK/node_modules/.bin/node-gyp" ]; then
  npm init -y >/dev/null 2>&1 || true
  npm i node-gyp@9.4.1 --no-audit --no-fund
fi
NODEGYP="$WORK/node_modules/.bin/node-gyp"

echo "== 2. fetch sources =="
[ -f better-sqlite3-12.11.1.tgz ] || npm pack better-sqlite3@12.11.1 --silent
[ -f node-pty-1.1.0.tgz ]         || npm pack node-pty@1.1.0 --silent
rm -rf better-sqlite3 node-pty
tar xzf better-sqlite3-12.11.1.tgz && mv package better-sqlite3
tar xzf node-pty-1.1.0.tgz         && mv package node-pty

echo "== 3. source tweaks =="
# clang 12: c++20 -> c++2a
sed -i '' 's/c++20/c++2a/g' better-sqlite3/binding.gyp
# node-pty needs a modern node-addon-api
( cd node-pty && npm i node-addon-api@7.1.1 --no-audit --no-fund --silent )

echo "== 4. Electron $ELECTRON_VERSION headers =="
export npm_config_target="$ELECTRON_VERSION"
export npm_config_disturl="https://electronjs.org/headers"
export npm_config_runtime="electron"
export npm_config_arch="$ARCH"
# Fetch headers once (creates ~/Library/Caches/node-gyp/<ver>/include/node/...)
"$NODEGYP" install || true

HDR="$HOME/Library/Caches/node-gyp/$ELECTRON_VERSION/include/node/common.gypi"
if [ -f "$HDR" ]; then
  echo "   patch $HDR (gnu++20 -> gnu++2a)"
  sed -i '' 's/gnu++20/gnu++2a/g' "$HDR"
fi

echo "== 5. build better-sqlite3 =="
( cd better-sqlite3 && "$NODEGYP" rebuild )

echo "== 6. build node-pty =="
( cd node-pty && "$NODEGYP" rebuild )

echo "== 7. collect artifacts =="
mkdir -p "$PORT_DIR/artifacts"
cp better-sqlite3/build/Release/better_sqlite3.node "$PORT_DIR/artifacts/"
cp node-pty/build/Release/pty.node                      "$PORT_DIR/artifacts/"
cp node-pty/build/Release/spawn-helper                  "$PORT_DIR/artifacts/"

echo "done. artifacts in $PORT_DIR/artifacts"
