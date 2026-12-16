# Yumina card packaging: size limits, multi-file root components, WebKit

Scope: Yumina OSS v0.0.89.0, commit `a302f566e7a75c54838a210b218f6a42cbe145f7`, at
`../yumina-oss-reference` (read only). Citations are `path:line` in that checkout. Every experiment ran
on the **real self-hosted Yumina host** (`tools/yumina-host/`, local edition, TLS proxy) or with the
real compiler loaded through `loadYuminaToolchain` (`tools/probes/build-probe.mjs`). This is **not
yumina.io production**, and none of it ran on a physical iPhone. Date: 2026-12-16.

Labels: **[Exp]** verified by experiment. **[Src]** read in source only. **[NV]** not verified.

## 1. The "512 KiB studio file limit" does not exist as an import, save or play limit

At this commit, nothing that imports, saves, compiles or plays a world rejects a `rootComponent` file
because it is larger than 512 KiB. The 512 KiB check in `tools/build.mjs:66` (`bytes > 512 * 1024`)
and the sentence in `docs/DECISIONS.md:32` are limits this project set for itself. The source does not
back them. Every 512 KiB constant in the source is one of these:

| Where | What it does | Effect on a big file |
| --- | --- | --- |
| `packages/server/src/lib/studio-tools/tool-executor.ts:833-838` | The Studio assistant's `validate_world` skips the TSX syntax scan for a file over 512 KiB, and stops scanning after 2 MiB per call. | The file is not scanned. Nothing is rejected. [Src] |
| `packages/server/src/lib/studio-tools/root-ui-reachability.ts:16-18,90,102` | The check for files the entry never imports stops when one file is over 512 KiB, all files together are over 2 MiB, or there are more than 200 files. | The result is "unknown" and no warning is shown. [Src] |
| `packages/server/src/lib/collab-text.ts:36,38,254`; `routes/world-collab-text.ts:42-45,80` | Live co-editing in the editor: one Yjs update can be at most 512 KiB, and a field that holds more than 2,000,000 characters cannot be opened live. | When an update is rejected, the client marks the field `gone` and stops editing it live (`packages/app/src/features/collab/live-text.ts:164-166`). The autosave still writes the card (comment at `collab-text.ts:13-16`). [Src] |
| `packages/server/src/routes/session-media-router.ts:21` | Request body limit of 512 KiB on the session media and `api.sessionStorage` routes. | Applies to runtime storage calls only. [Src; the notes in yumina-platform.md measured the 32 KiB per-value limit] |

The source has no 512 KiB limit on files. The real size limits are these:

| Limit | Value | Side | Source | Evidence |
| --- | --- | --- | --- | --- |
| Whole world save, `POST /api/worlds` and `PATCH /api/worlds/:id` | 10 MiB body | server middleware on `/api/*` (`packages/server/src/index.ts:322`) | `packages/shared/src/constants/limits.ts:106`; `packages/server/src/middleware/request-body-limit.ts:4-8,16-31` | [Exp] |
| The same limit, checked in the editor before it sends anything | 10 MiB. If the JSON is too big, the editor first drops `rootComponent.compiled` (a cache) and checks again. | client (editor save; the importer saves through it) | `packages/app/src/lib/world-save-payload.ts:67-87`; `packages/app/src/stores/editor.ts:5538-5546` | [Exp]: see the table below |
| Any other `/api/*` request, `patchVariables` included | 5 MB | server | `limits.ts:104`; `request-body-limit.ts:7` | [Exp] in yumina-platform.md (6 MB rejected) |
| World schema (`rootComponentSchema`) | no limit on file count, file size or `compiled.code` size | engine zod schema | `packages/engine/src/world/schema.ts:767-793` | [Src] |
| Server validation of a saved world | name 1-50, description up to 100k, `schema` is `z.record(z.unknown())` | server | `packages/shared/src/validation/world.ts:12-24` | [Src] |
| JSON file picked in the import screen | no size check of its own (only the save limit above) | client | `packages/app/src/lib/import-world.ts:435-460` | [Src], plus [Exp] below |
| Studio code view, "upload files/folder" button | 1 MiB per file, 4 MiB in total, 300 files | client, that button only | `packages/app/src/features/studio/panels/code-view-panel.tsx:24-26,87` | [Src] |
| Compiler (`compileRootComponent` / `bundleTSX`) | none | shared | `packages/shared/src/card-code/compile.ts:336-488,577-585` | [Exp]: 6.3 MiB compiled |
| Server compile for a "kept" (sealed) interface | 4,000,000 source characters. Larger sources ship with no interface. | server | `packages/server/src/lib/card-code/stamp.ts:36-38,217-220` | [Src]. Only applies if the creator hides the interface from players. |
| Player copy without source | the server sends only `compiled` when the source is 20,000 characters or more and the stamp matches | server | `packages/server/src/lib/card-code/source.ts:27,38-52` | [Src] |
| Multiplayer rules file / realtime file | 256 KB / 250 KB and 60 files | server | `rules-room.ts:39,177`; `realtime-bundle.ts:22-23,36,64` | [Src]. Not used by this game. |
| `api.sessionStorage` | 32 KiB per value, 256 KiB live, 128 keys, 1000 writes/h | server | `packages/server/src/lib/session-storage-service.ts:10-16` | [Exp] in yumina-platform.md |
| `api.fetchAsset(ref)` | 32 MiB | client | `packages/app/src/lib/fetch-asset-bytes.ts:7` | [Src] |
| Asset upload types | `txt` accepts text/plain, markdown, csv, json. `other` accepts any type that is not active content; html, xml, svg and script are refused. | server | `packages/server/src/lib/asset-upload-types.ts:17-49,64-69`; `asset-mime.ts:49+` | [Src] |
| Asset upload size | `MAX_ASSET_SIZE_*` is defined (image 10 MB, audio 25 MB, font 5 MB, other 10 MB, `limits.ts:98-101`), but at this commit no server or app code uses it. Images are checked by `image-upload-policy.ts:5,45`. Local disk storage has a ceiling of `YUMINA_MAX_UPLOAD_MB` (default 512 MB, `routes/storage.ts:12`). | server | as listed | [Src]. No asset was uploaded. |

### End-to-end size test (real host, Chromium 158, `/app/worlds/create` import → play) [Exp]

Each world had four files. `data/rows.ts` is a single large file holding an array literal.

| Source size | World JSON with `compiled` | What the editor POSTed | Result |
| --- | --- | --- | --- |
| 700 KiB (one file is 700 KiB) | 1.49 MB | 1.49 MB with compiled, 201 | rendered, values correct |
| 4.0 MiB | 8.7 MB | 8.7 MB with compiled, 201 | rendered |
| 6.0 MiB | 13.1 MB | **6.5 MB without compiled** (the cache was dropped), 201 | rendered. The browser compiled it live. Afterwards `GET /api/worlds/:id` showed `compiled` present again (the server stamped it, `source.ts:72`) |
| 11 MiB | 23.9 MB | **nothing sent** | the editor showed: "This world needs 11.4 MB to save; the limit is 10.0 MB." |

Practical ceiling: keep source plus compiled at or under about 10 MiB (about 5 MiB of source) so the
precompiled stamp is saved with the card. Up to about 10 MiB of source still imports, but the stamp is
lost on that save. The world variables, entries and the rest of the world count toward the same
10 MiB.

## 2. Multi-file root components: they work, with rules

### How they work [Src]

- `compileRootComponent(entry, files)` sends a single file through `transformTSX` (Sucrase) and two or
  more files through `bundleTSX` (`compile.ts:577-585`).
- `bundleTSX` / `assembleBundle` (`compile.ts:336-488`):
  1. It builds the import graph with the regex in `parseImports` (`compile.ts:75`). Only specifiers
     that start with `.` are dependencies.
  2. It resolves each specifier relative to the importing file, trying `.tsx .ts .jsx .js ""` and
     then `/index.*` (`compile.ts:109-150`).
  3. It sorts the files in dependency order and rejects circular imports (`compile.ts:356-410`).
  4. It runs Sucrase on each file separately, then removes every `import … from` line
     (`compile.ts:231-233`) and rewrites `export` forms (`compile.ts:239-304`).
  5. Each non-entry file becomes
     `var __mod_<path> = (function(){ var __exports = {}; <import bindings>; <code>; <exports>; return __exports; })();`
     (`compile.ts:424-464`).
  6. The entry's imports become `var X = __mod_y["X"]`. The entry code runs at the top level of the
     function and ends with `return … : <defaultExportName>` (`compile.ts:466-487`).
- Run time: whether the code was stamped or compiled live
  (`packages/app/src/features/chat/world-renderer.tsx:3161-3183`), the sandbox runs
  `buildComponent` → `cardCodeBody` → `stripModuleSyntax`. That regex pass is applied again to the
  whole bundle and then run with `new Function(React, useYumina, …, exports, module, body)`
  (`packages/app/src/lib/tsx/tsx-component-builder.ts:51-135`;
  `packages/shared/src/card-code/run-shape.ts:14-68`). The sandbox has no module system. All files
  run in one function body when the card loads.
- The editor stamps `compiled` when it saves (`packages/app/src/stores/editor.ts:5459-5481`). It skips
  the stamp if any file contains a base64 media data URI of 200 or more characters.
- The docs describe the same feature: `docs/creator/advanced/3d-and-assets.md:229-247` (add a vendor
  bundle of about 500 KB as `three-lib.js` and use `import * as THREE from "./three-lib"`).

### Experiments with the real compiler and evaluation like build.mjs [Exp]

Scripts are in `/tmp/claude-0/s/112110099510/scratchpad/multifile/` (`run.mjs`, `cases.mjs`,
`esb.mjs`, `esb2.mjs`, `size.mjs`).

| Case | Result |
| --- | --- |
| 4 files: `index.tsx` imports `{ step, makeState } from "./engine"`, `* as DATA from "./data/tables"` and `Panel from "./ui/panel"`; `engine.ts` imports `./data/tables`; TypeScript types, subfolders | **OK**. The component rendered the correct values. |
| Named import spread over several lines (`import {\n a,\n b } from "./x"`) | compiles, then **fails at run time**: "Cannot use import statement outside a module" |
| `export class`, `export async function` and `export { inner as renamed }` in a non-entry file | **OK** |
| `export * from "./x"` | compiles, then **fails at run time**: "Unexpected token 'export'" |
| Circular import | compile returns `null`: "Circular import: index.tsx → a.ts → b.ts → a.ts" |
| Side-effect-only `import "./setup"` | the file is **left out silently** (its code never runs) |
| Two files whose names sanitize to the same module name (`lib/engine.ts` and `lib_engine.ts`) | **silent bug**: both become `__mod_lib_engine` and one overwrites the other (`compile.ts:311-316`) |
| `import data from "./data.json"` | compile fails (the JSON is parsed as code) |
| Bare specifier `"engine"` instead of `"./engine"` | the import line is removed, then "E is not defined" at run time |
| esbuild `format:"esm"` fully minified (`import{a as b}from"./data"`) | **fails**. The regexes need whitespace (`import\s+…\s+from\s+'…'`), so the line is not removed. |
| esbuild ESM with `minifyWhitespace:false` (identifiers and syntax still minified) for non-entry files, plus an entry written as `export default function` | **OK** |
| Fully minified ESM, then each `import{…}from"./x"` rewritten to `import { … } from "./x";` on its own line | **OK** |
| An entry produced by esbuild as ESM (`export { Game as default }`) | **no component**. The entry needs `export default function Name` (or `export default <expr>`). |
| Minified esbuild IIFE in each file, with one-line `import`/`export const X = __g.X` glue around it (the pattern `tools/build.mjs` uses) | **OK** |
| Size: the real `dist/game.js` (209 KiB, used as a non-entry file `game.js`) plus `data.ts` of 100 KiB / 600 KiB / 2 MiB / 6 MiB | all **OK**. Compile took 0.34 / 0.50 / 1.45 / 4.3 s in Node, and the output was 0.31 / 0.83 / 2.3 / 6.5 MB. |

End to end on the real host [Exp]: the 4-file world (700 KiB data file) and the 4 MiB variant imported
through the UI, rendered in the real sandbox iframe and computed correct values in **both Chromium and
WebKit**. The server stored all 4 files plus `compiled`.

### Rules for a multi-file card

1. Use relative specifiers only (`./`, `../`). Write every `import` on **one line**, with spaces
   (`import { a, b } from "./x";`). Always import with a binding; never use side-effect-only imports.
2. Allowed exports: `export const/let/var`, `export function`, `export class` and `export { a as b }`
   (in non-entry files). Do not use `export *`.
3. The entry file must contain `export default function Name(){}`. The current
   `export default __lc.default;` also works.
4. No circular imports and no `.json` imports. Put data in `.ts` / `.js` as `export const`.
5. Module names must stay unique after `path.replace(/\.[^.]+$/,"").replace(/[^a-zA-Z0-9_]/g,"_")`.
6. All files are evaluated when the card loads, in dependency order. Splitting into files does not make
   anything lazy.

## 3. What this means for The Living Continuum

- At about 210 KiB of code and about 436 KiB of world, the game uses roughly 4% of the real limit
  (10 MiB world save). The 512 KiB throw in `tools/build.mjs:66` blocks growth that Yumina accepts.
  Suggested replacement: check `worldBytes` (with `compiled`) ≤ about 9.5 MiB as the hard error, and
  warn when the source goes over about 4.5 MiB (above that the stamp is dropped on save). If the
  project wants a per-file guard for the Studio's live co-editing (a 512 KiB single update), make it a
  warning.
- Splitting into files is optional. It is useful for keeping files readable in the Studio code view, and
  it keeps one file from going over 512 KiB, which the assistant's `validate_world` and the live
  co-editing handle badly. It does not change the size budget, the load time or what is lazy. If the
  game is split, the safest pattern, already verified, is:
  - `index.tsx`: a small entry with one-line imports and `export default function`.
  - `game.js`: the esbuild IIFE bundle with `export default __lc.default;`, or several esbuild IIFE
    bundles each followed by `export const X = __g.X;` glue.
  - `data/*.ts`: plain `export const TABLE = [...]` files, generated.

  Or emit non-entry files from esbuild ESM with `minifyWhitespace:false`. Fully minified ESM must not
  be used without rewriting its import statements. In `tools/build.mjs`, assert after
  `compileRootComponent` that the stamped code contains no `import`/`export` statement, as it does now
  for a single file.
- Large data at run time, other than code:
  - **Entries with `audience: "player"`** [Exp]: a 716,800-character entry came through in full via
    `api.getEntry(name)` / `api.entries` on the real host. Source: these entries are not injected into
    the AI prompt (`packages/engine/src/lorebook/entry-audience.ts:10-19`), and they are pushed to the
    sandbox with their content (`world-renderer.tsx:3288-3310`; `packages/app/sandbox/sandbox-context.tsx:177,188`).
    Disabled entries are filtered out. They count toward the 10 MiB world.
  - **Assets** [Src, NV]: a binary or JSON table uploaded as `txt` or `other`, then
    `api.fetchAsset("@asset:<id>")` (up to 32 MiB). It stays out of the world JSON, so it does not count
    toward the 10 MiB. It needs an upload step per card, and the card depends on that asset id. Upload
    and fetch of a real asset were not exercised.
  - **Variables** are not suitable for static data. A JSON `defaultValue` is part of the world, and every
    `setVariable` re-sends **all** session variables (see yumina-platform.md §4). Keep variables for
    saves.
  - **Compressed strings** in source: `DecompressionStream` works in the sandbox (yumina-platform.md §2),
    so a base64 gzip string decoded at startup can shrink a data table. Do not use a
    `data:(image|audio|video|font)/…;base64,` prefix: it would be extracted as an asset and would skip
    the stamp.
- **[NV]** yumina.io production could enforce different body limits or Studio rules. The hosted
  Yumina MCP tool descriptions for `write_custom_ui` / `edit_custom_ui` mention no size limit.

## 4. Playwright WebKit in this environment [Exp]

- The installed Playwright is 1.63.0 at `/opt/node-tools/node_modules/playwright` (`require("playwright")`
  from this repository resolves there). It expects WebKit revision 2359 ("26.6"). Chromium-1243 in
  `/opt/pw-browsers` was not touched.
- Download into a separate directory (it worked; the CDN was reachable through the proxy):
  ```sh
  env -u PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD \
    PLAYWRIGHT_BROWSERS_PATH=/tmp/claude-0/s/112110099510/scratchpad/pw-webkit \
    node /opt/node-tools/node_modules/playwright/cli.js install webkit
  ```
- The first launch failed with: `Host system is missing dependencies to run browsers. Missing libraries:
  libgtk-4.so.1 libgraphene-1.0.so.0 libevent-2.1.so.7 libgstgl-1.0.so.0 libgstcodecparsers-1.0.so.0
  libavif.so.16 libwayland-server.so.0 libmanette-0.2.so.0 libenchant-2.so.2 libsecret-1.so.0
  libGLESv2.so.2`. The apt lists were empty, so this fixed it (archive.ubuntu.com was reachable; about
  125 Ubuntu packages were installed into **this container only**, so a new session must repeat it):
  ```sh
  apt-get update
  PLAYWRIGHT_BROWSERS_PATH=/tmp/claude-0/s/112110099510/scratchpad/pw-webkit DEBIAN_FRONTEND=noninteractive \
    node /opt/node-tools/node_modules/playwright/cli.js install-deps webkit
  ```
- Launch, either way:
  - with `PLAYWRIGHT_BROWSERS_PATH=<that dir>` and `require("playwright").webkit.launch()`, or
  - in the same process as Chromium, with no environment change:
    `webkit.launch({ executablePath: "/tmp/claude-0/s/112110099510/scratchpad/pw-webkit/webkit-2359/pw_run.sh" })`.

  Both were verified: WebKit 26.6 and Chromium 158 ran together. The user agent is Safari 26.6 on
  macOS.
- TLS: with `browser.newContext({ ignoreHTTPSErrors: true })` WebKit loaded
  `https://127.0.0.1:3317` through `tools/yumina-host/tls-proxy.mjs` (self-signed certificate).
  `importAndPlay({ browser: webkitBrowser, … })` imported worlds through the UI and rendered the
  sandbox. The real `dist/living-continuum.world.json` mounted in WebKit at a mobile viewport: the
  character-creation screen showed "MAPLE STREET, LAKEVIEW … FIRST NAME LAST NAME PRONOUNS". The
  screenshot is at `/tmp/claude-0/s/112110099510/scratchpad/e2e/game-webkit-mobile.png`. WebKit also
  logs "Viewport argument key interactive-widget not recognized" and the host's usual local-model
  polling errors.
- Caveat: Playwright WebKit (WPE/GTK build on Linux) is not iOS Safari. It does not show the iPhone
  memory limits, the real GPU, audio unlock, safe-area insets or the toolbar's effect on `100dvh`.
- In the run where the import redirected to `/app/studio/...`, `importAndPlay` once raced with that
  redirect ("navigation interrupted"). It passed on retry. This is a harness timing issue, not a
  WebKit one.
- The scratch directory is not durable. To keep WebKit across sessions, put the two install commands
  in the environment's setup script, with a browsers directory outside `/opt/pw-browsers`.
