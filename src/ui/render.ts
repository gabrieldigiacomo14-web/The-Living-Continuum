// Canvas 2D renderer. Static geometry (ground, floors, walls, furniture) is
// drawn into cached chunk canvases at the current scale; people, trees,
// roofs, speech and lighting are drawn every frame. The renderer only reads
// simulation state.

import { dateTimeOf } from "../core/time";
import { Ground, buildingAt, rectContains, WALL_T, type Building, type Furniture, type WorldMap } from "../world/map";
import type { Game } from "../sim/game";
import type { Person } from "../sim/types";
import { C, FONT_UI, GROUND_COLORS } from "./theme";

const CHUNK = 8; // metres

export interface Camera {
  x: number;
  y: number;
  /** Pixels per metre in CSS pixels. */
  scale: number;
}

type Ctx = CanvasRenderingContext2D;

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  if (amt < 0) {
    r = Math.round(r * (1 + amt));
    g = Math.round(g * (1 + amt));
    b = Math.round(b * (1 + amt));
  } else {
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
  }
  return `rgb(${r},${g},${b})`;
}

export class Renderer {
  private chunks = new Map<string, HTMLCanvasElement>();
  private chunkScale = 0;
  private dpr = 1;
  /** Furniture currently "on" (TV glowing, stove burning), by id. */
  active = new Set<string>();

  constructor(private map: WorldMap) {}

  invalidate(): void {
    this.chunks.clear();
  }

  // ── Static layer ────────────────────────────────────────────────────

  private drawGround(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
    const m = this.map;
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(m.height, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(m.width, Math.ceil(x1)); x++) {
        const g = m.ground[y * m.width + x]!;
        ctx.fillStyle = GROUND_COLORS[g]!;
        ctx.fillRect(x, y, 1.02, 1.02);
        const h = hash2(x, y);
        if (g === Ground.Grass) {
          ctx.fillStyle = h > 0.5 ? "rgba(120,150,90,0.12)" : "rgba(255,255,240,0.10)";
          ctx.beginPath();
          ctx.ellipse(x + h, y + hash2(y, x), 0.35, 0.22, h * 3, 0, Math.PI * 2);
          ctx.fill();
          if (h > 0.82) {
            ctx.strokeStyle = "rgba(90,120,70,0.35)";
            ctx.lineWidth = 0.04;
            ctx.beginPath();
            ctx.moveTo(x + h * 0.8, y + 0.7);
            ctx.lineTo(x + h * 0.8 + 0.05, y + 0.5);
            ctx.moveTo(x + h * 0.8 + 0.12, y + 0.72);
            ctx.lineTo(x + h * 0.8 + 0.2, y + 0.55);
            ctx.stroke();
          }
        } else if (g === Ground.Sidewalk) {
          ctx.strokeStyle = "rgba(150,130,110,0.25)";
          ctx.lineWidth = 0.03;
          ctx.strokeRect(x, y, 1, 1);
        } else if (g === Ground.Road) {
          if (h > 0.93) {
            ctx.fillStyle = "rgba(90,80,70,0.08)";
            ctx.beginPath();
            ctx.arc(x + 0.5, y + 0.5, 0.3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (g === Ground.Crosswalk) {
          ctx.fillStyle = "rgba(250,245,235,0.85)";
          const horiz = y >= 38 && y < 46;
          if (horiz) ctx.fillRect(x, y + 0.15, 1, 0.45);
          else ctx.fillRect(x + 0.15, y, 0.45, 1);
        } else if (g === Ground.Wood) {
          ctx.strokeStyle = "rgba(120,80,45,0.22)";
          ctx.lineWidth = 0.025;
          for (let k = 0; k < 4; k++) {
            ctx.beginPath();
            ctx.moveTo(x, y + k * 0.25);
            ctx.lineTo(x + 1, y + k * 0.25);
            ctx.stroke();
          }
          ctx.beginPath();
          const off = ((x * 7 + y * 3) % 4) * 0.25;
          ctx.moveTo(x + off, y);
          ctx.lineTo(x + off, y + 0.25);
          ctx.stroke();
        } else if (g === Ground.Tile || g === Ground.Shop) {
          ctx.strokeStyle = g === Ground.Tile ? "rgba(150,140,125,0.30)" : "rgba(150,140,125,0.18)";
          ctx.lineWidth = 0.025;
          const step = g === Ground.Tile ? 0.5 : 1;
          for (let k = 0; k < 1; k += step) {
            ctx.strokeRect(x + k, y, step, 1);
            ctx.strokeRect(x, y + k, 1, step);
          }
          if (g === Ground.Shop && (x + y) % 2 === 0) {
            ctx.fillStyle = "rgba(200,185,160,0.18)";
            ctx.fillRect(x, y, 1, 1);
          }
        } else if (g === Ground.Carpet) {
          ctx.fillStyle = "rgba(255,255,255,0.07)";
          if ((x + y) % 2 === 0) ctx.fillRect(x, y, 1, 1);
        } else if (g === Ground.Concrete) {
          if (h > 0.7) {
            ctx.fillStyle = "rgba(120,115,105,0.08)";
            ctx.fillRect(x + h * 0.5, y + 0.2, 0.4, 0.3);
          }
        } else if (g === Ground.Water) {
          ctx.strokeStyle = "rgba(255,255,255,0.3)";
          ctx.lineWidth = 0.04;
          if (h > 0.6) {
            ctx.beginPath();
            ctx.arc(x + 0.5, y + 0.5, 0.2, Math.PI * 1.1, Math.PI * 1.9);
            ctx.stroke();
          }
        }
      }
    }
    // Road markings: dashed centre lines and kerbs.
    ctx.strokeStyle = "rgba(250,240,215,0.9)";
    ctx.lineWidth = 0.12;
    ctx.setLineDash([1.6, 1.4]);
    ctx.beginPath();
    ctx.moveTo(0, 42);
    ctx.lineTo(53, 42);
    ctx.moveTo(67, 42);
    ctx.lineTo(m.width, 42);
    ctx.moveTo(60, 0);
    ctx.lineTo(60, 35);
    ctx.moveTo(60, 49);
    ctx.lineTo(60, m.height);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(120,105,90,0.45)";
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(0, 38);
    ctx.lineTo(56, 38);
    ctx.moveTo(64, 38);
    ctx.lineTo(m.width, 38);
    ctx.moveTo(0, 46);
    ctx.lineTo(56, 46);
    ctx.moveTo(64, 46);
    ctx.lineTo(m.width, 46);
    ctx.moveTo(56, 0);
    ctx.lineTo(56, 38);
    ctx.moveTo(64, 0);
    ctx.lineTo(64, 38);
    ctx.moveTo(56, 46);
    ctx.lineTo(56, m.height);
    ctx.moveTo(64, 46);
    ctx.lineTo(64, m.height);
    ctx.stroke();
  }

  private drawWalls(ctx: Ctx): void {
    for (const b of this.map.buildings) {
      // Soft inner shadow along walls.
      ctx.fillStyle = "rgba(57,44,37,0.06)";
      ctx.fillRect(b.rect.x, b.rect.y, b.rect.w, 0.35);
    }
    ctx.fillStyle = "#5B4A40";
    for (const w of this.map.walls) ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = "rgba(255,250,240,0.25)";
    for (const w of this.map.walls) ctx.fillRect(w.x, w.y, w.w, Math.min(w.h, 0.06));
    for (const d of this.map.doors) {
      ctx.fillStyle = d.exterior ? "#C9A57A" : "#E7D6BE";
      const t = 0.08;
      if (d.horizontal) ctx.fillRect(d.x, d.y + d.h / 2 - t / 2, d.w, t);
      else ctx.fillRect(d.x + d.w / 2 - t / 2, d.y, t, d.h);
      if (d.exterior) {
        ctx.fillStyle = "#B99B78";
        if (d.horizontal) ctx.fillRect(d.x + 0.1, d.y + (d.y < (this.map.buildingById[d.buildingId]!.rect.y + 1) ? -0.45 : d.h), d.w - 0.2, 0.45);
        else ctx.fillRect(d.x + (d.x < this.map.buildingById[d.buildingId]!.rect.x + 1 ? -0.45 : d.w), d.y + 0.1, 0.45, d.h - 0.2);
      }
    }
  }

  drawFurniture(ctx: Ctx, f: Furniture, on = false): void {
    const { x, y, w, h } = f.rect;
    ctx.save();
    // Contact shadow.
    if (f.kind !== "rug") {
      ctx.fillStyle = "rgba(57,44,37,0.14)";
      rr(ctx, x + 0.06, y + 0.1, w, h, 0.1);
      ctx.fill();
    }
    const stroke = (c = "rgba(57,44,37,0.55)") => {
      ctx.strokeStyle = c;
      ctx.lineWidth = 0.035;
      ctx.stroke();
    };
    switch (f.kind) {
      case "bed": {
        rr(ctx, x, y, w, h, 0.12);
        ctx.fillStyle = "#8A6A55";
        ctx.fill();
        rr(ctx, x + 0.08, y + 0.08, w - 0.16, h - 0.16, 0.1);
        ctx.fillStyle = "#FBF6EE";
        ctx.fill();
        const horizontal = w > h;
        ctx.fillStyle = "#B9869F";
        if (horizontal) rr(ctx, x + w * 0.38, y + 0.1, w * 0.55, h - 0.2, 0.1);
        else rr(ctx, x + 0.1, y + h * 0.36, w - 0.2, h * 0.58, 0.1);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.25)";
        if (!horizontal) ctx.fillRect(x + 0.1, y + h * 0.36, w - 0.2, 0.08);
        ctx.fillStyle = "#FFFFFF";
        if (horizontal) rr(ctx, x + 0.14, y + 0.2, 0.36, h - 0.4, 0.08);
        else rr(ctx, x + 0.2, y + 0.16, w - 0.4, 0.38, 0.1);
        ctx.fill();
        stroke("rgba(57,44,37,0.25)");
        break;
      }
      case "fridge": {
        rr(ctx, x, y, w, h, 0.08);
        ctx.fillStyle = "#F4F1EC";
        ctx.fill();
        stroke();
        ctx.fillStyle = "#C9C2B8";
        ctx.fillRect(x + w * 0.15, y + h * 0.55, w * 0.7, 0.05);
        ctx.fillStyle = "#9E958A";
        ctx.fillRect(x + w * 0.78, y + h * 0.15, 0.05, h * 0.3);
        break;
      }
      case "stove": {
        rr(ctx, x, y, w, h, 0.06);
        ctx.fillStyle = "#EDE8E1";
        ctx.fill();
        stroke();
        ctx.fillStyle = "#3F3833";
        ctx.fillRect(x + 0.05, y + 0.05, w - 0.1, h - 0.18);
        for (let i = 0; i < 4; i++) {
          const cx = x + w * (i % 2 ? 0.7 : 0.3);
          const cy = y + (h - 0.13) * (i < 2 ? 0.3 : 0.72);
          ctx.beginPath();
          ctx.arc(cx, cy, Math.min(w, h) * 0.13, 0, Math.PI * 2);
          ctx.strokeStyle = on && i === 0 ? "#E8743B" : "#6F655D";
          ctx.lineWidth = 0.035;
          ctx.stroke();
        }
        break;
      }
      case "counter":
      case "coffee_maker": {
        rr(ctx, x, y, w, h, 0.05);
        ctx.fillStyle = "#C79E73";
        ctx.fill();
        stroke();
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.fillRect(x, y, w, 0.06);
        if (f.kind === "coffee_maker") {
          rr(ctx, x + w * 0.2, y + h * 0.15, w * 0.6, h * 0.6, 0.06);
          ctx.fillStyle = "#3A302B";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x + w / 2, y + h * 0.55, 0.08, 0, Math.PI * 2);
          ctx.fillStyle = "#7A5A44";
          ctx.fill();
        } else {
          ctx.fillStyle = "#EFE5D6";
          rr(ctx, x + w * 0.2, y + h * 0.25, w * 0.35, h * 0.45, 0.04);
          ctx.fill();
        }
        break;
      }
      case "sink": {
        rr(ctx, x, y, w, h, 0.06);
        ctx.fillStyle = f.label.startsWith("Bathroom") ? "#F4F1EC" : "#C79E73";
        ctx.fill();
        stroke();
        rr(ctx, x + w * 0.18, y + h * 0.2, w * 0.64, h * 0.6, 0.12);
        ctx.fillStyle = "#C8D3D6";
        ctx.fill();
        ctx.fillStyle = "#8E989C";
        ctx.fillRect(x + w / 2 - 0.03, y + 0.04, 0.06, h * 0.22);
        break;
      }
      case "toilet": {
        rr(ctx, x + w * 0.1, y, w * 0.8, h * 0.32, 0.06);
        ctx.fillStyle = "#F7F5F1";
        ctx.fill();
        stroke();
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h * 0.64, w * 0.38, h * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        stroke();
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h * 0.66, w * 0.22, h * 0.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = "#D7E3E6";
        ctx.fill();
        break;
      }
      case "shower": {
        ctx.fillStyle = "#DCE6E8";
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = "rgba(120,140,145,0.45)";
        ctx.lineWidth = 0.02;
        for (let k = 0.2; k < w; k += 0.2) {
          ctx.beginPath();
          ctx.moveTo(x + k, y);
          ctx.lineTo(x + k, y + h);
          ctx.moveTo(x, y + k);
          ctx.lineTo(x + w, y + k);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 0.07, 0, Math.PI * 2);
        ctx.fillStyle = "#8E989C";
        ctx.fill();
        if (on) {
          ctx.fillStyle = "rgba(170,205,225,0.45)";
          ctx.fillRect(x, y, w, h);
        }
        break;
      }
      case "table": {
        rr(ctx, x, y, w, h, 0.12);
        ctx.fillStyle = "#B98A5E";
        ctx.fill();
        stroke();
        ctx.fillStyle = "rgba(255,255,255,0.15)";
        rr(ctx, x + 0.06, y + 0.06, w - 0.12, 0.1, 0.05);
        ctx.fill();
        for (const px of [0.3, 0.7]) {
          ctx.beginPath();
          ctx.arc(x + w * px, y + h * 0.5, 0.16, 0, Math.PI * 2);
          ctx.fillStyle = "#FAF6EF";
          ctx.fill();
        }
        break;
      }
      case "couch": {
        rr(ctx, x, y, w, h, 0.18);
        ctx.fillStyle = "#7E9C8C";
        ctx.fill();
        stroke();
        rr(ctx, x + 0.12, y + 0.12, w - 0.24, h * 0.55, 0.12);
        ctx.fillStyle = "#93B1A0";
        ctx.fill();
        ctx.strokeStyle = "rgba(57,44,37,0.25)";
        ctx.lineWidth = 0.025;
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y + 0.14);
        ctx.lineTo(x + w / 2, y + h * 0.65);
        ctx.stroke();
        break;
      }
      case "tv": {
        rr(ctx, x, y, w, h, 0.05);
        ctx.fillStyle = "#6E5A4C";
        ctx.fill();
        rr(ctx, x + 0.15, y + 0.06, w - 0.3, h - 0.18, 0.03);
        ctx.fillStyle = on ? "#7FB8D6" : "#2B2622";
        ctx.fill();
        break;
      }
      case "bookshelf": {
        rr(ctx, x, y, w, h, 0.05);
        ctx.fillStyle = "#8A6A55";
        ctx.fill();
        const cols = ["#85536D", "#D77C64", "#648E61", "#568C86", "#D5A34F", "#729DBF", "#A38AC3"];
        const n = Math.floor((w > h ? w : h) / 0.13);
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = cols[i % cols.length]!;
          if (w > h) ctx.fillRect(x + 0.05 + i * 0.13, y + 0.06, 0.1, h - 0.12);
          else ctx.fillRect(x + 0.06, y + 0.05 + i * 0.13, w - 0.12, 0.1);
        }
        break;
      }
      case "desk": {
        rr(ctx, x, y, w, h, 0.05);
        ctx.fillStyle = "#B08B66";
        ctx.fill();
        stroke();
        rr(ctx, x + w * 0.3, y + 0.08, w * 0.4, 0.12, 0.02);
        ctx.fillStyle = "#2E2A28";
        ctx.fill();
        ctx.fillStyle = on ? "#9CC9E0" : "#3B3632";
        ctx.fillRect(x + w * 0.32, y + 0.1, w * 0.36, 0.08);
        ctx.fillStyle = "#E9E2D6";
        rr(ctx, x + w * 0.35, y + h * 0.5, w * 0.3, h * 0.2, 0.02);
        ctx.fill();
        break;
      }
      case "wardrobe": {
        rr(ctx, x, y, w, h, 0.05);
        ctx.fillStyle = "#9B7A61";
        ctx.fill();
        stroke();
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w / 2, y + h);
        ctx.stroke();
        break;
      }
      case "plant": {
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, w * 0.32, 0, Math.PI * 2);
        ctx.fillStyle = "#B7714E";
        ctx.fill();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(x + w / 2 + Math.cos(a) * w * 0.25, y + h / 2 + Math.sin(a) * h * 0.25, w * 0.22, w * 0.12, a, 0, Math.PI * 2);
          ctx.fillStyle = i % 2 ? "#6F9A5E" : "#83AE6E";
          ctx.fill();
        }
        break;
      }
      case "rug": {
        rr(ctx, x, y, w, h, 0.1);
        ctx.fillStyle = "#D9A98F";
        ctx.fill();
        rr(ctx, x + 0.15, y + 0.15, w - 0.3, h - 0.3, 0.08);
        ctx.strokeStyle = "#F4E3D3";
        ctx.lineWidth = 0.06;
        ctx.stroke();
        break;
      }
      case "shelf": {
        rr(ctx, x, y, w, h, 0.05);
        const cold = f.shelf === "dairy" || f.shelf === "frozen";
        ctx.fillStyle = cold ? "#DCE7EA" : f.shelf === "produce" ? "#B98A5E" : "#CFC7BC";
        ctx.fill();
        stroke();
        const palette: Record<string, string[]> = {
          dairy: ["#F5F1E6", "#E9B949", "#D98E8A", "#F2E6CF"], frozen: ["#D98B4A", "#E7E1D5"], produce: ["#C8553D", "#E6C453", "#83AE6E"],
          bakery: ["#D9B37C", "#C99A5C"], pantry: ["#B9463A", "#E3C987", "#D6A75C", "#6B4A3A"], drinks: ["#9CC4D8", "#F0A23B", "#6FA3C9"],
          snacks: ["#6A4433", "#B98950", "#D77C64"], household: ["#C9D9E8", "#85536D", "#A38AC3"],
        };
        const cols = palette[f.shelf ?? ""] ?? ["#ccc"];
        const n = Math.floor(w / 0.22);
        for (let i = 0; i < n; i++) {
          for (let row = 0; row < 2; row++) {
            ctx.fillStyle = cols[(i + row) % cols.length]!;
            rr(ctx, x + 0.08 + i * 0.22, y + 0.1 + row * (h / 2 - 0.05), 0.16, h / 2 - 0.18, 0.04);
            ctx.fill();
          }
        }
        break;
      }
      case "register": {
        rr(ctx, x, y, w, h, 0.08);
        ctx.fillStyle = "#B98A5E";
        ctx.fill();
        stroke();
        ctx.fillStyle = "#3A3430";
        rr(ctx, x + w * 0.65, y + 0.15, 0.5, 0.35, 0.04);
        ctx.fill();
        ctx.fillStyle = "#9CC9E0";
        ctx.fillRect(x + w * 0.65 + 0.06, y + 0.2, 0.38, 0.2);
        ctx.fillStyle = "#4B4A55";
        ctx.fillRect(x + 0.15, y + h * 0.35, w * 0.45, 0.14);
        break;
      }
      case "bench_work": {
        rr(ctx, x, y, w, h, 0.04);
        ctx.fillStyle = "#A9B0B5";
        ctx.fill();
        stroke();
        const boxes = [[0.15, 0.15, 0.45, 0.35], [0.75, 0.2, 0.35, 0.3], [1.5, 0.12, 0.5, 0.4], [2.1, 0.5, 0.3, 0.3]];
        for (const [bx, by, bw, bh] of boxes) {
          if (bx! + bw! > w) continue;
          rr(ctx, x + bx!, y + by!, bw!, bh!, 0.03);
          ctx.fillStyle = "#C9A26E";
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,0.4)";
          ctx.fillRect(x + bx! + bw! * 0.45, y + by!, bw! * 0.1, bh!);
        }
        break;
      }
      case "parcel_shelf":
      case "crates": {
        rr(ctx, x, y, w, h, 0.04);
        ctx.fillStyle = f.kind === "crates" ? "#BE9A6A" : "#8E959A";
        ctx.fill();
        stroke();
        const n = Math.max(1, Math.floor(w / 0.55));
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = i % 2 ? "#C9A26E" : "#D8B886";
          rr(ctx, x + 0.06 + i * 0.55, y + 0.08, 0.45, h - 0.16, 0.03);
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,0.35)";
          ctx.fillRect(x + 0.06 + i * 0.55 + 0.2, y + 0.08, 0.05, h - 0.16);
        }
        break;
      }
      case "park_bench": {
        rr(ctx, x, y, w, h, 0.06);
        ctx.fillStyle = "#9B7A61";
        ctx.fill();
        stroke();
        ctx.strokeStyle = "rgba(255,240,220,0.4)";
        ctx.lineWidth = 0.03;
        for (let k = 1; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(x + 0.05, y + (h * k) / 3);
          ctx.lineTo(x + w - 0.05, y + (h * k) / 3);
          ctx.stroke();
        }
        break;
      }
      case "bus_stop": {
        ctx.fillStyle = "#568C86";
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFFAF3";
        ctx.font = "bold 0.32px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("7", x + w / 2, y + h / 2 + 0.02);
        break;
      }
      case "mailbox": {
        rr(ctx, x, y, w, h, 0.08);
        ctx.fillStyle = "#3F6C91";
        ctx.fill();
        stroke();
        break;
      }
      default: {
        rr(ctx, x, y, w, h, 0.06);
        ctx.fillStyle = "#C8B39C";
        ctx.fill();
        stroke();
      }
    }
    ctx.restore();
  }

  private renderChunk(cx: number, cy: number, scale: number): HTMLCanvasElement {
    const px = Math.ceil(CHUNK * scale);
    const cv = document.createElement("canvas");
    cv.width = px;
    cv.height = px;
    const ctx = cv.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.translate(-cx * CHUNK, -cy * CHUNK);
    const x0 = cx * CHUNK - 1;
    const y0 = cy * CHUNK - 1;
    this.drawGround(ctx, x0, y0, x0 + CHUNK + 2, y0 + CHUNK + 2);
    for (const p of this.map.props) {
      if (p.kind === "pond") {
        ctx.fillStyle = "#A9C8C5";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r, 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#8FB3AF";
        ctx.lineWidth = 0.15;
        ctx.stroke();
      }
      if (p.kind === "flowers") {
        const cols = ["#D77C64", "#E9B949", "#A38AC3", "#FFFFFF"];
        for (let i = 0; i < 7; i++) {
          const a = i * 2.1 + p.variant;
          ctx.fillStyle = cols[(i + p.variant) % 4]!;
          ctx.beginPath();
          ctx.arc(p.x + Math.cos(a) * p.r * 0.7, p.y + Math.sin(a) * p.r * 0.5, 0.08, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    for (const f of this.map.furniture) {
      if (f.rect.x > x0 + CHUNK + 3 || f.rect.x + f.rect.w < x0 - 1 || f.rect.y > y0 + CHUNK + 3 || f.rect.y + f.rect.h < y0 - 1) continue;
      this.drawFurniture(ctx, f, false);
    }
    this.drawWalls(ctx);
    return cv;
  }

  // ── Frame ───────────────────────────────────────────────────────────

  draw(ctx: Ctx, g: Game, cam: Camera, w: number, h: number, dpr: number, time: number): void {
    const S = cam.scale;
    this.dpr = dpr;
    const bucket = Math.round(S * dpr * 4) / 4;
    if (bucket !== this.chunkScale) {
      this.chunks.clear();
      this.chunkScale = bucket;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#CFD9B4";
    ctx.fillRect(0, 0, w, h);
    const left = cam.x - w / 2 / S;
    const top = cam.y - h / 2 / S;
    const right = left + w / S;
    const bottom = top + h / S;
    ctx.save();
    ctx.scale(S, S);
    ctx.translate(-left, -top);
    // Static chunks.
    ctx.imageSmoothingEnabled = true;
    for (let cy = Math.floor(top / CHUNK); cy <= Math.floor(bottom / CHUNK); cy++) {
      for (let cx = Math.floor(left / CHUNK); cx <= Math.floor(right / CHUNK); cx++) {
        if (cx < 0 || cy < 0 || cx * CHUNK > this.map.width || cy * CHUNK > this.map.height) continue;
        const key = `${cx},${cy}`;
        let cv = this.chunks.get(key);
        if (!cv) {
          cv = this.renderChunk(cx, cy, bucket);
          this.chunks.set(key, cv);
          if (this.chunks.size > 80) this.chunks.delete(this.chunks.keys().next().value!);
        }
        ctx.drawImage(cv, cx * CHUNK, cy * CHUNK, CHUNK + 1 / bucket, CHUNK + 1 / bucket);
      }
    }
    // Dynamic furniture state (TV on, stove lit, shower running).
    for (const id of this.active) {
      const f = this.map.furnitureById[id];
      if (f) this.drawFurniture(ctx, f, true);
    }
    const player = g.player;
    const inside = buildingAt(this.map, player.pos.x, player.pos.y);
    // People, sorted by y for overlap.
    const people = Object.values(g.state.people).filter((p) => !p.away && p.pos.x > left - 2 && p.pos.x < right + 2 && p.pos.y > top - 2 && p.pos.y < bottom + 3);
    const visible = people.filter((p) => {
      const b = buildingAt(this.map, p.pos.x, p.pos.y);
      return !b || b === inside;
    });
    visible.sort((a, b) => a.pos.y - b.pos.y);
    for (const p of visible) drawPerson(ctx, p, time, p.isPlayer);
    // Trees and lamps over people.
    for (const p of this.map.props) {
      if (p.x < left - 3 || p.x > right + 3 || p.y < top - 3 || p.y > bottom + 3) continue;
      if (p.kind === "tree") drawTree(ctx, p.x, p.y, p.r, p.variant, Math.hypot(player.pos.x - p.x, player.pos.y - p.y + 0.6) < 1.6);
      else if (p.kind === "bush") drawBush(ctx, p.x, p.y, p.r, p.variant);
      else if (p.kind === "lamp") drawLamp(ctx, p.x, p.y);
    }
    // Roofs on every building except the one the player is in.
    for (const b of this.map.buildings) {
      if (b === inside) continue;
      if (b.rect.x > right || b.rect.x + b.rect.w < left || b.rect.y > bottom || b.rect.y + b.rect.h < top) continue;
      drawRoof(ctx, b, rectContains(b.rect, player.pos.x, player.pos.y, 1.5));
    }
    // Signs and labels.
    this.drawSigns(ctx, S);
    // Tap marker.
    const plan = player.plan;
    if (plan) {
      const last = [...plan.steps].reverse().find((s) => s.kind === "go");
      if (last && last.kind === "go") {
        ctx.strokeStyle = "rgba(213,163,79,0.9)";
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.arc(last.x, last.y, 0.28 + 0.05 * Math.sin(time * 6), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (player.path && player.path.length) {
      ctx.strokeStyle = "rgba(213,163,79,0.45)";
      ctx.lineWidth = 0.05;
      ctx.setLineDash([0.2, 0.18]);
      ctx.beginPath();
      ctx.moveTo(player.pos.x, player.pos.y);
      for (const q of player.path) ctx.lineTo(q.x, q.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    // Lighting.
    this.drawLighting(ctx, g, cam, w, h, left, top, inside);
    // Names and speech in screen space (crisp text).
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const p of visible) {
      const sx = (p.pos.x - left) * S;
      const sy = (p.pos.y - top) * S;
      if (p.say) drawBubble(ctx, sx, sy - 1.55 * S, p.say.text, S);
      if (!p.isPlayer && S > 22) {
        const near = Math.hypot(p.pos.x - player.pos.x, p.pos.y - player.pos.y) < 6;
        if (near) drawName(ctx, sx, sy + 0.32 * S, p.first);
      }
    }
  }

  private drawSigns(ctx: Ctx, S: number): void {
    const sign = (text: string, x: number, y: number, bg: string) => {
      ctx.save();
      ctx.font = `600 0.55px ${FONT_UI}`;
      const tw = ctx.measureText(text).width;
      rr(ctx, x - tw / 2 - 0.3, y - 0.42, tw + 0.6, 0.84, 0.18);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.fillStyle = "#FFFAF3";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x, y + 0.03);
      ctx.restore();
    };
    void S;
    sign("Maple Market", 81, 32.6, "#648E61");
    sign("Lakeview Parcel Depot", 78, 53.2, "#568C86");
    sign("Maple Street", 20, 44.6, "rgba(57,44,37,0.55)");
    sign("Lakeview Ave", 60, 60, "rgba(57,44,37,0.55)");
    sign("Marit Lindqvist Park", 28, 70.8, "#85536D");
    for (const b of this.map.buildings) {
      if (b.kind !== "home") continue;
      const n = b.address.split(" ")[0]!;
      ctx.save();
      ctx.font = `600 0.42px ${FONT_UI}`;
      ctx.fillStyle = "#392C25";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.beginPath();
      ctx.arc(b.entry.x + 1.6, b.entry.y, 0.38, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFAF3";
      ctx.fill();
      ctx.strokeStyle = "#BD8652";
      ctx.lineWidth = 0.05;
      ctx.stroke();
      ctx.fillStyle = "#392C25";
      ctx.fillText(n, b.entry.x + 1.6, b.entry.y + 0.02);
      ctx.restore();
    }
  }

  private lightCanvas: HTMLCanvasElement | null = null;

  private drawLighting(ctx: Ctx, g: Game, cam: Camera, w: number, h: number, left: number, top: number, inside: Building | null): void {
    const dt = dateTimeOf(g.state.tick);
    const hr = dt.hourF;
    // Darkness 0 (day) … 1 (deep night), with dusk and dawn ramps.
    let dark = 0;
    if (hr < 5) dark = 1;
    else if (hr < 7) dark = 1 - (hr - 5) / 2;
    else if (hr < 18.5) dark = 0;
    else if (hr < 21) dark = (hr - 18.5) / 2.5;
    else dark = 1;
    const warm = hr > 16.5 && hr < 20 ? Math.sin(((hr - 16.5) / 3.5) * Math.PI) : 0;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (warm > 0) {
      ctx.fillStyle = `rgba(230,140,70,${0.10 * warm})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (dark <= 0.02) return;
    const S = cam.scale;
    const dpr = this.dpr;
    const lc = (this.lightCanvas ??= document.createElement("canvas"));
    const lw = Math.ceil(w / 2);
    const lh = Math.ceil(h / 2);
    if (lc.width !== lw || lc.height !== lh) {
      lc.width = lw;
      lc.height = lh;
    }
    const l = lc.getContext("2d")!;
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.globalCompositeOperation = "source-over";
    l.clearRect(0, 0, lw, lh);
    l.fillStyle = `rgba(28,32,66,${0.55 * dark})`;
    l.fillRect(0, 0, lw, lh);
    l.globalCompositeOperation = "destination-out";
    const hole = (x: number, y: number, r: number, a: number) => {
      const sx = ((x - left) * S) / 2;
      const sy = ((y - top) * S) / 2;
      const sr = (r * S) / 2;
      if (sx < -sr || sy < -sr || sx > lw + sr || sy > lh + sr) return;
      const gr = l.createRadialGradient(sx, sy, 0, sx, sy, sr);
      gr.addColorStop(0, `rgba(0,0,0,${a})`);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      l.fillStyle = gr;
      l.beginPath();
      l.arc(sx, sy, sr, 0, Math.PI * 2);
      l.fill();
    };
    for (const p of this.map.props) if (p.kind === "lamp") hole(p.x, p.y, 6, 0.85);
    if (inside) {
      for (const r of inside.rooms) {
        const sx = ((r.rect.x - left) * S) / 2;
        const sy = ((r.rect.y - top) * S) / 2;
        l.fillStyle = "rgba(0,0,0,0.78)";
        l.fillRect(sx, sy, (r.rect.w * S) / 2, (r.rect.h * S) / 2);
      }
    }
    for (const b of this.map.buildings) {
      if (b === inside) continue;
      // Lit windows glow on occupied homes and open businesses.
      hole(b.entry.x, b.entry.y, 2.5, 0.5);
    }
    hole(g.player.pos.x, g.player.pos.y, 2.2, 0.35);
    ctx.drawImage(lc, 0, 0, w, h);
    void dpr;
  }
}

// ── People and props ─────────────────────────────────────────────────

export function drawPerson(ctx: Ctx, p: Person, time: number, highlight: boolean): void {
  const { x, y } = p.pos;
  const a = p.activity;
  const lying = a?.kind === "sleep";
  const sitting = a && ["sit", "watch_tv", "read", "computer", "eat", "away"].includes(a.kind);
  const phase = p.moving ? time * (p.running ? 14 : 9) + (p.id.length * 1.7) : 0;
  const bob = p.moving ? Math.abs(Math.sin(phase)) * 0.04 : 0;
  const dir = Math.cos(p.facing);
  const facingUp = Math.sin(p.facing) < -0.55;
  const facingSide = Math.abs(dir) > 0.6 && !facingUp;
  ctx.save();
  // Shadow.
  ctx.fillStyle = "rgba(57,44,37,0.22)";
  ctx.beginPath();
  ctx.ellipse(x, y + 0.05, 0.27, 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  if (highlight) {
    ctx.strokeStyle = "rgba(213,163,79,0.9)";
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.ellipse(x, y + 0.05, 0.34, 0.16, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (lying) {
    // Asleep: head on the pillow, blanket over the body.
    ctx.fillStyle = p.look.skin;
    ctx.beginPath();
    ctx.arc(x, y - 0.9, 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.look.hair;
    ctx.beginPath();
    ctx.arc(x, y - 0.95, 0.17, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(57,44,37,0.6)";
    ctx.font = "italic 0.28px serif";
    ctx.fillText("z", x + 0.22, y - 1.1 - (time % 2) * 0.1);
    ctx.restore();
    return;
  }
  const by = y - bob - (sitting ? -0.12 : 0);
  // Legs.
  if (!sitting) {
    const swing = Math.sin(phase) * 0.09;
    ctx.fillStyle = p.look.pants;
    rrFill(ctx, x - 0.13 + (facingSide ? swing : 0), by - 0.32 + (facingSide ? 0 : swing * 0.6), 0.11, 0.3, 0.05);
    rrFill(ctx, x + 0.02 - (facingSide ? swing : 0), by - 0.32 - (facingSide ? 0 : swing * 0.6), 0.11, 0.3, 0.05);
    ctx.fillStyle = "#3B302A";
    rrFill(ctx, x - 0.14 + (facingSide ? swing : 0), by - 0.06 + (facingSide ? 0 : swing * 0.6), 0.13, 0.07, 0.03);
    rrFill(ctx, x + 0.01 - (facingSide ? swing : 0), by - 0.06 - (facingSide ? 0 : swing * 0.6), 0.13, 0.07, 0.03);
  } else {
    ctx.fillStyle = p.look.pants;
    rrFill(ctx, x - 0.16, by - 0.36, 0.32, 0.18, 0.06);
  }
  // Arms.
  const arm = p.moving ? Math.sin(phase) * 0.07 : a?.kind === "work" || a?.kind === "cook" ? Math.sin(time * 8) * 0.03 : 0;
  ctx.fillStyle = shade(p.look.shirt, -0.12);
  rrFill(ctx, x - 0.25, by - 0.72 + arm, 0.09, 0.32, 0.045);
  rrFill(ctx, x + 0.16, by - 0.72 - arm, 0.09, 0.32, 0.045);
  ctx.fillStyle = p.look.skin;
  ctx.beginPath();
  ctx.arc(x - 0.205, by - 0.39 + arm, 0.045, 0, Math.PI * 2);
  ctx.arc(x + 0.205, by - 0.39 - arm, 0.045, 0, Math.PI * 2);
  ctx.fill();
  // Torso.
  ctx.fillStyle = p.look.shirt;
  rrFill(ctx, x - 0.18, by - 0.78, 0.36, 0.46, 0.12);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  rrFill(ctx, x - 0.15, by - 0.76, 0.3, 0.08, 0.04);
  // Head.
  const hx = x + (facingSide ? dir * 0.02 : 0);
  const hy = by - 0.98;
  ctx.fillStyle = p.look.skin;
  ctx.beginPath();
  ctx.arc(hx, hy, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.look.hair;
  ctx.beginPath();
  if (facingUp) {
    ctx.arc(hx, hy, 0.21, 0, Math.PI * 2);
  } else {
    ctx.arc(hx, hy - 0.02, 0.21, Math.PI * 1.02, Math.PI * 1.98);
    ctx.lineTo(hx + 0.2, hy - 0.02);
  }
  ctx.fill();
  if (!facingUp) {
    const style = p.look.hairStyle;
    if (style === 1) {
      ctx.beginPath();
      ctx.ellipse(hx - 0.17, hy + 0.06, 0.07, 0.17, 0.1, 0, Math.PI * 2);
      ctx.ellipse(hx + 0.17, hy + 0.06, 0.07, 0.17, -0.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 2) {
      ctx.beginPath();
      ctx.arc(hx, hy - 0.24, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    // Face.
    ctx.fillStyle = "#3B302A";
    const ex = facingSide ? dir * 0.07 : 0;
    if (!facingSide || dir > 0) {
      ctx.beginPath();
      ctx.arc(hx + 0.07 + ex, hy + 0.03, 0.022, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!facingSide || dir < 0) {
      ctx.beginPath();
      ctx.arc(hx - 0.07 + ex, hy + 0.03, 0.022, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(215,124,100,0.35)";
    ctx.beginPath();
    ctx.arc(hx + 0.11 + ex, hy + 0.09, 0.03, 0, Math.PI * 2);
    ctx.arc(hx - 0.11 + ex, hy + 0.09, 0.03, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function rrFill(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  rr(ctx, x, y, w, h, r);
  ctx.fill();
}

function drawTree(ctx: Ctx, x: number, y: number, r: number, v: number, fade: boolean): void {
  ctx.save();
  if (fade) ctx.globalAlpha = 0.45;
  ctx.fillStyle = "rgba(57,44,37,0.16)";
  ctx.beginPath();
  ctx.ellipse(x + 0.3, y + 0.2, 1.5, 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7A5A44";
  ctx.fillRect(x - 0.1, y - 0.9, 0.2, 0.95);
  const greens = [["#7FA46A", "#93B97C", "#A9CB90"], ["#6F9A71", "#86AF83", "#A2C79C"], ["#8EA65E", "#A5BC72", "#BCD08A"], ["#6E9378", "#84AA8E", "#9EC2A6"]][v % 4]!;
  const blobs = [[0, -1.9, 1.15], [-0.65, -1.5, 0.8], [0.7, -1.45, 0.85], [0.1, -2.5, 0.75]];
  greens.forEach((col, i) => {
    ctx.fillStyle = col;
    for (const [bx, by, br] of blobs) {
      ctx.beginPath();
      ctx.arc(x + bx! - i * 0.06, y + by! - i * 0.08, br! * (1 - i * 0.22) * (0.8 + r * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.restore();
}

function drawBush(ctx: Ctx, x: number, y: number, r: number, v: number): void {
  ctx.fillStyle = "rgba(57,44,37,0.14)";
  ctx.beginPath();
  ctx.ellipse(x + 0.1, y + 0.1, r * 1.2, r * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  const cols = v % 2 ? ["#88AC74", "#A2C48C"] : ["#7C9F7A", "#98BB94"];
  cols.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x - 0.2 * r - i * 0.05, y - 0.25 - i * 0.08, r * (0.75 - i * 0.2), 0, Math.PI * 2);
    ctx.arc(x + 0.25 * r - i * 0.05, y - 0.2 - i * 0.08, r * (0.7 - i * 0.2), 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawLamp(ctx: Ctx, x: number, y: number): void {
  ctx.fillStyle = "rgba(57,44,37,0.18)";
  ctx.beginPath();
  ctx.ellipse(x + 0.6, y + 0.05, 0.9, 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#4E443D";
  ctx.fillRect(x - 0.05, y - 2.2, 0.1, 2.2);
  ctx.beginPath();
  ctx.arc(x, y - 2.25, 0.18, 0, Math.PI * 2);
  ctx.fillStyle = "#F3E3B5";
  ctx.fill();
  ctx.strokeStyle = "#4E443D";
  ctx.lineWidth = 0.05;
  ctx.stroke();
}

function drawRoof(ctx: Ctx, b: Building, near: boolean): void {
  const { x, y, w, h } = b.rect;
  const o = 0.35;
  ctx.save();
  if (near) ctx.globalAlpha = 0.92;
  ctx.fillStyle = "rgba(57,44,37,0.22)";
  rr(ctx, x - o + 0.35, y - o + 0.45, w + o * 2, h + o * 2, 0.3);
  ctx.fill();
  const base = b.roofColor;
  const horizontalRidge = w >= h;
  // Two slopes: lit and shaded halves.
  ctx.fillStyle = shade(base, 0.08);
  rr(ctx, x - o, y - o, w + o * 2, h + o * 2, 0.3);
  ctx.fill();
  ctx.fillStyle = shade(base, -0.12);
  if (horizontalRidge) ctx.fillRect(x - o, y + h / 2, w + o * 2, h / 2 + o);
  else ctx.fillRect(x + w / 2, y - o, w / 2 + o, h + o * 2);
  // Shingle rows.
  ctx.strokeStyle = "rgba(57,44,37,0.12)";
  ctx.lineWidth = 0.04;
  if (horizontalRidge) {
    for (let k = y - o + 0.6; k < y + h + o; k += 0.6) {
      ctx.beginPath();
      ctx.moveTo(x - o + 0.1, k);
      ctx.lineTo(x + w + o - 0.1, k);
      ctx.stroke();
    }
  } else {
    for (let k = x - o + 0.6; k < x + w + o; k += 0.6) {
      ctx.beginPath();
      ctx.moveTo(k, y - o + 0.1);
      ctx.lineTo(k, y + h + o - 0.1);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = shade(base, -0.3);
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  if (horizontalRidge) {
    ctx.moveTo(x + 0.6, y + h / 2);
    ctx.lineTo(x + w - 0.6, y + h / 2);
  } else {
    ctx.moveTo(x + w / 2, y + 0.6);
    ctx.lineTo(x + w / 2, y + h - 0.6);
  }
  ctx.stroke();
  if (b.kind === "home") {
    // Chimney.
    ctx.fillStyle = "#9A6E58";
    rr(ctx, x + w * 0.2, y + h * 0.2, 0.9, 0.9, 0.08);
    ctx.fill();
    ctx.fillStyle = "#5B4A40";
    ctx.fillRect(x + w * 0.2 + 0.2, y + h * 0.2 + 0.2, 0.5, 0.5);
  } else {
    // Flat commercial roof units.
    ctx.fillStyle = "#C9C3BA";
    for (const [fx, fy] of [[0.2, 0.3], [0.6, 0.65]]) {
      rr(ctx, x + w * fx!, y + h * fy!, 1.6, 1.2, 0.1);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawBubble(ctx: Ctx, x: number, y: number, text: string, S: number): void {
  ctx.save();
  const size = Math.max(11, Math.min(14, S * 0.42));
  ctx.font = `500 ${size}px ${FONT_UI}`;
  const maxW = 190;
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (ctx.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  const tw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)));
  const lh = size * 1.25;
  const bw = tw + 18;
  const bh = lines.length * lh + 10;
  const bx = x - bw / 2;
  const by = y - bh;
  ctx.shadowColor = "rgba(57,44,37,0.18)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  rr(ctx, bx, by, bw, bh, 10);
  ctx.fillStyle = C.card;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.beginPath();
  ctx.moveTo(x - 6, by + bh - 0.5);
  ctx.lineTo(x, by + bh + 7);
  ctx.lineTo(x + 6, by + bh - 0.5);
  ctx.fill();
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  rr(ctx, bx, by, bw, bh, 10);
  ctx.stroke();
  ctx.fillStyle = C.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, x, by + 5 + i * lh));
  ctx.restore();
}

function drawName(ctx: Ctx, x: number, y: number, name: string): void {
  ctx.save();
  ctx.font = `600 11px ${FONT_UI}`;
  const tw = ctx.measureText(name).width;
  rr(ctx, x - tw / 2 - 6, y, tw + 12, 17, 8);
  ctx.fillStyle = "rgba(255,250,243,0.88)";
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, x, y + 9);
  ctx.restore();
}

export { WALL_T };
