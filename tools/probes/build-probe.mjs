#!/usr/bin/env node
/**
 * Build the platform-probe world.
 *
 *   node tools/probes/build-probe.mjs
 *
 * - reads tools/probes/index.tsx
 * - compiles it with the REAL Yumina compiler: compileRootComponent from
 *   <yumina>/packages/shared/dist/card-code.js (same function the editor uses
 *   when it stamps `rootComponent.compiled` at save time)
 * - validates the whole world with the REAL schema: worldDefinitionSchema from
 *   <yumina>/packages/engine/dist/index.js
 * - writes artifacts-local/probe-world.json (with one greeting entry) and
 *   artifacts-local/probe-world-minimal.json (no entries at all)
 *
 * The emitted JSON is a plain WorldDefinition: the shape the app's
 * "Create -> Import" file picker accepts.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { YUMINA_ROOT, ARTIFACTS } from "../yumina-host/config.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

export async function loadYuminaToolchain() {
  const cardCode = await import(pathToFileURL(path.join(YUMINA_ROOT, "packages/shared/dist/card-code.js")).href);
  const engine = await import(pathToFileURL(path.join(YUMINA_ROOT, "packages/engine/dist/index.js")).href);
  return {
    compileRootComponent: cardCode.compileRootComponent,
    bundleTSX: cardCode.bundleTSX,
    transformTSX: cardCode.transformTSX,
    isCompiledValid: cardCode.isCompiledValid,
    hashRootFiles: cardCode.hashRootFiles,
    COMPILED_FORMAT_VERSION: cardCode.COMPILED_FORMAT_VERSION,
    worldDefinitionSchema: engine.worldDefinitionSchema,
    migrateWorldDefinition: engine.migrateWorldDefinition,
  };
}

/** Stable UUID from a name, so rebuilding does not churn ids. */
function stableUuid(name) {
  const h = crypto.createHash("sha1").update(`the-living-continuum:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function probeVariables() {
  const v = (id, type, defaultValue, extra = {}) => ({
    id, name: id, type, defaultValue,
    // Engine/UI-owned state: never shown to the story AI, never AI-writable.
    aiAccess: "none",
    ...extra,
  });
  return [
    v("probe_num", "number", 0),
    v("probe_str", "string", ""),
    v("probe_bool", "boolean", false),
    v("probe_json", "json", {}),
    v("probe_big", "json", {}),
    v("probe_clamped", "number", 50, { min: 0, max: 100 }),
  ];
}

export async function buildProbeWorld({ withGreeting = true, name = "Platform Probe" } = {}) {
  const tc = await loadYuminaToolchain();
  const source = fs.readFileSync(path.join(here, "index.tsx"), "utf8");
  const files = { "index.tsx": source };
  const entryFile = "index.tsx";

  // Compile exactly as the editor does at save time. The single-file path is
  // transformTSX (Sucrase typescript+jsx, classic runtime, production).
  const single = tc.transformTSX(source, entryFile);
  if (!single.code) throw new Error(`probe index.tsx does not compile: ${single.error}`);
  const compiled = tc.compileRootComponent(entryFile, files);
  if (!compiled) throw new Error("compileRootComponent returned null");
  if (!tc.isCompiledValid(compiled, entryFile, files)) throw new Error("compiled stamp failed its own validity check");

  const world = {
    id: stableUuid(`probe-world:${withGreeting ? "greeting" : "minimal"}`),
    version: "21.0.0",
    name,
    description: "Capability probe for the Yumina custom-UI sandbox. Not a game.",
    author: "the-living-continuum tools",
    entries: withGreeting
      ? [{
          id: "probe-greeting",
          name: "Greeting",
          content: "Probe session started.",
          role: "greeting",
          section: "system-presets",
          position: 0,
          alwaysSend: true,
          enabled: true,
          keywords: [],
        }]
      : [],
    variables: probeVariables(),
    rules: [],
    components: [],
    audioTracks: [],
    customUI: [],
    rootComponent: {
      id: stableUuid("probe-root-component"),
      name: "Probe UI",
      entryFile,
      files,
      updatedAt: "2026-01-01T00:00:00.000Z",
      compiled,
    },
    settings: { playerName: "Player" },
  };

  const parsed = tc.worldDefinitionSchema.safeParse(world);
  if (!parsed.success) {
    throw new Error(`worldDefinitionSchema rejected the probe world:\n${JSON.stringify(parsed.error.flatten(), null, 2)}`);
  }
  return { world, parsed: parsed.data, compiled, toolchain: tc };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  for (const [file, opts] of [
    ["probe-world.json", { withGreeting: true, name: "Platform Probe" }],
    ["probe-world-minimal.json", { withGreeting: false, name: "Platform Probe Minimal" }],
  ]) {
    const { world, compiled } = await buildProbeWorld(opts);
    const out = path.join(ARTIFACTS, file);
    fs.writeFileSync(out, JSON.stringify(world, null, 2));
    console.log(`[build-probe] ${out}`);
    console.log(`  source ${world.rootComponent.files["index.tsx"].length} chars -> compiled ${compiled.code.length} chars, filesHash ${compiled.filesHash}, compilerVersion ${compiled.compilerVersion}`);
    console.log(`  worldDefinitionSchema: OK (${world.entries.length} entries, ${world.variables.length} variables)`);
  }
}
