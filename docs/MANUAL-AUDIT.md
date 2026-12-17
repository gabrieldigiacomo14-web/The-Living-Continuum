# Audit against the development manual

Audited 2026-12-17 against `GAME_DEVELOPMENT_MANUAL.md` (added by the owner on 2026-12-16), as its Appendix B asks. Nothing was restarted. Statuses use the manual's vocabulary (section 3.4).

Four kinds of testing are kept apart throughout:

- **Standalone:** unit tests in Node.
- **Self-hosted runtime:** the real Yumina 0.0.89.0 server and compiler running locally, driven by headless Chromium.
- **Hosted Yumina (yumina.io):** never tested.
- **Physical device:** never tested. No human has played any build.

## Summary

- The engineering gates are in good order: research, platform probes, architecture, a first playable and a vertical slice, each with test evidence in the self-hosted runtime.
- **The earliest unresolved gate is human evaluation** (steps 14, 15 and 17). Controls, game feel and enjoyment have only been checked by automated input in an emulated phone viewport. Everything built since rests on the assumption that the core interaction feels right on an iPhone.
- The experience documents (steps 2, 3, 5, 12) existed only as the owner's directives. They are now drafted in `DESIGN-PILLARS.md` and need the owner's confirmation. The first-release scope has never been defined.
- No milestone after the vertical slice (alpha onward) has been reached or claimed.

## Step by step

| Step | Status | Evidence | Gap |
|---|---|---|---|
| 1 Concept | Designed | `PROJECT-VISION.md`, `README.md` | None |
| 2 Player experience | Designed (draft) | `DESIGN-PILLARS.md` | Owner to confirm |
| 3 Design pillars | Designed (draft) | `DESIGN-PILLARS.md` | Owner to confirm |
| 4 Format and platform | Designed | Top-down Canvas 2D, real time, Yumina card: `ARCHITECTURE.md`, D010–D016 | None |
| 5 Preliminary scope | Planned | Proposal in `DESIGN-PILLARS.md` | **Owner decision: where the first release stops** |
| 6 Comparable games | Technically verified | `research/REFERENCES.md`, `research/notes/` | Catalog is strong on CDDA and thin on The Sims, Project Zomboid and BitLife interface conventions |
| 7 Mechanic analysis | Technically verified | `cdda-mechanics.md`, `cdda-mechanics-2.md`, `SOURCE-PROVENANCE.md` | None for what is built |
| 8 Technologies | Technically verified | `supplementary-repos.md`, D010–D013; no runtime dependencies | None |
| 9 Target platform | Technically verified in the self-hosted runtime | `yumina-platform.md`, `yumina-packaging.md`, size budget in the build | Hosted Yumina and a physical iPhone unverified; WebKit only mounted, not played |
| 10 Documentation | Integrated | `docs/`, `research/`, `CLAUDE.md` | No playtest reports (none exist to report). Known issues live in `STATUS.md`; the change log is the git history and the STATUS checkpoints |
| 11 Risks | Designed | Register below | — |
| 12 Core loop | Integrated | `DESIGN-PILLARS.md`; plays end to end (playthrough 25/25) | Not experience validated |
| 13 Low-fidelity prototypes | Technically verified | Phase 0 probes (`tools/probes/`), movement, render and storage | None |
| 14 Controls, camera, interaction | Technically verified | Joystick, tap, keyboard, pan and zoom in three viewports; movement tests | **Not experience validated: needs a person on a phone** |
| 15 Game feel | Implemented | Easing, doorway sidestep, 1× steering (D036); constants are tunable | **Not evaluated by a person.** No audio or haptics exist |
| 16 First playable | Technically verified | STATUS checkpoint 1 | — |
| 17 Prototype playtesting | **Not done** | — | **No human playtest has taken place** |
| 18 Vertical slice defined | Designed | `ROADMAP.md`, "First vertical slice acceptance" | — |
| 19 Vertical slice produced | Technically verified | STATUS checkpoints 1–5 | Visual quality is first-pass; no audio |
| 20 Production feasibility | Implemented | Bundle 316 KiB, world 657 KiB against a 9.5 MiB limit; tick cost tracked | No device performance profile; no long-session memory check |
| 21 Production architecture | Integrated | `ARCHITECTURE.md`; engine has no DOM dependency | — |
| 22 Player and gameplay systems | Integrated, in progress | Body, health, possessions, skills, making, mending | Materials cannot be bought until the hardware store exists |
| 23 World and level systems | Integrated, small | One street: four homes, a shop, a depot, a park | Expansion is the current task |
| 24 NPCs and simulation | Integrated, basic | Eight NPCs through the validated action pipeline | Little initiative; some wasted plans |
| 25 Interface | Integrated | Sheets and five tabs, screenshots inspected each checkpoint | No accessibility audit; no onboarding |
| 26 Art, animation, audio | Prototyped | Everything drawn in code | No audio; minimal animation |
| 27 Narrative and content | Prototyped | 14 history facts, engine dialogue | Narrator AI declared, never run (no model key) |
| 28 Persistence and verification | Technically verified | A/B saves, migrations 1→4, 82 unit tests, three-viewport playthrough | Host-side atomicity not claimed |
| 29–36 Alpha to release | Planned | — | Not reached. Publishing is not authorised |
| 37–38 Post-release | Not applicable yet | — | — |

## Risk register

| Risk | Likelihood | Impact | What would resolve it |
|---|---|---|---|
| The joystick and tap controls feel wrong on a real iPhone | Medium | High | Owner plays the build on a phone (checklist below) |
| The loop works but is not enjoyable | Medium | High | Human playtests; compare against pillar checks |
| Canvas performance on a phone at DPR 3 is poor | Medium | High | Device run; meanwhile a WebKit playthrough and frame-time measurement here |
| yumina.io applies limits the self-hosted server does not | Low–medium | High | Owner imports the world file on yumina.io (not publishing) |
| Scope grows faster than it is validated | High | Medium | Owner fixes the first-release scope; pillars used to cut |
| AI narration contradicts engine state | Unknown | Medium | Contract tests exist only on paper until a model key is available |
| Saves grow or break across migrations | Low | High | Migration tests each schema; size is reported in the build |

## What this changes

1. **A build goes to the owner now**, with a ten-minute play checklist, because the oldest open gate can only be closed by a person.
2. Work that can reduce the same risks without a person moves up: a full WebKit playthrough and a frame-time measurement.
3. New features keep the directive's order, and each one names the pillar it serves. Features are reported with a status from section 3.4, never as simply "done".

## Ten-minute play checklist for the owner

On an iPhone, in Yumina, with the world file imported privately:

1. Start a life. Walk around the bedroom with the joystick. Does it go where the thumb means?
2. Tap the fridge from across the room. Does the walk and the sheet feel natural?
3. Walk through two doorways by hand. Any snagging?
4. Set 30×, then steer. Is it still controllable?
5. Walk to the market and buy something. Was anything confusing?
6. After ten minutes: what felt like a chore? What did you want to do that you could not?
7. Any stutter, heat, or text too small to read?
