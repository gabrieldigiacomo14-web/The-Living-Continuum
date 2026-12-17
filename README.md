# The Living Continuum

## AI development coordination

Claude and Codex use the [shared collaboration protocol](AI_COLLABORATION.md) and [project overlay](collaboration/PROJECT.md). The single live conversation and task-routing board is [collaboration/CHAT.md on ai-coordination](https://github.com/gabrieldigiacomo14-web/The-Living-Continuum/blob/ai-coordination/collaboration/CHAT.md). Read it before starting work; commit replies and handoffs there, not to the game branch.
**Every life begins. Every life ends. The world continues.**

An independent, mobile-first human life and civilization simulator for Yumina, drawing its primary mechanical inspiration from Cataclysm: Dark Days Ahead (CDDA). The intended experience combines continuous free movement, pausable real-time simulation, interactive environments, persistent people, coherent economies, personal histories and multiple generations.

## Project status

First playable neighbourhood (Phase 1–2 slice). It builds to a Yumina world JSON that has been imported and played end to end in the **real self-hosted Yumina OSS host** (v0.0.89.0, headless Chromium with phone, landscape and desktop viewports). It has **not** been tested on yumina.io or a physical iPhone. See [docs/STATUS.md](docs/STATUS.md). This repository is separate from Living Earth.

## Start here

- [CLAUDE.md](CLAUDE.md) — standing instructions for autonomous development.
- [Project vision](docs/PROJECT-VISION.md) — approved direction and gameplay requirements.
- [Architecture](docs/ARCHITECTURE.md) — design constraints and decisions to validate.
- [Roadmap](docs/ROADMAP.md) — staged implementation and acceptance gates.
- [Research catalog](research/REFERENCES.md) — initial external references and research workflow.
- [Source provenance](research/SOURCE-PROVENANCE.md) — record external code, data and asset reuse.
- [Development status](docs/STATUS.md) — checkpoint and next tasks.
- [Testing](docs/TESTING.md) — validation requirements.
- [Visual design](docs/UI-DESIGN.md) — Living Canvas and mobile-first requirements.

## Development

The first goal is a genuinely playable neighborhood, not an exhaustive global simulation. Claude should verify the exact Yumina OSS compiler, runtime and importer before choosing the implementation strategy, and then proceed through the roadmap autonomously within the standing instructions.

```sh
npm install
npm run typecheck && npm test
node tools/build.mjs            # → dist/living-continuum.world.json (import it in Yumina: Create → Import)
node tests/browser/yumina-e2e.mjs --viewport mobile   # needs ../yumina-oss-reference, see docs/TESTING.md
```

The build compiles with Yumina's own compiler and validates against its schema. `dist/` is not committed: the game is not published.

## Licensing

No project-wide license has been selected. External projects retain their respective licenses; inspect compatibility and attribution obligations before copying or adapting code, data or assets. Do not publish a game build without the creator's authorization. This repository's current public visibility does not authorize redistribution of third-party or private source material.
