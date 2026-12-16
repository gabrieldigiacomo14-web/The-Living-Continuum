// Physiology and health: energy is conserved, ordinary shortfalls are not
// emergencies, conditions have causes and run their course, care helps.
import { describe, expect, it } from "vitest";
import { Rng } from "../../src/core/rng";
import { TICKS_PER_DAY, TICKS_PER_HOUR, TICKS_PER_MINUTE, dateTimeOf } from "../../src/core/time";
import { addItems, countItem } from "../../src/items/inventory";
import { ITEMS } from "../../src/items/defs";
import { KCAL_PER_KG, OUTFITS, bmi, bmr, ingest, metabolise, newBody, outfitFor, satiety, sleepDebtStep, thermalStep, weightKg } from "../../src/sim/body";
import { Game } from "../../src/sim/game";
import { CONDITIONS, addCondition, applyCare, bodyMods, contact, diagnose, expose, hasCondition, healthHour, hospitalise, stageOf, unfitForWork } from "../../src/sim/health";
import { mood } from "../../src/sim/people";
import { migrate, serialize } from "../../src/sim/save";
import { createWorld, startingTick } from "../../src/sim/setup";
import { SAVE_SCHEMA } from "../../src/sim/types";
import { fluSeason, weatherAt } from "../../src/world/weather";

function newGame(seed = 99): Game {
  const { state, map } = createWorld({ seed, playerFirst: "Test", playerLast: "Player" });
  state.tick = startingTick();
  return new Game(state, map);
}

const energy = (p: Game["player"]) => p.body.stomachKcal + p.needs.kcal + p.body.fatKcal;

describe("energy balance", () => {
  it("conserves energy: intake minus burn equals the change in stomach, blood and fat", () => {
    const g = newGame();
    const p = g.player;
    const before = energy(p);
    let eaten = 0;
    let burned = 0;
    for (let m = 0; m < 6 * 1440; m++) {
      if (m % 300 === 120) {
        ingest(p, 640, 400, 1, m);
        eaten += 640;
      }
      burned += metabolise(p, 1, 27);
    }
    expect(energy(p) - before).toBeCloseTo(eaten - burned, 3);
  });

  it("resting metabolism is in the ordinary human range and rises with weight", () => {
    const b = newBody(new Rng(1), 30, "they");
    expect(bmr(b, 30)).toBeGreaterThan(1200);
    expect(bmr(b, 30)).toBeLessThan(2100);
    const heavier = { ...b, fatKcal: b.fatKcal + 10 * KCAL_PER_KG };
    expect(bmr(heavier, 30)).toBeCloseTo(bmr(b, 30) + 100, 0);
  });

  it("a missed meal makes you hungry, not ill; a month without food is starvation", () => {
    const g = newGame();
    const p = g.player;
    p.needs.kcal = 1500;
    const w0 = weightKg(p.body);
    for (let m = 0; m < 14 * 60; m++) metabolise(p, 1, 27);
    expect(satiety(p)).toBeLessThan(50); // hungry by evening
    expect(satiety(p)).toBeGreaterThan(8);
    expect(bodyMods(p, g.state.tick).feelings.some((f) => f.label === "Weak with hunger")).toBe(false);
    expect(w0 - weightKg(p.body)).toBeLessThan(0.25);
    // Thirty days of nothing: about a fifth of a kilo of fat a day at rest.
    for (let m = 0; m < 30 * 1440; m++) metabolise(p, 1, 27);
    const lost = w0 - weightKg(p.body);
    expect(lost).toBeGreaterThan(5);
    expect(lost).toBeLessThan(10);
    expect(bodyMods(p, g.state.tick + 60).feelings.some((f) => f.label === "Weak with hunger")).toBe(true);
  });

  it("recipes do not create food energy: a meal holds no more than its ingredients plus a little cooking fat", async () => {
    const { RECIPES } = await import("../../src/items/defs");
    for (const r of Object.values(RECIPES)) {
      const inK = r.inputs.reduce((a, i) => a + (ITEMS[i.item]!.kcal ?? 0) * i.qty, 0);
      const outK = (ITEMS[r.output.item]!.kcal ?? 0) * r.output.qty;
      expect(outK, r.id).toBeLessThanOrEqual(inK * 1.12 + 30);
    }
  });
});

describe("sleep", () => {
  it("sixteen hours awake and eight asleep balance; short nights add up", () => {
    const g = newGame();
    const p = g.player;
    p.body.sleepDebt = 0;
    for (let d = 0; d < 5; d++) {
      sleepDebtStep(p, 16 * 60, false, 1);
      sleepDebtStep(p, 8 * 60, true, 1);
    }
    expect(p.body.sleepDebt).toBeLessThan(0.01);
    for (let d = 0; d < 5; d++) {
      sleepDebtStep(p, 19 * 60, false, 1);
      sleepDebtStep(p, 5 * 60, true, 1);
    }
    expect(p.body.sleepDebt).toBeGreaterThan(12);
    const m = bodyMods(p, g.state.tick + 120);
    expect(m.focus).toBeLessThan(1);
    expect(m.feelings.some((f) => /sleep/i.test(f.label))).toBe(true);
  });

  it("one ordinary working day does not produce any health warning", () => {
    const g = newGame();
    g.advance(TICKS_PER_HOUR * 3);
    const p = g.player;
    expect(p.body.conditions).toHaveLength(0);
    expect(bodyMods(p, g.state.tick).feelings.filter((f) => f.value < -2)).toHaveLength(0);
    expect(p.away).toBeNull();
  });
});

describe("weather and warmth", () => {
  it("is a pure function of seed and time, colder in January than July", () => {
    const a = weatherAt(5, 1234567);
    expect(weatherAt(5, 1234567)).toEqual(a);
    const mean = (startDay: number) => {
      let s = 0;
      for (let d = 0; d < 28; d++) s += weatherAt(5, (startDay + d) * TICKS_PER_DAY + 13 * TICKS_PER_HOUR).tempC;
      return s / 28;
    };
    // Day 0 is 6 April 2026; July is about day 90, January about day 275.
    expect(dateTimeOf(95 * TICKS_PER_DAY).m).toBe(7);
    expect(dateTimeOf(280 * TICKS_PER_DAY).m).toBe(1);
    expect(mean(95)).toBeGreaterThan(mean(280) + 15);
    expect(fluSeason(1)).toBeGreaterThan(fluSeason(7));
  });

  it("a winter coat keeps you comfortable where everyday clothes leave you cold", () => {
    const g = newGame();
    const p = g.player;
    p.outfit = { ...OUTFITS.everyday! };
    for (let m = 0; m < 120; m++) thermalStep(p, 1, -4, 0, true);
    expect(p.body.temp).toBeLessThan(-55);
    p.outfit = { ...OUTFITS.coat! };
    for (let m = 0; m < 180; m++) thermalStep(p, 1, -4, 0, true);
    expect(p.body.temp).toBeGreaterThan(-25);
    expect(outfitFor(-6, 0, ["light", "everyday", "jacket", "coat"])).toBe("coat");
    expect(outfitFor(28, 0, ["light", "everyday", "jacket", "coat"])).toBe("light");
    expect(outfitFor(14, 0.6, ["everyday", "raincoat", "coat"])).toBe("raincoat");
  });

  it("rain soaks an unprotected walker and they dry off indoors", () => {
    const g = newGame();
    const p = g.player;
    for (let m = 0; m < 25; m++) thermalStep(p, 1, 12, 0.8, true);
    expect(p.body.wet).toBeGreaterThan(70);
    for (let m = 0; m < 90; m++) thermalStep(p, 1, 21, 0.8, false);
    expect(p.body.wet).toBe(0);
  });
});

describe("illness and injury", () => {
  it("a cold has a cause, runs through its stages and ends with immunity", () => {
    const g = newGame();
    const p = g.player;
    const sick = g.state.people["p.cashier"]!;
    const c = addCondition(g, sick, "cold", "community")!;
    c.stage = 1;
    c.left = 40;
    // Close contact long enough is all but certain to pass it on.
    let caught = false;
    for (let i = 0; i < 400 && !caught; i++) {
      contact(g, sick, p, 1);
      caught = !!hasCondition(p, "cold");
    }
    expect(caught).toBe(true);
    const mine = hasCondition(p, "cold")!;
    expect(mine.cause).toBe("contact:p.cashier");
    expect(mine.known).toBe(false);
    expect(stageOf(mine).name).toBe("Incubating");
    const before = mood(p, g.state.tick);
    let sawSymptoms = false;
    let hours = 0;
    while (hasCondition(p, "cold") && hours < 24 * 20) {
      g.state.tick += TICKS_PER_HOUR;
      healthHour(g);
      hours++;
      const cur = hasCondition(p, "cold");
      if (cur && cur.stage >= 2) {
        sawSymptoms = true;
        expect(cur.known).toBe(true);
        expect(bodyMods(p, g.state.tick).focus).toBeLessThan(1);
      }
    }
    expect(sawSymptoms).toBe(true);
    expect(hours).toBeGreaterThan(24 * 5);
    expect(hours).toBeLessThan(24 * 18);
    expect(hasCondition(p, "cold")).toBeUndefined();
    expect(expose(g, p, "cold", 1, "test")).toBe(false); // immune for now
    expect(mood(p, g.state.tick)).toBeGreaterThanOrEqual(before - 40);
  });

  it("flu keeps a worker home; a neglected cut is far likelier to become infected than a cleaned, covered one", () => {
    const g = newGame();
    const npc = g.state.people["p.sorter"]!;
    const flu = addCondition(g, npc, "flu", "community", 1)!;
    flu.stage = 1;
    expect(unfitForWork(npc, g.state.tick + 60)).toBe(true);
    const trial = (care: boolean): number => {
      let infected = 0;
      for (let i = 0; i < 300; i++) {
        const p = g.player;
        p.body.conditions = [];
        const c = addCondition(g, p, "cut", "kitchen knife", 1)!;
        if (care) {
          expect(applyCare(g, p, "cleaned")).toBeTruthy();
          expect(applyCare(g, p, "bandaged")).toBeTruthy();
        }
        c.left = 0.5;
        g.state.tick += TICKS_PER_HOUR;
        healthHour(g);
        if (hasCondition(p, "infected_wound")) infected++;
      }
      g.player.body.conditions = [];
      return infected;
    };
    const dirty = trial(false);
    const clean = trial(true);
    expect(dirty).toBeGreaterThan(20);
    expect(clean).toBeLessThan(dirty / 3);
  });

  it("painkillers ease pain, cannot be double-dosed, and are only used up when they do something", () => {
    const g = newGame();
    const p = g.player;
    const bag = g.state.containers[p.bagId]!;
    addItems(bag, "ibuprofen", 4, "test");
    addItems(bag, "bandage", 2, "test");
    expect(g.submit({ type: "use_item", actor: p.id, container: bag.id, item: "bandage" }).ok).toBe(false);
    expect(countItem(bag, "bandage", true)).toBe(2);
    addCondition(g, p, "back_strain", "work:lifting", 1);
    const raw = bodyMods(p, g.state.tick).pain;
    expect(raw).toBeGreaterThan(20);
    expect(bodyMods(p, g.state.tick).canRun).toBe(false);
    expect(g.submit({ type: "use_item", actor: p.id, container: bag.id, item: "ibuprofen" }).ok).toBe(true);
    expect(bodyMods(p, g.state.tick).pain).toBeLessThan(raw - 10);
    const again = g.submit({ type: "use_item", actor: p.id, container: bag.id, item: "ibuprofen" });
    expect(again.ok).toBe(false);
    expect(countItem(bag, "ibuprofen", true)).toBe(3);
    g.state.tick += 7 * TICKS_PER_HOUR;
    expect(bodyMods(p, g.state.tick).pain).toBeCloseTo(raw, 0);
  });

  it("spoiled food is refused unless forced, and forcing it risks food poisoning", () => {
    const g = newGame();
    const p = g.player;
    const bag = g.state.containers[p.bagId]!;
    let poisoned = 0;
    for (let i = 0; i < 60; i++) {
      p.body.conditions = [];
      p.body.stomachMl = 0;
      p.body.stomachKcal = 0;
      bag.stacks = [];
      addItems(bag, "milk_cup", 1, "test", ITEMS.milk_cup!.shelfHours! * TICKS_PER_HOUR * 1.2);
      expect(g.submit({ type: "eat", actor: p.id, container: bag.id, item: "milk_cup" }).ok).toBe(false);
      expect(g.submit({ type: "eat", actor: p.id, container: bag.id, item: "milk_cup", force: true }).ok).toBe(true);
      g.advance(3 * TICKS_PER_MINUTE);
      if (hasCondition(p, "food_poisoning")) poisoned++;
    }
    expect(poisoned).toBeGreaterThan(20);
    expect(poisoned).toBeLessThan(55);
    expect(CONDITIONS.food_poisoning!.stages[1]!.vomit).toBeGreaterThan(0);
  });

  it("a doctor's examination identifies what can be found and prescribes only what is indicated", () => {
    const g = newGame();
    const p = g.player;
    expect(diagnose(g, p).found).toHaveLength(0);
    const c = addCondition(g, p, "infected_wound", "cut left dirty", 1)!;
    const cold = addCondition(g, p, "cold", "community")!; // still incubating: nothing to find
    const r = diagnose(g, p);
    expect(r.found.join()).toMatch(/Infected wound/);
    expect(r.found.join()).not.toMatch(/cold/i);
    expect(r.prescriptions).toEqual({ antibiotic: 10 });
    expect(c.care.bandaged).toBeDefined();
    expect(cold.known).toBe(false);
  });

  it("an emergency is billed; what cannot be paid becomes a recorded debt and money is conserved", () => {
    const g = newGame();
    const p = g.player;
    const totals = g.ledger.totals();
    const bal = g.ledger.balance(p.accountId);
    hospitalise(g, p, "severe dehydration", 2);
    expect(p.away).toBe("Lakeview General Hospital");
    expect(g.ledger.balance(p.accountId)).toBe(0);
    const owed = g.state.debts.filter((d) => d.debtor === p.id).reduce((a, d) => a + d.amount, 0);
    expect(owed + bal).toBe(65000 + 38000 * 2);
    expect(g.ledger.totals()).toEqual(totals);
    // Discharged on schedule, back on the street.
    g.advance(3 * TICKS_PER_DAY);
    expect(p.away).toBeNull();
  });
});

describe("save migration", () => {
  it("a schema-1 save gains bodies, outfits and debts, deterministically, and keeps running", () => {
    const g = newGame(31);
    g.advance(TICKS_PER_HOUR);
    const raw = JSON.parse(serialize(g));
    raw.schema = 1;
    delete raw.debts;
    for (const p of Object.values(raw.people) as Array<Record<string, unknown>>) {
      delete p.body;
      delete p.outfit;
      delete p.wardrobe;
      delete p.prescriptions;
    }
    const a = migrate(JSON.parse(JSON.stringify(raw)));
    const b = migrate(JSON.parse(JSON.stringify(raw)));
    expect(a.schema).toBe(SAVE_SCHEMA);
    expect(a).toEqual(b);
    expect(a.people["p.player"]!.body.heightCm).toBe(g.player.body.heightCm);
    expect(bmi(a.people["p.elder"]!.body)).toBeGreaterThan(18);
    const g2 = new Game(a);
    g2.advance(2 * TICKS_PER_HOUR);
    expect(g2.ledger.totals()).toEqual(g.ledger.totals());
  });
});
