# Supplementary reference repositories: audit

Audit date: 2026-12-16. All repositories were shallow-cloned (`git clone --depth 1`) into
`/home/user/research-cache/<name>` (libraries under `lib-<name>`). Nothing from any clone was
executed, built or installed: every statement below comes from reading files at the recorded commit.

How to read this file:

- **SHA** is the `HEAD` of the shallow clone (the default branch on the audit date).
- **Licence** is what the licence file in the clone says. Where there is no licence file, that is stated.
- **Depth of reading** is stated per repository. "Read" means the function bodies were read;
  "headers only" means only doc comments or signatures were read, so the description is the
  authors' own claim and was not checked against the code.
- **Reuse category** is one of: *design-inspiration only* (take ideas, write our own code, copy no
  text), *adaptable with attribution* (code may be ported or bundled if the notice is kept),
  *do-not-use*.
- This is an engineering audit and not legal advice.

No clone failed. Blockers and limits are listed at the end.

## Summary

| Name | SHA (7) | Licence | Language | Reuse category |
| --- | --- | --- | --- | --- |
| neighborly | `1303cee` | MIT | Python | adaptable with attribution |
| talktown | `e8751ff` | MIT | Python 2 | adaptable with attribution |
| life-sim | `1a16bde` | MIT (code); CC BY-SA 4.0 (built data) | TypeScript | code: adaptable with attribution; data: do-not-use unless share-alike is accepted |
| MineWorld | `92ea967` | MIT, with three asset/script exceptions | Rust | adaptable with attribution (code); assets: do-not-use |
| FreeSO | `dd08721` | MPL-2.0; needs EA game files | C# | design-inspiration only |
| rise-to-power | `92e0fed` | MIT | JavaScript | adaptable with attribution |
| cartlife_src | `b82878b` | MIT-style ("Cart Life's free license"); music and one font excluded | AGS script | design-inspiration only; music and font: do-not-use |
| OneLife | `5688972` | Public domain dedication; moral, publicity and trademark rights kept | C++ | adaptable (no attribution required by copyright; never use the name or marks) |
| OpenTTD | `2ca63d6` | GPL-2.0 | C++ | design-inspiration only |
| widelands | `fe500f1` | GPL-2.0-or-later; assets under various CC licences | C++ / Lua | design-inspiration only |
| simutrans | `63d531b` | Artistic License (1.0 text) | C++ | design-inspiration only |
| unknown-horizons | `d179686` | GPL-2.0-or-later; assets under CC-BY, CC-BY-SA, OFL and others | Python | design-inspiration only |
| PathFinding.js | `2904a9a` | MIT (in README and package.json; no LICENSE file) | JavaScript | adaptable with attribution |
| easystarjs | `1061514` | MIT | JavaScript | adaptable with attribution |
| navmesh | `b264bc3` | MIT | TypeScript | adaptable with attribution |
| detect-collisions | `51a0b7b` | MIT | TypeScript | adaptable with attribution |
| sat-js | `20e6126` | MIT | JavaScript | adaptable with attribution |
| seedrandom | `4460ad3` | MIT (in README; no LICENSE file) | JavaScript | adaptable with attribution |
| pure-rand | `8097132` | MIT | TypeScript | adaptable with attribution |
| nipplejs | `ea425b3` | MIT | TypeScript | adaptable with attribution |
| medici | `54fa40b` | MIT | TypeScript | design-inspiration only (needs MongoDB) |
| rot.js | `46782e2` | BSD-3-Clause | TypeScript | adaptable with attribution |
| goap-oriented | `32f5024` | MIT | TypeScript | adaptable with attribution |
| goap-js | `e9456fb` | ISC | JavaScript | design-inspiration only (toy size) |
| procedural-layouts | `b35fb74` | MIT | JavaScript (ESM) | adaptable with attribution |
| wavefunctioncollapse | `f1374ee` | MIT | JavaScript | adaptable with attribution |

---

## Part 1: the twelve named repositories

### 1. neighborly

- URL: https://github.com/ShiJbey/neighborly
- SHA: `1303cee0b8c404b1e3cf439e5c1a4b74d5e4ffe3` (commit date 2026-04-07)
- Licence: MIT (`LICENSE`: "Copyright 2022-2024 Shi Johnson-Bey"). `components/stats.py` says its
  stat class "is based on Kryzarel's tutorial on YouTube" (an idea credit, no code licence stated).
- Language: Python. About 14,000 lines under `src/neighborly/`.
- Depth of reading: `systems.py` (three systems read in full), `life_event.py` (`get_probability`,
  `dispatch` read), `simulation.py` (`step` read); the rest by outline.

Relevant files and how they work:

- `src/neighborly/ecs.py` (1,540 lines): a custom entity-component-system. `World` holds
  `GameObject`s, components, a resource manager and a system manager. Systems sit in ordered groups
  (`InitializationSystems`, `EarlyUpdateSystems`, `UpdateSystems`, `LateUpdateSystems`), declared
  in `systems.py` and registered in `simulation.py::_init_systems`.
- `simulation.py::Simulation.step`: one step is one month. It runs `world.step()` and then
  `date.increment_month()`.
- `systems.py::LifeEventSystem`: each month, for every active character, every `LifeEvent` type in
  the `LifeEventLibrary` is asked to `instantiate(subject)`. An event returns `None` if it cannot
  bind its roles. For each instance `get_probability()` is computed; instances scoring at least
  `EVENT_PROBABILITY_THRESHOLD = 0.5` become candidates, and one is drawn with weight equal to its
  score and dispatched.
- `life_event.py::LifeEvent.get_probability`: starts from the event's `base_probability`, then
  calls every consideration function (those declared on the class with `@event_consideration`,
  plus externally registered ones). Positive scores are summed and counted; a score of exactly 0
  is a veto and makes the result 0; the result is the arithmetic mean. This is a small utility-AI
  scorer.
- `systems.py::UpdateFrequentedLocationSystem`: characters at least young adult keep up to
  `ideal_location_count = 4` frequented places. Open businesses are scored by the character's
  `LocationPreferences`; those scoring at least 0.4 are sampled by weight.
- `systems.py::MeetNewPeopleSystem`: with probability equal to the character's normalized
  `sociability` stat, the character meets one new person. Candidates are strangers who frequent
  the same locations, weighted by the number of shared locations. A relationship is created in
  both directions and its `interaction_score` is raised by that count.
- Also present, outline only: `SpawnNewResidentSystem`, `SpawnNewBusinessesSystem`,
  `SpawnResidentialBuildingsSystem` (settlement growth from spawn tables in
  `components/spawn_table.py`), `AgingSystem`, `HealthDecaySystem`, `PassiveReputationChange`,
  `PassiveRomanceChange`, `ChildBirthSystem`, `JobRoleMonthlyEffectsSystem`;
  `components/relationship.py::SocialRule` (rules that add stat modifiers to relationships);
  `plugins/default_events.py` (1,919 lines of concrete events).

Strengths: clean separation of data definitions (`defs/`), components and systems; the
consideration scorer with a veto value is simple and easy to tune; relationship formation is
driven by shared places, which fits a spatial game.
Gaps: abstract time (one month per step) and abstract space (no coordinates, no movement); no
money economy beyond occupations; Python.

Reuse: **adaptable with attribution**. Porting structure or logic to TypeScript is permitted;
keep the MIT notice with any ported code. The most useful parts to adapt are the consideration
scorer and the shared-location meeting rule.

### 2. talktown

- URL: https://github.com/james-owen-ryan/talktown
- SHA: `e8751ffa05def902dbc956852dad10e866b578d8` (commit date 2024-09-23)
- Licence: MIT (`LICENSE`: "Copyright (c) 2016 James Ryan"). `academic_sources.txt` lists the
  papers the numeric models cite. A vendored `pyqtree` directory exists; its licence was not checked.
- Language: Python 2 (uses `print` statements and `xrange`). About 10,300 lines at the top level.
- Depth of reading: `simulation.py` lines 60 to 420, `relationship.py` lines 1 to 311,
  `business.py` hiring functions, `routine.py::decide_where_to_go`, three config values.

Relevant files and how they work:

- `simulation.py::Simulation.simulate`: a timestep is half a day ("day" or "night"). Every
  timestep does cheap bookkeeping: `advance_time` (date, birthdays, a random good/bad weather),
  `_progress_town_businesses` and `_simulate_births`. A full simulation of the timestep
  (`_simulate_timestep`) happens only with probability
  `chance_of_a_timestep_being_simulated = number_of_timesteps_to_simulate_a_year / 730`
  (`config/basic_config.py`). This sparse sampling is how 140 years of history are generated quickly.
- `_simulate_timestep`: for each resident, life events in a fixed order (death prospect; dating
  if single, otherwise conception and divorce; retirement if employed, otherwise unemployment,
  otherwise moving out of the parents' home). Then every person's `routine.enact()` places them
  somewhere, then everyone older than 3 calls `socialize(missing_timesteps_to_account_for=...)`,
  which scales relationship change by the number of days skipped since the last simulated day.
- Business founding, `_potentially_establish_a_new_business`: if fewer than 30 vacant lots and no
  apartment complex, one opens. Otherwise with `chance_a_business_opens_some_timestep`
  (`(1/730) * 0.7`, about 0.7 per year) a random `Business` subclass is tried: it must be within
  its era (`advent < year < demise`), the town must exceed its minimum population, and the count
  of that type must be below a per-type maximum. Up to 10 tries, and none if population is below 50.
  `_determine_who_will_establish_new_business` prefers a qualified unemployed resident (a fresh
  graduate for degree jobs) and otherwise creates a `PersonExNihilo` who moves in.
- Closing, `_potentially_shut_down_businesses`: a small per-timestep chance
  (`(1/730)/60`, an average life of 60 years), higher after the type's `demise` year.
- Hiring, `business.py::hire`, `_assemble_job_candidates`, `rate_job_candidate`: candidates are
  all qualified people employed anywhere in town plus qualified unemployed people. The score is a
  sum of configured preferences: already works here, immediate or extended family of the decision
  maker, family of an employee, friend, acquaintance, enemy (negative). The sum is multiplied by
  the candidate's current occupation level (or a configured level for the unemployed).
- Daily routine, `routine.py::decide_where_to_go`: children go to school by day and home at
  night. A worker on shift goes to work unless a day-off or sick roll fires. Otherwise the chance
  of leaving home is `(extroversion + openness) / 2`, reduced if there are children at home and
  clamped to a configured floor and cap; if they go out they pick an errand, leisure or a visit
  (`_go_in_public`, `_visit_someone`).
- Relationships, `relationship.py`: each relationship is one-directional (owner's view of
  subject). `compatibility = (3 - (|dO| + |dE| + |dA|)) / 3` from Big Five differences in
  openness, extroversion and agreeableness. The **charge** increment is
  `compatibility + owner.extroversion * k1 + subject.agreeableness * k2`, reduced across sexes.
  Each interaction (`progress_relationship`) adds
  `increment * age_difference_effect * job_level_difference_effect * missing_days` to
  `raw_charge`, which is normalized to -100..100; crossing thresholds creates a `Friendship` or
  an `Enmity` that inherits the values. **Spark** (romantic attraction) works the same way but
  its increment is multiplied by `spark_decay_rate` on every interaction, so attraction saturates.
  The initial spark increment is 0 for family, wrong orientation, minors or the too-young, and
  otherwise a weighted sum of the subject's Big Five traits. Marriage happens in
  `_simulate_dating` when both directions exceed
  `min_mutual_spark_value_for_someone_to_propose_marriage`.
- Observation: `_simulate_prospect_of_death` reads, as written,
  `if person.age > 68 and random.random() > chance_someone_dies_some_timestep`. Whether the `>`
  is intended depends on the config value; it was not investigated.

Strengths: a complete, compact generative town with literature-cited coefficients; the asymmetric
charge/spark model is cheap and produces unrequited feelings; nepotistic hiring makes social
structure matter economically.
Gaps: no money, prices or wages; no continuous space (location is a building); death is a flat
chance after 68; Python 2 and heavy use of global `random`, so it is not deterministic by design.

Reuse: **adaptable with attribution**. Formulas may be ported with the MIT notice kept. The
sparse-simulation trick and the charge/spark model are the parts worth adapting; the constants
should be re-tuned for a real-time game.

### 3. life-sim (Lifesim)

- URL: https://github.com/thaihuynhatquang/life-sim
- SHA: `1a16bdec6c0b8ba2120bf5a88125e2fe1e15a956` (commit date 2026-10-13)
- Licence: MIT for code (`LICENSE`: "Copyright (c) 2026 Thái Huy Nhật Quang"). `ATTRIBUTION.md`
  states that the derived data in `data/out/` is **CC BY-SA 4.0** and lists more than 20 upstream
  sources with their own terms (UN, World Bank, WHO, ILO, OECD, WID, DHS and others). It also says
  `returns_model.json` holds summary statistics computed from the Jordà-Schularick-Taylor database,
  which is CC BY-NC-SA 4.0 and "is not redistributed".
- Language: TypeScript (Vite). About 4,900 lines in `game/src/`.
- Depth of reading: `model/rng.ts`, `model/latent.ts` in full; `sim/save.ts` lines 1 to 60;
  `sim/simulate.ts` by section comments; README.

Relevant files and how they work:

- `game/src/model/rng.ts`: `makeRng(seed)` is sfc32 (four 32-bit words, three fixed constants plus
  the seed, 15 warm-up draws) returning a float in [0, 1). `makeWeightedPicker(weights)` builds a
  cumulative table once and picks by binary search.
- `game/src/model/latent.ts`: turns a national share into an individual yes/no that correlates
  with a personal attribute. `latent(rng, z, rho) = rho*z + sqrt(1-rho^2)*gauss` gives a standard
  normal score correlated with `z` (for example family wealth); `inTop(score, share)` is true when
  the score exceeds `invNorm(1 - share)`. The population share is preserved exactly while richer
  or poorer people become more or less likely to have the trait. `calibrateClamped` bisects for a
  shift so that a rounded, clamped normal has the target mean.
- `game/src/sim/simulate.ts::step(world, p, rng)`: one call is one year, in fixed order:
  childhood, school, work (occupation re-examined at each age band; unemployment spells simulated
  in continuous time within the year), marriage/divorce/children, old age, income, the player's
  business, health bills, life satisfaction, savings, net worth, relatives ageing and dying
  (`ageKin`, with inheritance split equally between children), then own survival from the life table.
- `game/src/sim/save.ts`: a save holds only `{seed, heir index, [decision id, option][], age}` per
  life plus `MODEL_VERSION`. `rebuild` replays the lives from the seed; if a replayed decision does
  not match the saved one it returns an error instead of showing a different life.
- `game/src/sim/parallel.ts` and `ui/parallel-worker.ts`: the end screen re-runs the same start
  1,000 times in a Web Worker (outline only).
- `game/reports/validation*.txt`: simulated populations compared with source statistics.

Strengths: TypeScript, browser, deterministic by seed; the replay save format is tiny and is the
right pattern for a deterministic sim; the latent-score method is a clean way to make traits
correlate without breaking population rates; it validates itself against data.
Gaps: yearly steps, single focal person, no space, no other agents with their own decisions.

Reuse: **code adaptable with attribution** (MIT notice). **Do not bundle `data/out/`** unless the
project accepts CC BY-SA 4.0 for that data and reproduces the attribution list; the JST-derived
file needs separate thought because its source is non-commercial. `rng.ts` and `latent.ts` are
small enough to adapt directly.

### 4. MineWorld

- URL: https://github.com/yuema137/MineWorld
- SHA: `92ea967a317ee1e84042a0921e9b1b76303260f1` (commit date 2026-12-14)
- Licence: MIT (`LICENSE`: "Copyright (c) 2026 Yue Ma"). `NOTICE` lists exceptions: Blender
  scripts in `clients/3d-spike/tools/blender/` are GPL-2.0-or-later; the bundled font
  `NotoSansSC-Regular.otf` is SIL OFL 1.1; two sitting animation clips derive from CMU mocap data
  ("may not be resold directly"). Third-party assets are stated to be CC0; AI-generated assets are
  recorded in `clients/3d-spike/ASSETS.md` and `presentation/mineworld-default/LICENSES/`.
- Language: Rust for kernel, systems and cognition; the 2D client directory holds Godot export
  files (`export_presets.cfg`). README status badge: pre-alpha. Clone size 836 MB.
- Depth of reading: **module doc headers only** for the files below, plus the root and `systems/`
  READMEs. Function bodies were not read, so the formulas are the authors' documentation.

Relevant files and what their headers state:

- Architecture (`README.md`, `systems/README.md`): the server decides what is true; controllers
  (human, rules, a "motivated" model, a language model) only send action intents; clients only
  display. Each rule area is a "System Pack" that writes only its own state and reacts to events
  from the others. Buying a croissant involves `presence`, `economy`, `inventory`, `consumption`
  and `needs`, each changing only its own state. Every accepted action is an event in a log, and
  the world resumes from the log.
- `systems/needs/src/food_energy.rs`: hunger is a kcal reserve. The stored numerator `N` falls
  linearly at the person's daily use `D`: `N(t) = max(0, N(at) - D*(t - at))`. Eating adds
  `K*count`, capped at capacity. Hunger is `1000*(C - N)/C`. Values are computed lazily from the
  last write, in `i128` integers, with no per-tick update.
- `systems/needs/src/three_process.rs`: sleepiness follows the Three-Process Model of Alertness
  (Folkard and Åkerstedt): a homeostatic term S that decays exponentially while awake and recovers
  during sleep, a 24-hour circadian cosine C, a 12-hour cosine U and sleep inertia W, combined as
  `KSS = 10.6 - 0.6*(S + C + U + W)`. Integer-only, using committed lookup tables. The header says
  it was written from the papers and that no implementation was ported.
- `systems/motivation/src/half_life.rs`: closed-form relaxation
  `x* + (x0 - x*) * 2^(-dt/h)` with a compile-time table of `2^(i/1024)`, so a level can be read
  at any instant without ticking.
- `systems/relationships/src/decay.rs`: forgetting curves applied lazily at read time: none,
  linear, half-life and power `excess*T/(T + elapsed)`; integers only.
- `cognition/motivated/src/model.rs`, `considerations.rs`, `curve.rs`, `score.rs`: a utility AI.
  Each offered choice has a base weight and considerations; each consideration maps one input
  through a piecewise-linear response curve to a per-mille value; a choice's score multiplies the
  considerations "through Mark's compensation factor (the Infinite Axis Utility System's
  modification, in integers)"; the choice is a seeded draw weighted by score among the top band.
  An initiative gate with probability `min(1, lambda*dt)`, lambda once per 900 s, decides whether
  the agent starts something at all. `decide` is documented as a pure function of settings, seed,
  elapsed time and the observation, with no state between calls.
- `systems/movement/src/walk.rs`: a walk is a chain of places found by breadth-first search over
  passages, then per-place legs. Each `walk-step` checks the last stride (re-plan if stopped short
  or displaced; under 50 mm counts as a stall), then takes one stride toward the next waypoint.
- `systems/bodies/src/route.rs`: in-room routing by a visibility graph. Every obstacle's
  footprint is grown by `PERSON_RADIUS + GAP + PLAN_MARGIN` and the floor shrunk by the same
  margin; if the straight segment is clear the route is `[goal]`; otherwise nodes are the start,
  the goal and every grown-box corner that is inside the floor and outside other boxes, edges
  exist where the segment crosses no grown box interior, and A* runs with Euclidean cost. Start or
  goal inside an obstacle snaps to the nearest free point of a 50 mm lattice.
- `systems/employment/src/lateness.rs`: lateness is the first arrival after shift start plus a
  grace period; counts within a window escalate notice, warning, final; optional wage deduction.
- `systems/economy/src/haggle.rs`, `sale.rs`, `book.rs`: buy and haggle use one shared judge
  function for both the offer preview and the dispatch; a price book holds world price modifiers.

Strengths: the closest architectural match to a top-down living-town simulator found in this
audit; continuous positions; deterministic integer arithmetic; lazy closed-form needs (no per-tick
decay); the visibility-graph router gives straight, natural paths for circle agents among boxes.
Gaps: Rust, so everything must be re-implemented; pre-alpha and changing daily; the headers
reference design documents (`pr-*.md`, `DECISIONS.md`) that were not read; very large repository.

Reuse: **adaptable with attribution** for code (MIT notice). **Do not use** the bundled font,
mocap clips, Blender scripts or art. Highest-value ideas: lazy closed-form needs, the integer
utility scorer with a seeded top-band draw, grown-box visibility-graph routing, one judge function
shared by preview and execution.

### 5. FreeSO

- URL: https://github.com/riperiperi/FreeSO
- SHA: `dd087213c42a5e7dd94e57f911f063aadac6ee5c` (commit date 2026-12-12)
- Licence: Mozilla Public License 2.0 (`LICENSE.md`). README: "FreeSO currently depends on the
  original game files (objects, avatars, ui) to function ... does not contain any copyrighted
  material in and of itself." The object scripts, motive curves and advertisement data therefore
  belong to EA and are not in the repository.
- Project policy: the repository's root `AGENTS.md` says generative AI "should NOT be used when
  contributing to this project". This concerns contributions to FreeSO, and is recorded here as
  context for how its maintainers would view AI-assisted derivatives.
- Language: C#. Clone size 646 MB.
- Depth of reading: `Primitives/VMFindBestAction.cs` (read to line 330),
  `Entities/VMTS1MotiveDecay.cs` (`Tick` read), `Engine/VMRoutingFrame.cs` (class doc),
  `Engine/Routing/VMRectRouter.cs` (comments only). Paths are under `TSOClient/tso.simantics/`.

Relevant files and how they work:

- `Primitives/VMFindBestAction.cs` (autonomy, also called object advertising). Each motive is
  first mapped through a per-motive "interaction score" curve to an effective value; curves make
  changes matter more at low values and cap at a ceiling, so a sim does not consider sleeping at
  half energy. `baseHappy` is the weighted sum of effective motives (weights are equal in this
  code; the weighted "new style" is a TODO). For every object with autonomous interactions, and
  every interaction that has motive advertisements and passes its check tree, the code computes a
  hypothetical happiness: for each advertised motive it removes that motive's current
  contribution and adds the curve value at `motive + delta * personalityMultiplier / 1000`. An
  advertisement with a non-zero minimum is skipped when the motive is above it. The score is
  `(newHappy - baseHappy) / (1 + attenuation * distance)`. Scores below `1e-7` (`1e-6` when
  seated) are dropped. The candidates are sorted, the top 4 are kept (`TakeTopActions`), and
  unless the entry is flagged `AutoFirst` one is chosen at random with probability proportional
  to score, then queued at autonomous priority.
- `Entities/VMTS1MotiveDecay.cs::Tick`: runs every second game minute. Each of seven motives has
  a fixed-point (1/1000) fractional accumulator; a rate is added per tick and whole units are
  subtracted when it passes 1000. Hunger decays in proportion to `100 + hunger`; bladder decay
  includes a term from the hunger rate; comfort rate depends on the Active personality; hygiene
  and bladder have separate awake and asleep rates; energy drains evenly over waking hours and
  recovers in sleep, with a wake-up hour; social decay grows with Outgoing personality. Motives
  being changed by an object are skipped. The floor is -100.
- `Engine/VMRoutingFrame.cs`: two-level routing. First a route over room portals (doors) to
  reach the target's room, calling each portal's own function in order; then a path inside the
  room. If a portal fails, that portal link is discounted and the portal route is recomputed.
  Comments around line 878 describe "shooing" another sim out of the way.
- `Engine/Routing/VMRectRouter.cs` (500 lines): in-room pathfinding over free rectangles rather
  than tiles, with a best-first open list using lazy deletion, followed by a corner-cutting pass
  that tests whether a straight line stays inside the sequence of free rectangles.
  Described from comments only.

Strengths: the clearest working description of the Sims-style autonomy formula, including
distance attenuation and top-N weighted choice; rectangle routing suits rooms with box furniture.
Gaps: all tuning data lives in EA's files; C#; lot-scale only.

Reuse: **design-inspiration only**. MPL-2.0 is file-level copyleft: a TypeScript translation of
one of these files would be a modification of covered software and would have to be published
under MPL-2.0. The game data is proprietary and must not be used. Implement the formula from this
description in original code and choose our own curves and numbers.

### 6. rise-to-power

- URL: https://github.com/mkgotbank/rise-to-power
- SHA: `92e0fedb0996ce0b9197b7a65a0f581620cddb15` (commit date 2026-06-21)
- Licence: MIT (`LICENSE`: "Copyright (c) 2026 mkgotbank"). README describes the game as
  "BitLife-style"; the name BitLife is someone else's product and is not ours to use.
- Language: plain JavaScript, no build step. About 12,250 lines, of which `data/events.js` is 8,784.
- Depth of reading: `js/rng.js` in full; `js/engine.js` by function list; `DATA_SPEC.md` lines 1 to 60.

Relevant files and how they work:

- `js/rng.js`: `mulberry32` seeded from a string by a multiply-rotate hash. Helpers: `int`,
  `chance`, `pick`, `weighted(items, weightFn)` (linear scan, treats negative weights as 0),
  Fisher-Yates `shuffle`, `sample`, and `normal` as a sum of six uniforms.
- `DATA_SPEC.md` and `js/engine.js`: all content is declarative. An **effect** object holds stat
  deltas and special keys (`money`, `moneyMul`, `rel`, `flag`, `flagInc`, `addAsset`,
  `addCondition`, `jail`, `die` and others), interpreted by `applyEffect`. A **condition** object
  gates events (`minAge`, `hasJob`, `married`, `hasFlag`, `minStat` and others), interpreted by
  `meetsCond`. An **event** has `id`, `weight`, `once`, `cond`, templated `text`, and either an
  automatic `eff` or `choices`, each with an `eff` or weighted random `outcomes`.
- `engine.js::ageUp` is the yearly step: `driftStats`, `healthCheck`, `mortalityCheck`,
  `runYearlyEvents` (filter by `eligibleEvents`, then weighted pick). `continueAsHeir` and
  `maybeInherit` carry wealth across generations. `snapshot`/`timeTravel` keep yearly state
  snapshots in `localStorage`.

Strengths: a very small engine with a clear data contract that designers can extend without code;
weighted branching outcomes.
Gaps: yearly text simulation with no space, time of day or other agents; global mutable namespace
(`window.RTP`); content tone and several feature names follow a commercial game closely.

Reuse: **adaptable with attribution** (MIT notice). Adapt the effect/condition/event schema idea;
write our own event content rather than copying `data/events.js`.

### 7. cartlife_src (Cart Life)

- URL: https://github.com/gondur/cartlife_src
- SHA: `b82878b531a7c91950afc8e66102ef372f15d873` (commit date 2020-12-06)
- Licence: `license.txt` and `LICENSE.md` hold "CART LIFE'S FREE LICENSE", copyright 2014 Richard
  Hofmeier: the MIT permission text with extra verbs ("modify, pervert, corrupt, manipulate"),
  the standard notice condition and warranty disclaimer. It then says it "doesn't include most of
  the music" (four named composers must be asked) and that the font "HOOGE" is not his to license.
  The repository is a third-party upload (`gondur`), not the author's own account.
- Language: Adventure Game Studio script (`.asc`/`.ash`), about 51,500 lines; rooms are binary
  `.crm` files; sprites are in a multi-part `.rar`. Clone size 331 MB.
- Depth of reading: function list of `CustomFunctions.asc`; about 40 lines of `GlobalScript.asc`.
  The code is one very large global script and was sampled, not read.

Relevant files and how they work (sampled):

- `cartlife/GlobalScript.asc` near line 5026 ("COMMERCE TIMER"): when a timer expires, a
  pedestrian is spawned just outside the left or right edge of the viewport. Whether that
  pedestrian is a customer is decided by `stopchance = Random(100) + rep`; above 60 sets
  `hunger[id] = 1`. Reputation therefore raises the share of passers-by who stop.
- Near line 2952 ("HUNGER CONQUEST"): when the stand is ready to sell, every character whose x is
  within about 25 pixels of the player, who is hungry and moving, joins the queue if
  `queposition <= maxque` or the character has the property `willstopabovemaxcue`.
- Near line 4546: the player's own hunger is a bar (`nutrition.Width`); when it empties a staged
  sequence of worsening thought bubbles plays (`heirarchy_hunger` 0 to 5). A separate caffeine
  addiction block starts near line 4313.
- Near line 4363: a 12-hour clock with `hour`, `minute`, `ampm`, `dayofweek`, `dayspassed`;
  several scripted events advance `minute` directly.

Strengths: a concrete reference for the feel of a street-vendor day: walk-by customers, queue
patience, reputation, and personal needs competing with work time.
Gaps: logic is hard-coded per character and room with numbered global integers; not reusable as code.

Reuse: **design-inspiration only** in practice, although the software licence is permissive.
**Do not use** the music or the HOOGE font. Sprites are the author's work under the same licence,
but our game is original and should not reuse them.

### 8. OneLife (One Hour One Life)

- URL: https://github.com/jasonrohrer/OneLife
- SHA: `56889729f97c6835eab4766191dd30fc6ef64bf9` (commit date 2026-12-09)
- Licence: `no_copyright.txt` (Jason Rohrer, March 2019): "This work is not copyrighted. I place
  it into the public domain." He keeps moral rights (do not claim authorship or authorization),
  publicity rights (do not imply endorsement) and trademark rights in the name "One Hour One
  Life", logos and "the specific graphical, auditory, and character elements in the official game".
  The build depends on a separate `minorGems` repository, which was not cloned.
- Language: C++. `server/server.cpp` is 34,227 lines; `server/map.cpp` 10,769.
- Depth of reading: `gameSource/transitionBank.h` (`TransRecord` and lookup API, read),
  `transitionBank.cpp::getTrans` (read), `server/server.cpp` (`getAgeRate`, grep of lineage
  fields), `server/map.cpp` (grep of decay comments).

Relevant files and how they work:

- `gameSource/transitionBank.h::TransRecord`: the whole crafting and world-change system is one
  table of records `actor + target -> newActor + newTarget`, where each is an object id. A blank
  result means the item is consumed. `actor == -1` with `autoDecaySeconds != 0` means the target
  turns into `newTarget` by itself after that time (growth, spoilage, burning out);
  `epochAutoDecay` ties the time to a server epoch. Flags mark last-use variants
  (`lastUseActor`, `lastUseTarget`), reverse use, and no-use-consumed. `actorMinUseFraction`
  limits how worn an object may be. `move` (follow, flee, random, compass directions) and
  `desiredMoveDist` make animals move through the same table. `actorChangeChance` and
  `targetChangeChance` with `newActorNoChange`/`newTargetNoChange` give probabilistic results.
- `transitionBank.cpp::getTrans(actor, target, lastUseActor, lastUseTarget)`: transitions are
  indexed in `usesMap` by target id (or by actor id when there is no target); lookup is a linear
  scan of that short bucket. `producesMap` is the reverse index used by `getTransProducing` and
  the recipe search functions.
- `initTransBankStart(...)` options: abstract transitions written against object categories are
  expanded at load time into concrete ones, and "use dummy" objects are generated for multi-use items.
- `server/map.cpp`: each map cell and each container slot stores an ETA for its next decay;
  comments describe tracking only live cells and marking others stale when not looked at.
- Lineage, `server/server.cpp`: each `LiveObject` stores `parentID` and `lineageEveID` (the
  founding mother of the family). Age is `elapsed seconds * getAgeRate()` with
  `getAgeRate() = 1 / secondsPerYear`, and `forceDeathAge = 60`. `server/lineageLog.cpp` records
  player, parent, display and killer ids to an external lineage server.

Strengths: an entire economy of objects expressed as data in one uniform table, including time,
chance, wear and animal movement; lazy per-cell decay timers scale to a huge map.
Gaps: a multiplayer survival game with no NPC minds, money or jobs; enormous C++ files.

Reuse: **adaptable** as far as copyright goes (no attribution required). Never use the name,
logos, art, sounds or characters, and never imply endorsement. The transition-table design is the
thing to take, re-implemented in TypeScript.

### 9. OpenTTD

- URL: https://github.com/OpenTTD/OpenTTD
- SHA: `2ca63d67b7db2a2ac79e9fbf07fe7819150b5f18` (commit date 2026-12-16)
- Licence: GNU GPL version 2 (`COPYING.md`, "with the exception of some 3rd party modules").
  File headers read in `src/linkgraph/mcf.cpp` begin "OpenTTD is free software; you can
  redistribute it and/or modify it under the terms of the GNU General Public License ...";
  the exact version wording of that header was truncated in the output and not confirmed.
- Language: C++. Clone size 71 MB; the clone was fast.
- Depth of reading: `src/economy.cpp` (`AddInflation`, `GetTransportedGoodsIncome` read);
  `src/industry_cmd.cpp::ChangeIndustryProduction` (read to the smooth-economy branch);
  `src/linkgraph/demands.cpp` (the `SymmetricScaler` class read) and `mcf.cpp` (**doc comments only**).

Relevant files and how they work:

- Inflation, `economy.cpp::AddInflation`: called monthly. Two 16.16 fixed-point multipliers are
  kept, one for prices and one for cargo payments, each compounded by
  `x += (x * rate * 54) >> 16`, where 54/65536 approximates one twelfth of one percent. Payment
  inflation uses a different rate from price inflation, so real income slowly falls. Inflation
  stops after 170 years or at `MAX_INFLATION`; the comment explains this avoids overflow and an
  unplayable late game. `RecomputePrices` then rescales every base price and the maximum loan.
- Cargo income, `GetTransportedGoodsIncome(num_pieces, dist, transit_periods, cargo)`:
  `income = current_payment * dist * time_factor * num_pieces >> 21`. `time_factor` starts at 255
  and is constant for fast deliveries; after the cargo's first threshold `periods1` it falls with
  slope -1 per period; after a further `periods2` with slope -2; it is floored at 31, and beyond
  that it decays asymptotically toward 1 with a scaled `1/(x+1)` curve.
- Industry production, `industry_cmd.cpp::ChangeIndustryProduction`: in the original economy,
  with chance 1/3 an industry changes; if more than 60% of last month's output was transported
  the chance of doubling is 2/3, otherwise 1/3, else it halves. In the "smooth" economy each
  produced cargo has a 1 in 22 chance per call to change; the direction is up with chance 1/3,
  2/3 or 5/6 for transported share at most 60%, at most 80%, or above; the size is
  `((random 0..49) + 10) * old / 256`, at least 1, clamped to 1..255. An industry stuck at the
  lowest rate may close.
- Cargo distribution, `src/linkgraph/`: `demands.cpp` assigns demand between station pairs; in
  symmetric mode the effective supply toward a destination is
  `supply_from * max(1, supply_to) * mod_size / 100 / demand_per_node`, so bigger destinations
  attract more. `mcf.cpp` is described by its comments as a multi-commodity-flow solver using a
  modified Dijkstra that rates paths by distance or by capacity and uses a `max_saturation`
  setting to "artificially decrease capacities". `flowmapper.cpp` and `linkgraphschedule.cpp`
  were not opened.

Strengths: decades-tuned numbers for a feedback loop between service quality and production;
integer fixed-point throughout, so results are deterministic.
Gaps: a transport tycoon, not a life sim; no individuals.

Reuse: **design-inspiration only**. GPL-2.0 code must not be copied or translated into a project
that is not GPL-compatible. Use the ideas: split price and income inflation, piecewise delivery
time factor, service-quality-driven production change.

### 10. widelands

- URL: https://github.com/widelands/widelands
- SHA: `fe500f13d7fb6eca817e9482523cf817f45c2c12` (commit date 2026-12-15)
- Licence: `COPYING` is GPL version 2; README: "GPL v2+. Some assets are released under various
  Creative Commons licenses – see the respective folders."
- Language: C++ with Lua data. Clone size 1.2 GB (it completed within the time limit).
- Depth of reading: `src/economy/economy.cc` (`process_requests`, `balance_requestsupply` read;
  start of `find_best_supply` and `needs_ware_or_worker` read); the rest by file list.

Relevant files and how they work:

- An `Economy` is the set of flags (road nodes) connected to each other; `check_merge`,
  `check_split`, `merge`, `split` keep economies in step with the road graph.
- Consumers register a `Request` (`src/economy/request.cc`) for one ware or worker type at a
  target flag with a required time; holders register a `Supply` (warehouses, idle workers).
- `Economy::process_requests`: for every open request, `find_best_supply` returns the best
  supply and an estimated delivery cost in milliseconds. If the supply is not active, the code
  estimates idle time as `now + 15000 + 2*cost - required_time`; if the building would not have
  to idle (below -200) the request is postponed and a timer is set, which avoids delivering too
  early. Otherwise a `RequestSupplyPair` with `priority = req.get_priority(cost)` goes into a
  priority queue.
- `Economy::balance_requestsupply`: pops pairs in priority order, re-validates each (request
  still exists, supply still has stock), skips priority-0 pairs unless the best pair is itself
  priority 0, and calls `request.start_transfer(supply)`. If anything is left it restarts a
  200 ms timer.
- `Economy::needs_ware_or_worker`: production is driven by target quantities. A ware is needed
  when warehouse stock is below the economy-wide target, with the target also divided per
  district (`recalc_districts`) so that distant areas keep local stock.
- Routing uses A* over the flag graph (`router.cc`, `routeastar.h`); not read.

Strengths: a clean pull-based logistics model (requests pull, supplies answer, cost is travel
time) that maps well onto shops restocking and households ordering; just-in-time postponement.
Gaps: no money or prices; wares move only on roads; no personal needs.

Reuse: **design-inspiration only** (GPL). Re-implement the request/supply pairing idea in
original code.

### 11. simutrans

- URL: https://github.com/simutrans/simutrans
- SHA: `63d531b560ab4c11ac6330028f1ac5e27b7de256` (commit date 2026-12-16)
- Licence: `LICENSE.txt`: source "provided by the current simutrans team ... as copyright holder
  under the artistic license", followed by the text of The Artistic License (the original
  version). One bundled font (`m+10r.bdf`) is from the M+ font project and is excepted.
- Language: C++. Clone size 32 MB.
- Depth of reading: **comments and signatures only** in `src/simutrans/world/simcity.cc`
  (`stadt_t::step_passagiere`) and `src/simutrans/simhalt.h`. This is the shallowest audit here.

What the comments state:

- `stadt_t::step_passagiere`: each call decides whether to generate passengers or mail, takes
  the next city building in turn, may create visible pedestrians nearby, looks for a suitable
  start stop, then finds a destination (`find_destination`, which can target factories or other
  cities and can mark a return trip). "For efficiency we try to route not every single pax, but
  packets. If possible, we do 7 passengers at a time." Route search "consumes most of the time".
  Transported and unhappy passengers are logged per city; numbers are damped because return
  trips occur.
- `haltestelle_t::search_route`: finds a route for a ware packet through the network of stops
  using a binary heap of nodes ordered by `aggregate_weight`; it can refuse routes through
  overcrowded stops. `search_route_resumable` reuses the search history for the same start stop
  and goods category, which is faster when many packets are re-routed from one stop.

Strengths: batching identical travellers into packets and caching route searches per origin and
category are useful when many background citizens need trips.
Gaps: only comments were read; transport focus.

Reuse: **design-inspiration only**. The Artistic License 1.0 has unclear conditions for modified
versions, and nothing here needs to be copied.

### 12. unknown-horizons

- URL: https://github.com/unknown-horizons/unknown-horizons
- SHA: `d1796860cbeaf182a5be5018d34bd2e08d800859` (commit date 2026-12-14)
- Licence: `doc/LICENSE`: code is "General Public License, version 2 and later"; the file then
  lists per-asset licences, with texts in `doc/licenses/` (CC-BY, CC-BY-SA, GPL, GPL with font
  exception, MIT, OFL). There is no licence file at the repository root.
- Language: Python (on the FIFE engine). Clone size 597 MB.
- Depth of reading: `horizons/world/building/settler.py` lines 168 to 362 (read);
  `horizons/world/production/production.py` lines 358 to 400 (read); the rest by outline.

Relevant files and how they work:

- `settler.py::Settler` is a residence. It holds a `Producer` component whose production lines
  consume goods (food, cloth and so on) and "produce" the pseudo-resource `RES.HAPPINESS` into
  the house's own inventory. The lines enabled depend on the house's tier (`_update_level_data`
  reads the tier's tax base and inhabitant limits and enables that tier's consumption lines),
  so higher tiers demand more kinds of goods.
- `_tick` runs once per in-game month and calls three functions.
  `pay_tax`: `taxes = tax_base * tax_setting * (0.5 + happiness/70) * (inhabitants/max)`, times a
  difficulty multiplier, paid to the settlement owner; the code comment notes the money comes
  from nowhere. Happiness then changes by `round(10*d - 6*|d|) - 6` where `d = 1 - tax_setting`.
  `inhabitant_check`: above the upper happiness limit and below capacity, inhabitants rise by 1;
  below the lower limit they fall by 1; consumption time is rescaled by
  `6/7 * ln(1.5 * (inhabitants + 1.2))`.
  `level_check`: if happiness exceeds the level-up requirement and inhabitants are at least the
  tier minimum, an upgrade production line is added that waits for building materials, and
  `level_up` fires when they arrive; if happiness is below the level-down limit or inhabitants
  are below the minimum the house levels down, and at the lowest tier it becomes a ruin.
  Happiness is reset to an initial value after each level change.
- `production.py::Production` is a small state machine driven by inventory change listeners:
  `inventory_full`, `waiting_for_res`, `producing`. `_produce` removes the inputs and schedules
  `_finished_producing` after the line's time; outputs are added and the machine returns to
  waiting. No polling is involved.

Strengths: modelling needs satisfaction as "consumption produces happiness" reuses one production
mechanism for both industry and households; tier progression gated by happiness plus materials.
Gaps: households are aggregates, not individuals; taxes create money without a source.

Reuse: **design-inspiration only** (GPL). Art and audio have their own licences and are not for us.

---

## Part 2: permissively licensed JS/TS libraries

All were cloned and their licence files read. None was installed or run, so behaviour is described
from source and README. Web search was used only to find the GOAP and layout candidates.

### Pathfinding

**PathFinding.js**. https://github.com/qiao/PathFinding.js, SHA
`2904a9afba483c02b5a61eb60fefd63e9b2db78c` (2023-07-16). MIT: stated in `README.md` (© 2011-2012
Xueqiao Xu) and `package.json`; **there is no LICENSE file**, so the README text is the notice to
keep. JavaScript, one dependency (`heap`).
- `src/finders/`: A*, bidirectional A*, best-first, breadth-first, Dijkstra, IDA*, and Jump Point
  Search in four diagonal-movement variants (`JPF*.js`, base in `JumpPointFinderBase.js`). JPS
  runs A* over "jump points" only: from each node it scans in each allowed direction until it
  hits an obstacle, the goal, or a cell with a forced neighbour, which removes most symmetric
  open-list entries on uniform grids.
- `src/core/Util.js`: `smoothenPath(grid, path)` is greedy line-of-sight string pulling: keep an
  anchor, test a Bresenham line (`interpolate`) from the anchor to each later node, and when the
  line is blocked emit the previous node and make it the new anchor. `compressPath` drops
  collinear nodes; `expandPath` re-inserts them.
- Finding: `smoothenPath` assigns `lastValidCoord` without declaring it (4 uses, no `var`), so
  it creates a global and would throw in strict mode or an ES module. Fix when adapting.
- Gaps: uniform-cost grids only for JPS; line-of-sight uses cell centres, so it does not account
  for an agent radius; last commit 2023.
- Reuse: adaptable with attribution.

**easystarjs**. https://github.com/prettymuchbryce/easystarjs, SHA
`10615147add3af46f76a5d86ee7b7e7bebf83ac5` (2020-11-18). MIT (`LICENSE`, © 2012-2020 Bryce Neal).
- `src/easystar.js`: asynchronous grid A*. `findPath` queues a request with a callback and
  `calculate()` advances at most `setIterationsPerCalculation(n)` node expansions per call, which
  spreads pathfinding over frames. Supports per-tile-type costs, extra per-point costs, points to
  avoid, one-way `setDirectionalCondition`, diagonals with optional corner cutting, and
  `cancelPath`.
- Gaps: no smoothing, no JPS; unmaintained since 2020.
- Reuse: adaptable with attribution. The time-sliced API is the idea to keep.

**navmesh**. https://github.com/mikewesthad/navmesh, SHA
`b264bc3c145b59fdc0b64ac76833abb391423019` (2026-11-22). MIT (`LICENSE`, © 2017 Michael Hadley).
Vendors `javascript-astar` 0.4.2 (MIT, bgrins) under `packages/navmesh/src/vendor/`.
- `packages/navmesh/src/navmesh.ts`: builds a graph of convex polygons; neighbours share a
  "portal" (the overlapping edge segment). `findPath` runs A* over polygons, then
  `channel.ts` runs the funnel ("string pulling") algorithm over the portals to get the shortest
  path inside the corridor. The source comment says the funnel code is "mostly sourced from
  PatrolJS". `meshShrinkAmount` accounts for agent radius.
- `packages/navmesh/src/map-parsers/build-polys-from-grid-map.ts`: converts a tile grid into
  rectangle polygons, so a tile map can feed the navmesh directly.
- Strengths: far fewer nodes than a grid and naturally smooth paths for continuous movement.
  Gaps: static mesh; rebuilding is needed when furniture moves.
- Reuse: adaptable with attribution. Best fit for continuous top-down movement.

### Collision

**detect-collisions**. https://github.com/Prozi/detect-collisions, SHA
`51a0b7b7e44b661fcfa5613287a2fd469e241a6b` (2025-12-19). MIT (`LICENSE`, copyrights begin
"(c) 2017-2018 Sinova"). Dependencies `sat` and `poly-decomp-es`; copies of `rbush` and
`quickselect` are in `src/external/`.
- `src/base-system.ts`, `src/system.ts`: bodies (`src/bodies/`: box, circle, ellipse, line,
  point, polygon) are stored in an RBush R-tree; `getPotentials(body)` is the broad phase and SAT
  is the narrow phase, returning overlap vectors for separation.
- Note: the broad phase is an R-tree (bounding-volume hierarchy), **not** a spatial hash.
- Reuse: adaptable with attribution, or use as a dependency.

**sat-js**. https://github.com/jriecken/sat-js, SHA
`20e612681d1f9eabc9ea34dc98c4d27f985ffec6` (2021-04-04). MIT (`LICENSE`, © 2012-2015 Jim Riecken).
- `SAT.js` (single file): `testCircleCircle`, `testPolygonCircle`, `testCirclePolygon`,
  `testPolygonPolygon`, `pointInCircle`, `pointInPolygon`, with a `Response` carrying the overlap
  vector. `testPolygonCircle` classifies the circle centre against each edge's Voronoi region
  (`voronoiRegion`) to decide between a vertex test and an edge-normal test. A `Box` converts to
  a polygon, which gives circle-versus-AABB.
- Gaps: narrow phase only.
- Reuse: adaptable with attribution.

No dedicated, well-known spatial-hash library was audited. For circles against axis-aligned boxes
a uniform grid hash is small enough to write ourselves; circle-versus-AABB can also be done
directly by clamping the centre to the box.

### Seeded random numbers

**seedrandom**. https://github.com/davidbau/seedrandom, SHA
`4460ad325a0a15273a211e509f03ae0beb99511a` (2019-09-17). MIT: stated in `README.md`
("LICENSE (MIT) Copyright 2019 David Bau") and `package.json`; **no LICENSE file**.
- `seedrandom.js` is ARC4-based; `lib/` has alea, xor128, xorwow, xorshift7, xor4096 and tychei.
  `lib/alea.js` carries its own MIT notice (© 2010 Johannes Baagøe). State save/restore is
  supported through an option. It can replace `Math.random` globally, which we should not do.
- Reuse: adaptable with attribution.

**pure-rand**. https://github.com/dubzzz/pure-rand, SHA
`809713296208a3bf073df13e8aeccd64c699563e` (2026-11-13). MIT (`LICENSE`, © 2018 Nicolas Dubien).
- `src/generator/`: congruential32, mersenne, xorshift128plus, xoroshiro128plus. Generators have
  `clone()` and, for the xor families, `jump()` (equivalent to 2^64 `next()` calls), which yields
  independent non-overlapping streams, for example one per subsystem or per NPC.
  `src/distribution/`: unbiased `uniformInt`, `uniformBigInt`, `uniformFloat32/64`.
- Reuse: adaptable with attribution, or use as a dependency. Preferred for a deterministic sim.

Also see `life-sim/game/src/model/rng.ts` (sfc32, 20 lines, MIT) and `rise-to-power/js/rng.js`
(mulberry32, MIT) in Part 1 if a dependency-free generator is wanted.

### Virtual joystick

**nipplejs**. https://github.com/yoannmoinet/nipplejs, SHA
`ea425b3e81deaed14e384a2edcfbbd6a9a50f45b` (2026-05-26). MIT (`LICENSE`, © 2025 Yoann Moinet).
TypeScript monorepo; the library is `packages/nipplejs/src/` (`Factory.ts`, `Collection.ts`,
`Joystick.ts`, `Super.ts`). The clone is 333 MB although the working tree is small; the cause was
not investigated.
- README options: `mode` `'dynamic'` (joystick appears where the touch starts), `'static'`
  (fixed `position`) or `'semi'` (reuses the previous joystick within `catchDistance`);
  `threshold` before directional events fire; `lockX`/`lockY`; `restJoystick`. Multitouch is off
  in static and semi modes.
- Runtime dependencies were not checked.
- Reuse: adaptable with attribution, or use as a dependency.

### Ledger

**medici**. https://github.com/flash-oss/medici, SHA
`54fa40b6df5bc43e7b290b4805a1ef3ddc256861` (2026-07-29). MIT (`LICENSE`, © 2013 Jason Raede).
- `src/Book.ts`, `src/Entry.ts`: `book.entry(memo, date)` returns an `Entry` to which debit and
  credit lines are added against colon-separated account paths. `Entry.commit()` sums
  `credit - debit` over all lines, rounds to the book's `precision`, and throws
  `INVALID_JOURNAL: can't commit non zero total` unless the result is 0; it can write-lock
  accounts. `Book.balance(query)` aggregates by account prefix; `Book.void(journalId)` reverses a
  journal with an offsetting entry instead of deleting it.
- Gaps: built on Mongoose/MongoDB, so it **cannot run in a browser sandbox**; amounts are
  floating point rounded with `toFixed`.
- Reuse: design-inspiration only for our purposes. Take the API shape (entry builder, commit that
  rejects non-zero totals, void by reversal, hierarchical account names) and store amounts as
  integer minor units.

### Utility AI and GOAP

**goap-oriented**. https://github.com/TandemWolf/goap-oriented, SHA
`32f50240a52d6e825739c44e4361ce5789d2c278` (2025-02-18). MIT (`LICENSE`, © 2025 TandemWolf).
TypeScript, about 550 lines in `src/` (`Planner.ts`, `Agent.ts`, `PriorityQueue.ts`, `types.ts`).
- `Planner.ts::findPlan(initialState, goal)`: forward best-first search over world states with a
  priority queue ordered by `priority`, ties broken by a progress estimate. It keeps the cheapest
  goal-satisfying plan found, caps iterations at `maxIterations`, and allows the same hashed
  state to be visited up to 10 times. Because of the revisit rule and tie-breaking it should not
  be assumed to return optimal plans, despite the header comment saying A*.
- Small and recent, with a single author; maturity not established.
- Reuse: adaptable with attribution; more useful as a starting sketch than as a dependency.

**goap-js**. https://github.com/wmdmark/goap-js, SHA
`e9456fbb01ba1aa313ebcd83e4bc62dddf8df534` (2020-08-31). ISC (`LICENSE`, © 2017 Mark Johnson).
- `planner.js` (58 lines): recursively builds the full tree of applicable actions (each action
  used at most once per branch), collects goal-satisfying leaves in a priority queue by cost and
  returns the cheapest. Exhaustive, so only for tiny action sets. Depends on lodash and
  fastpriorityqueue.
- Reuse: design-inspiration only (toy size).

**Utility AI**: no dedicated, verifiable JS/TS utility-AI library was found and audited. The best
references in this catalog are MineWorld `cognition/motivated/` (integer Infinite-Axis-style
scoring with response curves and a seeded top-band draw; MIT), neighborly
`LifeEvent.get_probability` (mean of considerations with a zero veto; MIT) and FreeSO
`VMFindBestAction.cs` (happiness delta with distance attenuation; MPL, ideas only). A utility
scorer is small enough to write as original code from those descriptions.

### Procedural layout generation

**rot.js**. https://github.com/ondras/rot.js, SHA
`46782e248c2db9d379a5e4f13bb8323f18dff04b` (2024-11-13). BSD-3-Clause (`license.txt`,
© 2012-now Ondrej Zara).
- `src/map/`: `digger.ts` (rooms and corridors dug outward from existing features; the header
  credits Mike Anderson's "Tyrant" algorithm), `uniform.ts`, `rogue.ts`, `cellular.ts`,
  `dividedmaze.ts` (recursive division, the closest to a room-partition floor plan), `arena.ts`.
  `src/path/` has A* and Dijkstra; `src/rng.ts` is a seedable Alea generator with state
  get/set; `src/fov/` has field-of-view; `src/scheduler/` and `eventqueue.ts` are turn schedulers.
- Gaps: dungeon-shaped output, not modern buildings.
- Reuse: adaptable with attribution. BSD-3 also forbids using the author's name to endorse us.

**procedural-layouts**. https://github.com/khrome/procedural-layouts, SHA
`b35fb7491909cabce7329f1cb6648dadc8261120` (2023-12-19). MIT (`LICENSE`, © 2023 Abbey Hawk
Sparrow). README says it is "forked from roguelike"; the upstream project's licence was not traced.
- `src/roguelike.mjs` (600 lines): per the README, random rooms are generated and slid into the
  level in a random direction until they collide with an existing room; a door is then placed on
  the shared wall. Rooms use odd rows and columns so walls line up. The result is a set of
  rooms packed wall-to-wall with doors between them, which is closer to a building interior
  than corridor dungeons are. Seedable through `seed('string')` (`src/random.mjs`).
  Also `metroid.mjs`, `zelda.mjs`, `adventure.mjs` (not read).
- Reuse: adaptable with attribution.

**wavefunctioncollapse**. https://github.com/kchapelier/wavefunctioncollapse, SHA
`f1374ee2c04d197afe6d01652f87663a68cbf6a5` (2021-03-27). MIT (`LICENSE`, © 2014 Kevin Chapelier).
- `simple-tiled-model.js`, `overlapping-model.js`, `model.js`: a JavaScript port of the
  WaveFunctionCollapse algorithm. Every cell starts able to be any tile; the cell with the
  lowest entropy is collapsed to one tile by weighted random choice, and adjacency constraints
  are propagated until stable or a contradiction occurs. Accepts a custom `rng` function
  (defaults to `Math.random`), so it can be seeded.
- Gaps: local constraints only; it does not guarantee global properties such as every room being
  reachable, so results need a validation pass. The sample tilesets in `example/` were not audited.
- Reuse: adaptable with attribution (code only).

No library that generates **modern residential or commercial floor plans** (as opposed to
dungeons) under a permissive licence was found. The search turned up editors (blueprint-js,
homeRoughEditor) and closed generators (watabou). The likely route is original code: recursive
subdivision or a squarified treemap of the building footprint into rooms, then doors chosen from
a room adjacency graph, validated for connectivity.

---

## Obligations checklist

- **MIT, ISC, BSD-3 code that we port or bundle**: keep the copyright line and permission notice
  in the source file or in a `THIRD_PARTY_NOTICES` file shipped with the game. For PathFinding.js
  and seedrandom, which have no LICENSE file, copy the notice from their README. For navmesh,
  also keep the vendored `javascript-astar` notice if that file is used.
- **GPL (OpenTTD, widelands, unknown-horizons), Artistic (simutrans), MPL (FreeSO)**: read for
  understanding only. Do not paste or translate code, comments, data tables or constants. Notes
  in this file describe behaviour in our own words.
- **Data and assets**: do not take `life-sim/data/out/` (CC BY-SA 4.0 plus upstream terms), any
  FreeSO-loaded EA content, Cart Life music or the HOOGE font, MineWorld fonts, mocap clips or
  art, One Hour One Life art, sounds, names or marks, or any strategy-game graphics.
- **Names**: do not use "One Hour One Life", "The Sims", "BitLife", "Cart Life", "OpenTTD" or the
  others in a way that suggests affiliation.

## Blockers and limits of this audit

- No clone failed and none hit the time limit. widelands (1.2 GB), MineWorld (836 MB), FreeSO
  (646 MB) and unknown-horizons (597 MB) were large but completed.
- Nothing was executed. No test suite was run, no library was installed, and no algorithm was
  verified by running it.
- Shallow depth of reading, so descriptions rest on the authors' comments: simutrans (comments
  only), MineWorld (module headers only), OpenTTD cargodist `mcf.cpp` (comments only), FreeSO
  `VMRectRouter.cs` (comments only), Cart Life (about 40 lines sampled from about 50,000).
- Not checked: the licence of talktown's vendored `pyqtree`; the licence of the upstream project
  procedural-layouts was forked from; nipplejs runtime dependencies; OpenTTD's third-party module
  exceptions; the exact GPL version wording in OpenTTD per-file headers; One Hour One Life's
  `minorGems` dependency (separate repository, not cloned).
- The GitHub connector failed to connect in this session, so repository metadata (stars, archive
  status, GitHub's detected licence) was not consulted; licences come from the files in each clone.
- Gaps in the requested library list: no dedicated utility-AI library, no dedicated spatial-hash
  library and no modern floor-plan generator were found that could be verified.
