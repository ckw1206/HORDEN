/**
 * `R-4.6` / `R-14.11` / `R-12.9` — the run's `reduceMotion` reaches the boss FSM, so the
 * boss intro is halved when it is on and full length when it is off.
 */
import { describe, expect, it } from "vitest";
import { introTicksFor } from "@/sim/boss/boss-fsm";
import { bossWorldViewFor } from "@/sim/boss";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

function viewFor(reduceMotion: boolean) {
  const { sim } = makeSim({
    content: createFixtureSpec(),
    runSeed: 7,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
    reduceMotion,
  });
  return bossWorldViewFor(sim, true, 10, true);
}

describe("the run's reduceMotion reaches the boss intro (R-4.6, R-14.11)", () => {
  it("the boss view carries the run's flag, in both directions", () => {
    expect(viewFor(true).reduceMotion).toBe(true);
    expect(viewFor(false).reduceMotion).toBe(false);
  });

  it("the intro the view selects is shorter with reduce motion on", () => {
    expect(introTicksFor(viewFor(true).reduceMotion)).toBe(Math.floor(introTicksFor(false) / 2));
    expect(introTicksFor(viewFor(false).reduceMotion)).toBe(introTicksFor(false));
  });
});
