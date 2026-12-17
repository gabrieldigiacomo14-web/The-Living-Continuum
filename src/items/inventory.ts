// Containers, stacks and individual possessions. Every physical thing lives
// in exactly one container (a fridge, a cupboard, a shop shelf, a person's
// bag, the inside of a first-aid kit). Moving, consuming and producing go
// through these functions so nothing is duplicated or lost by accident.
//
// Two kinds of thing:
//  - a Stack: interchangeable units (slices of bread, tablets);
//  - an ItemInstance: one particular possession with a condition, an owner
//    and a history (this frying pan, that backpack).

import { ITEMS, MATERIALS } from "./defs";
import { TICKS_PER_HOUR } from "../core/time";

export interface Stack {
  item: string;
  qty: number;
  /** Accumulated ageing in ticks (cold storage accumulates more slowly). */
  rot: number;
  /** Where this stack entered the world: "shop:market", "recipe:pasta", "start"… */
  origin: string;
}

/** Wear runs from 0 (new) to this (destroyed), in five visible levels as in CDDA. */
export const DAMAGE_MAX = 4000;

export interface ItemInstance {
  id: string;
  def: string;
  /** Person, household or business it belongs to. */
  ownerId: string;
  /** 0 new … 4000 destroyed. */
  damage: number;
  /** Workmanship: 1 is a decent factory product; hand-made things vary. */
  quality: number;
  /** Where it entered the world: "shop:biz.market", "made:p.player", "owned-before-start". */
  origin: string;
  /** Tick it was made or bought (negative = before the simulation started). */
  since: number;
  /** Times used as a tool. */
  uses: number;
}

export type ContainerKind = "bag" | "hands" | "fridge" | "freezer" | "cupboard" | "drawer" | "cabinet" | "shelf" | "stock" | "inside";

export interface Container {
  id: string;
  /** Person, household or business that owns the contents. */
  ownerId: string;
  /** Litres. */
  capacity: number;
  /** Multiplier on ageing; a refrigerator is 0.25, a freezer 0.02. */
  rotRate: number;
  stacks: Stack[];
  /** Individual possessions kept here. */
  items: ItemInstance[];
  label: string;
  kind?: ContainerKind;
  /** Kilograms it is built to take; undefined = no practical limit. */
  maxWeight?: number;
  /** Furniture it is part of, when its id is not the furniture's own (a freezer compartment). */
  at?: string;
  /** The item this is the inside of. */
  inItem?: string;
  /** Most separate things it holds (a pair of hands holds one). */
  slots?: number;
}

export type Store = Record<string, Container>;

export function newContainer(id: string, ownerId: string, label: string, capacity: number, opts: Partial<Container> = {}): Container {
  return { id, ownerId, capacity, rotRate: 1, stacks: [], items: [], label, ...opts };
}

export const insideId = (itemId: string): string => `in.${itemId}`;

export function usedVolume(c: Container): number {
  let v = 0;
  for (const s of c.stacks) v += (ITEMS[s.item]?.volume ?? 0) * s.qty;
  for (const it of c.items) v += ITEMS[it.def]?.volume ?? 0;
  return v;
}

/** Weight of one possession including whatever is inside it. */
export function instanceWeight(it: ItemInstance, store: Store, depth = 0): number {
  const own = ITEMS[it.def]?.weight ?? 0;
  const inside = store[insideId(it.id)];
  return own + (inside && depth < 6 ? containerWeight(inside, store, depth + 1) : 0);
}

/** Kilograms of everything in the container, nested contents included. */
export function containerWeight(c: Container, store: Store, depth = 0): number {
  let w = 0;
  for (const s of c.stacks) w += (ITEMS[s.item]?.weight ?? 0) * s.qty;
  for (const it of c.items) w += instanceWeight(it, store, depth);
  return w;
}

/** Number of separate kinds of thing in the container (for slot-limited holders). */
export function usedSlots(c: Container): number {
  return c.items.length + new Set(c.stacks.map((s) => s.item)).size;
}

export function freeVolume(c: Container): number {
  return c.capacity - usedVolume(c);
}

export function countItem(c: Container, item: string, includeSpoiled = false): number {
  let n = 0;
  for (const s of c.stacks) if (s.item === item && (includeSpoiled || !isSpoiled(s))) n += s.qty;
  return n;
}

export function isSpoiled(s: Stack): boolean {
  const shelf = ITEMS[s.item]?.shelfHours;
  return shelf !== undefined && s.rot >= shelf * TICKS_PER_HOUR;
}

/** 0 fresh … 1 at the point of spoiling. */
export function staleness(s: Stack): number {
  const shelf = ITEMS[s.item]?.shelfHours;
  if (shelf === undefined) return 0;
  return Math.min(1.5, s.rot / (shelf * TICKS_PER_HOUR));
}

/**
 * How many units of `item` fit in the container right now, by volume and,
 * when a store is given, by the weight the container is built for.
 */
export function roomFor(c: Container, item: string, store?: Store): number {
  const def = ITEMS[item];
  const vol = def?.volume ?? 0;
  let n = vol <= 0 ? Number.MAX_SAFE_INTEGER : Math.max(0, Math.floor((freeVolume(c) + 1e-9) / vol));
  if (c.slots !== undefined && usedSlots(c) >= c.slots && !c.stacks.some((s) => s.item === item)) return 0;
  if (store && c.maxWeight !== undefined && (def?.weight ?? 0) > 0) {
    n = Math.min(n, Math.max(0, Math.floor((c.maxWeight - containerWeight(c, store) + 1e-9) / def!.weight)));
  }
  return n;
}

/** Adds up to qty units; returns how many were added. */
export function addItems(c: Container, item: string, qty: number, origin: string, rot = 0, store?: Store): number {
  const n = Math.min(qty, roomFor(c, item, store));
  if (n <= 0) return 0;
  // Merge with a stack of similar age so a fridge does not fill with slivers.
  const tol = TICKS_PER_HOUR * 6;
  const existing = c.stacks.find((s) => s.item === item && Math.abs(s.rot - rot) <= tol && isSpoiled(s) === false);
  if (existing && !(ITEMS[item]?.shelfHours !== undefined && rot >= ITEMS[item]!.shelfHours! * TICKS_PER_HOUR)) {
    // Weighted age keeps total "freshness" honest.
    existing.rot = Math.round((existing.rot * existing.qty + rot * n) / (existing.qty + n));
    existing.qty += n;
  } else {
    c.stacks.push({ item, qty: n, rot, origin });
  }
  return n;
}

/** Removes up to qty unspoiled units, oldest first. Returns removed stacks. */
export function takeItems(c: Container, item: string, qty: number, allowSpoiled = false): Stack[] {
  const out: Stack[] = [];
  const candidates = c.stacks.filter((s) => s.item === item && (allowSpoiled || !isSpoiled(s))).sort((a, b) => b.rot - a.rot);
  let need = qty;
  for (const s of candidates) {
    if (need <= 0) break;
    const n = Math.min(need, s.qty);
    s.qty -= n;
    need -= n;
    out.push({ item, qty: n, rot: s.rot, origin: s.origin });
  }
  c.stacks = c.stacks.filter((s) => s.qty > 0);
  return out;
}

/**
 * Moves units between containers. Never duplicates: what does not fit stays
 * in the source. Returns the number moved.
 */
export function moveItems(from: Container, to: Container, item: string, qty: number, allowSpoiled = true, store?: Store): number {
  if (from === to) return 0;
  const can = Math.min(qty, roomFor(to, item, store), countItem(from, item, allowSpoiled));
  if (can <= 0) return 0;
  const taken = takeItems(from, item, can, allowSpoiled);
  let moved = 0;
  for (const s of taken) moved += addItems(to, s.item, s.qty, s.origin, s.rot);
  return moved;
}

// ── Individual possessions ────────────────────────────────────────────

/** 0 like new … 4 falling apart; 5 = broken beyond use. */
export function damageLevel(it: ItemInstance): number {
  if (it.damage >= DAMAGE_MAX) return 5;
  return Math.min(4, Math.floor((it.damage + 999) / 1000));
}

const CONDITION_WORDS = ["like new", "lightly used", "worn", "well worn", "falling apart", "broken"];
export function conditionWord(it: ItemInstance): string {
  return CONDITION_WORDS[damageLevel(it)]!;
}

export const isBroken = (it: ItemInstance): boolean => it.damage >= DAMAGE_MAX;

/** Resale value in US cents: a fifth off per level of wear, scaled by workmanship; scrap once broken. */
export function instanceValueUs(it: ItemInstance): number {
  const base = ITEMS[it.def]?.value ?? 0;
  if (isBroken(it)) return Math.round(base * 0.03);
  return Math.round(base * Math.max(0.1, 1 - 0.2 * damageLevel(it)) * Math.min(1.6, Math.max(0.4, it.quality)));
}

/** The level a tool currently offers for a quality: worn tools do the job worse, broken ones not at all. */
export function toolLevel(it: ItemInstance, quality: string): number {
  const base = ITEMS[it.def]?.qualities?.[quality] ?? 0;
  if (base <= 0 || isBroken(it)) return 0;
  // A badly worn tool loses a level but a basic one still works until it breaks.
  return damageLevel(it) >= 4 ? Math.max(1, base - 1) : base;
}

/** Best usable tool for a quality among the given containers (bag first if listed first). */
export function findTool(containers: Container[], quality: string, level: number): { c: Container; it: ItemInstance } | null {
  let best: { c: Container; it: ItemInstance } | null = null;
  let bestLvl = 0;
  for (const c of containers) {
    for (const it of c.items) {
      const l = toolLevel(it, quality);
      if (l >= level && (l > bestLvl || (l === bestLvl && best !== null && it.damage < best.it.damage))) {
        best = { c, it };
        bestLvl = l;
      }
    }
  }
  return best;
}

/** Wear from one use as a tool. Returns true if this use broke it. */
export function wearTool(it: ItemInstance, uses = 1, careful = 1): boolean {
  const def = ITEMS[it.def];
  const per = (def?.wear ?? 1) * (def?.material ? MATERIALS[def.material].wear : 1) * careful / Math.max(0.5, it.quality);
  const was = isBroken(it);
  it.damage = Math.min(DAMAGE_MAX, it.damage + per * uses);
  it.uses += uses;
  return !was && isBroken(it);
}

export function locate(store: Store, itemId: string): { c: Container; it: ItemInstance } | null {
  for (const c of Object.values(store)) {
    const it = c.items.find((x) => x.id === itemId);
    if (it) return { c, it };
  }
  return null;
}

/** True if container `inner` is the inside of `itemId` or of anything packed within it. */
function isWithin(store: Store, inner: Container, itemId: string): boolean {
  let c: Container | undefined = inner;
  for (let depth = 0; c && depth < 8; depth++) {
    if (!c.inItem) return false;
    if (c.inItem === itemId) return true;
    c = locate(store, c.inItem)?.c;
  }
  return false;
}

/** How deep a container sits inside other items (0 = a fridge, a bag; 1 = a kit in the bag). */
export function nestingDepth(store: Store, c: Container): number {
  let d = 0;
  let cur: Container | undefined = c;
  while (cur?.inItem && d < 8) {
    d++;
    cur = locate(store, cur.inItem)?.c;
  }
  return d;
}

/** Why this possession cannot go into the container, or null if it can. */
export function whyNotInto(store: Store, it: ItemInstance, to: Container): string | null {
  const def = ITEMS[it.def];
  if (!def) return "Unknown item.";
  if (to.items.includes(it)) return "It's already there.";
  if (to.inItem === it.id || isWithin(store, to, it.id)) return "It can't go inside itself.";
  if (def.bulky && to.kind !== "hands" && to.kind !== "cupboard" && to.kind !== "stock" && to.kind !== "shelf") return `The ${def.name} is too awkward for that; carry it in your hands.`;
  if (to.slots !== undefined && usedSlots(to) >= to.slots) return to.kind === "hands" ? "Your hands are full." : "There's no room.";
  if (def.volume > freeVolume(to) + 1e-9) return `The ${def.name} doesn't fit.`;
  if (to.maxWeight !== undefined && containerWeight(to, store) + instanceWeight(it, store) > to.maxWeight + 1e-9) return "That would be too heavy for it.";
  if (def.storage && nestingDepth(store, to) >= 2) return "That's packed too deep already.";
  return null;
}

/**
 * Moves one possession between containers. Returns a reason if it could not
 * be moved; on success the item is in `to` and nowhere else.
 */
export function moveInstance(store: Store, itemId: string, to: Container): string | null {
  const found = locate(store, itemId);
  if (!found) return "That isn't here any more.";
  const why = whyNotInto(store, found.it, to);
  if (why) return why;
  found.c.items.splice(found.c.items.indexOf(found.it), 1);
  to.items.push(found.it);
  return null;
}

/** Number of non-broken possessions of a kind in a container. */
export function countInstances(c: Container, def: string): number {
  let n = 0;
  for (const it of c.items) if (it.def === def && !isBroken(it)) n++;
  return n;
}

/** Every possession in the store, wherever it is. Used by conservation checks. */
export function allInstances(store: Store): ItemInstance[] {
  const out: ItemInstance[] = [];
  for (const c of Object.values(store)) out.push(...c.items);
  return out;
}

export function ageContainer(c: Container, ticks: number, rate = c.rotRate): void {
  for (const s of c.stacks) {
    if (ITEMS[s.item]?.shelfHours !== undefined) s.rot += ticks * rate;
  }
}

export function totalKcal(c: Container): number {
  let k = 0;
  for (const s of c.stacks) if (!isSpoiled(s)) k += (ITEMS[s.item]?.kcal ?? 0) * s.qty;
  return k;
}

export function totalUnits(c: Container): number {
  let n = 0;
  for (const s of c.stacks) n += s.qty;
  return n;
}
