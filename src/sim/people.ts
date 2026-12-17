// Human needs, mood and skills. Rates are per game hour and are applied in
// small per-tick slices so that the outcome does not depend on frame rate.
// Units follow CDDA's lead (stored calories, millilitres of water, minutes
// awake) but the values are tuned for a compressed modern day.

import type { NeedKey, Person, SkillKey } from "./types";
import { TICKS_PER_HOUR } from "../core/time";
import { KCAL_FULL, WATER_FULL, clamp, metFor, satiety } from "./body";
import { bodyMods, type BodyMods } from "./health";

export { KCAL_FULL, WATER_FULL, clamp };

export interface NeedRates {
  water: number;
  energy: number;
  hygiene: number;
  bladder: number;
  fun: number;
  social: number;
}

/**
 * Change per game hour for a person in their current state. Food energy is
 * not here: metabolism runs in body.ts (stomach, short-term pool, fat).
 */
export function needRates(p: Person, mods?: BodyMods): NeedRates {
  const a = p.activity;
  const ex = metFor(p) / 1.2;
  const asleep = a?.kind === "sleep";
  const r: NeedRates = {
    water: (asleep ? -45 : -95 * Math.max(1, ex * 0.8)) * (mods?.thirst ?? 1),
    energy: asleep ? 12.5 * (mods?.sleep ?? 1) * (a?.furn ? 1 : 0.6) : -(5.2 + 1.1 * Math.max(0, ex - 1) + (mods?.energyDrain ?? 0)),
    hygiene: asleep ? -1.2 : -3.2 * Math.max(1, ex * 0.8),
    bladder: asleep ? 3 : 6,
    fun: asleep ? 0 : -2.4,
    social: asleep ? 0 : -2.2 * (1 + p.traits.outgoing * 0.5),
  };
  if (!a) return r;
  switch (a.kind) {
    case "watch_tv": r.fun = 22; break;
    case "read": r.fun = 14 + 6 * p.traits.curiosity; break;
    case "computer": r.fun = 16; break;
    case "sit": r.fun = a.furn?.startsWith("park") ? 18 : 3; r.energy = -2 - (mods?.energyDrain ?? 0); break;
    case "talk": r.social = 30; r.fun = 6; break;
    case "work": r.fun = -3.6 + 2.4 * p.traits.diligence; break;
    case "away": r.fun = 2; r.social = 6; break;
    default: break;
  }
  return r;
}

/** Applies `ticks` worth of need change (everything except food energy). */
export function decayNeeds(p: Person, ticks: number, tick: number): void {
  const h = ticks / TICKS_PER_HOUR;
  const r = needRates(p, bodyMods(p, tick));
  const n = p.needs;
  n.water = clamp(n.water + r.water * h, -1200, WATER_FULL + 400);
  n.energy = clamp(n.energy + r.energy * h, 0, 100);
  n.hygiene = clamp(n.hygiene + r.hygiene * h, 0, 100);
  n.bladder = clamp(n.bladder + r.bladder * h, 0, 100);
  n.fun = clamp(n.fun + r.fun * h, 0, 100);
  n.social = clamp(n.social + r.social * h, 0, 100);
  if (p.activity?.kind === "sleep") n.awakeMinutes = Math.max(0, n.awakeMinutes - ticks / 30);
  else n.awakeMinutes += ticks / 60;
}

/** 0–100 meter values for display and for AI utility. */
export function meters(p: Person): Record<NeedKey, number> {
  const n = p.needs;
  return {
    hunger: satiety(p),
    thirst: clamp((n.water / WATER_FULL) * 100, 0, 100),
    energy: n.energy,
    hygiene: n.hygiene,
    bladder: 100 - n.bladder,
    fun: n.fun,
    social: n.social,
  };
}

export const NEED_LABELS: Record<NeedKey, string> = {
  hunger: "Hunger", thirst: "Thirst", energy: "Energy", hygiene: "Hygiene", bladder: "Bladder", fun: "Fun", social: "Social",
};

/** Mood −100…100: need pressure plus moodlets (morale-like). */
export function mood(p: Person, tick: number): number {
  const m = meters(p);
  // An ordinary person on an ordinary day is fine.
  let v = 15;
  // Unmet needs weigh on mood with diminishing returns, like every other
  // feeling: one thing badly wrong dominates, and an ordinary evening of
  // being a bit grubby, a bit bored and ready for dinner is not misery.
  const pen = (x: number, w: number, at = 50) => (x < at ? ((at - x) / at) ** 1.5 * w : 0);
  const pens = [pen(m.hunger, 45), pen(m.thirst, 35), pen(m.energy, 40), pen(m.bladder, 30), pen(m.hygiene, 20, 40), pen(m.fun, 22, 40), pen(m.social, 18, 40)];
  v -= Math.sqrt(pens.reduce((a, x) => a + x * x, 0));
  // CDDA-style morale: positives and negatives each combine with diminishing returns.
  let pos = 0;
  let neg = 0;
  for (const ml of p.moodlets) {
    if (ml.until < tick) continue;
    if (ml.value > 0) pos += ml.value * ml.value;
    else neg += ml.value * ml.value;
  }
  // The body's own complaints (pain, illness, cold, lost sleep) combine the same way.
  for (const f of bodyMods(p, tick).feelings) {
    if (f.value > 0) pos += f.value * f.value;
    else neg += f.value * f.value;
  }
  v += Math.sqrt(pos) - Math.sqrt(neg);
  return clamp(Math.round(v), -100, 100);
}

export function moodWord(m: number): string {
  if (m >= 45) return "Joyful";
  if (m >= 20) return "Content";
  if (m >= 0) return "Fine";
  if (m >= -20) return "Uneasy";
  if (m >= -45) return "Unhappy";
  return "Miserable";
}

export function addMoodlet(p: Person, key: string, label: string, value: number, hours: number, tick: number): void {
  p.moodlets = p.moodlets.filter((m) => m.key !== key && m.until >= tick);
  p.moodlets.push({ key, label, value, until: tick + Math.round(hours * TICKS_PER_HOUR) });
}

/** Practice minutes needed to reach a level: 120·L² (CDDA uses (L+1)² growth too). */
export function xpForLevel(level: number): number {
  return 120 * level * level;
}

export function skillLevel(xp: number): number {
  return Math.floor(Math.sqrt(xp / 120));
}

export function skillProgress(xp: number): number {
  const l = skillLevel(xp);
  return (xp - xpForLevel(l)) / (xpForLevel(l + 1) - xpForLevel(l));
}

/** Focus (0.4–1.3) scales learning and output, from energy and mood. */
export function focus(p: Person, tick: number): number {
  const e = p.needs.energy;
  const md = mood(p, tick);
  return clamp((0.55 + e / 220 + md / 250) * bodyMods(p, tick).focus, 0.3, 1.3);
}

export function practice(p: Person, skill: SkillKey, minutes: number, tick: number): boolean {
  const before = skillLevel(p.skills[skill] ?? 0);
  // Knowing the theory makes practice count for more until the hands catch up.
  const ahead = theoryLevel(p, skill) > before ? 1.5 : 1;
  p.skills[skill] = (p.skills[skill] ?? 0) + minutes * focus(p, tick) * ahead;
  p.skillUsed[skill] = tick;
  return skillLevel(p.skills[skill]) > before;
}

/** Unused practical skills fade slowly after a couple of months, never below what theory supports or half a level's worth. */
export function fadeSkills(p: Person, tick: number, days = 1): void {
  for (const k of Object.keys(p.skills) as SkillKey[]) {
    const idle = tick - (p.skillUsed[k] ?? 0);
    const xp = p.skills[k] ?? 0;
    if (idle < 60 * 24 * 3600 || xp < 500) continue;
    const floor = Math.max(xp * 0.5, Math.min(xp, p.theory[k] ?? 0));
    p.skills[k] = Math.max(floor, xp * (1 - 0.0012) ** days);
  }
}

export const SKILL_LABELS: Record<SkillKey, string> = {
  cooking: "Cooking", logistics: "Logistics", retail: "Retail", social: "Charisma", fitness: "Fitness",
  repair: "Repair", woodwork: "Woodwork", sewing: "Sewing", electronics: "Electronics", firstaid: "First aid",
};

/** Level from reading and teaching alone. */
export function theoryLevel(p: Person, skill: SkillKey): number {
  return skillLevel(p.theory[skill] ?? 0);
}

/**
 * The level that counts when doing something: practice, plus a little for
 * knowing more in theory than the hands have yet learned (CDDA's knowledge
 * versus practical skill).
 */
export function effectiveLevel(p: Person, skill: SkillKey): number {
  const pr = skillLevel(p.skills[skill] ?? 0);
  const th = theoryLevel(p, skill);
  return pr + (th > pr ? Math.min(1, (th - pr) * 0.5) : 0);
}

/** Reading or being taught: theory rises, faster when curious, and never past two levels above practice. */
export function learnTheory(p: Person, skill: SkillKey, minutes: number, tick: number, cap = 99): boolean {
  const before = theoryLevel(p, skill);
  const ceiling = Math.min(cap, skillLevel(p.skills[skill] ?? 0) + 2);
  if (before >= ceiling) return false;
  p.theory[skill] = Math.min(xpForLevel(ceiling), (p.theory[skill] ?? 0) + minutes * focus(p, tick) * (1 + 0.25 * p.traits.curiosity));
  return theoryLevel(p, skill) > before;
}

/** Techniques that are learned by doing them (CDDA proficiencies): minutes of practice to learn each. */
export const PROFS: Record<string, { name: string; minutes: number }> = {
  pan_frying: { name: "Pan frying", minutes: 120 },
  boiling: { name: "Boiling and simmering", minutes: 150 },
  knife_work: { name: "Knife work", minutes: 90 },
  sharpening: { name: "Sharpening", minutes: 60 },
  measuring_cutting: { name: "Measuring and cutting", minutes: 180 },
  joinery: { name: "Basic joinery", minutes: 360 },
  hand_sewing: { name: "Hand sewing", minutes: 180 },
  soldering: { name: "Soldering", minutes: 150 },
  appliance_repair: { name: "Appliance repair", minutes: 240 },
  plumbing: { name: "Basic plumbing", minutes: 180 },
};

export function hasProf(p: Person, id: string): boolean {
  return (p.profs[id] ?? 0) >= (PROFS[id]?.minutes ?? Infinity);
}

/** Records practice of a technique; returns true when it has just been learned. */
export function practiseProf(p: Person, id: string, minutes: number): boolean {
  const had = hasProf(p, id);
  p.profs[id] = Math.min((PROFS[id]?.minutes ?? 0) * 1.0, (p.profs[id] ?? 0) + minutes);
  return !had && hasProf(p, id);
}

export function fullName(p: Person): string {
  return `${p.first} ${p.last}`;
}

export function possessive(p: Person): string {
  return p.pronoun === "she" ? "her" : p.pronoun === "he" ? "his" : "their";
}
