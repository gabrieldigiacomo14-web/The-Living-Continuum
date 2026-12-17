// Skills, techniques, making, mending and appliances: work needs real
// materials and tools, can be left and resumed, can fail, and nothing of
// value appears without a source.
import { describe, expect, it } from "vitest";
import { TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE } from "../../src/core/time";
import { ITEMS } from "../../src/items/defs";
import { addItems, allInstances, countItem, isSpoiled, locate, type Container } from "../../src/items/inventory";
import { FIXTURES, craftMinutes, fixturesDaily, fixturesDue, repairChance, repairSpec } from "../../src/sim/craft";
import { Game } from "../../src/sim/game";
import { PROFS, effectiveLevel, fadeSkills, hasProf, learnTheory, practice, skillLevel, theoryLevel, xpForLevel } from "../../src/sim/people";
import { spawnItem } from "../../src/sim/possessions";
import { migrate, serialize } from "../../src/sim/save";
import { createWorld, startingTick } from "../../src/sim/setup";
import { RECIPES } from "../../src/items/defs";
import { SAVE_SCHEMA } from "../../src/sim/types";

function newGame(seed = 55): Game {
  const { state, map } = createWorld({ seed, playerFirst: "Test", playerLast: "Player" });
  state.tick = startingTick();
  return new Game(state, map);
}
const home = (g: Game, kind: string) => g.map.furniture.find((f) => f.buildingId === g.player.homeId && f.kind === kind)!;
function standAt(g: Game, furnId: string): void {
  g.player.pos = { ...g.map.furnitureById[furnId]!.use };
  g.player.activity = null;
  g.player.plan = null;
}
const bag = (g: Game): Container => g.state.containers[g.player.bagId]!;
const drawers = (g: Game): Container => g.state.containers[home(g, "counter").id]!;
function give(g: Game, ...defs: string[]): void {
  for (const d of defs) drawers(g).items.push(spawnItem(g.state, d, g.player.id, "test"));
}
/** Runs until the player's activity ends (keeps them fed and rested so needs do not interfere). */
function finish(g: Game, maxMinutes = 600): void {
  for (let i = 0; i < maxMinutes && g.player.activity; i++) {
    g.player.needs.energy = 90;
    g.player.needs.water = 2000;
    g.player.needs.bladder = 10;
    g.advance(TICKS_PER_MINUTE);
  }
}

describe("theory, practice and technique", () => {
  it("reading raises theory up to two levels above practice; theory helps a little and speeds practice", () => {
    const g = newGame();
    const p = g.player;
    expect(skillLevel(p.skills.repair)).toBe(0);
    for (let m = 0; m < 4000; m++) learnTheory(p, "repair", 1, g.state.tick, 5);
    expect(theoryLevel(p, "repair")).toBe(2);
    expect(effectiveLevel(p, "repair")).toBe(1);
    const q = newGame().player;
    practice(p, "repair", 100, g.state.tick);
    practice(q, "repair", 100, g.state.tick);
    expect(p.skills.repair).toBeGreaterThan(q.skills.repair * 1.3);
  });
  it("studying a book at home is a real activity with a limit", () => {
    const g = newGame();
    const shelf = home(g, "bookshelf");
    standAt(g, shelf.id);
    expect(g.submit({ type: "study", actor: g.player.id, furn: shelf.id, skill: "woodwork" }).ok).toBe(false);
    expect(g.submit({ type: "study", actor: g.player.id, furn: shelf.id, skill: "repair", until: g.state.tick + 3 * TICKS_PER_HOUR }).ok).toBe(true);
    finish(g);
    expect(g.player.theory.repair ?? 0).toBeGreaterThan(100);
    g.player.theory.repair = xpForLevel(2);
    const r = g.submit({ type: "study", actor: g.player.id, furn: shelf.id, skill: "repair" });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/practice|teach/);
  });
  it("a technique is learned by doing it and then makes the job quicker", () => {
    const g = newGame();
    const p = g.player;
    const table = home(g, "table");
    const before = craftMinutes(p, RECIPES.cutting_board!, table);
    p.profs.measuring_cutting = PROFS.measuring_cutting!.minutes;
    expect(hasProf(p, "measuring_cutting")).toBe(true);
    expect(craftMinutes(p, RECIPES.cutting_board!, table)).toBeLessThan(before);
  });
  it("skills left unused for months fade slowly, not below half", () => {
    const g = newGame();
    const p = g.player;
    p.skills.sewing = 3000;
    p.skillUsed.sewing = g.state.tick;
    fadeSkills(p, g.state.tick + 30 * TICKS_PER_DAY, 30);
    expect(p.skills.sewing).toBe(3000);
    fadeSkills(p, g.state.tick + 400 * TICKS_PER_DAY, 340);
    expect(p.skills.sewing).toBeLessThan(3000);
    expect(p.skills.sewing).toBeGreaterThanOrEqual(1500);
  });
});

describe("making things", () => {
  it("needs tools and materials; refusing costs nothing", () => {
    const g = newGame();
    const table = home(g, "table");
    standAt(g, table.id);
    addItems(bag(g), "plank", 1, "test");
    addItems(bag(g), "sandpaper", 1, "test");
    const r = g.submit({ type: "craft", actor: g.player.id, furn: table.id, recipe: "cutting_board" });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/saw/);
    expect(countItem(bag(g), "plank")).toBe(1);
    give(g, "hand_saw", "tape_measure");
    bag(g).stacks = [];
    const r2 = g.submit({ type: "craft", actor: g.player.id, furn: table.id, recipe: "cutting_board" });
    expect(r2.ok).toBe(false);
    expect(r2.text).toMatch(/Missing/);
    expect(g.state.jobs[table.id]).toBeUndefined();
  });
  it("work can be left and resumed; the result has a maker, a quality and a byproduct; inputs are used once", () => {
    const g = newGame();
    const p = g.player;
    const table = home(g, "table");
    give(g, "hand_saw", "tape_measure");
    addItems(bag(g), "plank", 2, "test");
    addItems(bag(g), "sandpaper", 2, "test");
    standAt(g, table.id);
    p.skills.woodwork = xpForLevel(3); // competent, so the outcome is not a coin toss
    const saw = drawers(g).items.find((i) => i.def === "hand_saw")!;
    expect(g.submit({ type: "craft", actor: p.id, furn: table.id, recipe: "cutting_board" }).ok).toBe(true);
    expect(countItem(bag(g), "plank")).toBe(1);
    const job = g.state.jobs[table.id]!;
    g.advance(15 * TICKS_PER_MINUTE);
    g.submit({ type: "stop", actor: p.id });
    expect(g.state.jobs[table.id]!.done).toBeGreaterThan(10 * TICKS_PER_MINUTE);
    expect(g.state.jobs[table.id]!.done).toBeLessThan(job.work);
    expect(allInstances(g.state.containers).some((i) => i.def === "cutting_board")).toBe(false);
    // Come back later: no new materials are taken.
    standAt(g, table.id);
    const r = g.submit({ type: "craft", actor: p.id, furn: table.id, recipe: "cutting_board" });
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/Back to/);
    expect(countItem(bag(g), "plank")).toBe(1);
    finish(g);
    const board = allInstances(g.state.containers).find((i) => i.def === "cutting_board")!;
    expect(board).toBeDefined();
    expect(board.origin).toBe(`made:${p.id}`);
    expect(board.quality).toBeGreaterThan(0.8);
    expect(countItem(bag(g), "wood_offcut")).toBe(1);
    expect(g.state.jobs[table.id]).toBeUndefined();
    expect(saw.uses).toBe(1);
    expect(p.skills.woodwork).toBeGreaterThan(xpForLevel(3));
    expect(p.profs.measuring_cutting).toBeGreaterThan(0);
  });
  it("an alternative input is accepted; a beginner sometimes fails and gets nothing for it", () => {
    const g = newGame(9);
    const p = g.player;
    const table = home(g, "table");
    give(g, "hand_saw", "tape_measure", "hammer");
    standAt(g, table.id);
    // Coasters from a board when there are no offcuts.
    addItems(bag(g), "plank", 1, "test");
    addItems(bag(g), "sandpaper", 1, "test");
    expect(g.submit({ type: "craft", actor: p.id, furn: table.id, recipe: "coasters" }).ok).toBe(true);
    expect(countItem(bag(g), "plank")).toBe(0);
    finish(g);
    // A birdhouse is above a beginner: over many tries, some fail, some succeed, and each uses its materials.
    let made = 0;
    for (let i = 0; i < 12; i++) {
      p.skills.woodwork = 0;
      p.theory = {};
      addItems(bag(g), "plank", 2, "test");
      addItems(bag(g), "nails", 14, "test");
      addItems(bag(g), "wood_glue", 1, "test");
      standAt(g, table.id);
      expect(g.submit({ type: "craft", actor: p.id, furn: table.id, recipe: "birdhouse" }).ok).toBe(true);
      finish(g);
      expect(countItem(bag(g), "plank")).toBe(0);
      const n = allInstances(g.state.containers).filter((x) => x.def === "birdhouse").length;
      made = n;
      // Clear what was made so the bag does not fill.
      for (const c of Object.values(g.state.containers)) c.items = c.items.filter((x) => x.def !== "birdhouse");
      if (n) made = 1;
      (g.state as { _made?: number })._made = ((g.state as { _made?: number })._made ?? 0) + n;
      bag(g).stacks = bag(g).stacks.filter((s) => s.item !== "wood_offcut");
    }
    const total = (g.state as { _made?: number })._made!;
    expect(total).toBeGreaterThan(3);
    expect(total).toBeLessThan(12);
    expect(p.counters.craftFails).toBeGreaterThan(0);
    void made;
  });
  it("clearing away barely started work gives the materials back; later it gives scrap", () => {
    const g = newGame();
    const p = g.player;
    const table = home(g, "table");
    give(g, "hand_saw", "tape_measure");
    addItems(bag(g), "plank", 2, "test");
    addItems(bag(g), "sandpaper", 2, "test");
    standAt(g, table.id);
    g.submit({ type: "craft", actor: p.id, furn: table.id, recipe: "cutting_board" });
    g.submit({ type: "stop", actor: p.id });
    expect(g.submit({ type: "abandon_job", actor: p.id, furn: table.id }).ok).toBe(true);
    expect(countItem(bag(g), "plank")).toBe(2);
    g.submit({ type: "craft", actor: p.id, furn: table.id, recipe: "cutting_board" });
    g.advance(25 * TICKS_PER_MINUTE);
    g.submit({ type: "stop", actor: p.id });
    standAt(g, table.id);
    expect(g.submit({ type: "abandon_job", actor: p.id, furn: table.id }).ok).toBe(true);
    expect(countItem(bag(g), "plank")).toBe(1);
    expect(countItem(bag(g), "wood_offcut")).toBe(2);
  });
});

describe("mending", () => {
  it("a knife is sharpened with a stone; without one it is refused", () => {
    const g = newGame();
    const p = g.player;
    const knife = drawers(g).items.find((i) => i.def === "kitchen_knife")!;
    knife.damage = 2200;
    standAt(g, drawers(g).id);
    expect(g.submit({ type: "repair_item", actor: p.id, item: knife.id, job: "sharpen" }).ok).toBe(false);
    give(g, "whetstone");
    expect(g.submit({ type: "repair_item", actor: p.id, item: knife.id, job: "sharpen" }).ok).toBe(true);
    finish(g);
    expect(knife.damage).toBeLessThan(1800);
    expect(g.submit({ type: "repair_item", actor: p.id, item: knife.id, job: "repair" }).text).toMatch(/sharpening/);
  });
  it("a torn bag is sewn up with thread; each attempt uses thread; skill decides how often it holds", () => {
    const g = newGame(3);
    const p = g.player;
    give(g, "sewing_kit", "backpack");
    const pack = drawers(g).items.find((i) => i.def === "backpack")!;
    pack.damage = 2600;
    const spec = repairSpec(pack, "repair");
    expect(typeof spec).toBe("object");
    if (typeof spec === "string") return;
    const novice = repairChance(p, spec);
    p.skills.sewing = xpForLevel(5);
    const expert = repairChance(p, spec);
    expect(expert).toBeGreaterThan(novice + 0.3);
    addItems(bag(g), "thread", 20, "test");
    standAt(g, drawers(g).id);
    let attempts = 0;
    while (pack.damage > 1700 && attempts < 8) {
      const t0 = countItem(bag(g), "thread");
      expect(g.submit({ type: "repair_item", actor: p.id, item: pack.id, job: "repair" }).ok).toBe(true);
      finish(g);
      expect(countItem(bag(g), "thread")).toBe(t0 - 2);
      attempts++;
    }
    expect(pack.damage).toBeLessThanOrEqual(1700);
    // Without thread it cannot be started.
    bag(g).stacks = [];
    pack.damage = 2600;
    expect(g.submit({ type: "repair_item", actor: p.id, item: pack.id, job: "repair" }).ok).toBe(false);
  });
  it("taking a hand-made thing apart gives back less than went into it", () => {
    const g = newGame();
    const p = g.player;
    give(g, "hand_saw", "hammer");
    const house = spawnItem(g.state, "birdhouse", p.id, "test", { damage: 1500 });
    bag(g).capacity = 40;
    bag(g).items.push(house);
    standAt(g, drawers(g).id);
    const r = g.submit({ type: "disassemble", actor: p.id, item: house.id });
    expect(r.ok).toBe(true);
    expect(locate(g.state.containers, house.id)).toBeNull();
    expect(countItem(bag(g), "wood_offcut")).toBe(Math.floor(4 * 0.64));
    expect(countItem(bag(g), "nails")).toBe(Math.floor(14 * 0.64));
    expect(countItem(bag(g), "wood_glue")).toBe(0);
  });
});

describe("appliances", () => {
  function breakIt(g: Game, kind: string): string {
    const f = home(g, kind);
    const fx = g.state.fixtures[f.id]!;
    fx.broken = g.state.tick;
    fx.fault = FIXTURES[f.kind]!.faults[0];
    return f.id;
  }
  it("every appliance in an occupied building has a seeded state", () => {
    const a = newGame(8);
    const b = newGame(8);
    expect(Object.keys(a.state.fixtures).length).toBeGreaterThan(15);
    expect(a.state.fixtures).toEqual(b.state.fixtures);
  });
  it("a broken fridge stops keeping food; a broken stove cannot cook; a broken shower cannot be used", () => {
    const g = newGame();
    const p = g.player;
    const fridgeId = breakIt(g, "fridge");
    const fridge = g.state.containers[fridgeId]!;
    fridge.stacks = [];
    addItems(fridge, "milk_cup", 2, "test");
    p.away = "test";
    p.awayUntil = g.state.tick + 10 * TICKS_PER_DAY;
    g.advance(2 * TICKS_PER_DAY);
    expect(isSpoiled(fridge.stacks[0]!)).toBe(true); // 30 h at room temperature; it would have lasted 5 days cold
    p.away = null;
    const stove = breakIt(g, "stove");
    standAt(g, stove);
    addItems(bag(g), "soup_can", 1, "test");
    const r = g.submit({ type: "cook", actor: p.id, furn: stove, recipe: "soup" });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/isn't working/);
    expect(countItem(bag(g), "soup_can")).toBe(1);
    const shower = breakIt(g, "shower");
    standAt(g, shower);
    expect(g.submit({ type: "use", actor: p.id, furn: shower, verb: "shower" }).ok).toBe(false);
  });
  it("a tenant's landlord sends someone at no cost; the appliance works again afterwards", () => {
    const g = newGame();
    const p = g.player;
    const stove = breakIt(g, "stove");
    const bal = g.ledger.balance(p.accountId);
    const r = g.submit({ type: "report_fixture", actor: p.id, furn: stove });
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/no cost/);
    expect(g.submit({ type: "report_fixture", actor: p.id, furn: stove }).ok).toBe(false);
    const due = g.state.fixtures[stove]!.due!;
    g.state.tick = due - 1;
    fixturesDue(g);
    expect(g.state.fixtures[stove]!.broken).toBeGreaterThan(0);
    g.state.tick = due;
    fixturesDue(g);
    expect(g.state.fixtures[stove]!.broken).toBe(0);
    expect(g.ledger.balance(p.accountId)).toBe(bal);
  });
  it("an owner pays a repair firm, into a named account, with money conserved", () => {
    const g = newGame();
    const elder = g.state.people["p.elder"]!;
    const f = g.map.furniture.find((x) => x.buildingId === elder.homeId && x.kind === "tv")!;
    const fx = g.state.fixtures[f.id]!;
    fx.broken = g.state.tick;
    fx.fault = "the power board has failed";
    fx.by = "service";
    fx.due = g.state.tick;
    const before = g.ledger.balance(elder.accountId);
    fixturesDue(g);
    expect(fx.broken).toBe(0);
    const paid = before - g.ledger.balance(elder.accountId);
    expect(paid).toBeGreaterThanOrEqual(13000);
    expect(g.ledger.balance("cp.repair")).toBe(paid);
    expect(g.ledger.totals()).toEqual({ USD: 0 });
  });
  it("fixing it yourself needs the tool and the part, takes work that can be resumed, and uses the part", () => {
    const g = newGame(4);
    const p = g.player;
    const shower = breakIt(g, "shower");
    standAt(g, shower);
    const r0 = g.submit({ type: "fix_fixture", actor: p.id, furn: shower });
    expect(r0.ok).toBe(false);
    expect(r0.text).toMatch(/wrench/);
    bag(g).items.push(spawnItem(g.state, "wrench", p.id, "test"));
    addItems(bag(g), "washer_kit", 6, "test");
    p.skills.repair = xpForLevel(4);
    expect(g.submit({ type: "fix_fixture", actor: p.id, furn: shower }).ok).toBe(true);
    g.advance(10 * TICKS_PER_MINUTE);
    g.submit({ type: "stop", actor: p.id });
    const done = g.state.fixtures[shower]!.work!;
    expect(done).toBeGreaterThan(5 * TICKS_PER_MINUTE);
    expect(countItem(bag(g), "washer_kit")).toBe(6);
    let tries = 0;
    while (g.state.fixtures[shower]!.broken && tries < 6) {
      standAt(g, shower);
      expect(g.submit({ type: "fix_fixture", actor: p.id, furn: shower }).ok).toBe(true);
      finish(g);
      tries++;
    }
    expect(g.state.fixtures[shower]!.broken).toBe(0);
    expect(countItem(bag(g), "washer_kit")).toBeLessThan(6);
    expect(p.counters.fixed).toBe(1);
    expect(g.submit({ type: "use", actor: p.id, furn: shower, verb: "shower" }).ok).toBe(true);
  });
  it("breakdowns are occasional: about one a year per home, not one a week", () => {
    const g = newGame(21);
    let breaks = 0;
    const homes = Object.values(g.state.households).filter((h) => h.homeId).length;
    for (let d = 0; d < 730; d++) {
      const before = Object.values(g.state.fixtures).filter((f) => f.broken).length;
      fixturesDaily(g);
      breaks += Object.values(g.state.fixtures).filter((f) => f.broken).length - before;
      g.state.tick += TICKS_PER_DAY;
      fixturesDue(g);
    }
    const perHomeYear = breaks / homes / 2;
    expect(perHomeYear).toBeGreaterThan(0.2);
    expect(perHomeYear).toBeLessThan(3);
    expect(g.ledger.totals()).toEqual({ USD: 0 });
  });
});

describe("save migration", () => {
  it("a schema-3 save gains theory, techniques and appliance states, deterministically", () => {
    const g = newGame(31);
    g.advance(TICKS_PER_HOUR);
    const raw = JSON.parse(serialize(g));
    raw.schema = 3;
    delete raw.fixtures;
    delete raw.jobs;
    for (const p of Object.values(raw.people) as Array<Record<string, unknown>>) {
      delete p.theory;
      delete p.profs;
      delete p.quals;
      delete p.skillUsed;
      for (const k of ["repair", "woodwork", "sewing", "electronics", "firstaid"]) delete (p.skills as Record<string, number>)[k];
    }
    const a = migrate(JSON.parse(JSON.stringify(raw)));
    const b = migrate(JSON.parse(JSON.stringify(raw)));
    expect(a.schema).toBe(SAVE_SCHEMA);
    expect(a).toEqual(b);
    expect(a.fixtures).toEqual(newGame(31).state.fixtures); // the same seeded states a new world gets
    expect(a.people["p.player"]!.skills.repair).toBe(0);
    expect(a.people["p.elder"]!.skills.woodwork).toBeGreaterThan(5000);
    const g2 = new Game(a);
    g2.advance(26 * TICKS_PER_HOUR);
    expect(g2.ledger.totals()).toEqual({ USD: 0 });
    void ITEMS;
  });
});
