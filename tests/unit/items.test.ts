// Possessions and containers: individual items keep their identity, nothing
// is duplicated or lost, limits are real, tools are needed and wear out.
import { describe, expect, it } from "vitest";
import { Rng } from "../../src/core/rng";
import { TICKS_PER_DAY, TICKS_PER_HOUR } from "../../src/core/time";
import { ITEMS, RECIPES } from "../../src/items/defs";
import {
  DAMAGE_MAX, addItems, allInstances, containerWeight, countItem, damageLevel, findTool, insideId, instanceValueUs, isSpoiled, locate, moveInstance,
  newContainer, toolLevel, usedVolume, wearTool, whyNotInto, type Container,
} from "../../src/items/inventory";
import { cashierOnDuty } from "../../src/sim/economy";
import { Game } from "../../src/sim/game";
import { carriedKg, carrierOf, carryLimits, encumbrance, freezerId, handsId, shelfPacks, spawnItem, wornId } from "../../src/sim/possessions";
import { migrate, serialize } from "../../src/sim/save";
import { createWorld, startingTick } from "../../src/sim/setup";
import { SAVE_SCHEMA } from "../../src/sim/types";

function newGame(seed = 77): Game {
  const { state, map } = createWorld({ seed, playerFirst: "Test", playerLast: "Player" });
  state.tick = startingTick();
  return new Game(state, map);
}

const home = (g: Game, kind: string, label?: string) => g.map.furniture.find((f) => f.buildingId === g.player.homeId && f.kind === kind && (!label || f.label.startsWith(label)))!;
function standAt(g: Game, furnId: string): void {
  g.player.pos = { ...g.map.furnitureById[furnId]!.use };
  g.player.activity = null;
  g.player.plan = null;
}
const bag = (g: Game): Container => g.state.containers[g.player.bagId]!;
const hands = (g: Game): Container => g.state.containers[handsId(g.player.id)]!;
const drawers = (g: Game): Container => g.state.containers[home(g, "counter").id]!;

/** Every stack unit and every possession in the world, for conservation checks. */
function census(g: Game): { units: Record<string, number>; items: string[] } {
  const units: Record<string, number> = {};
  for (const c of Object.values(g.state.containers)) for (const s of c.stacks) units[s.item] = (units[s.item] ?? 0) + s.qty;
  return { units, items: allInstances(g.state.containers).map((i) => i.id).sort() };
}

function atRegister(g: Game): void {
  const biz = g.state.businesses["biz.market"]!;
  for (let i = 0; i < 4 * TICKS_PER_HOUR && !cashierOnDuty(g, biz); i += 60) g.advance(60);
  standAt(g, g.map.furniture.find((f) => f.kind === "register")!.id);
}

describe("a new world's possessions", () => {
  it("every home has drawers with cookware, a medicine cabinet and a freezer; every person a bag", () => {
    const g = newGame();
    for (const hh of Object.values(g.state.households)) {
      if (!hh.homeId) continue;
      const own = Object.values(g.state.containers).filter((c) => c.ownerId === hh.id);
      expect(own.some((c) => c.kind === "freezer")).toBe(true);
      expect(own.some((c) => c.kind === "cabinet" && countItem(c, "bandage") > 0)).toBe(true);
      const d = own.find((c) => c.kind === "drawer")!;
      for (const q of ["pan", "pot", "cut"]) expect(findTool([d], q, 1)).not.toBeNull();
    }
    for (const p of Object.values(g.state.people)) {
      expect(carrierOf(g.state, p)).not.toBeNull();
      expect(g.state.containers[handsId(p.id)]).toBeDefined();
    }
    expect(bag(g).capacity).toBe(18);
    // Everything that exists has a recorded origin and an owner.
    for (const it of allInstances(g.state.containers)) {
      expect(it.origin.length).toBeGreaterThan(0);
      expect(it.ownerId.length).toBeGreaterThan(0);
    }
    // Ids are unique: no possession is in two places.
    const ids = allInstances(g.state.containers).map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("the retired carpenter's toolbox holds his tools, and they weigh what they weigh", () => {
    const g = newGame();
    const box = allInstances(g.state.containers).find((i) => i.def === "toolbox" && i.ownerId === "hh.lindqvist")!;
    const inside = g.state.containers[insideId(box.id)]!;
    expect(inside.items.length).toBeGreaterThanOrEqual(6);
    const where = locate(g.state.containers, box.id)!;
    const w = containerWeight(where.c, g.state.containers);
    expect(w).toBeGreaterThan(ITEMS.toolbox!.weight + 2);
  });
  it("generation is deterministic", () => {
    const a = census(newGame(5));
    const b = census(newGame(5));
    expect(a).toEqual(b);
  });
});

describe("moving possessions", () => {
  it("takes a pan from the drawers to the bag and back without duplicating or losing it", () => {
    const g = newGame();
    const before = census(g);
    const d = drawers(g);
    const pan = d.items.find((i) => i.def === "frying_pan")!;
    standAt(g, d.id);
    expect(g.submit({ type: "move_item", actor: g.player.id, item: pan.id, to: "bag" }).ok).toBe(true);
    expect(bag(g).items).toContain(pan);
    expect(d.items).not.toContain(pan);
    expect(census(g)).toEqual(before);
    expect(g.submit({ type: "move_item", actor: g.player.id, item: pan.id, to: d.id }).ok).toBe(true);
    expect(d.items).toContain(pan);
    expect(census(g)).toEqual(before);
  });
  it("refuses from across the room and from someone else's home", () => {
    const g = newGame();
    const pan = drawers(g).items[0]!;
    standAt(g, home(g, "bed").id);
    expect(g.submit({ type: "move_item", actor: g.player.id, item: pan.id, to: "bag" }).ok).toBe(false);
    const theirs = allInstances(g.state.containers).find((i) => i.ownerId === "hh.okafor" && i.def === "frying_pan")!;
    const where = locate(g.state.containers, theirs.id)!.c;
    g.player.pos = { ...g.map.furnitureById[where.id]!.use };
    const r = g.submit({ type: "move_item", actor: g.player.id, item: theirs.id, to: "bag" });
    expect(r.ok).toBe(false);
    expect(where.items).toContain(theirs);
  });
  it("random legal and illegal moves never change what exists", () => {
    const g = newGame(123);
    const rng = new Rng(9);
    const s = g.state;
    // Give the player a few extra things to shuffle.
    const d = drawers(g);
    for (const def of ["first_aid_kit", "lunchbox", "backpack", "hammer"]) d.items.push(spawnItem(s, def, g.player.id, "test"));
    const before = census(g);
    const mine = Object.values(s.containers).filter((c) => c.ownerId === g.player.id || c.ownerId === g.player.householdId);
    for (let i = 0; i < 600; i++) {
      const items = mine.flatMap((c) => c.items);
      const it = rng.pick(items);
      const to = rng.pick(mine);
      const total = items.length;
      moveInstance(s.containers, it.id, to);
      expect(mine.flatMap((c) => c.items).length).toBe(total);
    }
    expect(census(g)).toEqual(before);
    // Nothing ended up inside itself.
    for (const c of mine) if (c.inItem) expect(c.items.some((x) => x.id === c.inItem)).toBe(false);
  });
});

describe("limits", () => {
  it("a container refuses what does not fit by volume, weight or slot", () => {
    const g = newGame();
    const s = g.state;
    const kit = spawnItem(s, "first_aid_kit", g.player.id, "test");
    const inside = s.containers[insideId(kit.id)]!;
    const pan = spawnItem(s, "frying_pan", g.player.id, "test");
    expect(whyNotInto(s.containers, pan, inside)).toMatch(/doesn't fit/);
    const small = newContainer("t.small", g.player.id, "Small shelf", 50, { maxWeight: 1 });
    s.containers[small.id] = small;
    const skillet = spawnItem(s, "cast_iron_pan", g.player.id, "test");
    expect(whyNotInto(s.containers, skillet, small)).toMatch(/too heavy/);
    // Stacks respect the weight a container is built for.
    expect(addItems(small, "water_bottle", 5, "test", 0, s.containers)).toBe(1);
    // Hands hold one thing.
    const h = hands(g);
    h.items.push(pan);
    expect(whyNotInto(s.containers, skillet, h)).toMatch(/hands are full/);
  });
  it("a box cannot go inside itself, directly or through another box", () => {
    const g = newGame();
    const s = g.state;
    const pack = spawnItem(s, "backpack", g.player.id, "test");
    const lunch = spawnItem(s, "lunchbox", g.player.id, "test");
    drawers(g).items.push(pack, lunch);
    const inPack = s.containers[insideId(pack.id)]!;
    const inLunch = s.containers[insideId(lunch.id)]!;
    expect(moveInstance(s.containers, lunch.id, inPack)).toBeNull();
    expect(whyNotInto(s.containers, pack, inLunch)).toMatch(/inside itself/);
    expect(whyNotInto(s.containers, pack, inPack)).toMatch(/inside itself/);
    // Weight of the pack includes the lunchbox and what is in it.
    addItems(inLunch, "apple", 2, "test");
    const w = containerWeight(drawers(g), s.containers);
    expect(w).toBeGreaterThan(ITEMS.backpack!.weight + ITEMS.lunchbox!.weight + 2 * ITEMS.apple!.weight - 1e-9);
  });
  it("a toolbox is carried in the hands, slows nobody within limits, and running stops", () => {
    const g = newGame();
    const s = g.state;
    const box = spawnItem(s, "toolbox", g.player.id, "test");
    drawers(g).items.push(box);
    standAt(g, drawers(g).id);
    expect(g.submit({ type: "move_item", actor: g.player.id, item: box.id, to: "bag" }).ok).toBe(false);
    expect(g.submit({ type: "move_item", actor: g.player.id, item: box.id, to: "hands" }).ok).toBe(true);
    const e = encumbrance(s, g.player);
    expect(e.canRun).toBe(false);
    expect(e.move).toBe(1);
    expect(carriedKg(s, g.player)).toBeGreaterThan(ITEMS.toolbox!.weight);
  });
  it("carrying more than is comfortable slows walking; the absolute limit refuses more", () => {
    const g = newGame();
    const s = g.state;
    const lim = carryLimits(g.player);
    expect(lim.comfortable).toBeGreaterThan(10);
    expect(lim.comfortable).toBeLessThan(25);
    // Fill a backpack with water well past comfortable.
    const pack = spawnItem(s, "backpack", g.player.id, "test");
    s.containers[wornId(g.player.id)]!.items = [pack];
    g.submit({ type: "stop", actor: g.player.id });
    const b = bag(g);
    b.capacity = 30;
    b.maxWeight = 21.5;
    addItems(b, "water_bottle", 40, "test", 0, s.containers);
    const kg = carriedKg(s, g.player);
    expect(kg).toBeGreaterThan(lim.comfortable);
    expect(kg).toBeLessThanOrEqual(22.5);
    const e = encumbrance(s, g.player);
    expect(e.move).toBeLessThan(1);
    expect(e.canRun).toBe(false);
  });
});

describe("wearing a bag", () => {
  it("a backpack carries more; the old bag takes its place; taking it off needs it empty", () => {
    const g = newGame();
    const s = g.state;
    const p = g.player;
    const tote = carrierOf(s, p)!;
    const pack = spawnItem(s, "backpack", p.id, "test");
    drawers(g).items.push(pack);
    standAt(g, drawers(g).id);
    const before = census(g);
    expect(g.submit({ type: "wear_bag", actor: p.id, item: pack.id }).ok).toBe(true);
    expect(carrierOf(s, p)).toBe(pack);
    expect(bag(g).capacity).toBe(30);
    expect(drawers(g).items).toContain(tote);
    expect(census(g)).toEqual(before);
    expect(addItems(bag(g), "water_bottle", 34, "test", 0, s.containers)).toBe(34);
    // Too much for the tote now.
    expect(g.submit({ type: "wear_bag", actor: p.id, item: tote.id }).ok).toBe(false);
    expect(g.submit({ type: "move_item", actor: p.id, item: pack.id, to: drawers(g).id }).ok).toBe(false);
    expect(carrierOf(s, p)).toBe(pack);
  });
});

describe("cold storage", () => {
  it("frozen food keeps for weeks in the freezer and days in the fridge", () => {
    const g = newGame();
    const fridge = g.state.containers[home(g, "fridge").id]!;
    const freezer = g.state.containers[freezerId(fridge.id)]!;
    expect(freezer.at).toBe(fridge.id);
    addItems(fridge, "frozen_pizza", 1, "test");
    addItems(freezer, "frozen_pizza", 1, "test");
    g.player.away = "test";
    g.player.awayUntil = g.state.tick + 40 * TICKS_PER_DAY;
    g.advance(8 * TICKS_PER_DAY);
    expect(isSpoiled(fridge.stacks.find((s) => s.item === "frozen_pizza")!)).toBe(true);
    expect(isSpoiled(freezer.stacks.find((s) => s.item === "frozen_pizza")!)).toBe(false);
  });
  it("putting shopping away sends each thing where it belongs", () => {
    const g = newGame();
    const s = g.state;
    const b = bag(g);
    addItems(b, "frozen_pizza", 1, "test");
    addItems(b, "milk_cup", 2, "test");
    addItems(b, "pasta_dry", 2, "test");
    addItems(b, "bandage", 5, "test");
    const knife = spawnItem(s, "chef_knife", g.player.id, "test");
    b.items.push(knife);
    standAt(g, home(g, "fridge").id);
    const before = census(g);
    expect(g.submit({ type: "putaway", actor: g.player.id }).ok).toBe(true);
    const fridge = s.containers[home(g, "fridge").id]!;
    expect(countItem(s.containers[freezerId(fridge.id)]!, "frozen_pizza")).toBe(1);
    expect(countItem(fridge, "milk_cup")).toBeGreaterThanOrEqual(2);
    expect(countItem(s.containers[home(g, "cupboard").id]!, "pasta_dry")).toBeGreaterThanOrEqual(2);
    expect(countItem(s.containers[home(g, "sink", "Bathroom").id]!, "bandage")).toBeGreaterThanOrEqual(5);
    expect(drawers(g).items).toContain(knife);
    expect(census(g)).toEqual(before);
  });
});

describe("tools", () => {
  it("cooking needs the right tool, uses the best one in reach, and wears it", () => {
    const g = newGame();
    const s = g.state;
    const p = g.player;
    const stove = home(g, "stove");
    const fridge = s.containers[home(g, "fridge").id]!;
    addItems(fridge, "egg", 4, "test");
    addItems(s.containers[home(g, "cupboard").id]!, "bread_slice", 4, "test");
    standAt(g, stove.id);
    const pan = drawers(g).items.find((i) => i.def === "frying_pan")!;
    // No pan in the house: no eggs.
    drawers(g).items = drawers(g).items.filter((i) => i !== pan);
    const eggs0 = countItem(fridge, "egg");
    const r0 = g.submit({ type: "cook", actor: p.id, furn: stove.id, recipe: "eggs_toast" });
    expect(r0.ok).toBe(false);
    expect(r0.text).toMatch(/frying pan/);
    expect(countItem(fridge, "egg")).toBe(eggs0);
    // With the pan back, it works and the pan is a little more worn.
    drawers(g).items.push(pan);
    const d0 = pan.damage;
    expect(g.submit({ type: "cook", actor: p.id, furn: stove.id, recipe: "eggs_toast" }).ok).toBe(true);
    g.advance(20 * 60);
    expect(countItem(bag(g), "meal_eggs_toast")).toBe(1);
    expect(pan.damage).toBeGreaterThan(d0);
    expect(pan.uses).toBe(1);
    expect(RECIPES.eggs_toast!.tools![0]!.quality).toBe("pan");
  });
  it("wear lowers value by level; a broken tool does nothing and is worth scrap", () => {
    const g = newGame();
    const knife = spawnItem(g.state, "kitchen_knife", g.player.id, "test");
    const v0 = instanceValueUs(knife);
    expect(v0).toBe(ITEMS.kitchen_knife!.value);
    let uses = 0;
    while (!wearTool(knife)) uses++;
    expect(uses).toBeGreaterThan(300); // years of daily use, not weeks
    expect(knife.damage).toBe(DAMAGE_MAX);
    expect(damageLevel(knife)).toBe(5);
    expect(toolLevel(knife, "cut")).toBe(0);
    expect(instanceValueUs(knife)).toBeLessThan(v0 * 0.05);
    const worn = spawnItem(g.state, "kitchen_knife", g.player.id, "test", { damage: 1500 });
    expect(damageLevel(worn)).toBe(2);
    expect(instanceValueUs(worn)).toBe(Math.round(v0 * 0.6));
  });
});

describe("buying individual things", () => {
  it("a pan from the shelf becomes yours: one fewer in the shop, one more in your bag, money conserved", () => {
    const g = newGame();
    atRegister(g);
    const s = g.state;
    const biz = s.businesses["biz.market"]!;
    const stock0 = shelfPacks(s, biz, "frying_pan");
    expect(stock0).toBeGreaterThan(0);
    const before = census(g);
    const r = g.submit({ type: "buy", id: "buy-pan", actor: g.player.id, shop: biz.id, lines: [{ sku: "frying_pan", qty: 1 }, { sku: "bandage_box", qty: 1 }] });
    expect(r.ok).toBe(true);
    expect(shelfPacks(s, biz, "frying_pan")).toBe(stock0 - 1);
    const mine = bag(g).items.filter((i) => i.def === "frying_pan");
    expect(mine.length).toBe(1);
    expect(mine[0]!.ownerId).toBe(g.player.id);
    expect(mine[0]!.origin).toBe("shop:biz.market");
    expect(countItem(bag(g), "bandage")).toBe(20);
    expect(census(g)).toEqual(before);
    expect(g.ledger.totals()).toEqual({ USD: 0 });
    // The same intent again changes nothing.
    g.submit({ type: "buy", id: "buy-pan", actor: g.player.id, shop: biz.id, lines: [{ sku: "frying_pan", qty: 1 }, { sku: "bandage_box", qty: 1 }] });
    expect(census(g)).toEqual(before);
  });
  it("refuses a basket that is too heavy for the bag", () => {
    const g = newGame();
    atRegister(g);
    const biz = g.state.businesses["biz.market"]!;
    g.state.containers[biz.shelves.water_bottle!]!.stacks.push({ item: "water_bottle", qty: 60, rot: 0, origin: "test" });
    bag(g).capacity = 200;
    const r = g.submit({ type: "buy", actor: g.player.id, shop: biz.id, lines: [{ sku: "water_bottle", qty: 20 }, { sku: "milk_half_gal", qty: 3 }] });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/too heavy|more than you can carry/);
  });
  it("the shop reorders what it sold and pays its wholesaler", () => {
    const g = newGame();
    const s = g.state;
    const biz = s.businesses["biz.market"]!;
    const shelf = s.containers[biz.shelves.frying_pan!]!;
    const gone = shelf.items.filter((i) => i.def === "frying_pan");
    shelf.items = shelf.items.filter((i) => i.def !== "frying_pan");
    for (const it of gone) delete s.containers[insideId(it.id)];
    expect(shelfPacks(s, biz, "frying_pan")).toBe(0);
    g.player.away = "test";
    g.player.awayUntil = s.tick + 5 * TICKS_PER_DAY;
    g.advance(TICKS_PER_DAY);
    expect(shelfPacks(s, biz, "frying_pan")).toBe(biz.par.frying_pan);
    expect(g.ledger.totals()).toEqual({ USD: 0 });
  });
});

describe("save and migration", () => {
  it("possessions survive a save and load with the same identity, place and wear", () => {
    const g = newGame();
    const pan = drawers(g).items.find((i) => i.def === "frying_pan")!;
    wearTool(pan, 25);
    standAt(g, drawers(g).id);
    g.submit({ type: "move_item", actor: g.player.id, item: pan.id, to: "bag" });
    const g2 = new Game(migrate(JSON.parse(serialize(g))));
    const found = locate(g2.state.containers, pan.id)!;
    expect(found.c.id).toBe(g2.player.bagId);
    expect(found.it.damage).toBe(pan.damage);
    expect(found.it.uses).toBe(25);
    expect(census(g2)).toEqual(census(g));
    // Loading twice does not mint anything.
    const g3 = new Game(migrate(JSON.parse(serialize(g2))));
    expect(census(g3)).toEqual(census(g));
    expect(usedVolume(g3.state.containers[g3.player.bagId]!)).toBeCloseTo(usedVolume(bag(g)), 9);
  });
  it("a schema-2 save gains storage, cookware and bags once, deterministically, and keeps running", () => {
    const g = newGame(31);
    g.advance(TICKS_PER_HOUR);
    const raw = JSON.parse(serialize(g));
    raw.schema = 2;
    delete raw.provisioned;
    for (const id of Object.keys(raw.containers)) {
      const c = raw.containers[id];
      if (id.startsWith("in.") || id.startsWith("hands.") || id.startsWith("worn.") || id.endsWith(".fz") || c.kind === "drawer" || c.kind === "cabinet") delete raw.containers[id];
      else {
        delete c.items;
        delete c.kind;
        delete c.maxWeight;
      }
    }
    for (const hh of Object.values(raw.households) as Array<{ storage: string[] }>) hh.storage = hh.storage.filter((x) => !x.endsWith(".fz"));
    for (const b of Object.values(raw.businesses) as Array<{ shelves: Record<string, string>; par: Record<string, number>; prices: Record<string, number> }>) {
      for (const k of ["frying_pan", "saucepan", "kitchen_knife", "bandage_box", "ibuprofen_24", "cold_tabs_12"]) {
        delete b.shelves[k];
        delete b.par[k];
        delete b.prices[k];
      }
    }
    const a = migrate(JSON.parse(JSON.stringify(raw)));
    const b = migrate(JSON.parse(JSON.stringify(raw)));
    expect(a.schema).toBe(SAVE_SCHEMA);
    expect(a).toEqual(b);
    const g2 = new Game(a);
    expect(findTool([g2.state.containers[home(g2, "counter").id]!], "pan", 1)).not.toBeNull();
    expect(carrierOf(g2.state, g2.player)).not.toBeNull();
    expect(g2.state.containers[g2.player.bagId]!.capacity).toBe(18);
    expect(g2.state.businesses["biz.market"]!.shelves.frying_pan).toBeDefined();
    // Migrating again adds nothing.
    const n = allInstances(g2.state.containers).length;
    const again = migrate(JSON.parse(serialize(g2)));
    expect(allInstances(again.containers).length).toBe(n);
    g2.advance(26 * TICKS_PER_HOUR);
    expect(g2.ledger.totals()).toEqual({ USD: 0 });
    // The shop ordered the new lines and paid for them.
    expect(shelfPacks(g2.state, g2.state.businesses["biz.market"]!, "frying_pan")).toBeGreaterThan(0);
  });
});
