// Pathfinding: A* over a 0.5 m grid, then string-pulling so bodies walk
// straight lines and cut corners smoothly instead of following cell centres.

import type { WorldMap } from "./map";
import { Solids } from "./collision";

export const NAV_CELL = 0.25;
export const AGENT_RADIUS = 0.28;
const NAV_CLEARANCE = AGENT_RADIUS - 0.01;

export interface Point {
  x: number;
  y: number;
}

export class NavGrid {
  cols: number;
  rows: number;
  /** 1 = blocked for everyone. */
  blocked: Uint8Array;
  /** Index + 1 of the private door covering this cell, 0 if none. */
  doorAt: Uint16Array;
  doorKeys: string[];
  private g: Float32Array;
  private parent: Int32Array;
  private stamp: Uint32Array;
  private closed: Uint32Array;
  private gen = 0;
  private heap: number[] = [];
  private f: Float32Array;

  constructor(public map: WorldMap, public solids: Solids) {
    this.cols = Math.ceil(map.width / NAV_CELL);
    this.rows = Math.ceil(map.height / NAV_CELL);
    const n = this.cols * this.rows;
    this.blocked = new Uint8Array(n);
    this.doorAt = new Uint16Array(n);
    this.doorKeys = solids.doors.map((d) => d.privateTo!);
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.stamp = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    for (let cy = 0; cy < this.rows; cy++) {
      for (let cx = 0; cx < this.cols; cx++) {
        const x = (cx + 0.5) * NAV_CELL;
        const y = (cy + 0.5) * NAV_CELL;
        // "\u0000" is a key nobody holds, so private doors count as solid here…
        const hardBlocked = solids.blocked(x, y, NAV_CLEARANCE, "\u0000");
        if (!hardBlocked) continue;
        // …then cells blocked only by a private door are recorded as door cells.
        let doorIdx = 0;
        for (let i = 0; i < solids.doors.length; i++) {
          const d = solids.doors[i]!;
          if (!solids.blocked(x, y, NAV_CLEARANCE, d.privateTo!)) {
            doorIdx = i + 1;
            break;
          }
        }
        if (doorIdx) this.doorAt[cy * this.cols + cx] = doorIdx;
        else this.blocked[cy * this.cols + cx] = 1;
      }
    }
  }

  cellOf(x: number, y: number): number {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(x / NAV_CELL)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(y / NAV_CELL)));
    return cy * this.cols + cx;
  }

  passable(cell: number, key: string | null): boolean {
    if (this.blocked[cell]) return false;
    const d = this.doorAt[cell]!;
    return d === 0 || this.doorKeys[d - 1] === key;
  }

  /** Nearest passable cell to a point, searching outward a short distance. */
  nearestFree(x: number, y: number, key: string | null, maxRing = 10): number {
    const c0 = this.cellOf(x, y);
    if (this.passable(c0, key)) return c0;
    const cx = c0 % this.cols;
    const cy = Math.floor(c0 / this.cols);
    let best = -1;
    let bestD = Infinity;
    for (let ring = 1; ring <= maxRing && best < 0; ring++) {
      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= this.cols || ny >= this.rows) continue;
          const c = ny * this.cols + nx;
          if (!this.passable(c, key)) continue;
          const d = ((nx + 0.5) * NAV_CELL - x) ** 2 + ((ny + 0.5) * NAV_CELL - y) ** 2;
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
      }
    }
    return best;
  }

  /** Straight-line walkability between two points for a body of agent size. */
  lineClear(ax: number, ay: number, bx: number, by: number, key: string | null): boolean {
    const dist = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(dist / (NAV_CELL * 0.5)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!this.passable(this.cellOf(ax + (bx - ax) * t, ay + (by - ay) * t), key)) return false;
    }
    return true;
  }

  private push(cell: number): void {
    const h = this.heap;
    h.push(cell);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.f[h[p]!]! <= this.f[h[i]!]!) break;
      const t = h[p]!;
      h[p] = h[i]!;
      h[i] = t;
      i = p;
    }
  }

  private pop(): number {
    const h = this.heap;
    const top = h[0]!;
    const last = h.pop()!;
    if (h.length > 0) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && this.f[h[l]!]! < this.f[h[m]!]!) m = l;
        if (r < h.length && this.f[h[r]!]! < this.f[h[m]!]!) m = r;
        if (m === i) break;
        const t = h[m]!;
        h[m] = h[i]!;
        h[i] = t;
        i = m;
      }
    }
    return top;
  }

  /**
   * Returns smoothed waypoints from start to goal (excluding the start), or
   * null when the goal cannot be reached with this key.
   */
  findPath(sx: number, sy: number, tx: number, ty: number, key: string | null): Point[] | null {
    const start = this.nearestFree(sx, sy, key);
    const goal = this.nearestFree(tx, ty, key);
    if (start < 0 || goal < 0) return null;
    const exactGoal = this.passable(this.cellOf(tx, ty), key);
    if (start === goal) return [exactGoal ? { x: tx, y: ty } : this.centre(goal)];
    const cols = this.cols;
    const gen = ++this.gen;
    const gx = goal % cols;
    const gy = Math.floor(goal / cols);
    const heur = (c: number): number => {
      const dx = Math.abs((c % cols) - gx);
      const dy = Math.abs(Math.floor(c / cols) - gy);
      return (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy)) * 1.0001;
    };
    this.heap.length = 0;
    this.g[start] = 0;
    this.f[start] = heur(start);
    this.parent[start] = -1;
    this.stamp[start] = gen;
    this.push(start);
    let found = false;
    while (this.heap.length > 0) {
      const cur = this.pop();
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      if (cur === goal) {
        found = true;
        break;
      }
      const cx = cur % cols;
      const cy = Math.floor(cur / cols);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= this.rows) continue;
          const n = ny * cols + nx;
          if (this.closed[n] === gen || !this.passable(n, key)) continue;
          // No squeezing diagonally between two blocked cells.
          if (dx !== 0 && dy !== 0 && (!this.passable(cy * cols + nx, key) || !this.passable(ny * cols + cx, key))) continue;
          const ng = this.g[cur]! + (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1);
          if (this.stamp[n] !== gen || ng < this.g[n]!) {
            this.stamp[n] = gen;
            this.g[n] = ng;
            this.f[n] = ng + heur(n);
            this.parent[n] = cur;
            this.push(n);
          }
        }
      }
    }
    if (!found) return null;
    const cells: number[] = [];
    for (let c = goal; c !== -1; c = this.parent[c]!) cells.push(c);
    cells.reverse();
    const pts: Point[] = cells.map((c) => this.centre(c));
    pts[0] = { x: sx, y: sy };
    if (exactGoal) pts[pts.length - 1] = { x: tx, y: ty };
    // String pulling: keep a waypoint only when the straight line breaks.
    const out: Point[] = [];
    let anchor = 0;
    while (anchor < pts.length - 1) {
      let far = anchor + 1;
      for (let j = pts.length - 1; j > anchor + 1; j--) {
        if (this.lineClear(pts[anchor]!.x, pts[anchor]!.y, pts[j]!.x, pts[j]!.y, key)) {
          far = j;
          break;
        }
      }
      out.push(pts[far]!);
      anchor = far;
    }
    return out;
  }

  centre(cell: number): Point {
    return { x: ((cell % this.cols) + 0.5) * NAV_CELL, y: (Math.floor(cell / this.cols) + 0.5) * NAV_CELL };
  }
}

export function pathLength(from: Point, pts: Point[]): number {
  let d = 0;
  let p = from;
  for (const q of pts) {
    d += Math.hypot(q.x - p.x, q.y - p.y);
    p = q;
  }
  return d;
}
