// Containers and stacks. Every physical thing lives in exactly one container
// (a fridge, a cupboard, a shop shelf, a person's bag). Moving, consuming and
// producing go through these functions so quantities are conserved.

import { ITEMS } from "./defs";
import { TICKS_PER_HOUR } from "../core/time";

export interface Stack {
  item: string;
  qty: number;
  /** Accumulated ageing in ticks (cold storage accumulates more slowly). */
  rot: number;
  /** Where this stack entered the world: "shop:market", "recipe:pasta", "start"… */
  origin: string;
}

export interface Container {
  id: string;
  /** Person, household or business that owns the contents. */
  ownerId: string;
  /** Litres. */
  capacity: number;
  /** Multiplier on ageing; a refrigerator is 0.15. */
  rotRate: number;
  stacks: Stack[];
  label: string;
}

export function usedVolume(c: Container): number {
  let v = 0;
  for (const s of c.stacks) v += (ITEMS[s.item]?.volume ?? 0) * s.qty;
  return v;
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

/** How many units of `item` fit in the container right now. */
export function roomFor(c: Container, item: string): number {
  const vol = ITEMS[item]?.volume ?? 0;
  if (vol <= 0) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.floor((freeVolume(c) + 1e-9) / vol));
}

/** Adds up to qty units; returns how many were added. */
export function addItems(c: Container, item: string, qty: number, origin: string, rot = 0): number {
  const n = Math.min(qty, roomFor(c, item));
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
export function moveItems(from: Container, to: Container, item: string, qty: number, allowSpoiled = true): number {
  const can = Math.min(qty, roomFor(to, item), countItem(from, item, allowSpoiled));
  if (can <= 0) return 0;
  const taken = takeItems(from, item, can, allowSpoiled);
  let moved = 0;
  for (const s of taken) moved += addItems(to, s.item, s.qty, s.origin, s.rot);
  return moved;
}

export function ageContainer(c: Container, ticks: number): void {
  for (const s of c.stacks) {
    if (ITEMS[s.item]?.shelfHours !== undefined) s.rot += ticks * c.rotRate;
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
