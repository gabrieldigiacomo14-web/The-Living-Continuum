#!/usr/bin/env node
/**
 * Build the importable Yumina world.
 *
 *   node tools/build.mjs [--no-yumina] [--dev]
 *
 * 1. esbuild bundles src/ui/app.tsx (and everything it imports) into one
 *    script. React and useYumina are globals the Yumina runtime injects, so
 *    the bundle has no imports. It ends with `export default __lc.default`,
 *    the form Yumina's module stripper turns into the component.
 * 2. The bundle is compiled with the REAL Yumina compiler
 *    (compileRootComponent from the pinned reference checkout) and evaluated
 *    the way the sandbox does (new Function with the injected parameters),
 *    checking that it yields a component function.
 * 3. The world is validated with the REAL worldDefinitionSchema.
 * 4. Writes dist/living-continuum.world.json and dist/game.js. dist/ is
 *    gitignored; this script is the reproducible way to obtain the JSON.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const outDir = path.join(root, "dist");
fs.mkdirSync(outDir, { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

function stableUuid(name) {
  const h = crypto.createHash("sha1").update(`the-living-continuum:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// ── 1. Bundle ───────────────────────────────────────────────────────────
const t0 = Date.now();
const res = await esbuild.build({
  entryPoints: [path.join(root, "src/ui/app.tsx")],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "__lc",
  platform: "browser",
  // ES2019 so esbuild lowers ?? and ?. itself. Yumina's Sucrase pass would
  // otherwise rewrite them, and on minified code (`return(a)??b`) it emits
  // `return_nullishCoalesce(` — a ReferenceError at run time (found on the
  // real host; see research/notes/yumina-platform.md).
  target: ["es2019", "safari14"],
  jsx: "transform",
  jsxFactory: "React.createElement",
  jsxFragment: "React.Fragment",
  minify: !args.has("--dev"),
  legalComments: "none",
  charset: "utf8",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});
const bundle = res.outputFiles[0].text;
if (/\brequire\(|^\s*import\s/m.test(bundle)) throw new Error("bundle still contains module imports");
const source = `${bundle}\nexport default __lc.default;\n`;
const bytes = Buffer.byteLength(source);
fs.writeFileSync(path.join(outDir, "game.js"), source);
console.log(`bundle: ${(bytes / 1024).toFixed(1)} KiB in ${Date.now() - t0} ms`);
// Size budgets, from research/notes/yumina-packaging.md (Yumina OSS a302f566):
// the whole world save is limited to 10 MiB; above about 4.5 MiB of source the
// editor drops the precompiled code to fit; some editor tooling (live
// co-editing, the assistant's syntax scan) gives up on a single file over
// 512 KiB but nothing rejects it.
const BUDGET = { sourceWarn: 4.5 * 1024 * 1024, worldMax: 9.5 * 1024 * 1024, growthWarn: 0.15 };
if (bytes > BUDGET.sourceWarn) console.warn(`WARNING: bundle is ${(bytes / 1048576).toFixed(2)} MiB; above 4.5 MiB Yumina's editor saves without the precompiled code.`);

// ── World definition ───────────────────────────────────────────────────
const json = (id, defaultValue, description) => ({ id, name: id, type: "json", defaultValue, description, aiAccess: "none", category: "custom" });
const world = {
  id: stableUuid("world"),
  version: "21.0.0",
  name: "The Living Continuum",
  description: "A persistent, real-time life on Maple Street. Every life begins. Every life ends. The world continues.",
  author: "The Living Continuum",
  entries: [],
  variables: [
    // Save storage (see src/platform/host.ts VariableStore). Engine-owned;
    // the AI can neither read nor write them.
    { ...json("lc_manifest", "", "Save manifest (engine-owned)") , type: "string" },
    json("lc_save_a", [], "Save generation A (engine-owned)"),
    json("lc_save_b", [], "Save generation B (engine-owned)"),
  ],
  rules: [],
  components: [],
  audioTracks: [],
  customUI: [],
  worldbooks: [
    {
      id: "narrator",
      name: "Narrator",
      description: "Re-voices a conversation line after the game has decided what happened.",
      note: "Called from the interface with api.callAi(\"Narrator\", …) after the engine has committed a conversation's outcome. It may only re-word the line. It cannot change money, items, relationships or anything else; the game ignores everything but the `line` field and drops replies longer than 280 characters.",
      enabled: true,
      activation: { mode: "always" },
      host: "card",
      station: {
        kind: "worker",
        trigger: { on: "ui" },
        task: "You voice one line of dialogue for a character in a grounded, modern, everyday life simulation set on a small American street. You receive the speaker, their traits (each -1..1), the listener, the conversation topic, what the player said, whether it went well, facts_to_keep and the game's draft line. Rewrite the draft as one or two natural spoken sentences in the speaker's voice. Keep every fact, name, number and time from facts_to_keep exactly. Never add events, promises, gifts, money, jobs or information that is not in the draft. No narration, no quotation marks, no emoji.",
        sees: { history: 0, lore: [] },
        output: [{ name: "line", type: "text", hint: "The re-voiced line, one or two sentences." }],
        answer: "json",
        maxTokens: 160,
        temperature: 0.8,
        cooldownSec: 0,
        onError: { timeoutSec: 12, retries: 1 },
      },
      order: 0,
    },
  ],
  rootComponent: {
    id: stableUuid("root"),
    name: "The Living Continuum",
    entryFile: "index.tsx",
    files: { "index.tsx": source },
    updatedAt: new Date(0).toISOString(),
  },
  settings: { playerName: "Player" },
};

// ── 2/3. Real Yumina compile, evaluation and schema check ─────────────
if (!args.has("--no-yumina")) {
  const { loadYuminaToolchain } = await import("./probes/build-probe.mjs");
  const { YUMINA_ROOT } = await import("./yumina-host/config.mjs");
  const tc = await loadYuminaToolchain();
  const t1 = Date.now();
  const compiled = tc.compileRootComponent("index.tsx", world.rootComponent.files);
  if (!compiled) throw new Error("Yumina compileRootComponent returned null");
  if (!tc.isCompiledValid(compiled, "index.tsx", world.rootComponent.files)) throw new Error("compiled stamp failed isCompiledValid");
  const glued = /\b(?:return|typeof|void|in|of|new|delete|throw|case|else|do)_(?:nullishCoalesce|optionalChain|asyncNullishCoalesce|asyncOptionalChain)\b/.exec(compiled.code);
  if (glued) throw new Error(`Sucrase glued a keyword to a helper: "${glued[0]}" — keep the esbuild target at ES2019 or lower`);
  if (/_nullishCoalesce|_optionalChain/.test(compiled.code)) console.warn("note: Sucrase inserted ??/?. helpers; check the bundle target");
  console.log(`yumina compile: ${(compiled.code.length / 1024).toFixed(1)} KiB in ${Date.now() - t1} ms (compilerVersion ${compiled.compilerVersion})`);
  // Evaluate like the sandbox's buildComponent (packages/app/src/lib/tsx/tsx-component-builder.ts): cardCodeBody strips module syntax at run time, then new Function with injected parameters.
  const React = { createElement: () => null, Fragment: "f", useState: () => [null, () => {}], useRef: () => ({ current: null }), useEffect: () => {}, useMemo: (f) => f(), useCallback: (f) => f };
  const params = ["React", "useYumina", "useAssetFont", "Icons", "exports", "module"];
  const { cardCodeBody } = await import(pathToFileURL(path.join(YUMINA_ROOT, "packages/shared/dist/card-code.js")).href);
  let Comp;
  try {
    const fn = new Function(...params, cardCodeBody(compiled.code));
    const mod = { exports: {} };
    Comp = fn(React, undefined, () => {}, {}, mod.exports, mod);
    if (Comp && typeof Comp !== "function" && typeof Comp.default === "function") Comp = Comp.default;
  } catch (e) {
    throw new Error(`compiled code failed to evaluate: ${e.stack ?? e}`);
  }
  if (typeof Comp !== "function") throw new Error(`compiled code did not yield a component (got ${typeof Comp})`);
  console.log(`evaluated: default export is function ${Comp.name || "(anonymous)"}`);
  world.rootComponent.compiled = compiled;
  const parsed = tc.worldDefinitionSchema.safeParse(world);
  if (!parsed.success) throw new Error(`worldDefinitionSchema rejected the world:\n${JSON.stringify(parsed.error.flatten(), null, 2)}`);
  console.log("worldDefinitionSchema: ok");
}

const outPath = path.join(outDir, "living-continuum.world.json");
fs.writeFileSync(outPath, JSON.stringify(world));
const worldBytes = fs.statSync(outPath).size;
console.log(`wrote ${path.relative(root, outPath)} (${(worldBytes / 1024).toFixed(1)} KiB), version ${pkg.version ?? "0"}`);

// Size report and regression check against the committed baseline.
const baselinePath = path.join(root, "tools/size-baseline.json");
const sizes = { bundleBytes: bytes, compiledBytes: world.rootComponent.compiled ? world.rootComponent.compiled.code.length : null, worldBytes };
fs.writeFileSync(path.join(outDir, "size-report.json"), JSON.stringify(sizes, null, 2));
if (worldBytes > BUDGET.worldMax) throw new Error(`world file is ${(worldBytes / 1048576).toFixed(2)} MiB; Yumina refuses a world save over 10 MiB`);
console.log(`size budget: world ${(100 * worldBytes / BUDGET.worldMax).toFixed(1)}% of 9.5 MiB, bundle ${(100 * bytes / BUDGET.sourceWarn).toFixed(1)}% of the 4.5 MiB editor threshold`);
if (process.argv.includes("--update-size-baseline")) {
  fs.writeFileSync(baselinePath, JSON.stringify(sizes, null, 2) + "\n");
  console.log("size baseline updated");
} else if (fs.existsSync(baselinePath)) {
  const base = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
  for (const k of ["bundleBytes", "worldBytes"]) {
    const growth = (sizes[k] - base[k]) / base[k];
    if (growth > BUDGET.growthWarn) console.warn(`WARNING: ${k} grew ${(growth * 100).toFixed(0)}% since the recorded baseline (${base[k]} -> ${sizes[k]}). If intended, rerun with --update-size-baseline.`);
  }
}
