# tools/yumina-host — the real self-hosted Yumina host, driven by Playwright

This starts the **real** Yumina OSS server and app (local edition, embedded PGlite database) from the
pinned reference checkout, imports a world JSON through the app's own import screen, starts a session
and opens the play page in Playwright Chromium so a card's custom UI runs in the real sandbox iframe.

Scope of anything measured with it: **real self-hosted Yumina host in headless Chromium**. It is not
yumina.io production and it is not a physical iPhone (the "mobile" viewport is Chromium with a phone
viewport, touch emulation and an iPhone user agent).

## Requirements

- Yumina OSS checkout at `../yumina-oss-reference` relative to this repository (override with
  `YUMINA_ROOT`), pinned at v0.0.89.0, commit `a302f566e7a75c54838a210b218f6a42cbe145f7`, with
  `pnpm install` done. Nothing tracked in that checkout is edited. The scripts only create build
  output there (`packages/*/dist`, `packages/server/public`, all gitignored).
- Node 20+, `pnpm`, `openssl` (for the self-signed certificate), and a `playwright` package that
  `require("playwright")` resolves, with its Chromium already installed.

## Commands

Run from the repository root.

```sh
# start (idempotent: prints the URL and returns if it is already healthy)
node tools/yumina-host/start-host.mjs
node tools/yumina-host/start-host.mjs --status
node tools/yumina-host/start-host.mjs --stop       # stops only the two processes it started
node tools/yumina-host/start-host.mjs --rebuild    # force `pnpm build` of the Yumina checkout
node tools/yumina-host/start-host.mjs --fresh      # delete the local database first

# import a world through the real UI, start a session, open it, take a screenshot
node tools/yumina-host/import-and-play.mjs artifacts-local/probe-world.json --viewport mobile
node tools/yumina-host/import-and-play.mjs <world.json> --viewport desktop --immersive --name myshot
```

`import-and-play.mjs` options: `--viewport mobile|landscape|tablet|desktop|WxH` (mobile = 390x844,
DPR 3, touch, iPhone UA; desktop = 1280x800, mouse), `--touch` / `--no-touch`, `--immersive` (sets
the user's display preference so the play page opens in immersive mode), `--wait <css selector inside
the sandbox>`, `--wait-ms <n>`, `--name <screenshot label>`, `--keep-id` (keep the world's `id`;
default is a fresh random id so every import creates a new card), `--headed`.
Screenshots go to `artifacts-local/screenshots/`. It starts the host itself if it is not running.

The first start builds Yumina (`pnpm build`, about 3 minutes) if `packages/server/dist` or
`packages/app/dist` is missing.

## Library use

```js
import { importAndPlay } from "./tools/yumina-host/import-and-play.mjs";

const h = await importAndPlay({ worldPath: "artifacts-local/the-world.json", viewport: "mobile" });
// h.page   Playwright Page on /app/chat/<sessionId> (the host app)
// h.frame  Playwright Frame of the sandbox iframe: the card's own document
await h.frame.waitForSelector("canvas");
await h.frame.evaluate(() => document.title);
await h.screenshot("my-shot");          // artifacts-local/screenshots/my-shot.png
await h.reload();                       // reload the play page, re-resolves h.frame
console.log(await h.layout());          // iframe rect vs. viewport
await h.close();
```

Also returned: `browser`, `context`, `iframe` (element handle), `worldId`, `sessionId`, `playUrl`,
`baseUrl`, `consoleLog`, `contextOptions`, `refreshSandbox(selector)`. Pass `worldId` / `sessionId`
instead of `worldPath` to reopen something that already exists, and `context` to reuse a browser
context. Other exports: `VIEWPORTS`, `resolveViewport`, `importWorldThroughUi`, `getSandbox`,
`setDisplayPreference`.

## How the import works (no validation is bypassed)

1. The app signs the single local user in by itself (`POST /api/local-auth/sign-in`).
2. The script opens `/app/worlds/create` and gives the JSON file to the page's own
   `<input type="file" accept=".json,.png">`. The app's importer parses it, detects the format,
   migrates it, loads it in the editor store, stamps `rootComponent.compiled` and sends
   `POST /api/worlds`. The script waits for that request's 201 response and reads the new world id.
3. `POST /api/sessions {worldId}` (from the page, with its cookie) creates the session.
4. The page goes to `/app/chat/<sessionId>`; the sandbox is `iframe[title="Yumina Sandbox"]`.

## Ports, environment, files

| Variable | Default | Meaning |
| --- | --- | --- |
| `YUMINA_ROOT` | `../yumina-oss-reference` | Yumina checkout |
| `YUMINA_HOST_BIND` | `127.0.0.1` | bind address |
| `YUMINA_HOST_PORT` | `3317` | public HTTPS port (TLS proxy) |
| `YUMINA_HOST_INNER_PORT` | port + 1 (`3318`) | the Yumina server itself, plain HTTP |
| `YUMINA_HOST_TLS` | on (`0` turns it off) | see below |
| `YUMINA_HOST_URL` | `https://127.0.0.1:3317` | base URL the harness uses |
| `YUMINA_HOST_DATA_DIR` | `artifacts-local/yumina-host/data` | PGlite database and file storage |
| `TLC_ARTIFACTS_DIR` | `artifacts-local` | everything this tool writes |

The server is started the way `pnpm start` starts it (`node dist/index.js` in `packages/server` with
the built app copied to `packages/server/public`), with `NODE_ENV=production`,
`YUMINA_EDITION=local`, `YUMINA_AUTH_MODE=single-user`, a generated `BETTER_AUTH_SECRET` and the data
directories above passed in the environment. No `.env` file is written into the Yumina checkout.

Written under `artifacts-local/` (gitignored): `yumina-host/server.log`, `yumina-host/tls-proxy.log`,
`yumina-host/build.log`, `yumina-host/*.pid`, `yumina-host/auth-secret.txt`, `yumina-host/tls/`
(self-signed certificate), `yumina-host/data/`, `screenshots/`.

## Why there is a TLS proxy

The sandbox document is served with `Content-Security-Policy: default-src https: 'unsafe-inline'
'unsafe-eval'; ...` (`packages/server/src/index.ts:532`). The scheme source `https:` does not match
`http://127.0.0.1`, so over plain HTTP Chromium blocks the sandbox's own scripts and stylesheet and
every custom UI stays blank. `tls-proxy.mjs` terminates TLS with a self-signed certificate on port
3317 and forwards unchanged to the server on 3318; Playwright runs with `ignoreHTTPSErrors`. With
`YUMINA_HOST_TLS=0` the host still runs and the API works, but custom UIs do not render.

## Known noise

The local edition polls for local model servers (`127.0.0.1:11434`, `1234`, `1337`, `8080`), which
logs connection-refused errors, and `/api/user-assets/imports` answers 503 without a configured
provider. That is why the harness never waits for `networkidle`. No AI key is configured, so model
turns are not exercised.
