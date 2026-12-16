# Cataclysm: DDA mechanics reference (for The Living Continuum)

Engineering notes taken from reading the CDDA source and JSON data. Purpose: understand behaviour,
formulas and data shapes so they can be re-implemented independently in TypeScript.
Nothing here is a code copy; identifiers and constants are quoted only so they can be found again.

## 0. Provenance and licensing

| Item | Value |
|---|---|
| Local clone | `/home/user/Cataclysm-DDA` (read-only) |
| Commit | `3defba1905e8b3c77fd204afc7973d5cde33a85f` |
| Commit date / subject | 2026-10-08, "Interdimensional teleportation has bad side effects (#88961)" |
| Savegame version at this commit | `savegame_version = 40` (`src/savegame.cpp:84`) |

License files in the repository root:

- `LICENSE.txt` (9144 bytes). First line: Cataclysm is licensed under **Creative Commons
  Attribution-ShareAlike 3.0 Unported** (CC BY-SA 3.0). This covers both code and JSON data.
  The rest of the file lists third-party exceptions:
  - GNU Unifont (`data/font/unifont.ttf`): SIL OFL 1.1 and GPL v2+ with font-embedding exception.
  - Terminus and VecTerminus fonts: SIL OFL (`LICENSE-OFL-Terminus-Font.txt`).
  - Roboto font: Apache 2.0 (`LICENSE-Apache-Robot-Font.txt`; note the file name is spelled "Robot").
  - Catch test framework: Boost Software License.
  - PLF list/colony (`src/list.h`, `src/colony.h`): zlib license.
  - getpost (`tools/json_tools/format/getpost.h`): MIT.
  - fmt: MIT. libbacktrace: BSD. snmalloc: MIT. zstd: BSD. JCash/voronoi: MIT.
- No per-asset license files were found under `gfx/`, `data/sound/` or `data/font/`
  (searched two levels deep for license/credit/readme files).
- `doc/TILESET.md:687` states the project rule for art: all art must be CC BY-SA 3.0 or compatible.

Consequence for us: CC BY-SA 3.0 is share-alike. Copying code, JSON definitions, item descriptions
or tiles would put the derived material under BY-SA. Facts, formulas, numeric constants and
general designs are what this document records. Write all data and code fresh; do not import CDDA
JSON, text strings, or art.

What was read directly versus not: every constant and formula below was read from the cited file
at this commit unless it sits in a "Not verified" note. Section 13 lists the gaps.

---

## 1. Time

Files: `src/calendar.h`, `src/calendar.cpp`, option defaults in `data/core/external_options.json`.

- **Unit.** `time_duration` stores a single `int turns_`. One turn is one second:
  `from_seconds(t)` and `from_turns(t)` are the same; `from_minutes(m) = m*60` turns.
- **Moves.** `to_moves(d) = to_turns(d) * 100` and `from_moves(t) = t / 100`. A creature with
  speed 100 gets 100 moves per turn, so "moves" are centiseconds of effort.
  Activity lengths, recipe times and item pocket access costs are all stored in moves.
- **time_point** is turns since `calendar::turn_zero`. Globals: `calendar::turn` (now),
  `start_of_cataclysm`, `start_of_game`.
- **Seasons.** `season_length()` comes from the `SEASON_LENGTH` option, default 91 days
  (allowed 14 to 127). `year_length() = 4 * season_length()` so a default year is 364 days.
  `season_of_year(p) = (turn / season_length_in_turns) % 4`, with index 0 = spring: turn zero is
  the first day of spring. `turn_zero_offset()` adds 81 days (31 + 30 + 20) so that sun position
  treats turn zero as about March 21.
- **Season scaling.** `calendar::season_ratio()` = season length / 91. Anything that should take
  "a real season" (plant growth, moon phase) multiplies by this ratio.
- **Options.** `ETERNAL_SEASON`, `ETERNAL_TIME_OF_DAY` (normal/day/night).
- **Day of week.** `day_of_week()` counts days since game start and treats day 0 as Thursday.
- **Sun.** Sunrise/sunset are computed astronomically from `LATITUDE` 42.36 and `LONGITUDE`
  -71.06 (Boston) with a sunrise altitude of -1 degree; twilight is between civil dawn and that
  angle. `is_night`, `is_dawn`, `is_dusk` derive from sun altitude.
- **Periodic work.** `calendar::once_every(d)` is true when `turn % d == 0`. Body updates use a
  helper `ticks_between(from, to, tick)` (`character_body.cpp`) that counts how many tick
  boundaries were crossed, so a single call can cover an arbitrary span of time.

**How to adapt for a modern-life real-time sim.** Keep one integer "sim second" as the base unit
and a fixed real-to-sim ratio that the player can change (pause, 1x, fast-forward). Use a real
Gregorian calendar with weekdays, since jobs, shops and school need them; CDDA's 4x91 scheme is a
simplification we do not need. Keep the `ticks_between` idea: every subsystem should accept a
`(from, to)` span and apply however many of its own ticks fall inside, which makes fast-forward,
off-screen catch-up and loading identical code paths. Keep "moves" only if we want speed
modifiers; otherwise a float `workRate` multiplied into seconds is simpler.

---

## 2. Needs

Main files: `src/character_body.cpp` (`update_body`, `update_stomach`, `update_bodytemp`),
`src/character_health.cpp` (`update_needs`, `calc_needs_rates`, `calc_sleep_recovery_rate`,
`check_needs_extremes`, stamina, healing), `src/consumption.cpp` (`metabolic_rate`),
`src/stomach.cpp`, `src/morale.cpp`, `src/game_constants.h`, `src/character.h`.

### 2.1 Update cadence (`Character::update_body(from, to)`)

| Cadence | Work |
|---|---|
| every turn | stamina regen (player only), oxygen, stomach bookkeeping |
| every 3 min | mana |
| every 5 min | `check_needs_extremes`, `update_needs`, `regen` (healing, pain decay), `mend`, weariness reduction |
| every 1 min | blood volume, heart rate, circulation; `update_mental_focus` (from `reset_stats`) |
| every 30 min | `update_health` |
| every 12 h | sleep-hours health bonus |
| every 24 h | daily sleep reset, cardio health, vitamin RDA check, `do_skill_rust`, calorie diary |
| per vitamin | one unit consumed every `rate` (15 min for most) |

### 2.2 Hunger, calories, weight

- Two separate things: a short-term **hunger** number (a feeling) and **stored calories**
  (body fat, the thing that kills you).
- `metabolic_rate_base()` = option `PLAYER_HUNGER_RATE` (1.0) passed through enchantments.
- `metabolic_rate()` multiplies that by a factor interpolated on effective hunger
  `(hunger + starvation) * 100 / max(50, speed)`: 1.0 at 300, 0.8 at 2000, 0.6 at 5000,
  0.5 at 8000. Starving bodies slow their burn.
- **BMR** (`Character::base_bmr`): Mifflin-St Jeor, male constant:
  `metabolic_rate_base * (10*kg + 6.25*height_cm - 5*age + 5)` kcal/day.
- `get_bmr() = base_bmr * ceil(clamp(average_activity, NO_EXERCISE, max_exertion))`.
  Activity levels (`game_constants.h`): SLEEP 0.85, NO 1, LIGHT 2, MODERATE 4, BRISK 6,
  ACTIVE 8, EXTRA 10. Note the `ceil`: any average above 1.0 bills as at least 2x.
- Every 5 minutes: hunger += `rates.hunger` (about 1, so 288 per day) and stored energy drops by
  `get_bmr() / 288` kcal. Storage is in calories (int), `stored_kcal = stored_calories / 1000`.
- `base_metabolic_rate = 2500` kcal/day (`itype.h`); legacy "nutr" unit = 2500/288 kcal.
- **Fat model.** `KCAL_PER_KG = 3500 * 2.20462 = 7716.17`.
  `bmi_fat = (stored_kcal / KCAL_PER_KG) / height_m^2`. `bmi_lean = 12 + STR` (shrinks when
  starving). `get_healthy_kcal() = floor(KCAL_PER_KG * 5 * height_m^2)` so healthy is fat-BMI 5.
  At 1.75 m that is about 118,000 kcal of reserve.
- Weight categories on fat-BMI: emaciated 1, underweight 2, normal 3, overweight 5, obese 10,
  very obese 15, morbidly obese 20. `has_calorie_deficit()` is fat-BMI < 3.
- Speed penalty (`kcal_speed_penalty`): interpolated on fat-BMI: 0 at 3, -25 at 2, -50 at 1,
  -90 at 0; none while kcal% > 0.95.
- Death: `stored_kcal <= 0`. Warning tiers on `kcal_percent`: < 0.8 low, < 0.5 malnutrition,
  < 0.25 emaciated, < 0.1 starving (message every 12 h).
- **Stomach and guts** (`stomach.cpp`). Two buffers. Per 30 min the stomach passes `capacity/6` of solids
  and 1/6 of its calories (floor `min_calories = 5000` cal, i.e. 5 kcal) into the guts. Guts absorb 5% of contents per half hour (times hunger rate), with a floor of
  `bmr/24` kcal. Water leaves the stomach at up to 250 ml per 5 minutes and goes straight to
  thirst. Stomach capacity is a volume (min 250 ml) and gives "full/engorged" states.
- **Hunger feeling** is recomputed from stomach fullness and time since last meal
  (`just_ate` < 15 min, `recently_ate` < 3 h). Effects (one at a time, 24 h permanent, swapped
  as state changes): `hunger_engorged`, `hunger_full`, `hunger_satisfied`, `hunger_blank`,
  `hunger_hungry`, `hunger_very_hungry`, `hunger_famished`, `hunger_near_starving`,
  `hunger_starving`. The table differs when in calorie deficit (hungry sooner).
  Hunger number snaps: -61 engorged, -21 full, -1 satisfied, 100 or 300 when empty.

### 2.3 Thirst

- +`PLAYER_THIRST_RATE` (1.0) per 5 minutes awake, so 288 per day; halved asleep.
- Drinking: `thirst -= digested_water_ml / 5`. One thirst point is therefore 5 ml and the daily
  requirement is 1.44 L.
- Display thresholds (`display.cpp`): > 40 thirsty, > 80 very thirsty, > 240 dehydrated,
  > 520 parched; below 0 slaked, < -20 hydrated, < -60 turgid.
- Danger: warnings from 600 if stomach or guts hold no water, 800, 1000; death at 1200.
- Auto-drink during long activities triggers at thirst > 130.

### 2.4 Sleepiness (fatigue), sleep quality, deprivation

- Awake: +`PLAYER_SLEEPINESS_RATE` (1.0) per 5 minutes, capped at 1050. Sixteen waking hours
  gives 192.
- Levels (`sleepiness_levels`, `character.h`): TIRED 191, DEAD_TIRED 383, EXHAUSTED 575,
  MASSIVE_SLEEPINESS 1000.
- Asleep (`calc_sleep_recovery_rate`): recovery per 5-min tick =
  `1 + 1/(25 - sleep_intensity) - pain/60 - 0.05 * (main body parts at or below COLD)`.
  Sleep effect intensity climbs to 24, so recovery ramps from about 1.04 to 2.0 per tick.
  Halved by `disrupted_sleep` or recent coughing, x0.8 with melatonin. Hunger and thirst
  advance at half rate while asleep. Wake when sleepiness would go below -20.
- **Falling asleep** (`Character::can_sleep`): score = comfort at tile, -4 if ... (a penalty
  branch), plus enchantment `SLEEPY`, minus `(192 - sleepiness)/4` if not tired or plus
  `(sleepiness - 190)/16` if tired, minus 2x stimulant level, plus `rng(-8, 8)`; sleep if > 0.
  The `ACT_TRY_SLEEP` activity retries this.
- **Comfort** (`sleep.h`): uncomfortable -7, neutral 0, slightly comfortable 3, sleep aid 4,
  comfortable 5, very comfortable 10. Furniture supplies `comfort` and `floor_bedding_warmth`
  (bed: comfort 5, warmth 1000; sofa: comfort 4, warmth 500).
- **Sleep deprivation** is a second counter in roughly minutes. Awake: += 5 per sleepiness point
  gained (about 1 per minute). Asleep: -= `rest_modifier * recovered * 2`, where rest_modifier
  starts at 1, x2 / x2.5 / x3 for slightly comfortable / comfortable / very comfortable,
  then +2 if sleepiness < DEAD_TIRED or -2 (min 1) if >= EXHAUSTED.
  Thresholds: HARMLESS 2 days (2880), MINOR 4 d, SERIOUS 7 d, MAJOR 10 d, MASSIVE 14 d.
  Hourly consequences by tier: +1 / +5 / +10 sleepiness and chance of daily-health loss.
- **Penalties.** At DEAD_TIRED and above the `lack_sleep` effect is applied every 30 minutes
  (speed -5, STR -1, DEX -1, INT -2, PER -2). Microsleeps: 1 in (100 + INT) per check at
  EXHAUSTED, 1 in (50 + INT) at 700+. Forced sleep at 1000.
- Waking causes (`player_hardcoded_effects.cpp`, `eff_fun_sleep`): ambient light above a
  tiredness-scaled threshold, noise, body part temperature beyond very cold/very hot.
- Health link: sleeping 6+ continuous hours doubles the 12-hourly "hours slept" health bonus.

### 2.5 Stamina and cardio

- `get_stamina_max() = PLAYER_MAX_STAMINA_BASE (3500) + PLAYER_CARDIOFIT_STAMINA_SCALING (5) * cardiofit`.
  `base_cardio_acc = 1000`; cardiofit = cardio_acc x (1 + athletics/100 + lifestyle/1000, negative
  lifestyle doubled). Typical max is 8,500.
- Regen per turn: `PLAYER_BASE_STAMINA_REGEN_RATE (20) * cardiofit / cardio_acc_base`, x0.1 when
  `winded`, + `min(5, stim/15)` for stimulants; depressants subtract proportionally to fullness.
- Burn when moving: `moves * (PLAYER_BASE_STAMINA_BURN_RATE (15) + overburden%) / 100`, times
  the move mode multiplier (walk/run/crouch defined in JSON).
- Dropping below 1/2 max at least once a day avoids a -4 daily health penalty; crossing below 1/4
  gives +1 daily health, up to 5 times a day. Stamina below 1/3 pauses long activities.
- **Weariness** (long-term exertion): tracker accumulates kcal burned above baseline.
  Threshold = `base_bmr * WEARY_BMR_MULT (0.54)`, reduced 1% per 14 sleepiness above 150,
  +/-1% per 2 morale. Each level needs `WEARY_THRESH_SCALING (0.75)` of the previous.
  Level 0..5 caps the allowed exertion at EXTRA/ACTIVE/BRISK/MODERATE/LIGHT/NO; work above the
  cap is slowed by `max/level` (`exertion_adjusted_move_multiplier`).

### 2.6 Body temperature

- Per body part: `temp_cur` drifts toward `temp_conv` (the equilibrium for current conditions).
  Convergence factor per turn is `1 - exp(-0.002)`, a 30-minute half-life.
- Scale (`weather.h`): FREEZING 28 C, VERY_COLD 31, COLD 34, NORM 37, HOT 40, VERY_HOT 43,
  SCORCHING 46. Effects `cold` and `hot` get intensity 1 to 3 from those bands, per body part.
- Inputs to `temp_conv`: ambient temperature versus a comfort point (19 C naked awake, 31 C
  asleep), wind chill, clothing warmth, wetness, hunger (`4C * min(metabolic_rate, 1) - 4C`),
  sleepiness, fat-BMI bonus, nearby fire, sunlight (+3 C outdoors), bedding warmth while lying,
  illness (flu +3 C head, cold -1.5 C), climate control.
- Rule-of-thumb table in the source: warmth 0 is comfortable at 19 C, each 10 warmth shifts the
  comfortable temperature down 6 C.

### 2.7 Morale and focus

- `player_morale` holds a list of morale points `{type, item?, bonus, age, duration, decay_start}`.
- A point's value is full until `decay_start`, then falls logarithmically to zero at `duration`.
- Adding to an existing point of the same sign combines as `sqrt(old^2 + new^2)`, clamped to
  `max_bonus`. Capped types add linearly up to the cap instead.
- Total level = `sqrt(sum of positive^2) - sqrt(sum of negative^2)`. Many small pleasures do not
  stack linearly; one big thing dominates.
- Trait multipliers `(good, bad)`: optimist (1.2, 0.8), bad temper (0.8, 1.2), numb 0.25 both.
- **Focus** (`calc_focus_equilibrium`): start 100; add morale minus perceived pain in the range
  -99..+50 one-for-one; above 50 each further +50 focus costs double the morale of the previous
  block; clamp 1..400. Reading something you can learn from costs -50.
  Each minute `focus_pool += 10 * (equilibrium - focus)`, so focus drifts 10% of the gap per
  minute. Practising a skill drains the pool (section 6).
- Crafting needs morale >= -50; low morale slows crafting (section 5).

### 2.8 Lifestyle ("health")

- Hidden long-term stat. `daily_health` accumulates in [-200, 200] during the day from food
  `healthy` values, vitamins, sleep and exercise. Once a day it is added to a tally; one seventh of
  the tally moves into `lifestyle`. Category bounds: very bad -100, bad -50, fine -10, good 10,
  very good 50. Lifestyle scales healing, cardio and disease resistance.

**How to adapt for a modern-life real-time sim.** The split between a fast "feeling" and a slow
"reserve" is the main idea to keep: hunger feeling vs body fat, sleepiness vs sleep debt,
stamina vs weariness, daily health vs lifestyle. For a life sim, shift emphasis: starvation death
is irrelevant, but weight drift, sleep debt and lifestyle are the long game. Keep the 5-minute need
tick and the per-need `rate` struct so traits, illness and activities can multiply rates. Keep the
stomach buffer so meals have a lasting effect and so "ate recently" logic works. Replace the
single thirst and sleepiness numbers with the same units (5 ml per point; 1 point per 5 minutes)
because they make tuning legible. Add needs CDDA lacks: bladder, hygiene, social contact, fun.
Model them the same way (rate struct + thresholds + named effects). Morale's root-sum-square
combination is worth copying as a design: it prevents stacking trivial bonuses.

---

## 3. Activities

Files: `src/player_activity.h/.cpp`, `src/activity_actor.h`, `src/activity_actor_definitions.h`,
`src/activity_actor.cpp`, `src/activity_type.h/.cpp`, `data/json/player_activities.json`
(138 activity types), `doc/PLAYER_ACTIVITY.md`, `src/character.cpp` (`assign_activity`,
`cancel_activity`, `resume_backlog_activity`, `process_activity`).

- **Two layers.** `activity_type` is static JSON data per kind of activity.
  `player_activity` is the running instance. Newer activities own an `activity_actor`
  (polymorphic, clonable) that holds all state; older ones use generic fields on
  `player_activity` (`index`, `position`, `values`, `str_values`, `targets`, `coords`, `placement`).
- **activity_type fields:** `verb`, `activity_level` (exertion constant, drives calorie burn),
  `based_on` (`time` | `speed` | `neither`), `interruptable`, `interruptable_with_kb`,
  `can_resume`, `rooted`, `refuel_fires`, `auto_needs`, `multi_activity`,
  `ignored_distractions`, `completion_eoc`, `do_turn_eoc`.
  Examples: reading is `speed`-based with `auto_needs`; waiting is `time`-based and not
  resumable; crafting is `neither` (the actor measures its own progress).
- **Actor interface:** `start(act, who)`, `do_turn(act, who)`, `finish(act, who)`,
  `canceled(act, who)`, `can_resume_with_internal(other, who)`,
  `set_resume_values_internal(other, who)`, `get_type()`, `serialize`, and a static
  deserialize registered in a map keyed by activity id.
- **Per-turn loop** (`Character::process_activity`): while the character has moves and an
  activity, call `player_activity::do_turn`. That function:
  1. refuels fire if allowed;
  2. every 2 minutes, if `auto_needs`, eats when stomach <= 1/4 full and kcal% < 0.95, drinks when
     thirst > 130; the time taken is added to `moves_left` and `moves_total`;
  3. decrements `moves_left`: `time` mode subtracts 100 per turn regardless of speed; `speed` mode
     subtracts the character's available moves; both are scaled by the weariness multiplier;
  4. sets the character's activity level for calorie accounting;
  5. runs `do_turn_eoc`, then the actor's `do_turn`;
  6. if stamina fell and is below 1/3 max, offers a break and queues a wait-for-stamina activity
     with `auto_resume`;
  7. when `moves_left <= 0`, calls `finish`, which must call `set_to_null()`.
- **Interruption.** `distraction_type` (`enums.h`): noise, pain, attacked, hostile_spotted_far,
  hostile_spotted_near, talked_to, asthma, motion_alarm, weather_change, portal_storm_popup, eoc,
  dangerous_field, hunger, thirst, temperature, mutation, oxygen, withdrawal,
  craft_step_complete. Each running activity has a set of ignored distractions; the player can
  choose "ignore this kind from now on" when prompted, and resuming clears the set.
- **Cancel and resume.** `cancel_activity` calls `canceled` (not `finish`). If the type allows
  resuming, a copy goes to the front of `Character::backlog`. Assigning a new activity checks
  `backlog.front().can_resume_with(new)`; if it matches (same type and actor-defined identity,
  for example same book or same in-progress craft item) the old instance is restored and the new
  one discarded. Backlog entries flagged `auto_resume` restart automatically when the
  interrupting activity ends.
- **Serialization** (`savegame_json.cpp`): `type`, `actor` (actor writes its own object),
  `moves_total`, `moves_left`, `interruptable`, `interruptable_with_kb`, `index`, `position`,
  `coords`, `coord_set`, `name`, `targets` (item locations), `placement`, `relative_placement`,
  `values`, `str_values`, `auto_resume`, `monsters`. Ignored distractions are not saved.
  Coordinates must be absolute because NPCs run activities outside the player's frame.
- **Progress stored in the world, not the activity.** A craft in progress is a real item with
  `item_counter` 0..10,000,000 (section 5). The activity can vanish and the work survives.
- **Multi-activities** (`ACT_MULTIPLE_*`, `ACT_MOVE_LOOT`): zone-driven loops that pick the
  next job site, path there, spawn the concrete sub-activity, and repeat until nothing is left.
  NPC work uses these with a per-NPC priority table (section 8).

**How to adapt for a modern-life real-time sim.** This model transfers almost unchanged and should
be the backbone: everything a person does for longer than an instant is an activity with a type
record (exertion, interruptible, resumable, needs-autopilot) and an instance record (state,
remaining work). Make the instance a plain serializable object plus a handler looked up by type
id, which is what the actor registry does. Keep the backlog stack so a phone call can interrupt
cooking and cooking resumes. Replace the combat-flavoured distraction list with life events:
doorbell, phone, hunger, bladder, child crying, smoke alarm, appointment due. Keep progress on
world objects (half-cooked meal, half-written report) rather than on the activity.

---

## 4. Items and containers

Files: `src/item.h/.cpp`, `src/itype.h`, `src/item_pocket.h/.cpp`, `src/item_contents.*`,
`src/item_degrade.cpp` (rot and temperature), `src/units.h`, `src/material.*`,
`doc/JSON/ITEM.md`, `data/json/items/**`.

- **Type vs instance.** `itype` is the immutable definition loaded from JSON; optional "slots"
  add behaviour (`islot_comestible`, `islot_tool`, `islot_armor`, `islot_book`, ...). In current
  data an item is `"type": "ITEM"` with `"subtypes": ["COMESTIBLE"]` etc.
  `item` is the instance: type id, charges, damage, flags, variables, contents.
- **Instance fields saved** (`item::io` keys): `typeid`, `charges`, `energy`, `burnt`, `bday`,
  `owner`, `old_owner`, `damaged`, `degradation`, `active`, `is_favorite`, `item_counter`,
  `wetness`, `rot`, `last_temp_check`, `specific_energy`, `temperature`, `faults`, `item_tags`,
  `components`, `item_vars`, `craft_data`, `variant`, `link_data`, `relic_data`, plus `contents`.
- **Units** (`units.h`, all strongly typed integers): volume in ml (`_ml`, `_liter`), mass in mg
  (`_milligram`, `_gram`, `_kilogram`), length in mm, energy in mJ (`_J`, `_kJ`), power in mW
  (`_W`, `_kW`), money in cents (`_cent`, `_USD`), temperature in kelvin, angle, and digital
  storage (`_KB`.. `_TB`). JSON uses strings such as `"500 ml"`, `"156 g"`, `"42 W"`.
- **Stacking.** Count-by-charges items (liquids, ammo, many foods) are one object with a
  `charges` number; `stack_size` in the type says how many charges fit one unit of volume.
  Other items are separate objects that display as a stack when identical. On merge, the more
  rotten value wins (`item.cpp:586`).
- **Limits.** `MAX_ITEM_IN_SQUARE = 4096`; furniture has `max_volume`; `PICKUP_RANGE = 6`.

### 4.1 Pockets (`pocket_data`, `item_pocket.cpp`)

Each item type has a list of pockets. Fields and defaults:

| Field | Meaning | Default |
|---|---|---|
| `pocket_type` | CONTAINER, MAGAZINE, MAGAZINE_WELL, MOD, CORPSE, SOFTWARE, E_FILE_STORAGE, CABLE, MIGRATION, EBOOK | CONTAINER |
| `max_contains_volume` | total volume | effectively unlimited (200,000 L) |
| `max_contains_weight` | total mass | 2,000,000 kg |
| `min_item_volume`, `max_item_volume` | per-item size gate (opening size) | 0 / none |
| `max_item_length`, `min_item_length` | longest side gate | derived / 0 |
| `rigid` | if false, the container's own volume grows with contents | false |
| `watertight`, `airtight` | may hold liquid / gas | false |
| `open_container` | spills if moved while holding liquid | false |
| `spoil_multiplier` | multiplies rot rate of contents (0 = never rots, e.g. sealed can) | 1.0 |
| `weight_multiplier`, `volume_multiplier` | contents count for less (e.g. holsters, hammerspace) | 1.0 |
| `insulation` | slows heat exchange | 1.0 |
| `moves` | cost to take one item out | 100 |
| `sealed_data.spoil_multiplier` | rot multiplier while factory seal intact | 1.0 |
| `flag_restriction`, `item_restriction`, `material_restriction`, `ammo_restriction` | whitelists | none |
| `holster`, `ablative`, `fire_protection`, `transparent`, `forbidden` | special behaviour | false |
| `magazine_well` | volume of an item that can stick out without counting | 0 |
| `extra_encumbrance`, `volume_encumber_modifier`, `ripoff`, `activity_noise` | worn-container tuning | 0 / 1 / 0 |

Insert check returns a reason code (`contain_code`): SUCCESS, ERR_MOD, ERR_LIQUID, ERR_GAS,
ERR_TOO_BIG, ERR_TOO_HEAVY, ERR_TOO_SMALL, ERR_NO_SPACE, ERR_CANNOT_SUPPORT, ERR_FLAG, ERR_AMMO.
Players can set per-pocket priority, item/category whitelist and blacklist, and "do not unload".

### 4.2 Rot and item temperature (`item_degrade.cpp`)

- `item.rot` is a duration; the type's `spoils_in` is shelf life. `relative_rot = rot / spoils`.
  Rotten at >= 1.0; non-corpse items are deleted ("rotten away") beyond 2.0.
- **Rot rate** (`calc_hourly_rotpoints_at_temp`), in rot-seconds per hour:
  - at or below 0 C: 0;
  - 0 C to 38 F (3.3 C): linear ramp from 0 up to the curve value;
  - 38 F to 105 F: `3600 * 2^((T_F - 65) / 16)`. So 65 F (18.3 C) is real time, and the rate
    doubles every 16 F (8.9 C);
  - above 105 F (40.6 C): constant, about 20,365 per hour (5.66x).
  - At fridge temperature (37 F) the multiplier is about 0.25 to 0.3, so shelf life is 3 to 4x.
- **Modifiers** (`calc_rot`): pocket `spoil_modifier`; FROZEN flag = no rot; MUSHY (was frozen)
  x3; IRRADIATED x0.25; field-dressed corpse x0.75; COLD flag caps effective temperature at
  fridge temperature.
- **Named temperatures** (`game_constants.h`): hot 100 F, normal 70 F, fridge 37 F, cold 40 F,
  freezer -5 C, freezing 0 C, boiling 100 C.
- **Storage flags** (`temperature_flag`): NORMAL, HEATER (at least 70 F), FRIDGE (at most 37 F),
  FREEZER (at most -5 C), ROOT_CELLAR (regional base temperature). Set by the furniture or
  appliance the item sits in.
- **Processing** (`process_temperature_rot`): lazy. Each item stores `last_temp_check`. Nothing
  happens if less than 10 minutes passed. If more than an hour passed, it steps in 1-hour chunks
  using the weather generator's historical temperature for that time and place, applying both heat
  exchange and rot per chunk (heat exchange only for the most recent 2 days). Carried items get
  +5 F and 1.5x insulation.
- **Heat model:** item stores `specific_energy` (J/g). Uses specific heat for solid and liquid
  phases and latent heat of fusion (water defaults 2.108, 4.186, 333 J/g). Newtonian cooling with
  a conductivity term scaled by surface area and insulation. Crossing the freezing point sets
  FROZEN; thawing sets MUSHY for foods that do not freeze well. Hot/cold states are flags derived
  from temperature (HOT, COLD, FROZEN).

### 4.3 Comestible fields (`islot_comestible`, `doc/JSON/ITEM.md`)

`comestible_type` (FOOD, DRINK, MED), `calories`, `quench`, `fun` (morale on eating), `healthy`,
`spoils_in`, `vitamins` (pairs of id and units), `stim`, `sleepiness_mod`, `addiction_type` and
potency, `parasites`, `contamination` (disease id to chance), `charges`, `stack_size`, `container`
(default packaging), `cooks_like`, `smoking_result`, `freezing_point`, `monotony_penalty`,
`petfood`, `consumption_effect_on_conditions`, `tool` (needed to consume), plus flags such as
`EATEN_HOT`, `EATEN_COLD`, `FREEZERBURN`, `RAW`, `NUTRIENT_OVERRIDE`.
Nutrition of crafted food is normally computed from its stored `components`, not the static
value, so a sandwich made with better bread is more nutritious.

**Materials** (`material.cpp`): each has density, resistances, `specific_heat_liquid/solid`,
`latent_heat`, freezing point, edible/rotting flags, burn data, repair item. Items list one or
more materials with `portion` weights.

**How to adapt for a modern-life real-time sim.** Adopt typed units from day one (ml, g, mm, W,
cents) and string-parsed data. Use type/instance separation and nested pockets; a fridge, a
lunchbox, a handbag and a car boot are all pockets with volume, weight and opening-size limits.
Keep `spoil_multiplier` and the storage temperature flag: they give fridges, freezers and sealed
packaging real consequences cheaply. Keep lazy rot (timestamp + catch-up) because a house holds
hundreds of items and almost none are being looked at. The full thermodynamic item temperature is
probably more than we need; a three-state hot/ambient/cold/frozen model with time constants per
container would serve cooking and leftovers. Add modern fields CDDA lacks: brand, price history,
expiry date printed on packaging (visible) versus true rot (hidden), ownership and receipts.

---

## 5. Crafting

Files: `src/recipe.h/.cpp`, `src/recipe_dictionary.*`, `src/crafting.cpp`, `src/requirements.*`,
`src/activity_actor.cpp` (`craft_activity_actor::do_turn`), `src/proficiency.*`,
`doc/JSON/ITEM_CRAFT_AND_DISASSEMBLY.md`, `data/json/recipes/**`, `data/json/requirements/**`.

- **Recipe JSON fields:** `result`, `id_suffix`, `category`, `subcategory`, `activity_level`
  (mandatory), `skill_used`, `difficulty` (0 to 10), `skills_required` (secondary skills),
  `time`, `autolearn` (bool or skill levels), `book_learn`, `decomp_learn`, `never_learn`,
  `qualities` (`{id, level}`), `tools`, `components`, `using` (shared requirement ids with a
  multiplier), `proficiencies`, `batch_time_factors`, `byproducts` / `byproduct_group`,
  `charges`, `result_mult`, `container`, `sealed`, `flags`, `reversible`, `result_eocs`,
  `morale_modifier`, `character_requirements`, `steps` (multi-step recipes with per-step time,
  proficiencies and `attention`), and blueprint fields for base building. Types: normal recipe,
  uncraft, practice (`practice_data`), nested category.
- **Requirements** (`requirement_data`): three lists, each a list of alternative groups
  (AND of ORs):
  - `qualities`: abstract tool capabilities with a level, e.g. `CUT 2`, `COOK 1`. Not consumed.
  - `tools`: specific items with a charge cost, e.g. heat source using 3 units. `-1` = just present.
  - `components`: consumed items with a count.
  Entries tagged `LIST` reference another requirement by id and scale it, which is how
  "any bread, 2 slices" or "any surface heat, 3 units" is shared across hundreds of recipes.
- **Inventory for crafting** is everything within `PICKUP_RANGE` (6 tiles) with a clear path,
  plus furniture and appliances that supply pseudo-tools (`crafting_pseudo_item`, appliance
  `pseudo_tools`): a counter supplies a flat surface, an oven supplies an oven tool and hotplate.
- **Time.** Base `time` (moves) x proficiency time multipliers (product over missing
  proficiencies; each lists `time_multiplier`). Then divided by the crafting speed multiplier:
  `morale x lighting x limb score x pain x workbench x enchantments`.
  - Morale: at morale >= 0 it is 1. Below, `1 / (1 + m * |morale| / 50)` where m is
    `max(1, 2 * difficulty / skill)` multiplied across required skills. Stops below 0.2.
  - Workbench: furniture `workbench: { multiplier, mass, volume }` (table 1.1, workbench 1.2);
    penalty if the project exceeds the allowed mass or volume. Bare hands/ground is worse.
  - Assistants: one helper x0.75, two or more x0.60, never below the time for one unit.
- **Batch** (`batch_savings::apply`): either linear (a fixed setup `offset` paid once per
  `max_batch`) or logistic (`rscale` = maximum fractional saving, `rsize` = batch size where the
  saving saturates). Item k of a batch costs `time * (1 - rscale * logistic(k))`.
- **Progress.** Starting a craft consumes components into an in-progress craft item. Its
  `item_counter` runs 0 to 10,000,000. Each turn: `delta = spent_moves * base_time / current_time`.
  Tool charges are consumed proportionally at 5% steps. The craft item can be put down, stored
  and resumed later; it rots if its components do.
- **Skill practice.** One practice tick per second of nominal recipe time (ignoring
  proficiency slowdown), spread evenly; capped by the recipe's skill cap (difficulty-based, so
  trivial recipes stop teaching). Helpers get half ticks if qualified, a tenth if just watching.
- **Proficiency practice.** Every 5% of progress grants 1/20 of the craft's nominal time as
  practice time toward each listed proficiency.
- **Success and failure** (`recipe_success_roll_data`):
  - Skill average: primary skill weighted double against secondaries; helpers add in
    root-sum-square fashion.
  - Difficulty: `(2*d^2 + sum(secondary^2)) / (2*d + sum(secondary))`, then +1.
  - Roll: normal distribution centred on the skill average. Std dev starts at 2, grows by
    (difficulty - skill)/3 when under-skilled, shrinks by up to 1 when over-skilled, min 1.
  - `crafting_success_roll = max(roll - difficulty, 0)` sets the **next failure point**: the
    craft proceeds that fraction further before a mishap. A roll >= 1 means no mishap.
  - At a failure point (`handle_craft_failure`): the craft is flagged to receive a defect on
    completion, and a second, easier roll (difficulty x0.25, std dev x0.5) decides per component
    whether it is destroyed, up to 75% of components (min 1). Progress is also set back.
    If all components are lost the craft is destroyed.
  - Missing proficiencies add `skill_penalty` to effective difficulty.
- **Result.** Result items remember their `components` (for nutrition, disassembly, rot
  inheritance: result rot starts from the worst component's relative rot).

**How to adapt for a modern-life real-time sim.** Use the AND-of-ORs requirement structure and
shared requirement lists; they are what make a large recipe set maintainable. Qualities map well
to modern life (cut, boil, bake, blend, screwdriver, sew). Appliances supplying pseudo-tools is
the right model for kitchens. Keep the craft-in-progress item so cooking can be interrupted and
food can burn or go cold. Replace "destroy components" failure with graded outcomes
(burnt, bland, perfect) driven by the same normal roll; quality tiers matter more than loss in a
life sim. Keep time = base x proficiency x conditions, and batch savings for meal prep.

---

## 6. Skills and proficiencies

Files: `src/skill.h/.cpp` (`SkillLevel`), `src/character.cpp` (`Character::practice`,
`do_skill_rust`), `src/character_health.cpp` (focus), `src/proficiency.*`,
`doc/JSON/PROFICIENCY.md`.

- **Two tracks per skill.** Practical (`_level`, `_exercise`) and theoretical
  (`_knowledgeLevel`, `_knowledgeExperience`). Books and teaching raise knowledge; doing raises
  both. `MAX_SKILL = 10`.
- **XP to next level:** `10,000 * (level + 1)^2` raw units for both tracks
  (level 0 to 1: 10,000; 4 to 5: 250,000; 9 to 10: 1,000,000).
- **Practice** (`Character::practice(skill, amount, cap)`):
  `xp = min(1000, amount) * effective_focus/100 * 100`. At focus 100 one tick is 100 xp, so
  level 0 to 1 takes 100 ticks (100 seconds of level-appropriate crafting).
  No gain while asleep or when level > cap. Then `SkillLevel::train`:
  - catch-up modifier `1 + (2*INT + PER)/24` (2.0 for average stats) applies when knowledge
    exceeds practice, and is further multiplied by `knowledge_level / practical_level`;
  - knowledge modifier `1 + INT/40`; knowledge gain is capped at 0.9x the practical gain;
  - all scaled by option `SKILL_TRAINING_SPEED`.
- **Focus drain:** each practice call removes `max(pool/100, amount)` from the focus pool,
  applied as `drain^2 / 1000` when drain < 1000 (gentle near zero). Focus recovers toward its
  morale-driven equilibrium at 10% of the gap per minute. Net effect: learning in a good mood is
  up to 4x faster, and grinding one thing lowers the rate.
- **Book learning** (`knowledge_train`): gain x `2 / (gap + 1)` where gap = knowledge level
  minus practical level (min 1). Theory far ahead of practice is slow to extend. For teachers the
  gap is teacher level minus student level.
- **Rust** (`SkillLevel::rust`, run every 24 h): no rust within 24 h of last practice or at max
  level. Rust removes practical XP only; knowledge is untouched, so rusty skills re-learn at the
  catch-up rate. Daily amount = `(level+1)^2 * 16 * multiplier / max(0.04, sqrt(accumulated /
  level_xp))`: starts near 4% of a level per day and slows as rust accumulates; stops at 3 levels
  of accumulated rust. Trait-based resistance scales it.
- **Proficiencies** (`proficiency.cpp`): boolean, learned by accumulating practice time.
  JSON: `time_to_learn`, `default_time_multiplier`, `default_skill_penalty`, `can_learn`,
  `required_proficiencies` (prerequisite tree), `ignore_focus`, `category`.
  Recipes list `{proficiency, required?, time_multiplier, skill_penalty, learning_time_multiplier}`.
  Not having one multiplies time and adds difficulty; partial progress is stored per proficiency
  as `practiced` duration. Books can mitigate part of the penalty. Option
  `PROFICIENCY_TRAINING_SPEED` scales `time_to_learn`.

**How to adapt for a modern-life real-time sim.** The knowledge/practice split is the best idea
here for a life sim: school, courses and videos raise theory; jobs and hobbies raise practice;
rust hits practice only. Keep quadratic level costs. Keep proficiencies as the fine-grained
layer under ten or so broad skills ("knife skills", "bread baking", "spreadsheet formulas",
"driving a manual"), each a time-to-learn with prerequisites and concrete time/quality effects on
recipes and job tasks. Tie learning rate to a focus stat driven by mood, sleep and pain.

---

## 7. Furniture, terrain, appliances, power

Files: `src/mapdata.h/.cpp` (`map_data_common_t`, `ter_t`, `furn_t`), `src/iexamine.cpp`,
`src/iexamine_actors.cpp`, `src/veh_appliance.cpp`, `src/vehicle.cpp` (`power_parts`),
`doc/JSON/JSON_FLAGS.md`, `doc/JSON/EXAMINE.md`, `doc/JSON/MAP_SMASHING.md`,
`data/json/furniture_and_terrain/**`.

- **Layers per tile:** terrain (exactly one), furniture (zero or one), trap, field (gas, fire,
  liquid film), item pile, radiation, and vehicle parts overlapping tiles.
- **Common JSON fields:** `id`, `name`, `symbol`, `color`, `looks_like`, `flags`,
  `move_cost` (terrain; 2 = normal, 0 = impassable) or `move_cost_mod` (furniture, added),
  `coverage` (percent cover/line-of-sight block), `comfort`, `floor_bedding_warmth`,
  `light_emitted`, `emissions`, `examine_action`, `bash`, `deconstruct`, `connect_groups` /
  `connects_to` / `rotates_to` (auto-tiling), `max_volume` (item capacity).
- **Terrain only:** `open` / `close` (door state swap), `roof`, `trap`, `heat_radiation`,
  `transforms_into`.
- **Furniture only:** `required_str` (to drag; -1 = fixed), `mass`, `crafting_pseudo_item`,
  `workbench { multiplier, mass, volume }`, `keg_capacity`, `plant_data`, `deployed_item`,
  `bonus_fire_warmth_feet`, `fall_damage_reduction`, `liquid_source`.
- **Useful flags:** TRANSPARENT, INDOORS, FLAT, FLAT_SURF, CONTAINER, PLACE_ITEM, NOITEM, SEALED,
  DOOR, WINDOW, LOCKED, MOUNTABLE, CAN_SIT, SHORT, BLOCKSDOOR, FLAMMABLE (+_ASH, _HARD),
  LIQUIDCONT, SUPPORTS_ROOF, COLLAPSES, BLOCK_WIND, EASY_DECONSTRUCT, FRIDGE/FREEZER (on
  appliance parts), WORKBENCH.
- **bash:** `str_min` (below this nothing happens), `str_max` (at or above always breaks; between
  is a linear chance), optional `str_min_blocked/_supported`, `sound`, `sound_fail`, `ter_set` or
  `furn_set` (what it becomes), `items` (drop list with `count`, `charges`, `prob`, or group),
  `hit_field`, `destroyed_field`.
- **deconstruct:** `items` (exact returns), `ter_set` / `furn_set`, optional skill requirement.
  Needs tools; `EASY_DECONSTRUCT` needs none.
- **Examine actions.** `examine_action` names a hardcoded function in `iexamine` or a JSON
  actor object, or a list mixing both. Hardcoded names listed in the doc include `none`,
  `workbench`, `water_source`, `finite_water_source`, `gaspump`, `safe`, `locked_object`,
  `elevator`, `bulletin_board`, `slot_machine`, `autodoc`, `aggie_plant`, `harvest_plant_ex`,
  `dirtmound`, `fswitch`, `controls_gate`, `recycle_compactor`, `rubble`, `shelter`,
  `portable_structure`. JSON actors: `appliance_convert`, `cardreader`, `effect_on_condition`,
  `mortar`. The `effect_on_condition` actor is the general escape hatch: run scripted effects.
- **Appliances.** An appliance is a one-tile vehicle made of a single `vehicle_part` with the
  `APPLIANCE` flag. Deploying the item form places it (`place_appliance`) and merges adjacent
  appliances and wall wiring into one power grid (`merge_appliance_into_grid`). Old static
  furniture (`f_fridge`, `f_oven`) is decorative storage until deconstructed into the item and
  redeployed, or converted by the `appliance_convert` examine actor.
- **Power** (`vehicle::power_parts`, every turn): sum `epower` of all enabled parts (negative =
  consumer, positive = generator such as solar or alternators), convert watts over one turn to
  battery kJ with probabilistic rounding (`power_to_energy_bat`), then charge or discharge
  batteries across the whole connected graph (`search_connected_vehicles` follows cables with a
  loss factor). On deficit, all `ENABLED_DRAINS_EPOWER` consumers are switched off and marked
  `power_disabled`. There is no voltage/current model; it is an energy ledger.
- **Fridge behaviour.** A part with `FRIDGE` (or `FREEZER`) that is enabled and powered gives the
  items in its cargo the corresponding `temperature_flag` (section 4.2).

**How to adapt for a modern-life real-time sim.** Keep terrain + furniture + items as separate
layers with flags; it is easy to author and query ("find nearest CAN_SIT", "is INDOORS").
Make every interactive object an appliance-style entity from the start: has storage pockets,
power draw in watts, on/off state, provides pseudo-tools, and has a list of interactions
(data-driven actions instead of hardcoded examine functions). Keep the energy-ledger power model
and add a utility meter and bill, plus water and gas as parallel ledgers. Bash/deconstruct become
break/repair/move/sell; keep the "what it becomes + what drops" structure for renovation.

---

## 8. NPCs

Files: `src/npc.h/.cpp`, `src/npcmove.cpp`, `src/character_oracle.cpp`, `src/behavior.*`,
`data/json/npcs/npc_behavior.json`, `src/npctalk.cpp`, `src/talker*.h`, `src/condition.cpp`,
`src/dialogue*.h`, `doc/JSON/NPCs.md`, `doc/JSON/EFFECT_ON_CONDITION.md`, `src/basecamp.*`,
`src/faction_camp.cpp`, `doc/JSON/BASECAMP.md`.

- **Same class as the player.** `npc` derives from `Character`, so needs, effects, skills,
  inventory and activities are shared code. Simplifications: NPCs have fixed stamina (10000) and
  cardio; option `NO_NPC_FOOD` and trait `NPC_STASIS` turn needs off for static NPCs.
- **Definition data.** `npc_class` (stats, skill bonuses, gear groups, traits, shopkeeper stock,
  `job_description`, `work_hours: [start, end]`) and `npc` instance templates (`class`,
  `attitude`, `mission`, `chat` = starting talk topic, `faction`, `mission_offered`).
- **Personality** (`npc_personality`): aggression, bravery, collector, altruism, each -10..10.
  **Opinion of the player** (`npc_opinion`): trust, fear, value, anger, owed.
- **Decision loop** (`npc::move`, once per turn while it has moves):
  1. Hard overrides first, in order: flee attitude, uninterruptible activity (surgery, spell),
     stasis, escaping dangerous fields/fire, escaping explosives, avoiding vehicles, asthma
     treatment, attack if there is a target and danger > 0, investigate sounds.
  2. Otherwise tick a JSON **behavior tree** rooted at `npc_decision`:
     `fallback[ npc_combat, npc_investigate, npc_priorities ]`.
     `npc_priorities` uses the `utility` strategy over: needs, duty, follow_embarked, follow,
     player_order, camp_work, return_to_camp, free_time. Each child has a `score` function; the
     highest scorer whose conditions hold wins.
     Node strategies: `fallback` (first that works), `sequential`, `utility` (best score).
     Nodes have `conditions` (predicate names) and either children or a `goal` string.
  3. **Goal commitment:** the chosen goal is remembered (`ai_cache.committed_goal`) and kept
     until it is satisfied or a different category outranks it, to stop flip-flopping.
  4. The goal maps to an `npc_action` (pause, sleep, pickup, heal, flee, melee, shoot,
     follow_player, goto position, investigate_sound, return_to_guard_pos, player_activity,
     worker_downtime, ...) which `execute_action` carries out.
- **Urgency scores** (`character_oracle.cpp`), all 0..1:
  thirst = thirst/1200; hunger = 1 - stored_kcal/healthy_kcal; sleepiness = sleepiness/1000;
  warmth = (37 C - coldest part) / 9 C. Fixed values: goto order 0.65, following 0.6,
  return to camp 0.5, on-shift duty about 0.45 baseline, camp work 0.4, free time 0.35.
  "Needs badly" predicates gate the need nodes: thirst > 520, hunger >= 300 with starvation,
  sleepiness >= TIRED (191).
- **Schedules.** Only a shift window exists: `npc_class.work_hours` (for example [9, 21] and a
  night class [21, 9]). `on_shift` feeds the duty node (hold post / return to post).
  `npc::reconcile_schedule` wakes NPCs at shift start and, for NPCs without food needs, sets
  sleepiness to TIRED when off shift so they go to bed. There is no general daily routine system.
- **Off-screen NPCs.** Outside the reality bubble an NPC is a record on the overmap that can
  move one overmap tile per 5 minutes (`time_between_npc_OM_moves`). On reload,
  `npc::on_load` replays body updates for up to 2 days of missed time in 30-minute, then 5-minute,
  then 1-turn steps.
- **Camp jobs.** `job_data` holds a priority (0 = off) per work activity:
  butcher, construction, vehicle repair, vehicle deconstruction, farm, chop trees, chop planks,
  fish, move loot (sort), disassemble. `npc_worker_downtime` covers idle behaviour. Zones mark
  where work and storage happen.
- **Camp missions** (`mission_kind`): abstracted off-screen jobs where the NPC disappears for a
  duration and returns with results: gather materials, firewood, menial sorting, cut logs,
  clearcut, foraging, trapping, hunting, crafting, upgrade/construct, fortifications, recruiting,
  scouting, combat patrol, plow/plant/harvest, survey.
  Cost model: work day = 10 h work + 8 h rest + 6 h idle (`basecamp.h`); long jobs convert
  work hours to calendar days. Food cost (`time_to_food`) =
  `2500/24 * (work_h*exertion + travel_h*4 + days*8*1 + days*6*0.85)` kcal, taken from a shared
  faction larder (`camp_food_supply`).
- **Dialogue.** `talk_topic` JSON objects: `id`, `dynamic_line` (text chosen by nested
  conditions: time of day, traits, variables, missions, random pick), `speaker_effect`, and
  `responses`. A response has `text`, optional `condition`, optional `trial`
  (LIE / PERSUADE / INTIMIDATE / SKILL_CHECK / CONDITION with `difficulty` as percent chance and
  `mod` terms that multiply opinion or personality values), then `success` and `failure`
  branches each with `topic`, `effect`, and `opinion` deltas.
  Both sides of a conversation are wrapped by a `talker` interface so the same conditions and
  effects work on player, NPC, monster, item, furniture or vehicle.
- **Effect-on-condition (EOC).** A general scripting unit: `condition`, `effect`,
  `false_effect`, optional `recurrence` (timer) or event trigger. Conditions and effects share
  the dialogue vocabulary (`u_has_trait`, `npc_has_effect`, `math` expressions, variables, give
  item, add effect, spawn, queue another EOC). Used for quests, scripted illness, world events.

**How to adapt for a modern-life real-time sim.** Share one Character class for player and NPCs
and keep the utility-scored behaviour tree with goal commitment; it already balances needs
against duty with simple numbers. The big gap to fill is schedules: build a proper routine layer
(weekly timetable of obligations such as job shift, school, appointments, each producing a duty
score that rises near start time) and let needs and leisure compete with it using the same
scoring. Keep the two fidelity levels: full simulation near the player, abstract "mission"
records with duration, calorie cost and outcome elsewhere, plus bounded catch-up on return.
Keep opinion as a small vector (trust, affection/value, fear, anger, debt) and extend it to
NPC-to-NPC pairs. If dialogue is generated by an LLM, keep the JSON condition/effect vocabulary as
the set of declared state changes the model may request, with trials as engine-side rolls.

---

## 9. Map and world generation

Files: `src/map_scale_constants.h`, `src/submap.h`, `src/map.*`, `src/mapbuffer.cpp`,
`src/overmap.*`, `src/overmap_city.cpp`, `src/overmapbuffer.*`, `src/mapgen.*`,
`doc/JSON/MAPGEN.md`, `doc/JSON/OVERMAP.md`, `doc/JSON/REGION_SETTINGS.md`,
`data/json/mapgen/**` (334 entries at top level), `data/json/mapgen_palettes/**`.

- **Hierarchy and sizes.**

| Level | Size | Constant |
|---|---|---|
| map square (tile) | about 1 m | |
| submap | 12 x 12 tiles | `SEEX = SEEY = 12` |
| overmap terrain (OMT) | 2 x 2 submaps = 24 x 24 tiles | |
| overmap | 180 x 180 OMTs | `OMAPX = 180` |
| z-levels | 21 (-10 .. +10) | `OVERMAP_DEPTH = 10`, `OVERMAP_HEIGHT = 10` |
| save segment | 32 x 32 OMTs per directory | `SEG_SIZE = 32` |
| reality bubble | 11 x 11 submaps = 132 x 132 tiles | `MAPSIZE = 11` |

- **Submap storage** (`maptile_soa`): parallel 12x12 arrays for terrain id, furniture id, light
  count, item list, field, trap, radiation; plus lists for spawns, vehicles, computers, partial
  constructions, an optional camp, `last_touched` time and a temperature modifier. A submap that
  is entirely one terrain is stored as "uniform" with no arrays.
- **Reality bubble.** Only the 11x11 submap window around the player is loaded into `map` and
  simulated per turn. `MAX_VIEW_DISTANCE = 60`. When the player crosses a submap boundary the
  window shifts: one edge is saved and dropped, the opposite edge is loaded or generated.
- **Catch-up on load** (`map::actualize`): uses `calendar::turn - submap.last_touched` to rot
  items, grow plants, fill rain collectors, decay fields, restock, and so on. This is the same
  lazy-timestamp idea as item rot.
- **Overmap.** Each OMT has an `overmap_terrain` id (with rotation suffix) that selects mapgen.
  Larger structures are `overmap_special` or `city_building` definitions: lists of OMT ids at
  relative offsets and z-levels, with connection points for roads and placement constraints
  (distance from city, city size range, allowed terrain).
- **City generation** (`overmap_city.cpp`): `region_settings_city` gives `city_size` 8,
  `city_spacing` 4, and weighted lists `houses`, `shops`, `parks`, plus `shop_radius` 30,
  `shop_sigma` 50, `park_radius` 20, `park_sigma` 80.
  - `place_cities`: pick centres, size = `rng(city_size - 1, max)`.
  - `build_city_street`: grow streets outward from the centre in a branching grid, shorter with
    distance.
  - `place_building`: for each lot beside a street compute
    `town_dist = 100 * distance / city_size`. Roll a normal around `shop_radius`; if it exceeds
    town_dist pick from shops, else roll around `park_radius` for a park, else a house. So the
    centre is commercial, the rim residential, with noisy boundaries.
- **Mapgen JSON.** An entry has `om_terrain` (one id, a list, or a 2D grid for multi-tile
  buildings), `weight` (choice among variants), and `object`:
  - `fill_ter`, `rows` (24 strings of 24 characters per OMT), `palettes`;
  - symbol maps `terrain`, `furniture`, `items` (item group + chance), `toilets`, `vehicles`,
    `monsters`, `npcs`, `signs`, `computers`, `liquids`, `fields`, `traps`, `nested`;
  - coordinate placers `place_loot`, `place_items`, `place_monsters`, `place_npcs`,
    `place_vehicles`, `place_nested` (with `x`, `y` as value or range, `chance`, `repeat`);
  - `set` (points, lines, squares), `rotation`, `predecessor_mapgen`, `flags`.
  A symbol may map to a single id, a weighted list (random pick per tile), or a `param`
  reference.
- **Palettes** are reusable symbol tables that can include other palettes and declare
  `parameters`: named random choices made once per building (for example carpet colour or
  bathroom floor type), so one house is internally consistent. Example house `house_01` uses a
  general domestic palette, a landscaping palette and a bathroom-floor palette, overrides a few
  symbols locally, and uses `place_nested` to drop one of eleven weighted 6x6 backyard chunks.
- **Nested mapgen** (`nested_mapgen_id`, `mapgensize`): small chunks (room contents, a car
  crash, a garden shed) placed inside a parent, optionally conditioned on neighbouring OMTs.
- **Item groups**: named weighted `collection` or `distribution` tables, nestable, with counts,
  charges, damage and container overrides. Furniture gets its contents from item groups keyed in
  the palette ("this symbol is a fridge and spawns from the fridge group at 70%").

**How to adapt for a modern-life real-time sim.** Keep the chunk hierarchy and the bubble: full
simulation in a window around the player, timestamps and catch-up elsewhere. For a modern city
the overmap layer should be authored or generated as lots with zoning (the shop/park/house radius
roll is a decent cheap start) but with stable addresses, ownership and businesses attached to
buildings. ASCII rows plus palettes is an efficient authoring format for interiors and works
well with LLM-assisted authoring because it is compact and visual; keep parameters for
per-building consistency and nested chunks for room variety. Item groups become "what is in a
typical student fridge" tables.

---

## 10. Health

Files: `src/bodypart.*`, `data/json/body_parts.json`, `src/effect.*`, `data/json/effects.json`,
`doc/JSON/EFFECTS_JSON.md`, `src/vitamin.*`, `data/json/vitamin.json`, `doc/JSON/VITAMIN.md`,
`src/character_health.cpp`, `src/suffer.cpp`, `src/player_hardcoded_effects.cpp`,
`doc/JSON/WOUNDS.md`, `src/disease.*`.

- **Body parts.** Main parts with HP: head, torso, arm_l, arm_r, leg_l, leg_r. Sub-parts
  (eyes, mouth, hands, feet) point to a `main_part` and share its HP. JSON fields: `base_hp`
  (60 for all main parts), `hit_size` (torso 36, arm/leg 13, head 4), `hit_difficulty`,
  `connected_to`, `drench_capacity`, `hot_morale_mod` / `cold_morale_mod`, `stat_hp_mods`,
  `is_limb`, `flags`, limb scores (manipulation, footing, vision, breathing...) that degrade with
  damage and encumbrance and feed movement, crafting speed and aim.
- **Max HP** (`calc_all_parts_hp`): `(base_hp + stat * per-part stat mods + health mod + fat
  modifier + additive enchantments) * (1 + multiplicative enchantments)`.
  Torso or head at 0 HP is death. Limbs at 0 are broken and need a splint and time to mend
  (`mend`, driven by a per-part healing counter).
- **Natural healing** (`healing_rate`, `regen`): base `PLAYER_HEALING_RATE = 0.0001` HP per turn.
  With default settings only the resting share heals:
  `rate = rest_quality * base * (1 + lifestyle/200)`. Per 5-minute tick that is 0.03 HP at
  rest quality 1, about 8.6 HP per part per day of perfect rest.
  `rest_quality`: asleep = 1 + bedding bonus; awake = 0.1 if activity <= light, +0.2 sitting or
  lying, +0.2 if no exercise; minus 0.1/0.2/0.3 at brisk/active/extra exertion; minus cold/heat
  morale penalties. Bandage and disinfectant effects add a per-part `HEAL_RATE` per day.
- **Pain.** Integer. `perceived_pain = max(pain - painkiller, 0)`. Stat penalties are linear:
  STR 0.005, DEX 0.0075, INT 0.01, PER 0.01 per pain point (options `PAIN_PENALTY_MOD_*`), plus
  a speed penalty. Decay each 5-minute tick: `-(0.2 + pain/50)` with random rounding.
  Painkiller level and stimulant level each decay by 1 per 5 minutes toward 0.
  Overdose deaths: stim > 250, stim < -200, painkiller > 240, drunk intensity > 4.
- **Effects** (`effect_type` JSON + `effect` instance):
  - Instance: type id, body part (or whole body), `duration`, `intensity`, `permanent`, start time,
    source. Each turn duration decreases by 1; removed at 0.
  - Type fields: `name` and `desc` arrays indexed by intensity, `rating` (good/bad/neutral/mixed),
    `max_intensity`, `max_duration`, `int_dur_factor` (intensity derived from remaining
    duration), `int_decay_step` / `int_decay_tick` / `int_decay_remove` (intensity drifts on a
    timer), `dur_add_perc` and `int_add_val` (what re-applying does), `resist_traits`,
    `resist_effects`, `immune_flags`, `removes_effects`, `blocks_effects`, apply/remove/decay
    messages, `flags`, `enchantments`, `vitamins`, `limb_score_mods`, `death_msg`.
  - `base_mods` and `scaling_mods`: maps of stat name to `[normal, resisted]` values; total =
    base + scaling * (intensity - 1). Stat names follow a pattern: `str_mod`, `speed_mod`,
    `pain_amount`/`pain_min`/`pain_max_val`/`pain_chance`/`pain_tick`, and likewise for `hurt`,
    `sleep`, `thirst`, `hunger`, `fatigue`/sleepiness, `stamina`, `cough`, `vomit`, `healing_rate`,
    `stim`, `perspiration`. `_tick` = apply every N turns; `_chance` = 1 in N; `_min`/`_max` =
    amount range; `_max_val`/`_min_val` = do not push the stat past this.
  - Example read: the common cold gives STR -3 (-1 if resisted by flu medicine), DEX -1, INT -2,
    PER -1, +1 thirst every 30 minutes, a cough chance, +5% sleepiness gain and -5% sleep
    recovery via an enchantment. Flu is the same shape with larger numbers plus pain and vomiting.
  - A few effects have C++ handlers in `player_hardcoded_effects.cpp` (sleep, infection stages,
    hallucination) where data was not expressive enough.
- **Diseases.** Mostly modelled as effects with staged progression (bite to infected, with
  duration thresholds and a recovery roll), plus `disease_type` definitions with symptoms,
  affected body parts, onset time and duration ranges. Colds and flu are caught by exposure
  (crowds/NPCs, season), blocked by masks and immunity flags, and their chance depends on
  lifestyle. Food `contamination` maps disease ids to chances.
- **Vitamins** (`vitamin.json`): each has `vit_type` (vitamin, toxin, drug, counter), `min`,
  `max`, `rate` (time to lose one unit; 15 minutes for nutrients, so 96 units a day = 100% RDA),
  `weight_per_unit` (for converting real masses), `deficiency` / `excess` effect ids, and
  `disease` bands mapping level ranges to effect intensity 1..3. Example: vitamin C has min
  -5600 and scurvy stages starting at -2800, i.e. about a month of zero intake to first symptoms.
  Daily: >= 50% RDA gives +1 daily health, >= 90% another +1.
  The same mechanism tracks toxins, drug levels and blood volume, which is a neat reuse.
- **Hardcoded periodic afflictions** (`suffer.cpp`): asthma, mutation side effects, radiation,
  withdrawal, sunburn, and similar per-turn checks keyed on traits and effects.

**How to adapt for a modern-life real-time sim.** The effect system is the piece to reproduce
most faithfully: a data-defined status with duration, intensity, stat modifiers on a tick/chance
schedule, resistances and interactions covers illness, medication, mood states, intoxication,
caffeine, injuries and pregnancy alike. Use the vitamin "level with a decay rate and disease
bands" mechanism as a generic accumulator for nutrients, drug blood levels, sun exposure and
similar. Body-part HP can be coarser (we need injuries, casts and chronic pain more than combat
hit locations) but keep per-part effects. Make healing depend on rest quality and lifestyle as
CDDA does, and add what CDDA lacks: doctors, diagnosis uncertainty, prescriptions, insurance.

---

## 11. Vehicles (brief)

Files: `src/vehicle.h/.cpp`, `src/veh_type.*`, `src/vehicle_move.cpp`, `src/vehicle_use.cpp`,
`doc/JSON/VEHICLES_JSON.md`, `data/json/vehicleparts/**`, `data/json/vehicles/**`.

- A vehicle is a grid of **mount points** `(x, y)` relative to an origin; each mount holds a
  stack of `vehicle_part` instances (frame at the bottom, then seat, door, engine, tank, cargo,
  wheel...). Part locations (`structure`, `center`, `under`, `engine_block`, `fuel_source`,
  `on_roof`...) prevent two parts competing for the same slot.
- Vehicle prototypes: `{ "x", "y", "parts": [ "id", { "part": "tank", "fuel": "gasoline" } ] }`
  plus item spawns per mount.
- **Part type** fields: `item` (what you install/remove), `durability`, `damage_modifier`,
  `damage_reduction`, `epower` (W), `size` (cargo volume or tank capacity), `power` and
  `energy_consumption` (engines), `fuel_type`/`fuel_options`, `bonus` (strength of light, muffler
  and so on), `breaks_into`, `requirements` for install/removal/repair (skills, time, tools),
  `flags` (ENGINE, WHEEL, SEAT, CARGO, FRIDGE, SOLAR_PANEL, BATTERY (via ammo), OPENABLE,
  BOARDABLE, WORKBENCH...), `pseudo_tools`, `workbench`, `variants` (symbols/tiles by direction).
- **Part instance:** current HP, `enabled`, `open`, contained items (cargo), a base item whose
  pockets hold fuel or battery charge, `direction`, faults.
- **Fuel.** Tanks and batteries are items with pockets; fuel is consumed by engines according to
  load, and the energy content of each fuel is defined on the fuel item
  (`fuel: { energy, ... }`). Electrical energy is in battery charges of 1 kJ.
  Engines can be combustion, electric motors, or muscle (pedals: burns the rider's stamina).
- **Driving.** Mass and centre of mass from parts and cargo; acceleration from engine power
  versus mass; rolling, air and water drag computed from wheel area and frontal profile; turning
  by "facing" versus "move" direction with skid chance. Velocity is stored in 1/100 mph.
- **Wear.** Parts have faults (JSON `fault` definitions with mending methods) and damage levels.
- Appliances reuse all of this as immobile single-part vehicles (section 7).

**How to adapt for a modern-life real-time sim.** We do not need tile-built vehicles. Keep the
ideas that matter for daily life: a vehicle is a container of parts with condition and faults,
it has a fuel pocket and an energy ledger, cargo pockets, seats, and maintenance tasks defined as
requirements (skills, time, tools, parts). Trips can be abstract travel activities with duration,
fuel use and a breakdown roll based on part condition.

---

## 12. Save format

Files: `src/savegame.cpp`, `src/savegame_json.cpp`, `src/savegame_legacy.cpp`,
`src/mapbuffer.cpp`, `src/overmapbuffer.cpp`, `src/worldfactory.cpp`, `src/zzip*.h`,
`doc/JSON/OBSOLETION_AND_MIGRATION.md`, `data/json/obsoletion_and_migration_0.I/`,
`data/json/obsoletion_and_migration_0.J/`.

- **Everything is JSON**, hand-written through `JsonOut` / `JsonObject` with a
  `serialize`/`deserialize` pair on each class. Readers use `allow_omitted_members` and
  optional reads with defaults so new fields do not break old saves.
- **Layout per world directory:**
  - `worldoptions.json`: per-world options and active mods.
  - `<character>.sav`: main game state. First line `# version N`, then one JSON object.
  - `maps/<segment>/<x>.<y>.<z>.map`: one file per OMT holding its 2x2 submaps
    ("quad"); segment directories group 32x32 OMTs. Uniform, never-modified quads are skipped
    and regenerated on demand.
  - overmap files per 180x180 overmap: terrain layers (run-length encoded), cities, notes,
    specials, plus a per-character visibility file (seen/explored).
  - `.mm1` map-memory files per character (what tiles the player remembers seeing).
  - master/global file: factions, missions, unique NPC ids, weather seed, id counters.
  - Recent versions can pack each of these into compressed `zzip` archives (zstd) to cut file
    counts; `worldfactory.cpp` has the convert-to/from logic.
- **Main save object** (`game::serialize_json`): `savegame_loading_version`, `turn`,
  `calendar_start`, `game_start`, `initial_season`, player position (overmap and submap coords),
  `active_monsters`, scent map, kill/stats/achievement trackers, `player` (the whole Character
  including inventory, effects, skills, activity and backlog), queued and inactive global
  effect-on-conditions (`time`, `eoc`, `context`), `unique_npcs`.
- **Submap object** (`submap::store`): `turn_last_touched`, `temperature`, then `terrain`
  (RLE of string ids), `radiation` (RLE), `furniture`, `items`, `traps`, `fields`, `cosmetics`,
  `spawns`, `vehicles`, `partial_constructions`, `computers`, optional `camp`.
  Ids are saved as strings, not numeric indices, so data reordering never corrupts a save.
- **Versioning.** A single integer `savegame_version` (40 here), bumped on structural changes.
  Load code branches on `savegame_loading_version` for old layouts (for example
  `if version < 34`), with older conversions parked in `savegame_legacy.cpp`.
- **Data migration (no code)** via JSON in the obsoletion folders, applied when an unknown or
  retired id is read:
  - `MIGRATION` (items): `id`, `replace`, optional `variant`, `flags`, `charges`, `contents`,
    `sealed`, `reset_item_vars`.
  - Equivalent types for vehicle parts, vehicles, bionics, traits/mutations (including "replace
    with a proficiency"), monsters, recipes, terrain and furniture (`ter_furn_migration`), traps,
    fields, overmap terrain and specials, dialogue/EOC variables, activities
    (`ACT_MIGRATION_CANCEL`), ammo types, spells, city buildings, item groups, monster groups,
    body parts, and whole mods.
  - Obsoleted definitions are kept loadable in the folder for one stable release so old saves
    still open, then removed. Folders are named after the stable version being migrated from.
- **Unknown ids** that have no migration degrade to a null/placeholder object with a debug
  message instead of failing the load.

**How to adapt for a modern-life real-time sim.** Use JSON (or JSON-compatible binary) with
string ids, a single integer schema version, and tolerant readers that default missing fields.
Split the save the same way: a small "who and when" file, chunked world files that are written
only when dirty and regenerated when untouched, and a global registry file. Build the
data-driven id migration table early; content will be renamed constantly, and a `{from, to,
overrides}` table per entity kind costs almost nothing. Add what CDDA lacks: an explicit ordered
migration function list keyed by version (rather than scattered `if version <` branches), and a
content hash or mod list in the header to detect mismatched data.

---

## 13. Concrete data examples (summarised, not copied)

**Comestible: grilled cheese sandwich** (`data/json/items/comestibles/sandwich.json`).
Item with COMESTIBLE subtype. Weight 156 g, volume 500 ml. 366 kcal, quench 1, fun 10.
Shelf life 1 day 10 hours. Default packaging is a paper wrapper. Materials wheat (10 parts) and
milk (1 part). Vitamins: calcium 50, iron 12, plus one unit each of wheat and milk allergen
(allergens are tracked through the vitamin system). Flag EATEN_HOT: the fun value applies when
warm. Pre-apocalypse price 5.50 USD.
The plain cheese sandwich is 106 g, same calories, fun 8, shelf life 1 day 12 hours.

**Recipe: cheese sandwich, then grilled** (`data/json/recipes/food/sandwich.json`).
- Cheese sandwich: skill cooking, no difficulty, 1 minute, light exercise, auto-learned.
  Needs a cutting quality of level 2. Components: 2 units from the shared "sandwich bread" list
  and 1 unit from the shared "cheese" list.
- Grilled cheese: 5 minutes, needs COOK quality 1 and 3 units from the shared "surface heat"
  tool list (stove, hotplate, fire...). Its only component is one cheese sandwich. So foods chain:
  intermediate results are ordinary items.
- The shared heat list carries designer notes on energy per fuel and efficiency per appliance,
  and defines a "unit" of heat by what it cooks (1 unit bakes a unit of flour, 20 cook 300 g of
  meat). Worth imitating: one abstract unit, many providers with different costs.

**Furniture: refrigerator** (`f_fridge`, `furniture_refrigeration.json`). Static furniture.
Coverage 90, 50 kg, needs strength 10 to drag, holds 433 L. Flags mark it as a container that
blocks doors. Deconstruct returns a fridge item and a freezer item. Bash strength 18 to 50,
metallic sounds, drops item groups for wrecked fridge and freezer, leaves a fluid field. It does
not cool anything in this form; its description tells the player to deconstruct it to connect it
to a grid.

**Appliance: apartment fridge** (`ap_apartment_fridge`, `appliances_refrigeration.json`).
A vehicle part. Draws 42 W (the data comment explains: rated consumption times 1.5 for real use).
Cargo 311 L. Durability 100, damage reduction 32. Flags: CARGO, OBSTACLE, FRIDGE, COVERED,
ENABLED_DRAINS_EPOWER, APPLIANCE, CTRL_ELECTRONIC. Removal takes 2 minutes; repair needs
mechanics 4, an hour, welding and soldering supplies. Siblings for scale: minifridge 45 W / 96 L,
glass-door display fridge 141 W / 347 L, chest freezer 36 W / 350 L, household freezer 45 W /
122 L. A standing lamp is 10 W; the oven appliance provides oven and hotplate pseudo-tools and
is a flat surface.

**Appliance item form: household freezer** (`items/appliances/appliances_refrigeration.json`).
About 357 L and 56.5 kg as a carried object, longest side 928 mm, insulation 10, one rigid
pocket of 122 L / 350 kg. Use action `deploy_appliance` turns it into the placed part.

**Furniture: bed, table, counter, toilet.** Bed: comfort 5, bedding warmth 1000, move cost +3,
can sit, deconstructs to a mattress leaving a bed frame. Table and counter: flat surface, supply a
medium-surface pseudo item, examine action `workbench` with multiplier 1.1 for projects up to
200 kg / 75 L. Dedicated workbench: multiplier 1.2 up to 500 kg / 200 L. Toilet: finite water
source holding 24 units.

**Terrain: wooden floor and closed wood door.** Floor: move cost 2, flags INDOORS, FLAT,
SUPPORTS_ROOF, COLLAPSES, declares which roof terrain sits above it. Door: move cost 0 (blocks),
coverage 95, `open` swaps to the open-door terrain, bash turns it into a broken door, deconstruct
returns planks, a panel, nails and 2 hinges and leaves a door frame.

**Effect: lack of sleep.** Rating bad; speed -5, STR -1, DEX -1, INT -2, PER -2; reapplied every
30 minutes for 30 minutes while sleepiness is at Dead Tired or above. Sleep itself is an effect
with max intensity 24.

**Vitamin: calcium.** Range -48000..0, loses one unit per 15 minutes, 10.42 mg per unit
(so 96 units = 1000 mg RDA).

**NPC class: day guard / night guard.** Guard class has `work_hours` [9, 21], a job description
line, gear overrides, trait groups and skill bonuses as random ranges. The night guard copies it
with `copy-from` and only changes name, description and hours to [21, 9]. `copy-from`
inheritance (with `extend`/`delete` for lists, `relative`/`proportional` for numbers) is used
everywhere in CDDA data and is worth having in our loader.

**Activity types.** Read: no exercise, speed-based, rooted, auto-needs, refuels fires.
Wait: time-based, not resumable. Craft: moderate exercise, progress tracked by the actor.
Consume: time-based, ignores hunger and thirst distractions.

---

## 14. Gaps and things not verified in this pass

- The 100-moves-per-turn-at-speed-100 relation is implied by `to_moves` and the activity code
  but the speed-to-moves function itself was not opened.
- Section 11 (vehicles) is largely from the JSON doc headings and prior knowledge of the
  codebase; only `power_parts`, `power_to_energy_bat` and appliance placement were read.
  Field names there should be re-checked against `doc/JSON/VEHICLES_JSON.md` before relying on them.
- Overmap special placement, `build_city_street` details, and overmap file member names were
  not read line by line.
- Item stacking rules (`item::stacks_with`, `count_by_charges`) were not opened; only the
  rot-merge rule was seen.
- Disease catching logic (cold/flu exposure chances) and `disease_type` fields were not opened.
- Master/global save file contents and overmap file layout are described from structure seen in
  `savegame.cpp` member names (`layers`, `cities`, `notes`, `visible`, `explored`), not a full read.
- The stomach "min 5 kcal" phrasing in 2.2: the code value is `min_calories = 5000` (calories,
  i.e. 5 kcal) per half hour for the stomach stage and 1/6 of contents; guts use 5% per half hour
  with a floor of `bmr/24` kcal.
- The exact cadence at which sleep-effect intensity rises to 24 was not confirmed.
- One branch of `can_sleep` (a -4 penalty) was seen without its condition.
- `EFFECTS_JSON.md` field semantics in section 10 come from the doc outline plus two example
  effects; individual `*_tick`/`*_chance` names should be checked against the doc when used.
