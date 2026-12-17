// Contextual screens that open from the physical world: a fridge, a stove,
// a bed, a shop shelf, the checkout, a work station.

import { TICKS_PER_HOUR, TICKS_PER_MINUTE, dateTimeOf, tickAt } from "../core/time";
import { COUNTRIES, formatMoney, localPrice } from "../economy/money";
import { ITEMS, QUALITIES, RECIPES, SKUS, itemName } from "../items/defs";
import { instanceValueUs, conditionWord, containerWeight, countItem, damageLevel, insideId, instanceWeight, isSpoiled, locate, staleness, usedVolume, type Container, type ItemInstance } from "../items/inventory";
import { handsId, rootOf, wornId } from "../sim/possessions";
import type { Furniture } from "../world/map";
import type { Game } from "../sim/game";
import type { Intent, Receipt } from "../sim/types";
import { basketTotal, distToFurn, fmtTime, kitchenSources, mayUseIn, missingFor, shelfStock, shiftText, daysText, verbsFor, cap } from "../sim/actions";
import { FIXTURES, HOME_BOOKS, craftFailChance, craftMinutes, craftMissing, fixtureMissing, repairChance, repairSpec } from "../sim/craft";
import { buildingAt } from "../world/map";
import { cashierOnDuty, shiftWindow, shopIsOpen } from "../sim/economy";
import { PROFS, SKILL_LABELS, effectiveLevel, hasProf, meters, skillLevel, theoryLevel } from "../sim/people";
import { OUTFITS, comfortLow } from "../sim/body";
import { formatTemp } from "../world/weather";
import { Sheet, Stepper } from "./parts";
import { C } from "./theme";

export type SheetState =
  | { kind: "container"; furn?: string; cid?: string }
  | { kind: "cook"; furn: string }
  | { kind: "sleep"; furn: string }
  | { kind: "shelf"; furn: string }
  | { kind: "checkout" }
  | { kind: "work"; furn: string }
  | { kind: "menu"; furn: string }
  | { kind: "info"; title: string; body: string }
  | { kind: "skip" }
  | { kind: "domain"; tab: Domain }
  | { kind: "bag" }
  | { kind: "make"; furn: string }
  | { kind: "fixture"; furn: string }
  | { kind: "item"; item: string };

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
  if (g.state.fixtures[f.id]?.broken && mayUseIn(g, p, f.buildingId)) return { label: `${cap(FIXTURES[f.kind]!.name)} (not working)`, icon: "🔧", sheet: { kind: "fixture", furn: f.id } };
  if ((own("table") || own("workbench")) && mayUseIn(g, p, f.buildingId)) return { label: g.state.jobs[f.id] ? "Carry on with your work" : f.label, icon: own("workbench") ? "🛠️" : furnitureIcon(f), sheet: { kind: "make", furn: f.id } };
  if (own("bookshelf") && f.buildingId === p.homeId) return { label: "Bookshelf", icon: "📚", sheet: { kind: "menu", furn: f.id } };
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

/** One individual possession: what it is, its state, and what can be done with it from here. */
export function PossessionRow({ ui, it, here, target }: { ui: Ui; it: ItemInstance; here: Container; /** Where "Put in" would send it, if anywhere. */ target?: Container }) {
  const g = ui.g;
  const p = g.player;
  const s = g.state;
  const d = ITEMS[it.def]!;
  const lvl = damageLevel(it);
  const carried = rootOf(s, here.id)?.person === p.id;
  const worn = here.id === wornId(p.id);
  const inside = s.containers[insideId(it.id)];
  const kg = instanceWeight(it, s.containers);
  const qual = Object.entries(d.qualities ?? {}).map(([q]) => (QUALITIES[q] ?? q).replace(/^an? /, "")).filter((w) => !d.name.includes(w)).join(", ");
  return (
    <div className="row">
      <div className="emoji">{d.icon}</div>
      <div className="grow" role="button" tabIndex={0} aria-label={`${cap(d.name)}: details`} style={{ cursor: "pointer" }} onClick={() => ui.open({ kind: "item", item: it.id })} onKeyDown={(e) => { if (e.key === "Enter") ui.open({ kind: "item", item: it.id }); }}>
        <div className="t1">{cap(d.name)} <span className="muted" style={{ fontWeight: 400 }}>›</span>{worn ? <span className="tag good" style={{ marginLeft: 6 }}>wearing</span> : null}</div>
        <div className="t2">
          <span className={lvl >= 4 ? "tag bad" : "tag"} style={lvl === 3 ? { color: C.occupationInk } : undefined}>{conditionWord(it)}</span> · {kg.toFixed(kg < 1 ? 2 : 1)} kg
          {d.storage ? ` · holds ${d.storage.litres} L` : ""}{qual && !d.storage ? ` · ${qual}` : ""}
          {inside && (inside.stacks.length || inside.items.length) ? ` · ${inside.stacks.reduce((a, x) => a + x.qty, 0) + inside.items.length} inside` : ""}
        </div>
      </div>
      {inside && !worn ? <button className="btn small" onClick={() => ui.open({ kind: "container", cid: inside.id, furn: rootOf(s, here.id)?.furn })}>Open</button> : null}
      {d.storage?.wearable && !worn ? <button className="btn small" onClick={() => ui.act({ type: "wear_bag", actor: p.id, item: it.id })}>Wear</button> : null}
      {target && target !== here && !worn ? <button className="btn small" onClick={() => ui.act({ type: "move_item", actor: p.id, item: it.id, to: target.id })}>Put in</button> : null}
      {!carried ? <button className="btn small primary" onClick={() => ui.act({ type: "move_item", actor: p.id, item: it.id, to: d.bulky ? "hands" : "bag" })}>{d.bulky ? "Pick up" : "Take"}</button> : null}
      {lvl >= 5 && !worn ? <button className="btn small" onClick={() => ui.act({ type: "discard_item", actor: p.id, item: it.id })}>Throw out</button> : null}
    </div>
  );
}

/** A line under a container's title: how full it is and what it does to food. */
function containerSub(g: Game, c: Container): string {
  const kg = containerWeight(c, g.state.containers);
  const parts = [`${usedVolume(c).toFixed(1)} of ${c.capacity} L`];
  if (c.maxWeight !== undefined) parts.push(`${kg.toFixed(1)} of ${c.maxWeight.toFixed(0)} kg`);
  if (c.kind === "freezer") parts.push("frozen: keeps for weeks");
  else if (c.rotRate < 1) parts.push("keeps food fresh longer");
  return parts.join(" · ");
}

export function ContainerSheet({ ui, furnId, cid }: { ui: Ui; furnId?: string; cid?: string }) {
  const g = ui.g;
  const s = g.state;
  const f = furnId ? g.map.furnitureById[furnId] : undefined;
  const c = s.containers[cid ?? furnId ?? ""];
  const p = g.player;
  const bag = s.containers[p.bagId]!;
  const hands = s.containers[handsId(p.id)]!;
  if (!c) return <Sheet title={f?.label ?? "Container"} onClose={() => ui.open(null)}><div className="card">It's empty and unused.</div></Sheet>;
  // Compartments of the same piece of furniture (a fridge and its freezer).
  const siblings = f ? Object.values(s.containers).filter((x) => (x.at ?? x.id) === f.id && !x.inItem) : [];
  const parent = c.inItem ? locate(s.containers, c.inItem)?.c : undefined;
  const items = groupStacks(c);
  const mine = rootOf(s, c.id)?.person === p.id;
  const carriedStacks = c === bag ? [] : groupStacks(bag);
  const carriedItems = [...bag.items.map((it) => ({ it, here: bag })), ...hands.items.map((it) => ({ it, here: hands }))].filter((x) => x.it.id !== c.inItem && x.here !== c);
  const atHome = !!f && f.buildingId === p.homeId;
  return (
    <Sheet title={c.label} sub={containerSub(g, c)} onClose={() => ui.open(null)} accent={C.assets}>
      {siblings.length > 1 ? (
        <div className="seg" style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          {siblings.map((x) => <button key={x.id} className={`btn small${x === c ? " primary" : ""}`} style={{ flex: 1 }} onClick={() => ui.open({ kind: "container", furn: f!.id, cid: x.id })}>{x.kind === "freezer" ? "Freezer" : x.kind === "fridge" ? "Fridge" : x.label}</button>)}
        </div>
      ) : null}
      {parent ? <button className="btn small" style={{ marginBottom: 10 }} onClick={() => ui.open(parent.kind === "bag" || parent.kind === "hands" ? { kind: "bag" } : { kind: "container", furn: rootOf(s, parent.id)?.furn, cid: parent.id })}>‹ Back to {parent.kind === "bag" ? "your bag" : parent.kind === "hands" ? "what you carry" : parent.label.toLowerCase()}</button> : null}
      <div className="card">
        <h3>Inside</h3>
        {items.length === 0 && c.items.length === 0 ? <div className="muted">Empty.</div> : null}
        {items.map((st) => {
          const d = ITEMS[st.item]!;
          return (
            <div className="row" key={st.item + st.spoiled}>
              <div className="emoji">{d.icon}</div>
              <div className="grow">
                <div className="t1">{st.qty} × {cap(itemName(st.item, st.qty))}</div>
                <div className="t2">{d.kcal ? `${d.kcal} kcal each · ` : ""}<Fresh s={st} /></div>
              </div>
              {st.spoiled ? <button className="btn small" onClick={() => ui.act({ type: "discard", actor: p.id, container: c.id, item: st.item })}>Throw out</button> : (
                <>
                  {d.edible ? <button className="btn small primary" onClick={() => { const r = ui.act({ type: "eat", actor: p.id, container: c.id, item: st.item }); if (r.ok) ui.open(null); }}>{d.category === "drink" ? "Drink" : "Eat"}</button> : null}
                  {d.med ? <button className="btn small primary" onClick={() => ui.act({ type: "use_item", actor: p.id, container: c.id, item: st.item })}>{d.med.care ? "Apply" : "Take one"}</button> : null}
                  {!mine || c !== bag ? <button className="btn small" onClick={() => ui.act({ type: "take", actor: p.id, container: c.id, item: st.item, qty: 1 })}>{mine ? "To bag" : "Take"}</button> : null}
                </>
              )}
            </div>
          );
        })}
        {c.items.map((it) => <PossessionRow key={it.id} ui={ui} it={it} here={c} />)}
      </div>
      <div className="card">
        <h3>You're carrying</h3>
        {carriedStacks.length === 0 && carriedItems.length === 0 ? <div className="muted">Nothing to put in.</div> : null}
        {carriedStacks.map((st) => (
          <div className="row" key={st.item + st.spoiled}>
            <div className="emoji">{ITEMS[st.item]!.icon}</div>
            <div className="grow"><div className="t1">{st.qty} × {cap(itemName(st.item, st.qty))}</div></div>
            <button className="btn small" onClick={() => ui.act({ type: "store", actor: p.id, container: c.id, item: st.item, qty: st.qty })}>Put in</button>
          </div>
        ))}
        {carriedItems.map(({ it, here }) => <PossessionRow key={it.id} ui={ui} it={it} here={here} target={c} />)}
        {carriedStacks.length + carriedItems.length > 1 && atHome ? <button className="btn" style={{ marginTop: 8, width: "100%" }} onClick={() => ui.act({ type: "putaway", actor: p.id })}>Put everything away where it belongs</button> : null}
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
  const drawers = srcs.find((c) => c.kind === "drawer");
  return (
    <Sheet title={f.kind === "coffee_maker" ? "Coffee maker" : f.label} sub="Ingredients and tools come from what you carry and this kitchen's storage" onClose={() => ui.open(null)} accent={C.occupation}>
      {drawers ? <button className="act" style={{ width: "100%", marginBottom: 10 }} onClick={() => ui.open({ kind: "container", furn: drawers.at ?? drawers.id, cid: drawers.id })}><span className="ic" style={{ background: C.bg }}>🗄️</span>Open the {drawers.label.toLowerCase()}</button> : null}
      {recipes.map((r) => {
        const missing = missingFor(g, p, r.id, f.buildingId);
        const out = ITEMS[r.output.item]!;
        return (
          <div className="card" key={r.id}>
            <div className="row" style={{ borderTop: "none", paddingTop: 0 }}>
              <div className="emoji">{out.icon}</div>
              <div className="grow">
                <div className="t1">{r.name}</div>
                <div className="t2">{r.minutes} min · {out.kcal ?? 0} kcal · {r.inputs.map((i) => `${i.qty} ${itemName(i.item, i.qty)}`).join(", ")}{r.tools?.length ? ` · needs ${r.tools.map((t) => QUALITIES[t.quality] ?? t.quality).join(", ")}` : ""}</div>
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
  const cabinet = g.state.containers[f.id];
  return (
    <Sheet title={f.label} onClose={() => ui.open(null)}>
      {cabinet ? <button className="act" style={{ width: "100%", marginBottom: 8 }} onClick={() => ui.open({ kind: "container", furn: f.id, cid: cabinet.id })}><span className="ic" style={{ background: C.bg }}>🩹</span>Open the {cabinet.label.toLowerCase()}</button> : null}
      {f.kind === "bookshelf" && f.buildingId === p.homeId ? (
        <div className="card">
          <h3>Study</h3>
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 4 }}>Books teach the theory, up to two levels beyond what your hands know. Practice then comes quicker.</div>
          {HOME_BOOKS.map((b) => {
            const th = theoryLevel(p, b.skill);
            const lim = Math.min(b.cap, skillLevel(p.skills[b.skill] ?? 0) + 2);
            const done = th >= lim;
            return (
              <div className="row" key={b.skill}>
                <div className="emoji">📖</div>
                <div className="grow">
                  <div className="t1">{cap(b.title.replace(/^an? /, ""))}</div>
                  <div className="t2">{SKILL_LABELS[b.skill]} · theory Lv {th} of {b.cap}{done ? (th >= b.cap ? " · nothing more to learn here" : " · practise before reading further") : ""}</div>
                </div>
                <button className="btn small primary" disabled={done} onClick={() => { const r = ui.act({ type: "study", actor: p.id, furn: f.id, skill: b.skill, until: g.state.tick + TICKS_PER_HOUR }); if (r.ok) ui.open(null); }}>Study 1 h</button>
              </div>
            );
          })}
        </div>
      ) : null}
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

/** How sure an outcome is, in words a person would use, with the number for those who want it. */
function odds(chance: number): string {
  const pct = Math.round(chance * 20) * 5;
  const w = chance >= 0.9 ? "You know how to do this" : chance >= 0.7 ? "Should go fine" : chance >= 0.45 ? "Could go either way" : "Probably beyond you for now";
  return `${w} (${pct}%)`;
}

const needText = (tools: Array<{ quality: string }>, mats: Array<{ item: string; qty: number }>): string =>
  [...tools.map((t) => QUALITIES[t.quality] ?? t.quality), ...mats.map((m) => `${m.qty} ${itemName(m.item, m.qty)}`)].join(", ");

/** A table or workbench: carry on with unfinished work, or start making something. */
export function MakeSheet({ ui, furnId }: { ui: Ui; furnId: string }) {
  const g = ui.g;
  const p = g.player;
  const f = g.map.furnitureById[furnId]!;
  const job = g.state.jobs[f.id];
  const srcs = kitchenSources(g, p, f.buildingId);
  const recipes = Object.values(RECIPES).filter((r) => r.station === "workbench");
  const top = g.state.containers[f.id];
  return (
    <Sheet title={f.label} sub={f.kind === "workbench" ? "A proper bench: work goes at full speed" : "Good enough to work at, though slower than a real workbench"} onClose={() => ui.open(null)} accent={C.occupation}>
      {job ? (
        <div className="card">
          <h3>Unfinished: {RECIPES[job.recipe]!.name}</h3>
          <div className="t2">{Math.round((100 * job.done) / job.work)}% done · about {Math.ceil((job.work - job.done) / TICKS_PER_MINUTE)} min of work left</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button className="btn primary" style={{ flex: 1 }} disabled={job.by !== p.id} onClick={() => { const r = ui.act({ type: "craft", actor: p.id, furn: f.id, recipe: job.recipe }); if (r.ok) ui.open(null); }}>Carry on</button>
            <button className="btn" onClick={() => ui.act({ type: "abandon_job", actor: p.id, furn: f.id })}>Clear it away</button>
          </div>
        </div>
      ) : null}
      {top && (top.items.length || top.stacks.length) ? <button className="act" style={{ width: "100%", marginBottom: 10 }} onClick={() => ui.open({ kind: "container", furn: f.id, cid: top.id })}><span className="ic" style={{ background: C.bg }}>📦</span>What's on the table</button> : null}
      {!job ? recipes.map((r) => {
        const missing = craftMissing(g, p, r, srcs);
        const out = ITEMS[r.output.item]!;
        const skill = (r.skill ?? "cooking") as keyof typeof SKILL_LABELS;
        const unlearned = (r.profs ?? []).filter((id) => !hasProf(p, id)).map((id) => PROFS[id]!.name.toLowerCase());
        return (
          <div className="card" key={r.id}>
            <div className="row" style={{ borderTop: "none", paddingTop: 0 }}>
              <div className="emoji">{out.icon}</div>
              <div className="grow">
                <div className="t1">{r.name}</div>
                <div className="t2">{craftMinutes(p, r, f)} min · {SKILL_LABELS[skill]} Lv {effectiveLevel(p, skill)} (wants {r.difficulty}) · {odds(1 - craftFailChance(p, r))}</div>
                <div className="t2">{r.inputs.map((i) => `${i.qty} ${itemName(i.item, i.qty)}${i.alts?.length ? ` or ${i.alts.map((a) => `${a.qty} ${itemName(a.item, a.qty)}`).join(" or ")}` : ""}`).join(", ")}{r.tools?.length ? ` · needs ${r.tools.map((t) => QUALITIES[t.quality] ?? t.quality).join(", ")}` : ""}</div>
                {unlearned.length ? <div className="t2">Slower until you've learned {unlearned.join(" and ")}</div> : null}
                {missing.length ? <div className="t2" style={{ color: C.negativeInk }}>Missing {missing.join(", ")}</div> : null}
              </div>
              <button className="btn small primary" disabled={missing.length > 0} onClick={() => { const rc = ui.act({ type: "craft", actor: p.id, furn: f.id, recipe: r.id }); if (rc.ok) ui.open(null); }}>Make</button>
            </div>
          </div>
        );
      }) : null}
      {verbsFor(f).includes("sit") ? <button className="act" style={{ width: "100%", marginTop: 4 }} onClick={() => { const r = ui.act({ type: "use", actor: p.id, furn: f.id, verb: "sit" }); if (r.ok) ui.open(null); }}><span className="ic" style={{ background: C.bg }}>🪑</span>Sit down</button> : null}
    </Sheet>
  );
}

/** A broken appliance: what is wrong, and the ways to get it going again. */
export function FixtureSheet({ ui, furnId }: { ui: Ui; furnId: string }) {
  const g = ui.g;
  const p = g.player;
  const f = g.map.furnitureById[furnId]!;
  const fx = g.state.fixtures[f.id];
  const kind = FIXTURES[f.kind];
  if (!fx || !kind) return <InfoBody ui={ui} title={f.label} body="Nothing is wrong with it." />;
  const hh = g.state.households[p.householdId]!;
  const srcs = kitchenSources(g, p, f.buildingId);
  const missing = fixtureMissing(g, f, srcs);
  const chance = Math.max(0.1, Math.min(0.97, 0.55 + 0.13 * (effectiveLevel(p, kind.skill) - kind.difficulty) + (hasProf(p, kind.prof) ? 0.12 : 0)));
  const due = fx.due ? dateTimeOf(fx.due) : null;
  const store = g.state.containers[f.id];
  if (!fx.broken) return <InfoBody ui={ui} title={cap(kind.name)} body="It's working again." />;
  return (
    <Sheet title={`The ${kind.name} isn't working`} sub={cap(fx.fault ?? "something has failed")} onClose={() => ui.open(null)} accent={C.negative}>
      {f.kind === "fridge" ? <div className="card" style={{ color: C.negativeInk }}>Nothing in it is being kept cold. Food will go off as fast as it would on the counter.</div> : null}
      {store ? <button className="act" style={{ width: "100%", marginBottom: 10 }} onClick={() => ui.open({ kind: "container", furn: f.id })}><span className="ic" style={{ background: C.bg }}>{furnitureIcon(f)}</span>Open it anyway</button> : null}
      <div className="card">
        <h3>{hh.rent ? `Report it to ${hh.landlord}` : "Book a repair"}</h3>
        {due ? <div className="t2">Someone is coming {due.day === dateTimeOf(g.state.tick).day ? "today" : due.day === dateTimeOf(g.state.tick).day + 1 ? "tomorrow" : `on ${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][due.dow]}`} around {fmtTime(fx.due!)}{fx.by === "landlord" ? ", at no cost to you" : ""}.</div> : (
          <>
            <div className="t2">{hh.rent ? "As a tenant, appliance repairs are your landlord's to arrange and pay for. It usually takes a day or two." : "A repair firm will come out in a day or two and bill you for the visit."}</div>
            <button className="btn primary" style={{ width: "100%", marginTop: 10 }} onClick={() => ui.act({ type: "report_fixture", actor: p.id, furn: f.id })}>{hh.rent ? "Report it" : "Book the repair"}</button>
          </>
        )}
      </div>
      <div className="card">
        <h3>Fix it yourself</h3>
        <div className="t2">About {kind.minutes} min · {SKILL_LABELS[kind.skill]} Lv {effectiveLevel(p, kind.skill)} (wants {kind.difficulty}) · {odds(chance)}</div>
        <div className="t2">Needs {needText(kind.tools, [{ item: kind.part, qty: 1 }])}. If it goes wrong the part may be wasted.</div>
        {fx.work ? <div className="t2">You've already put in {Math.round(fx.work / TICKS_PER_MINUTE)} min.</div> : null}
        {missing.length ? <div className="t2" style={{ color: C.negativeInk }}>Missing {missing.join(", ")}</div> : null}
        <button className="btn" style={{ width: "100%", marginTop: 10 }} disabled={missing.length > 0} onClick={() => { const r = ui.act({ type: "fix_fixture", actor: p.id, furn: f.id }); if (r.ok) ui.open(null); }}>{fx.work ? "Carry on with it" : "Have a go"}</button>
      </div>
    </Sheet>
  );
}

function InfoBody({ ui, title, body }: { ui: Ui; title: string; body: string }) {
  return <Sheet title={title} onClose={() => ui.open(null)}><div className="card">{body}</div></Sheet>;
}

/** One possession in detail: where it came from, what state it is in, and what can be done about that. */
export function ItemSheet({ ui, itemId }: { ui: Ui; itemId: string }) {
  const g = ui.g;
  const p = g.player;
  const s = g.state;
  const found = locate(s.containers, itemId);
  if (!found) return <InfoBody ui={ui} title="Gone" body="That is no longer here." />;
  const it = found.it;
  const d = ITEMS[it.def]!;
  const root = rootOf(s, found.c.id);
  const back = () => ui.open(root?.person === p.id ? { kind: "bag" } : { kind: "container", furn: root?.furn, cid: found.c.id });
  const lvl = damageLevel(it);
  const owner = it.ownerId === p.id || it.ownerId === p.householdId ? "Yours" : s.people[it.ownerId] ? `${s.people[it.ownerId]!.first}'s` : s.businesses[it.ownerId]?.name ?? s.households[it.ownerId]?.name ?? "Someone else's";
  const year = dateTimeOf(it.since).y;
  const origin = it.origin.startsWith("made:") ? (it.origin === `made:${p.id}` ? `You made it in ${year}` : `Made by ${s.people[it.origin.slice(5)]?.first ?? "someone"} in ${year}`) : it.origin.startsWith("shop:") ? `Bought at ${s.businesses[it.origin.slice(5)]?.name ?? "a shop"} in ${year}` : `Owned since ${year}`;
  const here = buildingAt(g.map, p.pos.x, p.pos.y)?.id ?? null;
  const mine = it.ownerId === p.id || it.ownerId === p.householdId;
  const jobs = (["repair", "sharpen"] as const).map((job) => ({ job, spec: repairSpec(it, job) }));
  const takeApart = Object.values(RECIPES).some((r) => r.station === "workbench" && r.output.item === it.def);
  const qual = Object.entries(d.qualities ?? {}).map(([q, n]) => `${QUALITIES[q] ?? q}${n > 1 ? ` (good)` : ""}`).join(", ");
  return (
    <Sheet title={cap(d.name)} sub={`${owner} · ${origin}`} onClose={() => ui.open(null)} accent={C.assets}>
      <button className="btn small" style={{ marginBottom: 10 }} onClick={back}>‹ Back</button>
      <div className="card">
        <div className="row" style={{ borderTop: "none", paddingTop: 0 }}><div className="grow">Condition</div><span className={lvl >= 4 ? "tag bad" : "tag"}>{conditionWord(it)}</span></div>
        {it.quality !== 1 ? <div className="row"><div className="grow">Workmanship</div><span className="tag">{it.quality >= 1.2 ? "fine" : it.quality >= 0.95 ? "good" : it.quality >= 0.7 ? "rough" : "crude"}</span></div> : null}
        {d.material ? <div className="row"><div className="grow">Made of</div><span>{d.material.replace("_", " ")}</span></div> : null}
        {qual ? <div className="row"><div className="grow">Works as</div><span style={{ textAlign: "right" }}>{qual}</span></div> : null}
        <div className="row"><div className="grow">Weight</div><span>{instanceWeight(it, s.containers).toFixed(2)} kg</span></div>
        <div className="row"><div className="grow">Worth second-hand</div><b style={{ color: C.assetsInk }}>{formatMoney(Math.round(localPrice(instanceValueUs(it), COUNTRIES[s.country]!)), s.currency)}</b></div>
        {it.uses ? <div className="row"><div className="grow">Used</div><span>{it.uses} time{it.uses === 1 ? "" : "s"}</span></div> : null}
      </div>
      {mine ? jobs.map(({ job, spec }) => {
        if (typeof spec === "string") return job === "repair" && lvl >= 2 ? <div className="card muted" key={job}>{spec}</div> : null;
        const srcs = kitchenSources(g, p, here);
        const lackT = spec.tools.filter((t) => !srcs.some((c) => c.items.some((x) => x !== it && (ITEMS[x.def]!.qualities?.[t.quality] ?? 0) >= t.level && damageLevel(x) < 5))).map((t) => QUALITIES[t.quality] ?? t.quality);
        const lackM = spec.materials.filter((m) => srcs.reduce((a, c) => a + countItem(c, m.item), 0) < m.qty).map((m) => `${m.qty} ${itemName(m.item, m.qty)}`);
        const lack = [...lackT, ...lackM];
        return (
          <div className="card" key={job}>
            <h3>{job === "sharpen" ? "Sharpen it" : "Mend it"}</h3>
            <div className="t2">About {spec.minutes} min · {SKILL_LABELS[spec.skill]} Lv {effectiveLevel(p, spec.skill)} · {odds(repairChance(p, spec))}</div>
            {spec.tools.length || spec.materials.length ? <div className="t2">Needs {needText(spec.tools, spec.materials)}</div> : null}
            {lack.length ? <div className="t2" style={{ color: C.negativeInk }}>Missing {lack.join(", ")}</div> : null}
            <button className="btn primary" style={{ width: "100%", marginTop: 10 }} disabled={lack.length > 0} onClick={() => { const r = ui.act({ type: "repair_item", actor: p.id, item: it.id, job }); if (r.ok) ui.open(null); }}>{job === "sharpen" ? "Sharpen" : "Mend"}</button>
          </div>
        );
      }) : null}
      {mine && takeApart ? <button className="act" style={{ width: "100%", marginBottom: 8 }} onClick={() => { const r = ui.act({ type: "disassemble", actor: p.id, item: it.id }); if (r.ok) back(); }}><span className="ic" style={{ background: C.bg }}>🪚</span>Take it apart for the materials</button> : null}
      {mine && !found.c.id.startsWith("worn.") ? <button className="act" style={{ width: "100%" }} onClick={() => { const r = ui.act({ type: "discard_item", actor: p.id, item: it.id }); if (r.ok) back(); }}><span className="ic" style={{ background: C.bg }}>🗑️</span>Throw it out</button> : null}
    </Sheet>
  );
}
