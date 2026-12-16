// Continuous collision: bodies are circles, the world is axis-aligned
// rectangles in a uniform spatial hash. Movement slides along obstacles.

import type { Door, Rect, WorldMap } from "./map";
import { solidRects } from "./map";

const CELL = 2;

export class Solids {
  private cols: number;
  private rows: number;
  private cells: Array<number[] | undefined>;
  rects: Rect[];
  doors: Door[];
  private doorCells: Array<number[] | undefined>;

  constructor(map: WorldMap) {
    this.cols = Math.ceil(map.width / CELL) + 2;
    this.rows = Math.ceil(map.height / CELL) + 2;
    this.cells = new Array(this.cols * this.rows);
    this.doorCells = new Array(this.cols * this.rows);
    this.rects = solidRects(map);
    this.doors = map.doors.filter((d) => d.privateTo !== undefined);
    this.rects.forEach((r, i) => this.insert(this.cells, r, i));
    this.doors.forEach((d, i) => this.insert(this.doorCells, d, i));
  }

  private insert(grid: Array<number[] | undefined>, r: Rect, i: number): void {
    const x0 = Math.max(0, Math.floor((r.x + 1) / CELL));
    const y0 = Math.max(0, Math.floor((r.y + 1) / CELL));
    const x1 = Math.min(this.cols - 1, Math.floor((r.x + r.w + 1) / CELL));
    const y1 = Math.min(this.rows - 1, Math.floor((r.y + r.h + 1) / CELL));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) (grid[y * this.cols + x] ??= []).push(i);
  }

  /** Calls fn for every solid rectangle near the circle. */
  private near(x: number, y: number, r: number, key: string | null, fn: (rect: Rect) => void): void {
    const x0 = Math.max(0, Math.floor((x - r + 1) / CELL));
    const y0 = Math.max(0, Math.floor((y - r + 1) / CELL));
    const x1 = Math.min(this.cols - 1, Math.floor((x + r + 1) / CELL));
    const y1 = Math.min(this.rows - 1, Math.floor((y + r + 1) / CELL));
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const idx = cy * this.cols + cx;
        const list = this.cells[idx];
        if (list) for (const i of list) fn(this.rects[i]!);
        const dl = this.doorCells[idx];
        if (dl) for (const i of dl) if (this.doors[i]!.privateTo !== key) fn(this.doors[i]!);
      }
    }
  }

  /** True when a circle at (x, y) overlaps anything solid for this key holder. */
  blocked(x: number, y: number, r: number, key: string | null): boolean {
    let hit = false;
    this.near(x, y, r, key, (rect) => {
      if (hit) return;
      const nx = Math.max(rect.x, Math.min(x, rect.x + rect.w));
      const ny = Math.max(rect.y, Math.min(y, rect.y + rect.h));
      const dx = x - nx;
      const dy = y - ny;
      if (dx * dx + dy * dy < r * r - 1e-9) hit = true;
    });
    return hit;
  }

  /** The locked door (if any) that a circle here is pressing against. */
  lockedDoorNear(x: number, y: number, r: number, key: string | null): Door | null {
    for (const d of this.doors) {
      if (d.privateTo === key) continue;
      const nx = Math.max(d.x, Math.min(x, d.x + d.w));
      const ny = Math.max(d.y, Math.min(y, d.y + d.h));
      if ((x - nx) ** 2 + (y - ny) ** 2 < (r + 0.25) ** 2) return d;
    }
    return null;
  }

  /**
   * Moves a circle by (dx, dy), sliding along obstacles. Mutates `pos`.
   * Steps are short (at most a few centimetres per tick), so resolving
   * penetration after the move cannot tunnel through a wall.
   */
  move(pos: { x: number; y: number }, dx: number, dy: number, r: number, key: string | null): void {
    let x = pos.x + dx;
    let y = pos.y + dy;
    for (let iter = 0; iter < 4; iter++) {
      let pushed = false;
      this.near(x, y, r, key, (rect) => {
        const nx = Math.max(rect.x, Math.min(x, rect.x + rect.w));
        const ny = Math.max(rect.y, Math.min(y, rect.y + rect.h));
        let ox = x - nx;
        let oy = y - ny;
        const d2 = ox * ox + oy * oy;
        if (d2 >= r * r) return;
        if (d2 > 1e-12) {
          const d = Math.sqrt(d2);
          const push = r - d;
          x += (ox / d) * push;
          y += (oy / d) * push;
        } else {
          // Centre is inside the rectangle: leave by the nearest face.
          const left = x - rect.x;
          const right = rect.x + rect.w - x;
          const top = y - rect.y;
          const bottom = rect.y + rect.h - y;
          const m = Math.min(left, right, top, bottom);
          if (m === left) x = rect.x - r;
          else if (m === right) x = rect.x + rect.w + r;
          else if (m === top) y = rect.y - r;
          else y = rect.y + rect.h + r;
          ox = oy = 0;
        }
        pushed = true;
      });
      if (!pushed) break;
    }
    pos.x = x;
    pos.y = y;
  }
}
