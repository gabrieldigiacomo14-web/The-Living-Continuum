// Serialisable simulation state. Everything here is saved; the static map
// (walls, furniture positions, ground) is regenerated from seed + genVersion.

import type { CivilDate } from "../core/time";
import type { Container } from "../items/inventory";
import type { LedgerState } from "../economy/ledger";
import type { Point } from "../world/nav";

export const SAVE_SCHEMA = 4;

export type NeedKey = "hunger" | "thirst" | "energy" | "hygiene" | "bladder" | "fun" | "social";

/**
 * Needs are stored in physical-ish units (inspired by CDDA's stored
 * calories and thirst points) and shown to the player as 0–100 meters.
 */
export interface Needs {
  /** Short-term food energy available, kcal. Full ≈ 2400. */
  kcal: number;
  /** Body water above the thirst line, ml. Full ≈ 2400. */
  water: number;
  /** 0 exhausted … 100 fully rested. */
  energy: number;
  hygiene: number;
  /** 0 empty … 100 desperate. */
  bladder: number;
  fun: number;
  social: number;
  /** Minutes awake since last proper sleep. */
  awakeMinutes: number;
}

/** An illness or injury a person currently has. Data for each kind is in health.ts. */
export interface Condition {
  id: string;
  /** Key into CONDITIONS. */
  def: string;
  start: number;
  /** Index of the current stage. */
  stage: number;
  /** Hours of the current stage still to run (healing can speed or slow this). */
  left: number;
  /** 0.4 mild … 1.3 bad: scales symptoms. */
  severity: number;
  /** Whether the person knows what it is (obvious, self-evident with time, or diagnosed). */
  known: boolean;
  /** Where it came from: "contact:p.cashier", "food:milk_cup", "work:lifting", "community"… */
  cause: string;
  /** Care given: key → tick ("cleaned", "bandaged", "braced", "cooled"). */
  care: Record<string, number>;
  /** Hours of a prescribed course completed (antibiotics, antivirals). */
  course: number;
}

/**
 * The physical body. Fast feelings (hunger, tiredness) live in Needs; the
 * slow reserves and states they draw on live here, following CDDA's split
 * between hunger and stored calories, sleepiness and sleep deprivation,
 * stamina and fitness, daily health and lifestyle.
 */
export interface Body {
  heightCm: number;
  /** Lean mass, kg. */
  leanKg: number;
  /** Fat reserve, kcal (7700 kcal ≈ 1 kg). */
  fatKcal: number;
  /** Constant term of the resting-metabolism equation for this person. */
  bmrOffset: number;
  /** Food energy eaten but not yet absorbed, kcal. */
  stomachKcal: number;
  /** Volume in the stomach, ml. */
  stomachMl: number;
  /** 0 spent … 100 fresh. Short bursts of effort. */
  stamina: number;
  /** Accumulated sleep shortfall, hours. */
  sleepDebt: number;
  /** Long-term health, −100 … 100. Moves slowly with diet, sleep and exercise. */
  lifestyle: number;
  /** Thermal comfort: −100 freezing … 0 comfortable … 100 overheated. */
  temp: number;
  /** 0 dry … 100 soaked. */
  wet: number;
  /** Medication in effect: kind → tick it wears off. */
  meds: Record<string, number>;
  conditions: Condition[];
  /** Condition kind → tick until which the person cannot catch it again. */
  immunity: Record<string, number>;
  /** Vaccine kind → tick until which it protects. */
  vaccines: Record<string, number>;
  /** Tallies since the last daily review. */
  today: { kcalIn: number; kcalOut: number; activeMin: number; healthy: number; sleepMin: number };
  /** Tick of the last proper meal. */
  lastMeal: number;
  /** Recent weigh-ins for the Life screen: [day, kg]. */
  weightLog: Array<[number, number]>;
}

/** What a person is wearing, as far as the weather is concerned. */
export interface Outfit {
  name: string;
  /** CDDA-style warmth: each 10 points makes air 6 °C colder comfortable. */
  warmth: number;
  rainproof: boolean;
}

export interface Moodlet {
  key: string;
  label: string;
  value: number;
  until: number;
}

export interface Traits {
  /** Each −1 … 1. */
  warmth: number;
  outgoing: number;
  diligence: number;
  curiosity: number;
  thrift: number;
}

export type SkillKey = "cooking" | "logistics" | "retail" | "social" | "fitness" | "repair" | "woodwork" | "sewing" | "electronics" | "firstaid";

export interface Relationship {
  /** −100 … 100 */
  friendship: number;
  /** 0 … 100: how well they know each other. */
  familiarity: number;
  lastTalk: number;
  /** Short labels such as "neighbour", "coworker", "spouse". */
  tags: string[];
}

export interface Memory {
  tick: number;
  text: string;
  about?: string;
  /** Positive pleasant, negative unpleasant. */
  tone: number;
}

export type ActivityKind =
  | "sleep" | "eat" | "cook" | "shower" | "toilet" | "wash" | "drink_tap" | "watch_tv" | "read" | "computer"
  | "sit" | "work" | "talk" | "wait" | "browse" | "away" | "restock" | "craft" | "repair" | "study";

export interface Activity {
  kind: ActivityKind;
  label: string;
  start: number;
  /** Planned end tick; undefined = runs until stopped or a condition ends it. */
  end?: number;
  furn?: string;
  item?: string;
  recipe?: string;
  /** Person on the other side of a conversation. */
  with?: string;
  /** Work position id for shifts. */
  position?: string;
  /** For sleep: stop when this tick is reached even if not rested. */
  wakeAt?: number;
  /** Accumulated fractional progress (parcels sorted, etc.). */
  progress?: number;
  /** For eating: how far gone the food was (0 fresh … 1 spoiled) when it was picked up. */
  stale?: number;
  /** For jobs measured in work rather than clock time: ticks of work needed and done so far. */
  work?: number;
  done?: number;
  /** What is being worked on: a possession's id, or a fixture's furniture id. */
  target?: string;
  /** Kind of job for repair activities, or the skill being studied. */
  job?: string;
  /** Ids of the tools in use (they wear when the job is done). */
  tools?: string[];
  /** Exertion as a multiple of resting metabolism (sleep 0.95, desk 1.4, manual work 2.6, running 8). */
  met?: number;
}

export type StepGo = { kind: "go"; x: number; y: number; furn?: string; run?: boolean; label?: string; /** Set once a walk for this step has started. */ walked?: boolean };
export type StepDo = { kind: "do"; intent: Intent };
export type Step = StepGo | StepDo;

export interface Plan {
  label: string;
  steps: Step[];
  /** Index of the current step. */
  at: number;
  /** Why the AI chose this; shown in the People inspector. */
  reason: string;
}

export interface Appearance {
  skin: string;
  hair: string;
  hairStyle: number;
  shirt: string;
  pants: string;
}

export interface Person {
  id: string;
  first: string;
  last: string;
  birth: CivilDate;
  pronoun: "she" | "he" | "they";
  householdId: string;
  /** Building id of home; off-map residents have an off-map home name. */
  homeId: string | null;
  homeName: string;
  look: Appearance;
  traits: Traits;
  /** Practice: experience from doing, in practice-minutes. */
  skills: Record<SkillKey, number>;
  /** Theory: what has been read or taught, in the same units. Helps a little by itself and speeds practice. */
  theory: Partial<Record<SkillKey, number>>;
  /** Proficiencies: minutes of the specific technique practised; learned at the technique's threshold. */
  profs: Record<string, number>;
  /** Formal qualifications held (certificates, licences, diplomas). */
  quals: string[];
  /** Tick each skill was last practised, for slow fading when unused. */
  skillUsed: Partial<Record<SkillKey, number>>;
  needs: Needs;
  body: Body;
  outfit: Outfit;
  /** Outfits this person owns (keys into OUTFITS); kept in their wardrobe. */
  wardrobe: string[];
  /** Prescriptions a doctor has written and not yet filled: item → units. */
  prescriptions: Record<string, number>;
  moodlets: Moodlet[];
  /** Container id of what they carry. */
  bagId: string;
  accountId: string;
  positionIds: string[];
  /** Where they are when off-map ("school", "downtown"). Null when on the map. */
  away: string | null;
  awayUntil: number;
  pos: Point;
  facing: number;
  moving: boolean;
  running: boolean;
  /** 0–1: how far a path walker has got up to pace. Saved so a reload continues identically. */
  gait?: number;
  path: Point[] | null;
  plan: Plan | null;
  activity: Activity | null;
  /** Next tick at which the AI may reconsider. */
  thinkAt: number;
  relationships: Record<string, Relationship>;
  memories: Memory[];
  /** Usual bedtime and wake time (hours). */
  sleepAt: number;
  wakeAt: number;
  /** Speech bubble shown above the head. */
  say: { text: string; until: number } | null;
  student?: { school: string; leave: number; back: number };
  isPlayer: boolean;
  /** Life-time counters for the Life screen and history. */
  counters: Record<string, number>;
}

export interface Household {
  id: string;
  name: string;
  homeId: string | null;
  members: string[];
  /** Containers inside the home that hold household food. */
  storage: string[];
  accountId: string;
  /** Monthly rent paid to the landlord, minor units; 0 if owned outright. */
  rent: number;
  landlord: string;
  movedIn: number;
}

export interface Shift {
  /** 0 = Monday … 6 = Sunday. */
  days: number[];
  start: number;
  end: number;
}

export interface Position {
  id: string;
  businessId: string;
  title: string;
  /** Wage per hour, minor units of the business's currency. */
  wage: number;
  shift: Shift;
  /** Furniture kind the worker uses. */
  station: "bench_work" | "register" | "desk" | "crates";
  stationId?: string;
  holderId: string | null;
  skill: SkillKey;
  minAge: number;
  /** Today's extended end (overtime), as a tick; 0 if none. */
  overtimeUntil: number;
}

export interface ShiftRecord {
  positionId: string;
  personId: string;
  day: number;
  startTick: number;
  minutes: number;
  output: number;
  paid: number;
  late: number;
}

export interface Business {
  id: string;
  name: string;
  kind: "grocery" | "parcel_depot";
  buildingId: string;
  ownerId: string | null;
  ownerName: string;
  founded: number;
  accountId: string;
  open: number;
  close: number;
  /** Days open (0 Monday … 6 Sunday). */
  days: number[];
  positions: string[];
  /** Grocery: sku → shelf container id. */
  shelves: Record<string, string>;
  /** Grocery: target packs on the shelf after a restock. */
  par: Record<string, number>;
  /** Grocery: shelf price per sku, minor units. */
  prices: Record<string, number>;
  /** Parcel depot: price per parcel sorted paid by the carrier network. */
  serviceRate: number;
  /** Shift records still open (worker clocked in). */
  openShifts: Record<string, ShiftRecord>;
  history: ShiftRecord[];
  /** Running totals for the World screen. */
  totals: Record<string, number>;
}

export type Intent =
  | { type: "use"; id?: string; actor: string; furn: string; verb: UseVerb; until?: number }
  | { type: "take"; id?: string; actor: string; container: string; item: string; qty: number }
  | { type: "store"; id?: string; actor: string; container: string; item: string; qty: number }
  | { type: "eat"; id?: string; actor: string; container: string; item: string; /** Eat it even though it has spoiled. */ force?: boolean }
  | { type: "use_item"; id?: string; actor: string; container: string; item: string }
  /** Moves one individual possession to a container ("bag" and "hands" name the actor's own). */
  | { type: "move_item"; id?: string; actor: string; item: string; to: string }
  /** Starts wearing a bag that is in reach; the old one comes off into the hands or the new bag. */
  | { type: "wear_bag"; id?: string; actor: string; item: string }
  | { type: "discard_item"; id?: string; actor: string; item: string }
  /** Makes something at a bench or table from a recipe; resumes an unfinished job there. */
  | { type: "craft"; id?: string; actor: string; furn: string; recipe: string }
  | { type: "abandon_job"; id?: string; actor: string; furn: string }
  /** Mends or sharpens a possession in reach. */
  | { type: "repair_item"; id?: string; actor: string; item: string; job: "repair" | "sharpen" }
  | { type: "disassemble"; id?: string; actor: string; item: string }
  /** Tries to fix a broken household fixture oneself. */
  | { type: "fix_fixture"; id?: string; actor: string; furn: string }
  /** Asks the landlord, or pays a repair service, to fix it. */
  | { type: "report_fixture"; id?: string; actor: string; furn: string }
  | { type: "study"; id?: string; actor: string; furn: string; skill: SkillKey; until?: number }
  | { type: "dress"; id?: string; actor: string; furn: string; outfit: string }
  | { type: "cook"; id?: string; actor: string; furn: string; recipe: string }
  | { type: "buy"; id?: string; actor: string; shop: string; lines: Array<{ sku: string; qty: number }> }
  | { type: "talk"; id?: string; actor: string; target: string; topic: TalkTopic }
  | { type: "work"; id?: string; actor: string; position: string }
  | { type: "putaway"; id?: string; actor: string }
  | { type: "discard"; id?: string; actor: string; container: string; item: string }
  | { type: "go_away"; id?: string; actor: string; place: string; until: number }
  | { type: "stop"; id?: string; actor: string };

export type UseVerb = "sleep" | "shower" | "toilet" | "wash" | "drink" | "watch_tv" | "read" | "computer" | "sit";

export type TalkTopic = "greet" | "small_talk" | "their_day" | "neighbourhood" | "compliment" | "ask_job" | "goodbye";

export interface Receipt {
  intentId: string;
  tick: number;
  actor: string;
  type: Intent["type"];
  ok: boolean;
  /** Player-facing summary of what actually happened or why not. */
  text: string;
  /** Ledger transaction sequence numbers committed by this action. */
  txs: number[];
}

export interface LogEntry {
  tick: number;
  text: string;
  kind: "info" | "money" | "social" | "work" | "warn" | "life";
}

export interface HistoryFact {
  /** Civil year (negative ticks are before the player arrived). */
  year: number;
  text: string;
  about: string[];
}

export interface Decision {
  id: string;
  tick: number;
  title: string;
  body: string;
  /** Person who asks; shown with a portrait. */
  from?: string;
  options: Array<{ id: string; label: string; hint?: string }>;
  kind: "overtime" | "birthday" | "notice";
  data?: Record<string, unknown>;
  expires: number;
}

export interface Fixture {
  /** Wear, 0 new … 4000 worn out. */
  damage: number;
  /** Tick it stopped working; 0 while it works. */
  broken: number;
  /** What failed, in a few words, once it is broken. */
  fault?: string;
  /** Tick a booked repair is due, and who is paying for it. */
  due?: number;
  by?: "landlord" | "service";
  /** Ticks of do-it-yourself repair work already put in. */
  work?: number;
  /** Times it has been repaired. */
  repairs: number;
}

export interface BenchJob {
  recipe: string;
  by: string;
  /** Work ticks needed and done. */
  work: number;
  done: number;
  started: number;
}

/** Money owed after a charge that could not be paid in full. Collected monthly. */
export interface Debt {
  id: string;
  debtor: string;
  /** Ledger account that is owed. */
  creditor: string;
  creditorName: string;
  amount: number;
  memo: string;
  since: number;
}

export interface SkipTarget {
  /** Stop when the clock reaches this tick. */
  until: number;
  label: string;
  /** Coarse (day-level) fidelity is allowed for long skips. */
  coarse: boolean;
  startedAt: number;
}

export interface GameState {
  schema: number;
  worldId: string;
  worldName: string;
  seed: number;
  genVersion: number;
  country: string;
  currency: string;
  tick: number;
  rng: number;
  nextId: number;
  playerId: string;
  people: Record<string, Person>;
  households: Record<string, Household>;
  businesses: Record<string, Business>;
  positions: Record<string, Position>;
  containers: Record<string, Container>;
  ledger: LedgerState;
  receipts: Record<string, Receipt>;
  receiptOrder: string[];
  log: LogEntry[];
  facts: HistoryFact[];
  decisions: Decision[];
  debts: Debt[];
  /** Appliances and plumbing that can wear out and break: furniture id → state. */
  fixtures: Record<string, Fixture>;
  /** Unfinished bench jobs, by the furniture they sit on. */
  jobs: Record<string, BenchJob>;
  /** One-time provisioning already done (household kit, a person's bag): key → 1. */
  provisioned: Record<string, number>;
  skip: SkipTarget | null;
  /** Ticks per real-time step multiplier chosen by the player (0 = paused). */
  speed: number;
  /** Ids of scheduled once-per-day jobs already run, keyed by job → last day. */
  daily: Record<string, number>;
  /** Count of ticks simulated at each fidelity, for honest reporting. */
  fidelity: { fine: number; coarseDays: number };
  /** The external economy outside the simulated neighbourhood, per currency. */
  externalAccount: string;
  createdTick: number;
}
