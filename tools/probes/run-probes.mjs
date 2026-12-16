#!/usr/bin/env node
/**
 * Run the platform probe world on the REAL local Yumina host in headless
 * Chromium and record the results.
 *
 *   node tools/probes/run-probes.mjs [--viewport mobile,desktop] [--no-build]
 *
 * For each viewport it:
 *   1. imports artifacts-local/probe-world.json through the app's import UI
 *      and opens the play page (tools/yumina-host/import-and-play.mjs);
 *   2. waits for the probe UI to finish and reads its JSON;
 *   3. drives real input (mouse or touch, keyboard) at the sandbox iframe;
 *   4. measures how much of the viewport the iframe gets, before and after the
 *      card calls api.toggleImmersive();
 *   5. reloads the page and reads what survived (storage / sessionStorage /
 *      variables), then opens the same session in a brand-new browser context
 *      (no cookies, no localStorage: "another device") and reads again.
 *
 * Output: artifacts-local/probe-results/<viewport>.json, screenshots in
 * artifacts-local/screenshots/, and a short summary on stdout.
 *
 * Scope of the evidence: real self-hosted Yumina OSS (pinned commit) + headless
 * Chromium. It is NOT yumina.io production and NOT a physical iPhone / Safari.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ARTIFACTS } from "../yumina-host/config.mjs";
import { importAndPlay } from "../yumina-host/import-and-play.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const viewports = opt("--viewport", "mobile,desktop").split(",").map((s) => s.trim()).filter(Boolean);
const worldFile = opt("--world", path.join(ARTIFACTS, "probe-world.json"));
const OUT_DIR = path.join(ARTIFACTS, "probe-results");
const DONE_TIMEOUT = Number(opt("--timeout-ms", 420_000));

async function waitDone(frame, label) {
  const t0 = Date.now();
  let lastStep = "";
  while (Date.now() - t0 < DONE_TIMEOUT) {
    const state = await frame.evaluate(() => ({ status: window.__probe && window.__probe.status, step: window.__probe && window.__probe.lastStep })).catch(() => null);
    if (state && state.step !== lastStep) { lastStep = state.step; console.log(`  [${label}] step: ${lastStep} (+${Math.round((Date.now() - t0) / 1000)}s)`); }
    if (state && state.status === "done") break;
    await new Promise((r) => setTimeout(r, 500));
  }
  // Read through the DOM element, as an external test would.
  const text = await frame.locator("#probe-results").innerText();
  const json = JSON.parse(text);
  if (json.status !== "done") throw new Error(`[${label}] probe did not finish within ${DONE_TIMEOUT} ms (last step: ${json.lastStep})`);
  return json;
}

const readInput = (frame) => frame.evaluate(() => JSON.parse(JSON.stringify(window.__probeInput || {})));
const readLayout = (frame) => frame.evaluate(() => JSON.parse(JSON.stringify(window.__probeLayout || {})));

async function padCenter(h) {
  const pad = h.frame.locator("#probe-pad");
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error("probe pad has no bounding box");
  return { box, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function touchSwipe(h, from, to, steps = 8) {
  const cdp = await h.context.newCDPSession(h.page);
  const point = (p) => [{ x: Math.round(p.x), y: Math.round(p.y), id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(from) });
  for (let i = 1; i <= steps; i++) {
    const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(p) });
    await h.page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await h.page.waitForTimeout(250);
}

async function twoFingerTouch(h, a, b) {
  const cdp = await h.context.newCDPSession(h.page);
  const pts = [{ x: Math.round(a.x), y: Math.round(a.y), id: 1 }, { x: Math.round(b.x), y: Math.round(b.y), id: 2 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts.map((p) => ({ ...p, x: p.x + 6 })) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await h.page.waitForTimeout(250);
}

async function driveInput(h) {
  const out = { hasTouch: Boolean(h.contextOptions.hasTouch) };
  // 1. Keys BEFORE anything in the iframe was clicked: does the iframe get them?
  const before = await readInput(h.frame);
  await h.page.keyboard.press("KeyA");
  await h.page.waitForTimeout(150);
  const afterBlindKey = await readInput(h.frame);
  out.keyBeforeFocusReachedIframe = (afterBlindKey.keydown || 0) > (before.keydown || 0);
  out.activeElementBeforeFocus = await h.page.evaluate(() => document.activeElement && document.activeElement.tagName);

  const c = await padCenter(h);
  if (out.hasTouch) {
    await h.page.touchscreen.tap(c.x, c.y);
    await h.page.waitForTimeout(200);
    out.afterTap = await readInput(h.frame);
    // drag inside the touch-action:none pad
    await touchSwipe(h, { x: c.x - 80, y: c.y - 30 }, { x: c.x + 80, y: c.y + 30 }, 10);
    out.afterSwipeOnPad = await readInput(h.frame);
    await twoFingerTouch(h, { x: c.x - 60, y: c.y }, { x: c.x + 60, y: c.y });
    out.afterTwoFinger = await readInput(h.frame);
    // vertical drag OUTSIDE the pad (plain content; html has touch-action: manipulation): expect native scroll of #sandbox-root
    const vp = h.page.viewportSize();
    const ibox = await h.iframe.boundingBox();
    const sx = ibox.x + ibox.width / 2;
    const scrollBefore = await h.frame.evaluate(() => document.getElementById("sandbox-root").scrollTop);
    await touchSwipe(h, { x: sx, y: Math.min(vp.height - 60, ibox.y + ibox.height - 60) }, { x: sx, y: Math.max(ibox.y + 80, 120) }, 12);
    await h.page.waitForTimeout(600);
    out.nativeScroll = {
      sandboxRootScrollTopBefore: scrollBefore,
      sandboxRootScrollTopAfter: await h.frame.evaluate(() => document.getElementById("sandbox-root").scrollTop),
      pageScrollY: await h.page.evaluate(() => window.scrollY),
      documentScrollTop: await h.frame.evaluate(() => document.scrollingElement ? document.scrollingElement.scrollTop : null),
    };
    await h.frame.evaluate(() => { document.getElementById("sandbox-root").scrollTop = 0; });
    await h.page.waitForTimeout(150);
  } else {
    await h.page.mouse.move(c.x - 80, c.y - 30);
    await h.page.mouse.down();
    await h.page.mouse.move(c.x, c.y, { steps: 6 });
    await h.page.mouse.move(c.x + 80, c.y + 30, { steps: 6 });
    await h.page.mouse.up();
    await h.page.waitForTimeout(200);
    out.afterMouseDrag = await readInput(h.frame);
    await h.page.mouse.wheel(0, 240);
    await h.page.waitForTimeout(400);
    out.afterWheelOnPad = await readInput(h.frame);
    out.nativeScroll = { sandboxRootScrollTopAfterWheel: await h.frame.evaluate(() => document.getElementById("sandbox-root").scrollTop) };
    await h.frame.evaluate(() => { document.getElementById("sandbox-root").scrollTop = 0; });
  }
  // 2. Keys after the pad was clicked/tapped (iframe focused).
  const c2 = await padCenter(h);
  if (out.hasTouch) await h.page.touchscreen.tap(c2.x, c2.y); else await h.page.mouse.click(c2.x, c2.y);
  await h.page.waitForTimeout(150);
  const k0 = await readInput(h.frame);
  for (const key of ["KeyW", "ArrowLeft", "Space", "Escape"]) { await h.page.keyboard.press(key); await h.page.waitForTimeout(60); }
  await h.page.keyboard.down("KeyD"); await h.page.waitForTimeout(300); await h.page.keyboard.up("KeyD");
  await h.page.waitForTimeout(150);
  const k1 = await readInput(h.frame);
  out.keysAfterFocus = { sent: 5, keydownDelta: (k1.keydown || 0) - (k0.keydown || 0), keyupDelta: (k1.keyup || 0) - (k0.keyup || 0), lastKey: k1.lastKey };
  out.activeElementAfterFocus = await h.page.evaluate(() => document.activeElement && document.activeElement.tagName);
  out.sandboxRootScrollTopAfterSpaceAndArrows = await h.frame.evaluate(() => document.getElementById("sandbox-root").scrollTop);
  // Tab: moves focus out of the card (the pad is the only focusable thing besides the buttons)?
  await h.page.keyboard.press("Tab"); await h.page.keyboard.press("Tab"); await h.page.keyboard.press("Tab"); await h.page.keyboard.press("Tab"); await h.page.keyboard.press("Tab");
  await h.page.waitForTimeout(100);
  const k2 = await readInput(h.frame);
  await h.page.keyboard.press("KeyZ");
  await h.page.waitForTimeout(100);
  const k3 = await readInput(h.frame);
  out.afterFiveTabs = { blurDelta: (k2.blur || 0) - (k1.blur || 0), keyStillReachesIframe: (k3.keydown || 0) > (k2.keydown || 0), activeElement: await h.page.evaluate(() => document.activeElement && document.activeElement.tagName) };
  await h.frame.evaluate(() => { document.getElementById("sandbox-root").scrollTop = 0; });
  out.final = k3;
  return out;
}

/** Host-page elements drawn on top of the iframe (sampled on a grid with elementFromPoint). */
async function hostOverlays(h) {
  return h.page.evaluate(() => {
    const iframe = document.querySelector('iframe[title="Yumina Sandbox"]');
    const r = iframe.getBoundingClientRect();
    const found = new Map();
    const step = 6;
    let covered = 0, total = 0;
    for (let y = r.top + 2; y < r.bottom - 1; y += step) {
      for (let x = r.left + 2; x < r.right - 1; x += step) {
        total++;
        const el = document.elementFromPoint(x, y);
        if (!el || el === iframe) continue;
        covered++;
        // climb to the outermost ancestor that is still not an ancestor of the iframe
        let top = el;
        while (top.parentElement && !top.parentElement.contains(iframe)) top = top.parentElement;
        if (!found.has(top)) found.set(top, { minX: x, minY: y, maxX: x, maxY: y });
        const b = found.get(top);
        b.minX = Math.min(b.minX, x); b.minY = Math.min(b.minY, y); b.maxX = Math.max(b.maxX, x); b.maxY = Math.max(b.maxY, y);
      }
    }
    return {
      coveredFraction: Math.round((covered / total) * 10000) / 10000,
      overlays: [...found.entries()].map(([el, b]) => {
        const br = el.getBoundingClientRect();
        return {
          tag: el.tagName.toLowerCase(), cls: String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 140),
          aria: el.getAttribute("aria-label") || (el.querySelector("[aria-label]") && el.querySelector("[aria-label]").getAttribute("aria-label")) || null,
          text: (el.innerText || "").trim().slice(0, 60),
          hitArea: { x: Math.round(b.minX - r.left), y: Math.round(b.minY - r.top), w: Math.round(b.maxX - b.minX + step), h: Math.round(b.maxY - b.minY + step) },
          rectInIframe: { x: Math.round(br.left - r.left), y: Math.round(br.top - r.top), w: Math.round(br.width), h: Math.round(br.height) },
        };
      }),
    };
  });
}

/** setVariable is fire-and-forget: how soon is it durable? Uses the probe's idle mode. */
async function quickReloadDurability(h, label) {
  const out = {};
  const waitIdle = async () => {
    await h.frame.waitForFunction(() => window.__probe && (window.__probe.status === "idle" || window.__probe.status === "done"), null, { timeout: 60_000 });
    return h.frame.evaluate(() => JSON.parse(JSON.stringify(window.__probe.preexisting)));
  };
  await h.frame.evaluate(() => window.__probeApi().storage.set("probe:mode", "idle"));
  await h.reload("#probe-results");
  await waitIdle();
  for (const delay of [0, 50, 250, 1500]) {
    const value = `quick-${delay}-${Date.now().toString(36)}`;
    await h.frame.evaluate((v) => { window.__probeApi().setVariable("probe_str", v); }, value);
    if (delay) await h.page.waitForTimeout(delay);
    await h.reload("#probe-results");
    const pre = await waitIdle();
    out[`setVariable_then_reload_after_${delay}ms`] = { wrote: value, readAfterReload: pre.variables.probe_str, durable: pre.variables.probe_str === value };
  }
  {
    const value = `patched-${Date.now().toString(36)}`;
    await h.frame.evaluate((v) => window.__probeApi().patchVariables({ probe_str: v }), value);
    await h.reload("#probe-results");
    const pre = await waitIdle();
    out.patchVariables_awaited_then_reload = { wrote: value, readAfterReload: pre.variables.probe_str, durable: pre.variables.probe_str === value };
  }
  {
    // page closed without any wait: open the session in a fresh page afterwards
    const value = `closed-${Date.now().toString(36)}`;
    await h.frame.evaluate((v) => { window.__probeApi().setVariable("probe_str", v); }, value);
    await h.page.goto("about:blank");
    await h.page.goto(h.playUrl, { waitUntil: "domcontentloaded" });
    await h.refreshSandbox("#probe-results");
    const pre = await waitIdle();
    out.setVariable_then_navigate_away_immediately = { wrote: value, readAfterReload: pre.variables.probe_str, durable: pre.variables.probe_str === value };
  }
  await h.frame.evaluate(() => window.__probeApi().storage.remove("probe:mode"));
  return out;
}

/** Compare what the server stored after the UI import with the file we built. */
async function storedWorldCheck(h, worldFile) {
  const built = JSON.parse(fs.readFileSync(worldFile, "utf8"));
  const res = await h.page.evaluate(async (id) => {
    const r = await fetch(`/api/worlds/${id}?forEdit=1`, { credentials: "include" });
    return { status: r.status, json: await r.json() };
  }, h.worldId);
  const row = res.json && res.json.data;
  const stored = row && row.schema;
  if (!stored) return { status: res.status, error: "no schema in response" };
  const rc = stored.rootComponent || {};
  return {
    status: res.status,
    row: { name: row.name, status: row.status, isPublished: row.isPublished, language: row.language, visibility: row.visibility },
    storedTopLevelKeys: Object.keys(stored).sort(),
    builtTopLevelKeys: Object.keys(built).sort(),
    idRewritten: stored.id !== built.id,
    version: stored.version,
    filesIdentical: JSON.stringify(rc.files) === JSON.stringify(built.rootComponent.files),
    entryFile: rc.entryFile,
    rootComponentKeys: Object.keys(rc).sort(),
    compiled: rc.compiled ? {
      filesHash: rc.compiled.filesHash, compilerVersion: rc.compiled.compilerVersion,
      sameHashAsBuild: rc.compiled.filesHash === built.rootComponent.compiled.filesHash,
      sameCodeAsBuild: rc.compiled.code === built.rootComponent.compiled.code,
      codeChars: rc.compiled.code.length,
    } : null,
    generatedFrom: rc.generatedFrom || null,
    variablesIdentical: JSON.stringify(stored.variables.map((v) => v.id)) === JSON.stringify(built.variables.map((v) => v.id)),
    entriesCount: (stored.entries || []).length,
    entryNames: (stored.entries || []).map((e) => `${e.role}:${e.name}`),
    editorMode: stored.editorMode,
    hasUiDoc: Boolean(stored.uiDoc),
  };
}

async function immersiveToggle(h, label) {
  const out = {};
  out.before = { host: await h.layout(), card: await readLayout(h.frame), overlays: await hostOverlays(h) };
  // A real click inside the iframe: user activation is what requestFullscreen needs.
  const btn = h.frame.locator("#btn-immersive");
  // Centre it: the host's top-centre "Show play controls" handle intercepts taps near the top edge.
  const centre = () => h.frame.evaluate(() => document.getElementById("btn-immersive").scrollIntoView({ block: "center" }));
  // Touch: try a real tap; if the host handle covers the button (landscape phone), fall back to a
  // scripted click. Touch devices only enter theater mode, which needs no user activation.
  const press = async () => {
    if (!h.contextOptions.hasTouch) return btn.click();
    try { await btn.tap({ timeout: 3000 }); } catch { out.tapInterceptedByHostHandle = true; await h.frame.evaluate(() => document.getElementById("btn-immersive").click()); }
  };
  await centre();
  await press();
  await h.page.waitForTimeout(1500);
  out.after = { host: await h.layout(), card: await readLayout(h.frame), overlays: await hostOverlays(h) };
  out.screenshot = await h.screenshot(`probe-${label}-immersive`);
  await centre();
  await press();
  await h.page.waitForTimeout(1200);
  out.afterToggleBack = { host: await h.layout(), card: await readLayout(h.frame) };
  return out;
}

function pickPersistence(r) {
  return { preexisting: r.preexisting, written: r.written, variablesMarker: r.variables && r.variables.markerWrite };
}

async function runViewport(viewport) {
  console.log(`\n=== ${viewport} ===`);
  const result = { viewport, startedAt: new Date().toISOString(), scope: "real self-hosted Yumina OSS + headless Chromium (not yumina.io production, not a physical iPhone)" };
  const h = await importAndPlay({ worldPath: worldFile, viewport, waitSelector: "#probe-results", verbose: true });
  try {
    result.worldId = h.worldId; result.sessionId = h.sessionId; result.playUrl = h.playUrl;
    result.contextOptions = h.contextOptions;
    result.userAgent = await h.page.evaluate(() => navigator.userAgent);
    result.browserVersion = h.browser.version();
    result.sandboxFrameUrl = h.frame.url();
    result.iframeAttributes = await h.iframe.evaluate((el) => ({ sandbox: el.getAttribute("sandbox"), allow: el.getAttribute("allow"), referrerpolicy: el.getAttribute("referrerpolicy"), src: el.getAttribute("src") }));
    const frameResponse = await h.page.request.get(h.frame.url());
    result.sandboxResponseHeaders = { status: frameResponse.status(), csp: frameResponse.headers()["content-security-policy"], cacheControl: frameResponse.headers()["cache-control"], acao: frameResponse.headers()["access-control-allow-origin"] };
    result.layoutInitial = await h.layout();
    result.storedWorld = await storedWorldCheck(h, worldFile);
    result.first = await waitDone(h.frame, `${viewport} first load`);
    result.layoutAfterProbes = { host: await h.layout(), card: await readLayout(h.frame) };
    result.screenshots = [await h.screenshot(`probe-${viewport}-done`)];
    result.input = await driveInput(h);
    result.screenshots.push(await h.screenshot(`probe-${viewport}-input`));
    result.immersive = await immersiveToggle(h, viewport);

    await h.page.mouse.move(5, 5).catch(() => {});
    await h.page.waitForTimeout(4000); // let the host's floating bar auto-hide
    result.overlaysAtRest = await hostOverlays(h);

    // Reload: same browser profile, same session.
    await h.reload("#probe-results");
    result.afterReload = pickPersistence(await waitDone(h.frame, `${viewport} after reload`));

    // "Another device": new context, same server session.
    const other = await importAndPlay({ sessionId: h.sessionId, viewport, waitSelector: "#probe-results", browser: h.browser });
    try {
      const r = await waitDone(other.frame, `${viewport} new context`);
      result.newContext = pickPersistence(r);
    } finally { await other.context.close(); }

    result.quickReload = await quickReloadDurability(h, viewport);

    result.consoleErrors = h.consoleLog.filter((m) => m.type === "pageerror" || (m.type === "error" && !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text))).slice(0, 60);
  } finally {
    await h.close();
  }
  result.finishedAt = new Date().toISOString();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `${viewport}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2));
  console.log(`  results: ${file}`);
  return result;
}

function summarize(r) {
  const f = r.first;
  const ok = (v) => (v && v.ok ? "ok" : "FAIL");
  const lines = [
    `viewport ${r.viewport}: iframe ${Math.round(r.layoutInitial.iframe.width)}x${Math.round(r.layoutInitial.iframe.height)} of ${r.layoutInitial.viewport.width}x${r.layoutInitial.viewport.height} (coverage ${r.layoutInitial.coverage}); immersive -> ${Math.round(r.immersive.after.host.iframe.width)}x${Math.round(r.immersive.after.host.iframe.height)} (coverage ${r.immersive.after.host.coverage})`,
    `  canvasMode=${f.hostApi.canvasMode} mode=${f.hostApi.mode} inner=${f.environment.innerWidth}x${f.environment.innerHeight} dpr=${f.environment.devicePixelRatio} secure=${f.environment.isSecureContext}`,
    `  canvas2d ${ok(f.canvas2d)} | webgl ${ok(f.webgl)} | webgl2 ${ok(f.webgl2)} | raf ${f.raf.fps} fps | wasm ${ok(f.wasm)} | worker ${ok(f.worker)} (wasm in worker: ${f.worker.inWorker && f.worker.inWorker.wasm}) | offscreen ${ok(f.offscreen)} | audio ${ok(f.audio)} (${f.audio.stateAfterResume})`,
    `  fetch https: ${f.network.fetchHttpsExternal.blocked ? "blocked" : "ALLOWED"} | xhr: ${f.network.xhr.blocked ? "blocked" : "ALLOWED"} | ws: ${f.network.webSocket.blocked ? "blocked" : "ALLOWED"} | indexedDB: ${f.network.indexedDBOpen.ok ? "ok" : "unavailable"}`,
    `  storage sizes: ${Object.entries(f.storage.sizes || {}).map(([k, v]) => `${k}=${v.ok ? "ok" : "FAIL"}`).join(" ")}`,
    `  sessionStorage: 30KB=${f.sessionStorage.value30KB && f.sessionStorage.value30KB.ok} 32768B=${f.sessionStorage.value32KBminus && f.sessionStorage.value32KBminus.ok} 32769B=${f.sessionStorage.value32KBplus1 && f.sessionStorage.value32KBplus1.ok} stale-write-rejected=${f.sessionStorage.staleWrite && f.sessionStorage.staleWrite.rejected}`,
    `  variables: echo ${f.variables.setVariableNumberEcho && f.variables.setVariableNumberEcho.ms} ms, patch latencies ${JSON.stringify(f.variables.patchLatenciesMs)}, largest json ${f.variables.largestJsonAccepted}`,
    `  reload persistence: storage=${JSON.stringify(r.afterReload.preexisting.storage)} sessionStorage=${JSON.stringify(r.afterReload.preexisting.sessionStorage && r.afterReload.preexisting.sessionStorage.exists)} probe_num=${r.afterReload.preexisting.variables.probe_num}`,
    `  new-context persistence: storage=${JSON.stringify(r.newContext.preexisting.storage)} sessionStorage=${JSON.stringify(r.newContext.preexisting.sessionStorage && r.newContext.preexisting.sessionStorage.exists)} probe_num=${r.newContext.preexisting.variables.probe_num}`,
  ];
  return lines.join("\n");
}

if (!flag("--no-build")) {
  const res = spawnSync(process.execPath, [path.join(here, "build-probe.mjs")], { stdio: "inherit" });
  if (res.status !== 0) process.exit(res.status ?? 1);
}
const all = [];
let failed = false;
for (const vp of viewports) {
  try { all.push(await runViewport(vp)); } catch (err) { failed = true; console.error(`[run-probes] ${vp} FAILED: ${err instanceof Error ? err.stack : err}`); }
}
console.log("\n===== summary (real self-hosted Yumina host, headless Chromium) =====");
for (const r of all) console.log(summarize(r));
process.exit(failed ? 1 : 0);
