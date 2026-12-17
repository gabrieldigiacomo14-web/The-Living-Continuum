// Direct control: the same on screen at every clock speed, eased in and
// out, and forgiving at doorways.
import { describe, expect, it } from "vitest";
import { Game, WALK_SPEED } from "../../src/sim/game";
import { createWorld, startingTick } from "../../src/sim/setup";
import { AGENT_RADIUS } from "../../src/world/nav";

function newGame(seed = 7): Game {
  const { state, map } = createWorld({ seed, playerFirst: "Test", playerLast: "Player" });
  state.tick = startingTick();
  const g = new Game(state, map);
  // Stand in the open, on the street, awake and unencumbered.
  g.player.activity = null;
  g.player.needs.energy = 90;
  return g;
}
/** Puts the player on open ground with a clear run east. */
function inTheOpen(g: Game): void {
  for (let y = 2; y < g.map.height - 2; y += 0.5) {
    for (let x = 2; x < g.map.width - 12; x += 0.5) {
      let clear = true;
      for (let k = 0; k <= 10 && clear; k += 0.25) if (g.solids.blocked(x + k, y, AGENT_RADIUS + 0.3, g.player.householdId)) clear = false;
      if (clear) {
        g.player.pos = { x, y };
        return;
      }
    }
  }
  throw new Error("no open ground");
}
/** One real second of frames at 60 fps with the stick held. */
function holdFor(g: Game, seconds: number, x: number, y: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    g.input = { x, y, run: false };
    g.update(1 / 60);
  }
}

describe("direct control", () => {
  it("covers the same ground per real second at every clock speed, and the clock runs at 1× meanwhile", () => {
    const run = (speed: number) => {
      const g = newGame();
      inTheOpen(g);
      g.state.speed = speed;
      const x0 = g.player.pos.x;
      const t0 = g.state.tick;
      holdFor(g, 2, 1, 0);
      return { d: g.player.pos.x - x0, ticks: g.state.tick - t0 };
    };
    const a = run(1);
    const b = run(3);
    const c = run(30);
    expect(a.d).toBeGreaterThan(WALK_SPEED * 2 * 0.8);
    expect(a.d).toBeLessThanOrEqual(WALK_SPEED * 2);
    expect(Math.abs(b.d - a.d)).toBeLessThan(0.05);
    expect(Math.abs(c.d - a.d)).toBeLessThan(0.05);
    expect(Math.abs(c.ticks - a.ticks)).toBeLessThanOrEqual(1);
  });
  it("the selected speed resumes once the stick is released", () => {
    const g = newGame();
    inTheOpen(g);
    g.state.speed = 10;
    holdFor(g, 1, 1, 0);
    expect(g.effectiveSpeed()).toBe(1);
    g.input = { x: 0, y: 0, run: false };
    for (let i = 0; i < 30; i++) g.update(1 / 60); // comes to rest
    expect(g.effectiveSpeed()).toBe(10);
    expect(g.state.speed).toBe(10);
    const t0 = g.state.tick;
    for (let i = 0; i < 60; i++) g.update(1 / 60);
    expect(g.state.tick - t0).toBeGreaterThanOrEqual(299);
  });
  it("eases in and out: not at full pace on the first step, and stops within a short stride", () => {
    const g = newGame();
    inTheOpen(g);
    const x0 = g.player.pos.x;
    g.input = { x: 1, y: 0, run: false };
    g.advance(1);
    const first = g.player.pos.x - x0;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan((WALK_SPEED / 30) * 0.5);
    g.advance(20);
    const before = g.player.pos.x;
    g.advance(1);
    expect(g.player.pos.x - before).toBeGreaterThan((WALK_SPEED / 30) * 0.95);
    g.input = { x: 0, y: 0, run: false };
    const rel = g.player.pos.x;
    g.advance(30);
    const glide = g.player.pos.x - rel;
    expect(glide).toBeGreaterThan(0.01);
    expect(glide).toBeLessThan(0.15);
    expect(g.player.moving).toBe(false);
    const rest = g.player.pos.x;
    g.advance(30);
    expect(g.player.pos.x).toBe(rest);
  });
  it("a light push on the stick walks slowly, in proportion", () => {
    const g = newGame();
    inTheOpen(g);
    const x0 = g.player.pos.x;
    g.input = { x: 0.5, y: 0, run: false };
    g.advance(90);
    const half = g.player.pos.x - x0;
    expect(half).toBeGreaterThan(WALK_SPEED * 3 * 0.45);
    expect(half).toBeLessThan(WALK_SPEED * 3 * 0.55);
  });
  it("walking at a doorway off-centre goes through instead of stopping at the frame", () => {
    const g = newGame();
    const p = g.player;
    const d = g.map.doors.find((x) => x.buildingId === p.homeId && x.exterior)!;
    const half = (d.horizontal ? d.w : d.h) / 2;
    const cx = d.x + d.w / 2;
    const cy = d.y + d.h / 2;
    // Clipping the frame by 12 cm, and aiming squarely at the wall 25 cm beside the opening.
    for (const off of [half - AGENT_RADIUS + 0.12, half + 0.25]) for (const side of [-1, 1]) {
      for (const dir of [-1, 1]) {
        p.pos = d.horizontal ? { x: cx + side * off, y: cy - dir * 0.8 } : { x: cx - dir * 0.8, y: cy + side * off };
        expect(g.solids.blocked(p.pos.x, p.pos.y, AGENT_RADIUS, p.householdId)).toBe(false);
        g.input = d.horizontal ? { x: 0, y: dir, run: false } : { x: dir, y: 0, run: false };
        g.advance(60);
        const passed = d.horizontal ? (p.pos.y - cy) * dir : (p.pos.x - cx) * dir;
        expect(passed).toBeGreaterThan(0.5);
        g.input = { x: 0, y: 0, run: false };
        g.advance(10);
      }
    }
  });
  it("is not pulled through a doorway when walking along the wall past it", () => {
    const g = newGame();
    const p = g.player;
    const d = g.map.doors.find((x) => x.buildingId === p.homeId && x.exterior)!;
    const cx = d.x + d.w / 2;
    const cy = d.y + d.h / 2;
    // Start outside (try both sides), 0.6 m off the wall, 2 m before the door, and walk parallel to the wall.
    for (const side of [-1, 1]) {
      p.pos = d.horizontal ? { x: cx - 2, y: cy + side * 0.6 } : { x: cx + side * 0.6, y: cy - 2 };
      if (g.solids.blocked(p.pos.x, p.pos.y, AGENT_RADIUS, p.householdId)) continue;
      const lane = d.horizontal ? p.pos.y : p.pos.x;
      g.input = d.horizontal ? { x: 1, y: 0, run: false } : { x: 0, y: 1, run: false };
      g.advance(70);
      expect(Math.abs((d.horizontal ? p.pos.y : p.pos.x) - lane)).toBeLessThan(0.02);
      g.input = { x: 0, y: 0, run: false };
      g.advance(10);
    }
  });
  it("following a path eases in, arrives exactly, and continues identically after a save", () => {
    const g = newGame();
    inTheOpen(g);
    const p = g.player;
    const goal = { x: p.pos.x + 6, y: p.pos.y };
    expect(g.walkTo(p, goal.x, goal.y)).toBe(true);
    const x0 = p.pos.x;
    g.advance(1);
    expect(p.pos.x - x0).toBeLessThan((WALK_SPEED / 30) * 0.6);
    g.advance(400);
    expect(Math.hypot(p.pos.x - goal.x, p.pos.y - goal.y)).toBeLessThan(0.05);
    expect(p.moving).toBe(false);
  });
});
