// Contextual screens that open from the physical world: a fridge, a stove,
// a bed, a shop shelf, the checkout, a work station.

import { TICKS_PER_HOUR, TICKS_PER_MINUTE, dateTimeOf, tickAt } from "../core/time";
import { formatMoney } from "../economy/money";
import { ITEMS, RECIPES, SKUS, itemName } from "../items/defs";
import { countItem, isSpoiled, staleness, type Container } from "../items/inventory";
import type { Furniture } from "../world/map";
import type { Game } from "../sim/game";
import type { Intent, Receipt } from "../sim/types";
import { basketTotal, distToFurn, fmtTime, kitchenSources, missingFor, shelfStock, shiftText, daysText, verbsFor, cap } from "../sim/actions";
import { cashierOnDuty, shiftWindow, shopIsOpen } from "../sim/economy";
import { meters } from "../sim/people";
import { OUTFITS, comfortLow } from "../sim/body";
import { formatTemp } from "../world/weather";
import { Sheet, Stepper } from "./parts";
import { C } from "./theme";

export type SheetState =
  | { kind: "container"; furn: string }
  | { kind: "cook"; furn: string }
  | { kind: "sleep"; furn: string }
  | { kind: "shelf"; furn: string }
  | { kind: "checkout" }
  | { kind: "work"; furn: string }
  | { kind: "menu"; furn: string }
  | { kind: "info"; title: string; body: string }
  | { kind: "skip" }
  | { kind: "domain"; tab: Domain }
  | { kind: "bag" };

export type Domain = "life" | "people" | "occupation" | "assets" | "world";

export interface Ui {
  g: Game;
  act: (intent: Intent) => Receipt;
  open: (s: SheetState | null) => void;
  basket: Record<string, number>;
  setBasket: (b: Record<string, number>) => void;
  toast: (text: string, tone?: "info" | "good" | "bad") => void;
  talkTo: (id: string) => void;
}

const VERB_LABEL: Record<string, [string, string]> = {
  sleep: ["Sleep", "🛏️"], shower: ["Take a shower", "🚿"], toilet: ["Use the toilet", "🚽"], wash: ["Wash up", "🧼"], drink: ["Drink a glass of water", "💧"],
  watch_tv: ["Watch TV", "📺"], read: ["Read a book", "📖"], computer: ["Use the computer", "💻"], sit: ["Sit down", "🪑"],
};

export function furnitureIcon(f: Furniture): string {
  const m: Partial<Record<Furniture["kind"], string>> = {
    bed: "🛏️", fridge: "🧊", cupboard: "🗄️", stove: "🍳", counter: "🔪", coffee_maker: "☕", sink: "🚰", toilet: "🚽", shower: "🚿", tv: "📺", couch: "🛋️",
    bookshelf: "📚", desk: "💻", table: "🍽️", shelf: "🛒", register: "🧾", bench_work: "📦", parcel_shelf: "📦", park_bench: "🪑", bus_stop: "🚏", mailbox: "📬", wardrobe: "👕",
  };
  return m[f.kind] ?? "✋";
}

/** The main thing tapping/using a piece of furniture does. */
export function primaryAction(g: Game, f: Furniture): { label: string; icon: string; sheet?: SheetState; intent?: Intent } | null {
  const p = g.player;
  const own = (k: Furniture["kind"]) => f.kind === k;
  if (own("fridge") || own("cupboard")) return { label: `Open ${f.label.toLowerCase()}`, icon: furnitureIcon(f), sheet: { kind: "container", furn: f.id } };
  if (own("stove") || own("counter") || own("coffee_maker")) return { label: own("coffee_maker") ? "Make coffee" : "Cook something", icon: furnitureIcon(f), sheet: { kind: "cook", furn: f.id } };
  if (own("bed")) return { label: "Sleep…", icon: "🛏️", sheet: { kind: "sleep", furn: f.id } };
  if (own("shelf")) return { label: `Browse ${f.label.toLowerCase()}`, icon: "🛒", sheet: { kind: "shelf", furn: f.id } };
  if (own("register")) {
    const mine = p.positionIds.map((id) => g.state.positions[id]!).find((x) => x.stationId === f.id);
    if (mine && shiftWindow(g, mine, g.state.tick)) return { label: "Start your shift", icon: "🧾", sheet: { kind: "work", furn: f.id } };
    return { label: "Checkout", icon: "🧾", sheet: { kind: "checkout" } };
  }
  if (own("bench_work") || (own("desk") && f.buildingId === "depot")) {
    const mine = p.positionIds.map((id) => g.state.positions[id]!).find((x) => x.stationId === f.id);
    if (mine) return { label: p.activity?.kind === "work" ? "Your station" : "Work station", icon: "📦", sheet: { kind: "work", furn: f.id } };
    return { label: f.label, icon: "📦", sheet: { kind: "info", title: f.label, body: "Someone else's work station." } };
  }
  if (own("bus_stop")) return { label: "Bus timetable", icon: "🚏", sheet: { kind: "info", title: "Route 7 — Downtown", body: "Buses leave every 20 minutes for downtown Lakeview, Lakeview High School and Harbor Road. Some of your neighbours commute this way. (Travelling beyond Maple Street is not built yet: the rest of the city is simulated only in aggregate, as the wider economy.)" } };
  if (own("mailbox")) return { label: "Check the mail", icon: "📬", sheet: { kind: "info", title: "Mailbox", body: mailText(g, f) } };
  if (own("wardrobe")) return { label: "Change clothes", icon: "👕", sheet: { kind: "menu", furn: f.id } };
  const verbs = verbsFor(f);
  if (verbs.length === 1) {
    const [label, icon] = VERB_LABEL[verbs[0]!]!;
    return { label, icon, intent: { type: "use", actor: p.id, furn: f.id, verb: verbs[0]! } };
  }
  if (verbs.length > 1) return { label: f.label, icon: furnitureIcon(f), sheet: { kind: "menu", furn: f.id } };
  return null;
}

function mailText(g: Game, f: Furniture): string {
  const p = g.player;
  if (f.id !== "mail1") return "This isn't your mailbox.";
  const hh = g.state.households[p.householdId]!;
  const dt = dateTimeOf(g.state.tick);
  return `A letter from ${hh.landlord}: “Rent for 12 Maple Street is ${formatMoney(hh.rent, g.state.currency)} per month, collected automatically from your account on the 1st.” Today is the ${dt.d}${["th", "st", "nd", "rd"][dt.d % 10 > 3 || [11, 12, 13].includes(dt.d) ? 0 : dt.d % 10]}.`;
}

function Fresh({ s }: { s: { item: string; rot: number } }) {
  const st = staleness(s as never);
  if (ITEMS[s.item]?.shelfHours === undefined) return null;
  if (st >= 1) return <span className="tag bad">spoiled</span>;
  if (st > 0.7) return <span className="tag" style={{ color: C.occupationInk }}>use soon</span>;
  return <span className="tag good">fresh</span>;
}

export function ContainerSheet({ ui, furnId }: { ui: Ui; furnId: string }) {
  const g = ui.g;
  const c = g.state.containers[furnId];
  const f = g.map.furnitureById[furnId]!;
  const p = g.player;
  const bag = g.state.containers[p.bagId]!;
  if (!c) return <Sheet title={f.label} onClose={() => ui.open(null)}><div className="card">It's empty and unused.</div></Sheet>;
  const used = c.stacks.reduce((a, s) => a + (ITEMS[s.item]?.volume ?? 0) * s.qty, 0);
  const items = groupStacks(c);
  const bagFood = groupStacks(bag).filter((s) => ITEMS[s.item]?.category !== "misc" && ITEMS[s.item]?.category !== "household");
  return (
    <Sheet title={f.label} sub={`${used.toFixed(1)} of ${c.capacity} L used${c.rotRate < 1 ? " · keeps food fresh longer" : ""}`} onClose={() => ui.open(null)} accent={C.assets}>
      <div className="card">
        <h3>Inside</h3>
        {items.length === 0 ? <div className="muted">Empty.</div> : null}
        {items.map((s) => {
          const d = ITEMS[s.item]!;
          return (
            <div className="row" key={s.item + s.spoiled}>
              <div className="emoji">{d.icon}</div>
              <div className="grow">
                <div className="t1">{s.qty} × {cap(itemName(s.item, s.qty))}</div>
                <div className="t2">{d.kcal ? `${d.kcal} kcal each · ` : ""}<Fresh s={s} /></div>
              </div>
              {s.spoiled ? <button className="btn small" onClick={() => ui.act({ type: "discard", actor: p.id, container: c.id, item: s.item })}>Throw out</button> : (
                <>
                  {d.edible ? <button className="btn small primary" onClick={() => { const r = ui.act({ type: "eat", actor: p.id, container: c.id, item: s.item }); if (r.ok) ui.open(null); }}>{d.category === "drink" ? "Drink" : "Eat"}</button> : null}
                  <button className="btn small" onClick={() => ui.act({ type: "take", actor: p.id, container: c.id, item: s.item, qty: 1 })}>Take</button>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="card">
        <h3>In your bag</h3>
        {bagFood.length === 0 ? <div className="muted">Nothing to put away.</div> : null}
        {bagFood.map((s) => (
          <div className="row" key={s.item + s.spoiled}>
            <div className="emoji">{ITEMS[s.item]!.icon}</div>
            <div className="grow"><div className="t1">{s.qty} × {cap(itemName(s.item, s.qty))}</div></div>
            <button className="btn small" onClick={() => ui.act({ type: "store", actor: p.id, container: c.id, item: s.item, qty: s.qty })}>Put in</button>
          </div>
        ))}
        {bagFood.length > 1 && f.buildingId === p.homeId ? <button className="btn" style={{ marginTop: 8, width: "100%" }} onClick={() => ui.act({ type: "putaway", actor: p.id })}>Put all groceries away</button> : null}
      </div>
    </Sheet>
  );
}

export function groupStacks(c: Container): Array<{ item: string; qty: number; rot: number; spoiled: boolean }> {
  const m = new Map<string, { item: string; qty: number; rot: number; spoiled: boolean }>();
  for (const s of c.stacks) {
    const sp = isSpoiled(s);
    const k = s.item + sp;
    const e = m.get(k);
    if (e) {
      e.qty += s.qty;
      e.rot = Math.max(e.rot, s.rot);
    } else m.set(k, { item: s.item, qty: s.qty, rot: s.rot, spoiled: sp });
  }
  return [...m.values()].sort((a, b) => (ITEMS[a.item]!.category > ITEMS[b.item]!.category ? 1 : -1));
}

export function CookSheet({ ui, furnId }: { ui: Ui; furnId: string }) {
  const g = ui.g;
  const f = g.map.furnitureById[furnId]!;
  const p = g.player;
  const recipes = Object.values(RECIPES).filter((r) => r.station === f.kind || (r.station === "counter" && f.kind === "stove"));
  const srcs = kitchenSources(g, p, f.buildingId);
  void srcs;
  return (
    <Sheet title={f.kind === "coffee_maker" ? "Coffee maker" : f.label} sub="Ingredients come from your bag and this kitchen's fridge and cupboard" onClose={() => ui.open(null)} accent={C.occupation}>
      {recipes.map((r) => {
        const missing = missingFor(g, p, r.id, f.buildingId);
        const out = ITEMS[r.output.item]!;
        return (
          <div className="card" key={r.id}>
            <div className="row" style={{ borderTop: "none", paddingTop: 0 }}>
              <div className="emoji">{out.icon}</div>
              <div className="grow">
                <div className="t1">{r.name}</div>
                <div className="t2">{r.minutes} min · {out.kcal ?? 0} kcal · {r.inputs.map((i) => `${i.qty} ${itemName(i.item, i.qty)}`).join(", ")}</div>
                {missing.length ? <div className="t2" style={{ color: C.negativeInk }}>Missing {missing.join(", ")}</div> : null}
              </div>
              <button className="btn small primary" disabled={missing.length > 0} onClick={() => { const rc = ui.act({ type: "cook", actor: p.id, furn: f.id, recipe: r.id }); if (rc.ok) ui.open(null); }}>Make</button>
            </div>
          </div>
        );
      })}
    </Sheet>
  );
}

export function SleepSheet({ ui, furnId }: { ui: Ui; furnId: string }) {
  const g = ui.g;
  const p = g.player;
  const dt = dateTimeOf(g.state.tick);
  const nextMorning = (h: number) => tickAt(dt.hourF < h - 0.25 ? dt.day : dt.day + 1, h);
  const sleep = (until: number | undefined, label: string) => {
    const r = ui.act({ type: "use", actor: p.id, furn: furnId, verb: "sleep", until });
    if (r.ok) {
      ui.open(null);
      if (until) g.startSkip(until, label);
    }
  };
  const work = p.positionIds.map((id) => g.state.positions[id]!).map((pos) => {
    for (let k = 0; k < 7; k++) {
      const dow = (dt.dow + k) % 7;
      if (!pos.shift.days.includes(dow)) continue;
      const t = tickAt(dt.day + k, pos.shift.start - 1.25);
      if (t > g.state.tick + TICKS_PER_HOUR) return { t, pos };
    }
    return null;
  }).filter(Boolean).sort((a, b) => a!.t - b!.t)[0];
  const energy = Math.round(meters(p).energy);
  return (
    <Sheet title="Bed" sub={`Energy ${energy}% · it's ${fmtTime(g.state.tick)}`} onClose={() => ui.open(null)} accent={C.life}>
      <div className="card">
        <div className="row" style={{ borderTop: "none" }}><div className="grow"><div className="t1">Sleep until 7:00 AM</div><div className="t2">Time skips while you sleep</div></div><button className="btn small primary" onClick={() => sleep(nextMorning(7), "Sleeping until 7:00 AM")}>Sleep</button></div>
        {work ? <div className="row"><div className="grow"><div className="t1">Until {fmtTime(work.t)}</div><div className="t2">75 min before your {work.pos.title.toLowerCase()} shift</div></div><button className="btn small" onClick={() => sleep(work.t, `Sleeping until ${fmtTime(work.t)}`)}>Sleep</button></div> : null}
        <div className="row"><div className="grow"><div className="t1">Nap for an hour</div></div><button className="btn small" onClick={() => sleep(g.state.tick + TICKS_PER_HOUR, "Napping")}>Nap</button></div>
        <div className="row"><div className="grow"><div className="t1">Sleep until rested</div><div className="t2">Wake when energy is full</div></div><button className="btn small" onClick={() => { sleep(undefined, ""); g.startSkip(g.state.tick + 12 * TICKS_PER_HOUR, "Sleeping until rested"); }}>Sleep</button></div>
      </div>
      {energy > 92 ? <div className="muted" style={{ fontSize: 13 }}>You're wide awake; a timed sleep will still let you lie down and rest.</div> : null}
    </Sheet>
  );
}

export function ShelfSheet({ ui, furnId }: { ui: Ui; furnId: string }) {
  const g = ui.g;
  const f = g.map.furnitureById[furnId]!;
  const biz = g.state.businesses["biz.market"]!;
  const skus = Object.entries(biz.shelves).filter(([, sid]) => sid === furnId).map(([sku]) => sku);
  const cur = g.state.currency;
  const items = Object.entries(ui.basket).filter(([, q]) => q > 0);
  const total = basketTotal(g, biz.id, items.map(([sku, qty]) => ({ sku, qty })));
  return (
    <Sheet title={f.label} sub={`${biz.name} · prices in ${cur}`} onClose={() => ui.open(null)} accent={C.assets}>
      {skus.map((sku) => {
        const d = SKUS[sku]!;
        const item = ITEMS[d.item]!;
        const stock = shelfStock(g, biz.id, sku);
        const inBasket = ui.basket[sku] ?? 0;
        return (
          <div className="row" key={sku}>
            <div className="emoji">{item.icon}</div>
            <div className="grow">
              <div className="t1">{d.label}</div>
              <div className="t2">{formatMoney(biz.prices[sku]!, cur)} · {d.units > 1 ? `${d.units} ${itemName(d.item, d.units)} · ` : ""}{stock === 0 ? <span className="tag bad">sold out</span> : `${stock} on the shelf`}</div>
            </div>
            <Stepper value={inBasket} max={Math.min(stock, 9)} onChange={(v) => ui.setBasket({ ...ui.basket, [sku]: v })} />
          </div>
        );
      })}
      <div className="card" style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 10 }}>
        <div className="grow" style={{ flex: 1 }}>
          <div className="t1" style={{ fontWeight: 700 }}>Basket: {items.reduce((a, [, q]) => a + q, 0)} items · {formatMoney(total, cur)}</div>
          <div className="t2 muted" style={{ fontSize: 12.5 }}>Items stay on the shelf until you pay at the checkout.</div>
        </div>
      </div>
    </Sheet>
  );
}

export function CheckoutSheet({ ui }: { ui: Ui }) {
  const g = ui.g;
  const p = g.player;
  const biz = g.state.businesses["biz.market"]!;
  const cur = g.state.currency;
  const lines = Object.entries(ui.basket).filter(([, q]) => q > 0).map(([sku, qty]) => ({ sku, qty }));
  const total = basketTotal(g, biz.id, lines);
  const cashier = cashierOnDuty(g, biz);
  const bal = g.ledger.balance(p.accountId);
  const open = shopIsOpen(g, biz);
  const reg = g.map.furniture.find((f) => f.kind === "register")!;
  const near = distToFurn(p, reg) <= 1.8;
  return (
    <Sheet title="Checkout" sub={cashier ? `${cashier.first} ${cashier.last} is at the till` : open ? "Nobody is at the till right now" : `Closed — opens at ${biz.open}:00`} onClose={() => ui.open(null)} accent={C.assets}>
      <div className="card">
        <h3>Your basket</h3>
        {lines.length === 0 ? <div className="muted">Your basket is empty. Browse the shelves and add what you need.</div> : null}
        {lines.map((l) => {
          const d = SKUS[l.sku]!;
          return (
            <div className="row" key={l.sku}>
              <div className="emoji">{ITEMS[d.item]!.icon}</div>
              <div className="grow"><div className="t1">{l.qty} × {d.label}</div><div className="t2">{formatMoney(biz.prices[l.sku]! * l.qty, cur)}</div></div>
              <button className="btn small ghost" onClick={() => ui.setBasket({ ...ui.basket, [l.sku]: 0 })}>Remove</button>
            </div>
          );
        })}
      </div>
      <div className="card">
        <div className="row" style={{ borderTop: "none" }}><div className="grow t1">Total</div><b style={{ fontSize: 18 }}>{formatMoney(total, cur)}</b></div>
        <div className="row"><div className="grow t2">Your checking account</div><span className={bal < total ? "tag bad" : "tag good"}>{formatMoney(bal, cur)}</span></div>
      </div>
      <button className="btn primary" style={{ width: "100%", minHeight: 50, fontSize: 16 }} disabled={!lines.length || !near} onClick={() => {
        const r = ui.act({ type: "buy", id: `buy-${g.state.tick}-${lines.map((l) => l.sku + l.qty).join(".")}`, actor: p.id, shop: biz.id, lines });
        if (r.ok) {
          ui.setBasket({});
          ui.open(null);
        }
      }}>{near ? `Pay ${formatMoney(total, cur)} by card` : "Walk up to the checkout to pay"}</button>
    </Sheet>
  );
}

export function WorkSheet({ ui, furnId }: { ui: Ui; furnId: string }) {
  const g = ui.g;
  const p = g.player;
  const pos = p.positionIds.map((id) => g.state.positions[id]!).find((x) => x.stationId === furnId);
  if (!pos) return null;
  const win = shiftWindow(g, pos, g.state.tick);
  const working = p.activity?.kind === "work" && p.activity.position === pos.id;
  const biz = g.state.businesses[pos.businessId]!;
  const rec = biz.openShifts[p.id];
  return (
    <Sheet title={pos.title} sub={`${biz.name} · ${shiftText(pos.shift.start, pos.shift.end)} ${daysText(pos.shift.days)} · ${formatMoney(pos.wage, g.state.currency)}/h`} onClose={() => ui.open(null)} accent={C.occupation}>
      <div className="card">
        {working && rec ? (
          <>
            <div className="t1">On shift since {fmtTime(rec.startTick)}</div>
            <div className="t2 muted">{Math.floor(rec.minutes / 60)} h {rec.minutes % 60} min worked{pos.station === "bench_work" ? ` · ${Math.floor(p.activity!.progress ?? 0)} parcels sorted` : ""} · ends {fmtTime(p.activity!.end!)}</div>
            <button className="btn" style={{ marginTop: 10, width: "100%" }} onClick={() => { ui.act({ type: "stop", actor: p.id }); ui.open(null); }}>Clock out now</button>
          </>
        ) : win ? (
          <>
            <div className="t1">Your shift {g.state.tick < win.start ? `starts at ${fmtTime(win.start)}` : `started at ${fmtTime(win.start)}`}</div>
            <div className="t2 muted">Work continues by itself until the end of the shift; use the speed controls to pass time. Pay is per minute worked.</div>
            <button className="btn primary" style={{ marginTop: 10, width: "100%" }} onClick={() => { const r = ui.act({ type: "work", actor: p.id, position: pos.id }); if (r.ok) ui.open(null); }}>Clock in and start</button>
          </>
        ) : (
          <div className="muted">You're not scheduled right now. Next shift: {daysText(pos.shift.days)} at {shiftText(pos.shift.start, pos.shift.end).split("–")[0]}.</div>
        )}
      </div>
    </Sheet>
  );
}

export function MenuSheet({ ui, furnId }: { ui: Ui; furnId: string }) {
  const g = ui.g;
  const f = g.map.furnitureById[furnId]!;
  const p = g.player;
  if (f.kind === "wardrobe") {
    const shirts = ["#85536D", "#D77C64", "#BD8652", "#648E61", "#568C86", "#729DBF", "#A38AC3", "#D5A34F"];
    return (
      <Sheet title="Wardrobe" sub={`Outside: ${formatTemp(g.weather().tempC, g.state.country === "US")}, ${g.weather().label.toLowerCase()}`} onClose={() => ui.open(null)} accent={C.life}>
        <div className="card">
          <h3>What to wear</h3>
          {p.wardrobe.map((k) => {
            const o = OUTFITS[k]!;
            const on = p.outfit.name === o.name;
            return (
              <div className="row" key={k}>
                <div className="emoji">{o.warmth >= 35 ? "🧥" : o.rainproof ? "🌂" : o.warmth >= 15 ? "🧶" : "👕"}</div>
                <div className="grow">
                  <div className="t1">{o.name}</div>
                  <div className="t2">Comfortable down to about {formatTemp(comfortLow(o.warmth) - 3, g.state.country === "US")}{o.rainproof ? " · keeps the rain off" : ""}</div>
                </div>
                {on ? <span className="tag good">wearing</span> : <button className="btn small primary" onClick={() => ui.act({ type: "dress", actor: p.id, furn: f.id, outfit: k })}>Wear</button>}
              </div>
            );
          })}
        </div>
        <div className="card">
          <h3>Shirt colour</h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {shirts.map((c) => <button key={c} aria-label={`Shirt ${c}`} onClick={() => { p.look.shirt = c; ui.toast("You changed your shirt."); }} style={{ width: 52, height: 52, borderRadius: 14, background: c, border: p.look.shirt === c ? `3px solid ${C.ink}` : `1px solid ${C.border}` }} />)}
          </div>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title={f.label} onClose={() => ui.open(null)}>
      {verbsFor(f).map((v) => {
        const [label, icon] = VERB_LABEL[v]!;
        return (
          <button key={v} className="act" style={{ width: "100%", marginBottom: 8 }} onClick={() => { const r = ui.act({ type: "use", actor: p.id, furn: f.id, verb: v }); if (r.ok) ui.open(null); }}>
            <span className="ic" style={{ background: C.bg }}>{icon}</span>
            {label}
          </button>
        );
      })}
    </Sheet>
  );
}

export function SkipSheet({ ui }: { ui: Ui }) {
  const g = ui.g;
  const dt = dateTimeOf(g.state.tick);
  const p = g.player;
  const go = (until: number, label: string, coarse = false) => {
    const err = g.startSkip(until, label, coarse);
    if (err) ui.toast(err, "bad");
    else ui.open(null);
  };
  const bday = g.nextBirthdayTick();
  const days = Math.round((bday - g.state.tick) / (24 * TICKS_PER_HOUR));
  const shift = p.positionIds.map((id) => g.state.positions[id]!).map((pos) => {
    for (let k = 0; k < 8; k++) {
      const dow = (dt.dow + k) % 7;
      if (!pos.shift.days.includes(dow)) continue;
      const t = tickAt(dt.day + k, pos.shift.start - 0.5);
      if (t > g.state.tick + 5 * TICKS_PER_MINUTE) return { t, pos };
    }
    return null;
  }).filter(Boolean).sort((a, b) => a!.t - b!.t)[0];
  return (
    <Sheet title="Pass time" sub="Time runs on one clock. You can be interrupted by decisions, and you can stop at any time." onClose={() => ui.open(null)} accent={C.world}>
      <div className="card">
        <div className="row" style={{ borderTop: "none" }}><div className="grow"><div className="t1">Wait one hour</div><div className="t2">Your character carries on with their routine</div></div><button className="btn small" onClick={() => go(g.state.tick + TICKS_PER_HOUR, "Waiting an hour")}>Wait</button></div>
        {shift ? <div className="row"><div className="grow"><div className="t1">Until 30 min before work</div><div className="t2">{fmtTime(shift.t)} — {shift.pos.title}</div></div><button className="btn small" onClick={() => go(shift.t, "Waiting until work")}>Go</button></div> : null}
        <div className="row"><div className="grow"><div className="t1">Until tomorrow morning</div><div className="t2">7:00 AM — you'll follow your routine, including sleep</div></div><button className="btn small" onClick={() => go(tickAt(dt.day + 1, 7), "Until tomorrow morning")}>Go</button></div>
        <div className="row"><div className="grow"><div className="t1">One week</div><div className="t2">Work, meals and shopping happen on their own</div></div><button className="btn small" onClick={() => go(tickAt(dt.day + 7, 7), "Living a week", true)}>Go</button></div>
      </div>
      <div className="card" style={{ background: "#F7EEF2", borderColor: "#E8D3DE" }}>
        <div className="row" style={{ borderTop: "none" }}>
          <div className="emoji">🎂</div>
          <div className="grow"><div className="t1">Age up</div><div className="t2">To your next birthday — {days} days. Whole days are simulated at day-level detail (routines, wages, meals, shopping, rent).</div></div>
          <button className="btn small accent" onClick={() => go(bday, "Ageing up to your birthday", true)}>Age up</button>
        </div>
      </div>
    </Sheet>
  );
}

export { countItem };
