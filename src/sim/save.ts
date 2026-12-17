// Save and load. The state is plain JSON; static geometry is regenerated
// from seed + genVersion. Saves are split into chunks (Yumina's per-save
// cloud storage accepts values up to 32 KB) and written double-buffered:
// chunks for generation A or B first, the manifest that points at them last.
// A write interrupted half-way leaves the previous manifest, and so the
// previous complete save, in place.

import { hashString, subRng } from "../core/rng";
import { ageOn, dateTimeOf } from "../core/time";
import { generateMap } from "../world/map";
import { ensureProvisions } from "./possessions";
import { ensureFixtures } from "./craft";
import { newBody, OUTFITS } from "./body";
import { Game } from "./game";
import { SAVE_SCHEMA, type GameState } from "./types";

export const SAVE_FORMAT = "living-continuum-save";
export const CHUNK_BYTES = 30000;
const MANIFEST_KEY = "lc.manifest";

export interface SaveStore {
  name: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  /** Largest value this store accepts, in UTF-8 bytes once JSON-encoded. */
  maxValueBytes?: number;
}

export interface Manifest {
  format: string;
  schema: number;
  gen: "a" | "b";
  chunks: number;
  bytes: number;
  hash: number;
  tick: number;
  worldId: string;
  playerName: string;
}

const enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
function byteLen(s: string): number {
  return enc ? enc.encode(s).length : s.length * 3;
}

export function serialize(g: Game): string {
  g.state.rng = g.rng.state;
  return JSON.stringify(g.state);
}

/** Splits a string so each piece, once JSON-encoded, stays under maxBytes. */
export function chunkString(s: string, maxBytes = CHUNK_BYTES): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    let size = Math.min(s.length - i, Math.floor(maxBytes / 2));
    // Grow while it fits, then back off.
    while (i + size < s.length && byteLen(JSON.stringify(s.slice(i, i + Math.min(s.length - i, Math.floor(size * 1.25))))) <= maxBytes) size = Math.min(s.length - i, Math.floor(size * 1.25));
    while (size > 1 && byteLen(JSON.stringify(s.slice(i, i + size))) > maxBytes) size = Math.floor(size * 0.9);
    // Never split a UTF-16 surrogate pair.
    const c = s.charCodeAt(i + size - 1);
    if (c >= 0xd800 && c <= 0xdbff) size--;
    out.push(s.slice(i, i + size));
    i += size;
  }
  return out;
}

export async function writeSave(store: SaveStore, g: Game): Promise<Manifest> {
  const json = serialize(g);
  const prev = await readManifest(store);
  const gen: "a" | "b" = prev?.gen === "a" ? "b" : "a";
  const chunks = chunkString(json, store.maxValueBytes ?? CHUNK_BYTES);
  for (let i = 0; i < chunks.length; i++) await store.set(`lc.${gen}.${i}`, chunks[i]!);
  const m: Manifest = { format: SAVE_FORMAT, schema: SAVE_SCHEMA, gen, chunks: chunks.length, bytes: json.length, hash: hashString(json), tick: g.state.tick, worldId: g.state.worldId, playerName: `${g.player.first} ${g.player.last}` };
  await store.set(MANIFEST_KEY, JSON.stringify(m));
  return m;
}

export async function readManifest(store: SaveStore): Promise<Manifest | null> {
  const raw = await store.get(MANIFEST_KEY);
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as Manifest;
    return m.format === SAVE_FORMAT ? m : null;
  } catch {
    return null;
  }
}

export async function readSave(store: SaveStore): Promise<{ state: GameState; manifest: Manifest } | { error: string } | null> {
  const m = await readManifest(store);
  if (!m) return null;
  let json = "";
  for (let i = 0; i < m.chunks; i++) {
    const part = await store.get(`lc.${m.gen}.${i}`);
    if (part === null) return { error: `Save chunk ${i + 1} of ${m.chunks} is missing.` };
    json += part;
  }
  if (json.length !== m.bytes || hashString(json) !== m.hash) return { error: "The save failed its integrity check." };
  try {
    const state = migrate(JSON.parse(json));
    return { state, manifest: m };
  } catch (e) {
    return { error: `The save could not be read: ${(e as Error).message}` };
  }
}

/** Ordered, idempotent migrations from older schemas. */
export function migrate(raw: unknown): GameState {
  const s = raw as GameState;
  if (!s || typeof s !== "object" || typeof s.tick !== "number" || !s.people || !s.ledger) throw new Error("not a Living Continuum state");
  if (s.schema > SAVE_SCHEMA) throw new Error(`save schema ${s.schema} is newer than this build (${SAVE_SCHEMA})`);
  if (s.schema < 2) {
    // 2: the body (weight, digestion, sleep debt, conditions), outfits, prescriptions and debts.
    const day = dateTimeOf(s.tick).day;
    for (const p of Object.values(s.people)) {
      p.body ??= newBody(subRng(s.seed, "body", p.id), ageOn(p.birth, day), p.pronoun);
      p.outfit ??= { ...OUTFITS.everyday! };
      p.wardrobe ??= p.isPlayer ? ["light", "everyday", "sweater", "jacket"] : ["light", "everyday", "sweater", "raincoat", "jacket", "coat"];
      p.prescriptions ??= {};
      // The short-term energy pool used to run to 2400 and below zero.
      p.needs.kcal = Math.max(0, Math.min(2000, p.needs.kcal));
    }
    s.debts ??= [];
    s.schema = 2;
  }
  if (s.schema < 3) {
    // 3: individual possessions, freezer compartments, kitchen drawers, medicine cabinets, hands and worn bags.
    // The map is regenerated from the seed, so the same furniture gets the same containers as in a new world.
    ensureProvisions(s, generateMap(s.seed));
    s.schema = 3;
  }
  if (s.schema < 4) {
    // 4: theory, proficiencies, qualifications, appliance wear and unfinished bench jobs.
    const day = dateTimeOf(s.tick).day;
    for (const p of Object.values(s.people)) {
      p.theory ??= {};
      p.profs ??= {};
      p.skillUsed ??= {};
      p.quals ??= ageOn(p.birth, day) >= 19 ? ["high_school"] : [];
      for (const k of ["repair", "woodwork", "sewing", "electronics", "firstaid"] as const) p.skills[k] ??= 0;
    }
    if (s.people["p.elder"] && !s.people["p.elder"].skills.woodwork) {
      s.people["p.elder"].skills.woodwork = 9800;
      s.people["p.elder"].skills.repair = 4400;
    }
    ensureFixtures(s, generateMap(s.seed));
    s.schema = 4;
  }
  return s;
}

export function loadGame(state: GameState): Game {
  return new Game(state);
}

/** In-memory store for tests and as a last-resort fallback. */
export class MemoryStore implements SaveStore {
  name = "memory (not persistent)";
  data = new Map<string, string>();
  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }
}
