# Testing and verification

Always say which scope a result comes from: static check, Node unit test, local Chromium, the real self-hosted Yumina host in headless Chromium, yumina.io production, or a physical device. Only the first four have been used so far.

## Commands

```sh
npm install
npm run typecheck            # tsc --noEmit (strict)
npm test                     # vitest: engine unit tests + a 30-hour smoke run
node tools/build.mjs         # esbuild bundle → real Yumina compileRootComponent → run-time
                             # cardCodeBody + evaluation → real worldDefinitionSchema
                             # → dist/living-continuum.world.json (gitignored)
node tests/browser/yumina-e2e.mjs --viewport mobile|landscape|desktop
                             # imports the world through the real Yumina importer and
                             # plays the first milestone with real touch/mouse input
```

The browser test needs the pinned Yumina checkout at `../yumina-oss-reference` (v0.0.89.0, a302f566) with `pnpm install` done, plus Playwright with Chromium; see `tools/yumina-host/README.md`. It starts the local host itself.

## What is covered

- **Unit** (`tests/unit/engine.test.ts`, `smoke.test.ts`):
  - Calendar round trips, ages and Feb 29 birthdays.
  - Ticks per real second, pause, and frame-rate independence (30/60/144 fps).
  - Currency formatting; ledger rejections (funds, zero, fractional, self, currency mismatch) and conservation.
  - Inventory conservation; deterministic world generation; balanced opening books.
  - Collision never leaves a mover inside a wall; reachable paths to shop and work; private homes.
  - Purchase success, conservation and idempotency; rejection without funds, out of stock, for unknown items and away from the till.
  - Chunking; save round trip followed by identical continuation (no reseed); a write interrupted before the manifest keeps the previous save; corruption detection.
  - Age Up with day-level fidelity and decisions answered mid-skip; free-text interpretation.
- **Body and health** (`tests/unit/health.test.ts`):
  - Energy is conserved between stomach, pool, fat and burn; basal rate is in a human range; recipes do not create energy.
  - A missed meal is not an emergency; a month without food is, and shows as weight loss.
  - Sleep debt balances over an ordinary week; an ordinary day raises no warnings.
  - Weather is deterministic and seasonal; a coat keeps a person comfortable where everyday clothes do not; rain wets and indoors dries.
  - A cold runs its stages and leaves immunity; flu makes a person unfit for work; a dirty cut infects more often than a clean one.
  - Painkillers work for their interval and cannot be double-dosed; spoiled food carries a risk; a diagnosis yields a prescription.
  - A hospital bill conserves money and leaves a debt; a schema 1 save migrates and continues.
- **Real Yumina host** (`tests/browser/yumina-e2e.mjs`): new life; the clock runs at 1× and pause stops it; joystick or keyboard movement; throwing out spoiled food; eating; walking to the shop; a validated purchase with the ledger balanced; talking to an NPC; working and being paid; putting groceries away; cooking dinner and eating it; the toilet; sleeping through the night; save, reload and continue; no card console errors.
  - Results and screenshots go to `artifacts-local/e2e/` (gitignored).

## Not yet covered

- A physical iPhone or iOS Safari. Playwright WebKit (Linux) runs here and the card mounts in it, but the full playthrough has not been run in it, and it is not the same as Safari on a phone.
- yumina.io production limits.
- AI calls: no model key was available, so the Narrator path is untested end to end.
- Backgrounding the tab.
- Long-run performance beyond a game year.
- Accessibility audit: contrast colours were chosen to be ≥ 4.5:1 but not measured.
