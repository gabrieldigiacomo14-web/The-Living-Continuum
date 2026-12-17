// The physical neighbourhood. Geometry is generated deterministically from
// the world seed and a generation version, so it is never stored in a save:
// saves keep only what changed (container contents, people, money…).
//
// Coordinates are continuous metres. The 1 m ground grid and the 0.5 m
// navigation grid are acceleration structures, not movement constraints.

import { Rng, subRng } from "../core/rng";

export const GEN_VERSION = 1;
export const WALL_T = 0.24;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const enum Ground {
  Grass = 0,
  Road = 1,
  Sidewalk = 2,
  Path = 3,
  Wood = 4,
  Tile = 5,
  Shop = 6,
  Concrete = 7,
  Crosswalk = 8,
  Water = 9,
  Carpet = 10,
}

export type Side = "N" | "S" | "E" | "W";

export interface Door extends Rect {
  id: string;
  buildingId: string;
  exterior: boolean;
  /** Household that holds the key; undefined = open to the public. */
  privateTo?: string;
  /** True when the wall the door sits in runs east–west. */
  horizontal: boolean;
}

export interface Room {
  id: string;
  name: string;
  rect: Rect;
  ground: Ground;
  buildingId: string;
}

export type BuildingKind = "home" | "shop" | "workplace";

export interface Building {
  id: string;
  name: string;
  kind: BuildingKind;
  rect: Rect;
  address: string;
  /** Household or business that occupies it. */
  occupantId: string;
  wallColor: string;
  roofColor: string;
  rooms: Room[];
  /** Point just outside the front door. */
  entry: { x: number; y: number };
}

export type FurnitureKind =
  | "bed" | "wardrobe" | "desk" | "toilet" | "sink" | "shower" | "fridge" | "cupboard" | "stove" | "counter"
  | "coffee_maker" | "table" | "chair" | "couch" | "tv" | "bookshelf" | "plant" | "rug"
  | "shelf" | "register" | "bench_work" | "parcel_shelf" | "crates" | "park_bench" | "bus_stop" | "mailbox" | "workbench";

export interface Furniture {
  id: string;
  kind: FurnitureKind;
  rect: Rect;
  buildingId: string | null;
  roomId: string | null;
  /** Where a person stands to use it. */
  use: { x: number; y: number };
  /** Side of the object the user stands on. */
  side: Side;
  solid: boolean;
  label: string;
  /** Shop shelf category, for shelves. */
  shelf?: string;
  /** Second standing point (staff side of a register). */
  staff?: { x: number; y: number };
}

export interface Prop {
  kind: "tree" | "bush" | "lamp" | "flowers" | "pond" | "hydrant" | "car";
  x: number;
  y: number;
  r: number;
  variant: number;
}

export interface WorldMap {
  seed: number;
  genVersion: number;
  width: number;
  height: number;
  name: string;
  ground: Uint8Array;
  walls: Rect[];
  doors: Door[];
  buildings: Building[];
  furniture: Furniture[];
  props: Prop[];
  /** Named places: bus stop, park benches, map exits. */
  spots: Record<string, { x: number; y: number }>;
  furnitureById: Record<string, Furniture>;
  buildingById: Record<string, Building>;
}

export function rectContains(r: Rect, x: number, y: number, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

export function buildingAt(map: WorldMap, x: number, y: number): Building | null {
  for (const b of map.buildings) if (rectContains(b.rect, x, y)) return b;
  return null;
}

export function roomAt(map: WorldMap, x: number, y: number): Room | null {
  const b = buildingAt(map, x, y);
  if (!b) return null;
  for (const r of b.rooms) if (rectContains(r.rect, x, y)) return r;
  return b.rooms[0] ?? null;
}

export function groundAt(map: WorldMap, x: number, y: number): Ground {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return Ground.Grass;
  return map.ground[ty * map.width + tx] as Ground;
}

function fill(map: WorldMap, r: Rect, g: Ground): void {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(map.width, Math.ceil(r.x + r.w));
  const y1 = Math.min(map.height, Math.ceil(r.y + r.h));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) map.ground[y * map.width + x] = g;
}

interface DoorSpec {
  at: number;
  w?: number;
  exterior?: boolean;
  privateTo?: string;
}

/** Places rooms, walls, doors and furniture in building-local coordinates. */
class BuildingBuilder {
  b: Building;
  private n = 0;
  constructor(
    private map: WorldMap,
    id: string,
    name: string,
    kind: BuildingKind,
    private ox: number,
    private oy: number,
    private W: number,
    private H: number,
    private flipX: boolean,
    private flipY: boolean,
    occupantId: string,
    address: string,
    wallColor: string,
    roofColor: string,
  ) {
    this.b = { id, name, kind, rect: { x: ox, y: oy, w: W, h: H }, address, occupantId, wallColor, roofColor, rooms: [], entry: { x: ox, y: oy } };
    map.buildings.push(this.b);
    map.buildingById[id] = this.b;
  }

  private tx(lx: number, lw = 0): number {
    return this.ox + (this.flipX ? this.W - lx - lw : lx);
  }
  private ty(ly: number, lh = 0): number {
    return this.oy + (this.flipY ? this.H - ly - lh : ly);
  }
  private side(s: Side): Side {
    if (this.flipX && (s === "E" || s === "W")) return s === "E" ? "W" : "E";
    if (this.flipY && (s === "N" || s === "S")) return s === "N" ? "S" : "N";
    return s;
  }

  room(name: string, lx: number, ly: number, lw: number, lh: number, ground: Ground): Room {
    const rect = { x: this.tx(lx, lw), y: this.ty(ly, lh), w: lw, h: lh };
    const room: Room = { id: `${this.b.id}.${name.toLowerCase().replace(/\s+/g, "_")}`, name, rect, ground, buildingId: this.b.id };
    this.b.rooms.push(room);
    fill(this.map, rect, ground);
    return room;
  }

  /** Horizontal wall along local y from lx0 to lx1 with door gaps. */
  hwall(ly: number, lx0: number, lx1: number, doors: DoorSpec[] = []): void {
    const y = this.ty(ly) - WALL_T / 2;
    let segs: Array<[number, number]> = [[lx0, lx1]];
    for (const d of doors) {
      const w = d.w ?? 1.0;
      const a = d.at - w / 2;
      const b = d.at + w / 2;
      segs = segs.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e] as [number, number]] : ([[s, a], [b, e]] as Array<[number, number]>).filter(([p, q]) => q - p > 0.01)));
      const dx = this.tx(a, w);
      const door: Door = { id: `${this.b.id}.d${this.n++}`, x: dx, y, w, h: WALL_T, buildingId: this.b.id, exterior: !!d.exterior, privateTo: d.privateTo, horizontal: true };
      this.map.doors.push(door);
      if (d.exterior) {
        const outward = (ly <= 0.01) !== this.flipY ? -1 : 1;
        this.b.entry = { x: dx + w / 2, y: this.ty(ly) + outward * 1.0 };
      }
    }
    for (const [s, e] of segs) this.map.walls.push({ x: this.tx(s, e - s) - (s === lx0 ? WALL_T / 2 : 0), y, w: e - s + (s === lx0 ? WALL_T / 2 : 0) + (e === lx1 ? WALL_T / 2 : 0), h: WALL_T });
  }

  vwall(lx: number, ly0: number, ly1: number, doors: DoorSpec[] = []): void {
    const x = this.tx(lx) - WALL_T / 2;
    let segs: Array<[number, number]> = [[ly0, ly1]];
    for (const d of doors) {
      const w = d.w ?? 1.0;
      const a = d.at - w / 2;
      const b = d.at + w / 2;
      segs = segs.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e] as [number, number]] : ([[s, a], [b, e]] as Array<[number, number]>).filter(([p, q]) => q - p > 0.01)));
      const dy = this.ty(a, w);
      const door: Door = { id: `${this.b.id}.d${this.n++}`, x, y: dy, w: WALL_T, h: w, buildingId: this.b.id, exterior: !!d.exterior, privateTo: d.privateTo, horizontal: false };
      this.map.doors.push(door);
      if (d.exterior) {
        const outward = (lx <= 0.01) !== this.flipX ? -1 : 1;
        this.b.entry = { x: this.tx(lx) + outward * 1.0, y: dy + w / 2 };
      }
    }
    for (const [s, e] of segs) this.map.walls.push({ x, y: this.ty(s, e - s), w: WALL_T, h: e - s });
  }

  furn(kind: FurnitureKind, lx: number, ly: number, lw: number, lh: number, side: Side, label: string, opts: Partial<Furniture> = {}): Furniture {
    const rect = { x: this.tx(lx, lw), y: this.ty(ly, lh), w: lw, h: lh };
    const s = this.side(side);
    const off = 0.45;
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const use = s === "N" ? { x: cx, y: rect.y - off } : s === "S" ? { x: cx, y: rect.y + rect.h + off } : s === "W" ? { x: rect.x - off, y: cy } : { x: rect.x + rect.w + off, y: cy };
    const room = this.b.rooms.find((r) => rectContains(r.rect, cx, cy)) ?? null;
    const f: Furniture = { id: `${this.b.id}.${kind}${this.n++}`, kind, rect, buildingId: this.b.id, roomId: room?.id ?? null, use, side: s, solid: true, label, ...opts };
    if (kind === "register") {
      // Staff stand on the opposite side of the counter from customers.
      f.staff = s === "N" ? { x: cx, y: rect.y + rect.h + off } : s === "S" ? { x: cx, y: rect.y - off } : s === "W" ? { x: rect.x + rect.w + off, y: cy } : { x: rect.x - off, y: cy };
    }
    this.map.furniture.push(f);
    this.map.furnitureById[f.id] = f;
    return f;
  }

  outerWalls(doors: { N?: DoorSpec[]; S?: DoorSpec[]; E?: DoorSpec[]; W?: DoorSpec[] }): void {
    this.hwall(0, 0, this.W, doors.N);
    this.hwall(this.H, 0, this.W, doors.S);
    this.vwall(0, 0, this.H, doors.W);
    this.vwall(this.W, 0, this.H, doors.E);
  }
}

const HOME_WALLS = ["#E9D8C0", "#DCCBB4", "#E4D2C4", "#D9D3BE"];
const HOME_ROOFS = ["#B5654F", "#8A6A5A", "#6F8479", "#9A7B4F"];

/** A 14 × 12 m single-storey home: bedroom, bathroom, kitchen, living room. */
function buildHome(map: WorldMap, id: string, householdId: string, name: string, address: string, ox: number, oy: number, flipX: boolean, flipY: boolean, style: number): Building {
  const bb = new BuildingBuilder(map, id, name, "home", ox, oy, 14, 12, flipX, flipY, householdId, address, HOME_WALLS[style % 4]!, HOME_ROOFS[style % 4]!);
  bb.room("Living room", 0, 6, 14, 6, Ground.Wood);
  bb.room("Bedroom", 0, 0, 6, 6, Ground.Carpet);
  bb.room("Bathroom", 6, 0, 3, 6, Ground.Tile);
  bb.room("Kitchen", 9, 0, 5, 6, Ground.Tile);
  bb.outerWalls({ S: [{ at: 11, w: 1.1, exterior: true, privateTo: householdId }] });
  bb.hwall(6, 0, 9, [{ at: 3, w: 1.0 }, { at: 7.5, w: 1.0 }]);
  bb.vwall(6, 0, 6);
  bb.vwall(9, 0, 6);
  // Bedroom
  bb.furn("bed", 0.35, 0.4, 1.6, 2.1, "E", "Bed");
  bb.furn("wardrobe", 3.6, 0.3, 1.6, 0.6, "S", "Wardrobe");
  bb.furn("desk", 0.35, 4.3, 1.5, 0.7, "N", "Desk and computer");
  // Bathroom
  bb.furn("toilet", 6.35, 0.35, 0.6, 0.75, "S", "Toilet");
  bb.furn("sink", 7.9, 0.3, 0.75, 0.5, "S", "Bathroom sink");
  bb.furn("shower", 6.3, 2.6, 0.95, 0.95, "E", "Shower");
  // Kitchen
  bb.furn("fridge", 9.3, 0.3, 0.8, 0.8, "S", "Refrigerator");
  bb.furn("counter", 10.2, 0.3, 1.0, 0.65, "S", "Kitchen counter");
  bb.furn("coffee_maker", 11.25, 0.3, 0.5, 0.65, "S", "Coffee maker");
  bb.furn("stove", 11.85, 0.3, 0.8, 0.65, "S", "Stove");
  bb.furn("sink", 12.75, 0.3, 0.9, 0.65, "S", "Kitchen sink");
  bb.furn("cupboard", 13.25, 2.0, 0.55, 1.6, "W", "Pantry cupboard");
  bb.furn("table", 10.6, 3.4, 1.6, 1.0, "S", "Dining table");
  // Living room
  bb.furn("tv", 4.4, 6.25, 1.5, 0.4, "S", "Television");
  bb.furn("couch", 4.05, 9.0, 2.2, 0.9, "N", "Couch");
  bb.furn("bookshelf", 0.3, 7.6, 0.5, 1.8, "E", "Bookshelf");
  bb.furn("plant", 0.4, 10.9, 0.6, 0.6, "E", "Houseplant");
  bb.furn("rug", 3.9, 7.1, 2.6, 1.6, "S", "Rug", { solid: false });
  return bb.b;
}

function buildMarket(map: WorldMap, ox: number, oy: number): Building {
  const bb = new BuildingBuilder(map, "market", "Maple Market", "shop", ox, oy, 22, 18, false, false, "biz.market", "40 Maple Street", "#E6DCC6", "#7C8F86");
  bb.room("Sales floor", 0, 0, 22, 18, Ground.Shop);
  bb.room("Stockroom", 15, 0, 7, 5, Ground.Concrete);
  bb.outerWalls({ S: [{ at: 11, w: 1.8, exterior: true }] });
  bb.vwall(15, 0, 5);
  bb.hwall(5, 15, 22, [{ at: 18.5, w: 1.0 }]);
  bb.furn("shelf", 0.6, 0.35, 5.0, 0.9, "S", "Dairy cooler", { shelf: "dairy" });
  bb.furn("shelf", 6.4, 0.35, 4.0, 0.9, "S", "Freezer case", { shelf: "frozen" });
  bb.furn("shelf", 2.0, 4.6, 4.5, 1.2, "S", "Produce stand", { shelf: "produce" });
  bb.furn("shelf", 2.0, 8.6, 4.5, 0.9, "S", "Bakery shelf", { shelf: "bakery" });
  bb.furn("shelf", 8.6, 4.6, 5.0, 0.9, "S", "Pantry aisle", { shelf: "pantry" });
  bb.furn("shelf", 8.6, 8.6, 5.0, 0.9, "S", "Drinks aisle", { shelf: "drinks" });
  bb.furn("shelf", 15.6, 7.6, 4.5, 0.9, "S", "Snacks", { shelf: "snacks" });
  bb.furn("shelf", 15.6, 11.0, 4.5, 0.9, "S", "Household goods", { shelf: "household" });
  bb.furn("register", 13.4, 14.2, 3.2, 0.9, "S", "Checkout");
  bb.furn("crates", 16.0, 0.6, 2.0, 1.6, "S", "Stock crates");
  bb.furn("crates", 19.4, 0.6, 2.0, 1.6, "S", "Stock crates");
  bb.furn("plant", 0.5, 16.8, 0.7, 0.7, "E", "Potted fern");
  return bb.b;
}

function buildDepot(map: WorldMap, ox: number, oy: number): Building {
  const bb = new BuildingBuilder(map, "depot", "Lakeview Parcel Depot", "workplace", ox, oy, 26, 16, false, false, "biz.depot", "45 Maple Street", "#D6D0C4", "#6E7B8A");
  bb.room("Sorting floor", 0, 0, 26, 16, Ground.Concrete);
  bb.room("Break room", 18, 0, 8, 6, Ground.Tile);
  bb.outerWalls({ N: [{ at: 6, w: 1.8, exterior: true }] });
  bb.vwall(18, 0, 6, [{ at: 4, w: 1.0 }]);
  bb.hwall(6, 18, 26);
  bb.furn("bench_work", 2.6, 5.0, 2.6, 1.0, "S", "Sorting bench 1");
  bb.furn("bench_work", 7.6, 5.0, 2.6, 1.0, "S", "Sorting bench 2");
  bb.furn("bench_work", 2.6, 9.4, 2.6, 1.0, "S", "Sorting bench 3");
  bb.furn("bench_work", 7.6, 9.4, 2.6, 1.0, "S", "Sorting bench 4");
  bb.furn("parcel_shelf", 1.2, 14.6, 8.0, 0.9, "N", "Outbound shelving");
  bb.furn("parcel_shelf", 11.0, 14.6, 6.0, 0.9, "N", "Outbound shelving");
  bb.furn("crates", 13.2, 4.2, 2.2, 2.2, "S", "Inbound pallets");
  bb.furn("desk", 13.4, 9.6, 1.6, 0.8, "S", "Shift manager's desk");
  bb.furn("fridge", 18.5, 0.35, 0.8, 0.8, "S", "Break room fridge");
  bb.furn("coffee_maker", 19.6, 0.35, 0.6, 0.6, "S", "Coffee maker");
  bb.furn("counter", 20.4, 0.35, 1.4, 0.6, "S", "Break room counter");
  bb.furn("sink", 22.0, 0.35, 0.8, 0.6, "S", "Break room sink");
  bb.furn("toilet", 25.0, 0.4, 0.6, 0.75, "S", "Staff toilet");
  bb.furn("table", 21.4, 3.2, 1.8, 1.0, "S", "Break table");
  return bb.b;
}

function outdoor(map: WorldMap, kind: FurnitureKind, x: number, y: number, w: number, h: number, side: Side, label: string, id: string): Furniture {
  const rect = { x, y, w, h };
  const off = 0.45;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const use = side === "N" ? { x: cx, y: y - off } : side === "S" ? { x: cx, y: y + h + off } : side === "W" ? { x: x - off, y: cy } : { x: x + w + off, y: cy };
  const f: Furniture = { id, kind, rect, buildingId: null, roomId: null, use, side, solid: true, label };
  map.furniture.push(f);
  map.furnitureById[id] = f;
  return f;
}

export interface HomeSite {
  id: string;
  householdId: string;
  address: string;
}

export const HOME_SITES: HomeSite[] = [
  { id: "home1", householdId: "hh.player", address: "12 Maple Street" },
  { id: "home2", householdId: "hh.okafor", address: "14 Maple Street" },
  { id: "home3", householdId: "hh.lindqvist", address: "21 Maple Street" },
  { id: "home4", householdId: "hh.whitfield", address: "23 Maple Street" },
];

export function generateMap(seed: number): WorldMap {
  const W = 120;
  const H = 84;
  const map: WorldMap = {
    seed, genVersion: GEN_VERSION, width: W, height: H, name: "Maple Street", ground: new Uint8Array(W * H),
    walls: [], doors: [], buildings: [], furniture: [], props: [], spots: {}, furnitureById: {}, buildingById: {},
  };
  const rng: Rng = subRng(seed, "map", GEN_VERSION);

  // Streets: Maple Street runs east–west, Lakeview Avenue north–south.
  fill(map, { x: 0, y: 35, w: W, h: 3 }, Ground.Sidewalk);
  fill(map, { x: 0, y: 46, w: W, h: 3 }, Ground.Sidewalk);
  fill(map, { x: 53, y: 0, w: 3, h: H }, Ground.Sidewalk);
  fill(map, { x: 64, y: 0, w: 3, h: H }, Ground.Sidewalk);
  fill(map, { x: 0, y: 38, w: W, h: 8 }, Ground.Road);
  fill(map, { x: 56, y: 0, w: 8, h: H }, Ground.Road);
  fill(map, { x: 53, y: 38, w: 3, h: 8 }, Ground.Crosswalk);
  fill(map, { x: 64, y: 38, w: 3, h: 8 }, Ground.Crosswalk);
  fill(map, { x: 56, y: 35, w: 8, h: 3 }, Ground.Crosswalk);
  fill(map, { x: 56, y: 46, w: 8, h: 3 }, Ground.Crosswalk);
  // Mid-block crossings so the walk from the homes is natural.
  fill(map, { x: 26, y: 38, w: 3, h: 8 }, Ground.Crosswalk);
  fill(map, { x: 84, y: 38, w: 3, h: 8 }, Ground.Crosswalk);

  // Front walks from the pavement to each door.
  const walk = (x: number, y0: number, y1: number, w = 2) => fill(map, { x: x - w / 2, y: Math.min(y0, y1), w, h: Math.abs(y1 - y0) }, Ground.Path);
  walk(21, 30, 35);
  walk(35, 30, 35);
  walk(21, 49, 54);
  walk(35, 49, 54);
  fill(map, { x: 72, y: 32, w: 18, h: 3 }, Ground.Path); // market forecourt
  walk(81, 32, 35, 4);
  walk(78, 49, 54, 4);
  // Lane to the park between the southern homes, and the park paths.
  walk(28, 49, 70);
  fill(map, { x: 6, y: 74, w: 44, h: 2 }, Ground.Path);
  fill(map, { x: 27, y: 70, w: 2, h: 5 }, Ground.Path);

  buildHome(map, "home1", "hh.player", "12 Maple Street", "12 Maple Street", 10, 18, false, false, 0);
  buildHome(map, "home2", "hh.okafor", "The Okafor home", "14 Maple Street", 32, 18, true, false, 1);
  buildHome(map, "home3", "hh.lindqvist", "21 Maple Street", "21 Maple Street", 10, 54, false, true, 2);
  buildHome(map, "home4", "hh.whitfield", "The Whitfield home", "23 Maple Street", 32, 54, true, true, 3);
  buildMarket(map, 70, 14);
  buildDepot(map, 72, 54);

  // Park
  fill(map, { x: 36, y: 77, w: 8, h: 4 }, Ground.Water);
  map.props.push({ kind: "pond", x: 40, y: 79, r: 4, variant: 0 });
  outdoor(map, "park_bench", 14, 72.9, 1.8, 0.6, "S", "Park bench", "park.bench1");
  outdoor(map, "park_bench", 22, 72.9, 1.8, 0.6, "S", "Park bench", "park.bench2");
  outdoor(map, "park_bench", 33, 76.4, 1.8, 0.6, "N", "Park bench", "park.bench3");
  outdoor(map, "park_bench", 45, 72.9, 1.8, 0.6, "S", "Park bench", "park.bench4");
  // Bus stop on the north pavement, east end.
  outdoor(map, "bus_stop", 104, 35.1, 0.3, 0.3, "S", "Bus stop — Route 7 to downtown", "busstop");
  outdoor(map, "park_bench", 100.5, 35.05, 1.8, 0.55, "S", "Bus stop bench", "busstop.bench");
  map.spots["bus"] = { x: 104.2, y: 36.4 };
  map.spots["park"] = { x: 28, y: 75 };
  map.spots["pond"] = { x: 40, y: 76.2 };
  // Mailboxes
  outdoor(map, "mailbox", 22.6, 34.2, 0.4, 0.4, "S", "Mailbox — 12 Maple St", "mail1");
  outdoor(map, "mailbox", 33.0, 34.2, 0.4, 0.4, "S", "Mailbox — 14 Maple St", "mail2");

  // Trees, bushes and lamps. Kept off pavements, paths and buildings.
  const blockedForProps = (x: number, y: number, r: number): boolean => {
    for (const b of map.buildings) if (rectContains(b.rect, x, y, r + 1.2)) return true;
    for (const f of map.furniture) if (rectContains(f.rect, x, y, r + 1.0)) return true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (groundAt(map, x + dx * (r + 0.8), y + dy * (r + 0.8)) !== Ground.Grass) return true;
    for (const p of map.props) if (Math.hypot(p.x - x, p.y - y) < p.r + r + 1.5) return true;
    return false;
  };
  let placed = 0;
  for (let i = 0; i < 900 && placed < 70; i++) {
    const x = rng.range(2, W - 2);
    const y = rng.range(2, H - 2);
    const isTree = rng.chance(0.6);
    const r = isTree ? rng.range(0.35, 0.5) : rng.range(0.4, 0.7);
    if (blockedForProps(x, y, r)) continue;
    map.props.push({ kind: isTree ? "tree" : rng.chance(0.5) ? "bush" : "flowers", x, y, r, variant: rng.int(0, 3) });
    placed++;
  }
  for (let x = 8; x < W; x += 16) {
    if (x > 52 && x < 68) continue;
    map.props.push({ kind: "lamp", x, y: 35.4, r: 0.12, variant: 0 });
    map.props.push({ kind: "lamp", x: x + 8, y: 48.6, r: 0.12, variant: 0 });
  }
  return map;
}

/** Everything a body cannot walk through, as rectangles. */
export function solidRects(map: WorldMap): Rect[] {
  const out: Rect[] = [...map.walls];
  for (const f of map.furniture) if (f.solid) out.push(f.rect);
  for (const p of map.props) {
    if (p.kind === "tree" || p.kind === "lamp" || p.kind === "hydrant") out.push({ x: p.x - p.r * 0.7, y: p.y - p.r * 0.7, w: p.r * 1.4, h: p.r * 1.4 });
    if (p.kind === "pond") out.push({ x: p.x - p.r + 0.3, y: p.y - 1.7, w: p.r * 2 - 0.6, h: 3.4 });
  }
  // The edge of the map.
  out.push({ x: -1, y: -1, w: map.width + 2, h: 1 }, { x: -1, y: map.height, w: map.width + 2, h: 1 }, { x: -1, y: -1, w: 1, h: map.height + 2 }, { x: map.width, y: -1, w: 1, h: map.height + 2 });
  return out;
}
