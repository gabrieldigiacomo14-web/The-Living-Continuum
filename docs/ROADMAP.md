# Development roadmap

All phases are sequential where dependencies require; independent research may run in parallel. Do not wait for routine approval after each phase. Keep playable builds and regression tests at every relevant checkpoint.

| Phase | Goal | Evidence required |
|---|---|---|
| 0 | Research, license review, Yumina feasibility | Pinned compiler/schema/importer, source catalog, movement/render/storage probes, architecture decision |
| 1 | Core and physical prototype | One clock, stable IDs, validated actions, continuous movement, collision, camera, touch/keyboard, save/reload |
| 2 | Playable neighborhood | Home with rooms/objects, shop, workplace, persistent NPCs, needs, inventory, local currency, funded purchases, daily routine, time control |
| 3 | CDDA-inspired mechanical depth | Items, containers, tools, health, skills, interruptible activities, recipes, repair and environmental interaction |
| 4 | NPCs and households | Schedules, autonomous needs, work, relationships, family, memories, legitimate social events |
| 5 | City | Persistent buildings, transportation, jobs, housing, institutions, procedural expansion |
| 6 | Economy | Production, logistics, inventory accounting, wages, banking and currency-specific balances |
| 7 | Lifetime | Age eligibility, education, aging, family, estate and succession |
| 8 | History | Consistent preexisting histories and multiple lives in a persistent world |
| 9 | Regional/global fidelity | Aggregates, trade, migration, currencies, conservation on materialization |

**Progress (2026-12-16):**

- Phase 0 is done: see the research notes and D010–D016.
- The first vertical slice below is playable and passes end to end in the real self-hosted Yumina host on three viewports. It has not been tested on a real device.
- Phases 1 and 2 are covered at slice scope.
- Phase 3 is under way, in this order:
  1. physiology, health and weather — **done** (STATUS checkpoint 2, D019–D023);
  2. items and containers — **done** (STATUS checkpoint 3, D026–D031);
  3. skills, activities, crafting, repair and maintenance — **done at home scale** (STATUS checkpoint 4, D032–D035). Materials and tools for making things can only be bought once the hardware store is on the map;
  4. movement and interaction quality — next.
- Phase 4 has begun: NPC schedules, relationships, memories, illness and sick days.
- After Phase 3: neighbourhood and employment, NPC initiative, economic provenance, AI dialogue and free-form actions, visuals, packaging and performance, aging and histories.

Details are in [STATUS.md](STATUS.md).

## First vertical slice acceptance
Wake up in a residence, walk continuously around furniture, use a relevant object, eat, walk outdoors to a shop, purchase a funded item, meet a persistent NPC, perform a work activity, return home and sleep. Show meaningful changes in needs, stock, money and time. Pause, resume, save, reload and repeat without duplication. Mobile controls must be usable. Show screenshots and actual import validation. No fabricated claims of real-device testing.

Do not expand breadth merely to claim progress; fix the gameplay loop and visual quality first.
