// Illness, injury, pain, medication and recovery. Conditions are data: each
// has stages with a duration range and symptom modifiers, the shape CDDA
// uses for effects (research/notes/cdda-mechanics.md §10). A condition only
// ever starts from a cause the engine can name — contact with someone
// contagious, spoiled food, a slip of the knife, lifting when exhausted —
// and nothing here is invented for story. Figures are ordinary published
// ranges for common ailments, abstracted; this is a game model, not advice.

import { TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE, ageOn, dateTimeOf, tickAt } from "../core/time";
import { formatMoney, COUNTRIES, localPrice } from "../economy/money";
import { buildingAt } from "../world/map";
import { fluSeason, respiratorySeason, weatherAt, dayMeanTemp } from "../world/weather";
import { bmi, clamp, dailyReview, emptyStomach, metabolise, sleepDebtStep, thermalStep, bodyDay, outfitFor, OUTFITS } from "./body";
import { countItem, takeItems } from "../items/inventory";
import type { Game } from "./game";
import type { Condition, Person } from "./types";

export interface Stage {
  /** What it is called once known. */
  name: string;
  /** What the person notices when it starts. */
  feel?: string;
  /** Duration range in hours. */
  hours: [number, number];
  pain?: number;
  /** Extra energy lost per waking hour. */
  energy?: number;
  /** Multipliers (1 = no effect). */
  focus?: number;
  move?: number;
  work?: number;
  appetite?: number;
  thirst?: number;
  sleep?: number;
  mood?: number;
  /** Chance per contact-hour of passing it on (scaled by distance rules). */
  contagious?: number;
  /** Chance per hour of vomiting. */
  vomit?: number;
  noRun?: boolean;
  fever?: boolean;
  /** Worth seeing a doctor about. */
  severe?: boolean;
}

export interface ConditionDef {
  id: string;
  name: string;
  /** Shown before the person knows what it is. */
  vague: string;
  kind: "illness" | "injury";
  /** Injuries you can see are known at once. */
  obvious: boolean;
  /** Stage index at which an illness becomes self-evident. */
  knownAt: number;
  stages: Stage[];
  immunityDays: number;
  /** Plain-language care note for the Life screen. */
  care: string;
  /** Hours of a prescription course that resolve it early (see advance()). */
  courseHours?: number;
  /** The medicine a doctor prescribes for it. */
  rx?: string;
}

const C = (d: ConditionDef): ConditionDef => d;

export const CONDITIONS: Record<string, ConditionDef> = Object.fromEntries(
  [
    C({
      id: "cold", name: "Common cold", vague: "Coming down with something", kind: "illness", obvious: false, knownAt: 2, immunityDays: 45,
      care: "Rest, fluids and time. Cold tablets ease the symptoms; nothing shortens it.",
      stages: [
        { name: "Incubating", hours: [24, 72], contagious: 0.15 },
        { name: "Sore throat and sniffles", feel: "a scratchy throat and a runny nose", hours: [36, 60], energy: 0.9, focus: 0.93, mood: -3, sleep: 0.92, contagious: 1 },
        { name: "Congested and coughing", feel: "a blocked nose and a cough — it's a cold", hours: [60, 110], energy: 1.3, focus: 0.9, mood: -5, sleep: 0.85, contagious: 0.5 },
        { name: "Lingering cough", hours: [40, 90], energy: 0.3, focus: 0.97, mood: -1, contagious: 0.08 },
      ],
    }),
    C({
      id: "flu", name: "Influenza", vague: "Feverish and aching", kind: "illness", obvious: false, knownAt: 1, immunityDays: 300, rx: "antiviral", courseHours: 48,
      care: "Bed rest and fluids. Ibuprofen brings the fever down. A doctor can prescribe an antiviral if seen within two days of the fever starting.",
      stages: [
        { name: "Incubating", hours: [24, 72], contagious: 0.2 },
        { name: "Fever and aches", feel: "a fever, a pounding head and aching limbs", hours: [72, 120], pain: 20, energy: 3.6, focus: 0.62, move: 0.8, work: 0.5, appetite: 0.6, thirst: 1.4, sleep: 0.75, mood: -14, contagious: 1, fever: true, severe: true },
        { name: "Weak and coughing", hours: [72, 140], energy: 1.5, focus: 0.86, work: 0.82, mood: -5, sleep: 0.9, contagious: 0.25 },
      ],
    }),
    C({
      id: "food_poisoning", name: "Food poisoning", vague: "Stomach upset", kind: "illness", obvious: false, knownAt: 1, immunityDays: 0,
      care: "Sip water, rest, eat plainly when you can. It passes in a day or two.",
      stages: [
        { name: "Onset", hours: [2, 8] },
        { name: "Nausea and cramps", feel: "waves of nausea and stomach cramps", hours: [10, 30], pain: 14, energy: 2.4, focus: 0.7, move: 0.85, work: 0.5, appetite: 0.3, thirst: 1.6, sleep: 0.7, mood: -12, vomit: 0.22 },
        { name: "Queasy", hours: [8, 20], energy: 0.7, appetite: 0.7, mood: -3 },
      ],
    }),
    C({
      id: "cut", name: "Cut hand", vague: "Cut hand", kind: "injury", obvious: true, knownAt: 0, immunityDays: 0,
      care: "Wash it at a sink and cover it with a bandage. Left dirty, a cut can become infected.",
      stages: [
        { name: "Fresh cut", feel: "a sharp sting — you've cut your hand", hours: [6, 12], pain: 9, work: 0.9, mood: -2 },
        { name: "Healing cut", hours: [60, 110], pain: 3, work: 0.96 },
      ],
    }),
    C({
      id: "burn", name: "Burned hand", vague: "Burned hand", kind: "injury", obvious: true, knownAt: 0, immunityDays: 0,
      care: "Hold it under cool running water as soon as you can, then leave it loosely covered.",
      stages: [
        { name: "Fresh burn", feel: "a hiss and a jolt of pain — you've burned your hand", hours: [8, 16], pain: 14, work: 0.88, mood: -3 },
        { name: "Healing burn", hours: [90, 150], pain: 4, work: 0.95 },
      ],
    }),
    C({
      id: "infected_wound", name: "Infected wound", vague: "Red, swollen wound", kind: "injury", obvious: true, knownAt: 0, immunityDays: 0, rx: "antibiotic", courseHours: 60,
      care: "This needs a doctor: a course of antibiotics clears it. Untreated it can spread.",
      stages: [
        { name: "Red, swollen and throbbing", feel: "the wound is red, hot and throbbing — it looks infected", hours: [48, 96], pain: 18, energy: 0.8, work: 0.75, mood: -6, severe: true },
        { name: "Settling", hours: [36, 60], pain: 5, work: 0.94 },
        { name: "Spreading infection", feel: "a fever, and red streaks spreading from the wound", hours: [48, 72], pain: 24, energy: 4, focus: 0.6, work: 0.4, move: 0.8, mood: -15, fever: true, severe: true },
      ],
    }),
    C({
      id: "sprain", name: "Sprained ankle", vague: "Twisted ankle", kind: "injury", obvious: true, knownAt: 0, immunityDays: 0,
      care: "Rest it. An elastic bandage supports the joint and helps it heal. No running until it has mended.",
      stages: [
        { name: "Swollen ankle", feel: "your ankle rolls under you — a hot, sharp pain", hours: [48, 72], pain: 24, move: 0.55, work: 0.7, mood: -6, noRun: true },
        { name: "Tender ankle", hours: [120, 240], pain: 8, move: 0.82, work: 0.92, noRun: true },
      ],
    }),
    C({
      id: "back_strain", name: "Strained back", vague: "Strained back", kind: "injury", obvious: true, knownAt: 0, immunityDays: 0,
      care: "Gentle movement, no heavy lifting. Ibuprofen helps. Manual work will make it last longer.",
      stages: [
        { name: "Back spasm", feel: "something pulls in your lower back as you lift", hours: [36, 72], pain: 26, move: 0.75, work: 0.55, sleep: 0.8, mood: -7, noRun: true },
        { name: "Stiff back", hours: [96, 190], pain: 9, move: 0.95, work: 0.85 },
      ],
    }),
    C({
      id: "headache", name: "Headache", vague: "Headache", kind: "illness", obvious: true, knownAt: 0, immunityDays: 0,
      care: "Drink water, rest your eyes, or take a painkiller.",
      stages: [{ name: "Headache", feel: "a dull headache", hours: [3, 8], pain: 12, focus: 0.86, mood: -4 }],
    }),
    C({
      id: "heat_exhaustion", name: "Heat exhaustion", vague: "Dizzy from the heat", kind: "illness", obvious: true, knownAt: 0, immunityDays: 0,
      care: "Get into the shade or indoors, drink water and rest.",
      stages: [{ name: "Dizzy and overheated", feel: "dizzy and clammy — you've overdone it in the heat", hours: [2, 6], energy: 5, focus: 0.7, move: 0.8, thirst: 2, mood: -8, noRun: true, severe: true }],
    }),
  ].map((d) => [d.id, d]),
);

/** Medicines by kind. `hours` is how long one dose lasts. */
export const MEDS: Record<string, { label: string; hours: number; minGapHours: number }> = {
  analgesic: { label: "Painkiller", hours: 6, minGapHours: 4 },
  cold_relief: { label: "Cold and flu relief", hours: 6, minGapHours: 4 },
  antibiotic: { label: "Antibiotic", hours: 12, minGapHours: 8 },
  antiviral: { label: "Antiviral", hours: 12, minGapHours: 8 },
};
const ANALGESIC_STRENGTH = 16;

export function stageOf(c: Condition): Stage {
  return CONDITIONS[c.def]!.stages[c.stage]!;
}

export function conditionLabel(c: Condition): string {
  const d = CONDITIONS[c.def]!;
  return c.known ? `${d.name} — ${stageOf(c).name.toLowerCase()}` : d.vague;
}

/** Conditions the person can feel (not silently incubating). */
export function felt(p: Person): Condition[] {
  return p.body.conditions.filter((c) => {
    const st = stageOf(c);
    return !!(st.feel || st.pain || st.energy || st.mood || c.known) && !(c.stage === 0 && !st.pain && !st.mood && !st.energy);
  });
}

export interface BodyMods {
  /** Pain after painkillers. */
  pain: number;
  rawPain: number;
  focus: number;
  /** Extra energy lost per waking hour. */
  energyDrain: number;
  move: number;
  work: number;
  appetite: number;
  thirst: number;
  sleep: number;
  canRun: boolean;
  fever: boolean;
  /** Mood contributions with labels, for the Life screen. */
  feelings: Array<{ label: string; value: number }>;
}

const modsCache = new WeakMap<Person, { key: number; mods: BodyMods }>();

/** Call after changing conditions or medication so the next read is fresh. */
export function touch(p: Person): void {
  modsCache.delete(p);
}

export function bodyMods(p: Person, tick: number): BodyMods {
  const key = Math.floor(tick / TICKS_PER_MINUTE);
  const hit = modsCache.get(p);
  if (hit && hit.key === key) return hit.mods;
  const b = p.body;
  const analgesic = (b.meds.analgesic ?? 0) > tick;
  const relief = (b.meds.cold_relief ?? 0) > tick;
  const m: BodyMods = { pain: 0, rawPain: 0, focus: 1, energyDrain: 0, move: 1, work: 1, appetite: 1, thirst: 1, sleep: 1, canRun: true, fever: false, feelings: [] };
  for (const c of b.conditions) {
    const st = stageOf(c);
    const d = CONDITIONS[c.def]!;
    const sev = c.severity;
    // Symptom relief only helps respiratory illness; a brace only helps a sprain.
    const eased = relief && (c.def === "cold" || c.def === "flu") ? 0.55 : 1;
    const braced = c.def === "sprain" && c.care.braced ? 0.5 : 1;
    const pen = (x: number | undefined, k = 1) => 1 - (1 - (x ?? 1)) * Math.min(1.2, sev) * k;
    m.rawPain += (st.pain ?? 0) * sev;
    m.focus *= pen(st.focus, eased);
    m.energyDrain += (st.energy ?? 0) * sev * (relief && (c.def === "cold" || c.def === "flu") ? 0.7 : 1) * (st.fever && analgesic ? 0.8 : 1);
    m.move = Math.min(m.move, pen(st.move, braced));
    m.work *= pen(st.work, eased * braced);
    m.appetite *= pen(st.appetite);
    m.thirst *= 1 + ((st.thirst ?? 1) - 1) * sev;
    m.sleep *= pen(st.sleep, eased);
    if (st.noRun) m.canRun = false;
    if (st.fever) m.fever = true;
    if (st.mood) m.feelings.push({ label: c.known ? d.name : d.vague, value: Math.round(st.mood * sev * eased) });
  }
  m.pain = Math.max(0, m.rawPain - (analgesic ? ANALGESIC_STRENGTH : 0));
  if (m.pain >= 4) {
    m.feelings.push({ label: "In pain", value: -Math.round(m.pain * 0.45) });
    m.focus *= 1 - Math.min(0.4, m.pain * 0.01);
    m.sleep *= 1 - Math.min(0.35, m.pain / 60);
  }
  if (b.sleepDebt >= 16) {
    m.feelings.push({ label: "Severely sleep-deprived", value: -10 });
    m.focus *= 0.78;
    m.energyDrain += 1.2;
  } else if (b.sleepDebt >= 8) {
    m.feelings.push({ label: "Sleep-deprived", value: -5 });
    m.focus *= 0.9;
    m.energyDrain += 0.5;
  }
  if (p.needs.kcal < 350 && b.stomachKcal < 60) {
    m.feelings.push({ label: "Weak with hunger", value: -6 });
    m.focus *= 0.9;
    m.energyDrain += 0.6;
    m.work *= 0.9;
  }
  if (p.needs.water < 0) {
    m.feelings.push({ label: "Dehydrated", value: p.needs.water < -500 ? -9 : -4 });
    m.focus *= p.needs.water < -500 ? 0.8 : 0.92;
    m.energyDrain += p.needs.water < -500 ? 1.4 : 0.4;
  }
  const v = bmi(b);
  if (v < 17) {
    m.feelings.push({ label: "Malnourished", value: -8 });
    m.energyDrain += 1;
    m.work *= 0.8;
    m.move = Math.min(m.move, 0.9);
  }
  if (b.temp <= -85) {
    m.feelings.push({ label: "Freezing", value: -12 });
    m.focus *= 0.8;
    m.move = Math.min(m.move, 0.85);
    m.energyDrain += 1.5;
  } else if (b.temp <= -55) {
    m.feelings.push({ label: "Cold", value: -6 });
    m.focus *= 0.93;
    m.energyDrain += 0.6;
  } else if (b.temp <= -25) m.feelings.push({ label: "Chilly", value: -2 });
  else if (b.temp >= 85) {
    m.feelings.push({ label: "Overheating", value: -10 });
    m.focus *= 0.85;
    m.thirst *= 1.8;
  } else if (b.temp >= 60) {
    m.feelings.push({ label: "Hot", value: -5 });
    m.thirst *= 1.4;
  }
  if (b.wet >= 70) m.feelings.push({ label: "Soaked through", value: -4 });
  else if (b.wet >= 35) m.feelings.push({ label: "Damp", value: -2 });
  if (b.lifestyle >= 30) m.feelings.push({ label: "Feeling fit", value: 3 });
  else if (b.lifestyle <= -30) m.feelings.push({ label: "Run down", value: -3 });
  if (b.stamina < 4) m.canRun = false;
  modsCache.set(p, { key, mods: m });
  return m;
}

/** Whether a person is too ill to work a shift (used by NPCs and for sick notes). */
export function unfitForWork(p: Person, tick: number): boolean {
  const m = bodyMods(p, tick);
  return m.fever || m.work < 0.62;
}

// ── Starting and ending conditions ───────────────────────────────────

function rollHours(g: Game, st: Stage, sev: number, symptomatic: boolean): number {
  const h = g.rng.range(st.hours[0], st.hours[1]);
  return symptomatic ? h * (0.8 + 0.25 * sev) : h;
}

export function hasCondition(p: Person, def: string): Condition | undefined {
  return p.body.conditions.find((c) => c.def === def);
}

export function addCondition(g: Game, p: Person, defId: string, cause: string, severity?: number): Condition | null {
  const d = CONDITIONS[defId];
  if (!d || hasCondition(p, defId)) return null;
  const sev = severity ?? clamp(g.rng.range(0.6, 1.15) - p.body.lifestyle / 300, 0.4, 1.3);
  const c: Condition = { id: g.newId("cond"), def: defId, start: g.state.tick, stage: 0, left: 0, severity: sev, known: d.obvious, cause, care: {}, course: 0 };
  c.left = rollHours(g, d.stages[0]!, sev, d.kind === "injury");
  p.body.conditions.push(c);
  touch(p);
  announce(g, p, c);
  return c;
}

function announce(g: Game, p: Person, c: Condition): void {
  const st = stageOf(c);
  const d = CONDITIONS[c.def]!;
  if (c.stage >= d.knownAt) c.known = true;
  if (!st.feel) return;
  p.memories.push({ tick: g.state.tick, text: c.known ? `${d.name}: ${st.name.toLowerCase()}.` : `Started feeling unwell — ${st.feel}.`, tone: -2 });
  if (p.memories.length > 40) p.memories.shift();
  if (!p.isPlayer) return;
  const asleep = p.activity?.kind === "sleep";
  const text = `${asleep ? "You stir in your sleep: " : "You notice "}${st.feel}.`;
  g.log(`${text} ${st.severe ? "You should see a doctor." : ""}`.trim(), "warn");
  g.emit({ kind: "toast", text, tone: "bad", data: { health: c.def } });
}

function endCondition(g: Game, p: Person, c: Condition): void {
  const d = CONDITIONS[c.def]!;
  p.body.conditions = p.body.conditions.filter((x) => x !== c);
  if (d.immunityDays) p.body.immunity[d.id] = g.state.tick + d.immunityDays * TICKS_PER_DAY;
  touch(p);
  if (c.stage === 0 && !d.obvious) return; // never felt it
  p.memories.push({ tick: g.state.tick, text: `Got over ${d.kind === "injury" ? "a" : "the"} ${d.name.toLowerCase()}.`, tone: 2 });
  if (p.isPlayer) {
    g.log(`Recovered: ${d.name.toLowerCase()}.`, "life");
    g.emit({ kind: "toast", text: `You've recovered from the ${d.name.toLowerCase()}.`, tone: "good" });
  }
}

function enter(g: Game, p: Person, c: Condition, stage: number): void {
  c.stage = stage;
  c.left = rollHours(g, stageOf(c), c.severity, true);
  touch(p);
  announce(g, p, c);
}

/** Moves a condition on when its stage has run out. Special cases are the medically meaningful branches. */
function advance(g: Game, p: Person, c: Condition): void {
  const d = CONDITIONS[c.def]!;
  if (c.def === "cut" && c.stage === 0) {
    const clean = !!c.care.cleaned;
    const covered = !!c.care.bandaged;
    const risk = clean && covered ? 0.01 : clean ? 0.04 : covered ? 0.07 : 0.14;
    if (g.rng.chance(risk * clamp(1 - p.body.lifestyle / 200, 0.6, 1.5))) {
      endCondition(g, p, c);
      addCondition(g, p, "infected_wound", "cut left dirty", 1);
      return;
    }
  }
  if (c.def === "infected_wound") {
    if (c.stage === 0) return enter(g, p, c, c.course >= (d.courseHours ?? 60) * 0.5 || g.rng.chance(0.55) ? 1 : 2);
    if (c.stage === 1) return endCondition(g, p, c);
    // Spreading and still untreated: this is an emergency.
    if (c.course < (d.courseHours ?? 60) * 0.5) return hospitalise(g, p, "a spreading infection", 3);
    return enter(g, p, c, 1);
  }
  if (c.stage + 1 < d.stages.length) return enter(g, p, c, c.stage + 1);
  endCondition(g, p, c);
}

/** One hour of every condition's course. */
function progressConditions(g: Game, p: Person, hours: number): void {
  const b = p.body;
  if (!b.conditions.length) return;
  const t = g.state.tick;
  const resting = p.activity?.kind === "sleep" || p.activity?.kind === "sit" || p.activity?.kind === "watch_tv" || p.activity?.kind === "read" || !!p.away;
  for (const c of [...b.conditions]) {
    const d = CONDITIONS[c.def]!;
    let rate = 1;
    if (d.kind === "injury") {
      rate *= 1 + b.lifestyle / 200;
      if (c.care.bandaged) rate += 0.25;
      if (c.care.braced) rate += 0.25;
      if (c.care.cooled && c.stage === 0) rate += 0.3;
      if (resting) rate += 0.15;
    } else if (resting && c.stage > 0) rate += 0.2;
    // A prescribed course, while the medicine is in effect.
    if (d.rx && (b.meds[d.rx] ?? 0) > t) {
      c.course += hours;
      if (c.def === "flu" && c.stage === 1) rate += 0.35;
      if (c.def === "infected_wound" && c.course >= (d.courseHours ?? 60) && c.stage !== 1) {
        enter(g, p, c, 1);
        continue;
      }
    }
    const st = stageOf(c);
    if (st.vomit && !p.away && g.rng.chance(st.vomit * hours * c.severity)) {
      emptyStomach(p);
      p.needs.hygiene = Math.max(0, p.needs.hygiene - 12);
      if (p.isPlayer) g.emit({ kind: "toast", text: "You were sick. Sip some water.", tone: "bad" });
    }
    c.left -= rate * hours;
    if (c.left <= 0) advance(g, p, c);
  }
}

// ── Exposure ─────────────────────────────────────────────────────────

/** How easily this person catches something (1 = average). */
export function susceptibility(p: Person, tick: number, def: string): number {
  const b = p.body;
  if ((b.immunity[def] ?? 0) > tick || hasCondition(p, def)) return 0;
  let s = clamp(1 - b.lifestyle / 150, 0.5, 1.6) * (1 + Math.min(2, b.sleepDebt / 8));
  if (bmi(b) < 18.5) s *= 1.3;
  if ((b.vaccines[def] ?? 0) > tick) s *= 0.45;
  return s;
}

export function expose(g: Game, p: Person, def: string, chance: number, cause: string): boolean {
  const s = susceptibility(p, g.state.tick, def);
  if (s <= 0 || !g.rng.chance(Math.min(0.95, chance * s))) return false;
  return !!addCondition(g, p, def, cause);
}

/** Strongest contagious condition a person carries, if any. */
export function contagion(p: Person): { def: string; strength: number } | null {
  let best: { def: string; strength: number } | null = null;
  for (const c of p.body.conditions) {
    const k = (stageOf(c).contagious ?? 0) * c.severity;
    if (k > 0 && (!best || k > best.strength)) best = { def: c.def, strength: k };
  }
  return best;
}

/** Close contact for about `hours` (a conversation, a shift side by side, sharing a home). */
export function contact(g: Game, a: Person, b: Person, hours: number): void {
  for (const [from, to] of [[a, b], [b, a]] as const) {
    const k = contagion(from);
    if (k) expose(g, to, k.def, 0.035 * k.strength * hours, `contact:${from.id}`);
  }
}

/** Eating something past its best. `staleness` is 0 fresh … 1 spoiled. */
export function riskFromFood(g: Game, p: Person, item: string, staleness: number, risky: boolean): void {
  if (staleness < 0.85) return;
  const chance = staleness >= 1 ? (risky ? 0.6 : 0.2) : risky ? 0.05 : 0;
  if (chance > 0 && g.rng.chance(chance)) addCondition(g, p, "food_poisoning", `food:${item}`);
}

// ── Injury risks, called from the activities that carry them ─────────

export function riskCooking(g: Game, p: Person, cookingLevel: number, cuts: boolean, heat: boolean): void {
  const tired = p.needs.energy < 25 ? 1.8 : 1;
  const skill = Math.max(0.2, 1 - cookingLevel * 0.16);
  if (cuts && g.rng.chance(0.009 * skill * tired)) addCondition(g, p, "cut", "kitchen knife", g.rng.range(0.6, 1.1));
  else if (heat && g.rng.chance(0.007 * skill * tired)) addCondition(g, p, "burn", "hot pan", g.rng.range(0.6, 1.1));
}

/** One hour of heavy manual work. */
export function riskLifting(g: Game, p: Person, skillLevel: number, hours = 1): void {
  const tired = p.needs.energy < 25 ? 3 : 1;
  const existing = hasCondition(p, "back_strain");
  if (existing) {
    // Working through it sets recovery back.
    existing.left += 3 * hours;
    return;
  }
  if (g.rng.chance(0.0016 * hours * tired * (skillLevel < 2 ? 1.5 : 1) * clamp(1 - p.body.lifestyle / 200, 0.6, 1.5))) addCondition(g, p, "back_strain", "work:lifting");
}

/** Called now and then while a person is running. */
export function riskRunning(g: Game, p: Person): void {
  const spent = p.body.stamina < 15 ? 4 : 1;
  if (g.rng.chance(0.00012 * spent)) addCondition(g, p, "sprain", "running");
}

// ── Care ─────────────────────────────────────────────────────────────

/** First aid a person can give themselves. Returns a message, or null if it does nothing useful. */
export function applyCare(g: Game, p: Person, care: "cleaned" | "bandaged" | "braced" | "cooled"): string | null {
  const t = g.state.tick;
  const targets: Record<string, string[]> = { cleaned: ["cut"], bandaged: ["cut", "burn", "infected_wound"], braced: ["sprain"], cooled: ["burn"] };
  let done: string | null = null;
  for (const c of p.body.conditions) {
    if (!targets[care]!.includes(c.def) || c.care[care]) continue;
    if (care === "cooled" && t - c.start > 30 * TICKS_PER_MINUTE) continue;
    if (care === "cleaned" && c.stage > 0) continue;
    c.care[care] = t;
    if (care === "cooled") c.severity = Math.max(0.4, c.severity * 0.7);
    done = care === "cleaned" ? "You washed the cut clean." : care === "bandaged" ? `You covered the ${CONDITIONS[c.def]!.name.toLowerCase()} with a bandage.` : care === "braced" ? "You wrapped your ankle firmly." : "You held the burn under cool water. It eases.";
  }
  if (done) touch(p);
  return done;
}

export function takeMedicine(g: Game, p: Person, kind: string): { ok: boolean; text: string } {
  const med = MEDS[kind];
  if (!med) return { ok: false, text: "That isn't a medicine." };
  const t = g.state.tick;
  const until = p.body.meds[kind] ?? 0;
  if (until - t > (med.hours - med.minGapHours) * TICKS_PER_HOUR) return { ok: false, text: "You took a dose recently. Wait a few hours before the next one." };
  p.body.meds[kind] = t + med.hours * TICKS_PER_HOUR;
  touch(p);
  return { ok: true, text: `${med.label} taken. It lasts about ${med.hours} hours.` };
}

/** What a doctor would do for this person's current conditions. */
export function diagnose(g: Game, p: Person): { found: string[]; prescriptions: Record<string, number> } {
  const found: string[] = [];
  const rx: Record<string, number> = {};
  const t = g.state.tick;
  for (const c of p.body.conditions) {
    const d = CONDITIONS[c.def]!;
    const st = stageOf(c);
    if (c.stage === 0 && !st.pain && !st.mood && !d.obvious) continue; // nothing to find yet
    c.known = true;
    found.push(`${d.name} (${st.name.toLowerCase()})`);
    if (d.kind === "injury") {
      if (c.def === "cut" || c.def === "burn" || c.def === "infected_wound") {
        if (c.stage === 0) c.care.cleaned ??= t;
        c.care.bandaged ??= t;
      }
      if (c.def === "sprain") c.care.braced ??= t;
    }
    if (c.def === "infected_wound") rx.antibiotic = 10;
    if (c.def === "flu" && c.stage === 1 && t - c.start < (72 + 48) * TICKS_PER_HOUR) rx.antiviral = 10;
  }
  touch(p);
  return { found, prescriptions: rx };
}

// ── Emergencies ──────────────────────────────────────────────────────

export const HOSPITAL = "Lakeview General Hospital";

/** Taken to hospital: the last consequence of neglect, instead of death for now. */
export function hospitalise(g: Game, p: Person, reason: string, days: number): void {
  const s = g.state;
  if (p.away === HOSPITAL) return;
  if (p.activity) {
    p.activity = null;
    for (const biz of Object.values(s.businesses)) delete biz.openShifts[p.id];
  }
  p.plan = null;
  p.path = null;
  p.moving = false;
  p.away = HOSPITAL;
  const out = dateTimeOf(s.tick).day + days;
  p.awayUntil = tickAt(out, 10);
  // Treated while there.
  for (const c of [...p.body.conditions]) {
    if (c.def === "infected_wound") {
      c.stage = 1;
      c.left = 24;
      c.course = 60;
    } else if (stageOf(c).severe) c.left = Math.min(c.left, 12);
    c.known = true;
  }
  const b = p.body;
  p.needs.water = 1800;
  p.needs.energy = Math.max(p.needs.energy, 60);
  b.temp = 0;
  b.wet = 0;
  b.sleepDebt = Math.min(b.sleepDebt, 6);
  touch(p);
  const country = COUNTRIES[s.country]!;
  const bill = localPrice(65000 + 38000 * days, country);
  const paid = g.charge(p, bill, "hospital", HOSPITAL, `Emergency care: ${reason} (${days} day${days === 1 ? "" : "s"})`);
  p.memories.push({ tick: s.tick, text: `Was taken to hospital with ${reason}.`, tone: -8 });
  p.counters.hospital = (p.counters.hospital ?? 0) + 1;
  g.log(`${p.isPlayer ? "You were" : `${p.first} ${p.last} was`} taken to ${HOSPITAL} with ${reason}.`, "warn");
  if (p.isPlayer) {
    if (s.skip) g.endSkip("You were taken to hospital.");
    g.emit({
      kind: "toast", tone: "bad",
      text: `You collapsed with ${reason} and were taken to hospital. You'll be discharged in ${days} day${days === 1 ? "" : "s"}. The bill is ${formatMoney(bill, s.currency)}${paid < bill ? ` — ${formatMoney(bill - paid, s.currency)} is owed and will be collected monthly` : ""}.`,
    });
  }
}

function checkEmergencies(g: Game, p: Person): void {
  if (p.away) return;
  const b = p.body;
  const v = bmi(b);
  if (v < 15) return hospitalise(g, p, "severe malnutrition", 5);
  if (p.needs.water <= -1150) return hospitalise(g, p, "severe dehydration", 2);
  if (b.temp <= -97) return hospitalise(g, p, "hypothermia", 2);
}

// ── Scheduled steps ──────────────────────────────────────────────────

/** Every game minute, for a person on the map. */
export function bodyMinute(g: Game, p: Person): void {
  const s = g.state;
  const t = s.tick;
  const dt = dateTimeOf(t);
  const mods = bodyMods(p, t);
  const cold = p.body.temp <= -55 ? 1.12 : 1;
  metabolise(p, 1, ageOn(p.birth, dt.day), cold);
  const asleep = p.activity?.kind === "sleep";
  const inBed = asleep && !!p.activity?.furn;
  sleepDebtStep(p, 1, asleep, mods.sleep * (inBed ? 1 : 0.6));
  const outdoors = !buildingAt(g.map, p.pos.x, p.pos.y);
  const w = weatherAt(s.seed, t);
  thermalStep(p, 1, outdoors ? w.tempC : 21, w.rain, outdoors);
}

/**
 * What a sensible adult does for themselves at home: wash and cover a
 * wound, strap a sprain, take something for pain or a cold. Supplies come
 * out of the household's own cabinet and run out.
 */
function selfCareAtHome(g: Game, p: Person): void {
  if (!p.body.conditions.length) return;
  const stores = Object.values(g.state.containers).filter((c) => c.ownerId === p.householdId && !c.inItem);
  const useOne = (item: string): boolean => {
    const c = stores.find((x) => countItem(x, item, true) > 0);
    if (!c) return false;
    takeItems(c, item, 1, true);
    return true;
  };
  const has = (item: string) => stores.some((x) => countItem(x, item, true) > 0);
  applyCare(g, p, "cleaned");
  const open = p.body.conditions.some((c) => ["cut", "burn", "infected_wound"].includes(c.def) && !c.care.bandaged);
  if (open && has("bandage") && applyCare(g, p, "bandaged")) useOne("bandage");
  if (p.body.conditions.some((c) => c.def === "sprain" && !c.care.braced) && has("elastic_bandage") && applyCare(g, p, "braced")) useOne("elastic_bandage");
  const mods = bodyMods(p, g.state.tick);
  if (mods.pain >= 25 && has("ibuprofen") && takeMedicine(g, p, "analgesic").ok) useOne("ibuprofen");
  const stuffy = p.body.conditions.some((c) => (c.def === "cold" || c.def === "flu") && c.stage > 0);
  if (stuffy && has("cold_tablet") && takeMedicine(g, p, "cold_relief").ok) useOne("cold_tablet");
}

/** Every game hour, for everyone. */
export function healthHour(g: Game): void {
  const s = g.state;
  const t = s.tick;
  const people = Object.values(s.people);
  for (const p of people) {
    progressConditions(g, p, 1);
    for (const k of Object.keys(p.body.meds)) if (p.body.meds[k]! <= t) delete p.body.meds[k];
    if (p.away) continue;
    // NPCs change at home to suit the weather before they go out.
    if (!p.isPlayer && p.homeId && buildingAt(g.map, p.pos.x, p.pos.y)?.id === p.homeId && p.activity?.kind !== "sleep") {
      const w = weatherAt(s.seed, t);
      p.outfit = { ...OUTFITS[outfitFor(w.tempC, w.rain, p.wardrobe)]! };
    }
    if (!p.isPlayer && p.homeId && p.activity?.kind !== "sleep" && buildingAt(g.map, p.pos.x, p.pos.y)?.id === p.homeId) selfCareAtHome(g, p);
    // Dehydration and lost sleep bring on headaches; heat and effort, heat exhaustion.
    if ((p.needs.water < -150 || p.body.sleepDebt > 14) && p.activity?.kind !== "sleep" && g.rng.chance(0.12)) addCondition(g, p, "headache", p.needs.water < -150 ? "dehydration" : "lack of sleep", 0.9);
    if (p.body.temp >= 85 && p.needs.water < 600 && g.rng.chance(0.3)) addCondition(g, p, "heat_exhaustion", "heat and exertion", 1);
    checkEmergencies(g, p);
  }
  // People who spend the hour close together can pass things on.
  for (let i = 0; i < people.length; i++) {
    const a = people[i]!;
    if (a.away || !contagion(a)) continue;
    const ba = buildingAt(g.map, a.pos.x, a.pos.y)?.id ?? null;
    for (const b of people) {
      if (b === a || b.away) continue;
      const d = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
      const same = (buildingAt(g.map, b.pos.x, b.pos.y)?.id ?? null) === ba;
      if (d < 2.5 || (same && ba && d < 6)) {
        const k = contagion(a)!;
        expose(g, b, k.def, 0.02 * k.strength * (d < 2.5 ? 1 : 0.4), `contact:${a.id}`);
      }
    }
  }
}

/** Once a day (04:00, catch-up): review the day and roll exposure from life outside the street. */
export function healthDaily(g: Game): void {
  const s = g.state;
  const dt = dateTimeOf(s.tick);
  for (const p of Object.values(s.people)) {
    const score = dailyReview(p, dt.day);
    if (p.isPlayer && score <= -4) g.log("A rough day for your body: poor food, little sleep or no movement.", "life");
    // School, buses, customers, life across town: contacts the map does not show.
    const mixing = p.student || p.positionIds.some((id) => s.positions[id]?.station === "register") || !p.homeId ? 1.5 : 1;
    expose(g, p, "cold", 0.0045 * respiratorySeason(dt.m) * mixing, "community");
    expose(g, p, "flu", 0.0011 * fluSeason(dt.m) * mixing, "community");
    // Household members breathe the same air all night.
    const hh = s.households[p.householdId];
    if (hh && contagion(p)) for (const m of hh.members) if (m !== p.id) contact(g, p, s.people[m]!, 3);
  }
}

/** A whole day at day-level fidelity. */
export function healthCoarseDay(g: Game, p: Person, eatenKcal: number, healthy: number, workedManual: boolean): void {
  const s = g.state;
  const day = dateTimeOf(s.tick).day;
  const age = ageOn(p.birth, day);
  const sick = unfitForWork(p, s.tick);
  bodyDay(p, eatenKcal, healthy, age, workedManual && !sick ? 1.7 : 1.45, workedManual ? 40 : p.skills.fitness > 480 ? 25 : 8);
  progressConditions(g, p, 24);
  if (workedManual && !sick) riskLifting(g, p, 3, 6);
  void dayMeanTemp;
}

/** While someone is off the map their own life keeps them fed, watered and rested. */
export function awayHour(p: Person): void {
  const n = p.needs;
  const b = p.body;
  n.kcal += (1300 - n.kcal) * 0.25;
  n.water += (1600 - n.water) * 0.3;
  n.energy += (75 - n.energy) * 0.2;
  n.hygiene += (70 - n.hygiene) * 0.2;
  n.bladder += (30 - n.bladder) * 0.4;
  n.fun += (55 - n.fun) * 0.1;
  n.social += (55 - n.social) * 0.1;
  b.stomachKcal = 0;
  b.stomachMl = 0;
  b.sleepDebt = Math.max(0, b.sleepDebt - 0.2);
  b.temp *= 0.5;
  b.wet = 0;
  b.stamina = 100;
}
