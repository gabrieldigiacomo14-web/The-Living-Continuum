// Adapter to the Yumina card SDK (useYumina()), pinned against Yumina OSS
// v0.0.89.0 (a302f566). Everything here degrades honestly when a capability
// is missing: a local browser harness has no cloud save and no AI.

import type { SaveStore } from "../sim/save";

export interface YuminaApi {
  capabilities?: { canPersistSession?: boolean; canUseSessionApis?: boolean; canSendMessage?: boolean };
  mode?: string;
  readOnly?: boolean;
  worldId?: string;
  sessionId?: string;
  storage?: { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; remove(k: string): Promise<void> };
  variables?: Record<string, unknown>;
  patchVariables?: (values: Record<string, unknown>) => Promise<unknown>;
  sessionStorage?: {
    get(k: string): Promise<{ value: unknown; version: number; exists: boolean }>;
    set(k: string, v: unknown, o: { expectedVersion: number }): Promise<{ value: unknown; version: number; exists: boolean }>;
  };
  callAi?: (ai: string, input?: string | Record<string, unknown>) => Promise<{ text: string; fields: Record<string, unknown>; fallback: boolean } | null>;
  showToast?: (msg: string, type?: "success" | "error" | "info") => void;
  toggleImmersive?: () => void;
  isFullscreen?: () => boolean;
  fullscreenActive?: boolean;
  canvasMode?: string;
}

/** Per-save cloud storage. Values are versioned; we track the versions we've seen. */
export class SessionStore implements SaveStore {
  name = "Yumina save storage (cloud, per save)";
  private versions = new Map<string, number>();
  constructor(private api: YuminaApi) {}
  async get(key: string): Promise<string | null> {
    const r = await this.api.sessionStorage!.get(key);
    this.versions.set(key, r.version);
    return r.exists && typeof r.value === "string" ? r.value : null;
  }
  async set(key: string, value: string): Promise<void> {
    if (!this.versions.has(key)) await this.get(key);
    try {
      const r = await this.api.sessionStorage!.set(key, value, { expectedVersion: this.versions.get(key) ?? 0 });
      this.versions.set(key, r.version);
    } catch (e) {
      // A conflict means another device or tab wrote since we read: re-read the
      // version and write once more (this tab is the only writer of the save).
      if (!/CONFLICT/i.test(String((e as Error).message ?? e))) throw e;
      await this.get(key);
      const r = await this.api.sessionStorage!.set(key, value, { expectedVersion: this.versions.get(key) ?? 0 });
      this.versions.set(key, r.version);
    }
  }
}

/** Browser-local, world-scoped storage. Survives reloads on this device only. */
export class LocalStore implements SaveStore {
  name = "Yumina browser storage (this device only)";
  constructor(private api: YuminaApi) {}
  get(key: string): Promise<string | null> {
    return this.api.storage!.get(key);
  }
  set(key: string, value: string): Promise<void> {
    return this.api.storage!.set(key, value);
  }
}

/** Declared JSON card variables holding the save (see tools/build.mjs). */
export const SAVE_VARIABLES = { manifest: "lc_manifest", a: "lc_save_a", b: "lc_save_b" } as const;

/**
 * Per-save server state through declared json variables and patchVariables.
 * Measured on the self-hosted Yumina host (research/notes/yumina-platform.md):
 * up to 5 MB per request, survives reload and a new browser context.
 * Each generation is one variable holding an array of chunks.
 */
export class VariableStore implements SaveStore {
  name = "Yumina save variables (server, per save)";
  maxValueBytes = 3_500_000;
  private pending: Record<string, string[]> = {};
  constructor(private api: YuminaApi) {}
  private varFor(key: string): { id: string; index: number } | null {
    if (key === "lc.manifest") return { id: SAVE_VARIABLES.manifest, index: -1 };
    const m = /^lc\.(a|b)\.(\d+)$/.exec(key);
    if (!m) return null;
    return { id: m[1] === "a" ? SAVE_VARIABLES.a : SAVE_VARIABLES.b, index: Number(m[2]) };
  }
  async get(key: string): Promise<string | null> {
    const v = this.varFor(key);
    if (!v) return null;
    const raw = this.api.variables?.[v.id];
    if (v.index < 0) return typeof raw === "string" && raw ? raw : null;
    const arr = Array.isArray(raw) ? raw : null;
    const part = arr?.[v.index];
    return typeof part === "string" ? part : null;
  }
  async set(key: string, value: string): Promise<void> {
    const v = this.varFor(key);
    if (!v) throw new Error(`Unknown save key ${key}`);
    if (v.index < 0) {
      await this.api.patchVariables!({ [v.id]: value });
      this.pending = {};
      return;
    }
    const arr = (this.pending[v.id] ??= []);
    if (v.index === 0) arr.length = 0;
    arr[v.index] = value;
    await this.api.patchVariables!({ [v.id]: arr.slice() });
  }
}

export function pickStore(api: YuminaApi | null): SaveStore | null {
  if (!api) return null;
  if (api.patchVariables && api.variables && !api.readOnly && api.mode !== "guest-preview" && api.variables[SAVE_VARIABLES.manifest] !== undefined) return new VariableStore(api);
  if (api.sessionStorage && api.capabilities?.canPersistSession !== false && !api.readOnly && api.mode !== "guest-preview") return new SessionStore(api);
  if (api.storage) return new LocalStore(api);
  return null;
}

/** Name of the card-declared AI used to voice conversations (see tools/build.mjs). */
export const NARRATOR_AI = "Narrator";
