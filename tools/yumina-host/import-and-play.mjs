#!/usr/bin/env node
/**
 * Import a world JSON into the REAL local Yumina host through the app's own
 * import UI, start a session and open the play page in Playwright Chromium.
 *
 * Library:
 *   import { importAndPlay } from "./import-and-play.mjs";
 *   const h = await importAndPlay({ worldPath, viewport: "mobile" });
 *   // h.page   Playwright Page of the Yumina app (top document)
 *   // h.frame  Playwright Frame of the sandbox iframe running the card's UI
 *   // h.worldId, h.sessionId, h.playUrl, h.iframe (ElementHandle), h.close()
 *
 * CLI:
 *   node tools/yumina-host/import-and-play.mjs <world.json> [options]
 *     --viewport mobile|desktop|tablet|landscape|<W>x<H>   (default desktop 1280x800)
 *     --touch / --no-touch        force touch emulation (mobile presets enable it)
 *     --immersive                 open in Yumina's immersive ("theater") layout
 *     --wait <selector>           selector inside the sandbox to wait for (default "#sandbox-root > *")
 *     --wait-ms <n>               extra settle time before the screenshot (default 1500)
 *     --name <label>              screenshot label (default: world file name + viewport)
 *     --keep-id                   do not give the import a fresh world id (see below)
 *     --headed                    show the browser (needs a display)
 *
 * What "real import" means here: the script opens /app/worlds/create and puts
 * the file into the page's own <input type="file" accept=".json,.png">, i.e.
 * the "Import" button of the create screen. The app then runs
 * parseImportedFileFlexible -> migrateWorldDefinition -> editor store ->
 * saveDraft -> POST /api/worlds exactly as for a person. Nothing is posted to
 * the API by this script except: local sign-in (done by the app itself), the
 * display-mode preference, and POST /api/sessions (the call the app's Play
 * button makes).
 *
 * Fresh id: re-importing a file whose top-level `id` matches a card you already
 * own makes the app ask "update that card or keep as new?". To keep runs
 * reproducible the harness imports a temp copy with a fresh random `id` unless
 * --keep-id is given (then it answers the dialog with "keep as a new project"
 * if it can find it, and fails loudly otherwise).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { ARTIFACTS, BASE_URL } from "./config.mjs";
import { startHost } from "./start-host.mjs";

const require = createRequire(import.meta.url);

export const VIEWPORTS = {
  // iPhone 12/13/14-class logical size. Chromium emulation only: NOT Safari/WebKit, NOT a physical iPhone.
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" },
  landscape: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" },
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
};

export function resolveViewport(spec = "desktop", touch) {
  let preset;
  if (typeof spec === "object") preset = { deviceScaleFactor: 1, isMobile: false, hasTouch: false, ...spec };
  else if (VIEWPORTS[spec]) preset = { ...VIEWPORTS[spec] };
  else {
    const m = /^(\d+)x(\d+)$/.exec(spec);
    if (!m) throw new Error(`unknown viewport "${spec}" (use mobile|landscape|tablet|desktop|WxH)`);
    preset = { viewport: { width: Number(m[1]), height: Number(m[2]) }, deviceScaleFactor: 1, isMobile: false, hasTouch: false };
  }
  if (touch !== undefined) preset.hasTouch = touch;
  return preset;
}

function log(verbose, ...args) { if (verbose) console.log("[import-and-play]", ...args); }

/** JSON fetch executed inside the app page, so it carries the app's own session cookie and Origin. */
async function appFetch(page, method, url, body) {
  return page.evaluate(async ({ method, url, body }) => {
    const res = await fetch(url, {
      method, credentials: "include",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json = null;
    try { json = await res.json(); } catch { /* not json */ }
    return { status: res.status, ok: res.ok, json };
  }, { method, url, body });
}

/** Set and verify preferences.autoFullscreenOnPlay (PATCH /api/users/me, the request the dialog itself sends). */
export async function setDisplayPreference(page, immersive) {
  let last = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    last = await appFetch(page, "PATCH", "/api/users/me", { preferences: { autoFullscreenOnPlay: immersive } });
    if (last.ok) {
      const check = await appFetch(page, "GET", "/api/users/me");
      if (check.ok && check.json?.data?.preferences?.autoFullscreenOnPlay === immersive) return;
    }
    await page.waitForTimeout(500);
  }
  throw new Error(`could not set the display preference: ${last?.status} ${JSON.stringify(last?.json).slice(0, 300)}`);
}

/**
 * Import `worldPath` through the create screen's file input.
 * Resolves with the id of the world row the app created.
 */
export async function importWorldThroughUi(page, worldPath, { baseUrl = BASE_URL, keepId = false, verbose = false, timeoutMs = 60_000 } = {}) {
  let filePath = path.resolve(worldPath);
  let tmpDir = null;
  if (!keepId) {
    const json = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (json && typeof json === "object" && !Array.isArray(json) && typeof json.id === "string") {
      json.id = crypto.randomUUID();
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tlc-import-"));
      filePath = path.join(tmpDir, path.basename(worldPath));
      fs.writeFileSync(filePath, JSON.stringify(json));
    }
  }
  try {
    await page.goto(`${baseUrl}/app/worlds/create`, { waitUntil: "domcontentloaded" });
    const input = page.locator('input[type="file"][accept=".json,.png"]');
    await input.waitFor({ state: "attached", timeout: timeoutMs });
    // The create screen signs the local account in on load; wait until it has.
    await page.waitForFunction(async () => {
      try { const r = await fetch("/api/users/me", { credentials: "include" }); return r.ok; } catch { return false; }
    }, null, { timeout: timeoutMs, polling: 500 });

    const created = page.waitForResponse(
      (res) => res.request().method() === "POST" && /\/api\/worlds\/?$/.test(new URL(res.url()).pathname),
      { timeout: timeoutMs },
    );
    // Any import error is rendered inline by the picker; surface it instead of timing out.
    await input.setInputFiles(filePath);
    log(verbose, "file handed to the create screen's import input");

    const race = await Promise.race([
      created.then((res) => ({ kind: "created", res })),
      // "This is one of your cards: update it / keep as new project"
      page.getByRole("dialog").waitFor({ state: "visible", timeout: timeoutMs }).then(() => ({ kind: "dialog" })).catch(() => new Promise(() => {})),
      page.locator("text=/Unrecognized file|Import failed|This JSON is a Yumina/i").first().waitFor({ state: "visible", timeout: timeoutMs }).then(() => ({ kind: "error" })).catch(() => new Promise(() => {})),
    ]);
    let res;
    if (race.kind === "error") {
      const text = await page.locator("text=/Unrecognized file|Import failed|This JSON is a Yumina/i").first().innerText();
      throw new Error(`Yumina's importer rejected the file: ${text}`);
    } else if (race.kind === "dialog") {
      const dialogText = await page.getByRole("dialog").innerText();
      const keepNew = page.getByRole("dialog").getByRole("button", { name: /new project|new card|as new|新/i }).first();
      if (!(await keepNew.count())) throw new Error(`import opened a dialog the harness does not know how to answer:\n${dialogText}`);
      await keepNew.click();
      res = await created;
    } else {
      res = race.res;
    }
    const body = await res.json().catch(() => null);
    if (res.status() !== 201 || !body?.data?.id) {
      throw new Error(`POST /api/worlds answered ${res.status()}: ${JSON.stringify(body).slice(0, 600)}`);
    }
    log(verbose, `world created: ${body.data.id} (${body.data.name})`);
    return { worldId: body.data.id, worldRow: body.data, importedFile: filePath };
  } finally {
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** Locate the sandbox iframe on the play page and return its ElementHandle and Frame. */
export async function getSandbox(page, { timeoutMs = 60_000, waitSelector = "#sandbox-root > *" } = {}) {
  const el = await page.waitForSelector('iframe[title="Yumina Sandbox"]', { state: "attached", timeout: timeoutMs });
  const frame = await el.contentFrame();
  if (!frame) throw new Error("sandbox iframe has no content frame");
  if (waitSelector) await frame.waitForSelector(waitSelector, { state: "attached", timeout: timeoutMs });
  return { iframe: el, frame };
}

/**
 * Full flow. Options:
 *   worldPath    path to a world JSON (required unless worldId is given)
 *   worldId      reuse an already-imported world instead of importing
 *   sessionId    reuse an existing session instead of creating one
 *   viewport     "mobile" | "landscape" | "tablet" | "desktop" | "WxH" | Playwright context options
 *   touch        override touch emulation
 *   immersive    true: Yumina's immersive layout (sidebar and floating bar hidden); false (default): normal play layout
 *   waitSelector selector inside the sandbox frame to wait for
 *   ensureHost   start the host if it is not running (default true)
 *   browser      reuse a Playwright Browser
 *   onConsole    (msg, where) => void, receives console messages of page and frame
 */
export async function importAndPlay(options = {}) {
  const {
    worldPath, viewport = "desktop", touch, immersive = false, waitSelector = "#sandbox-root > *",
    ensureHost = true, baseUrl = BASE_URL, keepId = false, verbose = false, headed = false,
    timeoutMs = 60_000, onConsole,
  } = options;
  if (ensureHost) await startHost();
  const { chromium } = require("playwright");
  const ownBrowser = !options.browser;
  const browser = options.browser || await chromium.launch(headed ? { headless: false } : undefined);
  const contextOptions = resolveViewport(viewport, touch);
  // The host's TLS certificate is self-signed (see tls-proxy.mjs).
  const context = options.context || await browser.newContext({ ignoreHTTPSErrors: true, ...contextOptions });
  const page = await context.newPage();
  const consoleLog = [];
  page.on("console", (msg) => {
    const entry = { type: msg.type(), text: msg.text(), url: msg.location()?.url || "" };
    consoleLog.push(entry);
    if (onConsole) onConsole(entry);
  });
  page.on("pageerror", (err) => { consoleLog.push({ type: "pageerror", text: String(err) }); if (onConsole) onConsole({ type: "pageerror", text: String(err) }); });

  try {
    let { worldId, sessionId } = options;
    if (!worldId && !sessionId) {
      if (!worldPath) throw new Error("worldPath (or worldId / sessionId) is required");
      ({ worldId } = await importWorldThroughUi(page, worldPath, { baseUrl, keepId, verbose, timeoutMs }));
    } else {
      await page.goto(`${baseUrl}/app/worlds/create`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(async () => {
        try { const r = await fetch("/api/users/me", { credentials: "include" }); return r.ok; } catch { return false; }
      }, null, { timeout: timeoutMs, polling: 500 });
    }

    // Answer Yumina's one-time "open games full screen?" question up front, so
    // no dialog covers the card. true = immersive layout, false = normal layout.
    await setDisplayPreference(page, Boolean(immersive));

    if (!sessionId) {
      // The same request the app's Play button sends (hooks/use-play-with-language.ts).
      const created = await appFetch(page, "POST", "/api/sessions", { worldId });
      if (!created.ok || !created.json?.data?.id) {
        throw new Error(`POST /api/sessions answered ${created.status}: ${JSON.stringify(created.json).slice(0, 600)}`);
      }
      sessionId = created.json.data.id;
      log(verbose, `session created: ${sessionId}`);
    }

    const playUrl = `${baseUrl}/app/chat/${sessionId}`;
    await page.goto(playUrl, { waitUntil: "domcontentloaded" });
    const { iframe, frame } = await getSandbox(page, { timeoutMs, waitSelector });

    const handles = {
      browser, context, page, frame, iframe, worldId, sessionId, playUrl, baseUrl, consoleLog,
      contextOptions,
      /** Re-acquire the sandbox after a reload or navigation. */
      async refreshSandbox(sel = waitSelector) {
        const next = await getSandbox(page, { timeoutMs, waitSelector: sel });
        handles.iframe = next.iframe; handles.frame = next.frame;
        return next;
      },
      /** Reload the play page and re-acquire the sandbox frame. */
      async reload(sel = waitSelector) {
        await page.reload({ waitUntil: "domcontentloaded" });
        return handles.refreshSandbox(sel);
      },
      /** Bounding box of the iframe vs the viewport: how much of the screen the card gets. */
      async layout() {
        const box = await handles.iframe.boundingBox();
        const vp = page.viewportSize();
        const inner = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight, fullscreen: !!document.fullscreenElement }));
        return {
          viewport: vp, pageInner: inner, iframe: box,
          coverage: box && vp ? Math.round((box.width * box.height) / (vp.width * vp.height) * 10000) / 10000 : null,
          insets: box && vp ? { top: box.y, left: box.x, right: vp.width - (box.x + box.width), bottom: vp.height - (box.y + box.height) } : null,
        };
      },
      async screenshot(name) {
        const dir = path.join(ARTIFACTS, "screenshots");
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${name}.png`);
        await page.screenshot({ path: file });
        return file;
      },
      async close() {
        await context.close().catch(() => {});
        if (ownBrowser) await browser.close().catch(() => {});
      },
    };
    return handles;
  } catch (err) {
    try {
      const dir = path.join(ARTIFACTS, "screenshots");
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, "import-and-play-failure.png") });
    } catch { /* ignore */ }
    await context.close().catch(() => {});
    if (ownBrowser) await browser.close().catch(() => {});
    throw err;
  }
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--touch") out.touch = true;
    else if (a === "--no-touch") out.touch = false;
    else if (a === "--immersive") out.immersive = true;
    else if (a === "--keep-id") out.keepId = true;
    else if (a === "--headed") out.headed = true;
    else if (a === "--viewport") out.viewport = argv[++i];
    else if (a === "--wait") out.waitSelector = argv[++i];
    else if (a === "--wait-ms") out.waitMs = Number(argv[++i]);
    else if (a === "--name") out.name = argv[++i];
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else out._.push(a);
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = parseArgs(process.argv.slice(2));
  if (!args._[0]) {
    console.error("usage: node tools/yumina-host/import-and-play.mjs <world.json> [--viewport mobile|desktop|WxH] [--touch] [--immersive] [--wait <selector>] [--wait-ms n] [--name label]");
    process.exit(2);
  }
  const viewport = args.viewport || "desktop";
  const label = args.name || `${path.basename(args._[0], ".json")}-${viewport}${args.immersive ? "-immersive" : ""}`;
  let h;
  try {
    h = await importAndPlay({
      worldPath: args._[0], viewport, touch: args.touch, immersive: args.immersive, keepId: args.keepId,
      headed: args.headed, verbose: true, ...(args.waitSelector ? { waitSelector: args.waitSelector } : {}),
    });
    await h.page.waitForTimeout(args.waitMs ?? 1500);
    const shot = await h.screenshot(label);
    const layout = await h.layout();
    const errors = h.consoleLog.filter((m) => m.type === "pageerror" || (m.type === "error" && !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text)));
    if (h.baseUrl.startsWith("http://")) console.warn("[import-and-play] WARNING: plain http:// host; the sandbox CSP (https: only) blocks the sandbox's own scripts, so custom UIs stay blank");
    console.log(JSON.stringify({ worldId: h.worldId, sessionId: h.sessionId, playUrl: h.playUrl, screenshot: shot, layout, consoleErrors: errors.slice(0, 20) }, null, 2));
  } catch (err) {
    console.error(`[import-and-play] FAILED: ${err instanceof Error ? err.stack : err}`);
    process.exitCode = 1;
  } finally {
    if (h) await h.close();
  }
}
