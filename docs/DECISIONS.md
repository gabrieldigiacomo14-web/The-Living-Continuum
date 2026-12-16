# Decision log

| ID | Decision | Status |
|---|---|---|
| D001 | Separate project from Living Earth; preserve existing project and saves | Approved |
| D002 | CDDA is primary mechanical reference, not mandatory native engine | Approved direction |
| D003 | Continuous free movement, pausable real-time simulation | Approved |
| D004 | Yumina OSS reference determines technical compatibility | Approved; exact version pending |
| D005 | Actual national currency, no player-facing generic Cr | Approved |
| D006 | Warm Living Canvas, mobile-first physical gameplay and contextual UI | Approved |
| D007 | Autonomous routine research and implementation, staged vertical slices | Approved |
| D008 | Direct code reuse and ports require license/provenance review | Required |
| D009 | Repository public at initialization; no project-wide license selected | Verified visibility at setup; owner decision pending |
| D010 | Engine strategy: independent TypeScript implementation of CDDA-style mechanics; no CDDA code ported or embedded | Adopted 2026-12-16 (evidence below) |
| D011 | Renderer: Canvas 2D with cached static chunks; React (host-injected) for UI overlays; one esbuild bundle as the card's single entry file | Adopted 2026-12-16 |
| D012 | Time: fixed step, 1 tick = 1 game second; 30 ticks per real second at 1× (a game day is 48 real minutes); speeds 0/1/3/10/30; skips run fine ticks under a frame budget, long skips use day-level fidelity from 03:00 | Adopted 2026-12-16 |
| D013 | Movement: continuous positions, circle-vs-box collision with sliding over a 2 m spatial hash; A* on a 0.25 m internal grid with line-of-sight smoothing; private doors keyed by household | Adopted 2026-12-16 |
| D014 | Saves: authoritative save in declared JSON card variables written with patchVariables, double-buffered (A/B) with the manifest written last; fallbacks sessionStorage → api.storage → memory | Adopted 2026-12-16 |
| D015 | Money: double-entry ledger in integer minor units of a real currency; all money enters through an explicit external-economy account; world total per currency is always 0 | Adopted 2026-12-16 |
| D016 | AI: engine decides outcomes; the optional card AI ("Narrator", worker station, `trigger: ui`) may only re-word an already-committed line; free text is mapped to engine topics by a local interpreter | Adopted 2026-12-16 |
| D017 | Hunger thresholds: being woken "starving" at −1000 kcal short-term energy and skip safety stop at −800 kcal (was −400 / +250), after the real-host playthrough showed one under-fed day treated as starvation | Adopted 2026-12-16 (tuning; revisit with health/weight systems) |
| D018 | Decisions hold a time skip (clock stops) and the skip resumes after the answer, instead of cancelling it | Adopted 2026-12-16 |

Add dated entries with evidence, alternatives, rationale, consequences and status. Technical choices generally do not require owner approval; fundamental vision changes, licensing, public distribution and paid/destructive work do.


## D010 — engine strategy (2026-12-16)

**Options.** (a) Run CDDA itself (C++ → WebAssembly) inside the card; (b) translate selected CDDA source files to TypeScript; (c) implement the mechanics independently in TypeScript, using CDDA as the behavioural reference.

**Evidence.**
- Yumina OSS v0.0.89.0 (a302f566) runs card code as one transformed script inside a sandbox iframe with `connect-src 'none'`. There is no fetch of external files. (An earlier version of this entry said the studio has a 512 KiB file limit; that was wrong, see D024.) WebAssembly and Blob workers do work there (research/notes/yumina-platform.md).
- CDDA is turn-based (1 turn = 1 s) and tile-based. Its game data is about 100 MB of JSON, with renderer, UI and input assumptions throughout. It is CC BY-SA 3.0, so translated code would carry ShareAlike obligations into a public repository whose licence the owner has not yet chosen.
- The mechanics the game needs (needs on a physical scale, CDDA-like morale, skill XP curves, spoilage, activity actors, catch-up scheduling) are compact enough to re-implement. They are documented in research/notes/cdda-mechanics.md.

**Decision.** (c). No CDDA code or data has been copied. (a) is rejected on size, network restrictions and its turn and tile model. (b) is rejected while licence obligations remain unresolved, and because the game needs continuous movement.

**Consequences.** All engine code is original and can be published once the owner chooses a licence. Mechanical fidelity to CDDA must be maintained deliberately, and is tracked in the cdda-mechanics notes.

## D011–D014 — evidence

- **Renderer and bundle.** Canvas 2D, WebGL 1/2, rAF at 57–60 fps and OffscreenCanvas all work in the real sandbox. Canvas 2D was chosen because it is enough for the illustrated top-down style and costs less to develop.
  - Module stripping in the real compiler is regex-based: npm imports are dropped, and `export { A as default }` yields nothing. So the game is bundled by esbuild into an IIFE that ends with `export default __lc.default`. This is verified with the real `compileRootComponent`, run-time `cardCodeBody` and evaluation in tools/build.mjs.
  - Sucrase in Yumina rewrites `??` and `?.`. On minified code (`return(a)??b`) it glues a keyword to its helper, emitting `return_nullishCoalesce(`, which is a ReferenceError at run time. This was found on the real host. The bundle therefore targets ES2019, and the build fails if the glued pattern appears.
- **Saves.** Measured on the real host:
  - Declared JSON variables written with `patchVariables`: up to 5 MB per request (4 MB in 340 ms), and they persist across reload and a new browser context.
  - `api.sessionStorage`: 32 KiB per value, 256 KiB in total.
  - `api.storage`: device-local.
  - The save is about 100–200 KB, so variables are primary. A/B generations with the manifest written last keep the previous complete save if a write fails part-way. This is a recovery design, not a claim that host writes are atomic.

## D017 — rationale

The short-term energy pool (`needs.kcal`, full ≈ 2400) models stomach and glycogen, not body reserves. A person who skips lunch is hungry by evening, not woken at night by starvation. Body weight and fat reserves (CDDA `stored_kcal`) are a Phase 3 item; until they exist, the thresholds stay lenient and the hunger meter and mood carry the consequence.

## D019 — body energy model (2026-12-16)

Supersedes the D017 stopgap. Energy is now three connected stores, and every kilocalorie is accounted for:

- **Stomach** (`body.stomachKcal`, `stomachMl`): food lands here and is absorbed at about 1.6% per minute.
- **Short-term pool** (`needs.kcal`, full 2000): what the hunger meter mostly reflects.
- **Body fat** (`body.fatKcal`, 7700 kcal per kg): when the pool runs low, fat covers a rising share of the burn; a surplus above the pool's full mark is stored.

Burn is basal rate (Mifflin–St Jeor from weight, height, age and sex) × the activity's MET × time. So a missed meal makes a person hungry, a month of under-eating makes them lighter, and overeating shows up on the scale after weeks. Tests check conservation, the missed-meal case and a month of starvation.

Sleep debt is tracked separately from the energy need (a third of an hour per waking hour, repaid at two thirds per sleeping hour). Stamina is a short reserve for running. Thermal comfort compares the weather with what the person wears.

Rejected: a single hunger bar (no weight change, no conservation), and CDDA's full vitamin model (more book-keeping than an ordinary life needs; a daily "healthy eating" score carries the long-term effect instead).

## D020 — health conditions (2026-12-16)

Conditions are data: each has stages with durations, symptoms and modifiers (pain, focus, movement, work output, appetite, sleep quality). Every condition on a person records its cause, so nothing is diagnosed for narrative variety:

- colds and flu come from contact with a contagious person, hourly proximity, or a small daily background exposure that follows the season;
- food poisoning comes from eating food that was actually spoiled or risky;
- cuts, burns, sprains and back strain come from cooking, running and lifting, at rates that fall with skill;
- an untreated dirty wound can become infected; cleaning and dressing it lowers the rate.

Medicines are items with a dose interval. Prescription medicines require a diagnosis. A person can be unfit for work and then stays home unpaid.

**No death from neglect yet.** An emergency ends in a stay at an off-map hospital with a bill, paid from the person, then the household, then recorded as a debt collected monthly. Death, estates and succession belong to the lifetime phase and will replace this once they exist.

## D021 — clothing as outfits (2026-12-16)

A person owns named outfits (light, everyday, sweater, raincoat, jacket, coat) with a warmth and rain value, and wears one. This gives weather a real consequence without a per-garment layering screen. Individual garments as items with wear can replace it later without changing the thermal model, which only reads warmth and rain protection.

## D022 — weather (2026-12-16)

Weather is a pure function of world seed and tick: monthly normals for a Great Lakes climate, multi-day fronts, a daily cycle and wet spells. Nothing is stored, so a time skip, a reload and a replay all see the same weather.

## D023 — organisations off the map and debts (2026-12-16)

A bill from an organisation that is not on the map (the hospital) is paid into a named ledger account (`cp.<key>`), not into the anonymous external account. What cannot be paid becomes a recorded debt with instalments. This is the pattern for replacing the external account step by step.

## D024 — size budgets (correction, 2026-12-16)

The earlier claim that Yumina's studio limits a file to 512 KiB was wrong: it was our own build check, not a platform limit. Reading the pinned source (research/notes/yumina-packaging.md) shows:

- a world save is refused above 10 MiB;
- `patchVariables` requests are limited to 5 MB;
- above about 4.5 MiB of source, the editor saves the world without its precompiled code;
- over 512 KiB in one file, some editor conveniences (live co-editing, the assistant's syntax scan) stop working for that file, and nothing is rejected.

`tools/build.mjs` now fails above 9.5 MiB of world JSON, warns above 4.5 MiB of bundle, writes `dist/size-report.json`, and warns when the bundle or world grows more than 15% over `tools/size-baseline.json`. These limits come from the self-hosted source; yumina.io may differ and has not been measured.

## D025 — save schema 2 (2026-12-16)

Schema 2 adds the body, outfit, wardrobe, prescriptions and debts. Loading a schema 1 save fills these in deterministically (the body from the same seeded generator a new world uses) and rescales the energy pool. A test loads a schema 1 save and continues it.
