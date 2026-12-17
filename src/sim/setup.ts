// New-world creation. The neighbourhood is given a past before the player
// arrives: households have moved in over the years, people have aged,
// married, had children, taken jobs, and the businesses were founded and
// have been trading. All of it is drawn deterministically from the seed.

import { Rng, subRng } from "../core/rng";
import { EPOCH_DAY, TICKS_PER_HOUR, civilFromDays, type CivilDate } from "../core/time";
import { COUNTRIES, localPrice } from "../economy/money";
import { Ledger } from "../economy/ledger";
import { ITEMS, SKUS } from "../items/defs";
import { addItems, newContainer, type Container } from "../items/inventory";
import { ensureProvisions, freezerId, stockShelf } from "./possessions";
import { generateMap, GEN_VERSION, type WorldMap } from "../world/map";
import { KCAL_FULL, WATER_FULL } from "./people";
import { newBody, OUTFITS } from "./body";
import { SAVE_SCHEMA, type Appearance, type Business, type GameState, type HistoryFact, type Household, type Person, type Position, type Traits } from "./types";

const START_YEAR = civilFromDays(EPOCH_DAY).y;

const FIRST_F = ["Amara", "Priya", "Ruth", "Elena", "Mei", "Hannah", "Grace", "Nadia", "Joanna", "Lucia", "Ingrid", "Tessa", "Keiko", "Rosa"];
const FIRST_M = ["Daniel", "Tom", "Erik", "Marcus", "Samuel", "Jonah", "Luis", "Kenji", "Omar", "Felix", "Arthur", "Theo", "Rafael", "Henry"];
const FIRST_X = ["Sam", "Alex", "Jordan", "Robin", "Casey", "Morgan", "Riley"];
const FIRST_KID = ["Zoe", "Maya", "Leo", "Iris", "Noah", "Ava", "Eli"];
const LAST = ["Okafor", "Lindqvist", "Whitfield", "Shah", "Rivera", "Bell", "Novak", "Moreau", "Hale", "Tanaka", "Brennan", "Castillo", "Abernathy", "Kowalski"];

const SKIN = ["#F1D3B8", "#E5BC98", "#C99372", "#A8714F", "#7E5038", "#5B3A29"];
const HAIR = ["#2E2420", "#4A3226", "#6E4B32", "#A6743E", "#C9A46A", "#8E8A86", "#D8D3CC", "#7A2F22"];
const SHIRT = ["#85536D", "#D77C64", "#BD8652", "#648E61", "#568C86", "#729DBF", "#A38AC3", "#D5A34F", "#B9846F", "#6F7C91"];
const PANTS = ["#4B4A55", "#5A4C42", "#3F5160", "#6B6257", "#2F3B4A"];

function birthFor(rng: Rng, age: number): CivilDate {
  // A birthday somewhere in the year so that `age` is correct on day 0.
  const m = rng.int(1, 12);
  const d = rng.int(1, 28);
  const start = civilFromDays(EPOCH_DAY);
  const hadBirthday = m < start.m || (m === start.m && d <= start.d);
  return { y: start.y - age - (hadBirthday ? 0 : 1), m, d };
}

function traits(rng: Rng, bias: Partial<Traits> = {}): Traits {
  const t = (k: keyof Traits) => Math.max(-1, Math.min(1, (bias[k] ?? 0) + rng.range(-0.7, 0.7)));
  return { warmth: t("warmth"), outgoing: t("outgoing"), diligence: t("diligence"), curiosity: t("curiosity"), thrift: t("thrift") };
}

function look(rng: Rng, age: number): Appearance {
  const hair = age > 62 ? rng.pick(HAIR.slice(5, 7)) : rng.pick(HAIR.slice(0, 6).concat(HAIR[7]!));
  return { skin: rng.pick(SKIN), hair, hairStyle: rng.int(0, 3), shirt: rng.pick(SHIRT), pants: rng.pick(PANTS) };
}

interface PersonSpec {
  id: string;
  first: string;
  last: string;
  age: number;
  pronoun: "she" | "he" | "they";
  household: string;
  bias?: Partial<Traits>;
  skills?: Partial<Person["skills"]>;
  sleepAt: number;
  wakeAt: number;
}

export interface NewWorldOptions {
  seed: number;
  country?: string;
  playerFirst?: string;
  playerLast?: string;
  playerPronoun?: "she" | "he" | "they";
}

export interface NewWorld {
  state: GameState;
  map: WorldMap;
}

export function createWorld(opts: NewWorldOptions): NewWorld {
  const seed = opts.seed >>> 0;
  const country = COUNTRIES[opts.country ?? "US"]!;
  const currency = country.currency;
  const map = generateMap(seed);
  const rng = subRng(seed, "people");
  const ledger = new Ledger();
  const containers: Record<string, Container> = {};
  const facts: HistoryFact[] = [];

  const usedFirst = new Set<string>();
  const pickName = (pool: string[]) => {
    for (let i = 0; i < 20; i++) {
      const n = rng.pick(pool);
      if (!usedFirst.has(n)) {
        usedFirst.add(n);
        return n;
      }
    }
    return rng.pick(pool);
  };
  const surnames = rng.shuffle([...LAST]);

  // ── Households and people ──────────────────────────────────────────
  const sOkafor = surnames[0]!;
  const sLind = surnames[1]!;
  const sWhit = surnames[2]!;
  const sBell = surnames[3]!;
  const playerLast = opts.playerLast ?? surnames[4]!;
  const playerPronoun = opts.playerPronoun ?? "they";
  const playerFirst = opts.playerFirst ?? pickName(playerPronoun === "she" ? FIRST_F : playerPronoun === "he" ? FIRST_M : FIRST_X);

  const ownerAge = rng.int(41, 49);
  const specs: PersonSpec[] = [
    { id: "p.player", first: playerFirst, last: playerLast, age: rng.int(24, 29), pronoun: playerPronoun, household: "hh.player", sleepAt: 23, wakeAt: 7, skills: { cooking: 180 } },
    { id: "p.owner", first: pickName(FIRST_F), last: sOkafor, age: ownerAge, pronoun: "she", household: "hh.okafor", bias: { diligence: 0.5, warmth: 0.3 }, sleepAt: 22.5, wakeAt: 5.5, skills: { retail: 4000, cooking: 1500, social: 1200 } },
    { id: "p.manager", first: pickName(FIRST_M), last: sOkafor, age: ownerAge + rng.int(0, 4), pronoun: "he", household: "hh.okafor", bias: { diligence: 0.4, outgoing: 0.2 }, sleepAt: 23, wakeAt: 6.5, skills: { logistics: 5500, social: 700 } },
    { id: "p.teen", first: pickName(FIRST_KID), last: sOkafor, age: rng.int(15, 17), pronoun: "she", household: "hh.okafor", bias: { curiosity: 0.4, outgoing: 0.3 }, sleepAt: 23.5, wakeAt: 6.75, skills: { social: 300 } },
    { id: "p.elder", first: pickName(FIRST_M), last: sLind, age: rng.int(68, 76), pronoun: "he", household: "hh.lindqvist", bias: { warmth: 0.4, outgoing: -0.1, curiosity: 0.3 }, sleepAt: 22, wakeAt: 6, skills: { cooking: 2600, fitness: 300, woodwork: 9800, repair: 4400 } },
    { id: "p.cashier", first: pickName(FIRST_F), last: sWhit, age: rng.int(29, 35), pronoun: "she", household: "hh.whitfield", bias: { warmth: 0.5, outgoing: 0.4 }, sleepAt: 23, wakeAt: 6.25, skills: { retail: 1800, social: 900 } },
    { id: "p.sorter", first: pickName(FIRST_M), last: sWhit, age: rng.int(31, 37), pronoun: "he", household: "hh.whitfield", bias: { outgoing: -0.2, diligence: 0.2 }, sleepAt: 23, wakeAt: 7, skills: { logistics: 2400, fitness: 900 } },
    { id: "p.clerk", first: pickName(FIRST_M.concat(FIRST_X)), last: sBell, age: rng.int(21, 25), pronoun: "he", household: "hh.bell", bias: { outgoing: 0.3, diligence: -0.2 }, sleepAt: 0.5, wakeAt: 9, skills: { retail: 600 } },
  ];

  const people: Record<string, Person> = {};
  for (const s of specs) {
    const personRng = subRng(seed, "person", s.id);
    const birth = birthFor(personRng, s.age);
    const p: Person = {
      id: s.id, first: s.first, last: s.last, birth, pronoun: s.pronoun, householdId: s.household,
      homeId: null, homeName: "", look: look(personRng, s.age), traits: traits(personRng, s.bias),
      skills: { cooking: 60, logistics: 0, retail: 0, social: 120, fitness: 200, repair: 0, woodwork: 0, sewing: 0, electronics: 0, firstaid: 0, ...s.skills },
      theory: {}, profs: {}, quals: s.age >= 19 ? ["high_school"] : [], skillUsed: {},
      needs: { kcal: 1100 + personRng.int(0, 400), water: 1500, energy: 88, hygiene: 62, bladder: 42, fun: 60, social: 55, awakeMinutes: 0 },
      body: newBody(subRng(seed, "body", s.id), s.age, s.pronoun), outfit: { ...OUTFITS.everyday! },
      wardrobe: s.id === "p.player" ? ["light", "everyday", "sweater", "jacket"] : ["light", "everyday", "sweater", "raincoat", "jacket", "coat"], prescriptions: {},
      moodlets: [], bagId: `bag.${s.id}`, accountId: `acct.${s.id}`, positionIds: [], away: null, awayUntil: 0,
      pos: { x: 0, y: 0 }, facing: Math.PI / 2, moving: false, running: false, path: null, plan: null, activity: null,
      thinkAt: 0, relationships: {}, memories: [], sleepAt: s.sleepAt, wakeAt: s.wakeAt, say: null, isPlayer: s.id === "p.player", counters: {},
    };
    people[s.id] = p;
    containers[p.bagId] = newContainer(p.bagId, p.id, `${p.first}'s bag`, 18, { kind: "bag" });
    ledger.open(p.accountId, p.id, `${p.first} ${p.last} — checking`, "person", currency);
  }
  const P = people;
  P["p.teen"]!.student = { school: "Lakeview High School", leave: 7.5, back: 15.75 };

  const households: Record<string, Household> = {};
  const homeOf: Record<string, string> = { "hh.player": "home1", "hh.okafor": "home2", "hh.lindqvist": "home3", "hh.whitfield": "home4" };
  const hhDefs: Array<[string, string, string[], number, number]> = [
    // id, name, members, monthly rent (US cents), years since move-in
    ["hh.player", `${playerLast} household`, ["p.player"], 145000, 0],
    ["hh.okafor", `${sOkafor} family`, ["p.owner", "p.manager", "p.teen"], 0, rng.int(13, 17)],
    ["hh.lindqvist", `${sLind} household`, ["p.elder"], 0, rng.int(34, 41)],
    ["hh.whitfield", `${sWhit} household`, ["p.cashier", "p.sorter"], 168000, rng.int(2, 4)],
    ["hh.bell", `${sBell} household`, ["p.clerk"], 98000, 1],
  ];
  for (const [id, name, members, rentUs, years] of hhDefs) {
    const homeId = homeOf[id] ?? null;
    const b = homeId ? map.buildingById[homeId]! : null;
    const hh: Household = {
      id, name, homeId, members, storage: [], accountId: `acct.${id}`, rent: rentUs ? Math.round(localPrice(rentUs, country) / 100) * 100 : 0,
      landlord: rentUs ? "Harbor Property Management" : "", movedIn: START_YEAR - years,
    };
    households[id] = hh;
    ledger.open(hh.accountId, id, `${name} — joint`, "person", currency);
    for (const m of members) {
      const p = P[m]!;
      p.homeId = homeId;
      p.homeName = b ? b.address : "Apartment on Harbor Road (across town)";
    }
    if (b) {
      for (const f of map.furniture) {
        if (f.buildingId !== b.id) continue;
        if (f.kind === "fridge" || f.kind === "cupboard") {
          const fridge = f.kind === "fridge";
          containers[f.id] = newContainer(f.id, id, f.label, fridge ? 120 : 90, { rotRate: fridge ? 0.25 : 1, kind: fridge ? "fridge" : "cupboard" });
          hh.storage.push(f.id);
          if (fridge) {
            containers[freezerId(f.id)] = newContainer(freezerId(f.id), id, "Freezer compartment", 35, { kind: "freezer", rotRate: 0.02, at: f.id });
            hh.storage.push(freezerId(f.id));
          }
        }
      }
    }
  }

  // ── Businesses and jobs ────────────────────────────────────────────
  const marketFounded = START_YEAR - rng.int(9, 14);
  const depotFounded = START_YEAR - rng.int(18, 26);
  const shelvesOf: Record<string, string> = {};
  for (const f of map.furniture) if (f.buildingId === "market" && f.kind === "shelf" && f.shelf) shelvesOf[f.shelf] = f.id;
  const market: Business = {
    id: "biz.market", name: "Maple Market", kind: "grocery", buildingId: "market", ownerId: "p.owner", ownerName: `${P["p.owner"]!.first} ${sOkafor}`,
    founded: marketFounded, accountId: "acct.biz.market", open: 7, close: 22, days: [0, 1, 2, 3, 4, 5, 6], positions: [], shelves: {}, par: {}, prices: {},
    serviceRate: 0, openShifts: {}, history: [], totals: {},
  };
  for (const sku of Object.values(SKUS)) {
    if ((sku.sold ?? "grocery") !== "grocery") continue;
    const shelfId = shelvesOf[sku.shelf]!;
    market.shelves[sku.id] = shelfId;
    market.prices[sku.id] = localPrice(sku.usPrice, country);
    market.par[sku.id] = ITEMS[sku.item]?.durable ? 2 : sku.units >= 6 ? 6 : 10;
    if (!containers[shelfId]) {
      const f = map.furnitureById[shelfId]!;
      const chilled = sku.shelf === "dairy" || sku.shelf === "frozen";
      containers[shelfId] = newContainer(shelfId, market.id, f.label, 400, { rotRate: sku.shelf === "frozen" ? 0.02 : chilled ? 0.25 : 1, kind: "shelf" });
    }
  }
  const stockroom = map.furniture.find((f) => f.buildingId === "market" && f.kind === "crates")!;
  containers[stockroom.id] = newContainer(stockroom.id, market.id, "Stockroom", 2000, { rotRate: 0.5, kind: "stock" });

  const depot: Business = {
    id: "biz.depot", name: "Lakeview Parcel Depot", kind: "parcel_depot", buildingId: "depot", ownerId: null, ownerName: "Lakeview Logistics Co-operative",
    founded: depotFounded, accountId: "acct.biz.depot", open: 6, close: 20, days: [0, 1, 2, 3, 4, 5], positions: [], shelves: {}, par: {}, prices: {},
    serviceRate: Math.round(localPrice(62, country)), openShifts: {}, history: [], totals: {},
  };
  const breakFridge = map.furniture.find((f) => f.buildingId === "depot" && f.kind === "fridge")!;
  containers[breakFridge.id] = newContainer(breakFridge.id, depot.id, "Break room fridge", 80, { rotRate: 0.25, kind: "fridge" });

  const businesses: Record<string, Business> = { [market.id]: market, [depot.id]: depot };
  ledger.open(market.accountId, market.id, "Maple Market — business account", "business", currency);
  ledger.open(depot.accountId, depot.id, "Lakeview Parcel Depot — business account", "business", currency);
  const external = `ext.${currency}`;
  ledger.open(external, "external", "Wider economy (outside the neighbourhood)", "external", currency);

  const wage = (usCentsPerHour: number) => Math.round(localPrice(usCentsPerHour, country));
  const positions: Record<string, Position> = {};
  const benches = map.furniture.filter((f) => f.kind === "bench_work").map((f) => f.id);
  const register = map.furniture.find((f) => f.kind === "register")!.id;
  const mgrDesk = map.furniture.find((f) => f.buildingId === "depot" && f.kind === "desk")!.id;
  const addPos = (pos: Omit<Position, "overtimeUntil">) => {
    positions[pos.id] = { ...pos, overtimeUntil: 0 };
    businesses[pos.businessId]!.positions.push(pos.id);
    if (pos.holderId) P[pos.holderId]!.positionIds.push(pos.id);
  };
  addPos({ id: "pos.sorter.player", businessId: depot.id, title: "Parcel sorter (part-time)", wage: wage(1750), shift: { days: [0, 1, 2, 3, 4], start: 10, end: 16 }, station: "bench_work", stationId: benches[0], holderId: "p.player", skill: "logistics", minAge: 18 });
  addPos({ id: "pos.sorter.2", businessId: depot.id, title: "Parcel sorter", wage: wage(1900), shift: { days: [0, 1, 2, 3, 4], start: 8, end: 16.5 }, station: "bench_work", stationId: benches[1], holderId: "p.sorter", skill: "logistics", minAge: 18 });
  addPos({ id: "pos.depot.manager", businessId: depot.id, title: "Shift manager", wage: wage(3100), shift: { days: [0, 1, 2, 3, 4], start: 8, end: 17 }, station: "desk", stationId: mgrDesk, holderId: "p.manager", skill: "logistics", minAge: 18 });
  addPos({ id: "pos.market.owner", businessId: market.id, title: "Owner and manager", wage: 0, shift: { days: [0, 1, 2, 3, 4, 5], start: 7, end: 12 }, station: "register", stationId: register, holderId: "p.owner", skill: "retail", minAge: 18 });
  addPos({ id: "pos.market.day", businessId: market.id, title: "Cashier (day)", wage: wage(1600), shift: { days: [0, 1, 2, 3, 4, 5, 6], start: 12, end: 17 }, station: "register", stationId: register, holderId: "p.cashier", skill: "retail", minAge: 16 });
  addPos({ id: "pos.market.eve", businessId: market.id, title: "Cashier (evening)", wage: wage(1600), shift: { days: [0, 1, 2, 3, 4, 5, 6], start: 17, end: 22 }, station: "register", stationId: register, holderId: "p.clerk", skill: "retail", minAge: 16 });
  addPos({ id: "pos.market.sun", businessId: market.id, title: "Cashier (Sunday morning)", wage: wage(1600), shift: { days: [6], start: 7, end: 12 }, station: "register", stationId: register, holderId: null, skill: "retail", minAge: 16 });

  // ── Starting balances: savings accumulated before the player arrives ─
  // Money enters the simulated area from the wider economy, recorded as
  // opening balances (past wages and savings), never invented later.
  const seedMoney = (acct: string, usCents: number, memo: string) => {
    const amt = Math.round(localPrice(usCents, country));
    const r = ledger.transfer(external, acct, amt, "opening", memo, 0);
    if (!r.ok) throw new Error(r.reason);
  };
  seedMoney(P["p.player"]!.accountId, 128418, "Opening balance — savings from your previous job");
  seedMoney(P["p.owner"]!.accountId, 640000, "Opening balance");
  seedMoney(P["p.manager"]!.accountId, 410000, "Opening balance");
  seedMoney(P["p.teen"]!.accountId, 21000, "Opening balance — summer job savings");
  seedMoney(P["p.elder"]!.accountId, 1880000, "Opening balance — retirement savings");
  seedMoney(P["p.cashier"]!.accountId, 235000, "Opening balance");
  seedMoney(P["p.sorter"]!.accountId, 182000, "Opening balance");
  seedMoney(P["p.clerk"]!.accountId, 64000, "Opening balance");
  seedMoney(households["hh.okafor"]!.accountId, 520000, "Opening balance — household account");
  seedMoney(market.accountId, 1450000, "Opening balance — working capital");
  seedMoney(depot.accountId, 3800000, "Opening balance — working capital");

  // ── Initial stock: shelves at par, homes stocked from earlier shopping ─
  const shelfAges: Record<string, number> = {};
  for (const skuId of Object.keys(market.shelves)) shelfAges[skuId] = rng.int(0, 36);
  const stock = (hh: string, item: string, qty: number, ageHours: number) => {
    const ids = households[hh]!.storage;
    for (const cid of ids) {
      const c = containers[cid]!;
      const def = ITEMS[item]!;
      const want = def.frozen ? "freezer" : def.chilled ? "fridge" : "cupboard";
      if (c.kind !== want) continue;
      if (addItems(c, item, qty, "purchase:before-start", ageHours * TICKS_PER_HOUR) > 0) return;
    }
  };
  // The player moved in last week: a thin fridge and a few staples.
  stock("hh.player", "egg", 3, 70);
  stock("hh.player", "milk_cup", 2, 50);
  stock("hh.player", "bread_slice", 5, 60);
  stock("hh.player", "coffee_grounds", 6, 100);
  stock("hh.player", "cereal_bowl", 2, 200);
  stock("hh.player", "soup_can", 1, 300);
  stock("hh.player", "apple", 1, 40);
  for (const hh of ["hh.okafor", "hh.lindqvist", "hh.whitfield"]) {
    const size = households[hh]!.members.length;
    stock(hh, "egg", 4 * size, rng.int(10, 60));
    stock(hh, "milk_cup", 3 * size, rng.int(5, 30));
    stock(hh, "bread_slice", 6 * size, rng.int(5, 40));
    stock(hh, "cheese_slice", 4 * size, rng.int(5, 40));
    stock(hh, "ham_slice", 3 * size, rng.int(5, 20));
    stock(hh, "pasta_dry", 3 * size, 200);
    stock(hh, "pasta_sauce", 2 * size, 200);
    stock(hh, "apple", 2 * size, rng.int(10, 80));
    stock(hh, "coffee_grounds", 8, 200);
    stock(hh, "soup_can", size, 400);
  }
  addItems(containers[breakFridge.id]!, "water_bottle", 12, "purchase:before-start", 0);

  // ── Relationships and history facts ────────────────────────────────
  const rel = (a: string, b: string, friendship: number, familiarity: number, tags: string[]) => {
    P[a]!.relationships[b] = { friendship, familiarity, lastTalk: -1, tags };
    P[b]!.relationships[a] = { friendship: friendship + rng.int(-6, 6), familiarity, lastTalk: -1, tags };
  };
  rel("p.owner", "p.manager", 72, 100, ["spouse"]);
  rel("p.owner", "p.teen", 64, 100, ["daughter"]);
  P["p.teen"]!.relationships["p.owner"]!.tags = ["mother"];
  rel("p.manager", "p.teen", 58, 100, ["daughter"]);
  P["p.teen"]!.relationships["p.manager"]!.tags = ["father"];
  rel("p.cashier", "p.sorter", 68, 100, ["spouse"]);
  rel("p.owner", "p.cashier", 38, 70, ["employee"]);
  P["p.cashier"]!.relationships["p.owner"]!.tags = ["boss", "neighbour"];
  rel("p.owner", "p.clerk", 22, 45, ["employee"]);
  P["p.clerk"]!.relationships["p.owner"]!.tags = ["boss"];
  rel("p.manager", "p.sorter", 30, 75, ["coworker", "neighbour"]);
  rel("p.elder", "p.owner", 41, 80, ["neighbour"]);
  rel("p.elder", "p.manager", 33, 70, ["neighbour"]);
  rel("p.elder", "p.teen", 46, 75, ["neighbour"]);
  rel("p.elder", "p.cashier", 30, 45, ["neighbour"]);
  rel("p.elder", "p.sorter", 18, 35, ["neighbour"]);
  rel("p.cashier", "p.clerk", 26, 50, ["coworker"]);
  rel("p.teen", "p.clerk", 12, 25, []);
  // The player is new: they met their manager at the interview last week.
  rel("p.player", "p.manager", 8, 15, ["boss"]);
  P["p.manager"]!.relationships["p.player"]!.tags = ["new hire"];

  const owner = P["p.owner"]!;
  const mgr = P["p.manager"]!;
  const teen = P["p.teen"]!;
  const elder = P["p.elder"]!;
  const cashier = P["p.cashier"]!;
  const sorter = P["p.sorter"]!;
  const clerk = P["p.clerk"]!;
  const okMoved = households["hh.okafor"]!.movedIn;
  const elderMoved = households["hh.lindqvist"]!.movedIn;
  const whitMoved = households["hh.whitfield"]!.movedIn;
  const marriedOk = owner.birth.y + rng.int(24, 29);
  const marriedWh = Math.max(cashier.birth.y + 23, START_YEAR - rng.int(4, 8));
  facts.push(
    { year: elderMoved, text: `${elder.first} ${elder.last} and his late wife bought 21 Maple Street, the oldest house on the block.`, about: [elder.id] },
    { year: depotFounded, text: `Lakeview Parcel Depot opened on Maple Street as a regional sorting hub, run by a co-operative of local carriers.`, about: ["biz.depot"] },
    { year: marriedOk, text: `${owner.first} and ${mgr.first} ${sOkafor} married.`, about: [owner.id, mgr.id] },
    { year: teen.birth.y, text: `${teen.first} ${sOkafor} was born.`, about: [teen.id, owner.id, mgr.id] },
    { year: okMoved, text: `The ${sOkafor} family moved into 14 Maple Street.`, about: [owner.id, mgr.id, teen.id] },
    { year: okMoved + 1, text: `${mgr.first} ${sOkafor} started at the parcel depot as a sorter.`, about: [mgr.id, "biz.depot"] },
    { year: marketFounded, text: `${owner.first} ${sOkafor} opened Maple Market in the old hardware store on the corner.`, about: [owner.id, "biz.market"] },
    { year: Math.min(START_YEAR - 1, marketFounded + rng.int(3, 6)), text: `${mgr.first} ${sOkafor} was promoted to shift manager at the depot.`, about: [mgr.id, "biz.depot"] },
    { year: START_YEAR - rng.int(2, 5), text: `${elder.first} ${elder.last} retired after forty years as a carpenter; his wife Marit died the following winter.`, about: [elder.id] },
    { year: marriedWh, text: `${cashier.first} and ${sorter.first} ${sWhit} married.`, about: [cashier.id, sorter.id] },
    { year: whitMoved, text: `The ${sWhit}s began renting 23 Maple Street.`, about: [cashier.id, sorter.id] },
    { year: whitMoved, text: `${cashier.first} ${sWhit} took the day cashier job at Maple Market.`, about: [cashier.id, "biz.market"] },
    { year: START_YEAR - 1, text: `${clerk.first} ${clerk.last} started working evenings at Maple Market while studying.`, about: [clerk.id, "biz.market"] },
    { year: START_YEAR, text: `You moved into 12 Maple Street and were hired as a part-time parcel sorter.`, about: ["p.player", "biz.depot"] },
  );
  facts.sort((a, b) => a.year - b.year);

  for (const p of Object.values(P)) {
    p.counters = {};
    p.memories.push({ tick: 0, text: p.isPlayer ? "Moved into 12 Maple Street last week." : `Has lived on Maple Street for years.`, tone: 1 });
  }

  // ── Starting positions: 6:55 AM on the first morning ──────────────
  const state: GameState = {
    schema: SAVE_SCHEMA, worldId: `w-${seed.toString(36)}`, worldName: "Maple Street, Lakeview", seed, genVersion: GEN_VERSION, country: country.code, currency,
    tick: 0, rng: (seed ^ 0x9e3779b9) >>> 0, nextId: 1, playerId: "p.player", people: P, households, businesses, positions, containers,
    ledger: ledger.state, receipts: {}, receiptOrder: [], log: [], facts, decisions: [], debts: [], fixtures: {}, jobs: {}, provisioned: {}, skip: null, speed: 1, daily: {},
    fidelity: { fine: 0, coarseDays: 0 }, externalAccount: external, createdTick: 0,
  };
  // Opening shop stock and the things households already own, each with a recorded origin.
  for (const skuId of Object.keys(market.shelves)) stockShelf(state, market, skuId, market.par[skuId]!, `wholesale:${skuId}`, shelfAges[skuId]! * TICKS_PER_HOUR);
  ensureProvisions(state, map);
  for (const p of Object.values(P)) {
    p.needs.kcal = Math.min(p.needs.kcal, KCAL_FULL);
    p.needs.water = Math.min(p.needs.water, WATER_FULL);
    if (p.homeId) {
      const bed = map.furniture.find((f) => f.buildingId === p.homeId && f.kind === "bed")!;
      p.pos = { x: bed.use.x, y: bed.use.y };
    } else {
      p.pos = { ...map.spots["bus"]! };
      p.away = p.homeName;
      // Comes in on the bus 45 minutes before the first shift of the day.
      const first = Object.values(positions).filter((x) => x.holderId === p.id).map((x) => x.shift.start).sort((a, b) => a - b)[0] ?? 12;
      p.awayUntil = Math.round((first - 0.75) * TICKS_PER_HOUR);
    }
  }
  return { state, map };
}

export function startingTick(): number {
  return Math.round(6.9 * TICKS_PER_HOUR);
}
