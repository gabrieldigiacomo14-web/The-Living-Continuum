// Day-level ("coarse") fidelity for long skips such as Age Up. Starting at
// 03:00 with everyone asleep, one call simulates 24 hours of each person's
// routine with the same rules and ledgers as the fine simulation: scheduled
// shifts are worked and paid, households eat from their own food, run out
// and shop at Maple Market (paying shelf prices from real stock), shops sell
// to walk-in customers and restock, rent and pensions are paid. Nobody moves
// on the map during a coarse day; positions are restored to beds.

import { TICKS_PER_DAY, TICKS_PER_HOUR, dateTimeOf, tickAt } from "../core/time";
import { ITEMS, SKUS } from "../items/defs";
import { ageContainer, addItems, countItem, isSpoiled, moveItems, type Container } from "../items/inventory";
import type { Game } from "./game";
import { clamp, practice, skillLevel } from "./people";
import { bmr } from "./body";
import { healthCoarseDay, unfitForWork } from "./health";
import { ageOn } from "../core/time";
import type { Person } from "./types";
import { payShift, walkInHour, runDailyJobs, shopIsOpen } from "./economy";
import { remember } from "./actions";
import { formatMoney } from "../economy/money";

const BASKET: Array<[string, number]> = [["bread_loaf", 1], ["eggs_dozen", 1], ["milk_half_gal", 1], ["pasta_box", 1], ["sauce_jar", 1], ["cheese_pack", 1], ["ham_pack", 1], ["banana_bunch", 1], ["cereal_box", 1]];

function householdFood(g: Game, hhId: string): Container[] {
  return g.state.households[hhId]!.storage.map((id) => g.state.containers[id]!);
}

function foodKcal(cs: Container[]): number {
  let k = 0;
  for (const c of cs) for (const st of c.stacks) if (!isSpoiled(st)) k += (ITEMS[st.item]?.kcal ?? 0) * st.qty;
  return k;
}

/** Eats `kcal` worth of the household's food, soonest-to-spoil first. Returns kcal actually eaten. */
function eatFrom(cs: Container[], kcal: number): number {
  const stacks = cs.flatMap((c) => c.stacks.map((st) => ({ c, st }))).filter(({ st }) => !isSpoiled(st) && (ITEMS[st.item]?.kcal ?? 0) > 0);
  stacks.sort((a, b) => {
    const la = (ITEMS[a.st.item]!.shelfHours ?? 9999) * TICKS_PER_HOUR - a.st.rot * 1;
    const lb = (ITEMS[b.st.item]!.shelfHours ?? 9999) * TICKS_PER_HOUR - b.st.rot * 1;
    return la - lb;
  });
  let eaten = 0;
  for (const { st } of stacks) {
    const k = ITEMS[st.item]!.kcal!;
    while (st.qty > 0 && eaten < kcal) {
      st.qty--;
      eaten += k;
    }
    if (eaten >= kcal) break;
  }
  for (const c of cs) c.stacks = c.stacks.filter((s) => s.qty > 0);
  return eaten;
}

function shopFor(g: Game, p: Person, hourTick: number): number {
  const s = g.state;
  const biz = s.businesses["biz.market"]!;
  if (!shopIsOpen(g, biz, hourTick)) return 0;
  const hh = s.households[p.householdId]!;
  const dest = householdFood(g, hh.id);
  const bag = s.containers[p.bagId]!;
  let spent = 0;
  for (const [skuId, qty] of BASKET) {
    const sku = SKUS[skuId]!;
    const shelf = s.containers[biz.shelves[skuId]!]!;
    if (Math.floor(countItem(shelf, sku.item) / sku.units) < qty) continue;
    const price = biz.prices[skuId]! * qty;
    if (!g.ledger.canPay(p.accountId, price)) continue;
    const r = g.ledger.transfer(p.accountId, biz.accountId, price, "purchase", `${biz.name}: ${qty}× ${sku.label}`, hourTick);
    if (!r.ok) continue;
    moveItems(shelf, bag, sku.item, sku.units * qty, false);
    spent += price;
    biz.totals[`sold:${skuId}`] = (biz.totals[`sold:${skuId}`] ?? 0) + qty;
  }
  biz.totals.revenue = (biz.totals.revenue ?? 0) + spent;
  biz.totals.localSales = (biz.totals.localSales ?? 0) + spent;
  // Put it away: chilled goods into the fridge.
  for (const st of [...bag.stacks]) {
    const def = ITEMS[st.item];
    if (!def || (def.category !== "food" && def.category !== "ingredient" && def.category !== "drink")) continue;
    const kinds = def.frozen ? ["freezer", "fridge"] : def.chilled ? ["fridge"] : ["cupboard", "fridge"];
    const order = kinds.flatMap((k) => dest.filter((c) => c.kind === k));
    for (const c of order) if (moveItems(bag, c, st.item, st.qty, true) >= st.qty) break;
  }
  if (spent > 0) remember(p, hourTick, `Did the weekly shop at ${biz.name} (${formatMoney(spent, s.currency)}).`, 0, biz.id);
  return spent;
}

export function coarseDay(g: Game): void {
  const s = g.state;
  const t0 = s.tick;
  const day0 = dateTimeOf(t0).day;
  // Hour by hour for schedules, shops and daily jobs.
  const worked: Record<string, boolean> = {};
  const manual: Record<string, boolean> = {};
  for (let h = 1; h <= 24; h++) {
    s.tick = t0 + h * TICKS_PER_HOUR;
    const dt = dateTimeOf(s.tick);
    runDailyJobs(g);
    for (const biz of Object.values(s.businesses)) {
      const staffed = biz.positions.some((id) => {
        const pos = s.positions[id]!;
        return pos.holderId && pos.station === "register" && pos.shift.days.includes(dateTimeOf(s.tick - 1).dow) && dateTimeOf(s.tick - 1).hourF >= pos.shift.start && dateTimeOf(s.tick - 1).hourF < pos.shift.end;
      });
      walkInHour(g, biz, s.tick, staffed);
    }
    // Shifts that end in this hour are worked and paid.
    for (const pos of Object.values(s.positions)) {
      if (!pos.holderId) continue;
      const p = s.people[pos.holderId]!;
      if (worked[pos.id]) continue;
      if (!pos.shift.days.includes(dt.dow) || dt.day !== dateTimeOf(t0 + TICKS_PER_HOUR * h - 1).day) continue;
      if (dt.hourF < pos.shift.end) continue;
      worked[pos.id] = true;
      if (unfitForWork(p, s.tick)) {
        // A sick day: the shift is not worked and not paid.
        p.counters.sickDays = (p.counters.sickDays ?? 0) + 1;
        if (p.isPlayer) g.log(`You were too ill to work your shift as ${pos.title.toLowerCase()}.`, "work");
        continue;
      }
      if (pos.station === "bench_work" || pos.station === "crates") manual[p.id] = true;
      const minutes = Math.round((pos.shift.end - pos.shift.start) * 60);
      const lvl = skillLevel(p.skills[pos.skill]);
      const output = pos.station === "bench_work" ? Math.floor(((38 + 11 * lvl) * 0.85 * minutes) / 60) : 0;
      practice(p, pos.skill, minutes * 0.85, s.tick);
      payShift(g, p, pos, minutes, 0, output, tickAt(dt.day, pos.shift.start), 0);
    }
    // Households shop in the late afternoon if food is running low.
    if (dt.hour === 17) {
      for (const hh of Object.values(s.households)) {
        if (!hh.homeId) continue;
        const need = hh.members.length * 2100 * 2.5;
        if (foodKcal(householdFood(g, hh.id)) >= need) continue;
        const buyer = hh.members.map((m) => s.people[m]!).sort((a, b) => g.ledger.balance(b.accountId) - g.ledger.balance(a.accountId))[0]!;
        shopFor(g, buyer, s.tick);
      }
    }
  }
  // Eating: each person eats what their body burns, if the household has it.
  const fed: Record<string, boolean> = {};
  for (const hh of Object.values(s.households)) {
    if (!hh.homeId) continue;
    const cs = householdFood(g, hh.id);
    for (const m of hh.members) {
      const p = s.people[m]!;
      if (p.away) continue;
      fed[m] = true;
      const want = Math.round(bmr(p.body, ageOn(p.birth, day0)) * (manual[m] ? 1.7 : 1.45));
      const eaten = eatFrom(cs, want);
      const deficit = want - eaten;
      healthCoarseDay(g, p, eaten, eaten > want * 0.8 ? 2 : 0, !!manual[m]);
      if (deficit > 500) {
        remember(p, s.tick, "Went hungry — there wasn't enough food at home.", -4);
        if (p.isPlayer) g.log("You went hungry yesterday: not enough food at home.", "warn");
      }
      p.counters.meals = (p.counters.meals ?? 0) + Math.round(eaten / 650);
    }
  }
  // People who live elsewhere (or are away) look after themselves.
  for (const p of Object.values(s.people)) {
    if (fed[p.id]) continue;
    healthCoarseDay(g, p, Math.round(bmr(p.body, ageOn(p.birth, day0)) * 1.45), 1, false);
  }
  for (const p of Object.values(s.people)) {
    const n = p.needs;
    n.water = 1500;
    n.energy = Math.max(n.energy, 85);
    n.hygiene = 70;
    n.bladder = 35;
    n.fun = clamp(n.fun * 0.5 + 30, 0, 100);
    n.social = clamp(n.social * 0.5 + 30, 0, 100);
    n.awakeMinutes = 0;
    p.moodlets = p.moodlets.filter((m) => m.until > s.tick);
    for (const m of s.households[p.householdId]?.members ?? []) {
      if (m === p.id) continue;
      const r = p.relationships[m];
      if (r) r.familiarity = Math.min(100, r.familiarity + 0.5);
    }
    if (p.activity?.kind === "sleep") {
      const wake = p.isPlayer ? 7 : p.wakeAt;
      p.activity.wakeAt = tickAt(day0 + 1, wake);
      p.activity.start = s.tick - 4 * TICKS_PER_HOUR;
    }
    p.thinkAt = s.tick;
  }
  for (const c of Object.values(s.containers)) ageContainer(c, TICKS_PER_DAY);
  s.tick = t0 + TICKS_PER_DAY;
  s.fidelity.coarseDays++;
  void addItems;
}
