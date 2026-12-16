# Cataclysm: DDA mechanics reference, part 2 (for The Living Continuum)

Extends `research/notes/cdda-mechanics.md` (sections 4 items, 5 crafting, 6 skills, 10 health exist
there and are not repeated). This file fills the gaps listed in its section 14 and adds item
condition, repair, faults, disassembly, prices, illness, medication, wetness, carry weight and
exercise.

| Item | Value |
|---|---|
| Local clone | `/home/user/Cataclysm-DDA` (read-only, nothing executed from it) |
| Commit | `3defba1905e8b3c77fd204afc7973d5cde33a85f` |
| Licence | CC BY-SA 3.0 (code and JSON). This file records facts, formulas, numeric constants and data shapes (field names) only. No code, JSON or text strings were copied. Re-implement independently. |

Conventions: "turn" = 1 second. Time strings like `"4 m"` are minutes. Paths are relative to the
CDDA clone root. "Not verified" marks anything inferred rather than read.

---

## 1. Item durability, damage and faults

### 1.1 Damage scale (`item.damage_`)

- Integer damage `0 .. 4000` for normal items (`itype::damage_max_ = 4000`, `src/itype.h:1665`).
  Count-by-charges items have max 0 and lose charges instead
  (`item::mod_damage`, `src/item_degrade.cpp:856-882`: charges lost = `stack_size * qty / 1000`).
- `itype::damage_scale = 1000` = one "level" (`src/itype.h:1687`).
- **Damage level** (`itype::damage_level`, `src/itype.cpp:168-177`):
  `0` if damage is 0, else `clamp(1 + 4*damage/4000, 0, 5)`. So 1..999 is level 1
  (scratched but basically fine), 1000..1999 level 2, 2000..2999 level 3, 3000..3999 level 4,
  4000 level 5. Damage above 4000 destroys the item (`mod_damage` returns "destroy" when
  `damage + qty > max`).
- `inc_damage()` adds exactly 1000 (one level) (`src/item_degrade.cpp:884-887`).
- `get_relative_health() = 1 - damage/4000` (`src/item_degrade.cpp:834-842`).
- There is **no "min damage" / reinforcement any more**. The repair code treats action 5
  (old reinforce) as obsolete and forces failure (`src/iuse_actor.cpp:3363-3366`).
- Display: per-level indicator strings come from the `damage_indicators` option
  (`src/options.cpp:4206-4212`); materials supply per-level adjectives via `dmg_adj`
  (`src/material.cpp:124`).

### 1.2 Degradation (permanent damage floor)

- `item.degradation_` is a floor: `set_damage` clamps to `[degradation, 4000]`
  (`src/item_degrade.cpp:266-287`). Repair can never go below it.
- Each time damage crosses into a new fifth of the range, degradation rises by
  `4000 / degrade_increments` (default `degrade_increments = 50`, so +80 per level crossed)
  (`get_degrade_amount`, `src/item_degrade.cpp:844-854`; default `src/itype.h:1666`).
- JSON field `degradation_multiplier` divides `degrade_increments`. **At this commit automatic
  degradation is only active for vehicle-part category items**; for everything else the multiplier is
  forced to 0 (`src/item_factory.cpp:4519-4530`). Faults can still add temporary degradation via
  `degradation_mod` (summed in `item::degradation()`, `src/item_degrade.cpp:190-197`).
- `repairable_levels()` = levels between damage and degradation (`src/item_degrade.cpp:889-896`).

### 1.3 What damage does to function

| Effect | Formula | Source |
|---|---|---|
| Melee damage | `x (1 - 0.1 * max(0, level-1))` after fault mods | `src/item_degrade.cpp:218-236` |
| Gun damage | `- 2 * max(0, level-1)` | `src/item_degrade.cpp:238-244` |
| Armour resist | `x (1 - 0.125 * max(0, level-1))` after fault mods | `src/item_degrade.cpp:246-264` |
| Environmental protection (masks etc.) | `x relative_health` | `item::get_env_resist`, `src/item.cpp:2599-2611` |
| Activation success (tools, injectors) | `rng(0,3999) - damage >= 0`, i.e. `P = (4000-damage)/4000` | `item::activation_success`, `src/item_degrade.cpp:212-216`; used e.g. by flu shot `src/iuse.cpp:873-878` |
| Price | see section 4 | |

Armour taking damage (`damage_armor_durability`, `src/item_degrade.cpp:898-960`): chance per hit
`0.8 / (1 + exp(-k*(dmg - R)))` where `R = max(10, own_resist*1.333)` (`k = 1`), or for FRAGILE
items `R = own_resist*0.667`, `k = 0.1`. Non-fragile chance is divided by number of body parts
covered. STURDY items ignore hits below `R`. Ordinary clothing therefore rarely tears from light
blows (floor of 10 armour).

### 1.4 Repair (`repair_item_actor`, `src/iuse_actor.cpp:3053-3597`)

Data shape on the tool's `use_action` (`type: "repair_item"`): `materials` (list of material ids it
can repair), `skill`, `cost_scaling` (mandatory), `tool_quality` (default 0), `move_cost`
(default 500 moves = 5 s per attempt), `trains_skill_to` (default 5, stored minus 1)
(`load`, `:3053-3069`). Example seen: a bone needle uses `tailor`, `tool_quality -1`,
`cost_scaling 0.1`, `move_cost 1300` (`data/json/items/tool/tailoring.json:86-107`).
Tool charges (`charges_per_use`, thread) are spent per attempt.

- **Materials consumed** (`handle_components`, `:3150-3249`): each material has `repaired_with`
  (an item id) and `repair_difficulty` 0..10 (`src/material.cpp:103,114,165`). Units needed =
  `max(1, base_volume * cost_scaling / 250 ml)` (ceil when checking, random rounding when
  consuming). Consumed only on success. Filthy target items may use filthy material.
- **Difficulty**: `material_difficulty` = highest `repair_difficulty` among the item's materials
  (or its `repairs_like` item's), default 10 if none (`:3255-3277`). Values read: cotton 1,
  wool 1, denim 2, canvas 2, nylon 2, leather 3, plastic 3, rubber 3, fur 3, lycra 3, kevlar 4,
  steel 4, aluminium 5, glass 7 (`data/json/materials.json`).
  Action difficulty: repair = current damage level; refit = 4; practice = material difficulty.
  `difficulty = material + action`.
- **Chances** (`repair_chance`, `:3339-3395`), skill = repair skill level, `q` = tool_quality:
  - `success = (10 + 2*skill - 2*difficulty + q/5) / 100`
  - `damage = (difficulty - skill - (q + DEX)/5) / 100`
  - damage clamped to [0,1]; success clamped to [0, 1 - damage]. Remainder = neutral (retry).
  - Worked example: cotton hoodie, damage level 1, skill 0, DEX 8, needle q=-1:
    difficulty 2, success 5.8%, damage 0.6%, so most attempts are neutral and retried every
    `move_cost`. With skill 4: success 13.8%, damage 0.
- **Resolution** (`repair`, `:3466-3597`): one roll in [0,1]. Failure adds one damage level
  (can destroy the item, `damage_item`, `:3432-3463`). Success on RT_REPAIR removes one level
  (-1000) and consumes material. Neutral just retries. Each attempt practises the skill by
  `material_difficulty/2 + 1` up to `trains_skill_to`. Refit (VARSIZE item without FIT) sets FIT
  (reduces encumbrance). Resizing for tiny characters also exists.
- Activity loop re-arms `moves_left = move_cost` per attempt (`src/activity_handlers.cpp:679`);
  the player can choose "repeat until fully repaired".

### 1.5 Faults (`src/fault.h:42-162`, `src/fault.cpp:270-345`, `data/json/faults/`)

- **fault** fields: `id`, `name`, `description`, `item_prefix`, `item_suffix`, `message`, `color`,
  `severity` (none/minor/major/critical), `fault_type` (string grouping: `mechanical_damage`,
  `shorted`, `wet`, `crafting_defect`, `engine_maintenance`, `gun_mechanical_simple`),
  `flags` (e.g. `ITEM_BROKEN` = item cannot be used), `block_faults`, `price_modifier`
  (multiplier, default 1), `degradation_mod` (temporary degradation while present),
  `instant_damage` (damage applied when the fault appears), `affected_by_degradation`,
  `encumbrance_add`, `encumbrance_mult`, `melee_damage_mod` / `armor_mod` (lists of
  `{damage_id, add, multiply}`), vehicle mods (`contact_area_mod`, `rolling_resistance_mod`,
  `vehicle_move_penalty_mod`).
- **fault_fix** fields (`src/fault.h:55-85`, `src/fault.cpp:330-345`): `name`, `success_msg`,
  `time`, `skills` (map skill -> required level), `faults_removed`, `faults_added`,
  `mod_damage` (usually -1000), `mod_degradation`, `set_variables`,
  `adjust_variables_multiply`, `time_save_profs` / `time_save_flags` (time multipliers),
  `requirements` (same AND-of-ORs requirement shape as recipes).
- **fault_group**: weighted list `{fault, weight}` (`data/json/faults/fault_groups_melee.json`).
  Item types reference faults via `"faults": [ {fault, weight=100} | {fault_group,
  weight_override, weight_add, weight_mult} ]` (`src/item_factory.cpp:4573-4590`).
- **How faults appear:** every positive `mod_damage` rolls one random `mechanical_damage` fault per
  1000 damage (+1), weighted from the item type's list, skipping faults blocked by present ones
  (`src/item_degrade.cpp:871-878`, `set_random_fault_of_type` `:388-406`, `can_have_fault`
  `:345-362`). A WATER_BREAK active item that is wet gets a `wet` fault (and `shorted` if
  ELECTRONIC) (`src/item.cpp:4797-4804`). Crafting failures add a `crafting_defect` fault
  (`src/crafting.cpp:3729`).
- **How faults are fixed** ("mend", `Character::mend_item`, `src/character.cpp:4218-4240`,
  `src/activity_actor.cpp:11000-11044`): deterministic, no success roll. Option is doable when
  every skill in `skills` is met (greater of practical or theory level) and requirements are in
  the crafting inventory. Time = `time x product(time_save multipliers that apply)`
  (`src/character.cpp:4296-4311`). On finish: remove faults, add faults, apply `mod_damage` and
  `mod_degradation` (times number of faults removed), practise each listed skill by 10 up to
  `1.25 x required level`, practise time-save proficiencies by `time`.
- Example shapes (numbers only): torn cotton fault: minor, `degradation_mod 25`, price x0.7,
  armour x0.9; fix: 10 min, tailor 1, SEW 1 quality plus thread, damage -1000, degradation -25
  (`data/json/faults/faults_armor.json:126`, `fault_fixes_armor.json:283`). Blown fuse: shorted,
  ITEM_BROKEN; fix 5 min, electronics 3, SCREW 1, scrap electronics + wire
  (`faults_electronic.json:4-24`). Wet electronics: fix options "passively dry" 120 min in a
  container with 10 units of dry rice/flour/beans (fabrication 2), oven 60 min (cooking 4,
  OVEN 2), hot air (`faults_water.json:3-40`).
- **Tool wear:** no general wear-per-use. Tools are damaged only by specific actions (failed lock
  picking `src/activity_actor.cpp:3497`, clothing-mod failure `src/iuse_actor.cpp:5888`, melee
  impacts, armour hits).

**Adaptation for modern-life sim.** Use a 0..4000 integer condition with five visible bands
(Like new, Good, Worn, Poor, Broken) and a separate "wear floor" so cheap goods age permanently
while repairs restore the rest. Keep the three-outcome repair roll (success / nothing / make it
worse) and the material-difficulty table, but map tools to modern trades (sewing kit, glue,
screwdriver, phone repair shop). Faults are the better model for modern appliances and
electronics: discrete named problems (cracked screen, dead battery, blown fuse, waterlogged phone)
with deterministic fixes requiring a skill threshold, parts and time; a paid repair service is
just a fix performed by an NPC. Use `activation_success`-style failure chance for worn devices
and a `price_modifier` per fault for resale.

---

## 2. Tool qualities and pseudo-tools

- **Quality definition** (`data/json/tool_qualities.json`, 89 entries): fields `id`, `name`,
  optional `usages` = list of `[level, [iuse ids]]` that the quality unlocks (e.g. CUT 1 enables
  salvage; AXE 1 tree chopping, AXE 2 lumber). Ids relevant to modern life include CUT,
  CUT_FINE, SEW, KNIT, COOK, BOIL, HOTPLATE, OVEN, CONTAIN, STRAIN, GRIND, BLEND-like CHURN,
  SCREW, SCREW_FINE, WRENCH, HAMMER, SAW_W, SAW_M, DRILL, DIG, LIFT, JACK, SURFACE, MOP, WRITE.
- **Item side** (`item_quality_reader`, `src/item_factory.cpp:80-105`): `qualities` as legacy
  `[id, level]` pairs or objects `{id, level, speed}` (speed > 0, default 1.0). `charged_qualities`
  only count while the tool has enough charge (e.g. an electric tool with a battery).
- **Lookup** (`item::get_quality`, `src/item.cpp:2466-2512`): best of the item's own quality,
  charged quality (if powered) and any contained item's quality (a toolbox provides its contents'
  qualities). Exception: BOIL counts only if the container is empty.
- **Speed**: for step recipes, each quality group takes the fastest `speed` among items meeting the
  level, and the step time is multiplied by the product, clamped 0.01..100
  (`src/recipe.cpp:1557-1613`). Intrinsic (bionic/mutation) qualities have speed 1.
- **Recipe check** (`quality_requirement::has`, `src/requirements.cpp:1015-1027`): satisfied if the
  crafting inventory has a provider of `type` at `>= level` (with a `count` of providers), or the
  character has it intrinsically.
- **Furniture**: `crafting_pseudo_item` (one item id) on a furniture type (`src/mapdata.cpp:1627`)
  makes nearby furniture count as that item (mirror, fireplace -> heat source, drop hammer ->
  HAMMER 5 + ANVIL 3). Terrain has no field; trees and brick ovens are hardcoded
  (`src/crafting.cpp:1516-1545`).
- **Appliances / vehicle parts**: `pseudo_tools` list of `{id, hotkey}` (e.g. an oven appliance
  gives an oven tool and a hotplate, `data/json/furniture_and_terrain/appliances.json:21-31`).
  These draw power from the connected battery grid. The hotplate item itself has HOTPLATE 2 and
  uses 35 battery charges per use (`data/json/items/tool/cooking.json:433`).

**Adaptation for modern-life sim.** Use qualities with levels as the only way recipes and jobs ask
for tools; it keeps recipes independent of brands. Add `speed` per item so a food processor and a
knife both give CUT 1 but at different speeds. Treat every kitchen appliance and fixed fitting as
a pseudo-tool provider wired to the home's electricity, gas and water meters, so cooking draws
metered utilities. Containers that expose their contents' qualities model toolboxes and kitchen
drawers well.

---

## 3. Disassembly and uncraft

- **Two sources** (`doc/JSON/ITEM_CRAFT_AND_DISASSEMBLY.md:693-763`):
  - `"type": "uncraft"` recipes: `result` (item taken apart), `time`, `skill_used`, `difficulty`,
    `qualities`, `tools`, `components` (what comes out). Component alternatives are not
    supported (only the first is used); `skills_required` and proficiencies have no effect.
  - `"reversible": true` (or `{ "time": "30 s" }`) on a normal recipe auto-creates the uncraft with
    the same skill, difficulty and tools; time is the craft time unless overridden
    (`src/recipe.cpp:516-527`, `src/recipe_dictionary.cpp:798-810`). Reversible recipes cannot
    have byproducts. Player-crafted items return the components actually used (stored in
    `item.components`); world-spawned items return the first alternative.
  - Books get automatic uncraft into paper by weight, 10 moves per page
    (`src/recipe_dictionary.cpp:812-827`).
- **Tool translation** (`requirement_data::disassembly_requirements`,
  `src/requirements.cpp:1328-1434`): welder/forge -> SAW_M_FINE 1; crucible dropped;
  SEW -> CUT at the same level; GLARE and KNIT dropped. Components with `recoverable: false` or the
  `UNRECOVERABLE` flag are removed (thread, glue, etc.).
- **Time**: `time_to_craft_moves(ignore_proficiencies) x quantity` (`src/crafting.cpp:5374-5377`).
- **Recovery roll per component unit** (`Character::complete_disassemble`,
  `src/crafting.cpp:5497-5612`):
  - skill roll: `(2 + 4*skill)` dice of `(16 + INT)` sides must beat `difficulty` dice of 24 sides
    (skipped if difficulty 0);
  - damage roll: succeeds with `0.8 ^ damage_level` (1.0, 0.8, 0.64, 0.51, 0.41, 0.33);
  - a unit is lost if either roll fails. Recovered parts inherit FIT, FILTHY and relative rot of
    the source.
  - practice: `skill_used` by `2*difficulty`, capped at `difficulty`.
  - `decomp_learn`: if skilled enough, 1 in 4 chance to learn the recipe per disassembly
    (`:5680-5693`).

**Adaptation for modern-life sim.** Disassembly is useful for recycling, salvage and DIY
(stripping a broken laptop, unpicking a garment). Keep "returns the real components it was made
from" for player-made goods and the `0.8^condition` loss so broken goods yield less. Drop the
dice pools for a single normal roll consistent with crafting. Unrecoverable components (glue,
thread, labour) are a good simple rule.

---

## 4. Price and value

- **Fields**: `price` (pre-apocalypse retail) and `price_postapoc` (barter value, defaults to
  `price` when absent) (`src/item_factory.cpp:4481-4482`, `:463-464`). Stored as cents. Money
  strings such as `"2 USD 50 cent"`.
- **`item::price_no_contents(practical)`** (`src/item.cpp:1945-1987`), applied in order:
  1. rotten -> 0;
  2. base = `price_postapoc` if practical else `price`;
  3. damage: `price -= price * max(0, level-1)/5` (level 1: 0%, level 2: -20%, level 3: -40%,
     level 4: -60%, level 5: -80%);
  4. count-by-charges or liquids: `x charges / stack_size` (JSON price is per default stack);
     tools with charges: `x remaining / default charges`;
  5. food: `x (1 - relative_rot)` (linear to zero at expiry);
  6. filthy: `- 100 cents` flat, floor 0 (`PRICE_FILTHY_MALUS`, `src/item.cpp:151`);
  7. each fault: `x price_modifier`;
  8. food containing a NO_SELL vitamin -> 0.
- `item::price()` adds contents and mods recursively (`src/item.cpp:1923-1943`).
- **NPC valuation** (`npc::value`, `src/npc.cpp:2496-2557`): shopkeepers and faction currency
  use market price. Others multiply by `1 + bonuses`: better weapon `+0.0002 x weapon value delta`;
  food when hungry up to +3 (kcal need x 0.00005), drink when thirsty up to +3; usable ammo +0.2;
  books +fun x 0.01 and +0.1 per level they could learn; a tool they lack +0.1.
- **Barter adjustment** (`src/npctrade.cpp:150-166, 178-208`, `src/skill.cpp:720-725`):
  - speech skill diff `s` (capped at 5): `adj = 0.045*s^2 - 0.025*s + 1` (inverted if negative);
    at +5 it is 2.0;
  - INT diff `i`: `1 + 0.05*min(19, |i|)`, multiplied in if seller is smarter, divided otherwise;
  - final price `x (1 + 0.25 * adjust)` when the NPC sells, `x (1 - 0.25/adjust)` when buying from
    the player. Faction price rules can override with `price`, `premium`, `markup`, `fixed_adj`.
  - Debt: NPC keeps `op_of_u.owed`; trade accepted if balance + credit limit >= 0
    (`src/npctrade.cpp:264-357`).

**Adaptation for modern-life sim.** Keep two price fields but rename: `retail` (new, in local
currency) and a market-derived `secondhand`. Apply condition, fill level, freshness, dirt and
faults as multipliers exactly as above; they produce believable resale values. Replace
apocalyptic barter with markets (shops, marketplaces, pawn shops) where speech/negotiation and
knowledge shift price within a capped band (+/-25% is a reasonable ceiling taken from the 0.25
factor). Never let prices create money: every sale must debit a buyer.

---

## 5. Illness, food poisoning, wounds, medication, sleep, hot/cold/wet

Effect field semantics (`doc/JSON/EFFECTS_JSON.md:476-520`): `X_amount` applied once on
application; `X_min`/`X_max` per triggered roll; `X_chance` = 1-in-N (or N-in-`X_chance_bot`);
`X_tick` = roll every N seconds; `X_max_val`/`X_min_val` = do not push the stat past this. Arrays
are `[normal, resisted]`. Total = base + scaling x (intensity - 1). `max_duration` clamps every
added duration (`effect::clamp_duration`, `src/effect.cpp:1109-1111`).

### 5.1 Common cold and flu

| | pre-illness (warning) | common_cold | flu |
|---|---|---|---|
| line in `data/json/effects.json` | 3474 / 3490 | 3505 | 3537 |
| STR / DEX / PER / INT | -1 / 0 / 0 / 0 | -3 / -1 / -1 / -2 | -4 / -2 / -1 / -2 |
| resisted (with flu medicine) | 0 | STR -1, INT -1, others 0 | STR -2, INT -1 |
| thirst | +1 per 60 min | +1 per 30 min | +1 per 30 min |
| cough | 1 in 600/s | 1 in 300/s (none if resisted) | 1 in 300/s |
| pain | - | - | +1 per s up to 15 (not when resisted) |
| vomit | - | - | 1 in 3600/s (1 in 7200 resisted) |
| sleepiness gain / recovery | +2.5% (cold) or +5% (flu) / minus same | +5% / -5% | +15% / -15% |

- Both resisted by `took_flumed`; immune with flag NO_DISEASE. Body temperature: flu +3 C at the
  head, cold -1.5 C (already in part 1, `src/character_body.cpp:617-622`). Tasty food gives no
  joy while ill (`src/consumption.cpp:511`).
- **Catching** (`Character::get_sick`, `src/character_health.cpp:1829-1891`):
  `rarity = int(2^(lifestyle/50) + 2 + env_resist(mouth)^0.3)`; infection if `one_in(rarity)`.
  No mask, lifestyle 0: 1 in 3. Dust mask (env 3): 1 in 4. Lifestyle +100: 1 in 6;
  +200: 1 in 18. Lifestyle -100: 1 in 2.
- **Timeline** once infected (queued effects):
  - cold: incubation 18-36 h, warning stage 18-36 h, total symptoms 1-14 days, then
    `common_cold_immunity` for `season_length x 4 / 3` (one third of a year; one year with the
    DISRESISTANT trait);
  - flu: incubation 18-36 h, warning 18-36 h, total 3-10 days, then `flushot` immunity for the
    same period.
- **Exposure source (contagion)**: carriers have hidden `fake_common_cold` / `fake_flu`. Each turn
  a carrier within 1 tile of the player calls `get_sick` (`src/player_hardcoded_effects.cpp:192-213`,
  `src/monster.cpp:3570-3591`). So standing next to a sick person for a few seconds almost
  guarantees infection unless lifestyle is high. Carrier seeding: 1 in 100 newly generated NPCs
  (`src/game.cpp:10481-10487`) and feral humans (`src/map.cpp:10326-10333`); of those 1 in 6 has
  flu (3-10 days), else a cold (1-14 days). Only the player is checked ("No NPCs for now").
- **Protection**: flu shot gives `flushot` until 24 weeks after the vaccine item was made
  (`src/iuse.cpp:873-890`); `flushot` blocks flu and pre_flu, `max_duration` 168 days
  (`effects.json:3595`). Cold/flu medicine (`FLUMED`) gives `took_flumed` 10 h
  (`src/iuse.cpp:993-998`); the night-time variant 12 h plus +30 sleepiness.

### 5.2 Food poisoning and contamination

- `foodpoison` (`effects.json:1331`): STR -3 (-1 resisted), DEX -1, PER -1, speed -20,
  lifestyle -10 on application then -1 at 1 in 300 per second (1 in 900 resisted), pain +1 at
  1 in 300, vomit 1 in 600 (1 in 1200). Resisted by POISRESIST / VOMITSTOMACH traits.
- Triggers (`src/consumption.cpp:1221-1247`):
  - eating rotten food: duration `rng(6 min, (nutrition+1) x 6 min)`;
  - food with `poison`: `poison x 30 min` (plus `poison` effect `poison x 10 min` if
    `poison >= rng(2,4)`).
  - Vomiting removes 30 min of foodpoison and the minor painkiller effects
    (`src/character_health.cpp:2493-2506`).
- **Contamination** (`islot_comestible.contamination`: list of `{disease, probability %}`;
  roll `rng_float(0,100) < probability` per item eaten, `src/consumption.cpp:1382-1386`).
  `disease_type` fields: `id`, `min_duration`, `max_duration`, `min_intensity`, `max_intensity`,
  `symptoms` (effect id), `health_threshold` (skip if lifestyle above it), `affected_bodyparts`
  (`src/disease.cpp:35-46`, `Character::expose_to_disease`, `src/character_health.cpp:353-372`).
  Data (`data/json/disease.json`): `bad_food` 6 min-1 h, intensity 1, skipped above lifestyle
  100; `highly_contaminated_food` 6 h-1 day, intensity 1-5, threshold 210 (never skipped).
  Untreated tap water: 0.1% highly contaminated, 1% bad food per drink
  (`data/json/items/comestibles/drink.json:1638-1649`); murky water 100%; raw milk 5% bad food
  (`dairy.json:55`).

### 5.3 Wound infection

- Source: when hurt, `infection_chance% = (bash + 4*(cut+stab)) x filthy_clothing_coverage / 100`
  (`src/character_health.cpp:2765-2784`). Gives `bite` on that body part.
- Progression (`src/player_hardcoded_effects.cpp:1456-1600`): `bite` duration counts up 1/s; after
  6 h it becomes `infected`; infected for more than 1 day kills. Every 10 s a recovery roll
  `recover_factor in 648000` (bite) or `in 5184000` (infected), with `recover_factor = 100
  + 200 INFRESIST + 100/200/400 weak/normal/strong antibiotic + lifestyle/10 - hours of recover`.
  Source comments state roughly 28% heal in the bite stage at lifestyle 0, 47% cumulative.
  Antibiotics also slow the clock: weak x0.5, normal x1/8, strong reverses it.
  Antibiotic effects last 12 h per dose (`src/iuse.cpp:603-622, 8521-8541`).
- `infected` (`effects.json:2781`, max intensity 3, intensity from duration every 8 h): STR -2,
  DEX -3, INT -2 (worse per intensity), speed -10..-30, vomiting, thirst, stamina drain,
  sleepiness, healing x0.01. Cured infection becomes `recover` (4x the infected duration,
  `effects.json:2828`): milder version, healing x0.5.
- Disinfectant on a bitten/infected part removes it with probability `bite`/`infect` from the
  item (e.g. disinfectant 0.95, alcohol wipe 0.3) and converts infection to `recover`
  (`src/iuse_actor.cpp:3880-3891`).

### 5.4 Bandaged and disinfected

- Effects `bandaged` / `disinfected` (`effects.json:2867, 2882`): per main body part, intensity
  from duration (6 h per level), max intensity 16, max effective 8, max duration 4 days.
  `HEAL_RATE = 2 x intensity` HP per day (base 2 + 2 per level above 1); head x0.5, torso x1.5.
- Applying (`heal_actor`, `src/iuse_actor.cpp:3634-3637, 3758-3792, 3924-3941`): level =
  `power + power/4 x (first-aid skill + 1 wound-care prof + 2 expert prof)`, rounded; duration set
  to `6 h x level`. Bandages power 4 (move cost 6000 = 60 s), adhesive bandage 1, disinfectant
  power 4, alcohol wipes 2 (`data/json/items/tool/med.json:3-53`, `comestibles/med.json:982`).
- Healing (`healing_rate_medicine`, `src/character_health.cpp:1999-2037`, applied each 5 min at
  `:1214-1236`): sum of HEAL_RATE/day, x`(1 + rest_quality)`, x1.25 if both bandaged and
  disinfected, x`(1 + lifestyle/200)` (or `/400` when negative). The effect ends when the HP it
  was applied for has been healed.

### 5.5 Painkillers

Mechanism: effects add to a `painkiller` number; `perceived_pain = pain - painkiller`. Painkiller
decays by 1 per 5-minute needs tick (`src/character_health.cpp:1519-1521`).

| Item (`data/json/items/comestibles/med.json`) | Effect and listed duration | Other |
|---|---|---|
| aspirin (:133) | `pkill1_nsaid`, 9000 s listed | healthy -1; `vit_bloodthinner` 4320 units (decays 1 per 100 s = 5 days) -> `anticoagulant` (bleeding lasts x1.05) |
| ibuprofen (:157) | `pkill1_nsaid`, 9000 s | healthy -1; `vit_ibuprofen` 216 units (6 h) -> `nsaid_eff` (blood pressure +) |
| acetaminophen (:205) | `pkill1_acetaminophen`, 9000 s | healthy -1 |
| codeine (:492) | `pkill2` 1080 s, `cough_suppress` 1000 s | stim -2, fun 10, opiate addiction, `vit_mme` 450 |
| tramadol (:1890) | `pkill_l` 27000 s (7.5 h) | opiate, `vit_mme` 600 |
| oxycodone (:1568) | `pkill3` 120 s + `pkill2` 1200 s | stim -4, fun 18, `vit_mme` 2250 |
| caffeine pill (:288) | none | stim 12, sleepiness_mod 9, caffeine addiction |

- `pkill1_*` (`effects.json:2656-2678`): +1 painkiller every 42 s, not above 15; **`max_duration`
  4 min**, so the 9000 s in the item is clamped to 240 s (`src/effect.cpp:1109-1111`). Net:
  about +5..6 painkiller per dose, then decays 1 per 5 min, i.e. roughly 25-30 minutes of
  relief from a minor painkiller (computed, not play-tested). Tolerance trait x0.8 duration,
  lightweight x1.2 (`src/iuse_actor.cpp:935-942`).
- `pkill2`: +2 every 42 s, uncapped; `pkill3`: +1 every 12 s; `pkill_l`: +1 every 120 s up to 40.
  Opiate potency also accumulates as `vit_mme` (decays 1 per 6 s) with overdose bands
  (`data/json/vitamin.json`).

### 5.6 Lack of sleep

- `lack_sleep` (`effects.json:4198`): speed -5, STR -1, DEX -1, INT -2, PER -2. Applied for
  30 min every 30 min while awake at sleepiness >= DEAD_TIRED 383; at >= EXHAUSTED 575 also
  1 in (100+INT) per second 30 s micro-sleeps; at >= 700, 1 in (50+INT)
  (`src/character_health.cpp:1734-1760`; levels `src/character.h:168-171`: TIRED 191,
  DEAD_TIRED 383, EXHAUSTED 575, MASSIVE 1000).
- Long-term `sleep_deprivation` (minutes): harmless < 2 days, minor 4, serious 7, major 10,
  massive 14 (`src/character.h:250-258`). Hourly sleepiness +1/+5/+10/+40 by band and daily
  health -1 (1 in 10), -2 (1 in 5), -5 (`src/character_health.cpp:1765-1793`). Passing out:
  12/16/20 h sleeps. `sleep_deprived` display effect: speed -5 then -1 per intensity, intensity
  = deprivation / 4 min (`effects.json:1441`).

### 5.7 Hot, cold, wet effects (per body part)

- `hot` (`effects.json:3308`, intensity 1-3): every 60 s, 1 in 6: +thirst `intensity`;
  perspiration; pain at intensity >= 2 (cap 9, 19); HP damage only at intensity 3 (negative
  chance values at lower intensity are read as "never", Not verified). `hot_speed`: speed -2,
  -6, -10.
- `cold` (`effects.json:3260`): speed -2 at 1, -9 at 2, -16 at 3 (per part; summed over parts);
  INT/DEX -0.5 per level above 1; numbness painkiller up to 30; manip/grip limb scores x0.8 then
  -0.2 per level; mobility x0.9 then -0.1. Intensity bands from body temperature are in part 1,
  section 2.6.
- `wet` (`effects.json:3291`): no direct modifiers; intensity 1 below 30% of the part's water
  capacity, 2 at 30-60%, 3 at >= 60% (`src/weather.h:53-55`, `src/character_body.cpp:208-216`).
  Its consequences are warmth loss and morale (section 7).

**Adaptation for modern-life sim.** Keep the queued illness design: exposure -> hidden incubation
(18-36 h) -> warning stage -> illness for a rolled duration -> temporary immunity. It produces
realistic "I think I'm coming down with something" play. Replace adjacency-per-second contagion
(far too harsh for offices, buses and classrooms) with a per-hour exposure dose scaled by
distance, room ventilation, masks and vaccination, then apply the same lifestyle-based
`2^(lifestyle/50)` resistance. Food contamination as `{disease, probability}` per food is directly
reusable (undercooked chicken, raw milk, a dodgy takeaway). Painkillers should get realistic
durations (4-6 h) rather than CDDA's 4-minute clamp; keep the "drug level as a decaying vitamin"
model for side effects (NSAIDs, alcohol, caffeine).

---

## 6. Lifestyle (daily health) and vitamins in numbers

- `daily_health` is clamped to [-200, 200]. `mod_daily_health(amount, cap)` only moves toward
  `cap` and stops there; sources overlap rather than add (`src/character_health.cpp:774-808`).
  Once a day: `tally += daily; lifestyle += tally/7; tally -= tally/7; daily = 0`
  (`update_health`, `:1255-1281`); lifestyle clamped [-200, 200] (`:763-769`). Constant daily
  health D therefore moves lifestyle by about D per day once the tally saturates (Not verified
  numerically; derived from the code).
- Sources per day:
  - **Food `healthy`**: added directly, cap +/-200 (`Character::modify_health`,
    `src/consumption.cpp:1413-1419`). In data only negative values occur (junk food, alcohol -1;
    cigarettes -2; morphine -3; strong antibiotic -10); no ordinary food is positive.
  - **Vitamins**: for each nutrient vitamin (calcium, iron, vitC), +1 if daily intake >= 50% RDA,
    another +1 if >= 90% (`src/character_body.cpp:348-361`). Max +6.
  - **Sleep**: every 12 h, `+ mult x hours slept today`, cap 10; `mult` = 2 after >= 6 h
    continuous sleep, else 1 (`src/character_body.cpp:280-290`).
  - **Exercise** (section 9): -4 if stamina never dropped below half that day; +1 per crossing of
    quarter stamina (cap 5).
  - Illness/drug effects modify lifestyle directly (e.g. foodpoison).
- **RDA**: `RDA% = units x rate x 100 / 1 day` (`src/character_health.cpp:2527-2531`). Nutrient
  `rate` is 15 min, so 96 units = 100%. `weight_per_unit` converts real masses: vitC 938 ug
  (96 units = 90 mg), calcium 10.42 mg (1000 mg), iron 188 ug (18 mg)
  (`data/json/vitamin.json:3-50`). Deficiency bands: vitC from -2800 (about 29 days at zero
  intake), iron anaemia from -9600 (100 days). Calcium has no disease defined.
  A multivitamin pill gives 36 units each (about 37% RDA) (`comestibles/med.json:1917`).

**Adaptation for modern-life sim.** Lifestyle as a slow integral of daily habits is the right
design; add positive food health (vegetables, fibre) which CDDA lacks, and keep the per-source caps
so no single habit dominates. Express nutrients in real units (mg) internally and convert with
`weight_per_unit`, then show RDA%. 96 units/day at one unit per 15 minutes is a convenient
discretisation for a real-time clock.

---

## 7. Clothing warmth, protection and wetness

- **Fields** on armour items: `warmth` (0-100 scale; samples: t-shirt 5, jeans 10, cotton pants
  15, hoodie 20, wool sweater 35, peacoat 50, winter coat 70, knit hat 45, wool gloves 60,
  wool socks 30, cotton socks 5, light jacket 15), `environmental_protection` (dust mask 3, rain
  coat 3, windbreaker 2, knit hat 2, gas mask 4), per-portion `coverage`, `encumbrance`, flags
  `RAINPROOF`, `WATERPROOF`, `WATER_FRIENDLY`, `HOOD`, `COLLAR`, `POCKETS`, `VARSIZE`
  (`data/json/items/armor/*.json`, e.g. `coats.json:477,559,2029`, `torso_clothes.json:1283,
  2116,2204`, `hats.json:1169`, `masks.json:183`). Clothing mods add warmth
  (`item::get_warmth`, `src/item_armor.cpp:977-988`).
- Warmth per body part = item warmth x fraction of sub-parts covered (`:990-1030`). Outfit warmth
  sums items; **wet non-wool clothing loses up to 66% of warmth**: `x (1 - 0.66 x wetness%)`
  (`outfit::warmth`, `src/character_attire.cpp:1943-1968`).
- **Breathability** (material enum -> number, `src/material.cpp:291-311`): IMPERMEABLE 0 (default),
  POOR 30, AVERAGE 50, GOOD 80, MOISTURE_WICKING 110, SECOND_SKIN 140. Cotton/denim AVERAGE,
  canvas/leather/fur POOR, nylon/kevlar/down GOOD, wool/lycra MOISTURE_WICKING; plastic and rubber
  impermeable. Item value = portion-weighted average (`item::breathability`,
  `src/item_armor.cpp:1131-1177`). Materials also have `wind_resist` % (cotton 70, denim 75,
  canvas 85, leather 90, wool 60, down 80).
- **Rain soaking** (`handle_weather_effects`, `src/weather.cpp:442-484`; `wet_character`,
  `:387-419`): only outdoors under no roof, once per 6 s. Strength by precipitation class:
  very light 5, light 30, heavy 60. Skipped by RAIN_IMMUNE, an umbrella (`RAIN_PROTECT` wielded),
  or wearing anything RAINPROOF (49 of 50 times). Chance per check:
  `rng(0, 100 - amount + warmth_delay) <= 10` where `warmth_delay = 0.8 x torso warmth + 0.2 x
  head warmth`, i.e. about `11 / (101 - amount + warmth_delay)`. Upper body first; legs join when
  the head is 50% soaked.
- **Drench** (`Character::drench`, `src/suffer.cpp:1944-1998`): each part rises by
  `drench_increment x 100` (default 2 -> +200) up to `saturation% x drench_capacity`; WATERPROOF
  coverage blocks it. Capacities (`data/json/body_parts.json`): torso 4000, head 700, mouth 100,
  eyes 100, each arm 1000, each hand 300, each leg 1100, each foot 300 (`bodypart.cpp:375-379`).
- **Drying** (`update_body_wetness`, `src/character_body.cpp:126-218`): average 30 min from soaked
  to dry, scaled by:
  - weather `1 + ((humidity - 66) - (T_F - 65))/100`, min 0.1;
  - body-part temperature x0.5 scorching, x0.67 very hot, x0.75 hot, x1.2 cold or below;
  - fur traits x2 / x4;
  - divided by clothing factor = min over covering items of `(1 - coverage) + coverage x
    breathability`, floor 0.1 (`outfit::clothing_wetness_mult`, `src/character_attire.cpp:2630-2653`).
  Evaporation also cools the part by 0.008 C x clothing factor per tick. Hot parts stay at
  minimum wetness 1 (sweat).
- **Wet morale** (`apply_wetness_morale`, `src/suffer.cpp:2000-2075`): per part
  `wetness/100` units, made positive by WATER_FRIENDLY clothing or mutations, weighted by
  temperature; total /8. Comment: an unmutated swimmer ranges from +12 (hot, water-friendly
  clothes) to -26 (cold or hot, unfriendly clothes).
- **Weather types** (`data/json/weather_type.json`): fields `id`, `name`, `color`, `sym`,
  `priority`, `precip` (none/very_light/light/heavy), `rains` (bool; snow is false),
  `light_modifier`, `sight_penalty`, `ranged_penalty`, `sound_attn`, `dangerous`,
  `sun_multiplier`, `temperature_modifier`, `required_weathers`, `condition` (expression on
  pressure, humidity, temperature, windpower). The highest-priority type whose condition holds
  wins (`src/weather_gen.cpp:237-265`). Values: light drizzle (line 42) very_light, light -10,
  humidity >= 96 or pressure < 1003; drizzle (65) light, light -20, sight x1.03, >= 97 / < 1000;
  rain (88) heavy, light -30, sight x1.1, >= 98 / < 993; rainstorm (111) heavy, light -35,
  temp >= 33 F and wind >= 15; flurries (182) / snowing (205) below 33 F; sunny light +2;
  cloudy -20; fog sight x1.7. Rain gauge rate: very light 0.5, light 1.5, heavy 3 mm/h
  (`precip_mm_per_hour`, `src/weather.cpp:428-437`).

**Adaptation for modern-life sim.** Keep per-body-part warmth and wetness with drench capacities
and the "wet clothing loses two thirds of its warmth unless wool" rule; it makes coats, umbrellas
and changing clothes meaningful. Umbrellas, rainproof jackets and waterproof shoes map directly to
RAIN_PROTECT / RAINPROOF / WATERPROOF. Use the drying formula for both bodies and laundry
(washing machines and dryers as fast-drying pseudo-tools). Weather selection by priority and
condition over pressure/humidity/temperature/wind is a compact rule set worth copying, with
precipitation in mm/h for gardens and water tanks.

---

## 8. Carry weight and volume

- **Weight capacity** (`Creature::weight_capacity`, `src/creature.cpp:3310-3332`;
  `Character::weight_capacity`, `src/character.cpp:2856-2879`): base 13 kg for medium size
  (tiny /4, small /2, large x2, huge x4) `+ 4 kg x (base STR + STR bonus)`, then enchantments.
  Average STR 8 gives 45 kg. Temporary pain does not reduce it.
- `max_pickup_capacity = 4 x weight_capacity` is the hard limit for picking up
  (`src/character.cpp:2881-2884`, `can_pickWeight`, `src/character_inventory.cpp:1300-1308`).
  Wielded item weight is excluded when a lifting aid can lift it (`:1258-1265`).
- **Overburdened** (weight carried > capacity):
  - speed: `-25 x (carried - cap) / cap` (e.g. 50% over = -12, 100% over = -25)
    (`src/character.cpp:7690-7701`);
  - stamina burn per move: base rate 15 + overburden% (`burn_move_stamina`,
    `src/character_health.cpp:2249-2280`). The code also adds half of `(healthy kcal - stored kcal)`
    converted to kg when the character is below healthy stores (as read; looks inverted, Not
    verified intent);
  - pain: if over capacity and (stamina is 0 or BADBACK), chance `1 in (35 - 5 x carried/(cap/2))`
    per move to gain 1 pain while `(over / 800 g) > pain`, pain < 100 (`:2286-2294`);
  - pickup warns when over (`src/pickup.cpp:452`). Wing gliding fails above 50% load.
- **Volume**: there is no innate inventory volume. Capacity = sum of pocket volumes in worn items
  plus the wielded item (`Character::volume_capacity`, `src/character_inventory.cpp:1857-1864`);
  picking up needs a pocket that can contain the item (`can_pickVolume`, `:1271-1282`). The
  largest single item you can stow is the largest pocket opening
  (`max_single_item_volume`, `:283-286`). A map tile holds 1000 L by default
  (`DEFAULT_TILE_VOLUME`, `src/game_constants.h:35`); furniture overrides with `max_volume`.
  Pocket fields are in part 1, section 4.1.

**Adaptation for modern-life sim.** Use `13 kg + 4 kg x STR` (or a fitness-derived strength) as
comfortable carry weight, with a soft speed and stamina penalty above it and a hard 4x limit.
Inventory volume should come only from clothing pockets, bags and hands, which gives backpacks,
handbags, shopping bags and car boots real value. Add the back-pain chance for chronic
over-carrying (shopping, moving house) as a health risk.

---

## 9. Exercise and fitness

- **Cardio accumulator** (`avatar::update_cardio_acc`, `src/avatar.cpp:1514-1545`), daily:
  `goal = 1000 x (kcal spent in last 24 h) / BMR`; `cardio_acc += sign x sqrt(|goal - acc|)`;
  clamped to [1000, 3000]. So a day spending 1.5x BMR pulls cardio toward 1500 by about 22 points
  per day; inactivity decays it toward 1000 at the same sqrt rate.
- **Cardio fitness** (`get_cardiofit`, `src/character_health.cpp:2362-2397`):
  `cardio_acc x (1 + athletics/100 + lifestyle/1000)` (negative lifestyle doubled), plus mutation
  multipliers. Used for stamina max and regen (part 1, section 2.5).
- **Athletics** is the skill id `swimming`, displayed as "athletics" (`data/json/skills.json:161`).
  Practised by swimming each move (1, or 2 underwater, `src/avatar_action.cpp:684`), and by some
  heavy physical activities (1 in 128 per turn while pulping, cap 5,
  `src/activity_actor.cpp:13399-13401`). It also cuts swimming stamina cost:
  `+100 / 1.1^athletics` burn while in deep water (`src/character_health.cpp:2270-2278`).
  Workouts do not practise it directly (see below).
- **Workout activity** (`workout_activity_actor`, `src/activity_actor.cpp:7014-7200`): needs
  exercise furniture (flags `WORKOUT_ARMS` / `WORKOUT_LEGS`) or all limbs intact. Intensity
  light/moderate/active/hard = 1..4, mapped to activity levels LIGHT 2.0 / MODERATE 4.0 /
  ACTIVE 8.0 / EXTRA 10.0 BMR multipliers (`data/json/player_activities.json`,
  `src/game_constants.h:143-149`: sleep 0.85, none 1.0, light 2, moderate 4, brisk 6, active 8,
  extra 10). Per turn while stamina > 1/3 max: stamina `-(25 + intensity)`; 1 in (180/intensity)
  chance of +1 sleepiness and +1 thirst; after 5 min, every 2 min a "feeling good" morale +intensity
  (cap 20, 6 h duration, 30 min decay). Below 1/3 stamina it rests until full. Stops if
  sleepiness > DEAD_TIRED or thirst > 240. The benefit comes indirectly: higher kcal spent raises
  the cardio goal, and stamina dips earn daily health.
- **Daily health from exercise** (`src/character_body.cpp:298-324`, `mod_stamina`
  `src/character_health.cpp:2215-2236`): -4 if stamina never fell below 50% that day; +1 for each
  drop below 25% (up to 5 per day, cap 5). The cardio branch (+1 if acc > 0, +1 if >= 10,
  -1/-1 if negative, +2 if >= base) always yields +4 at this commit because cardio_acc is clamped
  to [1000, 3000].
- **Strength training**: none. Base stats do not grow with exercise in core data (only a
  "stats through kills" mod exists, `data/core/mod_migrations.json:23`). Strength changes come
  from mutations/enchantments only.

**Adaptation for modern-life sim.** The cardio model (fitness drifts toward the ratio of energy
spent to BMR with square-root speed) is simple and realistic; reuse it and add a matching strength
accumulator driven by resistance work so gyms, manual jobs and carrying groceries build strength
slowly and lose it with inactivity. Keep "you must get out of breath at least once a day" as the
lifestyle hook, but make it a weekly target (e.g. 150 active minutes) rather than a daily binary.
Workout furniture as `WORKOUT_ARMS/LEGS` pseudo-providers fits gyms and home equipment.

---

## 10. Not verified / open points

- The weather selection "last match wins" was read from the loop; the full `condition` evaluation
  for every type was not traced.
- Negative `*_chance` values in `hot` (and similar) were assumed to mean "never triggers" at that
  intensity; the exact `effect::activated` handling was not opened.
- Painkiller relief durations (about 25-30 min for minor painkillers) are computed from data and
  code, not observed in play.
- The overburden "fat penalty" sign (adds weight when under healthy kcal) is reported as written.
- Lifestyle steady-state behaviour (about +D per day) is derived from the tally code, not tested.
- `price_postapoc` usage beyond NPC trade and UI was not exhaustively checked.
- Fault-fix to fault linkage is built in `fault_fix::finalize` from `faults_removed`; the finalize
  body was not read line by line.
