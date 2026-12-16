// Yumina platform capability probe — custom UI entry file.
// Compiled by tools/probes/build-probe.mjs with the real Yumina compiler
// (compileRootComponent) and run inside the real sandbox iframe.
//
// Conventions of the platform this file relies on (see research/notes/yumina-platform.md):
//   - `React` and `useYumina` are injected globals; there are no real imports.
//   - the file must `export default function`.
//
// Results are exposed three ways: window.__probe (object), the text of
// <pre id="probe-results"> (JSON), and data-done="1" on that element when the
// asynchronous probes have finished.

type ProbeResult = Record<string, any>;

var PROBE_VERSION = 5;
var WASM_ADD = [0, 97, 115, 109, 1, 0, 0, 0, 1, 7, 1, 96, 2, 127, 127, 1, 127, 3, 2, 1, 0, 7, 7, 1, 3, 97, 100, 100, 0, 0, 10, 9, 1, 7, 0, 32, 0, 32, 1, 106, 11];

function errText(e: any): string {
  if (!e) return String(e);
  if (typeof e === "string") return e;
  return (e.name ? e.name + ": " : "") + (e.message || String(e));
}

function withTimeout(promise: any, ms: number, label: string) {
  return new Promise(function (resolve, reject) {
    var t = setTimeout(function () { reject(new Error("probe-timeout " + label + " after " + ms + "ms")); }, ms);
    Promise.resolve(promise).then(
      function (v) { clearTimeout(t); resolve(v); },
      function (e) { clearTimeout(t); reject(e); },
    );
  });
}

function sleep(ms: number) { return new Promise(function (r) { setTimeout(r, ms); }); }

function makeString(n: number, seed: string) {
  // Plain ASCII so 1 char == 1 UTF-8 byte.
  var chunk = (seed + "abcdefghijklmnopqrstuvwxyz0123456789").slice(0, 32);
  var s = "";
  while (s.length < n) s += chunk;
  return s.slice(0, n);
}

function hashString(s: string) {
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = (((h << 5) + h) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + ":" + s.length;
}

// ── synchronous probes ────────────────────────────────────────────────

function probeEnvironment(): ProbeResult {
  var w: any = window;
  var out: ProbeResult = {};
  out.userAgent = navigator.userAgent;
  out.innerWidth = window.innerWidth;
  out.innerHeight = window.innerHeight;
  out.outerWidth = window.outerWidth;
  out.outerHeight = window.outerHeight;
  out.devicePixelRatio = window.devicePixelRatio;
  out.screen = { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight };
  out.visualViewport = w.visualViewport
    ? { width: w.visualViewport.width, height: w.visualViewport.height, scale: w.visualViewport.scale, offsetTop: w.visualViewport.offsetTop }
    : null;
  out.orientation = w.screen && w.screen.orientation ? { type: w.screen.orientation.type, angle: w.screen.orientation.angle, hasLock: typeof w.screen.orientation.lock === "function" } : null;
  out.isSecureContext = w.isSecureContext;
  out.crossOriginIsolated = w.crossOriginIsolated;
  out.origin = w.origin;
  try { out.locationHref = String(w.location.href).slice(0, 200); } catch (e) { out.locationHref = "ERR " + errText(e); }
  out.locationIsSynthetic = (function () { try { return Object.prototype.toString.call(w.location) !== "[object Location]"; } catch (e) { return "ERR " + errText(e); } })();
  out.documentHidden = document.hidden;
  out.visibilityState = document.visibilityState;
  out.hasVisibilityChangeEvent = "onvisibilitychange" in document;
  out.hasFocus = document.hasFocus();
  out.hardwareConcurrency = navigator.hardwareConcurrency;
  out.deviceMemory = (navigator as any).deviceMemory;
  out.maxTouchPoints = navigator.maxTouchPoints;
  out.language = navigator.language;
  out.matchMedia = {
    pointerCoarse: matchMedia("(pointer: coarse)").matches,
    hoverNone: matchMedia("(hover: none)").matches,
    portrait: matchMedia("(orientation: portrait)").matches,
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    dark: matchMedia("(prefers-color-scheme: dark)").matches,
  };
  out.htmlClass = document.documentElement.className;
  out.metaViewport = (document.querySelector('meta[name="viewport"]') as any)?.content || null;
  out.metaCsp = (document.querySelector('meta[http-equiv="Content-Security-Policy"]') as any)?.content || null;
  return out;
}

function probeApis(): ProbeResult {
  var w: any = window;
  var d: any = document;
  var n: any = navigator;
  // Each lookup is guarded: in the sandbox some getters throw SecurityError
  // (navigator.serviceWorker, caches, cookie) instead of returning undefined.
  var checks: Record<string, () => any> = {
    PointerEvent: function () { return !!w.PointerEvent; },
    TouchEvent: function () { return !!w.TouchEvent; },
    ontouchstart: function () { return "ontouchstart" in w; },
    onpointerdown: function () { return "onpointerdown" in w; },
    setPointerCapture: function () { return typeof Element.prototype.setPointerCapture === "function"; },
    getCoalescedEvents: function () { return typeof w.PointerEvent.prototype.getCoalescedEvents === "function"; },
    KeyboardEvent: function () { return !!w.KeyboardEvent; },
    GamepadApi: function () { return typeof n.getGamepads === "function"; },
    getGamepadsCall: function () { return n.getGamepads().length; },
    vibrate: function () { return typeof n.vibrate === "function"; },
    wakeLock: function () { return !!n.wakeLock; },
    fullscreenEnabled: function () { return d.fullscreenEnabled; },
    requestFullscreen: function () { return typeof d.documentElement.requestFullscreen === "function"; },
    webkitRequestFullscreen: function () { return typeof d.documentElement.webkitRequestFullscreen === "function"; },
    pointerLock: function () { return typeof d.documentElement.requestPointerLock === "function"; },
    OffscreenCanvas: function () { return !!w.OffscreenCanvas; },
    transferControlToOffscreen: function () { return typeof HTMLCanvasElement.prototype.transferControlToOffscreen === "function"; },
    createImageBitmap: function () { return typeof w.createImageBitmap === "function"; },
    Path2D: function () { return !!w.Path2D; },
    WebAssembly: function () { return !!w.WebAssembly; },
    Worker: function () { return !!w.Worker; },
    SharedWorker: function () { return !!w.SharedWorker; },
    serviceWorker: function () { return !!n.serviceWorker; },
    SharedArrayBuffer: function () { return !!w.SharedArrayBuffer; },
    Atomics: function () { return !!w.Atomics; },
    AudioContext: function () { return !!(w.AudioContext || w.webkitAudioContext); },
    AudioWorklet: function () { return !!w.AudioWorklet; },
    requestAnimationFrame: function () { return typeof w.requestAnimationFrame === "function"; },
    requestIdleCallback: function () { return typeof w.requestIdleCallback === "function"; },
    queueMicrotask: function () { return typeof w.queueMicrotask === "function"; },
    structuredClone: function () { return typeof w.structuredClone === "function"; },
    MessageChannel: function () { return !!w.MessageChannel; },
    BroadcastChannel: function () { return !!w.BroadcastChannel; },
    ResizeObserver: function () { return !!w.ResizeObserver; },
    IntersectionObserver: function () { return !!w.IntersectionObserver; },
    CompressionStream: function () { return !!w.CompressionStream; },
    DecompressionStream: function () { return !!w.DecompressionStream; },
    TextEncoder: function () { return !!w.TextEncoder; },
    cryptoGetRandomValues: function () { return typeof w.crypto.getRandomValues === "function"; },
    cryptoRandomUUID: function () { return typeof w.crypto.randomUUID === "function"; },
    cryptoSubtle: function () { return !!w.crypto.subtle; },
    indexedDB: function () { return !!w.indexedDB; },
    caches: function () { return !!w.caches; },
    navigatorStorage: function () { return !!n.storage; },
    BigInt: function () { return typeof w.BigInt === "function"; },
    Intl: function () { return !!w.Intl; },
    WebGPU: function () { return !!n.gpu; },
    WebSocket: function () { return !!w.WebSocket; },
    EventSource: function () { return !!w.EventSource; },
    scheduler: function () { return !!w.scheduler; },
    performanceMemory: function () { return !!(performance as any).memory; },
    FontFace: function () { return !!w.FontFace; },
    documentFonts: function () { return !!d.fonts; },
    clipboard: function () { return !!n.clipboard; },
    share: function () { return typeof n.share === "function"; },
    alertIsNative: function () { return /\[native code\]/.test(Function.prototype.toString.call(w.alert)); },
    fetchIsNative: function () { return /\[native code\]/.test(Function.prototype.toString.call(w.fetch)); },
    openIsNative: function () { return /\[native code\]/.test(Function.prototype.toString.call(w.open)); },
  };
  var out: ProbeResult = { ok: true };
  Object.keys(checks).forEach(function (k) {
    try { out[k] = checks[k](); } catch (e) { out[k] = "THROWS " + errText(e); }
  });
  return out;
}

function probeCanvas2d(): ProbeResult {
  try {
    var c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    var ctx: any = c.getContext("2d");
    if (!ctx) return { ok: false, error: "getContext('2d') returned null" };
    ctx.fillStyle = "#ff0000"; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#00ff00"; ctx.fillRect(10, 10, 20, 20);
    var px = Array.prototype.slice.call(ctx.getImageData(15, 15, 1, 1).data);
    var t0 = performance.now();
    for (var i = 0; i < 20000; i++) { ctx.fillStyle = i % 2 ? "#123456" : "#654321"; ctx.fillRect((i * 7) % 250, (i * 13) % 250, 6, 6); }
    ctx.getImageData(0, 0, 1, 1);
    var ms = performance.now() - t0;
    var dataUrlLen = c.toDataURL("image/png").length;
    var desync: any = document.createElement("canvas").getContext("2d", { alpha: false, desynchronized: true } as any);
    var big = document.createElement("canvas"); big.width = 4096; big.height = 4096;
    var bigCtx: any = big.getContext("2d");
    return {
      ok: px[0] === 0 && px[1] === 255 && px[2] === 0 && px[3] === 255,
      pixel: px,
      fillRect20kMs: Math.round(ms * 100) / 100,
      toDataURLLength: dataUrlLen,
      opaqueContext: !!desync,
      canvas4096: !!bigCtx,
      imageSmoothingEnabledDefault: ctx.imageSmoothingEnabled,
    };
  } catch (e) { return { ok: false, error: errText(e) }; }
}

function probeWebgl(kind: string): ProbeResult {
  try {
    var c = document.createElement("canvas");
    var gl: any = c.getContext(kind);
    if (!gl) return { ok: false, error: "getContext('" + kind + "') returned null" };
    var dbg = gl.getExtension("WEBGL_debug_renderer_info");
    var out = {
      ok: true,
      version: gl.getParameter(gl.VERSION),
      shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      // compile a trivial shader: proves shader compilation is not blocked
      shaderCompiles: (function () {
        var s = gl.createShader(gl.VERTEX_SHADER);
        gl.shaderSource(s, "attribute vec2 p; void main(){ gl_Position = vec4(p,0.0,1.0); }");
        gl.compileShader(s);
        return !!gl.getShaderParameter(s, gl.COMPILE_STATUS);
      })(),
    };
    var lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
    return out;
  } catch (e) { return { ok: false, error: errText(e) }; }
}

function probeTimers(): ProbeResult {
  var deltas: number[] = [];
  var last = performance.now();
  var guard = 0;
  while (deltas.length < 200 && guard < 2000000) {
    var now = performance.now(); guard++;
    if (now !== last) { deltas.push(now - last); last = now; }
  }
  deltas.sort(function (a, b) { return a - b; });
  var d = new Date();
  return {
    performanceNowMinDeltaMs: deltas[0],
    performanceNowMedianDeltaMs: deltas[Math.floor(deltas.length / 2)],
    performanceTimeOrigin: performance.timeOrigin,
    dateNow: Date.now(),
    dateIso: d.toISOString(),
    timezoneOffsetMin: d.getTimezoneOffset(),
    timeZone: (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return "ERR " + errText(e); } })(),
  };
}

function probeMisc(): ProbeResult {
  var w: any = window;
  var out: ProbeResult = {};
  try { var a = new Uint32Array(4); crypto.getRandomValues(a); out.getRandomValues = { ok: a[0] !== 0 || a[1] !== 0, sample: a[0] }; } catch (e) { out.getRandomValues = { ok: false, error: errText(e) }; }
  try { out.randomUUID = { ok: true, sample: (crypto as any).randomUUID() }; } catch (e) { out.randomUUID = { ok: false, error: errText(e) }; }
  try {
    var src = { a: 1, b: [1, 2, { c: new Date(0) }], m: new Map([["k", new Uint8Array([1, 2, 3])]]) };
    var cl = w.structuredClone(src);
    out.structuredClone = { ok: cl !== src && cl.b[2].c instanceof Date && cl.m.get("k")[2] === 3 };
  } catch (e) { out.structuredClone = { ok: false, error: errText(e) }; }
  try { out.evalWorks = (0, eval)("1+2") === 3; } catch (e) { out.evalWorks = "ERR " + errText(e); }
  try { out.newFunctionWorks = new Function("return 6*7")() === 42; } catch (e) { out.newFunctionWorks = "ERR " + errText(e); }
  try { out.cookie = { read: document.cookie }; document.cookie = "probe=1"; out.cookie.afterWrite = document.cookie; } catch (e) { out.cookie = { error: errText(e) }; }
  try { out.parentAccess = { sameWindow: w.parent === w, canReadParentLocation: (function () { try { return String(w.parent.location.href); } catch (e) { return "ERR " + errText(e); } })() }; } catch (e) { out.parentAccess = { error: errText(e) }; }
  try { out.topAccess = (function () { try { return String(w.top.document.title); } catch (e) { return "ERR " + errText(e); } })(); } catch (e) { out.topAccess = "ERR " + errText(e); }
  out.globals = {
    React: typeof React,
    ReactVersion: (React as any).version,
    ReactDOM: typeof w.ReactDOM,
    useYumina: typeof useYumina,
    windowYumina: typeof w.yumina,
    Icons: typeof (typeof Icons !== "undefined" ? Icons : undefined),
    Chat: typeof (typeof Chat !== "undefined" ? Chat : undefined),
    loadThree: typeof (typeof loadThree !== "undefined" ? loadThree : undefined),
    exportsObj: typeof (typeof exports !== "undefined" ? exports : undefined),
    moduleObj: typeof (typeof module !== "undefined" ? module : undefined),
    requireFn: typeof w.require,
    process: typeof w.process,
  };
  return out;
}

function probeDirectLocalStorage(): ProbeResult {
  var w: any = window;
  var out: ProbeResult = {};
  ["localStorage", "sessionStorage"].forEach(function (name) {
    var r: ProbeResult = {};
    try {
      var s = w[name];
      r.type = Object.prototype.toString.call(s);
      r.isNativeStorage = typeof Storage !== "undefined" && s instanceof Storage;
      var key = "probe-direct-" + name;
      r.beforeWrite = s.getItem(key);
      s.setItem(key, "v" + Date.now());
      r.afterWrite = s.getItem(key);
      r.length = s.length;
      r.ok = typeof r.afterWrite === "string";
    } catch (e) { r.ok = false; r.error = errText(e); }
    out[name] = r;
  });
  return out;
}

function probeCss(root: HTMLElement | null): ProbeResult {
  var out: ProbeResult = {};
  try {
    var host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;";
    host.innerHTML =
      '<div id="p-vh" style="height:100vh;width:100vw"></div>' +
      '<div id="p-dvh" style="height:100dvh;width:100dvw"></div>' +
      '<div id="p-svh" style="height:100svh"></div>' +
      '<div id="p-lvh" style="height:100lvh"></div>' +
      '<div id="p-pct" style="position:fixed;inset:0"></div>' +
      '<div id="p-safe" style="padding-top:env(safe-area-inset-top, 0px);padding-right:env(safe-area-inset-right, 0px);padding-bottom:env(safe-area-inset-bottom, 0px);padding-left:env(safe-area-inset-left, 0px)"></div>' +
      '<div id="p-safe-probe" style="padding-top:env(safe-area-inset-top, 7px)"></div>' +
      '<button id="p-btn">b</button><h1 id="p-h1">h</h1><canvas id="p-canvas"></canvas><img id="p-img" alt=""><a id="p-a" href="#">a</a><ul id="p-ul"><li>x</li></ul>' +
      '<div id="p-tw" class="flex gap-4 p-4 bg-[#1a1a2e] text-[13px]"></div>' +
      '<div id="p-tw2" class="absolute inset-0 grid grid-cols-3 bg-red-500 w-[37px] h-dvh rounded-lg text-white font-bold opacity-50 z-50 pointer-events-none"></div>' +
      '<div id="p-ta" style="touch-action:none"></div>';
    document.body.appendChild(host);
    var q = function (id: string): any { return host.querySelector("#" + id); };
    var rect = function (id: string) { var r = q(id).getBoundingClientRect(); return { w: r.width, h: r.height }; };
    var cs = function (el: any) { return getComputedStyle(el); };
    var html0 = cs(document.documentElement);
    out.vh100 = rect("p-vh");
    out.dvh100 = rect("p-dvh");
    out.svh100 = rect("p-svh").h;
    out.lvh100 = rect("p-lvh").h;
    out.fixedInset0 = rect("p-pct");
    var safe = cs(q("p-safe"));
    out.safeAreaInsets = { top: safe.paddingTop, right: safe.paddingRight, bottom: safe.paddingBottom, left: safe.paddingLeft };
    out.safeAreaEnvSupported = cs(q("p-safe-probe")).paddingTop !== "7px";
    var b = cs(q("p-btn"));
    out.preflight = {
      buttonBackground: b.backgroundColor, buttonBorderTopWidth: b.borderTopWidth, buttonPadding: b.padding, buttonFontSize: b.fontSize, buttonCursor: b.cursor,
      h1FontSize: cs(q("p-h1")).fontSize, h1FontWeight: cs(q("p-h1")).fontWeight, h1Margin: cs(q("p-h1")).margin,
      canvasDisplay: cs(q("p-canvas")).display, imgDisplay: cs(q("p-img")).display, imgMaxWidth: cs(q("p-img")).maxWidth,
      aColor: cs(q("p-a")).color, aTextDecoration: cs(q("p-a")).textDecorationLine,
      ulListStyle: cs(q("p-ul")).listStyleType, ulPadding: cs(q("p-ul")).padding,
      boxSizing: cs(q("p-tw")).boxSizing,
    };
    var tw = cs(q("p-tw"));
    out.tailwind = { display: tw.display, gap: tw.gap, padding: tw.padding, arbitraryBg: tw.backgroundColor, arbitraryText: tw.fontSize };
    var tw2 = cs(q("p-tw2"));
    // Which utility classes exist: the sandbox ships the APP's prebuilt stylesheet, there is no JIT for card code.
    out.tailwindClassesPresent = {
      "flex": tw.display === "flex", "gap-4": tw.gap !== "normal", "p-4": tw.paddingTop !== "0px",
      "bg-[#1a1a2e] (arbitrary colour)": tw.backgroundColor === "rgb(26, 26, 46)", "text-[13px]": tw.fontSize === "13px",
      "absolute": tw2.position === "absolute", "inset-0": tw2.top === "0px", "grid": tw2.display === "grid",
      "grid-cols-3": tw2.gridTemplateColumns.split(" ").length === 3, "bg-red-500": tw2.backgroundColor !== "rgba(0, 0, 0, 0)",
      "w-[37px] (arbitrary size)": tw2.width === "37px", "h-dvh": tw2.height !== "0px" && tw2.height !== "auto",
      "rounded-lg": tw2.borderTopLeftRadius !== "0px", "text-white": tw2.color === "rgb(255, 255, 255)",
      "font-bold": tw2.fontWeight === "700", "opacity-50": tw2.opacity === "0.5", "z-50": tw2.zIndex === "50",
      "pointer-events-none": tw2.pointerEvents === "none",
    };
    out.remPx = parseFloat(html0.fontSize);
    out.touchActionNoneHonoured = cs(q("p-ta")).touchAction;
    document.body.removeChild(host);

    var html = cs(document.documentElement), body = cs(document.body);
    var sr: any = document.getElementById("sandbox-root");
    var srs = sr ? cs(sr) : null;
    out.html = { touchAction: html.touchAction, overflow: html.overflow, userSelect: html.userSelect, overscrollBehavior: html.overscrollBehavior, fontSize: html.fontSize, fontFamily: html.fontFamily.slice(0, 120), background: html.backgroundColor, color: html.color };
    out.body = { overflow: body.overflow, userSelect: body.userSelect, margin: body.margin, lineHeight: body.lineHeight };
    out.sandboxRoot = srs ? {
      exists: true, width: sr.clientWidth, height: sr.clientHeight, scrollHeight: sr.scrollHeight,
      overflowX: srs.overflowX, overflowY: srs.overflowY, userSelect: srs.userSelect, overscrollBehavior: srs.overscrollBehavior,
      position: srs.position, containerType: (srs as any).containerType,
    } : { exists: false };
    if (root) {
      var chain: any[] = [];
      var el: any = root.parentElement;
      while (el && chain.length < 12) {
        var s = cs(el);
        chain.push({ tag: el.tagName.toLowerCase(), id: el.id || undefined, cls: String(el.className || "").slice(0, 80) || undefined, w: el.clientWidth, h: el.clientHeight, pos: s.position, ov: s.overflow, display: s.display });
        el = el.parentElement;
      }
      out.ancestorChain = chain;
    }
    out.styleSheets = document.styleSheets.length;
  } catch (e) { out.error = errText(e); }
  return out;
}

// ── asynchronous probes ───────────────────────────────────────────────

function probeRaf(): any {
  return new Promise(function (resolve) {
    var frames = 0, start = performance.now(), last = start, maxGap = 0, gaps: number[] = [];
    var timeoutFallback = setTimeout(function () { resolve({ ok: false, frames: frames, error: "rAF did not complete within 6s (tab hidden or throttled)" }); }, 6000);
    function tick(now: number) {
      frames++;
      var gap = now - last; last = now;
      if (frames > 1) { gaps.push(gap); if (gap > maxGap) maxGap = gap; }
      if (now - start >= 2000) {
        clearTimeout(timeoutFallback);
        gaps.sort(function (a, b) { return a - b; });
        resolve({
          ok: true, frames: frames, durationMs: Math.round(now - start),
          fps: Math.round((frames - 1) / ((now - start) / 1000) * 100) / 100,
          medianGapMs: Math.round(gaps[Math.floor(gaps.length / 2)] * 100) / 100,
          p95GapMs: Math.round(gaps[Math.floor(gaps.length * 0.95)] * 100) / 100,
          maxGapMs: Math.round(maxGap * 100) / 100,
        });
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

async function probeWasm() {
  var out: ProbeResult = {};
  var bytes = new Uint8Array(WASM_ADD);
  try { var m = new WebAssembly.Module(bytes); var i = new WebAssembly.Instance(m, {}); out.syncCompile = { ok: (i.exports as any).add(2, 3) === 5 }; } catch (e) { out.syncCompile = { ok: false, error: errText(e) }; }
  try { var r: any = await WebAssembly.instantiate(bytes, {}); out.asyncInstantiate = { ok: r.instance.exports.add(20, 22) === 42 }; } catch (e) { out.asyncInstantiate = { ok: false, error: errText(e) }; }
  try { out.validate = WebAssembly.validate(bytes); } catch (e) { out.validate = "ERR " + errText(e); }
  try {
    // streaming needs a Response; build one from a Blob (no network involved)
    var resp = new Response(new Blob([bytes], { type: "application/wasm" }));
    var s: any = await (WebAssembly as any).instantiateStreaming(resp, {});
    out.instantiateStreamingFromBlobResponse = { ok: s.instance.exports.add(1, 1) === 2 };
  } catch (e) { out.instantiateStreamingFromBlobResponse = { ok: false, error: errText(e) }; }
  try { var mem = new WebAssembly.Memory({ initial: 256, maximum: 4096 }); mem.grow(256); out.memoryGrowTo32MB = { ok: mem.buffer.byteLength === 512 * 65536 }; } catch (e) { out.memoryGrowTo32MB = { ok: false, error: errText(e) }; }
  try { out.sharedMemory = { ok: !!new WebAssembly.Memory({ initial: 1, maximum: 2, shared: true } as any).buffer }; } catch (e) { out.sharedMemory = { ok: false, error: errText(e) }; }
  out.ok = !!(out.syncCompile.ok && out.asyncInstantiate.ok);
  return out;
}

function probeWorker(): any {
  return new Promise(function (resolve) {
    var out: ProbeResult = {};
    var src = [
      "var WASM = new Uint8Array(" + JSON.stringify(WASM_ADD) + ");",
      "self.onmessage = async function (ev) {",
      "  var r = { echo: ev.data.n * 2, receivedBufferBytes: ev.data.buf ? ev.data.buf.byteLength : -1 };",
      "  try { var m = await WebAssembly.instantiate(WASM, {}); r.wasm = m.instance.exports.add(40, 2) === 42; } catch (e) { r.wasm = 'ERR ' + e.message; }",
      "  try { var oc = new OffscreenCanvas(64, 64); var c2 = oc.getContext('2d'); c2.fillStyle = '#0f0'; c2.fillRect(0, 0, 64, 64); r.offscreen2d = c2.getImageData(1, 1, 1, 1).data[1] === 255; } catch (e) { r.offscreen2d = 'ERR ' + e.message; }",
      "  try { var og = new OffscreenCanvas(8, 8).getContext('webgl2'); r.offscreenWebgl2 = !!og; } catch (e) { r.offscreenWebgl2 = 'ERR ' + e.message; }",
      "  try { await fetch(ev.data.url); r.fetch = 'UNEXPECTED-OK'; } catch (e) { r.fetch = 'blocked: ' + e.message; }",
      "  try { importScripts(ev.data.url); r.importScripts = 'UNEXPECTED-OK'; } catch (e) { r.importScripts = 'blocked: ' + (e.name || '') + ' ' + e.message; }",
      "  r.hasIndexedDB = typeof indexedDB !== 'undefined';",
      "  r.hasSetTimeout = typeof setTimeout === 'function';",
      "  r.hasRaf = typeof requestAnimationFrame === 'function';",
      "  r.perfNow = typeof performance !== 'undefined' && typeof performance.now === 'function';",
      "  var t0 = performance.now(); var x = 0; for (var i = 0; i < 5e7; i++) { x = (x + i * i) % 1000003; } r.loop5e7Ms = Math.round(performance.now() - t0);",
      "  var back = new ArrayBuffer(1024 * 1024);",
      "  self.postMessage({ r: r, back: back }, [back]);",
      "};",
    ].join("\n");
    var worker: any = null, url = "";
    var done = false;
    var finish = function (extra: ProbeResult) {
      if (done) return; done = true;
      try { if (worker) worker.terminate(); } catch (e) { /* ignore */ }
      try { if (url) URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
      resolve(Object.assign(out, extra));
    };
    try {
      url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
      out.blobUrlPrefix = url.slice(0, 12);
      var t0 = performance.now();
      worker = new Worker(url);
      worker.onmessage = function (ev: any) {
        finish({ ok: ev.data.r.echo === 42, roundtripMs: Math.round(performance.now() - t0), transferBackBytes: ev.data.back.byteLength, inWorker: ev.data.r });
      };
      worker.onerror = function (ev: any) { finish({ ok: false, error: "worker.onerror: " + (ev && ev.message ? ev.message : "no message (likely blocked by CSP)") }); };
      var buf = new ArrayBuffer(2 * 1024 * 1024);
      worker.postMessage({ n: 21, buf: buf, url: "https://example.com/x.js" }, [buf]);
      out.transferDetachedSource = buf.byteLength === 0;
      setTimeout(function () { finish({ ok: false, error: "no reply from worker within 15s" }); }, 15000);
    } catch (e) { finish({ ok: false, error: errText(e) }); }
  });
}

async function probeDataUrlWorker() {
  // worker-src is `blob:` only; a data: URL worker should be refused.
  return new Promise(function (resolve) {
    try {
      var w = new Worker("data:text/javascript,postMessage(1)");
      var t = setTimeout(function () { try { w.terminate(); } catch (e) { /* ignore */ } resolve({ allowed: false, note: "no message within 2s" }); }, 2000);
      w.onmessage = function () { clearTimeout(t); w.terminate(); resolve({ allowed: true }); };
      w.onerror = function () { clearTimeout(t); resolve({ allowed: false, note: "onerror" }); };
    } catch (e) { resolve({ allowed: false, error: errText(e) }); }
  });
}

async function probeOffscreen() {
  var out: ProbeResult = {};
  try {
    var oc: any = new (window as any).OffscreenCanvas(128, 128);
    var c = oc.getContext("2d");
    c.fillStyle = "#00f"; c.fillRect(0, 0, 128, 128);
    out.main2d = c.getImageData(5, 5, 1, 1).data[2] === 255;
    var bmp = oc.transferToImageBitmap();
    out.transferToImageBitmap = bmp.width === 128;
    var oc2: any = new (window as any).OffscreenCanvas(16, 16); oc2.getContext("2d").fillRect(0, 0, 4, 4);
    var blob = await oc2.convertToBlob().catch(function (e: any) { return "ERR " + errText(e); });
    out.convertToBlob = typeof blob === "string" ? blob : blob.size > 0;
    out.ok = !!out.main2d;
  } catch (e) { out.ok = false; out.error = errText(e); }
  try {
    var bmp2 = await createImageBitmap(new ImageData(new Uint8ClampedArray(16), 2, 2));
    out.createImageBitmap = bmp2.width === 2;
  } catch (e) { out.createImageBitmap = "ERR " + errText(e); }
  return out;
}

async function probeAudio() {
  var out: ProbeResult = {};
  try {
    var AC: any = (window as any).AudioContext || (window as any).webkitAudioContext;
    var ctx = new AC();
    out.created = true;
    out.initialState = ctx.state;
    out.sampleRate = ctx.sampleRate;
    out.baseLatency = ctx.baseLatency;
    var osc = ctx.createOscillator(); var gain = ctx.createGain(); gain.gain.value = 0;
    osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.05);
    try { await withTimeout(ctx.resume(), 1500, "audio.resume"); out.resumeResolved = true; } catch (e) { out.resumeResolved = false; out.resumeNote = errText(e); }
    out.stateAfterResume = ctx.state;
    out.audioWorklet = !!ctx.audioWorklet;
    try {
      var OAC: any = (window as any).OfflineAudioContext;
      var off = new OAC(1, 4410, 44100); var o2 = off.createOscillator(); o2.connect(off.destination); o2.start();
      var rendered = await off.startRendering();
      out.offlineRender = rendered.length === 4410;
    } catch (e) { out.offlineRender = "ERR " + errText(e); }
    try { ctx.close(); } catch (e) { /* ignore */ }
    out.ok = true;
  } catch (e) { out.ok = false; out.error = errText(e); }
  try { var a = new Audio(); out.htmlAudioCanPlayOgg = a.canPlayType("audio/ogg; codecs=vorbis"); out.htmlAudioCanPlayMp3 = a.canPlayType("audio/mpeg"); } catch (e) { out.htmlAudio = "ERR " + errText(e); }
  return out;
}

async function probeNetwork() {
  var out: ProbeResult = {};
  var w: any = window;
  var tryFetch = async function (label: string, url: string) {
    try {
      var res: any = await withTimeout(fetch(url), 5000, "fetch " + label);
      var body = "";
      try { body = (await res.text()).slice(0, 60); } catch (e) { body = "ERR " + errText(e); }
      out[label] = { blocked: false, status: res.status, type: res.type, bodySample: body, isNativeFetch: /\[native code\]/.test(Function.prototype.toString.call(w.fetch)) };
    } catch (e) { out[label] = { blocked: true, error: errText(e) }; }
  };
  await tryFetch("fetchHttpsExternal", "https://example.com/");
  await tryFetch("fetchApiPath", "/api/health");
  await tryFetch("fetchDataUrl", "data:text/plain,hello");
  try {
    var bu = URL.createObjectURL(new Blob(["blobdata"], { type: "text/plain" }));
    await tryFetch("fetchBlobUrl", bu);
    URL.revokeObjectURL(bu);
  } catch (e) { out.fetchBlobUrl = { blocked: true, error: errText(e) }; }
  out.xhr = await new Promise(function (resolve) {
    try {
      var x = new XMLHttpRequest();
      x.open("GET", "https://example.com/");
      x.onload = function () { resolve({ blocked: false, status: x.status }); };
      x.onerror = function () { resolve({ blocked: true, note: "onerror" }); };
      x.send();
      setTimeout(function () { resolve({ blocked: true, note: "timeout" }); }, 4000);
    } catch (e) { resolve({ blocked: true, error: errText(e) }); }
  });
  out.webSocket = await new Promise(function (resolve) {
    try {
      var ws = new WebSocket("wss://example.com/");
      ws.onopen = function () { resolve({ blocked: false }); ws.close(); };
      ws.onerror = function () { resolve({ blocked: true, note: "onerror" }); };
      setTimeout(function () { resolve({ blocked: true, note: "timeout" }); }, 4000);
    } catch (e) { resolve({ blocked: true, error: errText(e) }); }
  });
  out.sendBeacon = (function () { try { return navigator.sendBeacon("https://example.com/b", "x"); } catch (e) { return "ERR " + errText(e); } })();
  out.imgDataUrl = await new Promise(function (resolve) {
    var im = new Image();
    im.onload = function () { resolve({ loaded: true, w: im.naturalWidth }); };
    im.onerror = function () { resolve({ loaded: false }); };
    im.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    setTimeout(function () { resolve({ loaded: false, note: "timeout" }); }, 3000);
  });
  out.imgBlobUrl = await new Promise(function (resolve) {
    try {
      var c = document.createElement("canvas"); c.width = 2; c.height = 2;
      c.toBlob(function (b: any) {
        if (!b) { resolve({ loaded: false, note: "toBlob null" }); return; }
        var u = URL.createObjectURL(b); var im = new Image();
        im.onload = function () { resolve({ loaded: true, w: im.naturalWidth }); URL.revokeObjectURL(u); };
        im.onerror = function () { resolve({ loaded: false }); };
        im.src = u;
      });
      setTimeout(function () { resolve({ loaded: false, note: "timeout" }); }, 3000);
    } catch (e) { resolve({ loaded: false, error: errText(e) }); }
  });
  out.dynamicImportDataUrl = await (async function () {
    try { var m: any = await withTimeout((0, eval)("import('data:text/javascript,export default 7')"), 4000, "dynamic import"); return { ok: m.default === 7 }; }
    catch (e) { return { ok: false, error: errText(e) }; }
  })();
  out.indexedDBOpen = await new Promise(function (resolve) {
    try {
      var req = w.indexedDB.open("probe-db", 1);
      req.onsuccess = function () { resolve({ ok: true }); try { req.result.close(); } catch (e) { /* ignore */ } };
      req.onerror = function () { resolve({ ok: false, error: req.error ? errText(req.error) : "onerror" }); };
      setTimeout(function () { resolve({ ok: false, note: "timeout" }); }, 3000);
    } catch (e) { resolve({ ok: false, error: errText(e) }); }
  });
  return out;
}

async function probeCompression() {
  try {
    var input = makeString(200000, "compress");
    var cs = new (window as any).CompressionStream("gzip");
    var t0 = performance.now();
    var compressed = await new Response(new Blob([input]).stream().pipeThrough(cs)).arrayBuffer();
    var ds = new (window as any).DecompressionStream("gzip");
    var back = await new Response(new Blob([compressed]).stream().pipeThrough(ds)).text();
    return { ok: back === input, inputBytes: input.length, gzipBytes: compressed.byteLength, ms: Math.round(performance.now() - t0) };
  } catch (e) { return { ok: false, error: errText(e) }; }
}

async function probeStorage(api: any, runId: string) {
  var out: ProbeResult = { sizes: {} };
  var st = api.storage;
  if (!st) return { ok: false, error: "api.storage missing" };
  try {
    var key = "probe:rt:" + runId;
    var t0 = performance.now();
    await withTimeout(st.set(key, "hello-" + runId), 12000, "storage.set");
    out.setMs = Math.round(performance.now() - t0);
    t0 = performance.now();
    var got = await withTimeout(st.get(key), 12000, "storage.get");
    out.getMs = Math.round(performance.now() - t0);
    out.roundtrip = got === "hello-" + runId;
    out.getMissing = await withTimeout(st.get("probe:never-set:" + runId), 12000, "storage.get missing");
    await withTimeout(st.remove(key), 12000, "storage.remove");
    out.afterRemove = await withTimeout(st.get(key), 12000, "storage.get after remove");
    out.nonStringValue = await (async function () {
      try { await withTimeout(st.set("probe:obj", { a: 1 } as any), 12000, "storage.set obj"); var v = await st.get("probe:obj"); await st.remove("probe:obj"); return { stored: v, typeofStored: typeof v }; }
      catch (e) { return { error: errText(e) }; }
    })();
  } catch (e) { out.error = errText(e); }
  var sizes = [["100KB", 100 * 1024], ["1MB", 1024 * 1024], ["4MB", 4 * 1024 * 1024], ["6MB", 6 * 1024 * 1024]];
  for (var i = 0; i < sizes.length; i++) {
    var label = sizes[i][0] as string, n = sizes[i][1] as number;
    var r: ProbeResult = { chars: n };
    var k = "probe:size:" + label;
    try {
      var v = makeString(n, label);
      var t1 = performance.now();
      await withTimeout(st.set(k, v), 15000, "storage.set " + label);
      r.setMs = Math.round(performance.now() - t1);
      t1 = performance.now();
      var back: any = await withTimeout(st.get(k), 15000, "storage.get " + label);
      r.getMs = Math.round(performance.now() - t1);
      r.ok = back === v;
      r.gotChars = back ? back.length : null;
    } catch (e) { r.ok = false; r.error = errText(e); }
    try { await withTimeout(st.remove(k), 12000, "storage.remove " + label); } catch (e) { r.removeError = errText(e); }
    out.sizes[label] = r;
  }
  return out;
}

async function probeSessionStorage(api: any, runId: string) {
  var out: ProbeResult = {};
  var ss = api.sessionStorage;
  if (!ss) return { ok: false, error: "api.sessionStorage missing" };
  var key = "probe.cas";
  try {
    var cur: any = await withTimeout(ss.get(key), 20000, "sessionStorage.get");
    out.initialGet = { version: cur.version, exists: cur.exists, valueType: typeof cur.value };
    var t0 = performance.now();
    var w1: any = await withTimeout(ss.set(key, { run: runId, n: 1, nested: { a: [1, 2, 3] } }, { expectedVersion: cur.version }), 20000, "sessionStorage.set");
    out.setMs = Math.round(performance.now() - t0);
    out.firstWrite = { version: w1.version, exists: w1.exists };
    out.versionIncrementsBy = w1.version - cur.version;
    t0 = performance.now();
    var g1: any = await withTimeout(ss.get(key), 20000, "sessionStorage.get 2");
    out.getMs = Math.round(performance.now() - t0);
    out.roundtrip = !!(g1.value && g1.value.run === runId && g1.value.nested.a[2] === 3);
    // stale version -> expect rejection
    try {
      var stale: any = await withTimeout(ss.set(key, { run: runId, n: "stale" }, { expectedVersion: cur.version }), 20000, "sessionStorage.set stale");
      out.staleWrite = { rejected: false, returned: stale };
    } catch (e) { out.staleWrite = { rejected: true, error: errText(e) }; }
    // missing options -> ?
    try {
      var noOpt: any = await withTimeout(ss.set(key, { run: runId, n: "no-options" }), 20000, "sessionStorage.set no options");
      out.writeWithoutExpectedVersion = { rejected: false, version: noOpt && noOpt.version };
    } catch (e) { out.writeWithoutExpectedVersion = { rejected: true, error: errText(e) }; }
    // identical re-write with the (now stale) previous version
    var g2: any = await ss.get(key);
    try {
      var w2: any = await withTimeout(ss.set(key, { run: runId, n: 2 }, { expectedVersion: g2.version }), 20000, "sessionStorage.set 3");
      out.secondWrite = { version: w2.version };
      var same: any = await withTimeout(ss.set(key, { run: runId, n: 2 }, { expectedVersion: w2.version }), 20000, "sessionStorage.set same");
      out.identicalRewriteVersion = same.version;
    } catch (e) { out.secondWrite = { error: errText(e) }; }
  } catch (e) { out.error = errText(e); }

  var sized = async function (label: string, keyName: string, chars: number) {
    var r: ProbeResult = { chars: chars };
    try {
      var cur2: any = await withTimeout(ss.get(keyName), 20000, "sessionStorage.get " + label);
      var value = { blob: makeString(chars, label + runId) };
      r.jsonBytes = JSON.stringify(value).length;
      var t1 = performance.now();
      var wr: any = await withTimeout(ss.set(keyName, value, { expectedVersion: cur2.version }), 20000, "sessionStorage.set " + label);
      r.ms = Math.round(performance.now() - t1);
      r.ok = true; r.version = wr.version;
      var back: any = await ss.get(keyName);
      r.readBackOk = !!(back.value && back.value.blob === value.blob);
    } catch (e) { r.ok = false; r.error = errText(e); }
    out[label] = r;
  };
  await sized("value30KB", "probe.size30k", 30 * 1024);
  await sized("value32KBminus", "probe.size32k", 32 * 1024 - 11); // {"blob":"…"} adds 11 bytes -> exactly 32768
  await sized("value32KBplus1", "probe.size32kplus", 32 * 1024 - 10); // 32769 bytes -> expect rejection
  await sized("value40KB", "probe.size40k", 40 * 1024);
  // string value + data: URL rule
  try {
    var c3: any = await ss.get("probe.dataurl");
    await withTimeout(ss.set("probe.dataurl", { img: "data:image/png;base64,AAAA" }, { expectedVersion: c3.version }), 20000, "sessionStorage.set dataurl");
    out.dataUrlValue = { rejected: false };
  } catch (e) { out.dataUrlValue = { rejected: true, error: errText(e) }; }
  try {
    var c4: any = await ss.get("bad key with spaces");
    out.invalidKey = { rejected: false, got: c4 };
  } catch (e) { out.invalidKey = { rejected: true, error: errText(e) }; }
  // remove
  try {
    var c5: any = await ss.get("probe.size30k");
    var rm: any = await withTimeout(ss.remove("probe.size30k", { expectedVersion: c5.version }), 20000, "sessionStorage.remove");
    var after: any = await ss.get("probe.size30k");
    out.remove = { ok: after.exists === false, versionAfterRemove: after.version, removeReturned: rm };
  } catch (e) { out.remove = { ok: false, error: errText(e) }; }
  return out;
}

// NOTE: docs/world-spec/custom-ui.md documents a `window.yumina` global, but in
// the pinned build nothing calls initYuminaGlobal(), so it is undefined. The
// only live handle is the object useYumina() returns on each render; the
// component stores the latest one here.
var liveApi: any = null;
function vars(): any { return (liveApi && liveApi.variables) || {}; }

function waitForVariable(id: string, predicate: (v: any) => boolean, ms: number): any {
  return new Promise(function (resolve) {
    var w: any = window;
    var t0 = performance.now();
    var check = function () {
      var v = vars()[id];
      if (predicate(v)) { cleanup(); resolve({ ok: true, ms: Math.round((performance.now() - t0) * 100) / 100 }); return true; }
      return false;
    };
    var off: any = null;
    var poll = setInterval(check, 2);
    var timer = setTimeout(function () { cleanup(); resolve({ ok: false, ms: ms, note: "no echo within " + ms + "ms" }); }, ms);
    var cleanup = function () { clearInterval(poll); clearTimeout(timer); if (off) try { off(); } catch (e) { /* ignore */ } };
    if (w.yumina && w.yumina.onChange) off = w.yumina.onChange(check);
    check();
  });
}

async function probeVariables(api: any, runId: string) {
  var out: ProbeResult = { jsonSizes: {} };
  var w: any = window;
  out.declaredAtStart = Object.keys(api.variables || {}).sort();
  // 1. setVariable (fire-and-forget) echo latency
  try {
    var n = Math.floor(Math.random() * 1e9);
    var p = waitForVariable("probe_num", function (v) { return v === n; }, 5000);
    api.setVariable("probe_num", n);
    out.setVariableNumberEcho = await p;
    var s = "s-" + runId;
    var p2 = waitForVariable("probe_str", function (v) { return v === s; }, 5000);
    api.setVariable("probe_str", s);
    out.setVariableStringEcho = await p2;
    var obj = { run: runId, pos: { x: 1.5, y: -2.25 }, list: [1, "two", { three: 3 }], flag: true, nil: null };
    var p3 = waitForVariable("probe_json", function (v) { return v && v.run === runId; }, 5000);
    api.setVariable("probe_json", obj);
    out.setVariableJsonEcho = await p3;
    out.setVariableJsonEqual = JSON.stringify(vars().probe_json) === JSON.stringify(obj);
    var p4 = waitForVariable("probe_bool", function (v) { return v === true; }, 5000);
    api.setVariable("probe_bool", true);
    out.setVariableBoolEcho = await p4;
    // 20 rapid writes: how long until the last value is visible
    var t0 = performance.now();
    for (var i = 0; i < 20; i++) api.setVariable("probe_num", n + 1 + i);
    var burst: any = await waitForVariable("probe_num", function (v) { return v === n + 20; }, 5000);
    out.burst20Writes = { ok: burst.ok, ms: Math.round((performance.now() - t0) * 100) / 100 };
    // undeclared variable id
    var p5 = waitForVariable("probe_undeclared", function (v) { return v === "u-" + runId; }, 3000);
    api.setVariable("probe_undeclared", "u-" + runId);
    out.undeclaredVariableEcho = await p5;
    // out-of-range number (declared min 0 / max 100 on probe_clamped)
    var p6 = waitForVariable("probe_clamped", function (v) { return typeof v === "number" && v !== 50; }, 3000);
    api.setVariable("probe_clamped", 500);
    await p6;
    out.clampedLocalValueAfterSet500 = vars().probe_clamped;
  } catch (e) { out.setVariableError = errText(e); }

  // 2. patchVariables (awaits server confirmation)
  try {
    var t1 = performance.now();
    var res = await withTimeout(api.patchVariables({ probe_num: 7, probe_str: "patched-" + runId }), 30000, "patchVariables");
    out.patchVariables = { ok: true, ms: Math.round(performance.now() - t1), returned: res === undefined ? "undefined" : res };
    out.patchVisibleImmediately = vars().probe_str === "patched-" + runId;
    if (!out.patchVisibleImmediately) out.patchEcho = await waitForVariable("probe_str", function (v) { return v === "patched-" + runId; }, 3000);
    var t2 = performance.now();
    await withTimeout(api.patchVariables({ probe_clamped: 500 }), 30000, "patchVariables clamp");
    await sleep(50);
    out.clampedServerConfirmedValue = vars().probe_clamped;
    out.patchClampMs = Math.round(performance.now() - t2);
    try { await withTimeout(api.patchVariables({ probe_num: "not-a-number" }), 30000, "patchVariables wrong type"); await sleep(50); out.wrongTypePatch = { rejected: false, valueNow: vars().probe_num, typeNow: typeof vars().probe_num }; }
    catch (e) { out.wrongTypePatch = { rejected: true, error: errText(e) }; }
    // latency distribution of small confirmed patches
    var lat: number[] = [];
    for (var j = 0; j < 8; j++) { var t3 = performance.now(); await withTimeout(api.patchVariables({ probe_num: 100 + j }), 30000, "patchVariables lat"); lat.push(Math.round(performance.now() - t3)); }
    out.patchLatenciesMs = lat;
  } catch (e) { out.patchVariables = { ok: false, error: errText(e) }; }

  // 3. JSON variable size ladder through patchVariables
  var ladder = [["10KB", 10 * 1024], ["100KB", 100 * 1024], ["500KB", 500 * 1024], ["1MB", 1024 * 1024], ["2MB", 2 * 1024 * 1024], ["4MB", 4 * 1024 * 1024], ["6MB", 6 * 1024 * 1024]];
  var lastOk = "";
  for (var k = 0; k < ladder.length; k++) {
    var label = ladder[k][0] as string, size = ladder[k][1] as number;
    var r: ProbeResult = { chars: size };
    try {
      var value = { run: runId, label: label, blob: makeString(size, label) };
      var t4 = performance.now();
      await withTimeout(api.patchVariables({ probe_big: value }), 60000, "patchVariables " + label);
      r.ms = Math.round(performance.now() - t4);
      await sleep(30);
      var now = vars().probe_big;
      r.ok = !!(now && now.label === label && now.blob && now.blob.length === size);
      if (r.ok) lastOk = label;
    } catch (e) { r.ok = false; r.error = errText(e); }
    out.jsonSizes[label] = r;
    if (!r.ok) break;
  }
  out.largestJsonAccepted = lastOk;
  // Leave a moderate marker behind for the reload-persistence check and so
  // later small writes are not slowed by a multi-MB state.
  try {
    var marker = { run: runId, label: "persist-marker", blob: makeString(100 * 1024, "persist") };
    var t5 = performance.now();
    await withTimeout(api.patchVariables({ probe_big: marker, probe_num: 4242, probe_str: "persist-" + runId, probe_json: { run: runId, kept: [1, 2, 3] } }), 60000, "patchVariables marker");
    out.markerWrite = { ok: true, ms: Math.round(performance.now() - t5), blobHash: hashString(marker.blob) };
    // cost of a small write while a 100KB json variable sits in the state
    var t6 = performance.now();
    await withTimeout(api.patchVariables({ probe_num: 4243 }), 30000, "patchVariables small with 100KB state");
    out.smallPatchWith100KBStateMs = Math.round(performance.now() - t6);
  } catch (e) { out.markerWrite = { ok: false, error: errText(e) }; }
  return out;
}

async function probePersistenceMarkers(api: any) {
  // Read what a PREVIOUS page load left behind (before this run writes anything).
  var out: ProbeResult = {};
  try { out.storage = await withTimeout(api.storage.get("probe:persist"), 12000, "storage.get persist"); } catch (e) { out.storage = "ERR " + errText(e); }
  try { var s: any = await withTimeout(api.sessionStorage.get("probe.persist"), 20000, "sessionStorage.get persist"); out.sessionStorage = { exists: s.exists, version: s.version, value: s.value }; } catch (e) { out.sessionStorage = "ERR " + errText(e); }
  var v = api.variables || {};
  out.variables = {
    probe_num: v.probe_num, probe_str: v.probe_str, probe_bool: v.probe_bool, probe_json: v.probe_json,
    probe_big: v.probe_big ? { run: v.probe_big.run, label: v.probe_big.label, blobChars: v.probe_big.blob ? v.probe_big.blob.length : 0, blobHash: v.probe_big.blob ? hashString(v.probe_big.blob) : null } : v.probe_big,
    probe_undeclared: v.probe_undeclared, probe_clamped: v.probe_clamped,
  };
  try { out.directLocalStorage = (window as any).localStorage.getItem("probe-direct-persist"); } catch (e) { out.directLocalStorage = "ERR " + errText(e); }
  return out;
}

async function writePersistenceMarkers(api: any, runId: string) {
  var out: ProbeResult = {};
  try { await withTimeout(api.storage.set("probe:persist", "storage-" + runId), 12000, "storage.set persist"); out.storage = "storage-" + runId; } catch (e) { out.storage = "ERR " + errText(e); }
  try {
    var cur: any = await api.sessionStorage.get("probe.persist");
    var wr: any = await withTimeout(api.sessionStorage.set("probe.persist", { run: runId }, { expectedVersion: cur.version }), 20000, "sessionStorage.set persist");
    out.sessionStorage = { run: runId, version: wr.version };
  } catch (e) { out.sessionStorage = "ERR " + errText(e); }
  try { (window as any).localStorage.setItem("probe-direct-persist", "direct-" + runId); out.directLocalStorage = "direct-" + runId; } catch (e) { out.directLocalStorage = "ERR " + errText(e); }
  return out;
}

async function probeHostApi(api: any) {
  var out: ProbeResult = {};
  out.apiKeys = Object.keys(api).sort();
  out.canvasMode = api.canvasMode;
  out.mode = api.mode;
  out.capabilities = api.capabilities;
  out.readOnly = api.readOnly;
  out.worldId = api.worldId;
  out.worldName = api.worldName;
  out.sessionId = api.sessionId;
  out.language = api.language;
  out.fullscreenActive = api.fullscreenActive;
  out.currentUser = api.currentUser ? { hasId: !!api.currentUser.id, name: api.currentUser.name } : api.currentUser;
  out.user = api.user;
  out.messagesCount = Array.isArray(api.messages) ? api.messages.length : null;
  out.firstMessage = Array.isArray(api.messages) && api.messages[0] ? { role: api.messages[0].role, content: String(api.messages[0].content).slice(0, 80) } : null;
  out.entriesCount = api.entries ? api.entries.length : null;
  out.isStreaming = api.isStreaming;
  out.error = api.error;
  out.selectedModel = api.selectedModel;
  out.typeofs = {
    toggleImmersive: typeof api.toggleImmersive, exitFullscreen: typeof api.exitFullscreen, isFullscreen: typeof api.isFullscreen,
    setVariable: typeof api.setVariable, patchVariables: typeof api.patchVariables, fetchAsset: typeof api.fetchAsset,
    resolveAssetUrl: typeof api.resolveAssetUrl, saveFile: typeof api.saveFile, showToast: typeof api.showToast,
    saveCheckpoint: typeof api.saveCheckpoint, injectContext: typeof api.injectContext, sendMessage: typeof api.sendMessage,
    callAi: typeof api.callAi, hostWindow: typeof api.hostWindow, backToYumina: typeof api.backToYumina,
  };
  try { out.isFullscreen = await withTimeout(api.isFullscreen(), 8000, "isFullscreen"); } catch (e) { out.isFullscreen = "ERR " + errText(e); }
  try { out.resolveAssetUrl = { assetRef: api.resolveAssetUrl("@asset:probe-missing"), plain: api.resolveAssetUrl("https://example.com/a.png"), bare: api.resolveAssetUrl("probe-missing") }; } catch (e) { out.resolveAssetUrl = "ERR " + errText(e); }
  try { var fa: any = await withTimeout(api.fetchAsset("@asset:probe-missing"), 15000, "fetchAsset"); out.fetchAssetMissing = { ok: fa.ok, error: fa.error, hasBytes: !!fa.bytes }; } catch (e) { out.fetchAssetMissing = "ERR " + errText(e); }
  try { var fu: any = await withTimeout(api.fetchAsset("https://example.com/"), 15000, "fetchAsset url"); out.fetchAssetUrl = { ok: fu.ok, error: fu.error }; } catch (e) { out.fetchAssetUrl = "ERR " + errText(e); }
  try { var cps: any = api.checkpoints; out.checkpoints = Array.isArray(cps) ? cps.length : cps; } catch (e) { out.checkpoints = "ERR " + errText(e); }
  return out;
}

// ── component ─────────────────────────────────────────────────────────

export default function ProbeApp() {
  var api: any = useYumina();
  var apiRef = React.useRef(api);
  apiRef.current = api;
  liveApi = api;
  var rootRef = React.useRef(null);
  var canvasRef = React.useRef(null);
  var started = React.useRef(false);
  var stateHook = React.useState({ version: PROBE_VERSION, status: "starting" } as ProbeResult);
  var results = stateHook[0], setResults = stateHook[1];
  var inputHook = React.useState({} as ProbeResult);
  var input = inputHook[0], setInput = inputHook[1];
  var layoutHook = React.useState({} as ProbeResult);
  var layout = layoutHook[0], setLayout = layoutHook[1];

  // Live layout (updates on resize / immersive toggle).
  React.useEffect(function () {
    var measure = function () {
      var vv: any = (window as any).visualViewport;
      var sr: any = document.getElementById("sandbox-root");
      var next = {
        innerWidth: window.innerWidth, innerHeight: window.innerHeight, dpr: window.devicePixelRatio,
        visualViewport: vv ? { w: vv.width, h: vv.height, scale: vv.scale } : null,
        sandboxRoot: sr ? { w: sr.clientWidth, h: sr.clientHeight } : null,
        fullscreenElement: !!document.fullscreenElement,
        fullscreenActive: apiRef.current.fullscreenActive,
        canvasMode: apiRef.current.canvasMode,
        hidden: document.hidden,
        at: Math.round(performance.now()),
      };
      (window as any).__probeLayout = next;
      setLayout(next);
    };
    measure();
    window.addEventListener("resize", measure);
    document.addEventListener("visibilitychange", measure);
    var iv = setInterval(measure, 500);
    return function () { window.removeEventListener("resize", measure); document.removeEventListener("visibilitychange", measure); clearInterval(iv); };
  }, []);

  // Input counters on a touch-action:none pad and on window.
  React.useEffect(function () {
    var counts: ProbeResult = { pointerdown: 0, pointermove: 0, pointerup: 0, pointercancel: 0, touchstart: 0, touchmove: 0, touchend: 0, touchcancel: 0, mousedown: 0, mousemove: 0, click: 0, wheel: 0, keydown: 0, keyup: 0, contextmenu: 0, lastKey: null, lastPointerType: null, lastPointer: null, maxTouches: 0, windowKeydown: 0, focus: 0, blur: 0, scrollOfSandboxRoot: 0 };
    (window as any).__probeInput = counts;
    var pad: any = document.getElementById("probe-pad");
    var push = function () { setInput(Object.assign({}, counts)); };
    var on = function (target: any, type: string, fn?: any) {
      var h = function (ev: any) { counts[type] = (counts[type] || 0) + 1; if (fn) fn(ev); push(); };
      target.addEventListener(type, h, { passive: false });
      return function () { target.removeEventListener(type, h); };
    };
    var offs: any[] = [];
    if (pad) {
      ["pointerdown", "pointermove", "pointerup", "pointercancel"].forEach(function (t) { offs.push(on(pad, t, function (ev: any) { counts.lastPointerType = ev.pointerType; counts.lastPointer = { x: Math.round(ev.clientX), y: Math.round(ev.clientY), pressure: ev.pressure, id: ev.pointerId }; })); });
      ["touchstart", "touchmove", "touchend", "touchcancel"].forEach(function (t) { offs.push(on(pad, t, function (ev: any) { if (ev.touches && ev.touches.length > counts.maxTouches) counts.maxTouches = ev.touches.length; })); });
      ["mousedown", "mousemove", "click", "wheel", "contextmenu"].forEach(function (t) { offs.push(on(pad, t)); });
    }
    offs.push(on(window, "keydown", function (ev: any) { counts.lastKey = { key: ev.key, code: ev.code, repeat: ev.repeat }; counts.windowKeydown++; }));
    offs.push(on(window, "keyup"));
    offs.push(on(window, "focus"));
    offs.push(on(window, "blur"));
    var sr: any = document.getElementById("sandbox-root");
    if (sr) { var sh = function () { counts.scrollOfSandboxRoot++; counts.sandboxRootScrollTop = sr.scrollTop; push(); }; sr.addEventListener("scroll", sh); offs.push(function () { sr.removeEventListener("scroll", sh); }); }
    return function () { offs.forEach(function (f) { f(); }); };
  }, []);

  // One-shot probe run.
  React.useEffect(function () {
    if (started.current) return; // React.StrictMode mounts effects twice in dev builds
    started.current = true;
    var runId = Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36);
    var acc: ProbeResult = { version: PROBE_VERSION, status: "running", runId: runId, startedAt: new Date().toISOString(), timings: {} };
    var publish = function () { (window as any).__probe = acc; setResults(Object.assign({}, acc)); };
    var step = async function (name: string, fn: any) {
      var t0 = performance.now();
      try { acc[name] = await fn(); } catch (e) { acc[name] = { ok: false, threw: errText(e) }; }
      acc.timings[name] = Math.round(performance.now() - t0);
      acc.lastStep = name;
      publish();
    };
    (async function () {
      publish();
      // The first state push from the parent can arrive after mount; wait for a real session.
      var waited = 0;
      while (waited < 15000 && !(apiRef.current.sessionId && apiRef.current.worldId)) { await sleep(100); waited += 100; }
      acc.waitedForSessionMs = waited;
      var a = function () { return apiRef.current; };
      // Test hook for the Playwright harness (frame.evaluate): the live api object.
      (window as any).__probeApi = a;
      await step("preexisting", function () { return probePersistenceMarkers(a()); });
      // Idle mode (set by the harness through api.storage): read what persisted and do nothing else,
      // so reload-durability tests are not disturbed by the probe's own writes.
      var mode = null;
      try { mode = await withTimeout(a().storage.get("probe:mode"), 8000, "storage.get mode"); } catch (e) { mode = null; }
      if (mode === "idle") { acc.status = "idle"; acc.finishedAt = new Date().toISOString(); publish(); return; }
      await step("environment", probeEnvironment);
      await step("apis", probeApis);
      await step("css", function () { return probeCss(rootRef.current); });
      await step("hostApi", function () { return probeHostApi(a()); });
      await step("canvas2d", probeCanvas2d);
      await step("webgl", function () { return probeWebgl("webgl"); });
      await step("webgl2", function () { return probeWebgl("webgl2"); });
      await step("timers", probeTimers);
      await step("misc", probeMisc);
      await step("directStorage", probeDirectLocalStorage);
      await step("raf", probeRaf);
      await step("wasm", probeWasm);
      await step("worker", probeWorker);
      await step("dataUrlWorker", probeDataUrlWorker);
      await step("offscreen", probeOffscreen);
      await step("audio", probeAudio);
      await step("compression", probeCompression);
      await step("network", probeNetwork);
      await step("storage", function () { return probeStorage(a(), runId); });
      await step("sessionStorage", function () { return probeSessionStorage(a(), runId); });
      await step("variables", function () { return probeVariables(a(), runId); });
      await step("written", function () { return writePersistenceMarkers(a(), runId); });
      await step("rafAfterLoad", probeRaf);
      acc.status = "done";
      acc.finishedAt = new Date().toISOString();
      publish();
    })();
  }, []);

  // A moving square: visual proof of a live rAF loop in screenshots.
  React.useEffect(function () {
    var c: any = canvasRef.current; if (!c) return;
    var ctx = c.getContext("2d"); var raf = 0; var t0 = performance.now();
    var draw = function (now: number) {
      var t = (now - t0) / 1000;
      ctx.fillStyle = "#101820"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = "#3ddc97"; ctx.fillRect(20 + Math.abs(Math.sin(t)) * (c.width - 60), 20, 20, 20);
      ctx.fillStyle = "#e8e2d2"; ctx.font = "12px monospace"; ctx.fillText("rAF t=" + t.toFixed(1) + "s", 8, 58);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return function () { cancelAnimationFrame(raf); };
  }, []);

  var done = results.status === "done" || results.status === "idle";
  var summary = function (key: string) {
    var v = results[key];
    if (v === undefined) return "…";
    if (v && typeof v === "object" && "ok" in v) return v.ok ? "ok" : "FAIL";
    return "done";
  };
  var keys = ["canvas2d", "webgl", "webgl2", "raf", "wasm", "worker", "offscreen", "audio", "compression", "network", "storage", "sessionStorage", "variables"];

  return (
    <div ref={rootRef} id="probe-root" style={{ minHeight: "100%", background: "#0b0f14", color: "#e8e2d2", fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12, padding: 8, boxSizing: "border-box" }}>
      <div id="probe-header" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 6 }}>
        <strong id="probe-status" data-status={results.status}>Yumina probe v{PROBE_VERSION}: {results.status}{results.lastStep ? " (" + results.lastStep + ")" : ""}</strong>
        <button id="btn-immersive" type="button" onClick={function () { api.toggleImmersive(); }} style={{ padding: "4px 8px", border: "1px solid #3ddc97", borderRadius: 4, color: "#3ddc97" }}>toggleImmersive</button>
        <button id="btn-exit-fs" type="button" onClick={function () { if (api.exitFullscreen) api.exitFullscreen(); }} style={{ padding: "4px 8px", border: "1px solid #888", borderRadius: 4 }}>exitFullscreen</button>
        <button id="btn-toast" type="button" onClick={function () { api.showToast("probe toast", "info"); }} style={{ padding: "4px 8px", border: "1px solid #888", borderRadius: 4 }}>toast</button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
        {keys.map(function (k) {
          var s = summary(k);
          return <span key={k} data-probe={k} data-result={s} style={{ padding: "2px 6px", borderRadius: 3, background: s === "ok" ? "#14532d" : s === "FAIL" ? "#7f1d1d" : "#333" }}>{k}: {s}</span>;
        })}
      </div>
      <canvas ref={canvasRef} id="probe-canvas" width={300} height={64} style={{ width: 300, height: 64, border: "1px solid #333" }} />
      <div id="probe-pad" tabIndex={0} style={{ touchAction: "none", height: 140, margin: "6px 0", border: "2px dashed #3ddc97", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", outline: "none", userSelect: "none" }}>
        input pad (touch-action: none) — pointer/touch/keys
      </div>
      <pre id="probe-input" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", margin: 0 }}>{JSON.stringify(input)}</pre>
      <pre id="probe-layout" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", margin: "6px 0" }}>{JSON.stringify(layout)}</pre>
      <pre id="probe-results" data-done={done ? "1" : "0"} style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", margin: 0, userSelect: "text" }}>{JSON.stringify(results, null, 1)}</pre>
      <div id="probe-tall" style={{ height: 1200, borderLeft: "4px solid #333", marginTop: 8, paddingLeft: 6 }}>tall filler (1200px) — proves #sandbox-root is the scroll container</div>
    </div>
  );
}
