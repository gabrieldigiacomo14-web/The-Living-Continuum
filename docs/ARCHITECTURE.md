# Architecture — proposed, not yet verified

Choose the implementation after actual compatibility probes. CDDA is the mechanical reference; assess direct integration, selective ports and independent TypeScript implementations. Do not embed a complete native engine if unsupported by Yumina.

## Logical boundaries
- core: clock, fixed steps, scheduler, seeded randomness, command validation, receipts.
- world: continuous coordinates, spatial index, chunks, collision, navigation, persistent locations, procedural generation.
- human: needs, health, skills, activities, development, schedules, NPC intent and relationships.
- items: definitions, instances, ownership, containers, materials, recipes and production.
- economy: currency-denominated ledger, stock, trade, employment, ownership and provenance.
- history: stable IDs, initial histories, aggregates, events, succession.
- presentation: renderer, input, camera, UI and event presentation; read authoritative state.
- platform: pinned Yumina adapter, compiler/import pipeline, AI intent bridge and persistence.

These are suggested boundaries, not a commitment to a particular framework or module system. Establish actual supported import syntax, bundle behavior and sandbox restrictions first.

## Invariants
One authoritative clock. Time-based movement independent of rendering frame rate; simulation ticks and rendering may differ. Collision/pathfinding use continuous positions, optionally with internal grids and smoothed paths. Pause and time skips cannot bypass obligations or duplicate effects.

Action intent -> validate eligibility, location, time, materials, ownership and funding -> commit -> receipt -> optional narration. Do not let UI or AI mutate state independently. Separate authorization from execution. Preserve transaction idempotency.

Separate world identity, seed, generation version, save schema, playable character ID and simulation time. Migrations are explicit, ordered and idempotent. Do not reseed on application updates. Document partial-write limitations; never claim atomic host writes without proof.

Detailed entity materialization must conserve aggregate population, resources, money and ownership. Stable historical facts cannot be contradicted by subsequent generated details. Use scheduled/event-driven lower fidelity for distant areas.

## Decisions pending verification
Renderer (Canvas/SVG/WebGL), host frame APIs, WebAssembly, Web Workers, touch/input, asset limits, runtime imports, persistence mechanism, simulation tick rate, map generation and navigation algorithm. Pin exact Yumina OSS reference and document findings before committing to them.
