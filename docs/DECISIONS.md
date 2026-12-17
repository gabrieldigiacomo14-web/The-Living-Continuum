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

## D026 — two kinds of thing: stacks and possessions (2026-12-16)

- **Stacks** are interchangeable units (slices of bread, tablets, bandages): a count, an age and an origin.
- **Possessions** are individual (`ItemInstance`): this frying pan, that backpack. Each has an id, an owner, wear on a 0–4000 scale shown in five levels, workmanship, an origin and a use count.

A thing is one or the other by its definition (`durable`). Every possession sits in exactly one container's list, so it cannot be in two places; there is no separate registry to fall out of step. Tests shuffle possessions at random and check that the census never changes.

Rejected: making everything an instance (a fridge of 40 separate egg objects costs save size and gives nothing), and keeping only stacks (no wear, no ownership, no "my grandfather's hammer").

## D027 — containers, limits and carrying (2026-12-16)

- A container has litres, optionally kilograms and slots, and a kind (fridge, freezer, cupboard, drawer, cabinet, shelf, bag, hands, the inside of an item).
- An item that holds things (backpack, first-aid kit, lunchbox, toolbox) has its own inside container. Nesting is limited to two levels and an item cannot go inside itself.
- A person carries: a worn bag (its size sets the bag's litres and kilograms, plus pockets), and their hands (one bulky thing). Above a comfortable load, walking slows and running stops; there is an absolute limit.
- A fridge's freezer compartment is a second container on the same furniture. Frozen food keeps for weeks there and days in the fridge.
- Access is decided by where a container ultimately sits: your own bag, your household's furniture, your workplace's break room.

## D028 — tool qualities (2026-12-16)

A recipe asks for a quality at a level (a pan, a pot, something that cuts), not for a named item, as in CDDA. Any tool in reach that offers it will do; the best is used and it wears a little. Missing tools block the recipe before any ingredient is touched. Wear rates are set so ordinary cookware lasts years of daily use.

## D029 — mood from needs (2026-12-16)

Unmet needs now combine with diminishing returns, like every other feeling, and the baseline is a little higher. Before, an ordinary working day (a bit grubby, a bit bored, ready for dinner) added up to "Miserable". Now one thing badly wrong dominates and several small things do not stack into misery. Fun also drains more slowly. Found by looking at a real screenshot.

## D030 — the tap that opens a sheet cannot press a button in it (2026-12-16)

On a touch screen the browser's follow-up click arrives after the sheet has appeared, and pressed whatever button was under the finger. Found in the landscape run. Presses inside a sheet are ignored for 380 ms after a tap on the world opens it. The guard is set where the world tap opens the sheet, not in the sheet itself: sheets redraw several times a second, and a guard that restarted on each redraw swallowed real presses.

## D031 — save schema 3 (2026-12-16)

Schema 3 adds possessions, new storage and the provisioning record. A schema 2 save gets the same storage and household kit a new world gets, once, from the same seeded generator; new shop lines appear unstocked and are ordered and paid for at the next delivery, so no goods appear without a payment.

## D032 — practice, theory and techniques are three different things (2026-12-16)

- **Practice** is the skill level: it comes only from doing the work.
- **Theory** comes from books. It can run at most two levels ahead of practice and no further than the book goes. It counts for up to one level when judging a job, and it makes practice 1.5× faster until the hands catch up. So reading helps, and cannot replace doing.
- **Techniques** (pan frying, knife work, measuring and cutting, joinery, hand sewing, soldering, sharpening, appliance repair, plumbing) are learned only by the minutes spent doing them. Lacking one makes a job slower and less sure; it never forbids it.
- **Qualifications** are a separate list on the person (a licence, a certificate). Nothing grants or requires one yet; they are for jobs in the neighbourhood expansion.
- A skill unused for 60 days fades slowly, never below half.

The split follows CDDA (skill, book knowledge, proficiencies). The tables and numbers are ours.

## D033 — some activities are measured in work, not clock time (2026-12-16)

Making and mending have an amount of work. Each tick adds work scaled by how fit the person is to work (tired, ill or in pain is slower), so a job takes longer on a bad day instead of ending on schedule. Work stops when the person is exhausted.

- A job at a table or workbench is stored on the furniture, with its materials already used. Leaving keeps the progress; coming back takes no new materials. Clearing it away returns the materials if it was barely started, offcuts if it was not.
- Outcome on finishing: a chance of failure from difficulty against skill and missing techniques (never above 60%), otherwise a quality from skill, tools and technique. The thing made records its maker.
- Mending succeeds by skill against the material's difficulty and the wear; a bad failure makes it worse. Materials are used on every attempt. Edges are sharpened, not mended.
- Taking a made thing apart returns less than went in, and less the more worn it is.

## D034 — appliances wear out and somebody has to deal with it (2026-12-16)

Fridge, stove, coffee maker, shower and television each have a seeded age. Wear rises daily; the chance of a breakdown rises with wear and averages about one per home per year. A broken appliance stops doing its job: a broken fridge keeps nothing cold, a broken stove cannot cook.

- A tenant reports it and the landlord has it repaired in a day or two at no charge.
- An owner books a repair firm and is billed through a named account, with a debt if they cannot pay.
- Anyone may try it themselves with the tool and the part; failure can waste the part.
- NPC households follow the same rules without a screen: a handy owner mends it, a tenant's landlord is called, others pay the firm.

A landlord's repair moves no money yet. The landlord is not a modelled party, so charging nobody is more honest than inventing a payment. It becomes a real cost when landlords get accounts (economic provenance step).

## D035 — save schema 4 (2026-12-16)

Adds theory, techniques, qualifications, last-use times, five skills, appliance states and bench jobs. A schema 3 save gets empty records and the same seeded appliance states a new world gets.

## D036 — steering by hand runs the clock at 1× (2026-12-16)

Bodies move a fixed distance per tick, so at 30× a held stick used to send the player across the map in a second. Two fixes were considered:

- Scale the player's step by 1/speed. Rejected: the player would then cover less ground per game minute than everyone else, a different rule for one person.
- Run the clock at 1× while the stick is held (and until the player has come to rest), then return to the selected speed. **Chosen.** One clock, one rule for everyone, and the selected speed is not changed. The HUD shows 1× lit and the selected speed outlined.

Tap-to-walk and activities still run at the selected speed.

Also in this change:

- Direct control has a velocity that eases toward the stick (about a tenth of a second to get going, less to stop). Speed is proportional to how far the stick is pushed; it was quadratic before, by accident.
- Heading through a doorway off-centre adds a sidestep toward the opening. It applies only when the push is mostly through the door, within about half a metre of the opening, and never for a locked door.
- Path walkers ease in over 0.3 s and slow for the last half-step. The ramp is saved with the person so a reload continues identically.

## D037 — the development manual is adopted without a restart (2026-12-17)

The owner added `GAME_DEVELOPMENT_MANUAL.md`. Following its Appendix B, the project was audited against it (`MANUAL-AUDIT.md`) and nothing was rebuilt. Consequences:

- Player experience, pillars, core loop and a scope proposal are written down in `DESIGN-PILLARS.md` as a draft for the owner.
- Feature status uses the manual's vocabulary. "Technically verified" (tests pass in the self-hosted runtime) is kept apart from "experience validated" (a person has played it), which nothing has reached.
- The owner's two directives still set the order of work; the manual says it does not override them.

