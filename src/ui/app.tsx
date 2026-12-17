// The card's root component. Owns the frame loop, camera, input and the
// React overlay. The simulation (src/sim) is the only authority over state;
// this file reads it every frame and sends intents into it.

import { TICKS_PER_HOUR, dateTimeOf, formatClock, formatDate } from "../core/time";
import { formatMoney } from "../economy/money";
import { Game } from "../sim/game";
import { createWorld, startingTick } from "../sim/setup";
import { MemoryStore, loadGame, readManifest, readSave, writeSave, type Manifest, type SaveStore } from "../sim/save";
import type { Intent, Receipt, TalkTopic } from "../sim/types";
import { meters, mood, moodWord, NEED_LABELS, fullName } from "../sim/people";
import { distToFurn, fmtTime } from "../sim/actions";
import { resolveDecision } from "../sim/economy";
import type { DialogueResult } from "../sim/dialogue";
import { buildingAt, rectContains } from "../world/map";
import { pickStore, type YuminaApi } from "../platform/host";
import { Renderer, type Camera } from "./render";
import { InputController } from "./input";
import { CSS } from "./styles";
import { C } from "./theme";
import { Portrait, Ring, guardSheet } from "./parts";
import { DialogueOverlay, narrate, type Transcript } from "./dialogue";
import { DOMAINS, DomainSheet } from "./domains";
import { CheckoutSheet, ContainerSheet, CookSheet, FixtureSheet, ItemSheet, MakeSheet, MenuSheet, ShelfSheet, SkipSheet, SleepSheet, WorkSheet, furnitureIcon, primaryAction, type Domain, type SheetState, type Ui } from "./sheets";
import type { NeedKey } from "../sim/types";

const SPEEDS = [0, 1, 3, 10, 30];
const MIN_SCALE = 12;
const MAX_SCALE = 90;

interface Toast {
  id: number;
  text: string;
  tone: "info" | "good" | "bad";
  talkTo?: string;
}

/** Browser storage for the local development harness only (outside Yumina). */
class BrowserStore implements SaveStore {
  name = "This browser (development harness)";
  get(k: string): Promise<string | null> {
    return Promise.resolve(window.localStorage.getItem(k));
  }
  set(k: string, v: string): Promise<void> {
    window.localStorage.setItem(k, v);
    return Promise.resolve();
  }
}

function chooseStore(api: YuminaApi | null): SaveStore {
  const s = pickStore(api);
  if (s) return s;
  try {
    if (!api && typeof window !== "undefined" && window.localStorage) {
      window.localStorage.getItem("lc.probe");
      return new BrowserStore();
    }
  } catch {
    // Storage blocked: fall through to memory.
  }
  const m = new MemoryStore();
  (m as unknown as { name: string }).name = "Memory only (not saved between sessions)";
  return m;
}

function liveApi(ref: { current: YuminaApi | null }): YuminaApi {
  return new Proxy({} as YuminaApi, {
    get(_t, k) {
      const cur = ref.current as unknown as Record<string | symbol, unknown> | null;
      const v = cur?.[k];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(cur) : v;
    },
  });
}

export default function App() {
  const api: YuminaApi | null = typeof useYumina === "function" ? useYumina() : null;
  // The SDK object may be a new value on each render (variables change), so
  // the store reads the latest one through a ref and is created only once.
  const apiRef = React.useRef(api);
  apiRef.current = api;
  const [store] = React.useState<SaveStore>(() => chooseStore(api ? liveApi(apiRef) : null));
  const [phase, setPhase] = React.useState<"boot" | "title" | "play">("boot");
  const [manifest, setManifest] = React.useState<Manifest | null>(null);
  const [bootError, setBootError] = React.useState<string | null>(null);
  const gameRef = React.useRef<Game | null>(null);

  React.useEffect(() => {
    let live = true;
    readManifest(store).then((m) => {
      if (!live) return;
      setManifest(m);
      setPhase("title");
    }, (e) => {
      if (!live) return;
      setBootError(`Couldn't read saves: ${String((e as Error)?.message ?? e)}`);
      setPhase("title");
    });
    return () => { live = false; };
  }, [store]);

  const start = (g: Game) => {
    gameRef.current = g;
    setPhase("play");
  };

  return (
    <div className={`lc${api?.patchVariables || api?.sessionStorage ? " hosted" : ""}${api?.fullscreenActive ? " immersive" : ""}`}>
      <style>{CSS}</style>
      {phase === "boot" ? <div className="title"><div className="title-card"><h1>The Living Continuum</h1><div className="tag-line">Opening the world…</div></div></div> : null}
      {phase === "title" ? <Title store={store} manifest={manifest} error={bootError} onStart={start} /> : null}
      {phase === "play" && gameRef.current ? <Play g={gameRef.current} api={api} store={store} onQuit={() => { gameRef.current = null; readManifest(store).then(setManifest, () => setManifest(null)); setPhase("title"); }} /> : null}
    </div>
  );
}

function Title({ store, manifest, error, onStart }: { store: SaveStore; manifest: Manifest | null; error: string | null; onStart: (g: Game) => void }) {
  const [first, setFirst] = React.useState("Alex");
  const [last, setLast] = React.useState("Moreno");
  const [pronoun, setPronoun] = React.useState<"she" | "he" | "they">("they");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(error);
  const [fresh, setFresh] = React.useState(!manifest);
  const cont = async () => {
    setBusy(true);
    try {
      const r = await readSave(store);
      if (!r) throw new Error("No save found.");
      if ("error" in r) throw new Error(r.error);
      onStart(loadGame(r.state));
    } catch (e) {
      setErr(`Couldn't load the save: ${String((e as Error)?.message ?? e)}`);
      setBusy(false);
    }
  };
  const begin = () => {
    const seed = ((Date.now() % 2147483647) ^ Math.floor(Math.random() * 1e9)) >>> 0;
    const { state, map } = createWorld({ seed, playerFirst: first.trim() || "Alex", playerLast: last.trim() || "Moreno", playerPronoun: pronoun });
    state.tick = startingTick();
    onStart(new Game(state, map));
  };
  return (
    <div className="title">
      <div className="title-card">
        <div style={{ fontSize: 12, letterSpacing: 2, textTransform: "uppercase", color: C.inkSoft, fontWeight: 700 }}>Maple Street, Lakeview</div>
        <h1>The Living<br />Continuum</h1>
        <div className="tag-line">Every life begins. Every life ends. The world continues.</div>
        {err ? <div className="card" style={{ color: C.negativeInk, fontSize: 13.5 }}>{err}</div> : null}
        {manifest && !fresh ? (
          <div className="card" style={{ textAlign: "left" }}>
            <div className="serif" style={{ fontSize: 18, fontWeight: 600 }}>{manifest.playerName}</div>
            <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>{formatDate(dateTimeOf(manifest.tick))} · {formatClock(dateTimeOf(manifest.tick))} · saved to {store.name.toLowerCase()}</div>
            <button className="btn primary" style={{ width: "100%", minHeight: 50, fontSize: 16 }} disabled={busy} onClick={cont}>{busy ? "Loading…" : "Continue this life"}</button>
            <button className="btn ghost" style={{ width: "100%", marginTop: 6 }} onClick={() => setFresh(true)}>Start a new life instead</button>
          </div>
        ) : (
          <div className="card" style={{ textAlign: "left" }}>
            <div className="field"><label htmlFor="lc-first">First name</label><input id="lc-first" value={first} maxLength={20} onChange={(e) => setFirst(e.target.value)} /></div>
            <div className="field"><label htmlFor="lc-last">Last name</label><input id="lc-last" value={last} maxLength={24} onChange={(e) => setLast(e.target.value)} /></div>
            <div className="field"><label>Pronouns</label>
              <div className="seg">{(["she", "he", "they"] as const).map((x) => <button key={x} className={pronoun === x ? "on" : ""} onClick={() => setPronoun(x)}>{x === "she" ? "She/her" : x === "he" ? "He/him" : "They/them"}</button>)}</div>
            </div>
            <div className="muted" style={{ fontSize: 12.5, margin: "6px 0 12px" }}>You're in your twenties, renting 12 Maple Street in Lakeview, USA, with a weekday job sorting parcels at the depot. Prices and wages are in US dollars.</div>
            <button className="btn primary" style={{ width: "100%", minHeight: 50, fontSize: 16 }} onClick={begin}>Begin this life</button>
            {manifest ? <><div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Starting over replaces the existing save the next time the game saves.</div><button className="btn ghost" style={{ width: "100%", marginTop: 4 }} onClick={() => setFresh(false)}>Back to the saved life</button></> : null}
          </div>
        )}
      </div>
    </div>
  );
}

function Play({ g, api, store, onQuit }: { g: Game; api: YuminaApi | null; store: SaveStore; onQuit: () => void }) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [, setFrame] = React.useState(0);
  const [sheet, setSheet] = React.useState<SheetState | null>(null);
  const [tab, setTab] = React.useState<Domain>("life");
  const [inspect, setInspect] = React.useState<string | null>(null);
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const [basket, setBasket] = React.useState<Record<string, number>>({});
  const [tr, setTr] = React.useState<Transcript | null>(null);
  const [saveState, setSaveState] = React.useState<{ at: number; text: string }>({ at: 0, text: "" });
  const [joy, setJoy] = React.useState<{ active: boolean; cx: number; cy: number; kx: number; ky: number }>({ active: false, cx: 0, cy: 0, kx: 0, ky: 0 });
  const cam = React.useRef<Camera & { follow: boolean }>({ x: g.player.pos.x, y: g.player.pos.y, scale: 40, follow: true });
  const pending = React.useRef<{ kind: "furn" | "person"; id: string } | null>(null);
  const sheetRef = React.useRef(sheet);
  sheetRef.current = sheet;
  const trRef = React.useRef(tr);
  trRef.current = tr;
  const saving = React.useRef(false);
  const lastSaveHour = React.useRef(Math.floor(g.state.tick / TICKS_PER_HOUR));
  const toastId = React.useRef(1);
  const inputRef = React.useRef<InputController | null>(null);

  const toast = React.useCallback((text: string, tone: Toast["tone"] = "info", talkTo?: string) => {
    const id = toastId.current++;
    setToasts((ts) => [...ts.slice(-3), { id, text, tone, talkTo }]);
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), talkTo ? 6000 : 3800);
  }, []);

  const save = React.useCallback(async (why: string) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await writeSave(store, g);
      setSaveState({ at: Date.now(), text: `Saved ${fmtTime(g.state.tick)} · ${why}` });
    } catch (e) {
      setSaveState({ at: Date.now(), text: `Save failed: ${String((e as Error)?.message ?? e)}` });
    } finally {
      saving.current = false;
    }
  }, [g, store]);

  const act = React.useCallback((intent: Intent): Receipt => {
    const r = g.submit(intent);
    if (r.ok && (intent.type === "buy" || intent.type === "work")) void save(intent.type === "buy" ? "after a purchase" : "shift started");
    return r;
  }, [g, save]);

  const talkTo = React.useCallback((id: string) => {
    const o = g.state.people[id];
    const p = g.player;
    if (!o || o.away) return;
    const d = Math.hypot(o.pos.x - p.pos.x, o.pos.y - p.pos.y);
    if (d <= 2.2) {
      p.plan = null;
      p.path = null;
      setTr({ with: id, lines: [] });
      return;
    }
    const a = Math.atan2(p.pos.y - o.pos.y, p.pos.x - o.pos.x);
    pending.current = { kind: "person", id };
    g.setPlan(p, { label: `Walk over to ${o.first}`, reason: "You", at: 0, steps: [{ kind: "go", x: o.pos.x + Math.cos(a) * 1.2, y: o.pos.y + Math.sin(a) * 1.2 }] });
  }, [g]);

  const ui: Ui = { g, act, open: setSheet, basket, setBasket, toast, talkTo };
  const uiRef = React.useRef(ui);
  uiRef.current = ui;

  const useFurniture = React.useCallback((furnId: string) => {
    const f = g.map.furnitureById[furnId];
    if (!f) return;
    const pa = primaryAction(g, f);
    if (!pa) return;
    if (pa.sheet) {
      guardSheet();
      setSheet(pa.sheet);
    }
    else if (pa.intent) {
      const r = uiRef.current.act(pa.intent);
      if (!r.ok) toast(r.text, "bad");
    }
  }, [g, toast]);

  const goUse = React.useCallback((furnId: string) => {
    const f = g.map.furnitureById[furnId];
    if (!f) return;
    const p = g.player;
    if (distToFurn(p, f) <= 1.3) {
      useFurniture(furnId);
      return;
    }
    const sp = g.standPoint(p, f);
    pending.current = { kind: "furn", id: furnId };
    g.setPlan(p, { label: `Walk to the ${f.label.toLowerCase()}`, reason: "You", at: 0, steps: [{ kind: "go", x: sp.x, y: sp.y, furn: f.id }] });
  }, [g, useFurniture]);

  const say = React.useCallback((topic: TalkTopic, said?: string) => {
    const cur = trRef.current;
    if (!cur) return;
    const r = g.submit({ type: "talk", actor: g.player.id, target: cur.with, topic });
    if (!r.ok) toast(r.text, "bad");
    if (topic === "goodbye" && r.ok) setTimeout(() => setTr(null), 1400);
    void said;
  }, [g, toast]);

  // Frame loop, input, resize.
  React.useEffect(() => {
    const cv = canvasRef.current!;
    const ctx = cv.getContext("2d")!;
    const renderer = new Renderer(g.map);
    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      const r = cv.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      if (!cam.current.scale || cam.current.scale === 40) cam.current.scale = Math.max(26, Math.min(48, Math.min(w, h) / 11));
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(cv);
    window.addEventListener("resize", resize);
    const toWorld = (sx: number, sy: number) => ({ x: cam.current.x + (sx - w / 2) / cam.current.scale, y: cam.current.y + (sy - h / 2) / cam.current.scale });
    const input = new InputController(cv, {
      onTap(sx, sy) {
        if (g.state.skip) return;
        const wp = toWorld(sx, sy);
        const p = g.player;
        const inside = buildingAt(g.map, p.pos.x, p.pos.y);
        // People are drawn standing up from their feet, so test around their body.
        let best: { id: string; d: number } | null = null;
        for (const o of Object.values(g.state.people)) {
          if (o.isPlayer || o.away) continue;
          const ob = buildingAt(g.map, o.pos.x, o.pos.y);
          if (ob && ob !== inside) continue;
          const d = Math.hypot(wp.x - o.pos.x, (wp.y - (o.pos.y - 0.6)) * 0.7);
          if (d < 0.7 && (!best || d < best.d)) best = { id: o.id, d };
        }
        if (best) {
          uiRef.current.talkTo(best.id);
          return;
        }
        // Furniture anywhere: inside this building, outdoors, or in another
        // building (the player walks there; private doors still apply).
        const tb = buildingAt(g.map, wp.x, wp.y);
        const f = g.map.furniture.find((x) => (x.buildingId ?? null) === (tb?.id ?? null) && rectContains(x.rect, wp.x, wp.y, 0.15) && primaryAction(g, x));
        if (f) {
          goUse(f.id);
          return;
        }
        pending.current = null;
        g.setPlan(p, { label: "Walk there", reason: "You", at: 0, steps: [{ kind: "go", x: wp.x, y: wp.y }] });
      },
      onPan(dx, dy) {
        cam.current.follow = false;
        cam.current.x -= dx / cam.current.scale;
        cam.current.y -= dy / cam.current.scale;
      },
      onZoom(f, sx, sy) {
        const before = toWorld(sx, sy);
        cam.current.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, cam.current.scale * f));
        if (!cam.current.follow) {
          const after = toWorld(sx, sy);
          cam.current.x += before.x - after.x;
          cam.current.y += before.y - after.y;
        }
      },
      onKey(k) {
        if (k === "escape") {
          if (trRef.current) setTr(null);
          else setSheet(null);
          return;
        }
        if (sheetRef.current || trRef.current) return;
        if (k === " ") g.state.speed = g.state.speed === 0 ? 1 : 0;
        else if (["1", "2", "3", "4", "5"].includes(k)) g.state.speed = SPEEDS[Number(k) - 1]!;
        else if (k === "e" || k === "enter") document.querySelector<HTMLButtonElement>(".lc .act.main")?.click();
        else if (k === "c") cam.current.follow = true;
        else if (k === "+" || k === "=") cam.current.scale = Math.min(MAX_SCALE, cam.current.scale * 1.15);
        else if (k === "-") cam.current.scale = Math.max(MIN_SCALE, cam.current.scale / 1.15);
      },
    });
    inputRef.current = input;
    // Read-only hook for automated tests (tests/browser): lets a test find
    // where things are on screen and check state. Tests act through real
    // pointer/touch events, not through this object.
    (window as unknown as { __lc?: unknown }).__lc = {
      g,
      worldToScreen: (x: number, y: number) => ({ x: (x - cam.current.x) * cam.current.scale + w / 2, y: (y - cam.current.y) * cam.current.scale + h / 2 }),
      cam: cam.current,
    };
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    let joyWas = false;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = g.state;
      const modal = g.pendingDecision();
      const blocking = !!trRef.current || !!(sheetRef.current && sheetRef.current.kind !== "domain");
      g.input = blocking || s.skip ? { x: 0, y: 0, run: false } : { ...input.move };
      if (input.move.x || input.move.y) {
        cam.current.follow = true;
        if (pending.current) pending.current = null;
      }
      if (!modal) g.update(dt);
      // Arrival: do what the player tapped.
      const p = g.player;
      const pend = pending.current;
      if (pend && !p.plan && !p.path) {
        pending.current = null;
        if (pend.kind === "furn") {
          const f = g.map.furnitureById[pend.id];
          if (f && distToFurn(p, f) <= 1.5) useFurniture(pend.id);
        } else {
          const o = s.people[pend.id];
          if (o && !o.away && Math.hypot(o.pos.x - p.pos.x, o.pos.y - p.pos.y) <= 2.4) setTr({ with: pend.id, lines: [] });
          else if (o) toast(`${o.first} moved away.`, "info");
        }
      }
      // Events → UI.
      for (const e of g.drainEvents()) {
        if (e.kind === "dialogue") {
          const res = e.data as DialogueResult;
          const cur = trRef.current;
          if (cur && cur.with === res.with) {
            const lines = res.lines.map((l) => ({ ...l }));
            const next: Transcript = { ...cur, lines: [...cur.lines, ...lines.filter((l) => !(l.speaker === p.id && cur.lines.length && cur.lines[cur.lines.length - 1]!.speaker === p.id))] };
            if (res.learned) next.lines.push({ speaker: "note", text: "", note: "You learned something about the street's history (World → The street's past)." });
            if (res.hired) next.lines.push({ speaker: "note", text: "", note: `You were hired: ${res.hired}. See Work.` });
            setTr(next);
            void narrate(api, g, res).then((voiced) => {
              if (!voiced) return;
              setTr((t) => {
                if (!t || t.with !== res.with) return t;
                const ls = t.lines.slice();
                for (let i = ls.length - 1; i >= 0; i--) if (ls[i]!.speaker === res.with) { ls[i] = { ...ls[i]!, voiced }; break; }
                return { ...t, lines: ls };
              });
            });
          }
          if (res.hired) void save("new job");
        } else if (e.kind === "toast") {
          const d = e.data as { talkTo?: string } | undefined;
          toast(e.text, e.tone ?? "info", d?.talkTo);
        } else if (e.kind === "receipt") {
          if (e.tone === "bad" || /bought|paid|hired|clock/i.test(e.text)) toast(e.text, e.tone ?? "info");
        } else if (e.kind === "levelup") toast(e.text, "good");
        else if (e.kind === "skip_end") {
          toast(e.text, "info");
          void save("time skipped");
        }
      }
      // Autosave each game hour of normal play.
      const hr = Math.floor(s.tick / TICKS_PER_HOUR);
      if (!s.skip && hr !== lastSaveHour.current) {
        lastSaveHour.current = hr;
        void save("hourly");
      }
      // Camera.
      const c = cam.current;
      if (c.follow) {
        const k = 1 - Math.exp(-dt * 8);
        c.x += (p.pos.x - c.x) * k;
        c.y += (p.pos.y - 0.4 - c.y) * k;
      }
      c.x = Math.max(0, Math.min(g.map.width, c.x));
      c.y = Math.max(0, Math.min(g.map.height, c.y));
      renderer.active.clear();
      for (const o of Object.values(s.people)) {
        const a = o.activity;
        if (a?.furn && (a.kind === "watch_tv" || a.kind === "cook" || a.kind === "shower" || a.kind === "computer")) renderer.active.add(a.furn);
      }
      renderer.draw(ctx, g, c, w, h, dpr, now / 1000);
      if (input.joy.active !== joyWas || input.joy.active) {
        joyWas = input.joy.active;
        setJoy({ ...input.joy });
      }
      if (now - lastUi > 200) {
        lastUi = now;
        setFrame((n) => n + 1);
      }
    };
    raf = requestAnimationFrame(frame);
    const onHide = () => {
      if (document.visibilityState === "hidden") void save("app hidden");
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      cancelAnimationFrame(raf);
      input.dispose();
      ro?.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [g]);

  const s = g.state;
  const p = g.player;
  const dt = dateTimeOf(s.tick);
  const m = meters(p);
  const md = mood(p, s.tick);
  const decision = g.pendingDecision();
  const near = s.skip ? [] : g.nearby(1.6).slice(0, 3);
  const act0 = p.activity;
  const showNeeds: NeedKey[] = ["hunger", "thirst", "energy", "bladder", "hygiene", "fun", "social"];
  const NEED_ICON: Record<NeedKey, string> = { hunger: "🍽", thirst: "💧", energy: "⚡", bladder: "🚻", hygiene: "🧼", fun: "🎈", social: "💬" };
  const NEED_C: Record<NeedKey, string> = { hunger: C.occupation, thirst: C.learning, energy: C.life, hygiene: C.world, bladder: C.development, fun: C.opportunity, social: C.people };
  const cur = s.currency;
  const actProgress = act0?.work ? Math.max(0, Math.min(1, (act0.done ?? 0) / act0.work)) : act0?.end ? Math.max(0, Math.min(1, (s.tick - act0.start) / Math.max(1, act0.end - act0.start))) : null;
  const skipPct = s.skip ? Math.max(0, Math.min(1, (s.tick - s.skip.startedAt) / Math.max(1, s.skip.until - s.skip.startedAt))) : 0;

  return (
    <>
      <canvas ref={canvasRef} aria-label="The neighbourhood. Drag in the lower-left to walk, tap to go somewhere or use something." />
      <div className="hud-top">
        <div className="pill clock" aria-live="off">
          <div className="t">{formatClock(dt)}</div>
          <div className="d">{formatDate(dt)}</div>
        </div>
        <div className="pill speeds" role="group" aria-label="Game speed">
          {SPEEDS.map((sp) => <button key={sp} className={s.skip ? "" : g.effectiveSpeed() === sp ? "on" : s.speed === sp ? "held" : ""} title={s.speed === sp && g.effectiveSpeed() !== sp ? "Resumes when you stop steering" : undefined} onClick={() => { g.state.speed = sp; setFrame((n) => n + 1); }} aria-label={sp === 0 ? "Pause" : `Speed ${sp}×`}>{sp === 0 ? "❚❚" : `${sp}×`}</button>)}
        </div>
        <div className="spacer" />
        <button className="pill money" onClick={() => { setTab("assets"); setSheet({ kind: "domain", tab: "assets" }); }}>{formatMoney(g.ledger.balance(p.accountId), cur)}<small>checking</small></button>
      </div>
      <div className="pill needs" role="group" aria-label="Needs">
        {showNeeds.map((k) => <div className="need" key={k} title={`${NEED_LABELS[k]} ${Math.round(m[k])}`}><Ring value={m[k]} color={m[k] < 25 ? C.negative : NEED_C[k]} icon={NEED_ICON[k]} label={NEED_LABELS[k]} /></div>)}
        <div className="mood">{moodWord(md)}</div>
      </div>
      <button className="pill skipbtn" onClick={() => setSheet({ kind: "skip" })} aria-label="Pass time or age up" title="Pass time / Age up">⏭</button>
      <div className="zoom">
        <button className="pill" onClick={() => { cam.current.scale = Math.max(MIN_SCALE, cam.current.scale / 1.2); }} aria-label="Zoom out">−</button>
        <button className="pill" onClick={() => { cam.current.scale = Math.min(MAX_SCALE, cam.current.scale * 1.2); }} aria-label="Zoom in">+</button>
      </div>
      {!cam.current.follow ? <div className="recenter"><button className="btn small" onClick={() => { cam.current.follow = true; }}>◎ Follow</button></div> : null}
      {act0 || p.plan ? (
        <div className="pill chip">
          <span>{act0 ? act0.label : p.plan!.label}</span>
          {actProgress !== null ? <span className="bar"><i style={{ width: `${actProgress * 100}%` }} /></span> : null}
          {act0?.end ? <span className="muted" style={{ fontSize: 12 }}>until {fmtTime(act0.end)}</span> : null}
          {!s.skip ? <button className="btn small" onClick={() => { if (act0) g.submit({ type: "stop", actor: p.id }); else { p.plan = null; p.path = null; pending.current = null; } }}>Stop</button> : null}
        </div>
      ) : null}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}${t.talkTo ? " action" : ""}`} onClick={() => { if (t.talkTo) talkTo(t.talkTo); }}>
            {t.text}{t.talkTo ? <b style={{ marginLeft: 8, textDecoration: "underline" }}>Talk</b> : null}
          </div>
        ))}
      </div>
      {!s.skip && !tr ? (
        <div className="actions">
          {near.map((n, i) => {
            if (n.kind === "person") {
              return <button key={n.p.id} className={`act${i === 0 ? " main" : ""}`} onClick={() => talkTo(n.p.id)}><span className="ic" style={{ background: "#F6E7DF", padding: 0, overflow: "hidden" }}><Portrait p={n.p} size={i === 0 ? 40 : 34} /></span>Talk to {n.p.first}</button>;
            }
            const pa = primaryAction(g, n.f);
            if (!pa) return null;
            return <button key={n.f.id} className={`act${i === 0 ? " main" : ""}`} onClick={() => useFurniture(n.f.id)}><span className="ic" style={{ background: C.bg }}>{pa.icon || furnitureIcon(n.f)}</span>{pa.label}</button>;
          })}
          {Object.values(basket).some((q) => q > 0) && buildingAt(g.map, p.pos.x, p.pos.y)?.id === "market" ? <button className="act" onClick={() => setSheet({ kind: "checkout" })}><span className="ic" style={{ background: "#EFF6EC" }}>🧺</span>Basket ({Object.values(basket).reduce((a, b) => a + b, 0)})</button> : null}
        </div>
      ) : null}
      <div className="pill tabs" role="tablist">
        {DOMAINS.map((d) => (
          <button key={d.id} role="tab" aria-selected={sheet?.kind === "domain" && tab === d.id} className={sheet?.kind === "domain" && tab === d.id ? "on" : ""} onClick={() => { setTab(d.id); setInspect(null); setSheet({ kind: "domain", tab: d.id }); }}>
            <span className="d" style={{ background: d.color }}>{d.icon}</span>{d.label}
          </button>
        ))}
      </div>
      {joy.active ? <div className="joy" style={{ left: joy.cx, top: joy.cy }}><i style={{ transform: `translate(${joy.kx}px, ${joy.ky}px)` }} /></div> : null}
      {!joy.active && s.tick - s.createdTick < TICKS_PER_HOUR * 2 && !sheet ? <div className="joyhint">Drag here to walk</div> : null}
      {saveState.text && Date.now() - saveState.at < 4000 ? <div className="saved">{saveState.text}</div> : null}
      {s.skip ? (
        <div className="modal-wrap" style={{ background: "rgba(57,44,37,.12)", alignItems: "flex-start", paddingTop: "calc(env(safe-area-inset-top,0px) + 120px)" }}>
          <div className="modal" style={{ maxWidth: 360 }}>
            <div className="muted" style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase" }}>Time passing</div>
            <h2>{s.skip.label}</h2>
            <p>{formatDate(dt)} · {formatClock(dt)} — {fullName(p)} is {(act0?.label ?? p.plan?.label ?? "going about the day").toLowerCase()}.</p>
            <div className="meter" style={{ marginBottom: 12 }}><i style={{ width: `${skipPct * 100}%`, background: C.world }} /></div>
            <button className="btn" style={{ width: "100%" }} onClick={() => g.endSkip("You stopped skipping.")}>Stop</button>
          </div>
        </div>
      ) : null}
      {sheet && !s.skip ? renderSheet(ui, sheet, tab, setTab, inspect, setInspect, `${store.name}. ${saveState.text}`, onQuit, save) : null}
      {tr && !s.skip ? <DialogueOverlay g={g} api={api} tr={tr} setTr={setTr} act={(t, said) => { if (said) setTr({ ...tr }); say(t, said); }} onClose={() => { if (p.activity?.kind === "talk") g.submit({ type: "stop", actor: p.id }); setTr(null); }} /> : null}
      {decision ? (
        <div className="modal-wrap">
          <div className="modal" role="alertdialog" aria-label={decision.title}>
            {decision.from && s.people[decision.from] ? <Portrait p={s.people[decision.from]!} size={52} ring={C.people} /> : <div style={{ fontSize: 34 }}>{decision.kind === "birthday" ? "🎂" : "✉️"}</div>}
            <h2>{decision.title}</h2>
            <p>{decision.body}</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {decision.options.map((o, i) => (
                <button key={o.id} className={`btn${i === 0 ? " primary" : ""}`} style={{ minHeight: 48, flexDirection: "column", gap: 0 }} onClick={() => { const r = resolveDecision(g, decision.id, o.id); toast(r, "info"); void save("decision"); setFrame((n) => n + 1); }}>
                  {o.label}{o.hint ? <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.8 }}>{o.hint}</span> : null}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function renderSheet(ui: Ui, sheet: SheetState, tab: Domain, setTab: (d: Domain) => void, inspect: string | null, setInspect: (id: string | null) => void, saveInfo: string, onQuit: () => void, save: (why: string) => Promise<void>) {
  switch (sheet.kind) {
    case "container": return <ContainerSheet ui={ui} furnId={sheet.furn} cid={sheet.cid} />;
    case "cook": return <CookSheet ui={ui} furnId={sheet.furn} />;
    case "sleep": return <SleepSheet ui={ui} furnId={sheet.furn} />;
    case "shelf": return <ShelfSheet ui={ui} furnId={sheet.furn} />;
    case "checkout": return <CheckoutSheet ui={ui} />;
    case "work": return <WorkSheet ui={ui} furnId={sheet.furn} />;
    case "menu": return <MenuSheet ui={ui} furnId={sheet.furn} />;
    case "skip": return <SkipSheet ui={ui} />;
    case "make": return <MakeSheet ui={ui} furnId={sheet.furn} />;
    case "fixture": return <FixtureSheet ui={ui} furnId={sheet.furn} />;
    case "item": return <ItemSheet ui={ui} itemId={sheet.item} />;
    case "info": return <InfoSheet ui={ui} title={sheet.title} body={sheet.body} />;
    case "bag": return <DomainSheet ui={ui} tab="assets" setTab={setTab} inspect={inspect} setInspect={setInspect} saveInfo={saveInfo} />;
    case "domain": return (
      <>
        <DomainSheet ui={ui} tab={tab} setTab={setTab} inspect={inspect} setInspect={setInspect} saveInfo={saveInfo} />
        {tab === "world" ? <div style={{ position: "absolute", left: 0, right: 0, bottom: 12, display: "flex", justifyContent: "center", gap: 8, pointerEvents: "auto" }}>
          <button className="btn small" onClick={() => void save("manual")}>Save now</button>
          <button className="btn small" onClick={() => { void save("before leaving").then(onQuit); }}>Save and exit to title</button>
        </div> : null}
      </>
    );
  }
}

function InfoSheet({ ui, title, body }: { ui: Ui; title: string; body: string }) {
  const { Sheet } = PartsRef;
  return <Sheet title={title} onClose={() => ui.open(null)}><div className="card" style={{ fontSize: 14.5 }}>{body}</div></Sheet>;
}

import * as Parts from "./parts";
const PartsRef = Parts;
