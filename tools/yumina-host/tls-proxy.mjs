#!/usr/bin/env node
/**
 * Minimal TLS-terminating reverse proxy: https://HOST:PORT -> http://HOST:INNER_PORT.
 *
 * Why it exists: Yumina's sandbox document is served with
 *   Content-Security-Policy: default-src https: 'unsafe-inline' 'unsafe-eval'; ...
 * (packages/server/src/index.ts, SANDBOX_CSP). Under a plain http:// origin the
 * `https:` scheme source does not match the app's own http:// script and CSS
 * URLs, so the sandbox iframe loads no code at all and every custom UI stays
 * blank. Production (yumina.io) is HTTPS. Putting TLS in front reproduces the
 * production scheme WITHOUT changing the CSP header or any Yumina file.
 *
 * The proxy does not rewrite bodies or headers, except adding X-Forwarded-*.
 * The certificate is self-signed (generated once with openssl into
 * artifacts-local/yumina-host/tls); Playwright contexts must use
 * ignoreHTTPSErrors: true.
 *
 * Started by start-host.mjs. Standalone: node tls-proxy.mjs <listenPort> <innerPort> <host> <certDir>
 */
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { spawnSync } from "node:child_process";

export function ensureCertificate(certDir, host) {
  const key = path.join(certDir, "key.pem");
  const cert = path.join(certDir, "cert.pem");
  if (!fs.existsSync(key) || !fs.existsSync(cert)) {
    fs.mkdirSync(certDir, { recursive: true });
    const san = /^\d+\.\d+\.\d+\.\d+$/.test(host) ? `IP:${host},DNS:localhost` : `DNS:${host},DNS:localhost,IP:127.0.0.1`;
    const res = spawnSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650",
      "-keyout", key, "-out", cert, "-subj", "/CN=tlc-yumina-host-local",
      "-addext", `subjectAltName=${san}`,
    ], { encoding: "utf8" });
    if (res.status !== 0) throw new Error(`openssl failed to create a self-signed certificate: ${res.stderr || res.error}`);
    fs.chmodSync(key, 0o600);
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

export function startTlsProxy({ listenPort, innerPort, host, certDir }) {
  const creds = ensureCertificate(certDir, host);
  const server = https.createServer(creds, (req, res) => {
    const upstream = http.request({
      host, port: innerPort, method: req.method, path: req.url,
      headers: { ...req.headers, "x-forwarded-proto": "https", "x-forwarded-host": req.headers.host || "" },
    }, (up) => {
      res.writeHead(up.statusCode || 502, up.statusMessage, up.headers);
      up.pipe(res);
    });
    upstream.on("error", (err) => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
      res.end(`tls-proxy: upstream error: ${err.message}`);
    });
    req.pipe(upstream);
  });
  // WebSocket and other upgrades: tunnel the raw bytes.
  server.on("upgrade", (req, socket, head) => {
    const up = net.connect(innerPort, host, () => {
      const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      lines.push("x-forwarded-proto: https", "", "");
      up.write(lines.join("\r\n"));
      if (head && head.length) up.write(head);
      up.pipe(socket); socket.pipe(up);
    });
    const kill = () => { up.destroy(); socket.destroy(); };
    up.on("error", kill); socket.on("error", kill);
  });
  server.listen(listenPort, host);
  return server;
}

if (process.argv[1] && process.argv[1].endsWith("tls-proxy.mjs")) {
  const [listenPort, innerPort, host, certDir] = process.argv.slice(2);
  if (!listenPort || !innerPort || !host || !certDir) {
    console.error("usage: node tls-proxy.mjs <listenPort> <innerPort> <host> <certDir>");
    process.exit(2);
  }
  const server = startTlsProxy({ listenPort: Number(listenPort), innerPort: Number(innerPort), host, certDir });
  server.on("listening", () => console.log(`[tls-proxy] https://${host}:${listenPort} -> http://${host}:${innerPort}`));
  server.on("error", (err) => { console.error(`[tls-proxy] ${err.message}`); process.exit(1); });
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.close(() => process.exit(0)));
}
