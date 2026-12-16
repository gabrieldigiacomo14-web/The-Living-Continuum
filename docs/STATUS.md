# Status and handoff

Updated 2026-12-16 · branch `claude/eager-fermi-lqnq29`

## Checkpoint 2: a body, health and weather

Built on the first neighbourhood below, without replacing any of it.

- **Energy and weight.** Food goes to the stomach, is absorbed over a couple of hours, and tops up a short-term pool. Below that, body fat pays for the day; a surplus is stored. Weight changes over weeks, not meals. Burn depends on the person (weight, height, age, sex) and on what they are doing.
- **Sleep debt, stamina, comfort.** Short nights add up and are repaid by long ones. Running drains stamina. Weather (temperature, rain, snow, by season) and the outfit you wear decide whether you are cold, wet, comfortable or hot.
- **Conditions with causes.** Colds, flu, food poisoning, cuts, burns, infected wounds, sprains, back strain, headaches, heat exhaustion. Each has stages and symptoms and a recorded cause (who you caught it from, what you ate, what you were doing). First aid and medicines work for a stated time. NPCs get ill and stay home from work.
- **Emergencies.** A collapse ends in a hospital stay with a bill. What you cannot pay becomes a debt collected monthly.
- **Screens.** The Life tab shows a body card (conditions, pain, medicines, weight, sleep debt, stamina, general health, comfort, weather, debts). The wardrobe lets you change outfit and shows the temperature each one suits.
- **Saves.** Schema 2; schema 1 saves load and continue.

**Not yet in the game:** a way to buy medicines or see a doctor. The engine supports both (`use_item`, `diagnose`, prescriptions) and tests cover them, but the pharmacy and clinic arrive with the neighbourhood expansion.

### Evidence for checkpoint 2

| Check | Command | Result | Scope |
|---|---|---|---|
| Typecheck | `npm run typecheck` | pass | static |
| Unit tests | `npm test` | 37/37 (20 engine, 16 body and health, 1 smoke run) | Node |
| Build | `node tools/build.mjs` | bundle 242.9 KiB, world 504.2 KiB (5% of the size budget); real compiler, run-time evaluation and schema accept it | Node + Yumina toolchain |
| Playthrough, phone 390×844, touch | `node tests/browser/yumina-e2e.mjs --viewport mobile` | 18/18 | real self-hosted Yumina, headless Chromium |
| Playthrough, landscape 844×390, touch | `… --viewport landscape` | 18/18 | same |
| Playthrough, desktop 1280×800 | `… --viewport desktop` | 18/18 | same |
| Card mounts in WebKit at a phone viewport | manual probe, see research/notes/yumina-packaging.md | reached character creation | Playwright WebKit on Linux. **Not** iOS Safari; the full playthrough has not been run in WebKit |

A ten-day run at full detail was used to tune rates: weights stayed within about 1 kg, there were a few colds, cuts and burns, and nobody was hospitalised. This was a tuning probe, not a kept test.

## Checkpoint 1: first playable neighbourhood

A world JSON built from this repository imports into the **real self-hosted Yumina OSS host** (v0.0.89.0, commit `a302f566`) through its own importer. There the first milestone was played end to end with real touch and mouse input in headless Chromium.

**Not yet tested:** yumina.io production, iOS Safari/WebKit, a physical iPhone, and AI calls (no model key was available).

### What you can do in the game

- Start a new life: name and pronouns. You wake at 6:54 on Monday 6 April 2026 in your rented home at 12 Maple Street, Lakeview, USA.
- Walk continuously:
  - floating joystick, with running when you push far;
  - tap to walk or to use something;
  - WASD or arrows plus Shift;
  - drag to pan, pinch or wheel to zoom.
- Collision slides along walls. Doors to other households' homes are locked.
- Use the home: fridge and cupboard, with take, eat, store and "throw out" for food that has really spoiled; stove, counter and coffee maker; bed; shower; toilet; sink; TV; bookshelf; computer; wardrobe.
- Cook seven recipes from real ingredients. Cooking time scales with skill.
- Walk to Maple Market (open 7–22, staffed by real NPCs on shifts). Browse shelves with real prices in US dollars, then pay at the checkout. The purchase is validated for stock, bag volume, funds, opening hours and a cashier on duty. Groceries are put away at home.
- Talk to anyone, using seven topics or typed text. Outcomes come from the engine:
  - friendship and familiarity;
  - shared memories;
  - learning the street's history, 14 facts from before you arrived;
  - being hired for the market's open Sunday shift.
- Work your parcel-sorter shift at the depot (Mon–Fri 10:00–16:00, $17.50/h). Output depends on skill, you are paid per minute worked, and overtime offers come as decisions.
- Time:
  - one clock (pause, 1×, 3×, 10×, 30×);
  - sleep until a time, nap, or sleep until rested;
  - wait an hour, until work, until morning, or a week;
  - **Age Up** to your next birthday at day-level detail.
- Decisions pause time and hold skips. Needs that become urgent stop a skip.
- Eight NPCs live by themselves through the same validated actions:
  - they work their shifts, cook from their own food, shop at the market with their own money, shower, sleep and chat;
  - a teenager takes the school bus; an evening clerk commutes from off-map.
- Life, People, Occupation, Assets and World screens show:
  - needs, skills and memories;
  - relationships and what each NPC is doing and why;
  - jobs and shift history;
  - account transactions;
  - a minimap, businesses and their balances, learned history, and simulation fidelity counters.
- Saves happen hourly, after purchases, at the end of skips, when the app is hidden, and on demand. Save and exit to the title, then continue.

### What the playthrough checks

The same 18 steps ran at checkpoint 1 and again at checkpoint 2 (table above):

- New life; the clock runs at 1× and pause stops it; direct control moves the player continuously.
- Throwing out spoiled milk; eating at home.
- Walking to the market; a funded purchase with the ledger still summing to 0.
- Talking to the cashier; starting and finishing a paid shift.
- Putting groceries away; cooking dinner from real ingredients and eating it; the toilet.
- Sleeping through the night.
- Save, reload the host page and continue with an identical tick and balance.
- No card console errors.

### Bugs found and fixed by playing in the real host

1. Sucrase in Yumina turns minified `return(a)??b` into `return_nullishCoalesce(` (a ReferenceError). The bundle now targets ES2019 and the build fails on the pattern.
2. Yumina's top-centre "play controls" handle covered the speed buttons on touch screens. The HUD now moves below it, and leaves room for the exit button in immersive mode.
3. Taps in the joystick zone were swallowed.
4. Tapping furniture in another building only walked to the spot.
5. A walk to a point inside furniture never finished.
6. Toasts blocked taps at the centre of the screen.
7. The landscape HUD overlapped itself.
8. Hunger thresholds treated one under-fed day as starvation (DECISIONS D017).
9. Decisions cancelled time skips instead of holding them (D018).

### Artifacts (local only, not committed)

- `dist/living-continuum.world.json`, the importable world: rebuild it with `node tools/build.mjs`.
- `artifacts-local/e2e/<viewport>-*.png` screenshots and `<viewport>-results.json`.
- These are not pushed because public release of the game has not been authorised.

## Known gaps and risks

- **Not verified on:**
  - yumina.io limits;
  - iOS Safari and WebKit rendering and performance (on a phone, the virtual joystick and Canvas 2D at DPR 2–3 are the main risk);
  - real touch latency;
  - backgrounding the tab.
- **Narrator AI:** declared in the card (worker, `trigger: ui`) and wired to re-word lines. It has never run, because no key was available. The game is fully playable without it.
- **Saves:** save size grows with history; the history logs are capped (220 transactions, 80 receipts). A save is about 100–200 KB, well under the 5 MB variable limit. The A/B design keeps the previous save if a write fails before the manifest. Host-side atomicity is not claimed.
- **Economy:** rent and pensions are paid from or to the external account; wages are paid from business accounts that earn from outside customers. Prices use one US price level; the other countries in `money.ts` are defined but not playable.
- **Depth not yet built:**
  - a clinic and pharmacy on the map, so conditions can be treated in play;
  - individual items with condition, nested containers, tool quality and wear;
  - more than one shop and workplace;
  - transport beyond the map;
  - aging, death and succession;
  - procedural history beyond the 14 seeded facts.
- **Licence:** no project licence has been chosen (owner decision, D009). All code is original; see research/SOURCE-PROVENANCE.md.

## Next tasks (in order)

1. Items and containers: individual possessions with condition and ownership beside fungible stacks; weight and volume limits; fridge and freezer; tools with qualities.
2. Skills and proficiencies, generalised activities with resume, recipes with tools and alternatives, repair and maintenance.
3. Movement and interaction polish: control independent of simulation speed, acceleration, doors.
4. Neighbourhood expansion: clinic, pharmacy, café, hardware store with workshop, library, more homes and people; job search, applications, quitting, calling in sick.
5. NPC initiative, named counterparties in place of the external account, AI dialogue and free-form actions with contract tests, visuals, the WebKit playthrough, aging and histories.

Needs the owner: a real iPhone and yumina.io test of `dist/living-continuum.world.json`; the licence decision (deferred by the owner).

## How to resume

```sh
cd the-living-continuum && npm install
npm run typecheck && npm test
node tools/build.mjs
node tools/yumina-host/start-host.mjs          # needs ../yumina-oss-reference (pnpm install done)
node tests/browser/yumina-e2e.mjs --viewport mobile
```
