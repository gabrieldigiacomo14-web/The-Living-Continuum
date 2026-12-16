// The authoritative simulation. One clock (state.tick), fixed steps, and a
// single entry point for every state change that a person makes: submit().
// Rendering and UI only read from here.

import { Rng } from "../core/rng";
import { MOTION_DT, TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE, TICKS_PER_REAL_SECOND, dateTimeOf, nextBirthdayDay, ageOn, tickAt } from "../core/time";
import { Ledger } from "../economy/ledger";
import { ageContainer } from "../items/inventory";
import { Solids } from "../world/collision";
import { generateMap, buildingAt, type WorldMap, type Furniture } from "../world/map";
import { AGENT_RADIUS, NavGrid, type Point } from "../world/nav";
import { decayNeeds, fullName, skillLevel } from "./people";
import { staminaTick } from "./body";
import { awayHour, bodyMinute, bodyMods, healthHour, riskRunning } from "./health";
import type { Decision, GameState, Intent, LogEntry, Person, Plan, Receipt } from "./types";
import { weatherAt, type Weather } from "../world/weather";
import { submitIntent, finishActivity, tickActivity, stopActivity } from "./actions";
import { think } from "./ai";
import { runEconomyHour, runDailyJobs, maybeOfferOvertime } from "./economy";
import { coarseDay } from "./coarse";

export const WALK_SPEED = 1.35;
export const RUN_SPEED = 3.1;
/** Fine ticks allowed per real frame while skipping (time budget also applies). */
const SKIP_TICK_CAP = 40000;

export interface GameEvent {
  kind: "toast" | "receipt" | "decision" | "dialogue" | "levelup" | "skip_end";
  text: string;
  tone?: "info" | "good" | "bad";
  data?: unknown;
}

export class Game {
  state: GameState;
  map: WorldMap;
  solids: Solids;
  nav: NavGrid;
  ledger: Ledger;
  rng: Rng;
  /** Joystick or keyboard vector for the player, −1…1 each axis. Transient. */
  input = { x: 0, y: 0, run: false };
  events: GameEvent[] = [];
  private acc = 0;
  /** Real milliseconds spent per simulated tick (rolling), for diagnostics. */
  perf = { tickMs: 0, ticksLastFrame: 0 };

  constructor(state: GameState, map?: WorldMap) {
    this.state = state;
    this.map = map ?? generateMap(state.seed);
    if (this.map.genVersion !== state.genVersion) throw new Error(`Save needs map generation v${state.genVersion}; this build has v${this.map.genVersion}.`);
    this.solids = new Solids(this.map);
    this.nav = new NavGrid(this.map, this.solids);
    this.ledger = new Ledger(state.ledger);
    this.rng = new Rng(state.rng);
  }

  get player(): Person {
    return this.state.people[this.state.playerId]!;
  }

  person(id: string): Person | undefined {
    return this.state.people[id];
  }

  newId(prefix: string): string {
    return `${prefix}${this.state.nextId++}`;
  }

  log(text: string, kind: LogEntry["kind"] = "info"): void {
    this.state.log.push({ tick: this.state.tick, text, kind });
    if (this.state.log.length > 160) this.state.log.splice(0, this.state.log.length - 160);
  }

  emit(e: GameEvent): void {
    this.events.push(e);
    if (this.events.length > 50) this.events.splice(0, this.events.length - 50);
  }

  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** The validated action pipeline. Idempotent on intent.id. */
  submit(intent: Intent): Receipt {
    return submitIntent(this, intent);
  }

  // ── Time ────────────────────────────────────────────────────────────

  /**
   * Advances the simulation for `realSeconds` of wall-clock time at the
   * current speed, or as far as the frame budget allows while skipping.
   * Fixed steps: rendering frame rate never changes simulation results.
   */
  update(realSeconds: number, budgetMs = 12): void {
    const s = this.state;
    const t0 = now();
    let ran = 0;
    if (s.skip) {
      // A decision holds the skip (the clock stops) until it is answered;
      // the skip then continues by itself.
      if (!this.pendingDecision()) {
        while (s.skip && now() - t0 < budgetMs && ran < SKIP_TICK_CAP && !this.pendingDecision()) {
          const remaining = s.skip.until - s.tick;
          if (remaining <= 0) {
            this.endSkip(`${s.skip.label} — done.`);
            break;
          }
          if (s.skip.coarse && remaining > TICKS_PER_DAY + TICKS_PER_HOUR * 4 && this.atCoarseBoundary()) {
            coarseDay(this);
            ran += 1;
            continue;
          }
          let chunk = Math.min(remaining, 600);
          if (s.skip.coarse && remaining > TICKS_PER_DAY + TICKS_PER_HOUR * 4) {
            // Stop exactly at the next 03:00 so a day-level step can start there.
            const dt = dateTimeOf(s.tick);
            const next3 = tickAt(dt.hourF < 3 ? dt.day : dt.day + 1, 3);
            if (next3 > s.tick) chunk = Math.min(chunk, next3 - s.tick);
          }
          for (let i = 0; i < chunk && s.skip; i++) {
            this.tick();
            ran++;
            if (this.pendingDecision()) break;
          }
        }
      }
    } else if (s.speed > 0) {
      this.acc += Math.min(realSeconds, 0.25) * TICKS_PER_REAL_SECOND * s.speed;
      const n = Math.floor(this.acc);
      this.acc -= n;
      for (let i = 0; i < n; i++) {
        this.tick();
        ran++;
        if (s.speed > 1 && this.pendingDecision()) {
          s.speed = 1;
          this.acc = 0;
          break;
        }
      }
    }
    const dt = now() - t0;
    if (ran > 0) this.perf.tickMs = this.perf.tickMs * 0.9 + (dt / ran) * 0.1;
    this.perf.ticksLastFrame = ran;
    this.state.rng = this.rng.state;
  }

  /** Runs exactly n fine ticks (tests, tooling). */
  advance(n: number): void {
    for (let i = 0; i < n; i++) this.tick();
    this.state.rng = this.rng.state;
  }

  atCoarseBoundary(): boolean {
    const dt = dateTimeOf(this.state.tick);
    if (dt.hourF < 3 || dt.hourF >= 5) return false;
    // Everyone must be asleep or away and nobody mid-plan, so a day-level
    // step does not cut an action in half.
    for (const p of Object.values(this.state.people)) {
      if (p.away) continue;
      if (p.activity?.kind !== "sleep") return false;
    }
    return true;
  }

  pendingDecision(): Decision | null {
    const s = this.state;
    for (const d of s.decisions) if (d.expires > s.tick) return d;
    return null;
  }

  startSkip(until: number, label: string, coarse = false): string | null {
    const s = this.state;
    if (until <= s.tick) return "That time has already passed.";
    if (this.pendingDecision()) return "Answer the waiting decision first.";
    s.skip = { until, label, coarse, startedAt: s.tick };
    return null;
  }

  endSkip(reason: string): void {
    if (!this.state.skip) return;
    this.state.skip = null;
    this.emit({ kind: "skip_end", text: reason });
  }

  /** Target for Age Up: the player's next birthday at 7:00. */
  nextBirthdayTick(): number {
    const p = this.player;
    const day = nextBirthdayDay(p.birth, dateTimeOf(this.state.tick).day);
    return tickAt(day, 7);
  }

  playerAge(): number {
    return ageOn(this.player.birth, dateTimeOf(this.state.tick).day);
  }

  /** One fixed simulation step: one game second, 1/30 s of motion. */
  tick(): void {
    const s = this.state;
    s.tick++;
    s.fidelity.fine++;
    const t = s.tick;
    for (const p of Object.values(s.people)) {
      if (p.away) {
        if (t >= p.awayUntil && p.awayUntil > 0) this.returnFromAway(p);
        else if (t % TICKS_PER_HOUR === 0) awayHour(p);
        continue;
      }
      this.movePerson(p);
      staminaTick(p, skillLevel(p.skills.fitness));
      if (p.activity) tickActivity(this, p);
      if (t % 30 === 0) {
        decayNeeds(p, 30, t);
        if (p.moving && p.running) riskRunning(this, p);
      }
      if (t % TICKS_PER_MINUTE === 0) bodyMinute(this, p);
      if (!p.isPlayer && t >= p.thinkAt) this.npcStep(p);
      else if (p.isPlayer && p.plan && !p.activity) this.runPlan(p);
      else if (p.isPlayer && s.skip && !p.plan && !p.activity && t >= p.thinkAt) {
        // While the player skips time their character follows the same
        // routine logic as everyone else (work, meals, sleep).
        think(this, p);
        if (!p.plan && !p.activity) p.thinkAt = t + 120;
      }
      if (p.say && p.say.until < t) p.say = null;
    }
    if (t % TICKS_PER_MINUTE === 0) {
      if (t % (TICKS_PER_MINUTE * 10) === 0) {
        for (const c of Object.values(s.containers)) ageContainer(c, TICKS_PER_MINUTE * 10);
      }
      this.minuteChecks();
    }
    if (t % TICKS_PER_HOUR === 0) {
      runEconomyHour(this);
      healthHour(this);
    }
  }

  /** Weather right now (a pure function of seed and clock). */
  weather(): Weather {
    return weatherAt(this.state.seed, this.state.tick);
  }

  // ── Money owed to organisations outside the street ──────────────────

  /** Ledger account of a named organisation outside the neighbourhood (hospital, landlord, wholesaler…). */
  counterparty(key: string, name: string): string {
    const id = `cp.${key}`;
    this.ledger.open(id, id, name, "business", this.state.currency);
    return id;
  }

  /**
   * Charges a person. Pays from their account, then the household account;
   * whatever cannot be paid becomes a debt collected monthly. Returns the amount paid now.
   */
  charge(p: Person, amount: number, key: string, name: string, memo: string): number {
    const s = this.state;
    const to = this.counterparty(key, name);
    let left = amount;
    for (const acct of [p.accountId, s.households[p.householdId]?.accountId]) {
      if (!acct || left <= 0) continue;
      const pay = Math.min(left, Math.max(0, this.ledger.balance(acct)));
      if (pay > 0 && this.ledger.transfer(acct, to, pay, "medical", memo, s.tick).ok) left -= pay;
    }
    if (left > 0) s.debts.push({ id: this.newId("debt"), debtor: p.id, creditor: to, creditorName: name, amount: left, memo, since: s.tick });
    return amount - left;
  }

  private minuteChecks(): void {
    const s = this.state;
    runDailyJobs(this);
    maybeOfferOvertime(this);
    // Expired decisions resolve with their default (first) option.
    for (const d of s.decisions) if (d.expires <= s.tick) this.log(`No answer given: “${d.title}”.`, "info");
    s.decisions = s.decisions.filter((d) => d.expires > s.tick);
    const p = this.player;
    const n = p.needs;
    // Exhaustion overrides choice: a person at zero energy falls asleep.
    if (!p.away && n.energy <= 0.5 && p.activity?.kind !== "sleep") {
      stopActivity(this, p, "You collapsed from exhaustion.");
      p.plan = null;
      p.path = null;
      p.activity = { kind: "sleep", label: "Passed out", start: s.tick, wakeAt: s.tick + 6 * TICKS_PER_HOUR };
      this.emit({ kind: "toast", text: "You passed out from exhaustion.", tone: "bad" });
      this.log("Passed out from exhaustion.", "warn");
    }
    if (!p.away && n.bladder >= 100) {
      n.bladder = 0;
      n.hygiene = Math.max(0, n.hygiene - 60);
      this.emit({ kind: "toast", text: "You couldn't hold it. That was embarrassing.", tone: "bad" });
      this.log("Had an accident — couldn't reach a toilet in time.", "warn");
    }
    if (s.skip && !s.skip.coarse && p.activity?.kind !== "sleep") {
      // Hunger stops a skip only when it has become real deprivation, not a late lunch.
      const starving = n.kcal < 260 && p.body.stomachKcal < 40 && s.tick - p.body.lastMeal > 20 * TICKS_PER_HOUR;
      const warn = starving || n.water < -100 || n.bladder > 97;
      if (warn) this.endSkip("You need to look after yourself.");
    }
  }

  // ── Movement ────────────────────────────────────────────────────────

  keyFor(p: Person): string {
    return p.householdId;
  }

  movePerson(p: Person): void {
    if (p.isPlayer && (this.input.x !== 0 || this.input.y !== 0)) {
      // Direct control cancels automatic movement and interruptible activities.
      if (p.plan || p.path) {
        p.plan = null;
        p.path = null;
      }
      if (p.activity) stopActivity(this, p, null);
      let { x, y } = this.input;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      const mods = bodyMods(p, this.state.tick);
      const run = this.input.run && mods.canRun;
      const sp = (run ? RUN_SPEED : WALK_SPEED) * mods.move * Math.min(1, len < 0.15 ? 0 : len) * MOTION_DT;
      if (sp > 0) {
        this.solids.move(p.pos, x * sp / Math.max(len, 1e-6) * Math.min(1, len), y * sp / Math.max(len, 1e-6) * Math.min(1, len), AGENT_RADIUS, this.keyFor(p));
        p.facing = Math.atan2(y, x);
        p.moving = true;
        p.running = run;
        if (this.state.tick % 15 === 0) {
          const door = this.solids.lockedDoorNear(p.pos.x, p.pos.y, AGENT_RADIUS, this.keyFor(p));
          if (door && this.state.tick % 90 === 0) this.emit({ kind: "toast", text: "The door is locked.", tone: "info" });
        }
      } else p.moving = false;
      return;
    }
    if (!p.path || p.path.length === 0) {
      p.moving = false;
      return;
    }
    const target = p.path[0]!;
    const dx = target.x - p.pos.x;
    const dy = target.y - p.pos.y;
    const d = Math.hypot(dx, dy);
    const pm = bodyMods(p, this.state.tick);
    if (p.running && !pm.canRun) p.running = false;
    const sp = (p.running ? RUN_SPEED : WALK_SPEED) * pm.move * MOTION_DT;
    if (d <= sp) {
      p.pos.x = target.x;
      p.pos.y = target.y;
      p.path.shift();
      if (p.path.length === 0) {
        p.path = null;
        p.moving = false;
      }
      return;
    }
    const before = { x: p.pos.x, y: p.pos.y };
    this.solids.move(p.pos, (dx / d) * sp, (dy / d) * sp, AGENT_RADIUS * 0.9, this.keyFor(p));
    p.facing = Math.atan2(dy, dx);
    p.moving = true;
    // Stuck against something the grid did not know about: re-plan.
    if (Math.hypot(p.pos.x - before.x, p.pos.y - before.y) < sp * 0.15) {
      p.counters.stuck = (p.counters.stuck ?? 0) + 1;
      if (p.counters.stuck > 45) {
        p.counters.stuck = 0;
        const goal = p.path[p.path.length - 1]!;
        if (Math.hypot(goal.x - p.pos.x, goal.y - p.pos.y) < 0.6) {
          // Close enough: something small is in the way of the exact point.
          p.path = null;
          p.moving = false;
          return;
        }
        p.path = this.nav.findPath(p.pos.x, p.pos.y, goal.x, goal.y, this.keyFor(p));
        if (!p.path) this.failPlan(p, "couldn't find a way through");
      }
    } else p.counters.stuck = 0;
  }

  /** Starts walking to a point. Returns false if unreachable. */
  walkTo(p: Person, x: number, y: number, run = false): boolean {
    const path = this.nav.findPath(p.pos.x, p.pos.y, x, y, this.keyFor(p));
    if (!path) return false;
    p.path = path;
    p.running = run;
    return true;
  }

  // ── Plans (multi-step intentions) ───────────────────────────────────

  setPlan(p: Person, plan: Plan): void {
    if (p.activity) stopActivity(this, p, null);
    p.plan = plan;
    p.path = null;
    this.runPlan(p);
  }

  /** Recent NPC plan failures, for diagnostics and tests. Transient. */
  debug: string[] = [];

  failPlan(p: Person, why: string): void {
    const label = p.plan?.label ?? "move";
    this.debug.push(`${this.state.tick} ${p.first}: ${label} — ${why}`);
    if (this.debug.length > 200) this.debug.shift();
    p.plan = null;
    p.path = null;
    p.moving = false;
    if (p.isPlayer) this.emit({ kind: "toast", text: `Couldn't ${label.toLowerCase()}: ${why}.`, tone: "bad" });
    p.thinkAt = this.state.tick + 90;
  }

  runPlan(p: Person): void {
    const plan = p.plan;
    if (!plan) return;
    for (let guard = 0; guard < 6; guard++) {
      const step = plan.steps[plan.at];
      if (!step) {
        p.plan = null;
        return;
      }
      if (step.kind === "go") {
        if (Math.hypot(p.pos.x - step.x, p.pos.y - step.y) < 0.35) {
          plan.at++;
          p.path = null;
          if (step.furn) this.face(p, step.furn);
          continue;
        }
        if (!p.path) {
          if (step.walked) {
            // The walk for this step finished as close as the way allows
            // (the point itself may be inside furniture): arrived.
            plan.at++;
            if (step.furn) this.face(p, step.furn);
            continue;
          }
          if (!this.walkTo(p, step.x, step.y, step.run)) {
            this.failPlan(p, "there is no way to get there");
            return;
          }
          step.walked = true;
        }
        // Arrival is detected when the path empties.
        if (p.path && p.path.length > 0) return;
        // Path ended near but not exactly at the point (nearest free cell).
        plan.at++;
        p.path = null;
        if (step.furn) this.face(p, step.furn);
        continue;
      }
      if (p.activity) return;
      const r = this.submit(step.intent);
      if (!r.ok) {
        this.failPlan(p, r.text.replace(/\.$/, ""));
        return;
      }
      plan.at++;
      if (p.activity) return;
    }
  }

  face(p: Person, furnId: string): void {
    const f = this.map.furnitureById[furnId];
    if (!f) return;
    p.facing = Math.atan2(f.rect.y + f.rect.h / 2 - p.pos.y, f.rect.x + f.rect.w / 2 - p.pos.x);
  }

  /** Where a person stands to use a piece of furniture. */
  standPoint(p: Person, f: Furniture): Point {
    if (f.kind === "register" && f.staff && p.positionIds.some((id) => this.state.positions[id]?.stationId === f.id)) return f.staff;
    return f.use;
  }

  // ── NPC autonomy ────────────────────────────────────────────────────

  npcStep(p: Person): void {
    if (p.plan) {
      if (!p.activity) this.runPlan(p);
      if (p.plan || p.activity) return;
    }
    if (p.activity) {
      // Open-ended activities are revisited periodically.
      if (p.activity.end === undefined && p.activity.kind !== "sleep" && p.activity.kind !== "work") {
        if (this.state.tick - p.activity.start > 45 * TICKS_PER_MINUTE) finishActivity(this, p);
      }
      if (p.activity) {
        p.thinkAt = this.state.tick + 30;
        return;
      }
    }
    think(this, p);
    if (!p.plan && !p.activity) p.thinkAt = this.state.tick + 120;
  }

  returnFromAway(p: Person): void {
    p.away = null;
    p.awayUntil = 0;
    const bus = this.map.spots["bus"]!;
    p.pos = { x: bus.x + this.rng.range(-0.8, 0.8), y: bus.y };
    p.thinkAt = this.state.tick;
    p.plan = null;
    p.path = null;
    p.activity = null;
  }

  /** Who the player could interact with or use right now, nearest first. */
  nearby(radius = 1.7): Array<{ kind: "furn"; f: Furniture; d: number } | { kind: "person"; p: Person; d: number }> {
    const pl = this.player;
    const out: Array<{ kind: "furn"; f: Furniture; d: number } | { kind: "person"; p: Person; d: number }> = [];
    const here = buildingAt(this.map, pl.pos.x, pl.pos.y)?.id ?? null;
    for (const f of this.map.furniture) {
      if (f.kind === "rug" || f.kind === "plant" || f.kind === "crates" && f.buildingId === "market") continue;
      if ((f.buildingId ?? null) !== here) continue;
      const nx = Math.max(f.rect.x, Math.min(pl.pos.x, f.rect.x + f.rect.w));
      const ny = Math.max(f.rect.y, Math.min(pl.pos.y, f.rect.y + f.rect.h));
      const d = Math.hypot(pl.pos.x - nx, pl.pos.y - ny);
      if (d <= radius) out.push({ kind: "furn", f, d });
    }
    for (const p of Object.values(this.state.people)) {
      if (p.isPlayer || p.away) continue;
      const d = Math.hypot(p.pos.x - pl.pos.x, p.pos.y - pl.pos.y);
      if (d <= radius + 0.6) out.push({ kind: "person", p, d: d - 0.6 });
    }
    out.sort((a, b) => a.d - b.d);
    return out;
  }

  describe(p: Person): string {
    if (p.away) return `Away — ${p.away}`;
    if (p.activity) return p.activity.label;
    if (p.plan) return p.plan.label;
    return "Idle";
  }

  nameOf(id: string): string {
    const p = this.state.people[id];
    if (p) return fullName(p);
    return this.state.businesses[id]?.name ?? id;
  }
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export { TICKS_PER_DAY };
