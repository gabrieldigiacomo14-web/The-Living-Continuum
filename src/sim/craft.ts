// Making, mending and maintaining. Jobs are measured in work, not clock
// time: they can be left and picked up again, they need tools and
// materials that really exist, they can fail, and how well they turn out
// depends on skill, technique and tools.

import { TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE, dateTimeOf, tickAt } from "../core/time";
import { COUNTRIES, formatMoney, localPrice } from "../economy/money";
import { ITEMS, MATERIALS, QUALITIES, RECIPES, itemName, type Recipe } from "../items/defs";
import {
  DAMAGE_MAX, addItems, countItem, damageLevel, findTool, insideId, isBroken, locate, moveInstance, takeItems, toolLevel, wearTool,
  type Container, type ItemInstance,
} from "../items/inventory";
import type { Furniture, FurnitureKind, WorldMap } from "../world/map";
import { subRng } from "../core/rng";
import type { Game } from "./game";
import { PROFS, clamp, effectiveLevel, hasProf, learnTheory, practice, practiseProf, skillLevel, theoryLevel } from "./people";
import { destroyItem, handsId, spawnItem } from "./possessions";
import type { Activity, Fixture, GameState, Person, SkillKey } from "./types";

type Result = { ok: true; text: string } | { ok: false; text: string };

// ── Inputs with alternatives ─────────────────────────────────────────

/** Picks, for each input, the first alternative the sources can supply. */
export function planInputs(srcs: Container[], r: Recipe): { chosen: Array<{ item: string; qty: number }>; missing: string[] } {
  const chosen: Array<{ item: string; qty: number }> = [];
  const missing: string[] = [];
  const have = (item: string) => srcs.reduce((a, c) => a + countItem(c, item), 0);
  for (const inp of r.inputs) {
    const options = [{ item: inp.item, qty: inp.qty }, ...(inp.alts ?? [])];
    const ok = options.find((o) => have(o.item) >= o.qty);
    if (ok) chosen.push(ok);
    else missing.push(options.map((o) => `${o.qty - Math.min(o.qty, have(o.item))} ${itemName(o.item, o.qty)}`).join(" or "));
  }
  return { chosen, missing };
}

function consume(srcs: Container[], item: string, qty: number): void {
  let need = qty;
  for (const c of srcs) {
    if (need <= 0) break;
    const got = takeItems(c, item, Math.min(need, countItem(c, item)));
    need -= got.reduce((a, s) => a + s.qty, 0);
  }
  if (need > 0) throw new Error(`could not consume ${qty} ${item}`);
}

/** Tools for a list of quality needs, or the words for what is missing. */
function gatherTools(srcs: Container[], needs: Array<{ quality: string; level: number }>): { tools: ItemInstance[]; missing: string[] } {
  const tools: ItemInstance[] = [];
  const missing: string[] = [];
  for (const n of needs) {
    const t = findTool(srcs, n.quality, n.level);
    if (t) tools.push(t.it);
    else missing.push(QUALITIES[n.quality] ?? n.quality);
  }
  return { tools, missing };
}

function wearAll(g: Game, p: Person, ids: string[] | undefined): void {
  for (const id of ids ?? []) {
    const tool = locate(g.state.containers, id);
    if (tool && wearTool(tool.it) && p.isPlayer) g.emit({ kind: "toast", text: `Your ${ITEMS[tool.it.def]!.name} has finally given out.`, tone: "bad" });
  }
}

function trainProfs(g: Game, p: Person, profs: string[] | undefined, minutes: number): void {
  for (const id of profs ?? []) {
    if (practiseProf(p, id, minutes) && p.isPlayer) g.emit({ kind: "levelup", text: `You've got the hang of ${PROFS[id]!.name.toLowerCase()}.`, tone: "good" });
  }
}

function levelUp(g: Game, p: Person, skill: SkillKey, minutes: number): void {
  if (practice(p, skill, minutes, g.state.tick) && p.isPlayer) g.emit({ kind: "levelup", text: `Your ${skill} skill improved to level ${skillLevel(p.skills[skill])}.`, tone: "good" });
}

// ── Bench jobs (crafting) ─────────────────────────────────────────────

export interface CraftCtx {
  sources: (buildingId: string | null) => Container[];
  start: (a: Omit<Activity, "start">) => void;
  near: (f: Furniture) => boolean;
  mayUse: (buildingId: string | null) => boolean;
}

export const isBench = (f: Furniture): boolean => f.kind === "workbench" || f.kind === "table";

/** Minutes of work a recipe takes this person at this station. */
export function craftMinutes(p: Person, r: Recipe, f: Furniture): number {
  const lvl = effectiveLevel(p, (r.skill ?? "cooking") as SkillKey);
  let m = r.minutes * clamp(1.25 - lvl * 0.06, 0.6, 1.25);
  for (const id of r.profs ?? []) if (!hasProf(p, id)) m *= 1.15;
  if (r.station === "workbench" && f.kind !== "workbench") m *= 1.3; // a dining table is not a bench
  return Math.max(2, Math.round(m));
}

/** Chance that a finished job turns out unusable. */
export function craftFailChance(p: Person, r: Recipe): number {
  const lvl = effectiveLevel(p, (r.skill ?? "cooking") as SkillKey);
  const noProf = (r.profs ?? []).filter((id) => !hasProf(p, id)).length;
  return clamp(0.2 * (r.difficulty - lvl) + 0.04 * noProf, 0, 0.6);
}

export function craftMissing(g: Game, p: Person, r: Recipe, srcs: Container[]): string[] {
  return planInputs(srcs, r).missing.concat(gatherTools(srcs, r.tools ?? []).missing);
}

export function craft(g: Game, p: Person, ctx: CraftCtx, furnId: string, recipeId: string): Result {
  const s = g.state;
  const f = g.map.furnitureById[furnId];
  const r = RECIPES[recipeId];
  if (!f || !r || r.station !== "workbench") return { ok: false, text: "That can't be made here." };
  if (!isBench(f)) return { ok: false, text: `${r.name} needs a workbench or a sturdy table.` };
  if (!ctx.mayUse(f.buildingId)) return { ok: false, text: "This isn't yours to use." };
  if (!ctx.near(f)) return { ok: false, text: `Walk over to the ${f.label.toLowerCase()} first.` };
  const srcs = ctx.sources(f.buildingId);
  const tools = gatherTools(srcs, r.tools ?? []);
  if (tools.missing.length) return { ok: false, text: `You need ${tools.missing.join(" and ")}.` };
  const job = s.jobs[f.id];
  if (job && (job.recipe !== r.id || job.by !== p.id)) {
    return { ok: false, text: job.by === p.id ? `There's an unfinished ${RECIPES[job.recipe]!.name.toLowerCase()} on it. Finish it or clear it away first.` : "Someone else's unfinished work is on it." };
  }
  if (!job) {
    const plan = planInputs(srcs, r);
    if (plan.missing.length) return { ok: false, text: `Missing ${plan.missing.join(", ")}.` };
    for (const c of plan.chosen) consume(srcs, c.item, c.qty);
    s.jobs[f.id] = { recipe: r.id, by: p.id, work: craftMinutes(p, r, f) * TICKS_PER_MINUTE, done: 0, started: s.tick };
  }
  const j = s.jobs[f.id]!;
  ctx.start({ kind: "craft", label: `Making a ${r.output.item === "coasters" ? "set of coasters" : ITEMS[r.output.item]!.name}`, furn: f.id, recipe: r.id, work: j.work, done: j.done, tools: tools.tools.map((t) => t.id), met: r.skill === "sewing" ? 1.5 : 2.4 });
  const left = Math.ceil((j.work - j.done) / TICKS_PER_MINUTE);
  return { ok: true, text: job ? `Back to the ${r.name.toLowerCase()}: about ${left} min of work left.` : `Started on the ${r.name.toLowerCase()}: about ${left} min of work.` };
}

/** Called when a craft activity ends, finished or not. */
export function finishCraft(g: Game, p: Person, a: Activity): void {
  const s = g.state;
  const job = s.jobs[a.furn!];
  const r = RECIPES[a.recipe!]!;
  if (!job) return;
  const minutes = ((a.done ?? 0) - job.done) / TICKS_PER_MINUTE;
  const skill = (r.skill ?? "cooking") as SkillKey;
  job.done = a.done ?? job.done;
  levelUp(g, p, skill, minutes * 1.2);
  trainProfs(g, p, r.profs, minutes);
  if (job.done < job.work) {
    if (p.isPlayer) g.emit({ kind: "toast", text: `You left the ${r.name.toLowerCase()} on the ${g.map.furnitureById[a.furn!]!.label.toLowerCase()}, ${Math.round((100 * job.done) / job.work)}% done.`, tone: "info" });
    return;
  }
  delete s.jobs[a.furn!];
  wearAll(g, p, a.tools);
  const lvl = effectiveLevel(p, skill);
  const noProf = (r.profs ?? []).filter((id) => !hasProf(p, id)).length;
  const toolIts = (a.tools ?? []).map((id) => locate(s.containers, id)?.it).filter(Boolean) as ItemInstance[];
  const toolAvg = toolIts.length ? toolIts.reduce((x, it) => x + Math.max(...Object.keys(ITEMS[it.def]!.qualities ?? {}).map((q) => toolLevel(it, q)), 1), 0) / toolIts.length : 1;
  const bag = s.containers[p.bagId]!;
  const hands = s.containers[handsId(p.id)]!;
  const failChance = craftFailChance(p, r);
  for (const b of r.byproducts ?? []) addItems(bag, b.item, b.qty, `byproduct:${r.id}`);
  if (g.rng.chance(failChance)) {
    p.counters.craftFails = (p.counters.craftFails ?? 0) + 1;
    if (p.isPlayer) g.emit({ kind: "toast", text: `The ${r.name.toLowerCase()} came out wrong and isn't usable. You learned something, at least.`, tone: "bad" });
    g.log(`${p.isPlayer ? "Your" : `${p.first}'s`} ${r.name.toLowerCase()} came out wrong.`, "info");
    return;
  }
  const quality = clamp(0.78 + 0.09 * (lvl - r.difficulty) + 0.04 * (toolAvg - 1) + (noProf ? 0 : 0.07) + g.rng.range(-0.08, 0.08), 0.45, 1.5);
  for (let i = 0; i < r.output.qty; i++) {
    const it = spawnItem(s, r.output.item, p.id, `made:${p.id}`, { quality: Math.round(quality * 100) / 100 });
    const bulky = ITEMS[it.def]!.bulky;
    // It ends up in the hands or bag if there's room, otherwise it stays on the bench.
    const spot = [bulky ? hands : bag, hands].find((c) => c.items.length < (c.slots ?? 99) && ITEMS[it.def]!.volume <= c.capacity - c.stacks.reduce((v, st) => v + (ITEMS[st.item]?.volume ?? 0) * st.qty, 0) - c.items.reduce((v, x) => v + (ITEMS[x.def]?.volume ?? 0), 0));
    (spot ?? benchTop(s, a.furn!, p)).items.push(it);
  }
  p.counters.crafted = (p.counters.crafted ?? 0) + 1;
  const word = quality >= 1.2 ? "It's a fine piece of work." : quality >= 0.95 ? "It turned out well." : quality >= 0.7 ? "It's a bit rough, but it will do." : "It's crude, but it holds together.";
  if (p.isPlayer) g.emit({ kind: "toast", text: `Finished: ${ITEMS[r.output.item]!.name}. ${word}`, tone: "good" });
  g.log(`${p.isPlayer ? "You" : p.first} made a ${ITEMS[r.output.item]!.name}.`, "life");
}

/** A surface container on a bench, created the first time something is left on it. */
function benchTop(s: GameState, furnId: string, p: Person): Container {
  return (s.containers[furnId] ??= { id: furnId, ownerId: p.householdId, capacity: 60, rotRate: 1, stacks: [], items: [], label: "On the table", kind: "cupboard" });
}

export function abandonJob(g: Game, p: Person, ctx: CraftCtx, furnId: string): Result {
  const s = g.state;
  const job = s.jobs[furnId];
  const f = g.map.furnitureById[furnId];
  if (!job || !f) return { ok: false, text: "There's no unfinished work here." };
  if (job.by !== p.id && !ctx.mayUse(f.buildingId)) return { ok: false, text: "That isn't yours to clear away." };
  if (!ctx.near(f)) return { ok: false, text: `Walk over to the ${f.label.toLowerCase()} first.` };
  const r = RECIPES[job.recipe]!;
  // Barely started: the materials are still whole. Further along, wood becomes offcuts and the rest is waste.
  const bag = s.containers[p.bagId]!;
  const back: string[] = [];
  if (job.done < job.work * 0.15) {
    for (const inp of r.inputs) {
      const n = addItems(bag, inp.item, inp.qty, "returned");
      if (n) back.push(`${n} ${itemName(inp.item, n)}`);
    }
  } else if (r.skill === "woodwork") {
    const planks = r.inputs.filter((i) => i.item === "plank").reduce((a, i) => a + i.qty, 0);
    const n = addItems(bag, "wood_offcut", planks * 2, `scrap:${r.id}`);
    if (n) back.push(`${n} ${itemName("wood_offcut", n)}`);
  }
  delete s.jobs[furnId];
  if (p.activity?.kind === "craft" && p.activity.furn === furnId) p.activity = null;
  return { ok: true, text: back.length ? `Cleared it away. Kept ${back.join(", ")}.` : "Cleared it away. Nothing was worth keeping." };
}

// ── Mending and sharpening possessions ───────────────────────────────

export interface RepairSpec {
  skill: SkillKey;
  prof?: string;
  tools: Array<{ quality: string; level: number }>;
  materials: Array<{ item: string; qty: number }>;
  minutes: number;
  difficulty: number;
  /** Lowest wear a repair can bring it back to. */
  floor: number;
}

/** What it takes to mend this thing, or why it can't be mended. */
export function repairSpec(it: ItemInstance, job: "repair" | "sharpen"): RepairSpec | string {
  const def = ITEMS[it.def]!;
  const mat = def.material;
  const lvl = damageLevel(it);
  if (isBroken(it)) return `The ${def.name} is beyond repair.`;
  if (job === "sharpen") {
    if (!def.qualities?.cut && !def.qualities?.saw) return `A ${def.name} has no edge to sharpen.`;
    if (it.damage < 250) return "It's sharp enough already.";
    return { skill: "repair", prof: "sharpening", tools: [{ quality: "sharpen", level: 1 }], materials: [], minutes: 8, difficulty: 0, floor: 60 };
  }
  if (!mat) return `You wouldn't know where to start with the ${def.name}.`;
  if (lvl < 1 || it.damage < 400) return "It doesn't need mending.";
  const base = { minutes: 14 + 10 * lvl, difficulty: MATERIALS[mat].difficulty + lvl - 1 };
  switch (mat) {
    case "wood": return { ...base, skill: "woodwork", prof: "joinery", tools: [], materials: [{ item: "wood_glue", qty: 1 }, { item: "sandpaper", qty: 1 }], floor: 250 };
    case "fabric": case "leather": return { ...base, skill: "sewing", prof: "hand_sewing", tools: [{ quality: "sew", level: 1 }], materials: [{ item: "thread", qty: 2 }], floor: 300 };
    case "plastic": return { ...base, skill: "repair", tools: [], materials: [{ item: "duct_tape", qty: 2 }], floor: 900 };
    case "steel": case "cast_iron":
      if (def.qualities?.cut || def.qualities?.saw) return "An edge like that wants sharpening, not mending.";
      return { ...base, skill: "repair", tools: [{ quality: "screw", level: 1 }], materials: [], floor: 1100 };
    case "electronics": return { ...base, skill: "electronics", prof: "soldering", tools: [{ quality: "solder", level: 1 }, { quality: "screw", level: 1 }], materials: [{ item: "solder_wire", qty: 2 }], floor: 400 };
    default: return `${MATERIALS[mat].name.charAt(0).toUpperCase() + MATERIALS[mat].name.slice(1)} can't be mended at home.`;
  }
}

/** Chance that a mending attempt works (after CDDA: skill against difficulty, helped by technique and tools). */
export function repairChance(p: Person, spec: RepairSpec, toolBonus = 0): number {
  const lvl = effectiveLevel(p, spec.skill);
  return clamp(0.6 + 0.12 * (lvl - spec.difficulty) + (spec.prof && hasProf(p, spec.prof) ? 0.1 : 0) + toolBonus, 0.08, 0.97);
}

export function repairItem(g: Game, p: Person, ctx: CraftCtx, it: ItemInstance, here: Container, job: "repair" | "sharpen", buildingId: string | null): Result {
  const spec = repairSpec(it, job);
  if (typeof spec === "string") return { ok: false, text: spec };
  const srcs = ctx.sources(buildingId);
  const tools = gatherTools(srcs.map((c) => ({ ...c, items: c.items.filter((x) => x !== it) })), spec.tools);
  if (tools.missing.length) return { ok: false, text: `You need ${tools.missing.join(" and ")}.` };
  const have = (item: string) => srcs.reduce((a, c) => a + countItem(c, item), 0);
  const lack = spec.materials.filter((m) => have(m.item) < m.qty).map((m) => `${m.qty} ${itemName(m.item, m.qty)}`);
  if (lack.length) return { ok: false, text: `You need ${lack.join(" and ")}.` };
  void here;
  const def = ITEMS[it.def]!;
  ctx.start({ kind: "repair", label: job === "sharpen" ? `Sharpening the ${def.name}` : `Mending the ${def.name}`, target: it.id, job, work: spec.minutes * TICKS_PER_MINUTE, done: 0, tools: tools.tools.map((t) => t.id), met: 1.8 });
  return { ok: true, text: `${job === "sharpen" ? "Sharpening" : "Mending"} the ${def.name} (about ${spec.minutes} min).` };
}

export function finishRepair(g: Game, p: Person, a: Activity, sources: Container[]): void {
  const s = g.state;
  const minutes = (a.done ?? 0) / TICKS_PER_MINUTE;
  if (a.target && s.fixtures[a.target]) return finishFixture(g, p, a, sources);
  const found = a.target ? locate(s.containers, a.target) : null;
  if (!found) return;
  const it = found.it;
  const job = a.job === "sharpen" ? "sharpen" : "repair";
  const spec = repairSpec(it, job);
  if (typeof spec === "string") return;
  levelUp(g, p, spec.skill, minutes);
  if (spec.prof) trainProfs(g, p, [spec.prof], minutes);
  if ((a.done ?? 0) < (a.work ?? 0)) {
    if (p.isPlayer) g.emit({ kind: "toast", text: "You put it down unfinished; nothing was used up.", tone: "info" });
    return;
  }
  const have = (item: string) => sources.reduce((x, c) => x + countItem(c, item), 0);
  if (spec.materials.some((m) => have(m.item) < m.qty)) {
    if (p.isPlayer) g.emit({ kind: "toast", text: "The materials you needed are gone.", tone: "bad" });
    return;
  }
  for (const m of spec.materials) consume(sources, m.item, m.qty);
  wearAll(g, p, a.tools);
  const name = ITEMS[it.def]!.name;
  if (job === "sharpen") {
    const lvl = effectiveLevel(p, "repair");
    const take = Math.min(it.damage - spec.floor, 1000) * clamp(0.6 + 0.1 * lvl + (hasProf(p, "sharpening") ? 0.2 : 0), 0.5, 1);
    it.damage = Math.max(spec.floor, it.damage - take);
    if (p.isPlayer) g.emit({ kind: "toast", text: `The ${name} has a good edge again.`, tone: "good" });
    return;
  }
  const roll = g.rng.next();
  const chance = repairChance(p, spec);
  if (roll < chance) {
    it.damage = Math.max(spec.floor, it.damage - 1000);
    p.counters.repairs = (p.counters.repairs ?? 0) + 1;
    if (p.isPlayer) g.emit({ kind: "toast", text: `Mended: the ${name} is in better shape.`, tone: "good" });
  } else if (roll > 1 - (1 - chance) * 0.25) {
    it.damage = Math.min(DAMAGE_MAX - 1, it.damage + 200);
    if (p.isPlayer) g.emit({ kind: "toast", text: `That went badly: the ${name} is worse than before.`, tone: "bad" });
  } else if (p.isPlayer) g.emit({ kind: "toast", text: `The repair didn't hold. The ${name} is no better.`, tone: "bad" });
}

/** Takes a hand-made thing apart, recovering some of what went into it. */
export function disassemble(g: Game, p: Person, ctx: CraftCtx, it: ItemInstance, buildingId: string | null): Result {
  const s = g.state;
  const def = ITEMS[it.def]!;
  const r = Object.values(RECIPES).find((x) => x.station === "workbench" && x.output.item === it.def);
  if (!r) return { ok: false, text: `A ${def.name} can't usefully be taken apart.` };
  const inside = s.containers[insideId(it.id)];
  if (inside && (inside.stacks.length || inside.items.length)) return { ok: false, text: "Empty it first." };
  if (locate(s.containers, it.id)?.c.id.startsWith("worn.")) return { ok: false, text: "Take it off first." };
  const srcs = ctx.sources(buildingId);
  const need = (r.tools ?? []).filter((t) => t.quality !== "measure");
  const tools = gatherTools(srcs, need);
  if (tools.missing.length) return { ok: false, text: `You need ${tools.missing.join(" and ")}.` };
  const keep = 0.8 ** damageLevel(it);
  const bag = s.containers[p.bagId]!;
  const back: string[] = [];
  for (const inp of r.inputs) {
    if (inp.item === "wood_glue" || inp.item === "sandpaper" || inp.item === "thread") continue;
    const n = addItems(bag, inp.item === "plank" ? "wood_offcut" : inp.item, Math.floor((inp.item === "plank" ? inp.qty * 2 : inp.qty) * keep), `salvage:${it.id}`);
    if (n) back.push(`${n} ${itemName(inp.item === "plank" ? "wood_offcut" : inp.item, n)}`);
  }
  destroyItem(s, it.id);
  wearAll(g, p, tools.tools.map((t) => t.id));
  levelUp(g, p, (r.skill ?? "repair") as SkillKey, r.minutes * 0.2);
  return { ok: true, text: back.length ? `Took the ${def.name} apart: ${back.join(", ")}.` : `Took the ${def.name} apart. Nothing was worth keeping.` };
}

// ── Household fixtures: wear, breakdown, repair ──────────────────────

interface FixtureKind {
  name: string;
  skill: SkillKey;
  prof: string;
  part: string;
  tools: Array<{ quality: string; level: number }>;
  minutes: number;
  difficulty: number;
  faults: string[];
  /** What a call-out costs, US cents, low and high. */
  service: [number, number];
}

export const FIXTURES: Partial<Record<FurnitureKind, FixtureKind>> = {
  fridge: { name: "refrigerator", skill: "repair", prof: "appliance_repair", part: "appliance_part", tools: [{ quality: "screw", level: 1 }], minutes: 70, difficulty: 2, faults: ["the compressor relay has failed", "the thermostat has failed", "the door seal has gone"], service: [14500, 26000] },
  stove: { name: "stove", skill: "repair", prof: "appliance_repair", part: "appliance_part", tools: [{ quality: "screw", level: 1 }], minutes: 60, difficulty: 2, faults: ["a burner element has burnt out", "the igniter has failed"], service: [12000, 21000] },
  coffee_maker: { name: "coffee maker", skill: "electronics", prof: "appliance_repair", part: "appliance_part", tools: [{ quality: "screw", level: 1 }], minutes: 35, difficulty: 1, faults: ["the heating element has failed", "it is clogged with scale"], service: [6000, 9000] },
  shower: { name: "shower", skill: "repair", prof: "plumbing", part: "washer_kit", tools: [{ quality: "wrench", level: 1 }], minutes: 45, difficulty: 1, faults: ["the mixer valve has seized", "the head is blocked and the seal has perished"], service: [11000, 19000] },
  tv: { name: "television", skill: "electronics", prof: "soldering", part: "appliance_part", tools: [{ quality: "screw", level: 1 }, { quality: "solder", level: 1 }], minutes: 80, difficulty: 3, faults: ["the power board has failed", "the backlight has failed"], service: [13000, 24000] },
};

export function fixtureWorks(s: GameState, furnId: string | undefined): boolean {
  return !furnId || !s.fixtures[furnId]?.broken;
}

/** Gives every appliance in an occupied building a state. Idempotent; wear at the start is seeded. */
export function ensureFixtures(s: GameState, map: WorldMap): void {
  s.fixtures ??= {};
  s.jobs ??= {};
  for (const f of map.furniture) {
    if (!FIXTURES[f.kind] || !f.buildingId || s.fixtures[f.id]) continue;
    const rng = subRng(s.seed, "fixture", f.id);
    s.fixtures[f.id] = { damage: Math.round(rng.range(200, 2300)), broken: 0, repairs: 0 };
  }
}

const REPAIR_CO = "Lakeview Appliance Repair";

function occupants(g: Game, f: Furniture): Person[] {
  const b = f.buildingId ? g.map.buildingById[f.buildingId] : null;
  if (!b) return [];
  return Object.values(g.state.people).filter((p) => (b.kind === "home" ? p.householdId === b.occupantId : false));
}

function breakFixture(g: Game, f: Furniture, fx: Fixture): void {
  const kind = FIXTURES[f.kind]!;
  fx.broken = g.state.tick;
  fx.fault = g.rng.pick(kind.faults);
  fx.work = 0;
  const who = occupants(g, f);
  const player = who.find((p) => p.isPlayer);
  if (player) {
    g.log(`Your ${kind.name} has stopped working: ${fx.fault}.`, "warn");
    g.emit({ kind: "toast", text: `Your ${kind.name} has stopped working.`, tone: "bad" });
    return;
  }
  // Other households deal with it themselves: a handy owner mends it, a tenant tells the landlord, an owner books a repair.
  const adult = who.filter((p) => dateTimeOf(g.state.tick).day >= 0 && !p.student).sort((a, b) => effectiveLevel(b, kind.skill) - effectiveLevel(a, kind.skill))[0];
  if (!adult) return;
  const hh = g.state.households[adult.householdId]!;
  if (effectiveLevel(adult, kind.skill) >= kind.difficulty + 1) {
    fx.due = g.state.tick + g.rng.int(6, 30) * TICKS_PER_HOUR;
    fx.by = undefined;
    return;
  }
  book(g, adult, f, fx, hh.rent > 0 ? "landlord" : "service");
}

function book(g: Game, p: Person, f: Furniture, fx: Fixture, by: "landlord" | "service"): string {
  const day = dateTimeOf(g.state.tick).day;
  const wait = by === "landlord" ? g.rng.int(1, 3) : 1;
  fx.due = tickAt(day + wait, g.rng.range(9.5, 16));
  fx.by = by;
  void p;
  void f;
  return by;
}

/** Wear and the chance of a breakdown, once a day; booked repairs happen when due. */
export function fixturesDaily(g: Game, days = 1): void {
  const s = g.state;
  for (const f of g.map.furniture) {
    const fx = s.fixtures[f.id];
    if (!fx || fx.broken) continue;
    const inUse = occupants(g, f).length > 0;
    fx.damage = Math.min(DAMAGE_MAX, fx.damage + (inUse ? g.rng.range(0.8, 1.6) : 0.2) * days);
    const hazard = 0.0002 + (fx.damage / DAMAGE_MAX) ** 2 * 0.004;
    if (inUse && g.rng.chance(1 - (1 - hazard) ** days)) breakFixture(g, f, fx);
  }
}

export function fixturesDue(g: Game): void {
  const s = g.state;
  for (const [id, fx] of Object.entries(s.fixtures)) {
    if (!fx.broken || !fx.due || fx.due > s.tick) continue;
    const f = g.map.furnitureById[id];
    if (!f) continue;
    const kind = FIXTURES[f.kind]!;
    const who = occupants(g, f);
    const payer = who.find((p) => p.isPlayer) ?? who[0];
    let note = "";
    if (fx.by === "service" && payer) {
      const cost = Math.round(localPrice(g.rng.int(kind.service[0], kind.service[1]), COUNTRIES[s.country]!) / 100) * 100;
      g.charge(payer, cost, "repair", REPAIR_CO, `${REPAIR_CO}: ${kind.name} repair`);
      note = ` ${REPAIR_CO} charged ${formatMoney(cost, s.currency)}.`;
    } else if (fx.by === "landlord") note = " The landlord's contractor came by.";
    else {
      const fixer = who.sort((a, b) => effectiveLevel(b, kind.skill) - effectiveLevel(a, kind.skill))[0];
      if (fixer) practice(fixer, kind.skill, kind.minutes, s.tick);
    }
    mended(fx);
    if (payer?.isPlayer) {
      g.log(`Your ${kind.name} is working again.${note}`, "info");
      g.emit({ kind: "toast", text: `Your ${kind.name} has been repaired.${note}`, tone: "good" });
    }
  }
}

function mended(fx: Fixture): void {
  fx.broken = 0;
  fx.fault = undefined;
  fx.due = undefined;
  fx.by = undefined;
  fx.work = 0;
  fx.repairs++;
  fx.damage = Math.max(300, fx.damage - 1500);
}

export function reportFixture(g: Game, p: Person, ctx: CraftCtx, furnId: string): Result {
  const f = g.map.furnitureById[furnId];
  const fx = g.state.fixtures[furnId];
  if (!f || !fx || !FIXTURES[f.kind]) return { ok: false, text: "There's nothing to report." };
  if (!fx.broken) return { ok: false, text: "It's working." };
  if (!ctx.mayUse(f.buildingId)) return { ok: false, text: "That isn't yours to sort out." };
  if (fx.due) return { ok: false, text: `A repair is already booked for ${when(g, fx.due)}.` };
  const hh = g.state.households[p.householdId]!;
  const kind = FIXTURES[f.kind]!;
  if (hh.rent > 0) {
    book(g, p, f, fx, "landlord");
    return { ok: true, text: `You reported the ${kind.name} to ${hh.landlord}. They'll send someone on ${when(g, fx.due!)}, at no cost to you.` };
  }
  book(g, p, f, fx, "service");
  const c = COUNTRIES[g.state.country]!;
  return { ok: true, text: `${REPAIR_CO} will come on ${when(g, fx.due!)}. Expect a bill of ${formatMoney(localPrice(kind.service[0], c), g.state.currency)}–${formatMoney(localPrice(kind.service[1], c), g.state.currency)}.` };
}

function when(g: Game, tick: number): string {
  const d = dateTimeOf(tick);
  const today = dateTimeOf(g.state.tick).day;
  const name = d.day === today ? "today" : d.day === today + 1 ? "tomorrow" : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][d.dow]!;
  return `${name} around ${d.hour % 12 === 0 ? 12 : d.hour % 12} ${d.hour < 12 ? "AM" : "PM"}`;
}

/** What a do-it-yourself fix needs that isn't in reach. */
export function fixtureMissing(g: Game, f: Furniture, srcs: Container[]): string[] {
  const kind = FIXTURES[f.kind]!;
  const have = srcs.reduce((a, c) => a + countItem(c, kind.part), 0);
  return gatherTools(srcs, kind.tools).missing.concat(have < 1 ? [`a ${ITEMS[kind.part]!.name}`] : []);
}

export function fixFixture(g: Game, p: Person, ctx: CraftCtx, furnId: string): Result {
  const f = g.map.furnitureById[furnId];
  const fx = g.state.fixtures[furnId];
  if (!f || !fx || !FIXTURES[f.kind]) return { ok: false, text: "There's nothing to fix." };
  if (!fx.broken) return { ok: false, text: "It's working." };
  if (!ctx.mayUse(f.buildingId)) return { ok: false, text: "That isn't yours to fix." };
  if (!ctx.near(f)) return { ok: false, text: `Walk over to the ${f.label.toLowerCase()} first.` };
  const kind = FIXTURES[f.kind]!;
  const srcs = ctx.sources(f.buildingId);
  const missing = fixtureMissing(g, f, srcs);
  if (missing.length) return { ok: false, text: `You need ${missing.join(" and ")}.` };
  const tools = gatherTools(srcs, kind.tools);
  const lvl = effectiveLevel(p, kind.skill);
  const minutes = Math.round(kind.minutes * clamp(1.3 - lvl * 0.07, 0.6, 1.3) * (hasProf(p, kind.prof) ? 1 : 1.2));
  ctx.start({ kind: "repair", label: `Fixing the ${kind.name}`, furn: f.id, target: f.id, job: "fixture", work: minutes * TICKS_PER_MINUTE, done: Math.min(fx.work ?? 0, minutes * TICKS_PER_MINUTE - 1), tools: tools.tools.map((t) => t.id), met: 2.2 });
  return { ok: true, text: `Working on the ${kind.name}: ${fx.fault}. About ${Math.ceil((minutes * TICKS_PER_MINUTE - (fx.work ?? 0)) / TICKS_PER_MINUTE)} min.` };
}

function finishFixture(g: Game, p: Person, a: Activity, sources: Container[]): void {
  const s = g.state;
  const fx = s.fixtures[a.target!]!;
  const f = g.map.furnitureById[a.target!]!;
  const kind = FIXTURES[f.kind]!;
  const minutes = ((a.done ?? 0) - (fx.work ?? 0)) / TICKS_PER_MINUTE;
  levelUp(g, p, kind.skill, Math.max(0, minutes));
  trainProfs(g, p, [kind.prof], Math.max(0, minutes));
  fx.work = a.done ?? 0;
  if ((a.done ?? 0) < (a.work ?? 0)) {
    if (p.isPlayer) g.emit({ kind: "toast", text: `You left the ${kind.name} half taken apart. You can carry on later.`, tone: "info" });
    return;
  }
  if (sources.reduce((x, c) => x + countItem(c, kind.part), 0) < 1) {
    if (p.isPlayer) g.emit({ kind: "toast", text: "The part you needed is gone.", tone: "bad" });
    return;
  }
  wearAll(g, p, a.tools);
  const chance = clamp(0.55 + 0.13 * (effectiveLevel(p, kind.skill) - kind.difficulty) + (hasProf(p, kind.prof) ? 0.12 : 0), 0.1, 0.97);
  fx.work = 0;
  if (g.rng.chance(chance)) {
    consume(sources, kind.part, 1);
    mended(fx);
    p.counters.fixed = (p.counters.fixed ?? 0) + 1;
    g.log(`${p.isPlayer ? "You" : p.first} fixed the ${kind.name}.`, "life");
    if (p.isPlayer) g.emit({ kind: "toast", text: `You fixed the ${kind.name} yourself.`, tone: "good" });
  } else {
    // Half the time the part is wasted too.
    const lost = g.rng.chance(0.5);
    if (lost) consume(sources, kind.part, 1);
    if (p.isPlayer) g.emit({ kind: "toast", text: `You couldn't get the ${kind.name} going${lost ? ", and the part is ruined" : ""}. You could try again, or have someone come.`, tone: "bad" });
  }
}

// ── Study ─────────────────────────────────────────────────────────────

/** Subjects a shelf of ordinary how-to books covers, and how far they can take you. */
export const HOME_BOOKS: Array<{ skill: SkillKey; title: string; cap: number }> = [
  { skill: "cooking", title: "a well-thumbed cookbook", cap: 3 },
  { skill: "repair", title: "a home maintenance manual", cap: 2 },
  { skill: "firstaid", title: "a first-aid handbook", cap: 2 },
];

export function study(g: Game, p: Person, ctx: CraftCtx, furnId: string, skill: SkillKey, until?: number): Result {
  const f = g.map.furnitureById[furnId];
  if (!f || f.kind !== "bookshelf") return { ok: false, text: "There's nothing to study here." };
  if (!ctx.mayUse(f.buildingId)) return { ok: false, text: "Those aren't your books." };
  if (!ctx.near(f)) return { ok: false, text: "Walk over to the bookshelf first." };
  const book = HOME_BOOKS.find((b) => b.skill === skill);
  if (!book) return { ok: false, text: "There's no book on that here. A library would have more." };
  if (theoryLevel(p, skill) >= Math.min(book.cap, skillLevel(p.skills[skill] ?? 0) + 2)) {
    return { ok: false, text: theoryLevel(p, skill) >= book.cap ? "You've learned what this book has to teach." : "You've read ahead as far as makes sense. Put it into practice first." };
  }
  ctx.start({ kind: "study", label: `Studying ${book.title}`, furn: f.id, job: skill, end: until ?? g.state.tick + TICKS_PER_HOUR, met: 1.3 });
  return { ok: true, text: `Reading ${book.title}.` };
}

/** A minute of study. Returns false when there is nothing more to gain right now. */
export function studyMinute(g: Game, p: Person, a: Activity): boolean {
  const skill = a.job as SkillKey;
  const cap = HOME_BOOKS.find((b) => b.skill === skill)?.cap ?? 2;
  const before = theoryLevel(p, skill);
  if (before >= Math.min(cap, skillLevel(p.skills[skill] ?? 0) + 2)) return false;
  if (learnTheory(p, skill, 1, g.state.tick, cap) && p.isPlayer) g.emit({ kind: "levelup", text: `You understand ${skill} better in theory (level ${theoryLevel(p, skill)}). Practice will come quicker.`, tone: "good" });
  return true;
}

export { TICKS_PER_DAY, moveInstance };
