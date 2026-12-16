// Human needs, mood and skills. Rates are per game hour and are applied in
// small per-tick slices so that the outcome does not depend on frame rate.
// Units follow CDDA's lead (stored calories, millilitres of water, minutes
// awake) but the values are tuned for a compressed modern day.

import type { Activity, Needs, NeedKey, Person, SkillKey } from "./types";
import { TICKS_PER_HOUR } from "../core/time";

export const KCAL_FULL = 2400;
export const WATER_FULL = 2400;

/** Exertion multiplier per activity (CDDA activity levels 0.85 … 10). */
export function exertion(a: Activity | null, moving: boolean, running: boolean): number {
  if (moving) return running ? 4 : 2;
  if (!a) return 1;
  switch (a.kind) {
    case "sleep": return 0.85;
    case "work": return a.position?.includes("sorter") ? 2.4 : 1.6;
    case "cook": case "shower": case "restock": return 1.5;
    case "sit": case "watch_tv": case "read": case "computer": case "talk": case "wait": return 0.95;
    default: return 1;
  }
}

export interface NeedRates {
  kcal: number;
  water: number;
  energy: number;
  hygiene: number;
  bladder: number;
  fun: number;
  social: number;
}

/** Change per game hour for a person in their current state. */
export function needRates(p: Person): NeedRates {
  const a = p.activity;
  const ex = exertion(a, p.moving, p.running);
  const asleep = a?.kind === "sleep";
  const r: NeedRates = {
    kcal: -85 * ex, // ≈ 2000–2400 kcal over an ordinary day
    water: asleep ? -45 : -95 * Math.max(1, ex * 0.8),
    energy: asleep ? 12.5 : -(5.2 + 1.1 * Math.max(0, ex - 1)),
    hygiene: asleep ? -1.2 : -3.2 * Math.max(1, ex * 0.8),
    bladder: asleep ? 3 : 6,
    fun: asleep ? 0 : -4,
    social: asleep ? 0 : -2.2 * (1 + p.traits.outgoing * 0.5),
  };
  if (!a) return r;
  switch (a.kind) {
    case "watch_tv": r.fun = 22; break;
    case "read": r.fun = 14 + 6 * p.traits.curiosity; break;
    case "computer": r.fun = 16; break;
    case "sit": r.fun = a.furn?.startsWith("park") ? 18 : 3; r.energy = -2; break;
    case "talk": r.social = 30; r.fun = 6; break;
    case "work": r.fun = -6 + 4 * p.traits.diligence; break;
    case "away": r.fun = 2; r.social = 6; break;
    default: break;
  }
  return r;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Applies `ticks` worth of need change. */
export function decayNeeds(p: Person, ticks: number): void {
  const h = ticks / TICKS_PER_HOUR;
  const r = needRates(p);
  const n = p.needs;
  n.kcal = clamp(n.kcal + r.kcal * h, -1500, KCAL_FULL + 600);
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
export function meters(n: Needs): Record<NeedKey, number> {
  return {
    hunger: clamp((n.kcal / KCAL_FULL) * 100, 0, 100),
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
  const m = meters(p.needs);
  let v = 10;
  const pen = (x: number, w: number) => (x < 50 ? ((50 - x) / 50) ** 1.5 * w : 0);
  v -= pen(m.hunger, 45) + pen(m.thirst, 35) + pen(m.energy, 40) + pen(m.hygiene, 20) + pen(m.bladder, 30) + pen(m.fun, 22) + pen(m.social, 18);
  // CDDA-style morale: positives and negatives each combine with diminishing returns.
  let pos = 0;
  let neg = 0;
  for (const ml of p.moodlets) {
    if (ml.until < tick) continue;
    if (ml.value > 0) pos += ml.value * ml.value;
    else neg += ml.value * ml.value;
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
  return clamp(0.55 + e / 220 + md / 250, 0.4, 1.3);
}

export function practice(p: Person, skill: SkillKey, minutes: number, tick: number): boolean {
  const before = skillLevel(p.skills[skill]);
  p.skills[skill] += minutes * focus(p, tick);
  return skillLevel(p.skills[skill]) > before;
}

export const SKILL_LABELS: Record<SkillKey, string> = {
  cooking: "Cooking", logistics: "Logistics", retail: "Retail", social: "Charisma", fitness: "Fitness",
};

export function fullName(p: Person): string {
  return `${p.first} ${p.last}`;
}

export function possessive(p: Person): string {
  return p.pronoun === "she" ? "her" : p.pronoun === "he" ? "his" : "their";
}
