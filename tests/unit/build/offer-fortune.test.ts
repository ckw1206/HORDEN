import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { LEVEL_UP_GRACE_TICKS, ensureProgression, startRunLoadout } from "@/sim/progression";
import type { StatModifier } from "@/sim/combat";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/**
 * `R-10.4` — fortune reaches the draw. `OfferInput.fortune` feeds
 * `normalizeTierWeights` and multiplies every non-Common tier weight by
 * `(1 + FORTUNE_WEIGHT_COEF × fortune)`. Before task 53 nothing set it, so
 * `R-10.4` was inert in production and a fortune modifier produced a
 * **byte-identical** screen (the reviewer's probe).
 *
 * These tests drive the **registered `LevelUpSystem`** through `stepSimulation`
 * and read the offered screen it emits — the production path, not a direct call.
 * The control is the same seed with **no** fortune modifier: if the two screens
 * agree, the stat is not reaching the draw.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

/** An in-run fortune modifier, as an applied upgrade would leave on the run. */
function fortuneModifier(value: number): StatModifier {
  return {
    id: 1,
    sourceKind: "content",
    sourceId: "test_fortune",
    stat: "fortune",
    op: "flat",
    value,
  };
}

/** Run one level-up screen at `seed`, optionally with a fortune modifier. */
function offerScreenIds(seed: number, fortune?: StatModifier): string[] {
  const harness: SimHarness = makeSim({
    content: createFixtureSpec(),
    runSeed: seed,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  startRunLoadout(harness.sim.world, cinderBolt);
  const run = ensureProgression(harness.sim.world);
  run.pendingLevelCount = 1;
  if (fortune !== undefined) run.modifiers.push(fortune);

  harness.step(LEVEL_UP_GRACE_TICKS + 1); // reach LU_PRESENT and generate the screen

  const offered = harness.drainEvents().filter((e) => e.kind === "LevelUpOffered");
  expect(offered).toHaveLength(1);
  const candidates = (offered[0] as { candidates: { upgradeDefId: string }[] }).candidates;
  return candidates.map((c) => c.upgradeDefId);
}

describe("R-10.4 fortune reaches the offer draw", () => {
  it("R-10.4: a fortune modifier changes the drawn screen against the fortune-0 control", () => {
    // Across a small sweep of seeds the two images must differ somewhere: fortune
    // shifts the tier weights, so agreeing everywhere would mean it is ignored.
    let anyDifference = false;
    for (let seed = 100; seed < 108; seed += 1) {
      const control = offerScreenIds(seed);
      const withFortune = offerScreenIds(seed, fortuneModifier(5));
      if (control.join(",") !== withFortune.join(",")) anyDifference = true;
    }
    expect(anyDifference).toBe(true);
  });

  it("R-10.4: fortune 0 is the unchanged control — the same seed draws the same screen twice", () => {
    // The control variable: neither run carries a fortune modifier, so the two
    // screens are identical. This is what makes the difference above attributable
    // to fortune, not to run-to-run noise.
    const a = offerScreenIds(4242);
    const b = offerScreenIds(4242);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
  });
});
