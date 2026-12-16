// Pointer, touch and keyboard input. Produces a movement vector for the
// player, taps in world space, camera pans and zoom. Gestures:
//   touch in the lower-left area  → floating virtual joystick (push far to run)
//   short tap elsewhere           → walk there / use what was tapped
//   drag elsewhere                → pan the camera
//   two fingers                   → pinch zoom
//   mouse: click / drag / wheel; keyboard: WASD or arrows, Shift to run.

export interface InputCallbacks {
  onTap(sx: number, sy: number): void;
  onPan(dx: number, dy: number): void;
  onZoom(factor: number, sx: number, sy: number): void;
  onKey(key: string): void;
}

export interface JoystickState {
  active: boolean;
  cx: number;
  cy: number;
  kx: number;
  ky: number;
}

const JOY_R = 58;

export class InputController {
  move = { x: 0, y: 0, run: false };
  joy: JoystickState = { active: false, cx: 0, cy: 0, kx: 0, ky: 0 };
  private keys = new Set<string>();
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; moved: boolean; joy: boolean }>();
  private pinchD = 0;
  private detach: Array<() => void> = [];

  constructor(private el: HTMLElement, private cb: InputCallbacks) {
    const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      el.addEventListener(t, f as EventListener, o);
      this.detach.push(() => el.removeEventListener(t, f as EventListener));
    };
    const onWin = <K extends keyof WindowEventMap>(t: K, f: (e: WindowEventMap[K]) => void) => {
      window.addEventListener(t, f as EventListener);
      this.detach.push(() => window.removeEventListener(t, f as EventListener));
    };
    on("pointerdown", (e) => this.down(e));
    on("pointermove", (e) => this.moveP(e));
    on("pointerup", (e) => this.up(e));
    on("pointercancel", (e) => this.up(e, true));
    on("wheel", (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      this.cb.onZoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    on("contextmenu", (e) => e.preventDefault());
    onWin("keydown", (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.cb.onKey(k);
      this.keys.add(k);
      this.updateKeys();
    });
    onWin("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
      this.updateKeys();
    });
    onWin("blur", () => {
      this.keys.clear();
      this.updateKeys();
    });
  }

  dispose(): void {
    for (const d of this.detach) d();
  }

  private updateKeys(): void {
    if (this.joy.active) return;
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.has("a") || k.has("arrowleft")) x -= 1;
    if (k.has("d") || k.has("arrowright")) x += 1;
    if (k.has("w") || k.has("arrowup")) y -= 1;
    if (k.has("s") || k.has("arrowdown")) y += 1;
    const len = Math.hypot(x, y) || 1;
    this.move = { x: x / len, y: y / len, run: k.has("shift") };
  }

  private local(e: PointerEvent): { x: number; y: number } {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private inJoyZone(x: number, y: number): boolean {
    const r = this.el.getBoundingClientRect();
    return x < r.width * 0.5 && y > r.height * 0.55;
  }

  private down(e: PointerEvent): void {
    if (e.button !== undefined && e.button > 0) return;
    const { x, y } = this.local(e);
    this.el.setPointerCapture?.(e.pointerId);
    const isTouch = e.pointerType === "touch" || e.pointerType === "pen";
    const joy = isTouch && !this.joy.active && this.pointers.size === 0 && this.inJoyZone(x, y);
    this.pointers.set(e.pointerId, { x, y, sx: x, sy: y, t: performance.now(), moved: false, joy });
    if (joy) this.joy = { active: true, cx: x, cy: y, kx: 0, ky: 0 };
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()].filter((p) => !p.joy);
      if (a && b) this.pinchD = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }

  private moveP(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const { x, y } = this.local(e);
    const dx = x - p.x;
    const dy = y - p.y;
    p.x = x;
    p.y = y;
    if (Math.hypot(x - p.sx, y - p.sy) > 9) p.moved = true;
    if (p.joy) {
      let kx = x - this.joy.cx;
      let ky = y - this.joy.cy;
      const d = Math.hypot(kx, ky);
      if (d > JOY_R) {
        kx = (kx / d) * JOY_R;
        ky = (ky / d) * JOY_R;
      }
      this.joy.kx = kx;
      this.joy.ky = ky;
      const raw = Math.hypot(x - this.joy.cx, y - this.joy.cy);
      const mag = Math.min(1, raw / JOY_R);
      const dead = 0.12;
      const m = mag < dead ? 0 : (mag - dead) / (1 - dead);
      const ux = raw > 0 ? (x - this.joy.cx) / raw : 0;
      const uy = raw > 0 ? (y - this.joy.cy) / raw : 0;
      this.move = { x: ux * m, y: uy * m, run: raw > JOY_R * 1.25 };
      return;
    }
    const free = [...this.pointers.values()].filter((q) => !q.joy);
    if (free.length >= 2) {
      const [a, b] = free;
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (this.pinchD > 0) this.cb.onZoom(d / this.pinchD, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
      this.pinchD = d;
      return;
    }
    if (p.moved) this.cb.onPan(dx, dy);
  }

  private up(e: PointerEvent, cancel = false): void {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (p.joy) {
      this.joy = { active: false, cx: 0, cy: 0, kx: 0, ky: 0 };
      this.move = { x: 0, y: 0, run: false };
      this.updateKeys();
      // A quick touch that never moved is a tap, even in the joystick area.
      if (!cancel && !p.moved && performance.now() - p.t < 350) this.cb.onTap(p.x, p.y);
      return;
    }
    if (this.pointers.size < 2) this.pinchD = 0;
    if (!cancel && !p.moved && performance.now() - p.t < 500 && this.pointers.size === 0) this.cb.onTap(p.x, p.y);
  }
}
