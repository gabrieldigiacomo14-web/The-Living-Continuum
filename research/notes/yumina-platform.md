# Yumina platform report (what a custom-UI game card can rely on)

## Scope of the evidence

Every "measured" result below comes from the **REAL self-hosted Yumina host in headless Chromium**:
the Yumina OSS server and app (v0.0.89.0, commit `a302f566e7a75c54838a210b218f6a42cbe145f7`, local
edition, embedded PGlite) started from the reference checkout, driven by Playwright Chromium
158.0.8127.88 (HeadlessChrome, SwiftShader software GPU). **It is NOT yumina.io production and NOT a
physical iPhone.** "Mobile" means Chromium with a 390x844 viewport, DPR 3, touch emulation and an
iPhone user agent; "landscape" is 844x390 with the same settings; "desktop" is 1280x800 with a mouse.
Things that this cannot show are listed in "Not verified" at the end.

- Host harness: `tools/yumina-host/` (see its README). Probe card: `tools/probes/`.
- Reproduce: `node tools/probes/run-probes.mjs --viewport mobile,desktop,landscape`.
- Raw results: `artifacts-local/probe-results/{mobile,desktop,landscape}.json` (gitignored),
  screenshots in `artifacts-local/screenshots/`. Last run: 2026-12-16, probe version 5.
- No AI key was available. Model turns, `api.callAi`, `sendMessage` and streaming were not exercised.
- Source citations are `path:line` inside the Yumina checkout at the pinned commit.

## 1. Where the card runs

| Fact | Value | Source |
| --- | --- | --- |
| iframe | `<iframe title="Yumina Sandbox" sandbox="allow-scripts allow-forms allow-pointer-lock" allow="autoplay; fullscreen; pointer-lock" referrerpolicy="no-referrer">` (measured, identical on all viewports) | `packages/app/src/features/chat/world-renderer.tsx:3446-3466` (sandbox 3453, allow 3454) |
| Origin | opaque (`origin === "null"`), no `allow-same-origin`. `isSecureContext` true, `crossOriginIsolated` false | measured |
| Document | `/assets/sandbox-doc-<hash>.html?parentOrigin=...`, React 19.2.4 in StrictMode, card mounted inside `#sandbox-root` | `packages/app/sandbox/index.html`, `packages/app/sandbox/main.tsx` |
| CSP header (measured verbatim) | `default-src https: 'unsafe-inline' 'unsafe-eval'; img-src https: data: blob:; font-src https: data:; media-src https: data: blob:; connect-src 'none'; worker-src blob:; form-action 'none'; frame-src https://*.pages.dev https://*.vercel.app https://*.netlify.app https://*.github.io; frame-ancestors 'self'` | defined `packages/server/src/index.ts:532-560`; applied at 571, 600, 623, 677 |
| script-src | not set, so `default-src` applies: https scripts, inline scripts, `eval` / `new Function` allowed. `'unsafe-eval'` also permits WebAssembly compilation. `data:` and `blob:` scripts are not allowed (dynamic `import("data:...")` was blocked) | measured + header |
| Bridge | all host features go through a `postMessage` RPC to the parent page; an unknown method is rejected | `world-renderer.tsx:2560+` |

Consequence for self-hosting: the scheme source `https:` does not match an `http://` host, so over
plain `http://127.0.0.1` Chromium blocked the sandbox's own scripts and CSS and every custom UI was
blank. The harness therefore puts a TLS-terminating proxy in front of the server.

## 2. Capability results

All rows: REAL self-hosted Yumina host in headless Chromium (not yumina.io, not a physical iPhone).
Same result on mobile, landscape and desktop unless stated.

| Capability | Result | Detail |
| --- | --- | --- |
| Canvas 2D | works | 4096x4096 canvas created and drawn |
| requestAnimationFrame | works, 57-60 fps | median frame gap 16.7 ms over 2 s. During initial load the desktop run saw one 567 ms gap (44 fps for that window); a second window after load measured 59.6 fps. Headless software rendering, not a device GPU |
| WebGL 1 / WebGL 2 | works | contexts created, shaders compile, max texture 8192 (SwiftShader) |
| WebGPU | `navigator.gpu` exists | not exercised |
| WebAssembly | works, not blocked by CSP | sync `new WebAssembly.Module`, async `instantiate`, `instantiateStreaming` from a Blob `Response`, memory grow, shared `Memory` construction |
| Web Worker from Blob URL | works | postMessage round trip, transferables, wasm inside the worker, OffscreenCanvas 2D and WebGL2 inside the worker. `fetch` and `importScripts` of remote URLs fail inside the worker |
| Worker from `data:` URL | blocked | CSP `worker-src blob:` |
| SharedArrayBuffer | unavailable | not cross-origin isolated. Worker threads cannot share memory |
| Service worker, Cache API | unavailable | reading `navigator.serviceWorker` / `caches` throws SecurityError |
| OffscreenCanvas | works | main thread 2D, `transferToImageBitmap`, `convertToBlob`, `createImageBitmap`, `transferControlToOffscreen` present |
| Pointer / touch events | work | tap gives pointerdown/up, touchstart/end, synthesized mouse events and click, `pointerType "touch"`. Two simultaneous touches reported. `setPointerCapture`, `getCoalescedEvents` present |
| `touch-action` | honoured | a swipe on a `touch-action: none` element produced 10 pointermove and 0 pointercancel. A vertical swipe on ordinary content scrolls `#sandbox-root`, not the page. `html` has `touch-action: manipulation` |
| Mouse, wheel | work (desktop) | wheel over ordinary content scrolls `#sandbox-root` |
| Keyboard | works only after the iframe has focus | a key pressed before any click/tap inside the card did not arrive. After one click/tap, keydown and keyup arrive for W, ArrowLeft, Space, Escape, D. Space and arrow keys also scroll `#sandbox-root` unless the card calls `preventDefault`. Tab moves focus out to the host page and keys stop arriving until the next click |
| Viewport values | `innerWidth/innerHeight` = iframe size; `100vh = 100dvh = 100svh` = iframe height; `visualViewport` present; DPR 3 (mobile emulation) / 1 (desktop) | |
| Safe-area `env()` | supported syntax, all four insets 0px | Chromium emulation has no notch; the sandbox document has `viewport-fit=cover`. Real iPhone insets not measured |
| `performance.now()` | 0.1 ms resolution | |
| `Date`, `Intl` | work | |
| `crypto.getRandomValues`, `randomUUID`, `subtle` | work | |
| `structuredClone` | works | |
| CompressionStream / DecompressionStream | work | gzip round trip |
| AudioContext | works | state `running` without a gesture in headless Chromium (iframe has `allow="autoplay"`), 44100 Hz, AudioWorklet present, OfflineAudioContext renders. iOS autoplay policy not measured |
| `fetch` | replaced by a shim, no network | external https URL: rejected with "Network requests to '...' are not available in the sandbox. Use useYumina() SDK methods instead." (`packages/app/sandbox/compat-shims.ts:141`). `/api/...`: resolves 200 with an empty body. `data:` and `blob:` URLs: rejected by the shim as well |
| XHR, WebSocket, EventSource, sendBeacon | blocked | CSP `connect-src 'none'` |
| `<img>` from `data:` / `blob:` | works | CSP `img-src https: data: blob:` |
| IndexedDB | unavailable | `indexedDB.open` throws SecurityError (opaque origin) |
| `document.cookie`, `parent.*`, `top.*` | throw SecurityError | |
| Direct `localStorage` / `sessionStorage` | in-memory shim | set/get work inside one page load; the value is gone after reload. Do not use for saves |
| `document.hidden`, `visibilityState`, `visibilitychange` | APIs present (`hidden=false`, `visible`) | behaviour on backgrounding not tested |
| Fullscreen API inside the card | `fullscreenEnabled` true, `requestFullscreen` present | not needed; use `api.toggleImmersive()` |
| Gamepad, vibrate, wakeLock, pointer lock | APIs present | not exercised |

## 3. Layout: how a card gets the whole screen

- Any world that has a `rootComponent` is rendered full-screen by the play page: the host draws no
  chat, no message list and no session header around it
  (`packages/app/src/features/chat/chat-view.tsx:363`, `fullScreenMode = Boolean(worldDef?.rootComponent)`).
  There is no world setting to choose this; `settings.layoutMode` / `uiMode` are deprecated and
  ignored (`packages/engine/src/world/schema.ts:712+`).
- `api.canvasMode` was `"custom"` in every run. The sandbox defaults it
  (`packages/app/sandbox/sandbox-context.tsx:1771`) and the host never sends another value. A card
  cannot select it and should not branch on it.
- Immersive mode is the host's "theater mode": the app sidebar is hidden
  (`packages/app/src/components/layout/app-shell.tsx:468`). On desktop it additionally calls
  `requestFullscreen`; on touch devices it is theater-only, and on iOS it never requests system
  fullscreen (`packages/app/src/hooks/use-fullscreen.ts:31-83`).
  `api.toggleImmersive()`, `api.exitFullscreen()`, `api.isFullscreen()` and the reactive
  `api.fullscreenActive` all worked.
- On first play the host shows a "Choose display mode" dialog unless the user preference
  `autoFullscreenOnPlay` is set; a phone (narrow viewport with touch) is never asked
  (`packages/app/src/features/chat/display-mode-confirmation.ts:27-34`).

Measured iframe share of the browser viewport:

| Viewport | Normal | Immersive |
| --- | --- | --- |
| mobile 390x844 | 390x844, 100% | 390x844, 100% |
| landscape phone 844x390 | 748x390 at x=96 (88.6%): the app sidebar is shown at this width | 844x390, 100% |
| desktop 1280x800 | 1198x800 at x=82 (93.6%) | 1280x800, 100%, `document.fullscreenElement` set |

Host controls drawn over the iframe (measured with `elementFromPoint`):

- Normal mode, touch viewports: a "Show play controls" handle at top centre, about 56x14 px visible
  with a hit area of about 78x36 px. It intercepts taps there (the harness could not tap a button
  under it in landscape). Tapping it opens a floating bar ("Back to library" etc.), about 195x55 px
  at y=15, which hides again.
- Immersive mode, touch viewports: an "Exit immersive mode" button at top right, about 41-44 px
  square.
- Desktop: nothing over the iframe at rest in either mode (the bar appears on pointer movement near
  the top). Escape leaves fullscreen (`chat-view.tsx:621-636`).

Keep interactive game controls out of the top-centre strip (first 40 px, middle 80 px) and the
top-right 48x48 px corner.

## 4. Persistence

Three channels exist. Measured across (a) reload in the same browser profile and (b) a new browser
context opening the same session (simulates another device or cleared site data).

| Channel | Where it lives | Survives reload | Survives new context | Limits |
| --- | --- | --- | --- | --- |
| Session variables: `api.variables`, `api.setVariable`, `api.patchVariables` | server, per session | yes | yes | whole PATCH body max 5 MB |
| `api.sessionStorage.get/set/remove` | server, per session, versioned JSON | yes | yes | 32 KiB per value, 256 KiB live total, 128 keys, 1000 writes/hour/user |
| `api.storage.get/set/remove` | the parent page's browser `localStorage`, key `yumina:local:<worldId>:<key>` | yes | **no (null)** | browser quota, about 5 M characters per origin shared with the host app |
| direct `localStorage` in the card | memory shim | no | no | |

### Variables

- Declared in the world's `variables` array (`packages/engine/src/world/schema.ts:55-100`); types
  include number, string, boolean, json.
- `api.setVariable(id, value)` is fire-and-forget. The value appeared in `api.variables` on the next
  render after 4-13 ms (optimistic, local). 20 writes in a burst were visible in 44-49 ms.
- Durability of `setVariable`: a reload issued 0, 50, 250 and 1500 ms after the call, and navigating
  away immediately after the call, all read the new value back from the server (3 viewports, all
  durable). This is a headless localhost measurement, not a guarantee on a slow mobile network.
- `await api.patchVariables({id: value, ...})` resolves `{applied: true}` after the server confirmed:
  17-24 ms for small values (`world-renderer.tsx:712-751`, `PATCH /api/sessions/:id/state`).
  Use this for saves that must not be lost.
- JSON variable size through `patchVariables`: 10 KB 19 ms, 100 KB 32 ms, 500 KB 56 ms, 1 MB 95 ms,
  2 MB 167 ms, 4 MB 340 ms, 6 MB rejected with "Request body too large (max 5 MB)"
  (`packages/shared/src/constants/limits.ts:104`, `packages/server/src/middleware/request-body-limit.ts`).
- `setVariable` sends **all** variables of the session on each coalesced write
  (`packages/app/src/stores/chat.ts:2757+`, `state: { variables: get().gameState }`), so a large
  save variable is re-uploaded by every later small `setVariable`. `patchVariables` sends only the
  keys passed. A small patch with 100 KB of other state present took 30 ms.
- A JSON object round-trips exactly (deep-equal after reload, 100 KB blob hash-verified).
- **Not enforced on UI writes**: `min`/`max` (500 was stored in a 0-100 variable and stayed 500 after
  server confirmation) and type (a string was accepted into a number variable). The card must
  validate its own data.
- An undeclared variable id echoes locally but is gone after reload. Declare every save variable.
- `turnCount` and rule state are not patchable from the UI (`packages/server/src/lib/game-state.ts:18-55`).

### api.sessionStorage (server, compare-and-set)

- `get(key)` returns `{value, version, exists}`; version is 0 when absent.
- `set(key, value, {expectedVersion})` requires `expectedVersion` (omitting it: `MEDIA_INVALID_REQUEST`).
  Each change adds 1 to the version; rewriting an identical value does not. A stale version is
  rejected with `SESSION_STORAGE_CONFLICT`.
- 30 KB accepted; exactly 32768 JSON bytes accepted; 32769 bytes rejected with
  `SESSION_STORAGE_VALUE_TOO_LARGE`; a `data:` URL string rejected with
  `SESSION_STORAGE_USE_MEDIA_API`; an invalid key rejected with `SESSION_STORAGE_INVALID_KEY`
  (key pattern `/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/`).
- Latency 12-27 ms. Limits: `packages/server/src/lib/session-storage-service.ts:10-19`; route body
  limit 512 KB: `packages/server/src/routes/session-media-router.ts:21`.
- Total capacity is 256 KiB, so it suits small versioned records, not a world save.

### api.storage (device-local)

- Implemented in the parent with `localStorage` (`world-renderer.tsx:2514-2559`); the source calls it
  "Browser-local, world-scoped UI cache. This is not a cloud/session save"
  (`packages/app/src/features/chat/world-storage.ts:1-16`). Keyed by world, not by session.
- Values are strings; a non-string is stored as `"[object Object]"`. Missing key returns `null`.
- 100 KB (3 ms), 1 MB (22 ms), 4 MB (57 ms) stored and read back; 6 MB failed with the browser's
  "exceeded the quota" error. The quota is shared with everything else the host stores.

### Recommendation that follows from the measurements

Authoritative save: one or a few declared `json` variables written with `await api.patchVariables`,
kept well under 5 MB in total (compress if needed; CompressionStream works). `api.storage` only as a
device-local cache or settings store. `api.sessionStorage` only for small records that need
compare-and-set. Never the card's own `localStorage`.

## 5. Size limits and asset handling

| Item | Limit | Source |
| --- | --- | --- |
| World save request (`POST`/`PATCH /api/worlds`) | 10 MiB body | `packages/shared/src/constants/limits.ts:106` |
| Any other API request | 5 MB body | `limits.ts:104` |
| `rootComponent.files` | no file-count or size limit in the schema; bounded by the 10 MiB world body. The server keeps source up to 4,000,000 characters when it stamps compiled code | `packages/engine/src/world/schema.ts:767-793`, `packages/server/src/lib/card-code/stamp.ts:38` |
| World name / description | name 1-50 chars, description up to 100k | `packages/shared/src/validation/world.ts:12-24` |
| Uploaded assets | image 10 MB, audio 25 MB, font 5 MB, other 10 MB | `limits.ts:98-101` |
| `api.fetchAsset(ref)` | 32 MiB; `ref` must be an asset UUID or `@asset:<uuid>`, anything else returns `{ok:false, error:"bad-ref"}` (measured) | `packages/app/src/lib/fetch-asset-bytes.ts:7,33`, `world-renderer.tsx:1315-1323` |

- `api.resolveAssetUrl("@asset:<id>")` maps to a `/cdn/<id>...` URL
  (`packages/app/sandbox/sandbox-context.tsx:1404-1412`). No asset was uploaded in these runs, so
  loading a real asset was not tested.
- Inline `data:(image|audio|video|font)/...;base64,` strings of 200+ base64 characters anywhere in a
  saved world are extracted to library assets and replaced by a reference when the world is saved
  with PATCH (`packages/server/src/lib/asset-validation.ts:22`, `packages/server/src/routes/worlds.ts:2500-2530`),
  and the editor skips compile stamping for files containing one
  (`packages/app/src/stores/editor.ts:5453-5481`). Do not embed base64 media in source files. Other
  data (JSON tables, wasm as base64 with a non-media MIME type, plain strings) is not matched by that
  pattern; that path was read in source, not exercised.

## 6. Import, validation and compiled-code stamping

Import path used by the harness (the app's own, nothing bypassed):

1. `/app/worlds/create` file input (`.json` or `.png`) calls `handleFileImport`
   (`packages/app/src/routes/app/worlds.create.tsx:596-666`).
2. `parseImportedFileFlexible` and `detectFormat` (`packages/app/src/lib/import-world.ts:435`, `167`)
   decide whether the file is a Yumina world or another card format.
3. `migrateWorldDefinition` upgrades by `version` (`packages/engine/src/migration/`). It does not run
   the zod schema.
4. The editor store saves: it stamps `rootComponent.compiled` and sends `POST /api/worlds`.
5. The server validates only `createWorldSchema`: name, description and
   `schema: z.record(z.unknown())` (`packages/shared/src/validation/world.ts:12-24`,
   `packages/server/src/routes/worlds.ts:2175`). **The server does not validate the world against
   `worldDefinitionSchema`.** A malformed world can be stored and then fail at play time, so the
   build must validate with `worldDefinitionSchema` itself (as `tools/probes/build-probe.mjs` does).
6. Importing a file whose top-level `id` matches an existing card opens an "apply to existing card"
   dialog instead of creating a card. The harness gives each import a fresh `id` unless `--keep-id`.

Measured after import (`GET /api/worlds/:id`): `rootComponent.files` identical to the built file;
`compiled.code` and `compiled.filesHash` identical to what `compileRootComponent` produced in the
build; the world `id` was replaced by the server's; the importer added `editorMode: "advanced"`,
`coverCrop`, `customTags`, `entryFolders`, `loreUiBindings`, `worldbooks`; the card is a draft.

Compile pipeline (`packages/shared/src/card-code/`):

- `compileRootComponent(entryFile, files)` (`compile.ts:577-585`): one file goes through
  `transformTSX` (Sucrase: TypeScript + JSX, classic runtime), several files go through `bundleTSX`,
  which wraps each non-entry file in an IIFE named `__mod_<path>` and rewrites relative imports.
- Stamp: `compiled: {code, filesHash, compilerVersion: 1}` (`format.ts:13`, hash `format.ts:42-50`,
  validity `format.ts:66-77`). If the hash does not match the files, play recompiles live.
- At run time module syntax is removed by regular expressions and the body runs in
  `new Function(...)` (`run-shape.ts:14-68`, `packages/app/src/lib/tsx/tsx-component-builder.ts:49-95`).

## 7. How to build a full-screen game card

Shape verified to pass `worldDefinitionSchema`, import through the UI and play full-screen (this is
what `tools/probes/build-probe.mjs` emits; the copy with `entries: []` also imported and played):

```json
{
  "id": "any-unique-string",
  "version": "21.0.0",
  "name": "Game name (1-50 chars)",
  "description": "",
  "author": "",
  "entries": [],
  "variables": [
    { "id": "save", "name": "Save", "type": "json", "defaultValue": {}, "aiAccess": "none" }
  ],
  "rules": [],
  "components": [],
  "audioTracks": [],
  "customUI": [],
  "rootComponent": {
    "id": "root",
    "name": "Game",
    "entryFile": "index.tsx",
    "files": { "index.tsx": "export default function Game() { const api = useYumina(); return <div/>; }" },
    "updatedAt": "2026-01-01T00:00:00.000Z",
    "compiled": { "code": "...", "filesHash": "...", "compilerVersion": 1 }
  },
  "settings": { "playerName": "Player" }
}
```

- `rootComponent` is the only thing that makes the card full-screen. No entries are required for the
  UI to mount. A `greeting` entry only adds a first assistant message to `api.messages`. Entries are
  needed once the AI is used.
- `compiled` is optional (the editor stamps it on import); build it anyway with the real
  `compileRootComponent` so compile errors surface in the build.
- Take the exact variable field names from `probeVariables` in `tools/probes/build-probe.mjs`; that
  set passed the real schema.
- Entry file: `export default function Name() {...}`. Do not import React. These names are injected
  as function parameters: `React, useYumina, useAssetFont, Icons, ChatCanvas, Chat, MessageList,
  MessageInput, ModelPickerModal, ModelTrigger, SessionMemoryModal, LoreSlot, LoreButton, LorePanel,
  LoreGroup, LoreSwitch, RigCharacter, RoomParty, loadThree, loadWorld, exports, module`.
  Use `React.useState` etc. `ReactDOM`, `require` and `process` are undefined.
- Root element for a game: `position: relative; width: 100%; height: 100%; overflow: hidden;
  touch-action: none` with the canvas sized from a `ResizeObserver`. `#sandbox-root` is exactly the
  iframe size and is the only scroller; content taller than 100% scrolls it.
- Call `preventDefault()` on game keys (Space and arrows scroll otherwise), expect no key events
  until the first tap/click, and offer an in-card button that calls `api.toggleImmersive()` because
  landscape phones and desktops otherwise lose 6-11% of the width to the sidebar.
- Heavy simulation can go in a Blob-URL worker (wasm allowed there). All code must be inside the
  card: no network, no CDN scripts via fetch, no `importScripts` of remote URLs.

## 8. Gotchas

1. **Plain-HTTP self-hosting renders no custom UI** in Chromium because the sandbox CSP is
   https-only (section 1).
2. **`window.yumina` is undefined.** `initYuminaGlobal` exists (`packages/app/sandbox/yumina-global.ts:50`)
   but nothing in the sandbox calls it. Use the `useYumina()` hook only, and pass the api object to
   non-React code yourself.
3. **Module syntax is stripped by regex, not by a module system** (`run-shape.ts:14-49`). Checked
   with the real functions:
   - any `import ... from "pkg"` is deleted; using the imported name throws ReferenceError at run
     time (`import * as PIXI from "pixi.js"` compiles and then fails). There are no npm packages.
   - `export class Foo {}` and `export async function foo(){}` in a single-file card leave a bare
     `export` and fail with SyntaxError. `export const/let/var/function` are fine.
   - `export { A as default }` is removed and no component is returned. Use
     `export default function Name`.
   - top-level `await` fails.
   - text inside strings, template literals, regex literals and JSX text that looks like
     `import`/`export` is left alone (masked).
4. **Multi-file bundling**: relative imports of `.ts`/`.tsx` files work, including two files with
   the same base name in different folders. A circular import fails the compile ("Circular import:
   index.tsx → a.ts → b.ts → a.ts"). Importing a `.json` file fails (it is parsed as code). When the
   compile fails, `compileRootComponent` returns `null` rather than throwing.
5. **Tailwind is a prebuilt stylesheet, not a JIT.** Standard utilities used by the host exist
   (`flex`, `gap-4`, `p-4`, `grid-cols-3`, `bg-red-500`, `absolute`, `inset-0`, `h-dvh`, `z-50`);
   arbitrary values the host never used do not (`bg-[#1a1a2e]`, `w-[37px]` had no effect, while
   `text-[13px]` happened to exist). Use inline styles or an injected `<style>` for game UI.
6. **Preflight is active**: `button` has transparent background, no border, no padding, default
   cursor; `h1` is 15 px, weight 400, no margin; `canvas` and `img` are `display: block`; `img` has
   `max-width: 100%`; links inherit colour with no underline; lists have no bullets; everything is
   `box-sizing: border-box`.
7. **`1rem` is 15 px**, font is Nunito Sans, `html` has class `dark`, default text colour
   `rgb(232, 226, 210)` on `rgb(18, 19, 22)`.
8. **`user-select: none`** on `html`, `body` and `#sandbox-root`; set `user-select: text` where text
   must be selectable. `html, body` are `overflow: hidden`; `#sandbox-root` is `overflow-y: auto`
   with `overscroll-behavior: contain` (`packages/app/sandbox/index.html:34-42`).
9. **React StrictMode** wraps the card (`packages/app/sandbox/main.tsx`). The production build used
   here does not double-run effects, but a development build would; create and clean up game loops,
   workers and audio contexts idempotently.
10. **Keyboard focus** (section 2) and **host overlay controls** (section 3).
11. **`fetch` is a shim** that returns an empty 200 for `/api/...` paths instead of failing, and
    rejects `data:`/`blob:` URLs. To decode embedded bytes use `atob` / `Uint8Array`, not
    `fetch(dataUrl)`. `WebAssembly.instantiateStreaming(new Response(blob))` works.
12. **Variable metadata is not a validator**: min/max and type are not applied to UI writes, and
    undeclared ids are silently dropped on the server.
13. **`api.storage` is per device and per world**, shared by all sessions of that world on that
    browser, and absent on another device.
14. **Server stores whatever passes the name/description check.** Schema validity is the build's job.
15. **Re-import with the same `id`** opens an "apply to existing card" dialog rather than creating a
    card.
16. The local edition polls local model ports and logs connection errors; never wait for network
    idle in tests.

## 9. Not verified

- yumina.io production: its CSP, sandbox attributes, body limits, rate limits and storage quotas may
  differ from this OSS commit.
- A physical iPhone or any WebKit engine: Safari's WebGL/wasm/worker behaviour, audio unlock,
  safe-area insets, 100dvh with the URL bar, memory limits, touch latency and frame rate.
- Real GPU performance (the runs used SwiftShader).
- Anything needing a model: turns, `callAi`, streaming, rules reacting to variables.
- Asset upload, `@asset:` loading and `fetchAsset` with a real asset.
- Publishing a card, multiplayer rooms, card export.
- Behaviour when the tab is backgrounded.
