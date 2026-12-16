# Source provenance and third-party licensing

No third-party code or assets have been imported at initialization. No project-wide license has been selected. Verify license files at the pinned revision and individual asset terms; a repository's visibility is not a reuse license.

Record each adopted component: source URL, revision, original paths, destination paths, license, copyright/notice, reuse type (copy/translation/adaptation/data/asset/independent implementation/design inspiration), modifications, dependencies, attribution, redistribution obligations and compatibility decision.

Translation does not erase original license obligations. CDDA, GPL, MPL, ShareAlike and other licenses may impose distinct distribution conditions; verify rather than assume compatibility. Do not use leaked proprietary source or unlicensed assets. Personal use is not a blanket copyright exemption.

This repository is public at initialization: do not push copied or translated third-party materials until distribution rights and any project-wide obligations have been resolved. Public commercial game mechanics may inform independent implementations. Keep private reference source and unreviewed clones outside the tracked repository.

| Component | Source/revision | License | Reuse type | Destination | Status |
|---|---|---|---|---|---|
| Needs on physical scales, CDDA-style morale aggregation, (L+1)²-shaped skill XP, temperature-scaled spoilage, activity-actor model, catch-up scheduling | CDDA `3defba1` | CC BY-SA 3.0 | Independent implementation from documented behaviour (design inspiration); no code, data or text copied | `src/sim/people.ts`, `src/items/inventory.ts`, `src/sim/actions.ts`, `src/sim/economy.ts` | No obligations triggered (ideas and mechanics are not copied expression) |
| Body energy stores and weight change, sleep debt, stamina, condition stages, wound care and infection, medicine dose intervals, clothing warmth, cardio fitness idea | CDDA `3defba1` (`research/notes/cdda-mechanics.md`, `cdda-mechanics-2.md`) | CC BY-SA 3.0 | Independent implementation of mechanics; numbers are our own or from public physiology (Mifflin–St Jeor, MET tables, 7700 kcal/kg). The notes quote a few CDDA constants for comparison; no code, JSON or prose copied | `src/sim/body.ts`, `src/sim/health.ts`, `src/world/weather.ts` | No obligations triggered |
| Card format, compiler behaviour, sandbox and SDK contract | Yumina OSS `a302f56` (v0.0.89.0) | AGPL-3.0 | Interoperability: our code targets the documented interface. Yumina code runs only at build and test time from the separate local checkout; none is copied or bundled | `src/platform/host.ts`, `tools/build.mjs`, `tools/yumina-host/*`, `tools/probes/*` | Clear. `tools/yumina-host/start-host.mjs` shares five trivial statements (path joins, a copy call) with Yumina's `scripts/start.mjs`; they are functional, not expressive |
| Everything else in `src/`, `tools/`, `tests/` | — | — | Original work for this project | — | Licence choice pending with the owner (D009) |
| Supplementary repositories (neighborly, talktown, OpenTTD, …) | see `notes/supplementary-repos.md` | various | Read for design only so far; nothing adopted | — | Re-check before any adoption |

All visual assets (people, furniture, buildings, terrain, UI) are drawn in code by `src/ui/render.ts` and `src/ui/parts.tsx`. No image, font or audio files are used. The UI uses system fonts.
