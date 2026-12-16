// Physiology: energy balance, digestion, body weight, stamina, sleep debt,
// thermal comfort and long-term health. Pure functions over a Person; the
// caller (health.ts) supplies the modifiers that illness and injury add.
//
// The structure follows CDDA (see research/notes/cdda-mechanics.md §2):
// a fast feeling backed by a slow reserve — hunger and stored calories,
// sleepiness and sleep deprivation, stamina and fitness, daily health and
// lifestyle. Values are in real units so they can be checked against
// ordinary human figures: resting metabolism uses the Mifflin–St Jeor
// equation, 7700 kcal is one kilogram of body fat, body-mass index bands
// are the standard ones.

import type { Rng } from "../core/rng";
import type { Body, Outfit, Person } from "./types";

export const KCAL_PER_KG = 7700;
/** Short-term energy at which a person feels comfortably fed. */
export const KCAL_FULL = 2000;
const KCAL_CAP = 2600;
/** Below this the body draws increasingly on fat. */
const MOBILISE_BELOW = 1300;
export const WATER_FULL = 2400;
/** Stomach volume beyond which eating more is uncomfortable, ml. */
export const STOMACH_ML = 1500;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function newBody(rng: Rng, age: number, pronoun: "she" | "he" | "they"): Body {
  const adult = age >= 18;
  const heightCm = Math.round((pronoun === "she" ? 164 : pronoun === "he" ? 177 : 170) + rng.range(-7, 7) - (adult ? 0 : (18 - age) * 2) - (age > 65 ? 2 : 0));
  const bmiStart = rng.range(20.5, 27.5) + (age > 40 ? 1 : 0);
  const h = heightCm / 100;
  const weight = bmiStart * h * h;
  // Fat share rises with BMI; lean mass is the rest.
  const fatShare = clamp(0.2 + (bmiStart - 22) * 0.018 + (pronoun === "she" ? 0.05 : pronoun === "he" ? -0.03 : 0), 0.12, 0.4);
  const fatKg = weight * fatShare;
  return {
    heightCm, leanKg: weight - fatKg, fatKcal: fatKg * KCAL_PER_KG,
    bmrOffset: pronoun === "she" ? -161 : pronoun === "he" ? 5 : -78,
    stomachKcal: 0, stomachMl: 0, stamina: 100, sleepDebt: rng.range(0, 1.5), lifestyle: Math.round(rng.range(-8, 14)),
    temp: 0, wet: 0, meds: {}, conditions: [], immunity: {}, vaccines: {},
    today: { kcalIn: 0, kcalOut: 0, activeMin: 0, healthy: 0, sleepMin: 0 }, lastMeal: 0, weightLog: [],
  };
}

export function weightKg(b: Body): number {
  return b.leanKg + b.fatKcal / KCAL_PER_KG;
}

export function bmi(b: Body): number {
  const h = b.heightCm / 100;
  return weightKg(b) / (h * h);
}

export function bmiWord(v: number): string {
  if (v < 16) return "Severely underweight";
  if (v < 18.5) return "Underweight";
  if (v < 25) return "Healthy weight";
  if (v < 30) return "Overweight";
  return "Obese";
}

/** Resting energy use, kcal per day (Mifflin–St Jeor). */
export function bmr(b: Body, age: number): number {
  return Math.max(900, 10 * weightKg(b) + 6.25 * b.heightCm - 5 * age + b.bmrOffset);
}

/**
 * Exertion as a multiple of resting metabolism. Walking is billed low
 * because the map compresses distance: a "walk to the shop" takes many
 * game minutes for few metres.
 */
export function metFor(p: Person): number {
  if (p.moving) return p.running ? 8 : 2.5;
  const a = p.activity;
  if (!a) return 1.2;
  if (a.met !== undefined) return a.met;
  switch (a.kind) {
    case "sleep": return 0.95;
    case "work": return 2;
    case "cook": return 2;
    case "shower": return 1.8;
    case "restock": return 2.6;
    case "eat": return 1.3;
    default: return 1.2;
  }
}

/** Hunger meter 0 (ravenous) … 100 (full): energy in the blood plus what is still in the stomach. */
export function satiety(p: Person): number {
  return clamp(((p.needs.kcal + p.body.stomachKcal * 0.9) / KCAL_FULL) * 100, 0, 100);
}

/**
 * Burns energy for `minutes`, absorbs from the stomach, and settles the
 * difference with body fat. Energy is conserved: intake − burn equals the
 * change in stomach + short-term pool + fat.
 */
export function metabolise(p: Person, minutes: number, age: number, burnMult = 1): number {
  const b = p.body;
  const n = p.needs;
  const burn = (bmr(b, age) / 1440) * metFor(p) * burnMult * minutes;
  // Digestion: about 1.6 % of the stomach's energy a minute, at least 3 kcal.
  const absorbed = Math.min(b.stomachKcal, Math.max(3 * minutes, b.stomachKcal * (1 - Math.pow(0.984, minutes))));
  b.stomachKcal -= absorbed;
  n.kcal += absorbed;
  b.stomachMl = Math.max(0, b.stomachMl - 7 * minutes);
  // The lower the short-term pool, the more of the burn is met from fat.
  const fromFat = Math.min(b.fatKcal, burn * clamp((MOBILISE_BELOW - n.kcal) / MOBILISE_BELOW, 0, 1));
  b.fatKcal -= fromFat;
  n.kcal -= burn - fromFat;
  if (n.kcal < 0) {
    // Nothing left in the short-term pool: fat pays the rest, while there is any.
    const more = Math.min(b.fatKcal, -n.kcal);
    b.fatKcal -= more;
    n.kcal = 0;
  }
  // A surplus is laid down as fat.
  if (n.kcal > KCAL_FULL) {
    const stored = Math.min(n.kcal - KCAL_FULL, (n.kcal - KCAL_FULL) * (1 - Math.pow(0.98, minutes)) + Math.max(0, n.kcal - KCAL_CAP));
    n.kcal -= stored;
    b.fatKcal += stored;
  }
  b.today.kcalOut += burn;
  const met = metFor(p);
  if (met >= 4) b.today.activeMin += minutes;
  else if (met >= 2.4) b.today.activeMin += minutes * 0.12;
  return burn;
}

/** Food arriving in the stomach. */
export function ingest(p: Person, kcal: number, volumeMl: number, healthy: number, tick: number): void {
  const b = p.body;
  b.stomachKcal += kcal;
  b.stomachMl += volumeMl;
  b.today.kcalIn += kcal;
  b.today.healthy += healthy;
  if (kcal >= 250) b.lastMeal = tick;
}

export function tooFull(p: Person, volumeMl: number): boolean {
  return p.body.stomachMl + volumeMl > STOMACH_ML || p.needs.kcal + p.body.stomachKcal > KCAL_CAP + 200;
}

/** Vomiting: the stomach empties and water is lost. */
export function emptyStomach(p: Person): void {
  const b = p.body;
  b.today.kcalIn -= b.stomachKcal * 0.8;
  b.stomachKcal *= 0.2;
  b.stomachMl = 0;
  p.needs.water = Math.max(-1200, p.needs.water - 350);
}

// ── Stamina ──────────────────────────────────────────────────────────

/** Called every tick. Running drains; anything else recovers. */
export function staminaTick(p: Person, fitnessLevel: number): void {
  const b = p.body;
  if (p.moving && p.running) {
    const heavy = bmi(b) > 30 ? 1.35 : bmi(b) > 27 ? 1.15 : 1;
    b.stamina = Math.max(0, b.stamina - (0.085 * heavy) / (1 + fitnessLevel * 0.14));
  } else if (b.stamina < 100) {
    const tired = p.needs.energy < 20 ? 0.5 : 1;
    b.stamina = Math.min(100, b.stamina + (p.moving ? 0.02 : 0.05) * tired * (1 + fitnessLevel * 0.08));
  }
}

// ── Sleep debt ───────────────────────────────────────────────────────

/**
 * Sixteen hours awake against eight asleep balances at zero. Short nights
 * add up; long nights pay the debt back at the same rate.
 */
export function sleepDebtStep(p: Person, minutes: number, asleep: boolean, quality: number): void {
  const b = p.body;
  if (asleep) {
    b.sleepDebt = Math.max(0, b.sleepDebt - (minutes / 60) * (2 / 3) * quality);
    b.today.sleepMin += minutes;
  } else b.sleepDebt = Math.min(72, b.sleepDebt + minutes / 180);
}

export function sleepDebtWord(h: number): string {
  if (h < 3) return "Well rested";
  if (h < 8) return "A little short on sleep";
  if (h < 16) return "Sleep-deprived";
  return "Severely sleep-deprived";
}

// ── Thermal comfort ──────────────────────────────────────────────────

/** Coldest air temperature (°C) this outfit is comfortable in at rest. */
export function comfortLow(warmth: number): number {
  return 19 - warmth * 0.6;
}

export function thermalStep(p: Person, minutes: number, ambientC: number, rain: number, outdoors: boolean): void {
  const b = p.body;
  const o = p.outfit;
  if (outdoors && rain > 0) b.wet = Math.min(100, b.wet + rain * 5 * minutes * (o.rainproof ? 0.12 : 1));
  else b.wet = Math.max(0, b.wet - (outdoors ? 0.5 : 1.3) * minutes);
  const heat = clamp((metFor(p) - 1.2) * 2.4, 0, 14);
  const apparent = ambientC + heat - (b.wet / 100) * 7;
  const low = comfortLow(o.warmth);
  const high = 27 - o.warmth * 0.22;
  const target = apparent < low ? -(low - apparent) * 6 : apparent > high ? (apparent - high) * 8 : 0;
  // Thirty-minute half-life towards the equilibrium (CDDA's convergence rate).
  const k = 1 - Math.pow(0.5, minutes / 30);
  b.temp = clamp(b.temp + (clamp(target, -100, 100) - b.temp) * k, -100, 100);
}

/** Outfits a person can own. Clothing is tracked as owned outfits, not garment by garment. */
export const OUTFITS: Record<string, Outfit> = {
  light: { name: "Shorts and a T-shirt", warmth: 4, rainproof: false },
  everyday: { name: "Everyday clothes", warmth: 10, rainproof: false },
  sweater: { name: "Warm sweater", warmth: 17, rainproof: false },
  raincoat: { name: "Raincoat", warmth: 17, rainproof: true },
  jacket: { name: "Jacket", warmth: 25, rainproof: false },
  coat: { name: "Winter coat", warmth: 40, rainproof: true },
};

/** The owned outfit that best suits the weather: just warm enough, rainproof in rain. */
export function outfitFor(tempC: number, rain: number, owned: string[]): string {
  let best = owned[0] ?? "everyday";
  let bestScore = -Infinity;
  for (const k of owned) {
    const o = OUTFITS[k];
    if (!o) continue;
    const low = comfortLow(o.warmth);
    const high = 27 - o.warmth * 0.22;
    // Walking outdoors adds a few degrees of body heat.
    const t = tempC + 3;
    let score = t < low ? -(low - t) * 2 : t > high ? -(t - high) * 3 : 10 - Math.abs((low + high) / 2 - t) * 0.1;
    if (rain > 0.15) score += o.rainproof ? 6 : -4;
    if (score > bestScore) {
      bestScore = score;
      best = k;
    }
  }
  return best;
}

export function tempWord(t: number): string {
  if (t <= -85) return "Freezing";
  if (t <= -55) return "Cold";
  if (t <= -25) return "Chilly";
  if (t < 30) return "Comfortable";
  if (t < 60) return "Warm";
  if (t < 85) return "Hot";
  return "Overheating";
}

// ── Lifestyle (long-term health) ─────────────────────────────────────

/**
 * Once a day: score yesterday's food, sleep and movement, and let
 * long-term health drift towards it with about a two-week time constant.
 * Returns the day's score (roughly −10 … +10) for the log.
 */
export function dailyReview(p: Person, day: number): number {
  const b = p.body;
  const t = b.today;
  let score = clamp(t.healthy * 0.75, -4, 3);
  const slept = t.sleepMin / 60;
  score += slept >= 7 ? 1 : slept >= 6 ? 0 : slept >= 4.5 ? -2 : -4;
  score += t.activeMin >= 30 ? 3 : t.activeMin >= 12 ? 1 : -1;
  if (b.sleepDebt > 12) score -= 2;
  const v = bmi(b);
  if (v < 18.5 || v >= 30) score -= 1;
  b.lifestyle = clamp(b.lifestyle + (score * 6 - b.lifestyle) / 14, -100, 100);
  if (b.weightLog.length === 0 || day - b.weightLog[b.weightLog.length - 1]![0] >= 7) {
    b.weightLog.push([day, Math.round(weightKg(b) * 10) / 10]);
    if (b.weightLog.length > 26) b.weightLog.shift();
  }
  b.today = { kcalIn: 0, kcalOut: 0, activeMin: 0, healthy: 0, sleepMin: 0 };
  return score;
}

export function lifestyleWord(v: number): string {
  if (v >= 40) return "In excellent health";
  if (v >= 12) return "In good health";
  if (v >= -12) return "In ordinary health";
  if (v >= -40) return "Run down";
  return "In poor health";
}

/**
 * One whole day at day-level fidelity: `eaten` kcal against a day's burn at
 * the given average exertion, eight hours of sleep, ordinary activity.
 */
export function bodyDay(p: Person, eaten: number, healthy: number, age: number, avgMet: number, activeMin: number): void {
  const b = p.body;
  const burn = bmr(b, age) * avgMet;
  b.fatKcal = Math.max(0, b.fatKcal + eaten - burn);
  b.stomachKcal = 0;
  b.stomachMl = 0;
  p.needs.kcal = clamp(1250 - Math.max(0, burn - eaten) * 0.5, 150, KCAL_FULL);
  b.sleepDebt = Math.max(0, b.sleepDebt - 2);
  b.stamina = 100;
  b.temp = 0;
  b.wet = 0;
  b.today.kcalIn += eaten;
  b.today.kcalOut += burn;
  b.today.healthy += healthy;
  b.today.sleepMin += 480;
  b.today.activeMin += activeMin;
}
