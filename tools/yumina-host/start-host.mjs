#!/usr/bin/env node
/**
 * Start the REAL self-hosted Yumina OSS server + built app locally.
 *
 * This does what `pnpm start` (yumina-oss-reference/scripts/start.mjs) does,
 * without writing a `.env` into the reference checkout:
 *   1. build if packages/server/dist or packages/app/dist is missing
 *      (`pnpm build` with VITE_EDITION=local, YUMINA_EDITION=local);
 *   2. copy packages/app/dist -> packages/server/public (gitignored there);
 *   3. run `node dist/index.js` in packages/server with NODE_ENV=production,
 *      YUMINA_EDITION=local, the embedded PGlite database and on-disk assets
 *      under artifacts-local/yumina-host/data;
 *   4. put a self-signed TLS proxy in front (tls-proxy.mjs), because the
 *      sandbox CSP only allows https: sources — over plain http:// every
 *      custom UI stays blank. YUMINA_HOST_TLS=0 turns this off.
 *
 * Idempotent: if a healthy server already answers on the port, it exits 0.
 *
 * Usage:
 *   node tools/yumina-host/start-host.mjs            start (detached) and wait until healthy
 *   node tools/yumina-host/start-host.mjs --stop     stop the processes this script started
 *   node tools/yumina-host/start-host.mjs --status   print health
 *   node tools/yumina-host/start-host.mjs --rebuild  force `pnpm build` first
 *   node tools/yumina-host/start-host.mjs --fresh    delete the local database first (new empty install)
 *
 * Env: YUMINA_ROOT, YUMINA_HOST_PORT (3317, public), YUMINA_HOST_INNER_PORT (3318),
 *      YUMINA_HOST_BIND (127.0.0.1), YUMINA_HOST_TLS (1), YUMINA_HOST_DATA_DIR,
 *      TLC_ARTIFACTS_DIR. See config.mjs.
 */
import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  YUMINA_ROOT, HOST_DIR, HOST, PORT, SERVER_PORT, TLS, BASE_URL, INNER_URL, PID_FILE, PROXY_PID_FILE,
  LOG_FILE, PROXY_LOG_FILE, SECRET_FILE, CERT_DIR, DATA_DIR, YUMINA_PINNED_COMMIT,
} from "./config.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.join(YUMINA_ROOT, "packages", "server");
const APP_DIST = path.join(YUMINA_ROOT, "packages", "app", "dist");
const SERVER_PUBLIC = path.join(SERVER_DIR, "public");
const SERVER_ENTRY = path.join(SERVER_DIR, "dist", "index.js");

async function innerHealthy() {
  try {
    const res = await fetch(`${INNER_URL}/health`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return false;
    // Also require the local sign-in endpoint: proves it is a single-user Yumina, not some other server.
    const auth = await fetch(`${INNER_URL}/api/local-auth`, { signal: AbortSignal.timeout(3000) });
    return auth.ok;
  } catch {
    return false;
  }
}

function publicHealthy() {
  if (!TLS) return innerHealthy();
  return new Promise((resolve) => {
    const req = https.get(`${BASE_URL}/health`, { rejectUnauthorized: false, timeout: 3000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

export async function isHealthy() {
  return (await innerHealthy()) && (await publicHealthy());
}

function readPid(file) {
  try {
    const pid = Number(fs.readFileSync(file, "utf8").trim());
    if (!pid) return null;
    process.kill(pid, 0);
    return pid;
  } catch {
    return null;
  }
}

function authSecret() {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  if (!fs.existsSync(SECRET_FILE)) {
    fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return fs.readFileSync(SECRET_FILE, "utf8").trim();
}

function pinnedCommitWarning() {
  const res = spawnSync("git", ["-C", YUMINA_ROOT, "rev-parse", "HEAD"], { encoding: "utf8" });
  const head = res.status === 0 ? res.stdout.trim() : null;
  if (head && head !== YUMINA_PINNED_COMMIT) {
    console.warn(`[yumina-host] WARNING: reference checkout is at ${head}, harness was verified against ${YUMINA_PINNED_COMMIT}`);
  }
  return head;
}

function buildIfNeeded(force) {
  const need = force || !fs.existsSync(SERVER_ENTRY) || !fs.existsSync(path.join(APP_DIST, "index.html"));
  if (!need) return;
  console.log("[yumina-host] building Yumina (takes a few minutes)...");
  const log = fs.openSync(path.join(HOST_DIR, "build.log"), "a");
  const res = spawnSync("pnpm", ["build"], {
    cwd: YUMINA_ROOT,
    stdio: ["ignore", log, log],
    env: { ...process.env, VITE_EDITION: "local", YUMINA_EDITION: "local" },
  });
  if (res.status !== 0) throw new Error(`pnpm build failed (exit ${res.status}); see ${path.join(HOST_DIR, "build.log")}`);
}

function syncPublic() {
  // Same as scripts/start.mjs syncPublic(), skipped when already current.
  const src = path.join(APP_DIST, "index.html");
  const dst = path.join(SERVER_PUBLIC, "index.html");
  if (fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs) return;
  fs.rmSync(SERVER_PUBLIC, { recursive: true, force: true });
  fs.cpSync(APP_DIST, SERVER_PUBLIC, { recursive: true });
}

async function stopPid(file, label) {
  const pid = readPid(file);
  if (!pid) { fs.rmSync(file, { force: true }); return false; }
  process.kill(pid, "SIGTERM");
  for (let i = 0; i < 100; i++) {
    try { process.kill(pid, 0); } catch { break; }
    await new Promise((r) => setTimeout(r, 200));
  }
  try { process.kill(pid, 0); process.kill(pid, "SIGKILL"); } catch { /* gone */ }
  fs.rmSync(file, { force: true });
  console.log(`[yumina-host] stopped ${label} (pid ${pid})`);
  return true;
}

/** Stops only the processes recorded in this harness's pid files. */
export async function stopHost() {
  const a = await stopPid(PROXY_PID_FILE, "tls proxy");
  const b = await stopPid(PID_FILE, "yumina server");
  if (!a && !b) console.log("[yumina-host] no server started by this harness is running");
  return a || b;
}

function startProxy() {
  if (!TLS || readPid(PROXY_PID_FILE)) return;
  const out = fs.openSync(PROXY_LOG_FILE, "a");
  const child = spawn(process.execPath, [path.join(here, "tls-proxy.mjs"), String(PORT), String(SERVER_PORT), HOST, CERT_DIR], {
    detached: true, stdio: ["ignore", out, out],
  });
  child.unref();
  fs.writeFileSync(PROXY_PID_FILE, String(child.pid));
}

export async function startHost({ rebuild = false, fresh = false, timeoutMs = 180_000 } = {}) {
  fs.mkdirSync(HOST_DIR, { recursive: true });
  if (!fresh && !rebuild && await isHealthy()) {
    return { baseUrl: BASE_URL, started: false, pid: readPid(PID_FILE) };
  }
  if (!fs.existsSync(path.join(YUMINA_ROOT, "package.json"))) {
    throw new Error(`Yumina reference checkout not found at ${YUMINA_ROOT} (set YUMINA_ROOT)`);
  }
  let pid = readPid(PID_FILE);
  if (fresh || rebuild || !(await innerHealthy())) {
    await stopHost();
    const head = pinnedCommitWarning();
    buildIfNeeded(rebuild);
    syncPublic();
    if (fresh) fs.rmSync(DATA_DIR, { recursive: true, force: true });
    fs.mkdirSync(DATA_DIR, { recursive: true });

    const out = fs.openSync(LOG_FILE, "a");
    fs.writeSync(out, `\n===== start ${new Date().toISOString()} commit=${head} server=${INNER_URL} public=${BASE_URL} =====\n`);
    const child = spawn(process.execPath, ["dist/index.js"], {
      cwd: SERVER_DIR,
      detached: true,
      stdio: ["ignore", out, out],
      env: {
        ...process.env,
        NODE_ENV: "production",
        YUMINA_EDITION: "local",
        VITE_EDITION: "local",
        YUMINA_AUTH_MODE: "single-user",
        BETTER_AUTH_SECRET: authSecret(),
        HOST,
        PORT: String(SERVER_PORT),
        PUBLIC_ORIGIN: BASE_URL,
        BETTER_AUTH_URL: BASE_URL,
        APP_URL: BASE_URL,
        YUMINA_DATA_DIR: DATA_DIR,
        PGLITE_DATA_DIR: path.join(DATA_DIR, "pglite"),
        YUMINA_STORAGE_DIR: path.join(DATA_DIR, "assets"),
      },
    });
    child.unref();
    pid = child.pid;
    fs.writeFileSync(PID_FILE, String(pid));
  }
  startProxy();

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isHealthy()) return { baseUrl: BASE_URL, started: true, pid };
    try { process.kill(pid, 0); } catch {
      throw new Error(`Yumina server exited during startup; see ${LOG_FILE}`);
    }
    if (TLS && !readPid(PROXY_PID_FILE)) throw new Error(`TLS proxy exited; see ${PROXY_LOG_FILE}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Yumina host not healthy after ${timeoutMs} ms; see ${LOG_FILE}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = new Set(process.argv.slice(2));
  try {
    if (args.has("--stop")) {
      await stopHost();
    } else if (args.has("--status")) {
      const ok = await isHealthy();
      console.log(JSON.stringify({ baseUrl: BASE_URL, innerUrl: INNER_URL, tls: TLS, healthy: ok, serverPid: readPid(PID_FILE), proxyPid: readPid(PROXY_PID_FILE) }));
      process.exit(ok ? 0 : 1);
    } else {
      const res = await startHost({ rebuild: args.has("--rebuild"), fresh: args.has("--fresh") });
      console.log(`[yumina-host] ${res.started ? "started" : "already running"} at ${res.baseUrl} (server pid ${res.pid ?? "unknown"}); log: ${LOG_FILE}`);
    }
  } catch (err) {
    console.error(`[yumina-host] ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
}
