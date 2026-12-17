// Possessions in the world: creating them with a provenance, where a
// person carries them, who may reach a container, and the standard
// household kit every home starts with. The low-level rules (volume,
// weight, nesting, no duplication) are in items/inventory.ts.

import { TICKS_PER_DAY } from "../core/time";
import { subRng } from "../core/rng";
import { COUNTRIES, localPrice } from "../economy/money";
import { ITEMS, SKUS } from "../items/defs";
import {
  addItems, containerWeight, countInstances, countItem, insideId, instanceValueUs, isBroken, locate, newContainer, takeItems,
  type Container, type ItemInstance, type Store,
} from "../items/inventory";
import type { WorldMap } from "../world/map";
import { skillLevel } from "./people";
import { ensureFixtures } from "./craft";
import type { Business, GameState, Person } from "./types";

export const POCKETS_L = 2;
export const POCKETS_KG = 1.5;

export const handsId = (personId: string): string => `hands.${personId}`;
export const wornId = (personId: string): string => `worn.${personId}`;
export const freezerId = (fridgeId: string): string => `${fridgeId}.fz`;

/**
 * Brings one new possession into the world. The caller must put it in a
 * container; `origin` records where it came from so nothing is unexplained.
 */
export function spawnItem(s: GameState, def: string, ownerId: string, origin: string, opts: Partial<ItemInstance> = {}): ItemInstance {
  const d = ITEMS[def];
  if (!d?.durable) throw new Error(`${def} is not an individual possession`);
  const it: ItemInstance = { id: `it.${s.nextId++}`, def, ownerId, damage: 0, quality: 1, origin, since: s.tick, uses: 0, ...opts };
  if (d.storage) {
    const id = insideId(it.id);
    s.containers[id] = newContainer(id, ownerId, d.name.charAt(0).toUpperCase() + d.name.slice(1), d.storage.litres, { kind: "inside", inItem: it.id, maxWeight: d.storage.kg });
  }
  return it;
}

/** Removes a possession from the world for good (thrown out, used up as material). Its inside must be empty. */
export function destroyItem(s: GameState, itemId: string): string | null {
  const found = locate(s.containers, itemId);
  if (!found) return "That isn't here any more.";
  const inside = s.containers[insideId(itemId)];
  if (inside && (inside.stacks.length || inside.items.length)) return "Empty it first.";
  found.c.items.splice(found.c.items.indexOf(found.it), 1);
  if (inside) delete s.containers[insideId(itemId)];
  return null;
}

/** The bag a person wears, if any. */
export function carrierOf(s: GameState, p: Person): ItemInstance | null {
  return s.containers[wornId(p.id)]?.items[0] ?? null;
}

/** Sets the bag container's limits from pockets plus the bag that is worn. */
export function syncCarry(s: GameState, p: Person): void {
  const bag = s.containers[p.bagId];
  if (!bag) return;
  const st = ITEMS[carrierOf(s, p)?.def ?? ""]?.storage;
  bag.capacity = POCKETS_L + (st?.litres ?? 0);
  bag.maxWeight = POCKETS_KG + (st?.kg ?? 0);
  bag.kind = "bag";
  const c = carrierOf(s, p);
  bag.label = c ? `${p.first}'s ${ITEMS[c.def]!.name}` : `${p.first}'s pockets`;
}

/** Weight a person can carry in comfort and at most, kg. */
export function carryLimits(p: Person): { comfortable: number; max: number } {
  const kg = p.body.leanKg + p.body.fatKcal / 7700;
  const comfortable = 6 + 0.12 * Math.min(kg, 95) + 1.2 * skillLevel(p.skills.fitness);
  return { comfortable, max: comfortable * 2.2 };
}

/** Everything a person is carrying, kg: bag, hands and the bag itself. */
export function carriedKg(s: GameState, p: Person): number {
  let w = 0;
  for (const id of [p.bagId, handsId(p.id), wornId(p.id)]) {
    const c = s.containers[id];
    if (c) w += containerWeight(c, s.containers);
  }
  return w;
}

/** Walking speed multiplier from load, and whether running is possible. */
export function encumbrance(s: GameState, p: Person): { move: number; canRun: boolean; kg: number; over: boolean } {
  const kg = carriedKg(s, p);
  const lim = carryLimits(p);
  const handsFull = (s.containers[handsId(p.id)]?.items.length ?? 0) > 0;
  if (kg <= lim.comfortable) return { move: 1, canRun: !handsFull, kg, over: false };
  const f = Math.min(1, (kg - lim.comfortable) / (lim.max - lim.comfortable));
  return { move: 1 - 0.45 * f, canRun: false, kg, over: true };
}

/** The containers a person carries on them. */
export function carriedContainers(s: GameState, p: Person): Container[] {
  const out: Container[] = [];
  const add = (c: Container | undefined, depth: number) => {
    if (!c) return;
    out.push(c);
    if (depth < 2) for (const it of c.items) add(s.containers[insideId(it.id)], depth + 1);
  };
  add(s.containers[p.bagId], 0);
  add(s.containers[handsId(p.id)], 0);
  return out;
}

/**
 * Follows a container outwards to what it ultimately sits in: a person
 * (their bag, hands or worn bag) or a piece of furniture.
 */
export function rootOf(s: GameState, cid: string): { person?: string; furn?: string; root: Container } | null {
  let c: Container | undefined = s.containers[cid];
  for (let depth = 0; c && depth < 8; depth++) {
    if (c.inItem) {
      c = locate(s.containers, c.inItem)?.c;
      continue;
    }
    if (c.kind === "bag" || c.kind === "hands" || c.id.startsWith("worn.")) return { person: c.ownerId, root: c };
    return { furn: c.at ?? c.id, root: c };
  }
  return null;
}

/** What a person's possessions are worth second-hand, in local minor units. */
export function possessionsValue(s: GameState, containers: Container[]): number {
  const country = COUNTRIES[s.country]!;
  let us = 0;
  const seen = new Set<string>();
  const walk = (c: Container | undefined, depth: number) => {
    if (!c || seen.has(c.id)) return;
    seen.add(c.id);
    for (const it of c.items) {
      us += instanceValueUs(it);
      if (depth < 3) walk(s.containers[insideId(it.id)], depth + 1);
    }
  };
  for (const c of containers) walk(c, 0);
  return Math.round(localPrice(us, country));
}

// ── Shop stock ────────────────────────────────────────────────────────

/** Whole packs (or pieces) of a SKU on its shelf. */
export function shelfPacks(s: GameState, biz: Business, skuId: string): number {
  const sku = SKUS[skuId]!;
  const c = s.containers[biz.shelves[skuId]!];
  if (!c) return 0;
  if (ITEMS[sku.item]?.durable) return countInstances(c, sku.item);
  return Math.floor(countItem(c, sku.item) / sku.units);
}

/** Puts delivered stock on the shelf. The caller accounts for the money. */
export function stockShelf(s: GameState, biz: Business, skuId: string, packs: number, origin: string, ageTicks = 0): number {
  const sku = SKUS[skuId]!;
  const c = s.containers[biz.shelves[skuId]!]!;
  if (ITEMS[sku.item]?.durable) {
    for (let i = 0; i < packs; i++) c.items.push(spawnItem(s, sku.item, biz.id, origin));
    return packs;
  }
  return addItems(c, sku.item, sku.units * packs, origin, ageTicks) / sku.units;
}

/** Removes sold stock that leaves the neighbourhood with an outside customer. */
export function sellOff(s: GameState, biz: Business, skuId: string, packs: number): number {
  const sku = SKUS[skuId]!;
  const c = s.containers[biz.shelves[skuId]!]!;
  if (ITEMS[sku.item]?.durable) {
    let n = 0;
    while (n < packs) {
      const it = c.items.find((x) => x.def === sku.item && !isBroken(x));
      if (!it) break;
      destroyItem(s, it.id);
      n++;
    }
    return n;
  }
  return takeItems(c, sku.item, packs * sku.units).reduce((a, st) => a + st.qty, 0) / sku.units;
}

// ── Standard provisions (new worlds and migrated saves) ──────────────

const KITCHEN_BASICS = ["frying_pan", "saucepan", "kitchen_knife"];

/**
 * Makes sure every home has its storage (freezer compartment, kitchen
 * drawers, medicine cabinet), every person their hands and a bag, and
 * every household the ordinary things it would already own. Idempotent:
 * each household is provisioned once, recorded in `provisioned`.
 */
export function ensureProvisions(s: GameState, map: WorldMap): void {
  s.provisioned ??= {};
  for (const c of Object.values(s.containers)) c.items ??= [];
  ensureFixtures(s, map);

  for (const p of Object.values(s.people)) {
    const hid = handsId(p.id);
    const wid = wornId(p.id);
    s.containers[hid] ??= newContainer(hid, p.id, `${p.first}'s hands`, 60, { kind: "hands", slots: 1, maxWeight: 25 });
    s.containers[wid] ??= newContainer(wid, p.id, "Worn", 10, { slots: 1 });
    if (!s.provisioned[`bag:${p.id}`]) {
      s.provisioned[`bag:${p.id}`] = 1;
      const def = p.student ? "backpack" : "tote_bag";
      const rng = subRng(s.seed, "provision", p.id);
      s.containers[wid]!.items.push(spawnItem(s, def, p.id, "owned-before-start", { damage: rng.int(100, 1900), since: s.createdTick - rng.int(200, 1500) * TICKS_PER_DAY }));
    }
    syncCarry(s, p);
  }

  for (const hh of Object.values(s.households)) {
    const b = hh.homeId ? map.buildingById[hh.homeId] : null;
    if (!b) continue;
    const furn = map.furniture.filter((f) => f.buildingId === b.id);
    let drawers: Container | null = null;
    let cabinet: Container | null = null;
    let cupboard: Container | null = null;
    for (const f of furn) {
      const c = s.containers[f.id];
      if (f.kind === "fridge") {
        if (c) c.kind = "fridge";
        const fz = freezerId(f.id);
        s.containers[fz] ??= newContainer(fz, hh.id, "Freezer compartment", 35, { kind: "freezer", rotRate: 0.02, at: f.id });
        if (!hh.storage.includes(fz)) hh.storage.push(fz);
      } else if (f.kind === "cupboard") {
        if (c) {
          c.kind = "cupboard";
          cupboard = c;
        }
      } else if (f.kind === "counter" && !drawers) {
        drawers = s.containers[f.id] ??= newContainer(f.id, hh.id, "Kitchen drawers", 40, { kind: "drawer" });
      } else if (f.kind === "sink" && f.label.startsWith("Bathroom") && !cabinet) {
        cabinet = s.containers[f.id] ??= newContainer(f.id, hh.id, "Medicine cabinet", 12, { kind: "cabinet" });
      }
    }
    if (s.provisioned[`home:${hh.id}`] || !drawers) continue;
    s.provisioned[`home:${hh.id}`] = 1;
    const rng = subRng(s.seed, "provision", hh.id);
    const years = Math.max(0, 2026 - hh.movedIn);
    const own = (def: string, into: Container, wearYears = years, quality = 1) => {
      const it = spawnItem(s, def, hh.id, "owned-before-start", {
        damage: Math.min(3400, Math.round(rng.range(60, 220) * (1 + wearYears * 0.9))), quality,
        since: s.createdTick - Math.round((wearYears + rng.range(0.1, 0.9)) * 365) * TICKS_PER_DAY,
      });
      into.items.push(it);
      return it;
    };
    for (const def of KITCHEN_BASICS) own(def, drawers, Math.min(years, 6));
    // First-aid basics: an established home has a stocked cabinet, a new tenant a few plasters.
    const settled = years >= 1;
    if (cabinet) {
      addItems(cabinet, "bandage", settled ? 12 : 4, "purchase:before-start");
      addItems(cabinet, "ibuprofen", settled ? 14 : 4, "purchase:before-start");
      if (settled) {
        addItems(cabinet, "cold_tablet", 6, "purchase:before-start");
        addItems(cabinet, "elastic_bandage", 1, "purchase:before-start");
      }
    }
    // Long-settled homes own a few tools; the retired carpenter keeps a proper toolbox.
    if (years >= 30 && cupboard) {
      const box = own("toolbox", cupboard, 12, 1.1);
      const inside = s.containers[insideId(box.id)]!;
      for (const def of ["hammer", "hand_saw", "screwdriver_set", "tape_measure", "pliers", "wrench", "whetstone"]) own(def, inside, 14, 1.25);
    } else if (years >= 8) {
      for (const def of ["hammer", "screwdriver_set"]) own(def, drawers, 6);
    }
  }

  // A workplace break room has a drawer with a knife in it.
  for (const biz of Object.values(s.businesses)) {
    if (biz.kind === "grocery" || s.provisioned[`work:${biz.id}`]) continue;
    const counter = map.furniture.find((f) => f.buildingId === biz.buildingId && f.kind === "counter");
    if (!counter) continue;
    s.provisioned[`work:${biz.id}`] = 1;
    const drawers = (s.containers[counter.id] ??= newContainer(counter.id, biz.id, "Break room drawers", 30, { kind: "drawer" }));
    drawers.items.push(spawnItem(s, "kitchen_knife", biz.id, "owned-before-start", { damage: 1400, since: s.createdTick - 900 * TICKS_PER_DAY }));
  }

  // Shops carry every line meant for their kind (new lines appear in old saves unstocked, to be ordered).
  const country = COUNTRIES[s.country]!;
  for (const biz of Object.values(s.businesses)) {
    if (biz.kind !== "grocery") continue;
    const byShelf: Record<string, string> = {};
    for (const f of map.furniture) if (f.buildingId === biz.buildingId && f.kind === "shelf" && f.shelf) byShelf[f.shelf] = f.id;
    for (const sku of Object.values(SKUS)) {
      if ((sku.sold ?? "grocery") !== "grocery" || biz.shelves[sku.id] || !byShelf[sku.shelf]) continue;
      biz.shelves[sku.id] = byShelf[sku.shelf]!;
      biz.prices[sku.id] = localPrice(sku.usPrice, country);
      biz.par[sku.id] = ITEMS[sku.item]?.durable ? 2 : sku.units >= 6 ? 6 : 10;
    }
  }
}
