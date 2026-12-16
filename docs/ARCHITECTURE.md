# Architecture

Status: implemented for the first playable neighbourhood (Phase 1–2 slice). Decisions and evidence: [DECISIONS.md](DECISIONS.md) D010–D018. Platform facts: [research/notes/yumina-platform.md](../research/notes/yumina-platform.md).

## Shape

One TypeScript code base, bundled by esbuild into a single script that becomes the Yumina card's `rootComponent` entry file (`tools/build.mjs`). The Yumina runtime injects `React` and `useYumina`; the bundle has no imports.

```
src/core      clock and calendar (time.ts), seeded RNG (rng.ts)                      no DOM, no React
src/economy   currencies and countries (money.ts), double-entry ledger (ledger.ts)   no DOM, no React
src/items     item, SKU and recipe definitions (defs.ts), containers (inventory.ts)  no DOM, no React
src/world     deterministic map generation (map.ts), collision (collision.ts),       no DOM, no React
              navigation grid and A* (nav.ts)
src/sim       the authoritative simulation                                           no DOM, no React
  game.ts       Game: the one clock, update/skip loop, movement, plans
  actions.ts    the intent pipeline: validate → commit → receipt; activities
  people.ts     needs, mood, skills
  ai.ts         NPC utility AI (proposes plans that go through the same intents)
  economy.ts    shifts and wages, shop trade, restocking, rent, pensions, decisions
  coarse.ts     day-level fidelity for long skips (same ledgers and stock)
  dialogue.ts   conversation outcomes and lines
  setup.ts      a new world: people, households, businesses, history
  save.ts       chunked, double-buffered saves; migrations
src/platform  Yumina SDK adapter (host.ts): save stores, Narrator AI name
src/ui        Canvas renderer, input, React screens
```

## Invariants as implemented

- **One clock.** `GameState.tick`; 1 tick = 1 game second plus 1/30 s of motion. `Game.update(realSeconds)` converts real time into whole ticks, with a fixed step, an accumulator and a 0.25 s clamp. Rendering reads the state. Speed 0 stops everything. Skips run the same `tick()` under a per-frame time budget.
  - Long skips (Age Up, one week) use `coarseDay` for whole days that start between 03:00 and 05:00 while everyone is asleep or away. Fine ticks run up to that boundary.
  - Decisions hold a skip until they are answered. `state.fidelity` counts fine ticks and coarse days, and the World screen reports both.
- **Validated actions.** Every state change a person makes is an `Intent` passed to `Game.submit` (`actions.ts`). Handlers check location, reach, ownership, opening hours, staffing, stock, bag volume and funds, then commit and return a `Receipt`.
  - An intent with an `id` is idempotent: repeating it returns the stored receipt.
  - NPCs use the same intents through plans. The UI never mutates state, except the camera and transient input.
- **Money.** Integer minor units of a real currency (USD for Lakeview). Every transfer goes through `Ledger.transfer`. Money enters and leaves the neighbourhood only through the `ext.USD` account (customers outside the map, the carrier network that pays the depot, pensions, the wholesaler, landlords). The per-currency sum of all balances is 0, and tests assert it.
- **Goods.** Containers hold stacks with an origin and a rot age. Purchases move stock from a real shelf to the bag; restocking moves it from the wholesaler into the shelves and is paid for. Spoilage follows container rot rates. Meals consume their ingredients.
- **Identity and persistence.** `worldId`, `seed`, `genVersion`, `SAVE_SCHEMA`, `playerId` and `tick` are separate fields. The map is regenerated from the seed; a save made with another `genVersion` refuses to load rather than reseeding. `migrate()` is the ordered migration point.
- **AI authority.** The engine decides each conversation outcome (relationship change, a learned fact, a hire) from real state. The optional card AI ("Narrator") receives the committed outcome and may re-word only the last line; replies over 280 characters, or with a fallback, are dropped. Free text the player types is mapped by a local interpreter to one of the engine's topics. It cannot request effects.

## Rendering and input

- The Canvas 2D renderer caches static 8 m chunks at the current zoom bucket. People, trees, roofs (hidden for the building you are in), speech, labels and a half-resolution lighting layer (night, lamps, windows) are drawn every frame.
- Input:
  - A floating virtual joystick in the lower-left quarter; dragging past 1.25× its radius makes you run.
  - Tap to walk or to use something (the player walks there first).
  - Drag to pan and pinch to zoom.
  - Keyboard: WASD or arrows plus Shift, Space to pause, 1–5 for speed, E for the main action, C to recentre.
- HUD and screens are React elements over the canvas. The layout keeps clear of Yumina's host overlays (a top-centre handle in normal mode, a top-right exit button in immersive mode).
