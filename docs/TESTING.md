# Testing and verification

Phase 0 must identify the exact Yumina OSS reference and build the real compiler/schema/importer harness. Avoid using only a substitute module transform. Check for sandbox failures, import shadowing and unsupported APIs.

## Required test classes
- deterministic seed/replay, simulation clock, pause/speed, event scheduling, interruption/resume and birthday targets;
- continuous movement at different frame rates, collision, pathfinding, doors, camera, touch and keyboard input;
- validated actions, ownership, inventory/containers, item production and consumption, funded transactions, idempotent receipts;
- NPC identity, schedules, relationships, household authority, aggregate conservation;
- save/reload, migrations, partial writes and recovery, no world reseeding;
- host compatibility, actual schema and importer, portrait/landscape/desktop, contrast, no clipped controls, profiling.

Report exact commands, pass/fail totals, known limitations and test scope. Separate static inspection, Node, local Chromium, mock-host, actual Yumina-host and physical device testing. Never equate the first four to the last two.

When possible reproduce a defect before fixing it. Maintain fixtures with deterministic seeds. Test negative cases (insufficient funds, unreachable target, missing stock, duplicate action). No test counts yet; no engine implemented.
