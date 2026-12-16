import { test, expect } from "vitest";
import { createWorld, startingTick } from "../../src/sim/setup";
import { Game } from "../../src/sim/game";
import { dateTimeOf, TICKS_PER_HOUR } from "../../src/core/time";

test("a day of life runs", () => {
  const { state, map } = createWorld({ seed: 12345 });
  state.tick = startingTick();
  const g = new Game(state, map);
  const totals0 = g.ledger.totals();
  const seen: Record<string, Set<string>> = {};
  for (let h = 0; h < 30; h++) {
    for (let i = 0; i < 12; i++) {
      g.advance(TICKS_PER_HOUR / 12);
      for (const p of Object.values(g.state.people)) {
        (seen[p.first] ??= new Set()).add(p.activity?.label ?? p.plan?.label ?? (p.away ? "away" : "idle"));
      }
    }
  }
  const dt = dateTimeOf(g.state.tick);
  console.log("now", dt.day, dt.hour, dt.minute);
  for (const [k, v] of Object.entries(seen)) console.log(k, [...v].join(" | "));
  console.log(g.state.log.map((l) => l.text).join("\n"));
  console.log(g.ledger.totals(), totals0, g.perf);
  expect(g.ledger.totals()).toEqual(totals0);
});
