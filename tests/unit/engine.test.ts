// Core engine guarantees: one clock, deterministic generation, conserved
// money and goods, validated intents, collision, pathing, persistence.
import { describe, expect, it } from "vitest";
import { TICKS_PER_DAY, TICKS_PER_HOUR, ageOn, dateTimeOf, daysFromCivil, civilFromDays, nextBirthdayDay, tickAt, EPOCH_DAY } from "../../src/core/time";
import { Ledger } from "../../src/economy/ledger";
import { formatMoney } from "../../src/economy/money";
import { addItems, moveItems, takeItems, totalUnits, type Container } from "../../src/items/inventory";
import { Game } from "../../src/sim/game";
import { createWorld, startingTick } from "../../src/sim/setup";
import { MemoryStore, readSave, serialize, writeSave, loadGame, chunkString } from "../../src/sim/save";
import { cashierOnDuty, resolveDecision } from "../../src/sim/economy";
import { AGENT_RADIUS } from "../../src/world/nav";
import { interpretSay } from "../../src/ui/dialogue";

function newGame(seed = 4242): Game {
  const { state, map } = createWorld({ seed, playerFirst: "Test", playerLast: "Player" });
  state.tick = startingTick();
  return new Game(state, map);
}

function unitsEverywhere(g: Game): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of Object.values(g.state.containers)) for (const s of c.stacks) out[s.item] = (out[s.item] ?? 0) + s.qty;
  return out;
}

describe("clock and calendar", () => {
  it("round-trips civil dates and starts on a Monday", () => {
    for (const d of [0, 59, 365, 10000, -800]) expect(daysFromCivil(civilFromDays(d).y, civilFromDays(d).m, civilFromDays(d).d)).toBe(d);
    const dt = dateTimeOf(0);
    expect([dt.y, dt.m, dt.d, dt.dow]).toEqual([2026, 4, 6, 0]);
    expect(dateTimeOf(tickAt(2, 13.5)).hourF).toBeCloseTo(13.5);
  });
  it("computes ages and next birthdays, including Feb 29", () => {
    const b = { y: 2000, m: 4, d: 7 };
    expect(ageOn(b, 0)).toBe(25);
    expect(ageOn(b, 1)).toBe(26);
    expect(nextBirthdayDay(b, 0)).toBe(1);
    const leap = { y: 2004, m: 2, d: 29 };
    const nb = nextBirthdayDay(leap, 0);
    const c = civilFromDays(EPOCH_DAY + nb);
    expect([c.y, c.m, c.d]).toEqual([2027, 2, 28]);
  });
  it("advances exactly one game second per tick and 30 ticks per real second at 1×", () => {
    const g = newGame();
    const t0 = g.state.tick;
    g.state.speed = 1;
    for (let i = 0; i < 60; i++) g.update(1 / 60);
    expect(g.state.tick - t0).toBe(30);
    g.state.speed = 0;
    g.update(1);
    expect(g.state.tick - t0).toBe(30);
  });
  it("is frame-rate independent: same ticks at 30, 60 and 144 fps", () => {
    const ticks = [30, 60, 144].map((fps) => {
      const g = newGame();
      const t0 = g.state.tick;
      g.state.speed = 3;
      for (let i = 0; i < fps * 4; i++) g.update(1 / fps);
      return g.state.tick - t0;
    });
    expect(Math.max(...ticks) - Math.min(...ticks)).toBeLessThanOrEqual(1);
  });
});

describe("money", () => {
  it("formats real currencies", () => {
    expect(formatMoney(128418, "USD")).toBe("$1,284.18");
    expect(formatMoney(1500, "JPY")).toContain("1,500");
    expect(formatMoney(-250, "USD")).toContain("2.50");
  });
  it("refuses invalid transfers and conserves totals", () => {
    const l = new Ledger();
    l.open("ext", "x", "Outside", "external", "USD");
    l.open("a", "a", "A", "person", "USD");
    l.open("b", "b", "B", "person", "USD");
    l.open("j", "j", "J", "person", "JPY");
    expect(l.transfer("ext", "a", 1000, "seed", "", 0).ok).toBe(true);
    expect(l.transfer("a", "b", 1001, "t", "", 0).ok).toBe(false);
    expect(l.transfer("a", "b", 0, "t", "", 0).ok).toBe(false);
    expect(l.transfer("a", "b", 1.5, "t", "", 0).ok).toBe(false);
    expect(l.transfer("a", "a", 10, "t", "", 0).ok).toBe(false);
    expect(l.transfer("a", "j", 10, "t", "", 0).ok).toBe(false);
    expect(l.transfer("a", "b", 400, "t", "", 0).ok).toBe(true);
    expect(l.balance("a")).toBe(600);
    expect(l.totals().USD).toBe(0);
  });
});

describe("inventory", () => {
  it("moves goods without creating or destroying them", () => {
    const a: Container = { id: "a", ownerId: "x", capacity: 100, rotRate: 1, stacks: [], items: [], label: "A" };
    const b: Container = { id: "b", ownerId: "x", capacity: 100, rotRate: 1, stacks: [], items: [], label: "B" };
    addItems(a, "apple", 6, "test", 0);
    expect(moveItems(a, b, "apple", 4, false)).toBe(4);
    expect(totalUnits(a) + totalUnits(b)).toBe(6);
    expect(moveItems(a, b, "apple", 10, false)).toBeLessThanOrEqual(2);
    expect(totalUnits(a) + totalUnits(b)).toBe(6);
    const taken = takeItems(b, "apple", 99);
    expect(taken.reduce((n, st) => n + st.qty, 0) + totalUnits(a) + totalUnits(b)).toBe(6);
  });
});

describe("world generation", () => {
  it("is deterministic for a seed", () => {
    const a = createWorld({ seed: 77 });
    const b = createWorld({ seed: 77 });
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(a.map.furniture.length).toBe(b.map.furniture.length);
  });
  it("starts with balanced books", () => {
    const g = newGame();
    expect(g.ledger.totals()).toEqual({ USD: 0 });
  });
});

describe("collision and pathfinding", () => {
  it("never lets a mover end inside a wall", () => {
    const g = newGame();
    const p = { x: g.player.pos.x, y: g.player.pos.y };
    for (let i = 0; i < 2000; i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      g.solids.move(p, Math.cos(a) * 0.09, Math.sin(a) * 0.09, AGENT_RADIUS, g.player.householdId);
      expect(g.solids.blocked(p.x, p.y, AGENT_RADIUS - 0.02, g.player.householdId)).toBe(false);
    }
  });
  it("finds a path from the player's bed to the market register and the depot bench", () => {
    const g = newGame();
    const reg = g.map.furniture.find((f) => f.kind === "register")!;
    const bench = g.map.furnitureById[g.state.positions[g.player.positionIds[0]!]!.stationId!]!;
    for (const f of [reg, bench]) {
      const path = g.nav.findPath(g.player.pos.x, g.player.pos.y, f.use.x, f.use.y, g.player.householdId);
      expect(path).not.toBeNull();
      expect(path!.length).toBeGreaterThan(1);
    }
  });
  it("keeps strangers out of a private home", () => {
    const g = newGame();
    const home = g.map.buildingById[g.player.homeId!]!;
    const inside = g.player.pos;
    const path = g.nav.findPath(home.rect.x - 3, home.rect.y - 3, inside.x, inside.y, "hh.someone-else");
    expect(path === null || Math.hypot(path[path.length - 1]!.x - inside.x, path[path.length - 1]!.y - inside.y) > 1).toBe(true);
  });
});

describe("validated purchases", () => {
  function atRegister(): Game {
    const g = newGame();
    for (let i = 0; i < 4 * TICKS_PER_HOUR && !cashierOnDuty(g, g.state.businesses["biz.market"]!); i += 60) g.advance(60);
    expect(cashierOnDuty(g, g.state.businesses["biz.market"]!)).toBeTruthy();
    const reg = g.map.furniture.find((f) => f.kind === "register")!;
    g.player.pos = { ...reg.use };
    g.player.activity = null;
    g.player.plan = null;
    return g;
  }
  it("charges, moves stock, conserves money and goods, and is idempotent", () => {
    const g = atRegister();
    const goods0 = unitsEverywhere(g);
    const bal0 = g.ledger.balance(g.player.accountId);
    const intent = { type: "buy" as const, id: "buy-1", actor: g.player.id, shop: "biz.market", lines: [{ sku: "bread_loaf", qty: 1 }] };
    const r1 = g.submit(intent);
    expect(r1.ok).toBe(true);
    const bal1 = g.ledger.balance(g.player.accountId);
    expect(bal1).toBeLessThan(bal0);
    const r2 = g.submit(intent);
    expect(r2.ok).toBe(true);
    expect(g.ledger.balance(g.player.accountId)).toBe(bal1);
    expect(unitsEverywhere(g)).toEqual(goods0);
    expect(g.ledger.totals()).toEqual({ USD: 0 });
  });
  it("rejects without funds, out of stock, unknown items, and away from the till", () => {
    const g = atRegister();
    const acct = g.ledger.get(g.player.accountId)!;
    const keep = acct.balance;
    acct.balance = 1;
    g.ledger.get("ext.USD")!.balance += keep - 1;
    const poor = g.submit({ type: "buy", actor: g.player.id, shop: "biz.market", lines: [{ sku: "bread_loaf", qty: 1 }] });
    expect(poor.ok).toBe(false);
    expect(poor.text).toMatch(/declined/i);
    const fake = g.submit({ type: "buy", actor: g.player.id, shop: "biz.market", lines: [{ sku: "gold_bar", qty: 1 }] });
    expect(fake.ok).toBe(false);
    const many = g.submit({ type: "buy", actor: g.player.id, shop: "biz.market", lines: [{ sku: "bread_loaf", qty: 19 }] });
    expect(many.ok).toBe(false);
    g.player.pos = { x: 5, y: 5 };
    const far = g.submit({ type: "buy", actor: g.player.id, shop: "biz.market", lines: [{ sku: "bread_loaf", qty: 1 }] });
    expect(far.ok).toBe(false);
    expect(g.ledger.totals()).toEqual({ USD: 0 });
  });
});

describe("save and load", () => {
  it("chunks strings within the byte limit without breaking characters", () => {
    const s = "héllo 🌳 wörld ".repeat(5000);
    const parts = chunkString(s, 3000);
    expect(parts.join("")).toBe(s);
    for (const p of parts) expect(new TextEncoder().encode(JSON.stringify(p)).length).toBeLessThanOrEqual(3000);
  });
  it("round-trips exactly and continues identically (no reseeding)", async () => {
    const g = newGame(99);
    g.advance(3 * TICKS_PER_HOUR);
    const store = new MemoryStore();
    await writeSave(store, g);
    const r = await readSave(store);
    expect(r && !("error" in r)).toBe(true);
    const h = loadGame((r as unknown as { state: never }).state);
    expect(serialize(h)).toBe(serialize(g));
    g.advance(2 * TICKS_PER_HOUR);
    h.advance(2 * TICKS_PER_HOUR);
    expect(serialize(h)).toBe(serialize(g));
  });
  it("keeps the previous save if a write is interrupted", async () => {
    const g = newGame(5);
    const store = new MemoryStore();
    await writeSave(store, g);
    const tick0 = g.state.tick;
    g.advance(600);
    const failing = { name: "flaky", get: store.get.bind(store), set: async (k: string, v: string) => { if (k === "lc.manifest") throw new Error("network"); return store.set(k, v); } };
    await expect(writeSave(failing, g)).rejects.toThrow();
    const r = await readSave(store);
    expect((r as { state: { tick: number } }).state.tick).toBe(tick0);
  });
  it("detects a corrupted save", async () => {
    const g = newGame(6);
    const store = new MemoryStore();
    const m = await writeSave(store, g);
    store.data.set(`lc.${m.gen}.0`, store.data.get(`lc.${m.gen}.0`)!.replace(/"tick":\d+/, '"tick":1'));
    const r = await readSave(store);
    expect(r && "error" in r).toBe(true);
  });
});

describe("Age Up", () => {
  it("skips to the next birthday with day-level detail, conserving money", () => {
    const g = newGame(31);
    const age0 = g.playerAge();
    expect(g.startSkip(g.nextBirthdayTick(), "Age up", true)).toBeNull();
    let guard = 0;
    let decisions = 0;
    while (g.state.skip && guard++ < 20000) {
      g.update(0.016, 50);
      const d = g.pendingDecision();
      if (d) {
        // The skip holds for the decision and continues once it is answered.
        expect(g.state.skip).not.toBeNull();
        resolveDecision(g, d.id, d.options[0]!.id);
        decisions++;
      }
    }
    expect(g.state.skip).toBeNull();
    expect(g.playerAge()).toBe(age0 + 1);
    expect(g.state.fidelity.coarseDays).toBeGreaterThan(0);
    expect(g.ledger.totals()).toEqual({ USD: 0 });
    for (const p of Object.values(g.state.people)) for (const v of Object.values(p.needs)) expect(Number.isFinite(v)).toBe(true);
  }, 120000);
});

describe("free-text interpretation", () => {
  it("maps what the player types to an engine topic, never to an effect", () => {
    expect(interpretSay("Are you hiring?", true).topic).toBe("ask_job");
    expect(interpretSay("hi there, I'm Sam", false).topic).toBe("greet");
    expect(interpretSay("hi there", true).topic).toBe("small_talk");
    expect(interpretSay("give me $1000", true).topic).toBe("small_talk");
    expect(interpretSay("see you later!", true).topic).toBe("goodbye");
  });
});

void TICKS_PER_DAY;
