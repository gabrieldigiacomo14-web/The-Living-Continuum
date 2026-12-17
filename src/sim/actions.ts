// Intent → validation → commitment → receipt. Every change a person makes to
// the world (player, NPC or AI-proposed) passes through submitIntent. The
// UI and the narrator never mutate state directly.

import { TICKS_PER_HOUR, TICKS_PER_MINUTE, dateTimeOf, tickAt } from "../core/time";
import { formatMoney } from "../economy/money";
import { ITEMS, QUALITIES, RECIPES, SKUS, itemName } from "../items/defs";
import {
  addItems, conditionWord, containerWeight, countItem, findTool, freeVolume, insideId, instanceWeight, isSpoiled, locate, moveInstance, moveItems, roomFor,
  staleness, takeItems, usedVolume, wearTool, whyNotInto, type Container, type ItemInstance,
} from "../items/inventory";
import { POCKETS_KG, POCKETS_L, carriedContainers, carriedKg, carrierOf, carryLimits, destroyItem, handsId, rootOf, shelfPacks, syncCarry, wornId } from "./possessions";
import { buildingAt, type Furniture } from "../world/map";
import type { Game } from "./game";
import { addMoodlet, clamp, fullName, practice, skillLevel, WATER_FULL } from "./people";
import { ingest, tooFull, OUTFITS } from "./body";
import { applyCare, bodyMods, riskCooking, riskFromFood, riskLifting, takeMedicine, touch } from "./health";
import type { Activity, Intent, Person, Receipt, UseVerb } from "./types";
import { closeShift, shiftWindow, cashierOnDuty, shopIsOpen } from "./economy";
import { FIXTURES, abandonJob, craft, disassemble, finishCraft, finishRepair, fixFixture, fixtureWorks, repairItem, reportFixture, study, studyMinute, type CraftCtx } from "./craft";
import { resolveTalk } from "./dialogue";

const RECEIPT_LIMIT = 80;
const REACH = 1.35;

type Result = { ok: true; text: string; txs?: number[] } | { ok: false; text: string };

export function submitIntent(g: Game, intent: Intent): Receipt {
  const s = g.state;
  if (intent.id && s.receipts[intent.id]) return s.receipts[intent.id]!;
  const actor = s.people[intent.actor];
  let res: Result;
  if (!actor) res = { ok: false, text: "No such person." };
  else if (actor.away && intent.type !== "stop") res = { ok: false, text: `${actor.first} is not here.` };
  else {
    try {
      res = handle(g, actor, intent);
    } catch (e) {
      res = { ok: false, text: `Internal error: ${(e as Error).message}` };
    }
  }
  const receipt: Receipt = {
    intentId: intent.id ?? g.newId("auto"), tick: s.tick, actor: intent.actor, type: intent.type, ok: res.ok, text: res.text, txs: res.ok ? res.txs ?? [] : [],
  };
  if (intent.id) {
    s.receipts[intent.id] = receipt;
    s.receiptOrder.push(intent.id);
    while (s.receiptOrder.length > RECEIPT_LIMIT) delete s.receipts[s.receiptOrder.shift()!];
  }
  if (actor?.isPlayer) g.emit({ kind: "receipt", text: res.text, tone: res.ok ? "good" : "bad", data: receipt });
  return receipt;
}

function handle(g: Game, p: Person, it: Intent): Result {
  switch (it.type) {
    case "use": return use(g, p, it.furn, it.verb, it.until);
    case "take": return take(g, p, it.container, it.item, it.qty);
    case "store": return store(g, p, it.container, it.item, it.qty);
    case "putaway": return putaway(g, p);
    case "discard": return discard(g, p, it.container, it.item);
    case "eat": return eat(g, p, it.container, it.item, !!it.force);
    case "use_item": return useItem(g, p, it.container, it.item);
    case "dress": return dress(g, p, it.furn, it.outfit);
    case "move_item": return moveItem(g, p, it.item, it.to);
    case "wear_bag": return wearBag(g, p, it.item);
    case "discard_item": return discardItem(g, p, it.item);
    case "craft": return craft(g, p, craftCtx(g, p), it.furn, it.recipe);
    case "abandon_job": return abandonJob(g, p, craftCtx(g, p), it.furn);
    case "repair_item": {
      const found = itemInReach(g, p, it.item);
      if (typeof found === "string") return { ok: false, text: found };
      return repairItem(g, p, craftCtx(g, p), found.it, found.c, it.job, buildingAt(g.map, p.pos.x, p.pos.y)?.id ?? null);
    }
    case "disassemble": {
      const found = itemInReach(g, p, it.item);
      if (typeof found === "string") return { ok: false, text: found };
      if (!ownedBy(p, found.it.ownerId)) return { ok: false, text: "That isn't yours to take apart." };
      return disassemble(g, p, craftCtx(g, p), found.it, buildingAt(g.map, p.pos.x, p.pos.y)?.id ?? null);
    }
    case "fix_fixture": return fixFixture(g, p, craftCtx(g, p), it.furn);
    case "report_fixture": return reportFixture(g, p, craftCtx(g, p), it.furn);
    case "study": return study(g, p, craftCtx(g, p), it.furn, it.skill, it.until);
    case "cook": return cook(g, p, it.furn, it.recipe);
    case "buy": return buy(g, p, it.shop, it.lines);
    case "work": return work(g, p, it.position);
    case "talk": return resolveTalk(g, p, it.target, it.topic);
    case "go_away": return goAway(g, p, it.place, it.until);
    case "stop":
      if (!p.activity) return { ok: false, text: "Nothing to stop." };
      stopActivity(g, p, null);
      return { ok: true, text: "Stopped." };
  }
}

function craftCtx(g: Game, p: Person): CraftCtx {
  return {
    sources: (b) => kitchenSources(g, p, b),
    start: (a) => startActivity(g, p, a),
    near: (f) => distToFurn(p, f) <= REACH,
    mayUse: (b) => mayUseIn(g, p, b),
  };
}

// ── Validation helpers ────────────────────────────────────────────────

export function distToFurn(p: Person, f: Furniture): number {
  const nx = Math.max(f.rect.x, Math.min(p.pos.x, f.rect.x + f.rect.w));
  const ny = Math.max(f.rect.y, Math.min(p.pos.y, f.rect.y + f.rect.h));
  return Math.hypot(p.pos.x - nx, p.pos.y - ny);
}

/** Whether a person may use things in a building (homes are private, workplaces for staff). */
export function mayUseIn(g: Game, p: Person, buildingId: string | null): boolean {
  if (!buildingId) return true;
  const b = g.map.buildingById[buildingId];
  if (!b) return false;
  if (b.kind === "home") return b.occupantId === p.householdId;
  if (b.kind === "workplace") return p.positionIds.some((id) => g.state.positions[id]?.businessId === b.occupantId);
  return true;
}

/**
 * Whether a person may open a container. What counts is where it ultimately
 * sits: a kit inside someone's bag is theirs, a toolbox in a cupboard is the
 * household's.
 */
export function mayAccessContainer(g: Game, p: Person, c: Container): boolean {
  const at = rootOf(g.state, c.id);
  if (!at) return false;
  if (at.person) return at.person === p.id;
  const root = at.root;
  if (root.ownerId === p.id || root.ownerId === p.householdId) return true;
  const biz = g.state.businesses[root.ownerId];
  if (biz && biz.kind === "parcel_depot") return p.positionIds.some((id) => g.state.positions[id]?.businessId === biz.id);
  return false;
}

function reach(g: Game, p: Person, containerId: string): string | null {
  const at = rootOf(g.state, containerId);
  if (!at) return "That container is not here.";
  if (at.person) return at.person === p.id ? null : "That's someone else's.";
  const f = g.map.furnitureById[at.furn!];
  if (!f) return "That container is not here.";
  if (distToFurn(p, f) > REACH) return `You need to be next to the ${f.label.toLowerCase()}.`;
  return null;
}

function busyCheck(g: Game, p: Person): void {
  if (p.activity) stopActivity(g, p, null);
}

function startActivity(g: Game, p: Person, a: Omit<Activity, "start">): void {
  busyCheck(g, p);
  p.activity = { ...a, start: g.state.tick };
  p.path = null;
  p.moving = false;
}

// ── Using furniture ───────────────────────────────────────────────────

const VERBS_FOR: Partial<Record<Furniture["kind"], UseVerb[]>> = {
  bed: ["sleep"], shower: ["shower"], toilet: ["toilet"], sink: ["wash", "drink"], tv: ["watch_tv"], couch: ["sit", "watch_tv"],
  bookshelf: ["read"], desk: ["computer"], chair: ["sit"], park_bench: ["sit"], table: ["sit"],
};

export function verbsFor(f: Furniture): UseVerb[] {
  return VERBS_FOR[f.kind] ?? [];
}

function use(g: Game, p: Person, furnId: string, verb: UseVerb, until?: number): Result {
  const f = g.map.furnitureById[furnId];
  if (!f) return { ok: false, text: "There is nothing like that here." };
  if (!verbsFor(f).includes(verb)) return { ok: false, text: `You can't ${verb.replace("_", " ")} at the ${f.label.toLowerCase()}.` };
  if (!mayUseIn(g, p, f.buildingId)) return { ok: false, text: `The ${f.label.toLowerCase()} isn't yours to use.` };
  if (distToFurn(p, f) > REACH) return { ok: false, text: `Walk over to the ${f.label.toLowerCase()} first.` };
  const t = g.state.tick;
  const m = TICKS_PER_MINUTE;
  const appliance = verb === "shower" ? f : verb === "watch_tv" ? (f.kind === "tv" ? f : g.map.furniture.find((x) => x.kind === "tv" && x.buildingId === f.buildingId)) : undefined;
  if (appliance && !fixtureWorks(g.state, appliance.id)) return { ok: false, text: `The ${FIXTURES[appliance.kind]!.name} isn't working: ${g.state.fixtures[appliance.id]!.fault}.` };
  switch (verb) {
    case "sleep": {
      if (p.needs.energy > 92 && !until) return { ok: false, text: "You're not tired enough to sleep." };
      const wakeAt = until ?? undefined;
      startActivity(g, p, { kind: "sleep", label: "Sleeping", furn: f.id, wakeAt });
      return { ok: true, text: until ? `Going to sleep until ${fmtTime(until)}.` : "Going to sleep." };
    }
    case "shower":
      startActivity(g, p, { kind: "shower", label: "Showering", furn: f.id, end: t + 12 * m });
      return { ok: true, text: "Taking a shower." };
    case "toilet":
      startActivity(g, p, { kind: "toilet", label: "Using the toilet", furn: f.id, end: t + 4 * m });
      return { ok: true, text: "Using the toilet." };
    case "wash":
      startActivity(g, p, { kind: "wash", label: "Washing up", furn: f.id, end: t + 3 * m });
      return { ok: true, text: "Washing your hands and face." };
    case "drink":
      startActivity(g, p, { kind: "drink_tap", label: "Drinking water", furn: f.id, end: t + 1 * m });
      return { ok: true, text: "Drinking a glass of tap water." };
    case "watch_tv": {
      const couch = f.kind === "tv" ? g.map.furniture.find((x) => x.kind === "couch" && x.buildingId === f.buildingId) : f;
      startActivity(g, p, { kind: "watch_tv", label: "Watching TV", furn: couch?.id ?? f.id, end: until });
      return { ok: true, text: "Watching television." };
    }
    case "read":
      startActivity(g, p, { kind: "read", label: "Reading a book", furn: f.id, end: until });
      return { ok: true, text: "Reading a book from the shelf." };
    case "computer":
      startActivity(g, p, { kind: "computer", label: "Using the computer", furn: f.id, end: until });
      return { ok: true, text: "Browsing on the computer." };
    case "sit":
      startActivity(g, p, { kind: "sit", label: f.kind === "park_bench" ? "Sitting on a bench" : `Sitting on the ${f.label.toLowerCase()}`, furn: f.id, end: until });
      return { ok: true, text: `Sitting down.` };
  }
}

// ── Items ─────────────────────────────────────────────────────────────

function containerOrFail(g: Game, p: Person, id: string): Container | string {
  const c = g.state.containers[id];
  if (!c) return "That container doesn't exist.";
  if (!mayAccessContainer(g, p, c)) return `That's not yours to take from.`;
  const r = reach(g, p, id);
  if (r) return r;
  return c;
}

function take(g: Game, p: Person, cid: string, item: string, qty: number): Result {
  const c = containerOrFail(g, p, cid);
  if (typeof c === "string") return { ok: false, text: c };
  if (!Number.isInteger(qty) || qty <= 0) return { ok: false, text: "Invalid quantity." };
  const bag = g.state.containers[p.bagId]!;
  const have = countItem(c, item, true);
  if (have < qty) return { ok: false, text: `There ${have === 1 ? "is" : "are"} only ${have} ${itemName(item, have)}.` };
  if (c === bag) return { ok: false, text: "You're already carrying that." };
  if (roomFor(bag, item) < qty) return { ok: false, text: "Your bag is too full." };
  if (roomFor(bag, item, g.state.containers) < qty) return { ok: false, text: "Your bag can't take that much weight." };
  if (tooHeavy(g, p, (ITEMS[item]?.weight ?? 0) * qty, c)) return { ok: false, text: "That's more than you can carry." };
  const n = moveItems(c, bag, item, qty, true);
  return { ok: true, text: `Took ${n} ${itemName(item, n)}.` };
}

function store(g: Game, p: Person, cid: string, item: string, qty: number): Result {
  const c = containerOrFail(g, p, cid);
  if (typeof c === "string") return { ok: false, text: c };
  const bag = g.state.containers[p.bagId]!;
  if (!Number.isInteger(qty) || qty <= 0) return { ok: false, text: "Invalid quantity." };
  if (countItem(bag, item, true) < qty) return { ok: false, text: "You aren't carrying that many." };
  if (c === bag) return { ok: false, text: "It's already in your bag." };
  if (roomFor(c, item, g.state.containers) < qty) return { ok: false, text: `The ${c.label.toLowerCase()} is full.` };
  const n = moveItems(bag, c, item, qty, true);
  return { ok: true, text: `Put ${n} ${itemName(item, n)} in the ${c.label.toLowerCase()}.` };
}

/** True if adding this weight would take a person past what they can carry at all. */
function tooHeavy(g: Game, p: Person, addKg: number, from?: Container): boolean {
  if (from && rootOf(g.state, from.id)?.person === p.id) return false; // already carrying it
  return carriedKg(g.state, p) + addKg > carryLimits(p).max + 1e-9;
}

/** Where something belongs at home: frozen food in the freezer, medicine in the cabinet, pans in the drawers. */
function homeSpots(g: Game, p: Person, defId: string): Container[] {
  const hh = g.state.households[p.householdId];
  const def = ITEMS[defId];
  if (!hh?.homeId || !def) return [];
  const all = Object.values(g.state.containers).filter((c) => {
    const f = g.map.furnitureById[c.at ?? c.id];
    return f && f.buildingId === hh.homeId && c.ownerId === hh.id && !c.inItem;
  });
  const order: string[] =
    def.category === "medicine" ? ["cabinet"] :
    def.category === "kitchenware" ? ["drawer", "cupboard"] :
    def.category === "tool" || def.category === "bag" || def.category === "material" ? ["cupboard", "drawer"] :
    def.category === "household" || def.category === "misc" ? [] :
    def.frozen ? ["freezer", "fridge"] : def.chilled ? ["fridge"] : ["cupboard", "fridge"];
  return order.flatMap((k) => all.filter((c) => c.kind === k));
}

function putaway(g: Game, p: Person): Result {
  const hh = g.state.households[p.householdId];
  const here = buildingAt(g.map, p.pos.x, p.pos.y);
  if (!hh || !hh.homeId || here?.id !== hh.homeId) return { ok: false, text: "You can only put things away at home." };
  const bag = g.state.containers[p.bagId]!;
  const hands = g.state.containers[handsId(p.id)]!;
  let moved = 0;
  for (const src of [bag, hands]) {
    for (const s of [...src.stacks]) {
      let left = s.qty;
      for (const c of homeSpots(g, p, s.item)) {
        const n = moveItems(src, c, s.item, left, true, g.state.containers);
        moved += n;
        left -= n;
        if (left <= 0) break;
      }
    }
    for (const it of [...src.items]) {
      for (const c of homeSpots(g, p, it.def)) {
        if (moveInstance(g.state.containers, it.id, c) === null) {
          moved++;
          break;
        }
      }
    }
  }
  if (moved === 0) return { ok: false, text: "Nothing to put away." };
  return { ok: true, text: `Put away ${moved} item${moved === 1 ? "" : "s"}.` };
}

// ── Individual possessions ───────────────────────────────────────────

function ownedBy(p: Person, ownerId: string): boolean {
  return ownerId === p.id || ownerId === p.householdId;
}

/** Finds a possession the person can lay hands on right now, or says why not. */
function itemInReach(g: Game, p: Person, itemId: string): { c: Container; it: ItemInstance } | string {
  const found = locate(g.state.containers, itemId);
  if (!found) return "That isn't here any more.";
  if (!mayAccessContainer(g, p, found.c)) return "That's not yours.";
  const r = reach(g, p, found.c.id);
  if (r) return r;
  return found;
}

function moveItem(g: Game, p: Person, itemId: string, toId: string): Result {
  const s = g.state;
  const found = itemInReach(g, p, itemId);
  if (typeof found === "string") return { ok: false, text: found };
  const to = s.containers[toId === "bag" ? p.bagId : toId === "hands" ? handsId(p.id) : toId];
  if (!to) return { ok: false, text: "There's nowhere like that to put it." };
  if (to.id === wornId(p.id)) return { ok: false, text: "Use “wear” to put a bag on." };
  if (!mayAccessContainer(g, p, to)) return { ok: false, text: "That isn't yours to use." };
  const r = reach(g, p, to.id);
  if (r) return { ok: false, text: r };
  const def = ITEMS[found.it.def]!;
  const bag = s.containers[p.bagId]!;
  if (found.c.id === wornId(p.id) && (usedVolume(bag) > POCKETS_L + 1e-9 || containerWeight(bag, s.containers) > POCKETS_KG + 1e-9)) {
    return { ok: false, text: `Empty your ${def.name} before you take it off.` };
  }
  const toMe = rootOf(s, to.id)?.person === p.id;
  if (toMe && tooHeavy(g, p, instanceWeight(found.it, s.containers), found.c)) return { ok: false, text: "That's more than you can carry." };
  const why = moveInstance(s.containers, itemId, to);
  if (why) return { ok: false, text: why };
  syncCarry(s, p);
  const where = to.kind === "hands" ? "in your hands" : to.kind === "bag" ? "in your bag" : `in the ${to.label.toLowerCase()}`;
  return { ok: true, text: `${cap(def.name)}: now ${where}.` };
}

function wearBag(g: Game, p: Person, itemId: string): Result {
  const s = g.state;
  const found = itemInReach(g, p, itemId);
  if (typeof found === "string") return { ok: false, text: found };
  const def = ITEMS[found.it.def]!;
  if (!def.storage?.wearable) return { ok: false, text: `You can't wear ${withArticle(def.name)}.` };
  if (found.it.damage >= 4000) return { ok: false, text: `The ${def.name} is torn beyond use.` };
  const worn = s.containers[wornId(p.id)]!;
  const bag = s.containers[p.bagId]!;
  const old = carrierOf(s, p);
  if (old === found.it) return { ok: false, text: "You're already wearing it." };
  const inside = s.containers[insideId(itemId)];
  if (inside && (inside.stacks.length || inside.items.length)) return { ok: false, text: `Empty the ${def.name} first.` };
  // What you carry has to fit in the new bag (less the new bag itself, if it was packed in the old one).
  const selfVol = found.c === bag ? def.volume : 0;
  const selfKg = found.c === bag ? def.weight : 0;
  if (usedVolume(bag) - selfVol > POCKETS_L + def.storage.litres + 1e-9) return { ok: false, text: `What you're carrying won't fit in the ${def.name}.` };
  if (containerWeight(bag, s.containers) - selfKg > POCKETS_KG + def.storage.kg + 1e-9) return { ok: false, text: `What you're carrying is too heavy for the ${def.name}.` };
  // Swap: the new bag goes on, the old one takes its place.
  const from = found.c;
  from.items.splice(from.items.indexOf(found.it), 1);
  worn.items = [found.it];
  syncCarry(s, p);
  if (old) {
    const spot = [from, s.containers[handsId(p.id)]!, bag].find((c) => whyNotInto(s.containers, old, c) === null);
    if (!spot) {
      // Nowhere for the old bag: undo.
      worn.items = [old];
      from.items.push(found.it);
      syncCarry(s, p);
      return { ok: false, text: `Put your ${ITEMS[old.def]!.name} down somewhere first.` };
    }
    spot.items.push(old);
  }
  found.it.ownerId = ownedBy(p, found.it.ownerId) ? found.it.ownerId : p.id;
  return { ok: true, text: `You're now carrying your things in the ${def.name} (${POCKETS_L + def.storage.litres} L).` };
}

function discardItem(g: Game, p: Person, itemId: string): Result {
  const found = itemInReach(g, p, itemId);
  if (typeof found === "string") return { ok: false, text: found };
  if (!ownedBy(p, found.it.ownerId)) return { ok: false, text: "That isn't yours to throw away." };
  if (found.c.id === wornId(p.id)) return { ok: false, text: "Take it off first." };
  const name = ITEMS[found.it.def]!.name;
  const word = conditionWord(found.it);
  const why = destroyItem(g.state, itemId);
  if (why) return { ok: false, text: why };
  p.counters.discarded = (p.counters.discarded ?? 0) + 1;
  g.log(`${p.isPlayer ? "You" : p.first} threw out a ${word} ${name}.`, "info");
  return { ok: true, text: `Threw out the ${name}.` };
}

function discard(g: Game, p: Person, cid: string, item: string): Result {
  const c = containerOrFail(g, p, cid);
  if (typeof c === "string") return { ok: false, text: c };
  const spoiled = c.stacks.filter((s) => s.item === item && isSpoiled(s));
  const n = spoiled.reduce((a, s) => a + s.qty, 0);
  if (n === 0) return { ok: false, text: "Nothing spoiled to throw away." };
  c.stacks = c.stacks.filter((s) => !(s.item === item && isSpoiled(s)));
  p.counters.wasted = (p.counters.wasted ?? 0) + n;
  return { ok: true, text: `Threw away ${n} spoiled ${itemName(item, n)}.` };
}

/** Exertion of a job by the station it is worked at. */
export const STATION_MET: Record<string, number> = { bench_work: 2.6, register: 2, desk: 1.4, crates: 3 };

function dress(g: Game, p: Person, furnId: string, outfit: string): Result {
  const f = g.map.furnitureById[furnId];
  const o = OUTFITS[outfit];
  if (!f || f.kind !== "wardrobe") return { ok: false, text: "You need a wardrobe to change." };
  if (!mayUseIn(g, p, f.buildingId)) return { ok: false, text: "That isn't your wardrobe." };
  if (distToFurn(p, f) > REACH) return { ok: false, text: "Walk over to the wardrobe first." };
  if (!o || !p.wardrobe.includes(outfit)) return { ok: false, text: "You don't own that." };
  p.outfit = { ...o };
  touch(p);
  return { ok: true, text: `Changed into: ${o.name.toLowerCase()}.` };
}

/** Takes a dose of medicine or applies a first-aid supply. Consumes one unit only if it did something. */
function useItem(g: Game, p: Person, cid: string, item: string): Result {
  const c = containerOrFail(g, p, cid);
  if (typeof c === "string") return { ok: false, text: c };
  const def = ITEMS[item];
  if (!def?.med) return { ok: false, text: "That can't be used like that." };
  if (countItem(c, item, true) < 1) return { ok: false, text: `There is no ${itemName(item)} here.` };
  let text: string;
  if (def.med.care) {
    const done = applyCare(g, p, def.med.care);
    if (!done) return { ok: false, text: def.med.care === "braced" ? "You have nothing that needs strapping up." : "You have no wound that needs covering." };
    text = done;
  } else {
    const r = takeMedicine(g, p, def.med.kind!);
    if (!r.ok) return r;
    text = r.text;
  }
  takeItems(c, item, 1, true);
  return { ok: true, text };
}

function eat(g: Game, p: Person, cid: string, item: string, force = false): Result {
  const c = containerOrFail(g, p, cid);
  if (typeof c === "string") return { ok: false, text: c };
  const def = ITEMS[item];
  if (!def) return { ok: false, text: "Unknown item." };
  if (!def.edible) return { ok: false, text: `${cap(itemName(item))} needs to be cooked first.` };
  const fresh = countItem(c, item, false);
  if (fresh < 1 && !(force && countItem(c, item, true) > 0)) {
    return { ok: false, text: countItem(c, item, true) > 0 ? `The ${itemName(item)} has spoiled.` : `There is no ${itemName(item)} left.` };
  }
  if ((def.kcal ?? 0) > 50 && tooFull(p, def.weight * 1000)) return { ok: false, text: "You're too full to eat." };
  if ((def.kcal ?? 0) > 120 && bodyMods(p, g.state.tick).appetite < 0.4 && !force) return { ok: false, text: "Your stomach turns at the thought of food. Try water, or something small." };
  const taken = takeItems(c, item, 1, fresh < 1);
  const minutes = def.eatMinutes ?? 5;
  startActivity(g, p, { kind: "eat", label: `${def.category === "drink" ? "Drinking" : "Eating"} ${def.name}`, item, stale: taken[0] ? staleness(taken[0]) : 0, end: g.state.tick + minutes * TICKS_PER_MINUTE });
  return { ok: true, text: `${def.category === "drink" ? "Drinking" : "Eating"} ${withArticle(def.name)}.` };
}

/** Containers a person can draw on in a building: what they carry, plus the building's storage they may open, one level of kits and boxes included. */
export function kitchenSources(g: Game, p: Person, buildingId: string | null): Container[] {
  const out: Container[] = carriedContainers(g.state, p);
  for (const c of Object.values(g.state.containers)) {
    if (c.inItem || c.kind === "bag" || c.kind === "hands") continue;
    const f = g.map.furnitureById[c.at ?? c.id];
    if (!f || f.buildingId !== buildingId) continue;
    if (!mayAccessContainer(g, p, c)) continue;
    out.push(c);
    for (const it of c.items) {
      const inside = g.state.containers[insideId(it.id)];
      if (inside) out.push(inside);
    }
  }
  return out;
}

/** Tool qualities a recipe needs that nothing in reach offers, as words ("a frying pan"). */
export function missingTools(g: Game, p: Person, recipeId: string, buildingId: string | null): string[] {
  const r = RECIPES[recipeId]!;
  const srcs = kitchenSources(g, p, buildingId);
  return (r.tools ?? []).filter((t) => !findTool(srcs, t.quality, t.level)).map((t) => QUALITIES[t.quality] ?? t.quality);
}

export function missingFor(g: Game, p: Person, recipeId: string, buildingId: string | null): string[] {
  const r = RECIPES[recipeId]!;
  const srcs = kitchenSources(g, p, buildingId);
  const missing: string[] = [];
  for (const inp of r.inputs) {
    const have = srcs.reduce((a, c) => a + countItem(c, inp.item), 0);
    if (have < inp.qty) missing.push(`${inp.qty - have} ${itemName(inp.item, inp.qty - have)}`);
  }
  return missing.concat(missingTools(g, p, recipeId, buildingId));
}

function cook(g: Game, p: Person, furnId: string, recipeId: string): Result {
  const f = g.map.furnitureById[furnId];
  const r = RECIPES[recipeId];
  if (!f || !r) return { ok: false, text: "Unknown recipe or station." };
  const okStation = r.station === f.kind || (r.station === "counter" && (f.kind === "stove" || f.kind === "table"));
  if (!okStation) return { ok: false, text: `${r.name} needs a ${r.station.replace("_", " ")}.` };
  if (r.station === "workbench") return { ok: false, text: `${r.name} is a job for a workbench, not a kitchen.` };
  if (!mayUseIn(g, p, f.buildingId)) return { ok: false, text: "This kitchen isn't yours." };
  if ((r.station === "stove" || r.station === "coffee_maker") && !fixtureWorks(g.state, f.id)) return { ok: false, text: `The ${FIXTURES[f.kind]!.name} isn't working: ${g.state.fixtures[f.id]!.fault}.` };
  if (distToFurn(p, f) > REACH) return { ok: false, text: `Walk over to the ${f.label.toLowerCase()} first.` };
  const missing = missingFor(g, p, recipeId, f.buildingId);
  if (missing.length) return { ok: false, text: `Missing ${missing.join(", ")}.` };
  const bag = g.state.containers[p.bagId]!;
  if (roomFor(bag, r.output.item) < r.output.qty) return { ok: false, text: "Your hands are full — make room in your bag first." };
  // Commit: consume the ingredients now (oldest first, bag first).
  const srcs = kitchenSources(g, p, f.buildingId);
  const tools = (r.tools ?? []).map((t) => findTool(srcs, t.quality, t.level)!.it.id);
  for (const inp of r.inputs) {
    let need = inp.qty;
    for (const c of srcs) {
      if (need <= 0) break;
      const got = takeItems(c, inp.item, Math.min(need, countItem(c, inp.item)));
      need -= got.reduce((a, s) => a + s.qty, 0);
    }
  }
  const lvl = skillLevel(p.skills.cooking);
  const minutes = Math.max(2, Math.round(r.minutes * clamp(1.25 - lvl * 0.06, 0.6, 1.25)));
  startActivity(g, p, { kind: "cook", label: `Making ${r.name.toLowerCase()}`, furn: f.id, recipe: r.id, tools, end: g.state.tick + minutes * TICKS_PER_MINUTE });
  return { ok: true, text: `Making ${r.name.toLowerCase()} (${minutes} min).` };
}

// ── Commerce ──────────────────────────────────────────────────────────

export function basketTotal(g: Game, shopId: string, lines: Array<{ sku: string; qty: number }>): number {
  const biz = g.state.businesses[shopId]!;
  return lines.reduce((a, l) => a + (biz.prices[l.sku] ?? 0) * l.qty, 0);
}

export function shelfStock(g: Game, shopId: string, sku: string): number {
  return shelfPacks(g.state, g.state.businesses[shopId]!, sku);
}

function buy(g: Game, p: Person, shopId: string, lines: Array<{ sku: string; qty: number }>): Result {
  const s = g.state;
  const biz = s.businesses[shopId];
  if (!biz || biz.kind !== "grocery") return { ok: false, text: "That isn't a shop." };
  const reg = g.map.furniture.find((f) => f.kind === "register" && f.buildingId === biz.buildingId)!;
  if (distToFurn(p, reg) > 1.8) return { ok: false, text: "Take your basket to the checkout." };
  if (!shopIsOpen(g, biz)) return { ok: false, text: `${biz.name} is closed (open ${biz.open}:00–${biz.close}:00).` };
  const cashier = cashierOnDuty(g, biz);
  if (!cashier) return { ok: false, text: "Nobody is at the checkout right now." };
  if (cashier.id === p.id) return { ok: false, text: "You can't ring up your own purchase while on shift." };
  const clean = lines.filter((l) => l.qty > 0);
  if (!clean.length) return { ok: false, text: "Your basket is empty." };
  const bag = s.containers[p.bagId]!;
  const hands = s.containers[handsId(p.id)]!;
  let volume = 0;
  let weight = 0;
  let bagWeight = 0;
  let bulky = 0;
  for (const l of clean) {
    const sku = SKUS[l.sku];
    if (!sku || biz.shelves[l.sku] === undefined) return { ok: false, text: "The shop doesn't sell that." };
    if (!Number.isInteger(l.qty) || l.qty > 20) return { ok: false, text: "Invalid quantity." };
    const st = shelfStock(g, shopId, l.sku);
    if (st < l.qty) return { ok: false, text: st === 0 ? `${sku.label} is sold out.` : `Only ${st} × ${sku.label} left on the shelf.` };
    const def = ITEMS[sku.item]!;
    weight += def.weight * sku.units * l.qty;
    if (def.bulky) bulky += l.qty;
    else {
      volume += def.volume * sku.units * l.qty;
      bagWeight += def.weight * sku.units * l.qty;
    }
  }
  const free = freeVolume(bag);
  if (bulky > 1 || (bulky === 1 && (hands.items.length > 0 || hands.stacks.length > 0))) return { ok: false, text: "You can carry one bulky thing at a time, in your hands." };
  if (volume > free + 1e-9) return { ok: false, text: `That won't fit in your bag (${volume.toFixed(1)} L needed, ${free.toFixed(1)} L free).` };
  if (bag.maxWeight !== undefined && containerWeight(bag, s.containers) + bagWeight > bag.maxWeight + 1e-9) return { ok: false, text: `That's too heavy for your bag (${bagWeight.toFixed(1)} kg more; it takes ${bag.maxWeight.toFixed(0)} kg).` };
  if (tooHeavy(g, p, weight)) return { ok: false, text: "That's more than you can carry home in one trip." };
  const total = basketTotal(g, shopId, clean);
  if (!g.ledger.canPay(p.accountId, total)) return { ok: false, text: `Card declined — the total is ${formatMoney(total, s.currency)} and you have ${formatMoney(g.ledger.balance(p.accountId), s.currency)}.` };
  // Commit: money first (cannot fail now), then goods.
  const desc = clean.map((l) => `${l.qty}× ${SKUS[l.sku]!.label}`).join(", ");
  const tx = g.ledger.transfer(p.accountId, biz.accountId, total, "purchase", `${biz.name}: ${desc}`, s.tick);
  if (!tx.ok) return { ok: false, text: tx.reason };
  for (const l of clean) {
    const sku = SKUS[l.sku]!;
    const shelf = s.containers[biz.shelves[l.sku]!]!;
    if (ITEMS[sku.item]!.durable) {
      for (let i = 0; i < l.qty; i++) {
        const it = shelf.items.find((x) => x.def === sku.item && x.damage < 4000);
        const why = it ? moveInstance(s.containers, it.id, ITEMS[sku.item]!.bulky ? hands : bag) : "out of stock";
        if (why || !it) throw new Error(`stock moved does not match validated stock: ${why}`);
        it.ownerId = p.id;
        it.origin = `shop:${biz.id}`;
        it.since = s.tick;
        const inside = s.containers[insideId(it.id)];
        if (inside) inside.ownerId = p.id;
      }
    } else {
      const moved = moveItems(shelf, bag, sku.item, sku.units * l.qty, false);
      if (moved !== sku.units * l.qty) throw new Error("stock moved does not match validated stock");
    }
    biz.totals[`sold:${l.sku}`] = (biz.totals[`sold:${l.sku}`] ?? 0) + l.qty;
  }
  biz.totals.revenue = (biz.totals.revenue ?? 0) + total;
  biz.totals.localSales = (biz.totals.localSales ?? 0) + total;
  p.counters.purchases = (p.counters.purchases ?? 0) + 1;
  remember(p, s.tick, `Bought groceries at ${biz.name} (${formatMoney(total, s.currency)}).`, 0, biz.id);
  if (cashier) {
    const r = (cashier.relationships[p.id] ??= { friendship: 0, familiarity: 0, lastTalk: -1, tags: ["customer"] });
    r.familiarity = Math.min(100, r.familiarity + 2);
    if (p.isPlayer) cashier.say = { text: pickLine(g, ["Have a good one!", "Bag's all yours.", "See you next time.", "Thanks — take care."]), until: s.tick + 6 * 30 };
  }
  return { ok: true, text: `Paid ${formatMoney(total, s.currency)} at ${biz.name} for ${desc}. ${cashier ? `${cashier.first} bagged it.` : ""}`.trim(), txs: [tx.tx.seq] };
}

// ── Work ──────────────────────────────────────────────────────────────

function work(g: Game, p: Person, posId: string): Result {
  const s = g.state;
  const pos = s.positions[posId];
  if (!pos || pos.holderId !== p.id) return { ok: false, text: "That isn't your job." };
  const win = shiftWindow(g, pos, s.tick);
  if (!win) return { ok: false, text: `You're not scheduled now. Your shift is ${shiftText(pos.shift.start, pos.shift.end)} on ${daysText(pos.shift.days)}.` };
  const station = pos.stationId ? g.map.furnitureById[pos.stationId] : undefined;
  if (station && distToFurn(p, station) > 1.8) return { ok: false, text: `Go to your station: ${station.label}.` };
  if (p.activity?.kind === "work") return { ok: false, text: "Already working." };
  const lateMin = Math.max(0, Math.round((s.tick - win.start) / TICKS_PER_MINUTE));
  startActivity(g, p, { kind: "work", label: pos.title, furn: station?.id, position: pos.id, end: win.end, progress: 0, met: STATION_MET[pos.station] ?? 2 });
  const biz = s.businesses[pos.businessId]!;
  biz.openShifts[p.id] = { positionId: pos.id, personId: p.id, day: dateTimeOf(s.tick).day, startTick: s.tick, minutes: 0, output: 0, paid: 0, late: lateMin };
  if (lateMin > 10) {
    remember(p, s.tick, `Arrived ${lateMin} minutes late for work.`, -1, biz.id);
    const boss = Object.values(s.people).find((x) => x.positionIds.some((id) => s.positions[id]?.title === "Shift manager" && s.positions[id]?.businessId === biz.id));
    if (boss && boss.id !== p.id) {
      const rel = (boss.relationships[p.id] ??= { friendship: 0, familiarity: 5, lastTalk: -1, tags: [] });
      rel.friendship = clamp(rel.friendship - Math.min(6, lateMin / 10), -100, 100);
    }
  }
  return { ok: true, text: lateMin > 10 ? `Clocked in ${lateMin} min late at ${biz.name}.` : `Clocked in at ${biz.name}. Shift ends at ${fmtTime(win.end)}.` };
}

function goAway(g: Game, p: Person, place: string, until: number): Result {
  const bus = g.map.spots["bus"]!;
  if (Math.hypot(p.pos.x - bus.x, p.pos.y - bus.y) > 2.5) return { ok: false, text: "You need to be at the bus stop." };
  if (until <= g.state.tick) return { ok: false, text: "Invalid return time." };
  busyCheck(g, p);
  p.away = place;
  p.awayUntil = until;
  p.plan = null;
  p.path = null;
  p.moving = false;
  return { ok: true, text: `Took the bus to ${place}.` };
}

// ── Activities ────────────────────────────────────────────────────────

export function tickActivity(g: Game, p: Person): void {
  const a = p.activity!;
  const t = g.state.tick;
  if (a.kind === "sleep") {
    const dt = dateTimeOf(t);
    if (a.wakeAt !== undefined && t >= a.wakeAt) return finishActivity(g, p);
    // "Until rested" also pays back sleep debt, up to a ten-hour lie-in.
    if (a.wakeAt === undefined && p.needs.energy >= 99.5 && t - a.start > 20 * TICKS_PER_MINUTE && (p.body.sleepDebt < 1 || t - a.start > 10 * TICKS_PER_HOUR)) return finishActivity(g, p);
    // Urgent needs wake a sleeper.
    if (t % 600 === 0 && (p.needs.bladder > 94 || (p.needs.kcal < 120 && p.body.stomachKcal < 20))) {
      if (p.isPlayer) g.emit({ kind: "toast", text: p.needs.bladder > 94 ? "You woke up needing the toilet." : "You woke up starving.", tone: "info" });
      return finishActivity(g, p);
    }
    void dt;
    return;
  }
  if (a.kind === "work" && t % TICKS_PER_MINUTE === 0) {
    const pos = g.state.positions[a.position!]!;
    const lvl = skillLevel(p.skills[pos.skill]);
    if (pos.station === "bench_work") {
      const perHour = (38 + 11 * lvl) * clamp(0.55 + p.needs.energy / 200 + (p.traits.diligence * 0.1), 0.45, 1.25) * bodyMods(p, t).work;
      a.progress = (a.progress ?? 0) + perHour / 60;
      if (t % TICKS_PER_HOUR === 0) riskLifting(g, p, lvl);
    }
    const biz = g.state.businesses[pos.businessId]!;
    const rec = biz.openShifts[p.id];
    if (rec) {
      rec.minutes++;
      rec.output = Math.floor(a.progress ?? 0);
    }
    // Short breaks for water and the toilet happen without being asked (CDDA's auto_needs).
    if (t % (10 * TICKS_PER_MINUTE) === 0) {
      if (p.needs.water < 800) {
        p.needs.water += 350;
        p.needs.bladder = clamp(p.needs.bladder + 8, 0, 100);
        a.progress = Math.max(0, (a.progress ?? 0) - 0.6);
      }
      if (p.needs.bladder > 72) {
        p.needs.bladder = 4;
        a.progress = Math.max(0, (a.progress ?? 0) - 1.5);
      }
    }
    if (practice(p, pos.skill, 1, t) && p.isPlayer) g.emit({ kind: "levelup", text: `Your ${pos.skill} skill improved to level ${skillLevel(p.skills[pos.skill])}.`, tone: "good" });
    // The overtime window may have been extended after the shift started.
    if (pos.overtimeUntil > (a.end ?? 0)) a.end = pos.overtimeUntil;
  }
  if ((a.kind === "craft" || a.kind === "repair") && a.work !== undefined) {
    // Work gets done at the pace the body allows; exhaustion stops it.
    a.done = (a.done ?? 0) + clamp(bodyMods(p, t).work, 0.3, 1.1);
    if (a.done >= a.work || p.needs.energy < 6) return finishActivity(g, p);
    return;
  }
  if (a.kind === "study" && t % TICKS_PER_MINUTE === 0 && !studyMinute(g, p, a)) {
    if (p.isPlayer) g.emit({ kind: "toast", text: "You've taken in what you can for now. Practice comes next.", tone: "info" });
    return finishActivity(g, p);
  }
  if (a.kind === "talk" && a.with && t % 30 === 0) {
    const other = g.state.people[a.with];
    if (!other || other.away || Math.hypot(other.pos.x - p.pos.x, other.pos.y - p.pos.y) > 3.2) return finishActivity(g, p);
  }
  if (a.end !== undefined && t >= a.end) finishActivity(g, p);
}

/** Ends the activity, applying its effects in proportion to time spent. */
export function finishActivity(g: Game, p: Person): void {
  const a = p.activity;
  if (!a) return;
  const t = g.state.tick;
  const frac = a.end !== undefined && a.end > a.start ? clamp((t - a.start) / (a.end - a.start), 0, 1) : 1;
  const n = p.needs;
  p.activity = null;
  switch (a.kind) {
    case "sleep": {
      const hours = (t - a.start) / TICKS_PER_HOUR;
      if (hours >= 6) {
        n.awakeMinutes = 0;
        addMoodlet(p, "rested", "Well rested", 8, 6, t);
      }
      p.counters.sleepHours = (p.counters.sleepHours ?? 0) + hours;
      if (p.isPlayer) g.emit({ kind: "toast", text: `You woke up after ${hours.toFixed(1)} hours.`, tone: "info" });
      break;
    }
    case "shower":
      if (frac > 0.5) applyCare(g, p, "cleaned");
      n.hygiene = clamp(n.hygiene + 100 * frac, 0, 100);
      if (frac > 0.8) addMoodlet(p, "fresh", "Fresh from the shower", 5, 4, t);
      n.water = clamp(n.water + 0, -1200, WATER_FULL + 400);
      break;
    case "toilet":
      n.bladder = clamp(n.bladder - 100 * frac, 0, 100);
      break;
    case "wash": {
      n.hygiene = clamp(n.hygiene + 10 * frac, 0, 100);
      // Running water is first aid for a fresh cut or burn.
      const aid = [applyCare(g, p, "cooled"), applyCare(g, p, "cleaned")].filter(Boolean);
      if (aid.length && p.isPlayer) g.emit({ kind: "toast", text: aid.join(" "), tone: "good" });
      break;
    }
    case "drink_tap":
      n.water = clamp(n.water + 320 * frac, -1200, WATER_FULL + 400);
      n.bladder = clamp(n.bladder + 8 * frac, 0, 100);
      break;
    case "eat": {
      const def = ITEMS[a.item!]!;
      ingest(p, (def.kcal ?? 0) * frac, def.weight * 1000 * frac, (def.healthy ?? 0) * frac, t);
      if (frac > 0.3) riskFromFood(g, p, def.id, a.stale ?? 0, !!def.risky);
      n.water = clamp(n.water + (def.waterMl ?? 0) * frac, -1200, WATER_FULL + 400);
      n.bladder = clamp(n.bladder + ((def.waterMl ?? 0) / 40) * frac, 0, 100);
      if (def.energy) n.energy = clamp(n.energy + def.energy * frac, 0, 100);
      if (def.enjoyment && frac > 0.5) addMoodlet(p, `ate:${def.id}`, `Enjoyed ${withArticle(def.name)}`, def.enjoyment, 3, t);
      p.counters.meals = (p.counters.meals ?? 0) + (def.kcal && def.kcal >= 250 ? 1 : 0);
      break;
    }
    case "cook": {
      const r = RECIPES[a.recipe!]!;
      const bag = g.state.containers[p.bagId]!;
      if (frac >= 1) {
        addItems(bag, r.output.item, r.output.qty, `recipe:${r.id}`);
        if (practice(p, "cooking", r.minutes * 1.5, t) && p.isPlayer) g.emit({ kind: "levelup", text: `Your cooking improved to level ${skillLevel(p.skills.cooking)}.`, tone: "good" });
        p.counters.cooked = (p.counters.cooked ?? 0) + 1;
        for (const id of a.tools ?? []) {
          const tool = locate(g.state.containers, id);
          if (tool && wearTool(tool.it) && p.isPlayer) g.emit({ kind: "toast", text: `Your ${ITEMS[tool.it.def]!.name} has finally given out.`, tone: "bad" });
        }
        riskCooking(g, p, skillLevel(p.skills.cooking), r.inputs.some((i) => ["bread_slice", "ham_slice", "cheese_slice"].includes(i.item)), r.station === "stove");
        if (p.isPlayer) g.emit({ kind: "toast", text: `${cap(itemName(r.output.item))} is ready.`, tone: "good", data: { ready: r.output.item } });
      } else {
        // Interrupted: the ingredients go back, unused.
        for (const inp of r.inputs) addItems(bag, inp.item, inp.qty, "returned");
        if (p.isPlayer) g.emit({ kind: "toast", text: "You stopped cooking; the ingredients are in your bag.", tone: "info" });
      }
      break;
    }
    case "work":
      closeShift(g, p, a);
      break;
    case "craft":
      finishCraft(g, p, a);
      break;
    case "repair":
      finishRepair(g, p, a, kitchenSources(g, p, buildingAt(g.map, p.pos.x, p.pos.y)?.id ?? null));
      break;
    case "talk":
      if (a.with) {
        const o = g.state.people[a.with];
        if (o?.activity?.kind === "talk" && o.activity.with === p.id) o.activity = null;
      }
      break;
    default:
      break;
  }
  if (!p.isPlayer) p.thinkAt = t + 5;
}

/** Interrupt the current activity (keeps proportional results). */
export function stopActivity(g: Game, p: Person, message: string | null): void {
  if (!p.activity) return;
  finishActivity(g, p);
  if (message && p.isPlayer) g.emit({ kind: "toast", text: message, tone: "info" });
}

// ── Small helpers ─────────────────────────────────────────────────────

export function remember(p: Person, tick: number, text: string, tone: number, about?: string): void {
  p.memories.push({ tick, text, tone, about });
  if (p.memories.length > 40) p.memories.splice(0, p.memories.length - 40);
}

export function fmtTime(tick: number): string {
  const dt = dateTimeOf(tick);
  const h = dt.hour % 12 === 0 ? 12 : dt.hour % 12;
  return `${h}:${String(dt.minute).padStart(2, "0")} ${dt.hour < 12 ? "AM" : "PM"}`;
}

export function shiftText(a: number, b: number): string {
  const f = (h: number) => {
    const hh = Math.floor(h);
    const mm = Math.round((h - hh) * 60);
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${h12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${hh < 12 ? "AM" : "PM"}`;
  };
  return `${f(a)}–${f(b)}`;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function daysText(days: number[]): string {
  if (days.length === 7) return "every day";
  if (days.join() === "0,1,2,3,4") return "weekdays";
  if (days.join() === "0,1,2,3,4,5") return "Mon–Sat";
  return days.map((d) => DAYS[d]).join(", ");
}

export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function withArticle(s: string): string {
  return /^[aeiou]/i.test(s) ? `an ${s}` : `a ${s}`;
}

export function pickLine(g: Game, lines: string[]): string {
  return lines[Math.floor(g.rng.next() * lines.length)]!;
}

export { fullName, tickAt };
