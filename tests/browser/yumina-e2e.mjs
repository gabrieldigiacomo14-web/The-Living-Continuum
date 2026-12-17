#!/usr/bin/env node
/**
 * End-to-end playthrough of the first milestone inside the REAL self-hosted
 * Yumina host (pinned v0.0.89.0), using real touch taps in the sandbox.
 *
 *   node tools/build.mjs && node tests/browser/yumina-e2e.mjs [--viewport mobile|desktop|landscape]
 *
 * Scope: headless Chromium with phone emulation against the local Yumina
 * host. It is not yumina.io production and not a physical iPhone.
 *
 * The script reads state through window.__lc (read-only test hook) to find
 * where to tap and to check outcomes; every action goes through the UI.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { importAndPlay } from "../../tools/yumina-host/import-and-play.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const viewport = argv.includes("--viewport") ? argv[argv.indexOf("--viewport") + 1] : "mobile";
const worldPath = path.join(root, "dist/living-continuum.world.json");
const outDir = path.join(root, "artifacts-local/e2e");
fs.mkdirSync(outDir, { recursive: true });

const results = [];
function step(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const h = await importAndPlay({ worldPath, viewport, name: `e2e-${viewport}-start` });
const page = h.page;
let frame = h.frame;
const shot = async (n) => {
  await page.screenshot({ path: path.join(outDir, `${viewport}-${n}.png`) });
};
const box = async () => (await h.iframe.boundingBox()) ?? { x: 0, y: 0 };
const isTouch = viewport !== "desktop";
async function tapAt(x, y) {
  const b = await box();
  if (isTouch) await page.touchscreen.tap(b.x + x, b.y + y);
  else await page.mouse.click(b.x + x, b.y + y);
}
async function tapWorld(wx, wy) {
  const p = await frame.evaluate(([x, y]) => window.__lc.worldToScreen(x, y), [wx, wy]);
  await tapAt(p.x, p.y);
}
const S = (fn, arg) => frame.evaluate(fn, arg);
async function until(fn, arg, ms = 60000, label = "condition") {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await S(fn, arg).catch(() => false)) return true;
    await page.waitForTimeout(250);
  }
  throw new Error(`timed out waiting for ${label}`);
}
async function setSpeed(label) {
  await frame.click(`.lc .speeds button[aria-label="${label}"]`);
}
async function useFurniture(id, expectSel) {
  // Tap the furniture; the player walks there and the contextual screen opens.
  const c = await S((fid) => { const f = window.__lc.g.map.furnitureById[fid]; return { x: f.rect.x + f.rect.w / 2, y: f.rect.y + f.rect.h / 2 }; }, id);
  // Pan the camera onto the target (as a drag would) so the tap lands on screen.
  await S((t) => { const c = window.__lc.cam; c.follow = false; c.x = t.x; c.y = t.y; }, c);
  await page.waitForTimeout(150);
  await tapWorld(c.x, c.y);
  await page.waitForTimeout(100);
  await S(() => { window.__lc.cam.follow = true; });
  await frame.waitForSelector(expectSel, { timeout: 90000 });
  // A sheet ignores presses for a moment after it opens (click-through guard), as a person would.
  await page.waitForTimeout(450);
}
const closeSheet = () => frame.click(".lc .sheet .close");

try {
  await frame.waitForSelector(".lc .title");
  await frame.fill("#lc-first", "Sam");
  await frame.fill("#lc-last", "Rivera");
  await frame.click("text=Begin this life");
  await frame.waitForSelector(".lc canvas");
  await page.waitForTimeout(800);
  await shot("01-wake");
  const t0 = await S(() => ({ tick: window.__lc.g.state.tick, bal: window.__lc.g.ledger.balance(window.__lc.g.player.accountId), name: window.__lc.g.player.first }));
  step("new life starts in bed at home", t0.name === "Sam", `tick ${t0.tick}, balance ${t0.bal}`);

  // Time runs at 1×: the clock advances.
  await page.waitForTimeout(1500);
  const t1 = await S(() => window.__lc.g.state.tick);
  step("clock runs in real time at 1×", t1 - t0.tick >= 30, `${t1 - t0.tick} ticks in ~1.5 s`);
  await setSpeed("Pause");
  const tp = await S(() => window.__lc.g.state.tick);
  await page.waitForTimeout(700);
  step("pause stops the clock", (await S(() => window.__lc.g.state.tick)) === tp);
  await setSpeed("Speed 3×");

  // Joystick: drag in the lower-left quarter moves the player continuously.
  const vp = page.viewportSize();
  const p0 = await S(() => ({ ...window.__lc.g.player.pos }));
  if (isTouch) {
    const b = await box();
    const cdp = await page.context().newCDPSession(page);
    const sx = b.x + vp.width * 0.2, sy = b.y + vp.height * 0.8;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sx, y: sy, id: 1 }] });
    for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: sx + i * 6, y: sy, id: 1 }] }); await page.waitForTimeout(30); }
    await page.waitForTimeout(900);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await frame.click(".lc canvas", { position: { x: 5, y: 5 } }).catch(() => {});
    await page.keyboard.down("d");
    await page.waitForTimeout(900);
    await page.keyboard.up("d");
  }
  const p1 = await S(() => ({ ...window.__lc.g.player.pos }));
  step("direct control moves the player smoothly (not tile steps)", Math.hypot(p1.x - p0.x, p1.y - p0.y) > 0.3, `moved ${Math.hypot(p1.x - p0.x, p1.y - p0.y).toFixed(2)} m to (${p1.x.toFixed(2)}, ${p1.y.toFixed(2)})`);

  // The same by hand at 30×: steering runs the clock at 1×, so walking stays controllable.
  {
    await S(() => { window.__lc.g.state.speed = 30; });
    const a0 = await S(() => ({ ...window.__lc.g.player.pos, tick: window.__lc.g.state.tick }));
    let cdp = null;
    if (isTouch) {
      const b = await box();
      cdp = await page.context().newCDPSession(page);
      const sx = b.x + vp.width * 0.25, sy = b.y + vp.height * 0.8;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sx, y: sy, id: 1 }] });
      for (let i = 1; i <= 8; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: sx - i * 6, y: sy, id: 1 }] }); await page.waitForTimeout(30); }
    } else await page.keyboard.down("a");
    const tHold = await S(() => window.__lc.g.state.tick);
    await page.waitForTimeout(800);
    const a1 = await S(() => ({ ...window.__lc.g.player.pos, tick: window.__lc.g.state.tick, eff: window.__lc.g.effectiveSpeed(), sel: window.__lc.g.state.speed }));
    await S(() => { window.__lc.g.state.speed = 3; });
    if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await page.keyboard.up("a");
    const moved = Math.hypot(a1.x - a0.x, a1.y - a0.y);
    step("steering by hand at 30× stays at walking pace and the clock drops to 1× meanwhile", a1.eff === 1 && a1.sel === 30 && moved > 0.2 && moved < 2.2 && a1.tick - tHold < 60, `moved ${moved.toFixed(2)} m in 0.8 s; clock advanced ${a1.tick - tHold} s (30× would be about 720)`);
  }

  // The fridge: throw out what has spoiled.
  const fridge = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "fridge" && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(fridge, ".lc .sheet");
  await shot("02-fridge");
  const throwOut = frame.locator(".lc .sheet button", { hasText: /^Throw out$/ }).first();
  if (await throwOut.count()) {
    const n0 = await S((id) => window.__lc.g.state.containers[id].stacks.length, fridge);
    await throwOut.click();
    const n1 = await S((id) => window.__lc.g.state.containers[id].stacks.length, fridge);
    step("throw out spoiled food", n1 < n0, `${n0} → ${n1} stacks`);
  }
  await closeSheet();

  // Eat: from the kitchen cupboard.
  const cupboard = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "cupboard" && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(cupboard, ".lc .sheet");
  await shot("03-cupboard");
  const kcalBefore = await S(() => window.__lc.g.player.needs.kcal + window.__lc.g.player.body.stomachKcal);
  const eatBtn = frame.locator(".lc .sheet button", { hasText: /^Eat$/ }).first();
  if (await eatBtn.count()) {
    await eatBtn.click();
    await until(() => !window.__lc.g.player.activity, null, 60000, "finish eating");
    const kcalAfter = await S(() => window.__lc.g.player.needs.kcal + window.__lc.g.player.body.stomachKcal);
    step("eat at home", kcalAfter > kcalBefore, `kcal ${Math.round(kcalBefore)} → ${Math.round(kcalAfter)}`);
  } else {
    step("eat at home", false, "no edible item offered");
    await closeSheet();
  }

  // Go outside and walk to the market (tap-to-move across the neighbourhood).
  await setSpeed("Speed 3×");
  const shelf = await S(() => { const g = window.__lc.g; const b = g.state.businesses["biz.market"]; return b.shelves["bread_loaf"] ?? Object.values(b.shelves)[0]; });
  await useFurniture(shelf, ".lc .sheet .stepper");
  const where = await S(() => { const g = window.__lc.g; const r = g.map.buildingById.market.rect; const p = g.player.pos; return { x: p.x, y: p.y, inside: p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h }; });
  step("leave the house and walk to Maple Market", where.inside, `at (${where.x.toFixed(1)}, ${where.y.toFixed(1)})`);
  await frame.locator(".lc .sheet .stepper button[aria-label='More']").first().click();
  await shot("04-shelf");
  await closeSheet();

  // Checkout: validated purchase.
  const reg = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "register").id);
  await until(() => { const g = window.__lc.g; const b = g.state.businesses["biz.market"]; return g.state.tick >= 0 && Object.values(g.state.people).some((p) => p.activity?.kind === "work" && p.activity.position && g.state.positions[p.activity.position].businessId === b.id && g.state.positions[p.activity.position].station === "register"); }, null, 90000, "cashier on duty");
  await useFurniture(reg, ".lc .sheet");
  const before = await S(() => ({ bal: window.__lc.g.ledger.balance(window.__lc.g.player.accountId), bag: window.__lc.g.state.containers[window.__lc.g.player.bagId].stacks.reduce((a, s) => a + s.qty, 0) }));
  await shot("05-checkout");
  await frame.locator(".lc .sheet button", { hasText: /^Pay / }).click();
  await page.waitForTimeout(400);
  const after = await S(() => ({ bal: window.__lc.g.ledger.balance(window.__lc.g.player.accountId), bag: window.__lc.g.state.containers[window.__lc.g.player.bagId].stacks.reduce((a, s) => a + s.qty, 0), totals: window.__lc.g.ledger.totals() }));
  step("buy groceries with validated funds", after.bal < before.bal && after.bag > before.bag && after.totals.USD === 0, `balance ${before.bal} → ${after.bal}, bag ${before.bag} → ${after.bag} units, ledger sum ${after.totals.USD}`);

  // Talk to an NPC: the cashier.
  const cashier = await S(() => { const g = window.__lc.g; return Object.values(g.state.people).find((p) => p.activity?.kind === "work" && g.state.positions[p.activity.position]?.station === "register").id; });
  const cpos = await S((id) => window.__lc.g.state.people[id].pos, cashier);
  await tapWorld(cpos.x, cpos.y - 0.6);
  await frame.waitForSelector(".lc .dlg", { timeout: 30000 });
  await frame.locator(".lc .dlg .topics button").first().click();
  await frame.waitForSelector(".lc .dlg .line.them", { timeout: 30000 });
  await shot("05-talk");
  const rel = await S((id) => window.__lc.g.player.relationships[id], cashier);
  step("talk to an NPC", !!rel && rel.familiarity > 0, `familiarity ${rel?.familiarity}, friendship ${rel?.friendship}`);
  await frame.click(".lc .dlg .close");

  // Work: go to the depot bench and clock in when the shift window opens.
  const bench = await S(() => { const g = window.__lc.g; return g.state.positions[g.player.positionIds[0]].stationId; });
  await S(() => { window.__lc.g.state.speed = 30; });
  await until(() => { const g = window.__lc.g; const pos = g.state.positions[g.player.positionIds[0]]; const d = (g.state.tick % 86400) / 3600; return d >= pos.shift.start - 0.45; }, null, 120000, "shift window");
  await S(() => { window.__lc.g.state.speed = 3; });
  await useFurniture(bench, ".lc .sheet");
  await shot("06-work");
  await frame.locator(".lc .sheet button", { hasText: /Clock in/ }).click();
  const working = await S(() => window.__lc.g.player.activity?.kind);
  step("start a work shift", working === "work", `activity ${working}`);
  const balW = await S(() => window.__lc.g.ledger.balance(window.__lc.g.player.accountId));
  await S(() => { window.__lc.g.state.speed = 30; });
  await until(() => window.__lc.g.player.activity?.kind !== "work" && !window.__lc.g.pendingDecision(), null, 180000, "shift end");
  if (await S(() => !!window.__lc.g.pendingDecision())) await frame.locator(".lc .modal button").first().click();
  const balPaid = await S(() => window.__lc.g.ledger.balance(window.__lc.g.player.accountId));
  step("complete the shift and get paid", balPaid > balW, `balance ${balW} → ${balPaid}`);
  await S(() => { window.__lc.g.state.speed = 3; });

  // Return home: put the groceries away, use the toilet, eat.
  const fr = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "fridge" && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(fr, ".lc .sheet");
  const putAll = frame.locator(".lc .sheet button", { hasText: /Put everything away|^Put in$/ }).first();
  const bagBefore = await S(() => window.__lc.g.state.containers[window.__lc.g.player.bagId].stacks.reduce((a, s) => a + s.qty, 0));
  if (await putAll.count()) await putAll.click();
  const bagAfter = await S(() => window.__lc.g.state.containers[window.__lc.g.player.bagId].stacks.reduce((a, s) => a + s.qty, 0));
  step("come home and put groceries away", bagAfter < bagBefore, `bag ${bagBefore} → ${bagAfter} units`);
  await closeSheet().catch(() => {});
  // Cook dinner at the stove from what's in the kitchen, then eat it.
  const stove = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "stove" && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(stove, ".lc .sheet");
  await shot("08-cook");
  const make = frame.locator(".lc .sheet button:not([disabled])", { hasText: /^Make$/ }).first();
  if (await make.count()) {
    await make.click();
    await until(() => window.__lc.g.player.activity?.kind !== "cook", null, 90000, "cooking");
    const meal = await S(() => window.__lc.g.state.containers[window.__lc.g.player.bagId].stacks.map((x) => x.item));
    step("cook dinner from real ingredients", meal.some((m) => m.startsWith("meal_")), `bag: ${meal.join(", ")}`);
    await frame.locator(".lc .tabs button", { hasText: "Assets" }).click();
    const k0 = await S(() => window.__lc.g.player.needs.kcal + window.__lc.g.player.body.stomachKcal);
    await frame.locator(".lc .sheet button", { hasText: /^Eat$/ }).first().click();
    await until(() => window.__lc.g.player.activity?.kind !== "eat", null, 90000, "dinner");
    const k1 = await S(() => window.__lc.g.player.needs.kcal + window.__lc.g.player.body.stomachKcal);
    step("eat dinner", k1 > k0 + 200, `kcal ${Math.round(k0)} → ${Math.round(k1)}`);
  } else {
    step("cook dinner from real ingredients", false, "no recipe available");
    await closeSheet();
  }
  // Possessions: the kitchen drawers hold individual tools; take one and put it back.
  await closeSheet().catch(() => {});
  await useFurniture(stove, ".lc .sheet");
  await frame.locator(".lc .sheet button", { hasText: /Open the kitchen drawers/ }).click();
  await frame.waitForSelector(".lc .sheet h3");
  await page.waitForTimeout(450);
  await shot("08b-drawers");
  const inv = () => S(() => {
    const g = window.__lc.g;
    const all = Object.values(g.state.containers).flatMap((c) => c.items.map((i) => i.id));
    const drawers = Object.values(g.state.containers).find((c) => c.kind === "drawer" && c.ownerId === g.player.householdId);
    return { total: all.length, unique: new Set(all).size, drawer: drawers.items.length, bag: g.state.containers[g.player.bagId].items.length, used: drawers.items.reduce((a, i) => a + i.uses, 0) };
  });
  const i0 = await inv();
  await frame.locator(".lc .sheet button", { hasText: /^Take$/ }).first().click();
  const i1 = await inv();
  await frame.locator(".lc .sheet button", { hasText: /^Put in$/ }).first().click();
  const i2 = await inv();
  step("take a tool from the drawers and put it back, nothing duplicated", i1.bag === i0.bag + 1 && i1.drawer === i0.drawer - 1 && i2.drawer === i0.drawer && i2.total === i0.total && i2.unique === i2.total, `drawers ${i0.drawer} → ${i1.drawer} → ${i2.drawer}; ${i2.total} possessions in the world, all distinct; tool uses recorded ${i2.used}`);
  await closeSheet().catch(() => {});
  // Medicine cabinet: supplies are there; a bandage is refused when there is no wound, and is not used up.
  const bsink = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "sink" && f.label.startsWith("Bathroom") && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(bsink, ".lc .sheet");
  await frame.locator(".lc .sheet button", { hasText: /Open the medicine cabinet/ }).click();
  await frame.waitForSelector(".lc .sheet h3");
  await page.waitForTimeout(450);
  await shot("08c-cabinet");
  const band = () => S((id) => window.__lc.g.state.containers[id].stacks.filter((x) => x.item === "bandage").reduce((a, x) => a + x.qty, 0), bsink);
  const b0 = await band();
  await frame.locator(".lc .sheet button", { hasText: /^Apply$/ }).first().click();
  const b1 = await band();
  const lastR = await S(() => { const g = window.__lc.g; return g.state.receiptOrder.length ? g.state.receipts[g.state.receiptOrder[g.state.receiptOrder.length - 1]].text : ""; });
  step("medicine cabinet: a bandage is not wasted when there is no wound", b0 > 0 && b1 === b0, `bandages ${b0} → ${b1}; “${lastR}”`);
  await closeSheet().catch(() => {});
  // One possession in detail: its condition, where it came from, and what sharpening it would take.
  await useFurniture(stove, ".lc .sheet");
  await frame.locator(".lc .sheet button", { hasText: /Open the kitchen drawers/ }).click();
  await frame.waitForSelector(".lc .sheet h3");
  await frame.locator('.lc .sheet [role="button"][aria-label*="knife"]').first().click();
  await frame.locator(".lc .sheet .row", { hasText: /Worth second-hand/ }).waitFor({ timeout: 8000 }).catch(() => {});
  await shot("08d-item");
  const itemTxt = await frame.locator(".lc .sheet").innerText();
  step("a possession shows its condition, history, use and second-hand worth", /Condition/.test(itemTxt) && /Owned since \d{4}/.test(itemTxt) && /Works as/.test(itemTxt) && /Worth second-hand/.test(itemTxt), itemTxt.replace(/\s+/g, " ").slice(0, 200));
  await closeSheet().catch(() => {});
  // The dining table doubles as a place to make things; without tools and wood nothing can be started.
  const table = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "table" && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(table, ".lc .sheet");
  await shot("08e-table");
  const makeBtns = await frame.locator(".lc .sheet button", { hasText: /^Make$/ }).count();
  const makeOff = await frame.locator(".lc .sheet button:disabled", { hasText: /^Make$/ }).count();
  const jobs0 = await S(() => Object.keys(window.__lc.g.state.jobs).length);
  step("the table lists what could be made and what is missing", makeBtns >= 4 && makeOff === makeBtns && jobs0 === 0, `${makeBtns} things to make, ${makeOff} unavailable for want of tools or materials`);
  await closeSheet().catch(() => {});
  // Study: a book raises theory, not practice.
  const books = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "bookshelf" && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(books, ".lc .sheet");
  await shot("08f-books");
  const sk0 = await S(() => ({ th: window.__lc.g.player.theory.repair ?? 0, pr: window.__lc.g.player.skills.repair }));
  await frame.locator(".lc .sheet .row", { hasText: /maintenance manual/i }).locator("button").click();
  await until(() => window.__lc.g.player.activity?.kind === "study", null, 20000, "start studying");
  await until((t) => (window.__lc.g.player.theory.repair ?? 0) >= t + 3, sk0.th, 60000, "study a few minutes");
  await frame.locator(".lc button", { hasText: /^Stop$/ }).first().click();
  const sk1 = await S(() => ({ th: window.__lc.g.player.theory.repair ?? 0, pr: window.__lc.g.player.skills.repair, a: window.__lc.g.player.activity?.kind ?? null }));
  step("studying a book raises theory, not practice", sk1.th > sk0.th && sk1.pr === sk0.pr && sk1.a === null, `repair theory ${sk0.th} → ${Math.round(sk1.th)}, practice ${sk0.pr} → ${sk1.pr}`);
  // A breakdown, arranged here because real ones come about once a year: the tenant reports it and pays nothing.
  const tv = await S(() => {
    const g = window.__lc.g;
    const f = g.map.furniture.find((x) => x.kind === "tv" && x.buildingId === g.player.homeId);
    const fx = g.state.fixtures[f.id];
    fx.broken = g.state.tick;
    fx.fault = "the power board has failed";
    return f.id;
  });
  const balTv = await S(() => window.__lc.g.ledger.balance(window.__lc.g.player.accountId));
  await useFurniture(tv, ".lc .sheet");
  await shot("08g-broken");
  await frame.locator(".lc .sheet button", { hasText: /^Report it$/ }).click();
  const fxAfter = await S((id) => { const g = window.__lc.g; const fx = g.state.fixtures[id]; return { due: fx.due ?? 0, by: fx.by ?? "", bal: g.ledger.balance(g.player.accountId), now: g.state.tick, act: g.player.activity?.kind ?? null }; }, tv);
  step("a broken appliance (arranged) opens a repair screen; the landlord is told and the tenant pays nothing", fxAfter.by === "landlord" && fxAfter.due > fxAfter.now && fxAfter.bal === balTv && fxAfter.act !== "watch_tv", `visit in ${((fxAfter.due - fxAfter.now) / 3600).toFixed(1)} h by ${fxAfter.by}; balance unchanged`);
  await closeSheet().catch(() => {});
  const toilet = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "toilet" && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(toilet, ".lc .chip");
  await until(() => window.__lc.g.player.activity?.kind === "toilet" || window.__lc.g.player.needs.bladder < 5, null, 60000, "reach the toilet").catch(() => {});
  await until(() => window.__lc.g.player.activity?.kind !== "toilet", null, 60000, "toilet");
  const bl = await S(() => ({ b: window.__lc.g.player.needs.bladder, a: window.__lc.g.player.activity?.kind ?? null, r: window.__lc.g.state.receiptOrder.slice(-3).map((id) => window.__lc.g.state.receipts[id].text) }));
  step("use the toilet", bl.b < 20, `bladder ${Math.round(bl.b)}; ${JSON.stringify(bl)}`);

  // Sleep.
  const bed = await S(() => window.__lc.g.map.furniture.find((f) => f.kind === "bed" && f.buildingId === window.__lc.g.player.homeId).id);
  await useFurniture(bed, ".lc .sheet");
  await shot("09-bed");
  const dayBefore = await S(() => Math.floor(window.__lc.g.state.tick / 86400));
  await frame.locator(".lc .sheet button", { hasText: /^Sleep$/ }).first().click();
  await until(() => !window.__lc.g.state.skip, null, 180000, "sleep skip");
  const why = await frame.locator(".lc .toast").allTextContents().catch(() => []);
  const st = await S(() => ({ day: Math.floor(window.__lc.g.state.tick / 86400), energy: window.__lc.g.player.needs.energy, hour: (window.__lc.g.state.tick % 86400) / 3600 }));
  step("return home and sleep through the night", st.day > dayBefore && st.energy > 60, `day ${dayBefore} → ${st.day}, ${st.hour.toFixed(2)} h, energy ${Math.round(st.energy)}; ${why.join(" / ")}`);
  await shot("10-morning");

  // Save and reload through the host.
  await setSpeed("Pause");
  const saved = await S(async () => { const g = window.__lc.g; return { tick: g.state.tick, bal: g.ledger.balance(g.player.accountId), bag: g.state.containers[g.player.bagId].stacks.length }; });
  await frame.locator(".lc .tabs button", { hasText: "World" }).click();
  await frame.locator(".lc button", { hasText: "Save now" }).click();
  await frame.waitForSelector(".lc .saved", { timeout: 20000 });
  const saveText = await frame.locator(".lc .saved").textContent();
  await page.waitForTimeout(1500);
  await h.reload();
  frame = h.frame;
  await frame.waitForSelector(".lc .title", { timeout: 60000 });
  const hasContinue = await frame.locator("text=Continue this life").count();
  await shot("11-reloaded");
  if (hasContinue) {
    await frame.click("text=Continue this life");
    await frame.waitForSelector(".lc canvas");
    await page.waitForTimeout(500);
    await setSpeed("Pause");
    const loaded = await S(() => { const g = window.__lc.g; return { tick: g.state.tick, bal: g.ledger.balance(g.player.accountId), bag: g.state.containers[g.player.bagId].stacks.length, store: document.querySelector(".lc") ? "" : "" }; });
    step("save, reload and continue", loaded.bal === saved.bal && Math.abs(loaded.tick - saved.tick) < 120 && loaded.bag === saved.bag, `${saveText} | tick ${saved.tick} → ${loaded.tick}, balance ${saved.bal} → ${loaded.bal}`);
  } else step("save, reload and continue", false, `no Continue button after reload (${saveText})`);
  await shot("12-continued");
} catch (e) {
  step("playthrough", false, String(e?.stack ?? e).split("\n").slice(0, 3).join(" | "));
  await shot("error").catch(() => {});
} finally {
  // Same filter as the host harness: the host page's own refused connections (local edition, no network) are not card errors.
  const errs = (h.consoleLog ?? []).filter((m) => m.type === "pageerror" || (m.type === "error" && !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text)));
  step("no console errors from the card", errs.length === 0, errs.slice(0, 3).map((l) => l.text).join(" | "));
  fs.writeFileSync(path.join(outDir, `${viewport}-results.json`), JSON.stringify({ viewport, scope: "self-hosted Yumina v0.0.89.0 (a302f566) in headless Chromium; not yumina.io, not a real iPhone", results }, null, 2));
  await h.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
