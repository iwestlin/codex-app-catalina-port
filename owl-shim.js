(function () {
  if (process.type !== "browser") return;
  var fs = require("fs");
  var LOG = "/private/tmp/owl-shim.log";
  function log(m) { try { fs.appendFileSync(LOG, "[" + new Date().toISOString() + "] " + m + "\n"); } catch (e) {} }
  fs.writeFileSync(LOG, "shim loaded pid=" + process.pid + " electron=" + process.versions.electron + "\n");
  function noop() { return undefined; }
  function short(u) { u = String(u == null ? u : u); return u.length > 200 ? u.slice(0, 200) + "...(" + u.length + ")" : u; }
  var SESSION_OWL = ["setWebsiteReportingEnabled","setPermissionPromptHandler","setOpenURLHandler","setWebContentsActivationHandler","setPreferredLanguages"];
  var WC_OWL = ["setPetWakeRequestHandler","setRemoteHostedPIPContentComputerUseCursorLocationHandler","setRemoteHostedPIPContentLayoutStateChangedHandler","setRemoteHostedPIPContentMaxDisplaySizeChangedHandler","setRemoteHostedPIPContentPetWakeRequestHandler","setRemoteHostedPIPContentShouldShowTaskHandler","setRemoteHostedPIPContentVideoFrameHandler","setRemoteHostedPIPContentVisibilityRequestHandler","setBrowserUsePIPContentClickHandler","setComputerUseWorkerMainRpcHandler","setMainRpcHandler","setNotificationHandler","setRequestHandler","setAgentActive","setBrowserUseCursor","setComputerUseCursorLocation","setMainRpcTarget","setBrowserUseNativePipeEnabled","setBrowserUseActive","setBrowserUseActiveForRoute","setRemoteHostedPIPContentActiveThreadID","setRemoteHostedPIPContentNativeVideoEnabled","setRemoteHostedPIPContentNativeVideoReady","setRemoteHostedPIPContentPlacement","setRemoteHostedPIPContentSuppressedThreadIDs","setRemoteHostedPIPContentLayoutState","setRemoteHostedPIPContentMaxDisplaySize"];
  function stub(proto, names, tag) {
    if (!proto) return;
    names.forEach(function (k) { try { if (typeof proto[k] !== "function") { proto[k] = noop; log("stub " + tag + "." + k); } } catch (e) {} });
  }
  function patchSession(sess) { try { if (sess) stub(Object.getPrototypeOf(sess), SESSION_OWL, "session"); } catch (e) { log("patchSession err " + (e && e.message)); } }
  function patchElectron(exp) {
    if (!exp || !exp.app || exp.__owlPatched) return exp;
    exp.__owlPatched = true;
    try { process.defaultApp = false; } catch (e) {}
    try {
      Object.defineProperty(exp.app, "isPackaged", { configurable: true, get: function () { return true; } });
      log("forced app.isPackaged=true defaultApp=" + process.defaultApp + " argv=" + JSON.stringify(process.argv));
    } catch (e) { log("isPackaged override err " + (e && e.message)); }
    try {
      ["beginNativeMenuTracking","endNativeMenuTracking","configureMeasurementCollection","setDebugChromePagesEnabled","setLegacyChromePolicyFallbackEnabled","setRuntimeFeatures","showTaskManager"].forEach(function (k) { if (typeof exp.app[k] !== "function") exp.app[k] = noop; });
      if (typeof exp.app.collectMeasurements !== "function") exp.app.collectMeasurements = function () { return {}; };
      if (typeof exp.app.isRuntimeFeatureEnabled !== "function") exp.app.isRuntimeFeatureEnabled = function () { return false; };
      if (exp.BrowserWindow) ["isInputShapeSupported","isSystemBackdropSupported","isAlwaysOnTopSupported"].forEach(function (k) { if (typeof exp.BrowserWindow[k] !== "function") exp.BrowserWindow[k] = function () { return false; }; });
      if (exp.WebContents && exp.WebContents.prototype) stub(exp.WebContents.prototype, WC_OWL, "webContents");
      function patchScreen() {
        try {
          var s = exp.screen;
          if (!s) return;
          if (typeof s.isCursorScreenPointSupported !== "function") { s.isCursorScreenPointSupported = function () { return true; }; log("patched screen.isCursorScreenPointSupported"); }
        } catch (e) { log("patchScreen err " + (e && e.message)); }
      }
      patchScreen();
      if (exp.dialog && !exp.dialog.__owlWrapped) {
        exp.dialog.__owlWrapped = true;
        var _smb = exp.dialog.showMessageBox.bind(exp.dialog);
        exp.dialog.showMessageBox = function (a, b) { var o = (b && typeof b === "object") ? b : a; try { log("showMessageBox msg=" + JSON.stringify(o && o.message) + " detail=" + JSON.stringify(o && o.detail)); } catch (e) {} return _smb(a, b); };
      }
      var _q = exp.app.quit.bind(exp.app); exp.app.quit = function () { log("app.quit()\n" + new Error().stack); return _q(); };
      var _x = exp.app.exit.bind(exp.app); exp.app.exit = function () { log("app.exit(" + Array.prototype.join.call(arguments, ",") + ")\n" + new Error().stack); return _x.apply(null, arguments); };
      exp.app.on("web-contents-created", function (ev, wc) {
        try {
          stub(Object.getPrototypeOf(wc), WC_OWL, "wc");
          log("web-contents-created type=" + wc.getType());
          wc.on("did-start-navigation", function (e, url) { log("did-start-navigation " + short(url)); });
          wc.on("did-navigate", function (e, url) { log("did-navigate " + short(url)); });
          wc.on("did-fail-load", function (e, code, desc, url, isMain) { log("did-fail-load code=" + code + " desc=" + desc + " url=" + short(url) + " main=" + isMain); });
          wc.on("render-process-gone", function (e, d) { log("render-process-gone " + JSON.stringify(d)); });
          wc.on("preload-error", function (e, path, err) { log("preload-error " + path + " :: " + (err && err.message)); });
          wc.on("console-message", function (e, level, message, line, source) { log("console[" + level + "] " + message + " @" + source + ":" + line); });
          wc.on("did-finish-load", function () {
            setTimeout(function () {
              try {
                wc.executeJavaScript("({t:document.title,href:location.href,len:(document.body?document.body.innerHTML.length:-1),html:(document.body?document.body.innerHTML.slice(0,400):'')})").then(function (r) { log("DOM " + JSON.stringify(r)); }).catch(function (e) { log("DOM err " + (e && e.message)); });
              } catch (e) { log("DOM probe err " + e.message); }
            }, 7000);
          });
        } catch (e) { log("wc hook err " + e.message); }
      });
      exp.app.on("session-created", patchSession);
      exp.app.on("before-quit", function () { log("event: before-quit"); });
      exp.app.whenReady().then(function () { try { patchSession(exp.session.defaultSession); } catch (e) { log("default session err " + e.message); } try { patchScreen(); } catch (e) {} });
      log("electron patched");
    } catch (e) { log("patch err " + (e && e.stack || e)); }
    return exp;
  }
  var Module = require("module");
  // Electron 32 throws when reading win.webContents from a closed window.
  // Retain the original event emitter for detached-window listener cleanup.
  var compile = Module.prototype._compile;
  Module.prototype._compile = function (source, filename) {
    if (filename === __dirname + '/app.asar/.vite/build/startup-requirements-BlaoVssN.js') {
      // Electron's fetch and Node streams can use different native prototypes.
      var streamCase = 'case ReadableStream.prototype:return`readable`;';
      if (source.includes(streamCase)) {
        var fallback = 'return e instanceof b?`rpc-target`:e instanceof Error?`error`:`unsupported`';
        source = source.replace(fallback, 'if(typeof e.getReader==="function"&&Object.prototype.toString.call(e)==="[object ReadableStream]")return`readable`;'+fallback);
        log('patched RPC stream types');
      }
    }
    if (filename === __dirname + '/app.asar/.vite/build/main-CLu1A25j.js') {
      var registration = 'e.window=t,t.once(`closed`,n),t.webContents.once(`render-process-gone`,n),t.webContents.once(`unresponsive`,n),';
      var cleanup = 'e.disposeListeners=()=>{clearTimeout(r),t.removeListener(`closed`,n),t.webContents.removeListener(`render-process-gone`,n),t.webContents.removeListener(`unresponsive`,n)}';
      if (source.includes(registration + cleanup)) {
        source = source.replace(registration + cleanup, 'const detachedContents=t.webContents;' + (registration + cleanup).replaceAll('t.webContents', 'detachedContents'));
        log('patched detached window cleanup');
      }
    }
    return compile.call(this, source, filename);
  };
  var origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    var exp;
    try { exp = origLoad.apply(this, arguments); }
    catch (err) { if (/main-CLu1A25j|bootstrap-Dn-4EbjT|early-bootstrap/.test(String(request))) log("LOAD ERROR request=" + request + " :: " + (err && err.stack || err)); throw err; }
    if (exp && (request === "electron" || request === "electron/main")) patchElectron(exp);
    return exp;
  };
})();
