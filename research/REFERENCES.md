# Research catalog

Audited 2026-12-16. Detailed notes:
- [notes/cdda-mechanics.md](notes/cdda-mechanics.md): CDDA at `3defba1905e8b3c77fd204afc7973d5cde33a85f` (CC BY-SA 3.0). Needs, morale, skills, spoilage, activities, time and scheduling, with source file references.
- [notes/supplementary-repos.md](notes/supplementary-repos.md): the twelve listed repositories plus 14 permissive JavaScript/TypeScript libraries, each with the SHA, licence, depth of reading and a reuse category.
- [notes/yumina-platform.md](notes/yumina-platform.md): Yumina OSS v0.0.89.0 at `a302f566e7a75c54838a210b218f6a42cbe145f7` (AGPL-3.0). Compiler, importer, schema, sandbox, storage, input and layout, measured on the real self-hosted host.

Clones live outside the repository (`/home/user/research-cache`, `/home/user/Cataclysm-DDA`, `/home/user/yumina-oss-reference`) and are never committed.

Original leads list (kept for reference): Verify actual source, license, exact commit, relevant files, tests and applicability. Clone outside the tracked repository; never commit raw clones. Search beyond this list whenever useful.

| Reference | URL | Intended investigation |
|---|---|---|
| Cataclysm: Dark Days Ahead | https://github.com/CleverRaven/Cataclysm-DDA | Primary mechanical foundation: character, item, crafting, activities, map and environmental systems |
| Neighborly | https://github.com/ShiJbey/neighborly | Historical NPC and settlement simulation |
| Talk of the Town | https://github.com/james-owen-ryan/talktown | Personal histories, relationships, generations |
| Lifesim | https://github.com/thaihuynhatquang/life-sim | Life progression and demographic modeling |
| MineWorld | https://github.com/yuema137/MineWorld | Persistent world and AI intent architecture |
| FreeSO | https://github.com/riperiperi/FreeSO | Household, activity and object interaction |
| Rise to Power | https://github.com/mkgotbank/rise-to-power | Life-event presentation and decisions |
| Cart Life | https://github.com/gondur/cartlife_src | Meaningful everyday routines |
| One Hour One Life | https://github.com/jasonrohrer/OneLife | Generational continuity and resource transformations |
| OpenTTD | https://github.com/OpenTTD/OpenTTD | Logistics, industry, save compatibility |
| Widelands | https://github.com/widelands/widelands | Production chains and warehouse logistics |
| Simutrans | https://github.com/simutrans/simutrans | Passenger and freight transport |
| Unknown Horizons | https://github.com/unknown-horizons/unknown-horizons | Settlement economy and consumption |

Also inspect authorized existing Living Earth source read-only and the actual required Yumina OSS reference. Do not copy private material into this public repo.

## Additional research
Search public sources for continuous movement, navigation meshes, path smoothing, spatial indexes, procedural buildings, fixed-step scheduling, utility AI, demographics and accounting. Study publicly observable design and legitimate developer documentation for The Sims, Project Zomboid, BitLife, Kenshi, RimWorld, Dwarf Fortress, Crusader Kings III, Victoria 3, Stardew Valley and other relevant games. Do not acquire proprietary source or assets without authorization.

## Entry template
Source URL; exact revision; license and individual asset terms; relevant files/algorithms; tests; strengths and gaps; Yumina fit; reuse category; obligations; decision and implementation link.

## Research log

- 2026-12-16 — `notes/cdda-mechanics-2.md`: CDDA item damage and repair, disassembly, illness timings, wound care, clothing warmth, carry capacity and fitness, read from source, data and tests at `3defba1`.
- 2026-12-16 — `notes/yumina-packaging.md`: real size limits, multi-file card code and asset options in Yumina OSS `a302f56`; a Playwright WebKit run of the card (Linux WebKit, not iOS).
- Physiology constants used in `src/sim/body.ts` are public-domain facts: the Mifflin–St Jeor equation (Mifflin et al., 1990), MET values in the range of the Compendium of Physical Activities, and about 7700 kcal per kg of body fat.
