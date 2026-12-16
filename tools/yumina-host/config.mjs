// Shared configuration for the local Yumina host harness.
// Everything is overridable by environment variable; nothing here touches
// tracked files of the Yumina reference checkout.
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Root of this repository (the-living-continuum). */
export const PROJECT_ROOT = path.resolve(here, "..", "..");

/** Yumina OSS reference checkout. Pinned: v0.0.89.0, commit a302f566e7a75c54838a210b218f6a42cbe145f7. */
export const YUMINA_ROOT = path.resolve(
  process.env.YUMINA_ROOT || path.join(PROJECT_ROOT, "..", "yumina-oss-reference"),
);
export const YUMINA_PINNED_COMMIT = "a302f566e7a75c54838a210b218f6a42cbe145f7";
export const YUMINA_PINNED_VERSION = "0.0.89.0";

/** Gitignored output root (see .gitignore: artifacts-local/). */
export const ARTIFACTS = path.resolve(
  process.env.TLC_ARTIFACTS_DIR || path.join(PROJECT_ROOT, "artifacts-local"),
);
export const HOST_DIR = path.join(ARTIFACTS, "yumina-host");

export const HOST = process.env.YUMINA_HOST_BIND || "127.0.0.1";
/** Public port: HTTPS (self-signed) by default, see tls-proxy.mjs for why. */
export const PORT = Number(process.env.YUMINA_HOST_PORT || 3317);
/** Port the Yumina server itself listens on (plain HTTP) when TLS is on. */
export const INNER_PORT = Number(process.env.YUMINA_HOST_INNER_PORT || PORT + 1);
/** YUMINA_HOST_TLS=0 serves plain http:// on PORT. Custom UIs then stay blank (sandbox CSP is https-only). */
export const TLS = process.env.YUMINA_HOST_TLS !== "0";
export const SERVER_PORT = TLS ? INNER_PORT : PORT;
export const INNER_URL = `http://${HOST}:${SERVER_PORT}`;
export const BASE_URL = process.env.YUMINA_HOST_URL || `${TLS ? "https" : "http"}://${HOST}:${PORT}`;

export const PID_FILE = path.join(HOST_DIR, "server.pid");
export const PROXY_PID_FILE = path.join(HOST_DIR, "tls-proxy.pid");
export const LOG_FILE = path.join(HOST_DIR, "server.log");
export const PROXY_LOG_FILE = path.join(HOST_DIR, "tls-proxy.log");
export const SECRET_FILE = path.join(HOST_DIR, "auth-secret.txt");
export const CERT_DIR = path.join(HOST_DIR, "tls");
export const DATA_DIR = path.resolve(process.env.YUMINA_HOST_DATA_DIR || path.join(HOST_DIR, "data"));
