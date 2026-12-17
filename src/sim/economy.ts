// Scheduled economic activity. Every money movement is a ledger transfer;
// every good that appears has an origin (wholesale delivery, recipe) and
// every good that leaves the area is removed from a real shelf.
//
// The wider economy beyond Maple Street is one boundary account per
// currency. It pays for services sold out of the area (parcel sorting),
// buys from the shop through walk-in customers who live elsewhere, sells
// wholesale goods, collects rent for absent landlords and pays pensions.
// Daily jobs use catch-up semantics: they run when their time has passed and
// they have not run today, so fine and coarse simulation produce the same
// schedule.

import { TICKS_PER_HOUR, TICKS_PER_MINUTE, dateTimeOf, tickAt, ageOn, MONTH_NAMES } from "../core/time";
import { formatMoney, COUNTRIES, localPrice } from "../economy/money";
import { SKUS, ITEMS } from "../items/defs";
import { countItem } from "../items/inventory";
import { sellOff, shelfPacks, stockShelf } from "./possessions";
import type { Game } from "./game";
import { addMoodlet, clamp, fullName, skillLevel } from "./people";
import type { Activity, Business, Decision, Person, Position } from "./types";
import { remember, shiftText } from "./actions";
import { healthDaily } from "./health";
import { fixturesDaily } from "./craft";
import { fadeSkills } from "./people";

export function shopIsOpen(g: Game, biz: Business, tick = g.state.tick): boolean {
  const dt = dateTimeOf(tick);
  return biz.days.includes(dt.dow) && dt.hourF >= biz.open && dt.hourF < biz.close;
}

export function cashierOnDuty(g: Game, biz: Business): Person | null {
  for (const p of Object.values(g.state.people)) {
    const a = p.activity;
    if (a?.kind !== "work" || !a.position) continue;
    const pos = g.state.positions[a.position];
    if (pos?.businessId === biz.id && pos.station === "register") return p;
  }
  return null;
}

/** The current working window for a position, if `tick` is inside it (with 30 min early arrival). */
export function shiftWindow(g: Game, pos: Position, tick: number): { start: number; end: number } | null {
  const dt = dateTimeOf(tick);
  if (!pos.shift.days.includes(dt.dow)) return null;
  const start = tickAt(dt.day, pos.shift.start);
  let end = tickAt(dt.day, pos.shift.end);
  if (pos.overtimeUntil > end && pos.overtimeUntil - end < 6 * TICKS_PER_HOUR) end = pos.overtimeUntil;
  if (tick < start - 30 * TICKS_PER_MINUTE || tick >= end - TICKS_PER_MINUTE) return null;
  return { start, end };
}

export function scheduledEnd(pos: Position, day: number): number {
  return tickAt(day, pos.shift.end);
}

/** Pays a finished work session. Shared by fine and coarse simulation. */
export function payShift(g: Game, p: Person, pos: Position, minutes: number, overtimeMinutes: number, output: number, startTick: number, late: number): void {
  const s = g.state;
  const biz = s.businesses[pos.businessId]!;
  let pay = Math.round((pos.wage * (minutes - overtimeMinutes)) / 60 + (pos.wage * 1.5 * overtimeMinutes) / 60);
  const txs: string[] = [];
  if (pay > 0) {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    const memo = `Wages — ${pos.title}, ${hours} h ${mins} min${overtimeMinutes ? ` (incl. ${overtimeMinutes} min overtime)` : ""}`;
    const r = g.ledger.transfer(biz.accountId, p.accountId, pay, "wage", memo, s.tick);
    if (!r.ok) {
      pay = 0;
      g.log(`${biz.name} could not pay ${fullName(p)}'s wages: ${r.reason}`, "warn");
      remember(p, s.tick, `Wasn't paid for a shift at ${biz.name}.`, -3, biz.id);
    } else txs.push(String(r.tx.seq));
  }
  if (biz.kind === "parcel_depot" && output > 0) {
    const revenue = output * biz.serviceRate;
    const r = g.ledger.transfer(s.externalAccount, biz.accountId, revenue, "service", `Carrier network: ${output} parcels sorted`, s.tick);
    if (r.ok) biz.totals.revenue = (biz.totals.revenue ?? 0) + revenue;
    biz.totals.parcels = (biz.totals.parcels ?? 0) + output;
  }
  biz.totals.wages = (biz.totals.wages ?? 0) + pay;
  biz.history.push({ positionId: pos.id, personId: p.id, day: dateTimeOf(startTick).day, startTick, minutes, output, paid: pay, late });
  if (biz.history.length > 80) biz.history.splice(0, biz.history.length - 80);
  p.counters.minutesWorked = (p.counters.minutesWorked ?? 0) + minutes;
  p.counters.earned = (p.counters.earned ?? 0) + pay;
  if (p.isPlayer) {
    const what = biz.kind === "parcel_depot" ? ` You sorted ${output} parcels.` : "";
    g.log(`Shift at ${biz.name} ended: ${Math.floor(minutes / 60)} h ${minutes % 60} min, paid ${formatMoney(pay, s.currency)}.${what}`, "money");
    g.emit({ kind: "toast", text: `Shift over — paid ${formatMoney(pay, s.currency)}.`, tone: "good" });
  }
  remember(p, s.tick, biz.kind === "parcel_depot" ? `Worked a shift at the depot and sorted ${output} parcels.` : `Worked a shift at ${biz.name}.`, 0, biz.id);
}

export function closeShift(g: Game, p: Person, a: Activity): void {
  const s = g.state;
  const pos = s.positions[a.position!];
  if (!pos) return;
  const biz = s.businesses[pos.businessId]!;
  const rec = biz.openShifts[p.id];
  if (!rec) return;
  delete biz.openShifts[p.id];
  const schedEnd = scheduledEnd(pos, rec.day);
  const otMinutes = Math.max(0, Math.round((s.tick - Math.max(schedEnd, rec.startTick)) / TICKS_PER_MINUTE));
  const output = Math.floor(a.progress ?? 0);
  payShift(g, p, pos, rec.minutes, Math.min(otMinutes, rec.minutes), output, rec.startTick, rec.late);
  if (pos.overtimeUntil && s.tick >= pos.overtimeUntil - TICKS_PER_MINUTE) pos.overtimeUntil = 0;
  const left = schedEnd - s.tick;
  if (left > 20 * TICKS_PER_MINUTE && p.isPlayer) {
    g.log(`Left work ${Math.round(left / TICKS_PER_MINUTE)} minutes before the end of the shift.`, "work");
    remember(p, s.tick, `Left work early.`, -1, biz.id);
  }
}

// ── Walk-in trade with customers from outside the area ───────────────

/** Average packs sold per open hour to customers who live elsewhere. */
function walkInRate(skuId: string): number {
  const sku = SKUS[skuId]!;
  const base: Record<string, number> = { bakery: 0.35, dairy: 0.3, produce: 0.35, pantry: 0.15, drinks: 0.4, snacks: 0.35, frozen: 0.08, household: 0.06 };
  // Pans and knives sell a few a week, not a few an hour.
  if (ITEMS[sku.item]?.durable) return 0.012;
  return (base[sku.shelf] ?? 0.1) * (sku.units === 1 ? 1.4 : 1);
}

const HOUR_WEIGHT = [0, 0, 0, 0, 0, 0, 0, 0.6, 1.1, 0.9, 0.8, 0.9, 1.3, 1.0, 0.8, 0.8, 1.0, 1.4, 1.5, 1.2, 0.9, 0.6, 0.4, 0];

function poisson(g: Game, lambda: number): number {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= g.rng.next();
  } while (p > L && k < 50);
  return k - 1;
}

/** Sells to walk-in customers for the hour that just ended. */
export function walkInHour(g: Game, biz: Business, hourTick: number, staffed: boolean): void {
  if (biz.kind !== "grocery") return;
  if (!shopIsOpen(g, biz, hourTick - 1) || !staffed) return;
  const s = g.state;
  const h = dateTimeOf(hourTick - 1).hour;
  let revenue = 0;
  let packs = 0;
  for (const skuId of Object.keys(biz.shelves)) {
    const sku = SKUS[skuId]!;
    const want = poisson(g, walkInRate(skuId) * (HOUR_WEIGHT[h] ?? 0.5));
    if (want <= 0) continue;
    const n = Math.min(want, shelfPacks(s, biz, skuId));
    if (n <= 0) {
      biz.totals.missedSales = (biz.totals.missedSales ?? 0) + want;
      continue;
    }
    sellOff(s, biz, skuId, n);
    void sku;
    revenue += n * biz.prices[skuId]!;
    packs += n;
    biz.totals[`sold:${skuId}`] = (biz.totals[`sold:${skuId}`] ?? 0) + n;
  }
  if (revenue > 0) {
    const r = g.ledger.transfer(s.externalAccount, biz.accountId, revenue, "sales", `Walk-in customers: ${packs} items`, hourTick);
    if (r.ok) {
      biz.totals.revenue = (biz.totals.revenue ?? 0) + revenue;
      biz.totals.walkInSales = (biz.totals.walkInSales ?? 0) + revenue;
    }
  }
}

export function runEconomyHour(g: Game): void {
  for (const biz of Object.values(g.state.businesses)) walkInHour(g, biz, g.state.tick, !!cashierOnDuty(g, biz));
}

// ── Daily jobs (catch-up semantics) ──────────────────────────────────

function due(g: Game, key: string, hour: number): number | null {
  const dt = dateTimeOf(g.state.tick);
  if (dt.hourF < hour) return null;
  if ((g.state.daily[key] ?? -1) >= dt.day) return null;
  g.state.daily[key] = dt.day;
  return dt.day;
}

export function restock(g: Game, biz: Business): void {
  const s = g.state;
  const day = dateTimeOf(s.tick).day;
  let cost = 0;
  const lines: string[] = [];
  const order: Array<[string, number, number]> = [];
  for (const [skuId, shelfId] of Object.entries(biz.shelves)) {
    const sku = SKUS[skuId]!;
    const shelf = s.containers[shelfId]!;
    // Spoiled stock is pulled from the shelf and written off.
    const before = countItem(shelf, sku.item, true);
    shelf.stacks = shelf.stacks.filter((st) => !(st.item === sku.item && ITEMS[st.item]?.shelfHours !== undefined && st.rot >= ITEMS[st.item]!.shelfHours! * TICKS_PER_HOUR));
    const wasted = before - countItem(shelf, sku.item, true);
    if (wasted > 0) biz.totals.wasteUnits = (biz.totals.wasteUnits ?? 0) + wasted;
    const have = shelfPacks(s, biz, skuId);
    const need = Math.max(0, biz.par[skuId]! - have);
    if (need <= 0) continue;
    const unitCost = Math.round(biz.prices[skuId]! * sku.costShare);
    order.push([skuId, need, unitCost]);
  }
  for (const [skuId, need, unitCost] of order) {
    const sku = SKUS[skuId]!;
    const affordable = Math.min(need, Math.floor(Math.max(0, g.ledger.balance(biz.accountId) - cost) / Math.max(1, unitCost)));
    if (affordable <= 0) continue;
    cost += affordable * unitCost;
    stockShelf(s, biz, skuId, affordable, `wholesale:${skuId}:d${day}`);
    lines.push(`${affordable}× ${sku.label}`);
  }
  if (cost > 0) {
    const r = g.ledger.transfer(biz.accountId, s.externalAccount, cost, "wholesale", `Lakeview Wholesale Foods delivery: ${lines.length} lines`, s.tick);
    if (!r.ok) throw new Error(`restock payment failed after validation: ${r.reason}`);
    biz.totals.wholesale = (biz.totals.wholesale ?? 0) + cost;
  }
}

function payRent(g: Game, hhId: string): void {
  const s = g.state;
  const hh = s.households[hhId]!;
  if (!hh.rent) return;
  const dt = dateTimeOf(s.tick);
  const payers = [hh.accountId, ...hh.members.map((m) => s.people[m]!.accountId)];
  const memo = `${MONTH_NAMES[dt.m - 1]} rent — ${hh.landlord}`;
  for (const acct of payers) {
    if (g.ledger.balance(acct) >= hh.rent) {
      const r = g.ledger.transfer(acct, s.externalAccount, hh.rent, "rent", memo, s.tick);
      if (r.ok) {
        if (hh.members.includes(s.playerId)) {
          g.log(`Rent paid: ${formatMoney(hh.rent, s.currency)} to ${hh.landlord}.`, "money");
          g.emit({ kind: "toast", text: `Rent of ${formatMoney(hh.rent, s.currency)} was paid.`, tone: "info" });
        }
        return;
      }
    }
  }
  if (hh.members.includes(s.playerId)) {
    g.log(`Rent of ${formatMoney(hh.rent, s.currency)} could not be paid — not enough money in your account.`, "warn");
    offerDecision(g, {
      kind: "notice", title: "Rent is overdue", from: undefined,
      body: `${hh.landlord} tried to collect ${formatMoney(hh.rent, s.currency)} for ${MONTH_NAMES[dt.m - 1]} and the payment failed. It will be retried tomorrow morning. (Evictions and late fees are not simulated yet.)`,
      options: [{ id: "ok", label: "Understood" }], expires: s.tick + 6 * TICKS_PER_HOUR,
    });
    s.daily[`rent:${hhId}:retry`] = 1;
  }
  for (const m of hh.members) remember(s.people[m]!, s.tick, "Couldn't make rent this month.", -5);
}

export function runDailyJobs(g: Game): void {
  const s = g.state;
  const dt = dateTimeOf(s.tick);
  if (due(g, "health", 4) !== null) {
    healthDaily(g);
    fixturesDaily(g);
    for (const p of Object.values(s.people)) fadeSkills(p, s.tick);
  }
  if (dt.d === 15 && due(g, "debts", 9.5) !== null) collectDebts(g);
  if (due(g, "restock", 6) !== null) for (const biz of Object.values(s.businesses)) if (biz.kind === "grocery") restock(g, biz);
  if (dt.dow === 0 && due(g, "ownerDraw", 6.1) !== null) {
    const biz = s.businesses["biz.market"]!;
    const owner = biz.ownerId ? s.people[biz.ownerId] : null;
    const country = COUNTRIES[s.country]!;
    const draw = localPrice(90000, country);
    if (owner && g.ledger.balance(biz.accountId) > draw * 6) g.ledger.transfer(biz.accountId, owner.accountId, draw, "owner_draw", `${biz.name}: owner's weekly draw`, s.tick);
  }
  if (due(g, "rent", 9) !== null) {
    for (const hh of Object.values(s.households)) {
      const retry = s.daily[`rent:${hh.id}:retry`];
      if (dt.d === 1 || retry) {
        delete s.daily[`rent:${hh.id}:retry`];
        payRent(g, hh.id);
      }
    }
  }
  if (dt.d === 3 && due(g, "pension", 9) !== null) {
    const elder = s.people["p.elder"];
    if (elder) g.ledger.transfer(s.externalAccount, elder.accountId, localPrice(198000, COUNTRIES[s.country]!), "pension", "Social Security retirement benefit", s.tick);
  }
  if (dt.dow === 5 && due(g, "allowance", 10) !== null) {
    const teen = s.people["p.teen"];
    const hh = teen ? s.households[teen.householdId] : null;
    if (teen && hh) g.ledger.transfer(hh.accountId, teen.accountId, localPrice(2000, COUNTRIES[s.country]!), "gift", "Weekly allowance", s.tick);
  }
  // Household transfers keep joint accounts funded from earners' pay.
  if (dt.dow === 4 && due(g, "household", 20) !== null) {
    for (const hh of Object.values(s.households)) {
      if (hh.members.length < 2) continue;
      for (const m of hh.members) {
        const p = s.people[m]!;
        const bal = g.ledger.balance(p.accountId);
        const share = Math.floor((bal * 0.15) / 100) * 100;
        if (share > 0 && ageOn(p.birth, dt.day) >= 18) g.ledger.transfer(p.accountId, hh.accountId, share, "household", "Contribution to household account", s.tick);
      }
    }
  }
  if (due(g, "birthdays", 0.05) !== null) {
    for (const p of Object.values(s.people)) {
      if (p.birth.m !== dt.m || p.birth.d !== dt.d) continue;
      const age = ageOn(p.birth, dt.day);
      remember(p, s.tick, `Turned ${age}.`, 4);
      addMoodlet(p, "birthday", "It's my birthday", 10, 24, s.tick);
      if (p.isPlayer) {
        g.log(`Happy birthday — you turned ${age}.`, "life");
        offerDecision(g, { kind: "birthday", title: `Happy birthday!`, body: `You are ${age} today. Another year on Maple Street begins.`, options: [{ id: "ok", label: "Celebrate" }], expires: s.tick + 12 * TICKS_PER_HOUR });
      } else g.log(`It's ${p.first} ${p.last}'s birthday — ${p.pronoun === "they" ? "they turn" : `${p.pronoun} turns`} ${age}.`, "social");
    }
  }
  const player = s.people[s.playerId]!;
  const hh = s.households[player.householdId]!;
  if (hh.rent && dt.d === daysInMonth(dt.y, dt.m) - 2 && due(g, "rentReminder", 9) !== null) {
    if (g.ledger.balance(player.accountId) + g.ledger.balance(hh.accountId) < hh.rent) {
      offerDecision(g, { kind: "notice", title: "Rent is due in three days", body: `${formatMoney(hh.rent, s.currency)} will be collected on the 1st. You have ${formatMoney(g.ledger.balance(player.accountId), s.currency)} in your account.`, options: [{ id: "ok", label: "Noted" }], expires: s.tick + 8 * TICKS_PER_HOUR });
    }
  }
}

/** Monthly instalments on money owed: a tenth of the debt, at least $50, never more than is there. */
function collectDebts(g: Game): void {
  const s = g.state;
  for (const d of s.debts) {
    const p = s.people[d.debtor];
    if (!p) continue;
    const want = Math.min(d.amount, Math.max(localPrice(5000, COUNTRIES[s.country]!), Math.ceil(d.amount / 10)));
    const pay = Math.min(want, Math.max(0, g.ledger.balance(p.accountId)));
    if (pay <= 0) continue;
    if (g.ledger.transfer(p.accountId, d.creditor, pay, "debt", `Instalment — ${d.creditorName}: ${d.memo}`, s.tick).ok) {
      d.amount -= pay;
      if (p.isPlayer) g.log(`Paid ${formatMoney(pay, s.currency)} towards what you owe ${d.creditorName}${d.amount > 0 ? ` (${formatMoney(d.amount, s.currency)} left)` : " — settled"}.`, "money");
    }
  }
  s.debts = s.debts.filter((d) => d.amount > 0);
}

function daysInMonth(y: number, m: number): number {
  return [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
}

// ── Decisions ─────────────────────────────────────────────────────────

export function offerDecision(g: Game, d: Omit<Decision, "id" | "tick">): Decision {
  const full: Decision = { ...d, id: g.newId("dec"), tick: g.state.tick };
  g.state.decisions.push(full);
  g.emit({ kind: "decision", text: d.title, data: full });
  return full;
}

export function maybeOfferOvertime(g: Game): void {
  const s = g.state;
  const dt = dateTimeOf(s.tick);
  if (dt.hour !== 13 || dt.minute !== 30 || dt.dow < 1 || dt.dow > 3) return;
  const p = s.people[s.playerId]!;
  const a = p.activity;
  if (a?.kind !== "work") return;
  const pos = s.positions[a.position!]!;
  if (pos.businessId !== "biz.depot" || pos.overtimeUntil) return;
  if ((s.daily.overtimeWeek ?? -1) === Math.floor(dt.day / 7)) return;
  if (!g.rng.chance(0.6)) return;
  const mgr = Object.values(s.people).find((x) => x.activity?.kind === "work" && s.positions[x.activity.position!]?.title === "Shift manager");
  if (!mgr) return;
  s.daily.overtimeWeek = Math.floor(dt.day / 7);
  offerDecision(g, {
    kind: "overtime", from: mgr.id, title: "Overtime this afternoon?",
    body: `${mgr.first} leans over the sorting bench: “A late truck is coming in. Can you stay two extra hours, until ${shiftText(pos.shift.end + 2, pos.shift.end + 2).split("–")[0]}? Time and a half.”`,
    options: [{ id: "accept", label: "Stay two more hours", hint: `${formatMoney(Math.round(pos.wage * 1.5 * 2), s.currency)} extra` }, { id: "decline", label: "Not today" }],
    expires: s.tick + 40 * TICKS_PER_MINUTE, data: { position: pos.id, day: dt.day },
  });
}

/** Validated resolution of a pending decision. Idempotent: answered decisions disappear. */
export function resolveDecision(g: Game, decisionId: string, optionId: string): string {
  const s = g.state;
  const d = s.decisions.find((x) => x.id === decisionId);
  if (!d) return "That decision is no longer open.";
  if (!d.options.some((o) => o.id === optionId)) return "Not a valid choice.";
  s.decisions = s.decisions.filter((x) => x.id !== decisionId);
  if (d.kind === "overtime") {
    const pos = s.positions[String(d.data?.position)]!;
    const mgr = d.from ? s.people[d.from] : undefined;
    const p = s.people[s.playerId]!;
    if (optionId === "accept") {
      pos.overtimeUntil = tickAt(Number(d.data?.day), pos.shift.end + 2);
      if (p.activity?.kind === "work" && p.activity.position === pos.id) p.activity.end = pos.overtimeUntil;
      if (mgr) {
        const r = (mgr.relationships[p.id] ??= { friendship: 0, familiarity: 5, lastTalk: -1, tags: [] });
        r.friendship = clamp(r.friendship + 4, -100, 100);
        remember(mgr, s.tick, `${p.first} agreed to stay late for the evening truck.`, 2, p.id);
      }
      g.log(`Agreed to two hours of overtime.`, "work");
      return "You'll stay until the late truck is sorted.";
    }
    if (mgr) remember(mgr, s.tick, `${p.first} couldn't stay late.`, 0, p.id);
    return "You told them you can't stay today.";
  }
  return "OK";
}

export function wageText(g: Game, pos: Position): string {
  return `${formatMoney(pos.wage, s(g))}/h`;
}
function s(g: Game): string {
  return g.state.currency;
}

export function positionSummary(g: Game, pos: Position): string {
  return `${pos.title} — ${shiftText(pos.shift.start, pos.shift.end)}, ${wageText(g, pos)}`;
}

export function skillOf(p: Person, pos: Position): number {
  return skillLevel(p.skills[pos.skill]);
}
