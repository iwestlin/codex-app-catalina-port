# Run the official Codex / ChatGPT desktop app on macOS 10.15 Catalina

The official Codex desktop app ships its own Chromium ("Owl" runtime,
`Codex Framework.framework` = Chromium 155). That framework links
`/System/Library/Frameworks/AVFAudio.framework`, which only exists on
macOS 11 (Big Sur) and later, so the app cannot launch on Catalina.

This folder documents and reproduces a workaround: run the **official** `app.asar`
inside a **stock Electron 32.3.3** shell (Electron 32 is the last release that
supports macOS 10.15; it is Chromium 128 / Node 20 / ABI 128), plus a small
main-process shim that fakes the Owl-only APIs the app expects.

> Result: the full ChatGPT Work UI runs (chats, sidebar, composer, app-server
> connection). Native browser/computer-use and some Siri/Sparkle features stay
> disabled — see "Known non-fatal issues".

---

## Authorship / 声明

这段移植工作（分析、实验、shim、脚本与本说明）全部由 AI 自动完成：
opencode CLI 驱动大语言模型完成的端到端调试与产出，并非人工逐步编写。
请在使用/复现前自行 review 其正确性与风险。

This port (analysis, experiments, shim, scripts and this document) was produced
end-to-end by an AI assistant — the opencode CLI driving LLMs —
not hand-written by a human. Review it for correctness and risk before relying on it.

---

## Tested environment

| | |
|---|---|
| macOS | 10.15.7 (Catalina), x86_64 |
| Official app | Codex x64 DMG, `ChatGPT.app` **26.1013.40934** (`com.openai.codex`) |
| Owl runtime | `Codex Framework.framework` **155.0.8059.80** (Chromium 155) — unusable on Catalina |
| Shell | **Electron 32.3.3** (`electron-v32.3.3-darwin-x64`), Chromium 128, Node 20.18, ABI 128 |
| Toolchain | Apple clang 12, node-gyp 9.4.1, node-addon-api 7.1.1 |

Electron 32 is the maximum: Electron 33+ requires macOS 11.

---

## Contents

```
codex-catalina-port/
├── README.md                     this file
├── owl-shim.js                   main-process shim (Owl stubs, Electron 32 fixes, logging)
├── run.sh                        launcher helper
├── scripts/
│   ├── CodexLauncher             Finder launcher and macOS proxy setup
│   ├── assemble.sh               build codex-32-shell.app from official app + Electron 32
│   ├── patch-asar.js             same-length byte patch of app.asar (optional)
│   └── build-natives.sh          rebuild better-sqlite3 + node-pty for Electron 32
├── patches/
│   ├── bootstrap.old.bin         165-byte original Owl-guard string
│   ├── bootstrap.new.bin         165-byte replacement string
│   └── common.gypi               Electron 32 header file with gnu++2a patch applied
└── artifacts/                    native addons already built for Electron 32
    ├── better_sqlite3.node
    ├── pty.node
    └── spawn-helper
```

---

## Quick start

```bash
# 1. mount the official Codex x64 DMG, then:
OFFICIAL_APP=/Volumes/ChatGPT/ChatGPT.app ./scripts/assemble.sh
# (or drop the prebuilt artifacts in artifacts/ into the shell — assemble.sh does it)
# 2. if artifacts/ is empty, build them once:
./scripts/build-natives.sh

# 3. run — double-click the app in Finder, or:
open ~/Applications/codex-32-shell.app
# command-line equivalent:
~/Applications/codex-32-shell.app/run.sh
```

---

## Manual step-by-step

### 1. Get the pieces
* Official **Codex x64** DMG → mount → `ChatGPT.app`.
* **Electron 32.3.3** darwin-x64:
  `https://github.com/electron/electron/releases/download/v32.3.3/electron-v32.3.3-darwin-x64.zip`.

### 2. Build the shell
* Copy `Electron.app` → `codex-32-shell.app`.
* Copy the official app's `Contents/Resources/*` into `codex-32-shell.app/Contents/Resources/`
  (at minimum: `app.asar`, `app.asar.unpacked`, `codex-cli`, `cua_node`, `native`,
  `plugins`, `plugin-signatures`, `skills`, `tectonic`, `artifact-template-picker`,
  `owl-app.ini`, `owl-electron-app.json`, icons/`.wav`). `scripts/assemble.sh` does this.
* You do **not** need the official `MacOS/ChatGPT` binary, `Codex Framework.framework`,
  or `Sparkle.framework` — Electron 32 provides the runtime.

### 3. Patch `app.asar` (optional)
`bootstrap-*.js` contains an Owl-shell guard:

```js
if(process.versions.electron!=null && typeof y.app.showTaskManager!==`function`)
  throw Error(`Codex requires the Owl app shell; stock Electron is no longer supported.`);
```

`owl-shim.js` already defines `app.showTaskManager`, so the guard is false and the
patch is not required. If you prefer to patch anyway (or run without the shim),
`scripts/patch-asar.js` swaps that 165-byte string for an equal-length no-op
(so the 580 MB asar does not need repacking).

### 4. Rebuild native addons
`app.asar.unpacked/node_modules/{better-sqlite3,node-pty}` ship prebuilt for the Owl
runtime (ABI 143). Run `scripts/build-natives.sh` (or use the prebuilt files in
`artifacts/`) and copy the results into
`app.asar.unpacked/node_modules/<mod>/build/Release/`.

Two source tweaks are needed because of clang 12:
* `better-sqlite3/binding.gyp`: `-std=c++20` → `-std=c++2a`.
* Electron 32's downloaded `~/Library/Caches/node-gyp/32.3.3/include/node/common.gypi`:
  `gnu++20` → `gnu++2a`.

### 5. Make it launchable by icon (double-click)
A stock Electron `.app` can only get `NODE_OPTIONS` from the environment, and macOS
doesn't let you set env vars for a normal Finder launch — **except** via a wrapper
that is itself the bundle executable. `assemble.sh` installs one:

* real binary stays named `Contents/MacOS/Electron`;
* a separate `Contents/MacOS/CodexLauncher` script sets `NODE_OPTIONS` and execs it;
* `Info.plist` `CFBundleExecutable` is set to `CodexLauncher`.

> **Critical gotcha:** the real binary *must* keep the name `Electron`. Electron
> only honours `NODE_OPTIONS` when the executable is the stock `Electron` name;
> a renamed binary is treated as a "packaged app" and Electron prints
> *"Most NODE_OPTIONs are not supported in packaged apps"* and drops the shim.

Double-click the app or run its `run.sh` to use the same launcher. For a direct
launch without the wrapper's proxy setup, use

```bash
NODE_OPTIONS="--require=/path/to/owl-shim.js" \
  /path/to/codex-32-shell.app/Contents/MacOS/Electron \
  /path/to/codex-32-shell.app/Contents/Resources/app.asar --disable-gpu
```
`--disable-gpu` avoids broken ANGLE/EGL on Catalina.

---

## macOS proxy settings

`scripts/assemble.sh` copies `scripts/CodexLauncher` into `Contents/MacOS/`.
On each launch it reads `scutil --proxy`. Quit and reopen the app after changing
the system proxy. No host or port is hardcoded.

* With automatic proxy configuration (PAC) off, the launcher clears inherited
  HTTP, HTTPS and ALL proxy variables, then exports enabled manual HTTP and
  HTTPS proxies in both cases for the app server. It sets `NO_PROXY` and
  `no_proxy` from loopback addresses and the system exceptions list.
* When both proxies share an endpoint, the launcher also passes that endpoint
  and the bypass list to Chromium. Otherwise Chromium uses its system defaults.
* With PAC enabled, the launcher leaves inherited proxy variables alone.
  It does not translate PAC or SOCKS settings for the app server. Launching
  Codex CLI separately is unaffected.

---

## How it works / what had to be fixed

`owl-shim.js` is injected with `NODE_OPTIONS=--require=...`, so it runs in the
browser process **before** the app's main module. It intercepts `Module._load`
for `electron` and patches the module. The fixes that mattered:

1. **`app.isPackaged` must be true.**
   The window loader does
   `if(!app.isPackaged){ loadURL(process.env.ELECTRON_RENDERER_URL || 'http://localhost:5175/') }`.
   Running a stock shell makes `isPackaged === false`, so the main window tried to
   load a Vite **dev** URL (`localhost:5175`) → `ERR_BLOCKED_BY_CLIENT` → white
   screen. The shim forces `app.isPackaged = true`, so the window loads the bundled
   renderer `app://-/index.html` instead.

2. **`screen.isCursorScreenPointSupported`** — Owl-only. Without it the main process
   threw an uncaught `TypeError` at `createAppHost` and showed the JS-error dialog.

3. **Owl-extended `webContents` methods** — Owl adds a set of native-backed methods
   to `WebContents` (browser sidebar / computer-use / remote-hosted-PIP). The shim
   installs no-ops on each real `webContents` prototype at `web-contents-created`
   time (list in `WC_OWL`), e.g. `setAgentActive`, `setMainRpcHandler`,
   `setRemoteHostedPIPContent*`. Same technique for the Session prototype
   (`SESSION_OWL`).

4. **`--disable-gpu`** — stock Electron 32's ANGLE fails on Catalina
   (`EGL ... eglQueryDeviceAttribEXT: Bad attribute`). Software rendering is fine.

5. **Injection for icon launches** — `NODE_OPTIONS` is ignored by Electron when the
   executable isn't named `Electron` (it deduces "packaged app"). Hence the
   `CodexLauncher` wrapper + `CFBundleExecutable` trick in step 5.

6. **Workspace settings and chat** — Electron 32 fetch can return a
   `ReadableStream` whose prototype differs from the one used by the RPC
   serializer. The fallback checks the stream tag and `getReader` so the
   workspace settings response can be serialized.

7. **Detached window cleanup** — keep the original `webContents` reference
   when registering listeners. Cleanup can then remove them after the window
   closes without reading a destroyed window's `webContents` property.

The last two fixes run in `Module.prototype._compile` in memory. They target
`startup-requirements-BlaoVssN.js` and `main-CLu1A25j.js` in the tested build.
They do not require the optional bootstrap byte patch. For a new upstream
build, recheck both filenames and the matching code in `owl-shim.js`.

### Extending the shim
If a new Owl-only method shows up as `X is not a function`:
* on `app` / `BrowserWindow` / `screen` → add it in `patchElectron`;
* on a `Session` → add the name to `SESSION_OWL`;
* on `WebContents` → add the name to `WC_OWL`.

---

## Known non-fatal issues (safe to ignore)

| Message | Cause |
|---|---|
| `objc-js ... built for Mac OS X 13.3` (Ask Siri, macOS shutdown observer) | prebuilt dylib too new for Catalina's libc++ |
| `native/bare-modifier-monitor ... _CGPreflightListenEventAccess` | API absent on Catalina (double-Command appshot hotkey) |
| `native/sparkle.node ... Sparkle.framework not found` | in-app auto-update disabled |
| `browserSession.getDownloadHistory is not a function` | Owl-only Session API (download history) |
| `(0, ue.getCACertificates) is not a function` | Owl-only; cloud WebSocket CA loading skipped |

None of these stop the UI or the local app-server connection.

---

## Troubleshooting

* **Couldn’t load workspace settings** or **Object has been destroyed** in
  `disposeListeners` → after launching, check `/private/tmp/owl-shim.log` for
  `patched RPC stream types` and `patched detached window cleanup`. If either
  is missing, verify the installed shim and the upstream build before retrying.
* **White/blank window** → make sure `NODE_OPTIONS` points at `owl-shim.js` and that
  the shim logs `forced app.isPackaged=true`. Check the window isn't loading
  `localhost:5175`.
* **JS-error dialog mentioning an Owl method** → add that method to the shim (see above).
* **`NODE_MODULE_VERSION` mismatch** → the native addons weren't rebuilt; run
  `build-natives.sh` and copy into `app.asar.unpacked/.../build/Release/`.
* **`dlopen ... AVFAudio`** → you are still launching the official `ChatGPT` binary;
  launch `Contents/MacOS/Electron` from the assembled shell instead.
