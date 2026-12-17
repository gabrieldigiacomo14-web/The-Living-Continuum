// NPC autonomy: utility scoring over the person's real circumstances (needs,
// schedule, food at home, money, who is nearby), producing a Plan of walk
// steps and intents. Every intent still goes through the validated action
// pipeline, so NPCs obey the same rules as the player. Design references:
// FreeSO/The Sims motive advertising, RimWorld/CDDA need-priority overrides,
// neighborly's consideration scoring (see research/notes).

import { TICKS_PER_HOUR, TICKS_PER_MINUTE, dateTimeOf, tickAt } from "../core/time";
import { ITEMS, RECIPES, SKUS } from "../items/defs";
import { countItem, isSpoiled, toolLevel } from "../items/inventory";
import { shelfPacks } from "./possessions";
import { fixtureWorks } from "./craft";
import { buildingAt, type Furniture } from "../world/map";
import type { Game } from "./game";
import { meters, KCAL_FULL } from "./people";
import type { Intent, Person, Plan, Step } from "./types";
import { kitchenSources, missingFor, mayUseIn } from "./actions";
import { shiftWindow, shopIsOpen } from "./economy";
import { npcChat } from "./dialogue";
import { bodyMods, unfitForWork } from "./health";

interface Option {
  score: number;
  label: string;
  make: () => Plan | null;
}

function go(f: Furniture | { x: number; y: number }, g?: Game, p?: Person, run = false): Step {
  if ("rect" in f) {
    const pt = g && p ? g.standPoint(p, f) : f.use;
    return { kind: "go", x: pt.x, y: pt.y, furn: f.id, run };
  }
  return { kind: "go", x: f.x, y: f.y, run };
}

function doI(intent: Intent): Step {
  return { kind: "do", intent };
}

function plan(label: string, reason: string, steps: Step[]): Plan {
  return { label, reason, steps, at: 0 };
}

function homeFurn(g: Game, p: Person, kind: Furniture["kind"]): Furniture | undefined {
  if (!p.homeId) return undefined;
  // A broken appliance is no use: people route around it (cold food, no shower, something other than television).
  return g.map.furniture.find((f) => f.buildingId === p.homeId && f.kind === kind && fixtureWorks(g.state, f.id));
}

function inBuilding(g: Game, p: Person): string | null {
  return buildingAt(g.map, p.pos.x, p.pos.y)?.id ?? null;
}

/** Travel time in game minutes to a point (straight-line estimate). */
function travelMinutes(p: Person, x: number, y: number): number {
  return (Math.hypot(p.pos.x - x, p.pos.y - y) * 1.35) / 1.35 / 60 * 60 / 60 + 2;
}

function edibleIn(g: Game, cid: string): string | null {
  const c = g.state.containers[cid];
  if (!c) return null;
  let best: string | null = null;
  let bestScore = -1;
  for (const s of c.stacks) {
    const d = ITEMS[s.item];
    if (!d?.edible || isSpoiled(s) || !d.kcal) continue;
    const sc = d.kcal + (d.category === "meal" ? 400 : 0);
    if (sc > bestScore) {
      bestScore = sc;
      best = s.item;
    }
  }
  return best;
}

export function think(g: Game, p: Person): void {
  const s = g.state;
  const t = s.tick;
  const dt = dateTimeOf(t);
  const m = meters(p);
  const opts: Option[] = [];
  const jitter = () => g.rng.range(0, 4);
  const home = p.homeId;
  const here = inBuilding(g, p);

  // Work: the strongest commitment while a shift is on.
  for (const posId of p.positionIds) {
    const pos = s.positions[posId]!;
    const station = pos.stationId ? g.map.furnitureById[pos.stationId] : undefined;
    if (!station) continue;
    const st = g.standPoint(p, station);
    const leadTicks = (travelMinutes(p, st.x, st.y) + 15) * TICKS_PER_MINUTE;
    const win = shiftWindow(g, pos, t) ?? shiftWindow(g, pos, t + leadTicks);
    if (!win || t >= win.end - 5 * TICKS_PER_MINUTE) continue;
    if (p.isPlayer && !s.skip) continue;
    if (unfitForWork(p, t)) {
      if ((p.counters.sickDay ?? -1) !== dt.day) {
        p.counters.sickDay = dt.day;
        p.counters.sickDays = (p.counters.sickDays ?? 0) + 1;
        g.log(`${p.first} ${p.last} stayed home sick.`, "social");
      }
      continue;
    }
    opts.push({ score: 95, label: "Go to work", make: () => plan(`Going to work`, `Shift ${pos.title} starts at ${pos.shift.start}:00`, [go(station, g, p), doI({ type: "work", actor: p.id, position: pos.id })]) });
  }

  // Off-map life: school and homes across town.
  if (p.student && dt.dow < 5 && dt.hourF >= p.student.leave && dt.hourF < p.student.back - 0.5) {
    const bus = g.map.spots["bus"]!;
    opts.push({ score: 92, label: "Catch the school bus", make: () => plan("Walking to the bus stop", "School day", [go(bus), doI({ type: "go_away", actor: p.id, place: p.student!.school, until: tickAt(dt.day, p.student!.back) })]) });
  }
  if (!home) {
    // Lives across town: comes in for shifts and otherwise goes home by bus.
    const next = nextShiftStart(g, p);
    const bus = g.map.spots["bus"]!;
    opts.push({ score: 60, label: "Go home across town", make: () => plan("Heading home", "Off shift", [go(bus), doI({ type: "go_away", actor: p.id, place: p.homeName, until: Math.max(t + TICKS_PER_HOUR, next - 45 * TICKS_PER_MINUTE) })]) });
  }

  // Sleep at night or when exhausted.
  const night = inWindow(dt.hourF, p.sleepAt, p.wakeAt);
  if (home && (night || m.energy < 18)) {
    const bed = homeFurn(g, p, "bed");
    if (bed) {
      const wake = dt.hourF >= p.sleepAt || dt.hourF < p.wakeAt ? tickAt(dt.hourF >= p.wakeAt ? dt.day + 1 : dt.day, p.wakeAt) : t + 3 * TICKS_PER_HOUR;
      opts.push({ score: night ? 85 + (100 - m.energy) / 10 : 70 + (20 - m.energy), label: "Sleep", make: () => plan("Going to bed", night ? "Bedtime" : "Exhausted", [go(bed, g, p), doI({ type: "use", actor: p.id, furn: bed.id, verb: "sleep", until: wake })]) });
    }
  }

  // Bladder.
  if (m.bladder < 35) {
    const toilet = nearestUsable(g, p, "toilet");
    if (toilet) opts.push({ score: 70 + (35 - m.bladder), label: "Toilet", make: () => plan("Going to the bathroom", "Needs the toilet", [go(toilet, g, p), doI({ type: "use", actor: p.id, furn: toilet.id, verb: "toilet" })]) });
  }

  // Hunger.
  if (m.hunger < 64 && p.body.stomachMl < 800 && bodyMods(p, t).appetite > 0.4) {
    const urgency = 35 + (62 - m.hunger) * 1.3;
    const fromBag = edibleIn(g, p.bagId);
    if (fromBag) opts.push({ score: urgency + 6, label: "Eat", make: () => plan(`Eating`, "Hungry; has food", [doI({ type: "eat", actor: p.id, container: p.bagId, item: fromBag })]) });
    else if (home) {
      const cookPlan = planCook(g, p);
      if (cookPlan) opts.push({ score: urgency + (here === home ? 4 : 0), label: "Cook", make: () => cookPlan });
      else {
        const snack = home ? g.state.households[p.householdId]!.storage.map((cid) => [cid, edibleIn(g, cid)] as const).find(([, it]) => it) : undefined;
        if (snack) {
          const f = g.map.furnitureById[snack[0]]!;
          opts.push({ score: urgency, label: "Snack", make: () => plan("Grabbing a bite", "Hungry", [go(f, g, p), doI({ type: "eat", actor: p.id, container: f.id, item: snack[1]! })]) });
        }
      }
    }
  }

  // Thirst.
  if (m.thirst < 45) {
    const sink = nearestUsable(g, p, "sink");
    if (sink) opts.push({ score: 40 + (45 - m.thirst) * 1.2, label: "Drink", make: () => plan("Getting a drink of water", "Thirsty", [go(sink, g, p), doI({ type: "use", actor: p.id, furn: sink.id, verb: "drink" })]) });
  }

  // Hygiene (mornings and evenings at home).
  if (home && m.hygiene < 45 && !night) {
    const shower = homeFurn(g, p, "shower");
    if (shower) opts.push({ score: 30 + (45 - m.hygiene), label: "Shower", make: () => plan("Taking a shower", "Feels grubby", [go(shower, g, p), doI({ type: "use", actor: p.id, furn: shower.id, verb: "shower" })]) });
  }

  // Groceries when the household is running low.
  if (home) {
    const hh = s.households[p.householdId]!;
    const stock = hh.storage.reduce((a, cid) => a + foodKcal(g, cid), 0);
    const need = hh.members.length * 2600;
    const market = s.businesses["biz.market"]!;
    const busy = hh.members.some((mId) => mId !== p.id && s.people[mId]!.plan?.label === "Grocery shopping");
    if (stock < need && !busy && shopIsOpen(g, market) && shopIsOpen(g, market, t + 40 * TICKS_PER_MINUTE) && g.ledger.balance(p.accountId) > 2500 && !night) {
      opts.push({ score: 38 + (1 - stock / need) * 25, label: "Groceries", make: () => planShopping(g, p) });
    }
  }

  // Socialising.
  if (m.social < 50 && !night) {
    const other = Object.values(s.people).find((o) => o.id !== p.id && !o.away && !o.isPlayer && (o.activity?.kind === "sit" || (!o.activity && !o.plan)) && Math.hypot(o.pos.x - p.pos.x, o.pos.y - p.pos.y) < 25 && inBuilding(g, o) === here && (p.relationships[o.id]?.familiarity ?? 0) > 10);
    if (other) opts.push({ score: 30 + (50 - m.social), label: "Chat", make: () => planChat(g, p, other) });
    const player = s.people[s.playerId]!;
    const pr = p.relationships[player.id];
    const pd = Math.hypot(player.pos.x - p.pos.x, player.pos.y - p.pos.y);
    if (pr && pr.familiarity >= 10 && pd < 9 && !player.activity && !player.away && inBuilding(g, player) === here && t - pr.lastTalk > 8 * TICKS_PER_HOUR) {
      opts.push({ score: 34 + p.traits.outgoing * 10, label: "Greet the player", make: () => plan(`Saying hello to ${player.first}`, "Saw a friendly face", [go({ x: player.pos.x + 1.1 * Math.cos(Math.atan2(p.pos.y - player.pos.y, p.pos.x - player.pos.x)), y: player.pos.y + 1.1 * Math.sin(Math.atan2(p.pos.y - player.pos.y, p.pos.x - player.pos.x)) }), doI({ type: "talk", actor: p.id, target: player.id, topic: "greet" })]) });
    }
  }

  // Leisure.
  if (!night) {
    const fun = m.fun;
    const leisure: Array<[Furniture | undefined, "watch_tv" | "read" | "computer" | "sit", number, string]> = [];
    if (home && here === home) {
      leisure.push([homeFurn(g, p, "couch"), "watch_tv", 22 + (1 - p.traits.curiosity) * 4, "Watching TV"]);
      leisure.push([homeFurn(g, p, "bookshelf"), "read", 20 + p.traits.curiosity * 8, "Reading"]);
      leisure.push([homeFurn(g, p, "desk"), "computer", 18, "On the computer"]);
    }
    const bench = parkBench(g);
    if (bench && dt.hourF > 8 && dt.hourF < 19.5) leisure.push([bench, "sit", 20 + p.traits.outgoing * 6 + (p.id === "p.elder" ? 12 : 0), "Sitting in the park"]);
    for (const [f, verb, base, label] of leisure) {
      if (!f) continue;
      const mins = 30 + g.rng.int(0, 50);
      opts.push({ score: base + (60 - fun) * 0.5 + jitter(), label, make: () => plan(label, "Free time", [go(f, g, p), doI({ type: "use", actor: p.id, furn: f.id, verb, until: t + mins * TICKS_PER_MINUTE + travel(g, p, f) })]) });
    }
    // Going home is the default when out with nothing to do.
    if (home && here !== home) {
      const couch = homeFurn(g, p, "couch");
      if (couch) opts.push({ score: 15, label: "Go home", make: () => plan("Heading home", "Nothing else to do", [go(couch, g, p), doI({ type: "use", actor: p.id, furn: couch.id, verb: "sit", until: t + 40 * TICKS_PER_MINUTE + travel(g, p, couch) })]) });
    }
  }
  // Put groceries away if carrying them.
  const bag = s.containers[p.bagId]!;
  if (home && here === home && (bag.stacks.some((st) => ["food", "ingredient", "drink", "medicine"].includes(ITEMS[st.item]?.category ?? "")) || bag.items.some((it) => ["kitchenware", "tool"].includes(ITEMS[it.def]?.category ?? "")))) {
    opts.push({ score: 50, label: "Put groceries away", make: () => plan("Putting groceries away", "Carrying shopping", [doI({ type: "putaway", actor: p.id })]) });
  }

  opts.sort((a, b) => b.score - a.score);
  for (const o of opts.slice(0, 4)) {
    const pl = o.make();
    if (!pl) continue;
    p.counters.lastScore = Math.round(o.score);
    g.setPlan(p, pl);
    if (p.plan || p.activity) return;
  }
  // Nothing worked: idle a little.
  p.thinkAt = t + 60 + g.rng.int(0, 120);
}

function travel(g: Game, p: Person, f: Furniture): number {
  return Math.round(Math.hypot(p.pos.x - f.use.x, p.pos.y - f.use.y) / 1.35) * 2;
}

function inWindow(h: number, sleepAt: number, wakeAt: number): boolean {
  return sleepAt > wakeAt ? h >= sleepAt || h < wakeAt : h >= sleepAt && h < wakeAt;
}

function foodKcal(g: Game, cid: string): number {
  const c = g.state.containers[cid];
  if (!c) return 0;
  let k = 0;
  for (const st of c.stacks) if (!isSpoiled(st)) k += (ITEMS[st.item]?.kcal ?? 0) * st.qty;
  return k;
}

function nearestUsable(g: Game, p: Person, kind: Furniture["kind"]): Furniture | undefined {
  let best: Furniture | undefined;
  let bd = Infinity;
  for (const f of g.map.furniture) {
    if (f.kind !== kind || !mayUseIn(g, p, f.buildingId)) continue;
    if (kind === "sink" && f.label === "Bathroom sink" && f.buildingId !== p.homeId) continue;
    const d = Math.hypot(f.use.x - p.pos.x, f.use.y - p.pos.y);
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  return best;
}

function parkBench(g: Game): Furniture | undefined {
  const benches = g.map.furniture.filter((f) => f.kind === "park_bench" && f.id.startsWith("park"));
  const free = benches.filter((b) => !Object.values(g.state.people).some((o) => o.activity?.furn === b.id));
  return free[Math.floor(g.rng.next() * free.length)];
}

function planCook(g: Game, p: Person): Plan | null {
  const stove = g.map.furniture.find((f) => f.buildingId === p.homeId && f.kind === "stove");
  const counter = g.map.furniture.find((f) => f.buildingId === p.homeId && f.kind === "counter");
  if (!stove || !counter) return null;
  const ranked = Object.values(RECIPES).filter((r) => r.output.item.startsWith("meal_")).sort((a, b) => ITEMS[b.output.item]!.kcal! - ITEMS[a.output.item]!.kcal!);
  for (const r of ranked) {
    if (r.station === "workbench" || missingFor(g, p, r.id, p.homeId).length) continue;
    const station = r.station === "stove" ? stove : counter;
    if (!fixtureWorks(g.state, station.id)) continue;
    const table = g.map.furniture.find((f) => f.buildingId === p.homeId && f.kind === "table");
    const steps: Step[] = [go(station, g, p), doI({ type: "cook", actor: p.id, furn: station.id, recipe: r.id })];
    if (table) steps.push(go(table, g, p));
    steps.push(doI({ type: "eat", actor: p.id, container: p.bagId, item: r.output.item }));
    return plan(`Cooking ${r.name.toLowerCase()}`, "Hungry; ingredients at home", steps);
  }
  void kitchenSources;
  return null;
}

/** What a household wants from the shop, given what's at home and in the wallet. */
export function shoppingList(g: Game, p: Person): Array<{ sku: string; qty: number }> {
  const s = g.state;
  const hh = s.households[p.householdId]!;
  const have = (item: string) => hh.storage.reduce((a, cid) => a + countItem(s.containers[cid]!, item), 0);
  const size = hh.members.length;
  const wants: Array<[string, string, number]> = [
    ["bread_loaf", "bread_slice", 4 * size], ["eggs_dozen", "egg", 3 * size], ["milk_half_gal", "milk_cup", 3 * size],
    ["pasta_box", "pasta_dry", 2 * size], ["sauce_jar", "pasta_sauce", 2 * size], ["cheese_pack", "cheese_slice", 3 * size],
    ["ham_pack", "ham_slice", 3 * size], ["banana_bunch", "banana", 2 * size], ["cereal_box", "cereal_bowl", 2],
  ];
  if (p.traits.thrift < 0.2) wants.push(["frozen_pizza", "frozen_pizza", 1]);
  const lines: Array<{ sku: string; qty: number }> = [];
  for (const [sku, item, min] of wants) if (have(item) < min) lines.push({ sku, qty: 1 });
  // Things that run out or wear out at home: plasters, painkillers, a pan that has given up.
  const atHome = Object.values(s.containers).filter((c) => c.ownerId === hh.id);
  const stocked = (item: string) => atHome.reduce((a, c) => a + countItem(c, item, true), 0);
  const working = (quality: string) => atHome.some((c) => c.items.some((it) => toolLevel(it, quality) > 0));
  if (stocked("bandage") < 3) lines.push({ sku: "bandage_box", qty: 1 });
  if (stocked("ibuprofen") < 3) lines.push({ sku: "ibuprofen_24", qty: 1 });
  if (!working("pan")) lines.push({ sku: "frying_pan", qty: 1 });
  if (!working("pot")) lines.push({ sku: "saucepan", qty: 1 });
  if (!working("cut")) lines.push({ sku: "kitchen_knife", qty: 1 });
  // Stay within the budget a thrifty person allows.
  const biz = s.businesses["biz.market"]!;
  const budget = g.ledger.balance(p.accountId) * (0.25 - p.traits.thrift * 0.08);
  let total = 0;
  return lines.filter((l) => {
    const price = biz.prices[l.sku] ?? 0;
    if (total + price > budget) return false;
    if (biz.shelves[l.sku] === undefined || shelfPacks(s, biz, l.sku) < 1) return false;
    total += price;
    return true;
  });
}

function planShopping(g: Game, p: Person): Plan | null {
  const lines = shoppingList(g, p);
  if (!lines.length) return null;
  const biz = g.state.businesses["biz.market"]!;
  const shelves = [...new Set(lines.map((l) => biz.shelves[l.sku]!))].slice(0, 3).map((id) => g.map.furnitureById[id]!);
  const reg = g.map.furniture.find((f) => f.kind === "register")!;
  const fridge = homeFurn(g, p, "fridge");
  const steps: Step[] = [];
  for (const sh of shelves) steps.push(go(sh, g, p));
  steps.push({ kind: "go", x: reg.use.x, y: reg.use.y, furn: reg.id });
  steps.push(doI({ type: "buy", actor: p.id, shop: biz.id, lines }));
  if (fridge) steps.push(go(fridge, g, p));
  steps.push(doI({ type: "putaway", actor: p.id }));
  return plan("Grocery shopping", "Running low on food at home", steps);
}

function planChat(g: Game, p: Person, o: Person): Plan | null {
  const dx = p.pos.x - o.pos.x;
  const dy = p.pos.y - o.pos.y;
  const d = Math.hypot(dx, dy) || 1;
  const spot = { x: o.pos.x + (dx / d) * 1.1, y: o.pos.y + (dy / d) * 1.1 };
  return plan(`Going over to chat with ${o.first}`, "Lonely", [go(spot), { kind: "do", intent: { type: "talk", actor: p.id, target: o.id, topic: "small_talk" } }]);
}

function nextShiftStart(g: Game, p: Person): number {
  const s = g.state;
  const t = s.tick;
  const dt = dateTimeOf(t);
  let best = t + 24 * TICKS_PER_HOUR;
  for (const id of p.positionIds) {
    const pos = s.positions[id]!;
    for (let k = 0; k < 8; k++) {
      const day = dt.day + k;
      const dow = (dt.dow + k) % 7;
      if (!pos.shift.days.includes(dow)) continue;
      const st = tickAt(day, pos.shift.start);
      if (st > t + 30 * TICKS_PER_MINUTE) {
        best = Math.min(best, st);
        break;
      }
    }
  }
  return best;
}

export { npcChat, KCAL_FULL };
